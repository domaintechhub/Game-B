import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  GRID_SIZE,
  HALF_WORLD,
  SECTOR_COUNT,
  SECTOR_SIZE,
  TILE_SIZE,
  type BuildingType,
  type CameraPreset,
  type PlacedBuilding,
  type ToolMode,
} from './types';
import {
  gridToWorld,
  groundHeightAt,
  isRiverBankWorld,
  isRiverTile,
  isValidGridCoord,
  riverCenterWorldX,
  sectorKey,
  tileToSector,
  worldToGrid,
} from './mapLayout';
import { BUILDING_CATALOG } from './catalog';
import { createProceduralTextureLibrary, type ProceduralTextureLibrary } from './textures';
import {
  buildRoadMesh,
  buildScaffoldGroup,
  buildStructureMesh,
  createBuildingMaterialBank,
  type BuildingMaterialBank,
} from './buildingModels';

export interface EngineCallbacks {
  onTileClick: (gx: number, gz: number) => void;
  onTileHover?: (gx: number | null, gz: number | null) => void;
  onRoadPaint?: (gx: number, gz: number) => void;
  onWebGLContextLost?: () => void;
}

export interface EngineSyncState {
  buildings: PlacedBuilding[];
  unlockedSectors: string[];
  selectedBuildingId: string | null;
  toolMode: ToolMode;
  buildType: BuildingType;
  buildRot: number;
  timeOfDay: number; // 0..24
  money: number;
  isVisiting: boolean;
}

interface BuildingRecord {
  data: PlacedBuilding;
  group: THREE.Group;
  scaffold?: THREE.Group;
  modelGroup: THREE.Group;
  neighborHash?: string;
}

type VehicleKind = 'sedan' | 'suv' | 'van' | 'bus';

interface VehicleAgent {
  mesh: THREE.Group;
  kind: VehicleKind;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  gx: number;
  gz: number;
  dir: number; // 0:N, 1:E, 2:S, 3:W
  heading: number;
  t: number; // progress along current tile 0..1
  speed: number;
}

interface PedestrianAgent {
  mesh: THREE.Group;
  cx: number;
  cz: number;
  angle: number;
  radius: number;
  speed: number;
  bobPhase: number;
}

// Reusable math objects outside animation loop (zero GC)
const _mouse = new THREE.Vector2();
const _hitPoint = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _sunColor = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _skyZenith = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _rimColor = new THREE.Color();
const _sunDir = new THREE.Vector3();

// Atmospheric palettes — crisp bright European ligne-claire daylight
const DAY_HORIZON = new THREE.Color('#dcebf7');
const DAY_ZENITH = new THREE.Color('#5a9bd8');
const MORNING_HORIZON = new THREE.Color('#f4dcc0');
const MORNING_ZENITH = new THREE.Color('#6a92c4');
const SUNSET_HORIZON = new THREE.Color('#eba47b');
const SUNSET_ZENITH = new THREE.Color('#4a5886');
const NIGHT_HORIZON = new THREE.Color('#1d2c46');
const NIGHT_ZENITH = new THREE.Color('#0b1220');

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class CityEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private textures: ProceduralTextureLibrary;
  private materials: BuildingMaterialBank;

  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyMesh: THREE.Mesh;
  private skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunGlow: { value: number };
  };
  private starPoints: THREE.Points;
  private waterMesh: THREE.Mesh;
  private waterBumpTex: THREE.CanvasTexture;
  private waterBaseY = -0.52;
  private extraDisposables: { dispose: () => void }[] = [];

  private buildingsRoot = new THREE.Group();
  private buildingRecords = new Map<string, BuildingRecord>();
  private gridOccupancy = new Map<string, PlacedBuilding>();

  private sectorsRoot = new THREE.Group();
  private hoverGroup = new THREE.Group();
  private hoverMesh: THREE.Mesh;
  private hoverEdge: THREE.LineSegments;
  private selectRing: THREE.Mesh;
  private pingRing: THREE.Mesh;
  private pingLife = 0;

  private vehicles: VehicleAgent[] = [];
  private vehiclesRoot = new THREE.Group();
  private pedestrians: PedestrianAgent[] = [];
  private pedsRoot = new THREE.Group();
  private aircraftGroup: THREE.Group | null = null;
  private aircraftAngle = 0;

  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };
  private isDraggingPaint = false;
  private lastPaintedTile = '';
  private lastHoverKey = '';
  private keys = new Set<string>();

  private state: EngineSyncState = {
    buildings: [],
    unlockedSectors: [],
    selectedBuildingId: null,
    toolMode: 'select',
    buildType: 'house',
    buildRot: 0,
    timeOfDay: 10.5,
    money: 20000,
    isVisiting: false,
  };

  private camTargetPos: THREE.Vector3 | null = null;
  private camTargetLook: THREE.Vector3 | null = null;
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private roadTiles: PlacedBuilding[] = [];
  private roadLookup = new Set<string>();
  private lastSectorHash = '';
  private hasAirport = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = DAY_HORIZON.clone();
    this.scene.fog = new THREE.FogExp2(DAY_HORIZON.getHex(), 0.0029);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 560);
    // Dramatic hero composition framing Royal Capitol, bridge, river, downtown skyline & hills
    this.camera.position.set(31, 25, 39);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // PBR image-based lighting environment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.extraDisposables.push(envTex);
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextureLibrary(maxAniso);
    this.materials = createBuildingMaterialBank(this.textures, this.isSoftwareGl);

    // Camera OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.472;
    this.controls.minPolarAngle = 0.14;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 138;
    this.controls.target.set(2, 1.8, 1);
    this.controls.addEventListener('start', () => {
      this.camTargetPos = null;
      this.camTargetLook = null;
    });

    // Atmospheric gradient sky dome
    this.skyUniforms = {
      uZenith: { value: DAY_ZENITH.clone() },
      uHorizon: { value: DAY_HORIZON.clone() },
      uSunColor: { value: new THREE.Color('#fff5dc') },
      uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.38).normalize() },
      uSunGlow: { value: 0.75 },
    };
    this.skyMesh = this.createSkyDome();
    this.scene.add(this.skyMesh);

    // Lighting rig: cool atmospheric hemisphere + warm key sun + calibrated fill/rim
    this.hemiLight = new THREE.HemisphereLight('#bfd9f5', '#4b5740', 0.88);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2da', 2.25);
    this.sunLight.position.set(55, 72, 42);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 60;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 210;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.028;
    this.sunLight.shadow.radius = 2.5;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight('#84afd9', 0.56);
    this.rimLight.position.set(-62, 34, -46);
    this.scene.add(this.rimLight);

    // Night starfield
    this.starPoints = this.createStarfield();
    this.scene.add(this.starPoints);

    // Sculpted illustrated terrain + golden farmland patchwork fields
    this.scene.add(this.createTerrainMesh());
    this.scene.add(this.createFarmlandPatches());

    // Flowing reflective winding river
    this.waterBumpTex = this.createWaterRippleTexture(maxAniso);
    this.waterMesh = this.createWaterMesh();
    this.scene.add(this.waterMesh);

    // Multi-species outlined forest, blossom trees, shrubs, and shoreline rocks
    this.scene.add(this.createEnvironmentFloraAndRocks());

    // Subtle buildable grid lines
    const grid = new THREE.GridHelper(GRID_SIZE * TILE_SIZE, GRID_SIZE, '#ffffff', '#ffffff');
    grid.position.y = 0.025;
    const gMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.05;
      m.depthWrite = false;
    });
    this.scene.add(grid);
    this.extraDisposables.push(grid.geometry, ...gMats);

    this.scene.add(this.sectorsRoot);
    this.scene.add(this.buildingsRoot);
    this.scene.add(this.vehiclesRoot);
    this.scene.add(this.pedsRoot);

    // Hover placement ghost tile
    const hGeo = new THREE.BoxGeometry(TILE_SIZE - 0.14, 0.25, TILE_SIZE - 0.14);
    const hMat = new THREE.MeshStandardMaterial({
      color: '#10b981',
      transparent: true,
      opacity: 0.38,
      roughness: 0.4,
      depthWrite: false,
    });
    this.hoverMesh = new THREE.Mesh(hGeo, hMat);
    this.hoverMesh.position.y = 0.16;
    const eGeo = new THREE.EdgesGeometry(hGeo);
    const eMat = new THREE.LineBasicMaterial({ color: '#ecfdf5' });
    this.hoverEdge = new THREE.LineSegments(eGeo, eMat);
    this.hoverEdge.position.y = 0.16;
    this.hoverGroup.add(this.hoverMesh, this.hoverEdge);
    this.hoverGroup.visible = false;
    this.scene.add(this.hoverGroup);
    this.extraDisposables.push(hGeo, hMat, eGeo, eMat);

    // Golden selection highlight frame
    const sGeo = new THREE.RingGeometry(TILE_SIZE * 0.48, TILE_SIZE * 0.58, 4);
    sGeo.rotateX(-Math.PI / 2);
    sGeo.rotateY(Math.PI / 4);
    const sMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectRing = new THREE.Mesh(sGeo, sMat);
    this.selectRing.position.y = 0.19;
    this.selectRing.visible = false;
    this.scene.add(this.selectRing);
    this.extraDisposables.push(sGeo, sMat);

    // Multiplayer ping beacon ring
    const pGeo = new THREE.RingGeometry(0.6, 1.0, 28);
    pGeo.rotateX(-Math.PI / 2);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#d4a24c',
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.pingRing = new THREE.Mesh(pGeo, pMat);
    this.pingRing.position.y = 0.35;
    this.scene.add(this.pingRing);
    this.extraDisposables.push(pGeo, pMat);

    // Multi-type vehicles & articulated pedestrians
    this.initTrafficAgents(26);
    this.initPedestrians(28);
    this.aircraftGroup = this.createAircraft();
    this.aircraftGroup.visible = false;
    this.scene.add(this.aircraftGroup);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.updateLighting(this.state.timeOfDay);
    this.scheduleNextFrame();
  }

  private createSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(290, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uSunGlow;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float horizonBlend = pow(1.0 - h, 2.35);
          vec3 col = mix(uZenith, uHorizon, horizonBlend);
          // Atmospheric mist band right on the horizon
          float band = exp(-abs(dir.y) * 14.0) * 0.16;
          col += uHorizon * band;
          // Soft solar scattering halo
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 12.0) * 0.28 + pow(sunDot, 180.0) * 0.72;
          col += uSunColor * halo * uSunGlow;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.extraDisposables.push(geo, mat);
    return new THREE.Mesh(geo, mat);
  }

  private createWaterRippleTexture(anisotropy: number): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    // Seamless periodic multi-octave wave heightfield for water bumpMap
    for (let y = 0; y < size; y++) {
      const v = (y / size) * Math.PI * 2;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const w1 = Math.sin(u * 2.0 + v * 3.0) * 0.35;
        const w2 = Math.cos(u * 5.0 - v * 2.0) * 0.24;
        const w3 = Math.sin(u * 7.0 + v * 6.0) * 0.16;
        const w4 = Math.cos(u * 11.0 - v * 9.0) * 0.10;
        const w5 = Math.sin(u * 3.0 - v * 8.0) * 0.15;
        const h = (w1 + w2 + w3 + w4 + w5) * 0.5 + 0.5;
        const byte = Math.max(0, Math.min(255, Math.round(h * 255)));
        const idx = (y * size + x) * 4;
        data[idx] = byte;
        data[idx + 1] = byte;
        data[idx + 2] = byte;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 18);
    tex.anisotropy = Math.min(anisotropy, 8);
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    this.extraDisposables.push(tex);
    return tex;
  }

  private createTerrainMesh(): THREE.Mesh {
    const size = 320;
    const segs = 128;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const silt = new THREE.Color('#4a6966');
    const pebble = new THREE.Color('#9a927d');
    const sand = new THREE.Color('#dac69a');
    const meadow = new THREE.Color('#84aa63');
    const meadowAlt = new THREE.Color('#98b86f');
    const foothill = new THREE.Color('#6c8e6c');
    const granite = new THREE.Color('#7f94a6');
    const snow = new THREE.Color('#e6edf4');
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const y = groundHeightAt(wx, wz);
      pos.setY(i, y);

      const n =
        Math.sin(wx * 0.08 + wz * 0.06) * 0.5 +
        Math.cos(wx * 0.17 - wz * 0.13) * 0.3 +
        Math.sin((wx + wz) * 0.03) * 0.2;
      const patch = THREE.MathUtils.clamp(n * 0.5 + 0.5, 0, 1);

      c.copy(silt);
      c.lerp(pebble, smoothstep(-1.15, -0.58, y));
      c.lerp(sand, smoothstep(-0.62, -0.18, y));
      c.lerp(meadow, smoothstep(-0.22, 0.22, y));

      if (y > 0.05 && y < 6.5) {
        c.lerp(meadowAlt, patch * 0.55 * (1 - smoothstep(3.0, 6.5, y)));
      }
      c.lerp(foothill, smoothstep(2.2, 9.0, y));
      c.lerp(granite, smoothstep(11.5, 20.0, y));
      c.lerp(snow, smoothstep(24.0, 29.5, y));

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.textures.grass.map,
      roughness: 0.96,
      metalness: 0.0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.extraDisposables.push(geo, mat);
    return mesh;
  }

  private createFarmlandPatches(): THREE.Group {
    const g = new THREE.Group();
    const wheatMat = new THREE.MeshStandardMaterial({
      map: this.textures.farmlandWheat,
      roughness: 0.95,
      metalness: 0.0,
    });
    const greenFieldMat = new THREE.MeshStandardMaterial({
      map: this.textures.farmlandGreen,
      roughness: 0.95,
      metalness: 0.0,
    });
    this.extraDisposables.push(wheatMat, greenFieldMat);

    // Scenic pastoral patchwork fields surrounding the valley outskirts
    const fields: Array<[number, number, number, number, number, boolean]> = [
      [-68, -22, 24, 18, 0.04, true],
      [-74, 8, 22, 26, -0.02, false],
      [-66, 38, 20, 16, 0.06, true],
      [66, -26, 22, 18, -0.03, true],
      [72, 6, 20, 22, 0.02, false],
      [64, 34, 24, 18, -0.05, true],
      [-18, -68, 28, 18, 0.02, false],
      [26, -66, 22, 16, -0.04, true],
      [-24, 68, 24, 18, 0.03, true],
    ];

    fields.forEach(([cx, cz, w, d, rot, isWheat]) => {
      const h = groundHeightAt(cx, cz);
      if (h > 2.2 || isRiverBankWorld(cx, cz) < 10) return;
      const geo = new THREE.PlaneGeometry(w, d);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, isWheat ? wheatMat : greenFieldMat);
      mesh.position.set(cx, h + 0.08, cz);
      mesh.rotation.y = rot;
      mesh.receiveShadow = true;
      g.add(mesh);
      this.extraDisposables.push(geo);
    });
    return g;
  }

  private createWaterMesh(): THREE.Mesh {
    const width = 26;
    const geo = new THREE.PlaneGeometry(width, 320, 18, 96);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const deep = new THREE.Color('#3b7c9e');
    const mid = new THREE.Color('#539ab8');
    const shallow = new THREE.Color('#78b8c9');
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const wz = pos.getZ(i);
      const cx = riverCenterWorldX(wz);
      pos.setX(i, cx + lx);

      // Depth tint: calm cerulean channel fading to soft illustrated shallows
      const normDist = Math.min(1, Math.abs(lx) / (width * 0.44));
      c.copy(deep).lerp(mid, smoothstep(0.12, 0.52, normDist));
      c.lerp(shallow, smoothstep(0.55, 0.92, normDist));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      bumpMap: this.waterBumpTex,
      bumpScale: 0.06,
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.9,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = this.waterBaseY;
    mesh.receiveShadow = true;
    this.extraDisposables.push(geo, mat);
    return mesh;
  }

  private createStarfield(): THREE.Points {
    const count = 480;
    const pts = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.45;
      const r = 215 + Math.random() * 45;
      pts[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pts[i * 3 + 1] = Math.cos(phi) * r + 14;
      pts[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = new THREE.PointsMaterial({
      color: '#e6effc',
      size: 1.15,
      transparent: true,
      opacity: 0,
      sizeAttenuation: true,
      fog: false,
    });
    this.extraDisposables.push(geo, mat);
    return new THREE.Points(geo, mat);
  }

  private createEnvironmentFloraAndRocks(): THREE.Group {
    const root = new THREE.Group();
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    let seed = 13371;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // 1. Conifer / Pine forest (3-tier silhouette) on foothills & cooler outer ridges
    const maxPines = 240;
    const pineTrunkGeo = new THREE.CylinderGeometry(0.11, 0.19, 1.35, 6);
    const pineTier1Geo = new THREE.ConeGeometry(1.02, 1.8, 7);
    const pineTier2Geo = new THREE.ConeGeometry(0.78, 1.65, 7);
    const pineTier3Geo = new THREE.ConeGeometry(0.52, 1.35, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4c3828', roughness: 0.94 });
    const pineMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });

    const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, maxPines);
    const pineT1 = new THREE.InstancedMesh(pineTier1Geo, pineMat, maxPines);
    const pineT2 = new THREE.InstancedMesh(pineTier2Geo, pineMat, maxPines);
    const pineT3 = new THREE.InstancedMesh(pineTier3Geo, pineMat, maxPines);
    pineT1.castShadow = !this.isSoftwareGl;
    pineT2.castShadow = !this.isSoftwareGl;
    pineT3.castShadow = !this.isSoftwareGl;

    let pineIdx = 0;
    for (let attempt = 0; attempt < 1100 && pineIdx < maxPines; attempt++) {
      const wx = (rnd() - 0.5) * 230;
      const wz = (rnd() - 0.5) * 230;
      if (Math.abs(wx) < HALF_WORLD + 3 && Math.abs(wz) < HALF_WORLD + 3) continue;
      if (isRiverBankWorld(wx, wz) < 7.2) continue;
      const h = groundHeightAt(wx, wz);
      if (h < 1.2 || h > 17.5) continue;

      const s = 0.85 + rnd() * 0.72;
      const ry = rnd() * Math.PI * 2;
      dummy.position.set(wx, h + 0.6 * s, wz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      pineTrunks.setMatrixAt(pineIdx, dummy.matrix);

      dummy.position.set(wx, h + 1.65 * s, wz);
      dummy.updateMatrix();
      pineT1.setMatrixAt(pineIdx, dummy.matrix);

      dummy.position.set(wx, h + 2.65 * s, wz);
      dummy.updateMatrix();
      pineT2.setMatrixAt(pineIdx, dummy.matrix);

      dummy.position.set(wx, h + 3.55 * s, wz);
      dummy.updateMatrix();
      pineT3.setMatrixAt(pineIdx, dummy.matrix);

      const t = 0.85 + rnd() * 0.28;
      col.setRGB(0.24 * t, 0.44 * t, 0.27 * t);
      pineT1.setColorAt(pineIdx, col);
      col.setRGB(0.28 * t, 0.50 * t, 0.30 * t);
      pineT2.setColorAt(pineIdx, col);
      col.setRGB(0.34 * t, 0.56 * t, 0.34 * t);
      pineT3.setColorAt(pineIdx, col);
      pineIdx++;
    }

    const inkShellMat = new THREE.MeshBasicMaterial({ color: '#2a241f', side: THREE.BackSide });
    this.extraDisposables.push(inkShellMat);

    const pineOut1 = new THREE.InstancedMesh(pineTier1Geo, inkShellMat, maxPines);
    const pineOut2 = new THREE.InstancedMesh(pineTier2Geo, inkShellMat, maxPines);
    const pineOut3 = new THREE.InstancedMesh(pineTier3Geo, inkShellMat, maxPines);
    const _inkM = new THREE.Matrix4();
    const _inkS = new THREE.Matrix4().makeScale(1.06, 1.045, 1.06);
    for (let i = 0; i < pineIdx; i++) {
      pineT1.getMatrixAt(i, _inkM);
      pineOut1.setMatrixAt(i, _inkM.multiply(_inkS));
      pineT2.getMatrixAt(i, _inkM);
      pineOut2.setMatrixAt(i, _inkM.multiply(_inkS));
      pineT3.getMatrixAt(i, _inkM);
      pineOut3.setMatrixAt(i, _inkM.multiply(_inkS));
    }

    [pineTrunks, pineT1, pineT2, pineT3, pineOut1, pineOut2, pineOut3].forEach((im) => {
      im.count = pineIdx;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      root.add(im);
    });

    // 2. Broadleaf & Cherry-Blossom Deciduous Trees (ligne-claire outlined!)
    const maxLeaf = 155;
    const leafTrunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 1.55, 6);
    const leafCrownGeo = new THREE.IcosahedronGeometry(1.05, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94 });

    const leafTrunks = new THREE.InstancedMesh(leafTrunkGeo, trunkMat, maxLeaf);
    const leafC1 = new THREE.InstancedMesh(leafCrownGeo, leafMat, maxLeaf);
    const leafC2 = new THREE.InstancedMesh(leafCrownGeo, leafMat, maxLeaf);
    const leafOut1 = new THREE.InstancedMesh(leafCrownGeo, inkShellMat, maxLeaf);
    const leafOut2 = new THREE.InstancedMesh(leafCrownGeo, inkShellMat, maxLeaf);
    leafC1.castShadow = !this.isSoftwareGl;
    leafC2.castShadow = false;

    const leafPalette = [
      new THREE.Color('#5a8f44'),
      new THREE.Color('#6ca34f'),
      new THREE.Color('#7eb056'),
      new THREE.Color('#95b858'),
      new THREE.Color('#aba64b'),
      new THREE.Color('#d97ea0'), // occasional blossom pink tree (Screenshots 3 & 4!)
    ];

    let leafIdx = 0;
    for (let attempt = 0; attempt < 900 && leafIdx < maxLeaf; attempt++) {
      const wx = (rnd() - 0.5) * 185;
      const wz = (rnd() - 0.5) * 185;
      if (Math.abs(wx) < HALF_WORLD + 2.5 && Math.abs(wz) < HALF_WORLD + 2.5) continue;
      if (isRiverBankWorld(wx, wz) < 7.0) continue;
      const h = groundHeightAt(wx, wz);
      if (h < -0.02 || h > 6.5) continue;

      const s = 0.78 + rnd() * 0.65;
      const ry = rnd() * Math.PI * 2;
      dummy.position.set(wx, h + 0.72 * s, wz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      leafTrunks.setMatrixAt(leafIdx, dummy.matrix);

      dummy.position.set(wx + Math.cos(ry) * 0.25 * s, h + 2.05 * s, wz + Math.sin(ry) * 0.25 * s);
      dummy.scale.set(s * 1.08, s * 0.86, s * 1.0);
      dummy.updateMatrix();
      leafC1.setMatrixAt(leafIdx, dummy.matrix);

      dummy.position.set(wx - Math.cos(ry) * 0.35 * s, h + 1.82 * s, wz - Math.sin(ry) * 0.35 * s);
      dummy.scale.set(s * 0.82, s * 0.74, s * 0.85);
      dummy.updateMatrix();
      leafC2.setMatrixAt(leafIdx, dummy.matrix);

      const baseCol = leafPalette[Math.floor(rnd() * leafPalette.length)];
      const shade = 0.86 + rnd() * 0.28;
      col.copy(baseCol).multiplyScalar(shade);
      leafC1.setColorAt(leafIdx, col);
      col.copy(baseCol).multiplyScalar(shade * 0.9);
      leafC2.setColorAt(leafIdx, col);
      leafIdx++;
    }

    for (let i = 0; i < leafIdx; i++) {
      leafC1.getMatrixAt(i, _inkM);
      leafOut1.setMatrixAt(i, _inkM.multiply(_inkS));
      leafC2.getMatrixAt(i, _inkM);
      leafOut2.setMatrixAt(i, _inkM.multiply(_inkS));
    }

    [leafTrunks, leafC1, leafC2, leafOut1, leafOut2].forEach((im) => {
      im.count = leafIdx;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      root.add(im);
    });

    // 3. Understory Shrubs & Bushes near river edges and foothills
    const maxShrubs = 170;
    const shrubGeo = new THREE.IcosahedronGeometry(0.55, 1);
    const shrubMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 });
    const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, maxShrubs);
    shrubs.receiveShadow = true;
    let shrubIdx = 0;

    for (let attempt = 0; attempt < 950 && shrubIdx < maxShrubs; attempt++) {
      const wx = (rnd() - 0.5) * 190;
      const wz = (rnd() - 0.5) * 190;
      const rDist = isRiverBankWorld(wx, wz);
      const nearRiver = rDist > 6.6 && rDist < 10.5;
      const outsideCity = Math.abs(wx) > HALF_WORLD + 1.8 || Math.abs(wz) > HALF_WORLD + 1.8;
      if (!outsideCity && !nearRiver) continue;
      // Avoid clipping bridge approaches right at center of map
      if (!outsideCity && Math.abs(wz) < 3.5) continue;

      const h = groundHeightAt(wx, wz);
      if (h < -0.15 || h > 9.0) continue;

      const s = 0.65 + rnd() * 0.72;
      dummy.position.set(wx, h + 0.22 * s, wz);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.set(s * (1.1 + rnd() * 0.3), s * 0.62, s * (1.0 + rnd() * 0.25));
      dummy.updateMatrix();
      shrubs.setMatrixAt(shrubIdx, dummy.matrix);

      col.setRGB(0.24 + rnd() * 0.11, 0.39 + rnd() * 0.14, 0.2 + rnd() * 0.08);
      shrubs.setColorAt(shrubIdx, col);
      shrubIdx++;
    }
    shrubs.count = shrubIdx;
    shrubs.instanceMatrix.needsUpdate = true;
    if (shrubs.instanceColor) shrubs.instanceColor.needsUpdate = true;
    shrubs.computeBoundingSphere();
    root.add(shrubs);

    // 4. Shoreline Rocks & Alpine Boulders
    const maxRocks = 140;
    const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0.06 });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, maxRocks);
    rocks.receiveShadow = true;
    rocks.castShadow = !this.isSoftwareGl;
    let rockIdx = 0;

    for (let attempt = 0; attempt < 900 && rockIdx < maxRocks; attempt++) {
      let wx: number;
      let wz: number;
      if (rockIdx < 80) {
        // Riverbank boulders along the winding channel
        wz = (rnd() - 0.5) * 200;
        const side = rnd() > 0.5 ? 1 : -1;
        wx = riverCenterWorldX(wz) + side * (5.2 + rnd() * 2.4);
        // Keep clear of central bridge crossing
        if (Math.abs(wz - 2) < 4.5) continue;
      } else {
        // Foothill / granite ridge boulders
        wx = (rnd() - 0.5) * 240;
        wz = (rnd() - 0.5) * 240;
        if (Math.abs(wx) < HALF_WORLD + 5 && Math.abs(wz) < HALF_WORLD + 5) continue;
      }

      const h = groundHeightAt(wx, wz);
      if (rockIdx < 80 && (h < -0.95 || h > 0.8)) continue;
      if (rockIdx >= 80 && h < 4.5) continue;

      const s = rockIdx < 80 ? 0.55 + rnd() * 0.95 : 1.0 + rnd() * 1.9;
      dummy.position.set(wx, h + 0.14 * s, wz);
      dummy.rotation.set(rnd() * 0.6, rnd() * Math.PI * 2, rnd() * 0.6);
      dummy.scale.set(s * (0.9 + rnd() * 0.45), s * (0.48 + rnd() * 0.25), s * (0.85 + rnd() * 0.4));
      dummy.updateMatrix();
      rocks.setMatrixAt(rockIdx, dummy.matrix);

      const gShade = 0.36 + rnd() * 0.2;
      col.setRGB(gShade * 0.98, gShade * 0.99, gShade * 1.02);
      rocks.setColorAt(rockIdx, col);
      rockIdx++;
    }
    rocks.count = rockIdx;
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    root.add(rocks);

    this.extraDisposables.push(
      pineTrunkGeo,
      pineTier1Geo,
      pineTier2Geo,
      pineTier3Geo,
      leafTrunkGeo,
      leafCrownGeo,
      shrubGeo,
      rockGeo,
      trunkMat,
      pineMat,
      leafMat,
      shrubMat,
      rockMat,
    );

    return root;
  }

  private buildVehicleMesh(
    kind: VehicleKind,
    paintHex: string,
    wheelGeo: THREE.CylinderGeometry,
    wheelMat: THREE.MeshStandardMaterial,
    glassMat: THREE.MeshStandardMaterial,
    headlightMat: THREE.MeshStandardMaterial,
    taillightMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({
      color: paintHex,
      roughness: 0.72,
      metalness: 0.06,
    });
    const trim = new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 0.85, metalness: 0.08 });
    this.extraDisposables.push(paint, trim);

    const outlineMesh = (m: THREE.Mesh, threshold = 24) => {
      const eGeo = new THREE.EdgesGeometry(m.geometry, threshold);
      const line = new THREE.LineSegments(eGeo, this.materials.inkLine);
      m.add(line);
      this.extraDisposables.push(eGeo);
    };

    const addWheel = (x: number, y: number, z: number, scale = 1) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, y, z);
      w.scale.setScalar(scale);
      g.add(w);
    };

    if (kind === 'bus') {
      const bodyGeo = new THREE.BoxGeometry(0.56, 0.44, 1.62);
      const body = new THREE.Mesh(bodyGeo, paint);
      body.position.y = 0.32;
      body.castShadow = !this.isSoftwareGl;
      outlineMesh(body);
      const winGeo = new THREE.BoxGeometry(0.58, 0.16, 1.46);
      const win = new THREE.Mesh(winGeo, glassMat);
      win.position.set(0, 0.39, 0.02);
      outlineMesh(win);
      const acGeo = new THREE.BoxGeometry(0.32, 0.08, 0.55);
      const ac = new THREE.Mesh(acGeo, trim);
      ac.position.set(0, 0.56, -0.15);
      const hlGeo = new THREE.BoxGeometry(0.42, 0.07, 0.04);
      const hl = new THREE.Mesh(hlGeo, headlightMat);
      hl.position.set(0, 0.2, 0.815);
      const tl = new THREE.Mesh(hlGeo, taillightMat);
      tl.position.set(0, 0.22, -0.815);
      g.add(body, win, ac, hl, tl);
      addWheel(-0.27, 0.1, 0.5, 1.15);
      addWheel(0.27, 0.1, 0.5, 1.15);
      addWheel(-0.27, 0.1, -0.5, 1.15);
      addWheel(0.27, 0.1, -0.5, 1.15);
      this.extraDisposables.push(bodyGeo, winGeo, acGeo, hlGeo);
    } else if (kind === 'van') {
      const cargoGeo = new THREE.BoxGeometry(0.48, 0.38, 1.04);
      const cargo = new THREE.Mesh(cargoGeo, paint);
      cargo.position.set(0, 0.28, -0.06);
      cargo.castShadow = !this.isSoftwareGl;
      outlineMesh(cargo);
      const windshieldGeo = new THREE.BoxGeometry(0.44, 0.16, 0.24);
      const ws = new THREE.Mesh(windshieldGeo, glassMat);
      ws.position.set(0, 0.34, 0.37);
      outlineMesh(ws);
      const hlGeo = new THREE.BoxGeometry(0.36, 0.06, 0.04);
      const hl = new THREE.Mesh(hlGeo, headlightMat);
      hl.position.set(0, 0.17, 0.47);
      const tl = new THREE.Mesh(hlGeo, taillightMat);
      tl.position.set(0, 0.18, -0.585);
      g.add(cargo, ws, hl, tl);
      addWheel(-0.24, 0.085, 0.31);
      addWheel(0.24, 0.085, 0.31);
      addWheel(-0.24, 0.085, -0.34);
      addWheel(0.24, 0.085, -0.34);
      this.extraDisposables.push(cargoGeo, windshieldGeo, hlGeo);
    } else if (kind === 'suv') {
      const chassisGeo = new THREE.BoxGeometry(0.46, 0.22, 0.94);
      const chassis = new THREE.Mesh(chassisGeo, paint);
      chassis.position.y = 0.2;
      chassis.castShadow = !this.isSoftwareGl;
      outlineMesh(chassis);
      const cabinGeo = new THREE.BoxGeometry(0.41, 0.19, 0.58);
      const cabin = new THREE.Mesh(cabinGeo, glassMat);
      cabin.position.set(0, 0.36, -0.08);
      outlineMesh(cabin);
      const roofGeo = new THREE.BoxGeometry(0.39, 0.04, 0.54);
      const roof = new THREE.Mesh(roofGeo, paint);
      roof.position.set(0, 0.46, -0.08);
      outlineMesh(roof);
      const hlGeo = new THREE.BoxGeometry(0.36, 0.06, 0.04);
      const hl = new THREE.Mesh(hlGeo, headlightMat);
      hl.position.set(0, 0.2, 0.475);
      const tl = new THREE.Mesh(hlGeo, taillightMat);
      tl.position.set(0, 0.22, -0.475);
      g.add(chassis, cabin, roof, hl, tl);
      addWheel(-0.23, 0.09, 0.29, 1.05);
      addWheel(0.23, 0.09, 0.29, 1.05);
      addWheel(-0.23, 0.09, -0.29, 1.05);
      addWheel(0.23, 0.09, -0.29, 1.05);
      this.extraDisposables.push(chassisGeo, cabinGeo, roofGeo, hlGeo);
    } else {
      const bodyGeo = new THREE.BoxGeometry(0.42, 0.17, 0.88);
      const body = new THREE.Mesh(bodyGeo, paint);
      body.position.y = 0.16;
      body.castShadow = !this.isSoftwareGl;
      outlineMesh(body);
      const cabinGeo = new THREE.BoxGeometry(0.36, 0.14, 0.44);
      const cabin = new THREE.Mesh(cabinGeo, glassMat);
      cabin.position.set(0, 0.29, -0.04);
      outlineMesh(cabin);
      const roofGeo = new THREE.BoxGeometry(0.34, 0.035, 0.36);
      const roof = new THREE.Mesh(roofGeo, paint);
      roof.position.set(0, 0.365, -0.04);
      outlineMesh(roof);
      const hlGeo = new THREE.BoxGeometry(0.32, 0.055, 0.04);
      const hl = new THREE.Mesh(hlGeo, headlightMat);
      hl.position.set(0, 0.16, 0.445);
      const tl = new THREE.Mesh(hlGeo, taillightMat);
      tl.position.set(0, 0.17, -0.445);
      g.add(body, cabin, roof, hl, tl);
      addWheel(-0.21, 0.08, 0.26, 0.92);
      addWheel(0.21, 0.08, 0.26, 0.92);
      addWheel(-0.21, 0.08, -0.26, 0.92);
      addWheel(0.21, 0.08, -0.26, 0.92);
      this.extraDisposables.push(bodyGeo, cabinGeo, roofGeo, hlGeo);
    }

    return g;
  }

  private initTrafficAgents(count: number) {
    const sedanColors = ['#e8e3d9', '#3f6c96', '#b83c32', '#6c7278', '#d4cdc0', '#4f8f7b', '#c9983a'];
    const busColors = ['#c95f36', '#366b96', '#3f7854'];
    const vanColors = ['#f0ebe0', '#d6d0c4', '#c5ccd1'];

    const wheelGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.075, 8);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#24201c', roughness: 0.94 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#6b94b4', roughness: 0.35, metalness: 0.15 });
    this.extraDisposables.push(wheelGeo, wheelMat, glassMat);

    const kinds: VehicleKind[] = ['sedan', 'suv', 'sedan', 'van', 'sedan', 'suv', 'bus'];

    for (let i = 0; i < count; i++) {
      const kind = kinds[i % kinds.length];
      const paintHex =
        kind === 'bus'
          ? busColors[i % busColors.length]
          : kind === 'van'
          ? vanColors[i % vanColors.length]
          : sedanColors[i % sedanColors.length];

      const headlightMat = new THREE.MeshStandardMaterial({
        color: '#fff8de',
        emissive: '#ffd985',
        emissiveIntensity: 0.18,
      });
      const taillightMat = new THREE.MeshStandardMaterial({
        color: '#dc2626',
        emissive: '#ef4444',
        emissiveIntensity: 0.7,
      });
      this.extraDisposables.push(headlightMat, taillightMat);

      const mesh = this.buildVehicleMesh(kind, paintHex, wheelGeo, wheelMat, glassMat, headlightMat, taillightMat);
      mesh.visible = false;
      this.vehiclesRoot.add(mesh);

      const baseSpeed = kind === 'bus' ? 0.38 : kind === 'van' ? 0.48 : 0.56;
      this.vehicles.push({
        mesh,
        kind,
        headlightMat,
        taillightMat,
        gx: 10,
        gz: 12,
        dir: 1,
        heading: Math.PI / 2,
        t: Math.random(),
        speed: baseSpeed + Math.random() * 0.32,
      });
    }
  }

  private initPedestrians(count: number) {
    const torsoGeo = new THREE.CapsuleGeometry(0.052, 0.13, 3, 6);
    const headGeo = new THREE.SphereGeometry(0.044, 6, 6);
    const headMat = new THREE.MeshStandardMaterial({ color: '#e2c2a2', roughness: 0.8 });
    const coatColors = ['#334155', '#1d4ed8', '#991b1b', '#b45309', '#166534', '#cbd5e1', '#475569'];
    this.extraDisposables.push(torsoGeo, headGeo, headMat);

    for (let i = 0; i < count; i++) {
      const ped = new THREE.Group();
      const coatMat = new THREE.MeshStandardMaterial({ color: coatColors[i % coatColors.length], roughness: 0.85 });
      const torso = new THREE.Mesh(torsoGeo, coatMat);
      torso.position.y = 0.22;
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 0.36;
      ped.add(torso, head);
      ped.visible = false;
      this.pedsRoot.add(ped);
      this.extraDisposables.push(coatMat);

      this.pedestrians.push({
        mesh: ped,
        cx: 0,
        cz: 0,
        angle: Math.random() * Math.PI * 2,
        radius: 1.48 + Math.random() * 0.25,
        speed: 0.32 + Math.random() * 0.28,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private createAircraft(): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.28, metalness: 0.6 });
    const accent = new THREE.MeshStandardMaterial({ color: '#d4a24c', roughness: 0.3, metalness: 0.72 });
    const fGeo = new THREE.CylinderGeometry(0.24, 0.2, 3.6, 10);
    fGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(fGeo, mat);
    const wGeo = new THREE.BoxGeometry(4.4, 0.07, 0.74);
    const wings = new THREE.Mesh(wGeo, mat);
    const tGeo = new THREE.BoxGeometry(0.1, 0.88, 0.56);
    const tail = new THREE.Mesh(tGeo, accent);
    tail.position.set(0, 0.44, -1.55);
    const nGeo = new THREE.SphereGeometry(0.14, 6, 6);
    const nav = new THREE.Mesh(nGeo, this.materials.beaconRed);
    nav.position.set(0, 0.1, -1.8);
    g.add(fuselage, wings, tail, nav);
    this.extraDisposables.push(mat, accent, fGeo, wGeo, tGeo, nGeo);
    return g;
  }

  syncState(next: EngineSyncState) {
    const prevTime = this.state.timeOfDay;
    this.state = next;

    this.gridOccupancy.clear();
    this.roadLookup.clear();
    this.roadTiles = [];
    this.hasAirport = false;

    for (const b of next.buildings) {
      this.gridOccupancy.set(`${b.x},${b.z}`, b);
      if (BUILDING_CATALOG[b.type]?.isRoad) {
        this.roadLookup.add(`${b.x},${b.z}`);
        this.roadTiles.push(b);
      }
      if (b.type === 'airport' && b.progress >= 1) {
        this.hasAirport = true;
      }
    }

    if (this.aircraftGroup) {
      this.aircraftGroup.visible = this.hasAirport;
    }

    this.syncBuildings(next.buildings);
    this.syncSectorBorders(next.unlockedSectors, next.toolMode === 'expand');
    this.syncSelectionRing(next.selectedBuildingId);

    if (Math.abs(prevTime - next.timeOfDay) > 0.01) {
      this.updateLighting(next.timeOfDay);
    }

    if (this.roadTiles.length > 0) {
      const targetVehicles = Math.min(this.vehicles.length, Math.max(5, Math.floor(this.roadTiles.length * 0.82)));
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (!v.mesh.visible && i < targetVehicles) {
          const tile = this.roadTiles[i % this.roadTiles.length];
          v.gx = tile.x;
          v.gz = tile.z;
          v.mesh.visible = true;
        } else if (i >= targetVehicles) {
          v.mesh.visible = false;
        }
      }
      const targetPeds = Math.min(this.pedestrians.length, Math.max(8, Math.floor(this.roadTiles.length * 1.0)));
      for (let i = 0; i < this.pedestrians.length; i++) {
        const p = this.pedestrians[i];
        if (i < targetPeds) {
          const tile = this.roadTiles[(i * 3) % this.roadTiles.length];
          const w = gridToWorld(tile.x, tile.z);
          p.cx = w.wx;
          p.cz = w.wz;
          p.mesh.visible = true;
        } else {
          p.mesh.visible = false;
        }
      }
    } else {
      this.vehicles.forEach((v) => (v.mesh.visible = false));
      this.pedestrians.forEach((p) => (p.mesh.visible = false));
    }
  }

  private getNeighborHash(x: number, z: number): string {
    const n = this.roadLookup.has(`${x},${z - 1}`) ? '1' : '0';
    const s = this.roadLookup.has(`${x},${z + 1}`) ? '1' : '0';
    const e = this.roadLookup.has(`${x + 1},${z}`) ? '1' : '0';
    const w = this.roadLookup.has(`${x - 1},${z}`) ? '1' : '0';
    return `${n}${s}${e}${w}`;
  }

  private syncBuildings(buildings: PlacedBuilding[]) {
    const activeIds = new Set<string>();

    for (const b of buildings) {
      activeIds.add(b.id);
      const def = BUILDING_CATALOG[b.type];
      if (!def) continue;

      const isRoad = Boolean(def.isRoad);
      const nHash = isRoad ? this.getNeighborHash(b.x, b.z) : '';
      const existing = this.buildingRecords.get(b.id);

      const needsRebuild =
        !existing ||
        existing.data.type !== b.type ||
        existing.data.level !== b.level ||
        existing.data.rot !== b.rot ||
        (isRoad && existing.neighborHash !== nHash);

      if (needsRebuild) {
        if (existing) {
          this.buildingsRoot.remove(existing.group);
          this.disposeGroupGeometries(existing.group);
        }
        const group = new THREE.Group();
        const { wx, wz } = gridToWorld(b.x, b.z);
        const yBase = def.isBridge ? 0.02 : 0;
        group.position.set(wx, yBase, wz);

        let modelGroup: THREE.Group;
        if (isRoad) {
          const neighbors = {
            n: this.roadLookup.has(`${b.x},${b.z - 1}`),
            s: this.roadLookup.has(`${b.x},${b.z + 1}`),
            e: this.roadLookup.has(`${b.x + 1},${b.z}`),
            w: this.roadLookup.has(`${b.x - 1},${b.z}`),
          };
          modelGroup = buildRoadMesh(b.type, this.materials, neighbors);
        } else {
          modelGroup = buildStructureMesh(b, this.materials, this.textures);
        }
        group.add(modelGroup);

        let scaffold: THREE.Group | undefined;
        if (b.progress < 1 && !isRoad) {
          const box = new THREE.Box3().setFromObject(modelGroup);
          const height = Math.max(2.0, box.max.y - box.min.y);
          scaffold = buildScaffoldGroup(this.materials, height);
          group.add(scaffold);
        }

        this.buildingsRoot.add(group);
        this.buildingRecords.set(b.id, {
          data: { ...b },
          group,
          modelGroup,
          scaffold,
          neighborHash: nHash,
        });
      } else if (existing) {
        existing.data = { ...b };
        if (b.progress >= 1 && existing.scaffold) {
          existing.group.remove(existing.scaffold);
          this.disposeGroupGeometries(existing.scaffold);
          existing.scaffold = undefined;
          existing.modelGroup.scale.set(1, 1, 1);
        }
      }

      const rec = this.buildingRecords.get(b.id);
      if (rec) {
        if (b.progress < 1 && !isRoad) {
          const sy = Math.max(0.18, b.progress);
          rec.modelGroup.scale.set(1, sy, 1);
        } else {
          rec.modelGroup.scale.set(1, 1, 1);
        }
      }
    }

    for (const [id, rec] of this.buildingRecords.entries()) {
      if (!activeIds.has(id)) {
        this.buildingsRoot.remove(rec.group);
        this.disposeGroupGeometries(rec.group);
        this.buildingRecords.delete(id);
      }
    }
  }

  private syncSectorBorders(unlocked: string[], showExpandOverlay: boolean) {
    const hash = `${unlocked.slice().sort().join('|')}_${showExpandOverlay}`;
    if (hash === this.lastSectorHash) return;
    this.lastSectorHash = hash;

    while (this.sectorsRoot.children.length > 0) {
      const child = this.sectorsRoot.children.pop()!;
      this.disposeGroupGeometries(child);
    }

    const unlockedSet = new Set(unlocked);
    const secW = SECTOR_SIZE * TILE_SIZE;

    for (let sx = 0; sx < SECTOR_COUNT; sx++) {
      for (let sz = 0; sz < SECTOR_COUNT; sz++) {
        const key = sectorKey(sx, sz);
        const isUnlocked = unlockedSet.has(key);
        const cx = sx * secW - HALF_WORLD + secW / 2;
        const cz = sz * secW - HALF_WORLD + secW / 2;

        if (!isUnlocked) {
          if (showExpandOverlay) {
            const tile = new THREE.Mesh(
              new THREE.PlaneGeometry(secW - 0.5, secW - 0.5),
              new THREE.MeshBasicMaterial({
                color: '#d4a24c',
                transparent: true,
                opacity: 0.14,
                depthWrite: false,
              }),
            );
            tile.rotation.x = -Math.PI / 2;
            tile.position.set(cx, 0.08, cz);
            this.sectorsRoot.add(tile);
          }
          const border = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.PlaneGeometry(secW - 0.3, secW - 0.3)),
            new THREE.LineBasicMaterial({
              color: showExpandOverlay ? '#d4a24c' : '#94a3b8',
              transparent: true,
              opacity: showExpandOverlay ? 0.65 : 0.16,
            }),
          );
          border.rotation.x = -Math.PI / 2;
          border.position.set(cx, 0.09, cz);
          this.sectorsRoot.add(border);
        }
      }
    }
  }

  private syncSelectionRing(selectedId: string | null) {
    if (!selectedId) {
      this.selectRing.visible = false;
      return;
    }
    const rec = this.buildingRecords.get(selectedId);
    if (!rec) {
      this.selectRing.visible = false;
      return;
    }
    const { wx, wz } = gridToWorld(rec.data.x, rec.data.z);
    this.selectRing.position.set(wx, 0.22, wz);
    this.selectRing.visible = true;
  }

  triggerPing(gx: number, gz: number) {
    const { wx, wz } = gridToWorld(gx, gz);
    this.pingRing.position.set(wx, 0.45, wz);
    this.pingLife = 1.0;
  }

  setCameraPreset(preset: CameraPreset) {
    if (preset === 'aerial') {
      this.camTargetPos = new THREE.Vector3(56, 56, 64);
      this.camTargetLook = new THREE.Vector3(1, 0, 0);
    } else if (preset === 'street') {
      // Dramatic street-level avenue view with buildings framing the road
      this.camTargetPos = new THREE.Vector3(8, 3.2, 19);
      this.camTargetLook = new THREE.Vector3(-4, 2.2, -1);
    } else {
      this.camTargetPos = new THREE.Vector3(31, 25, 39);
      this.camTargetLook = new THREE.Vector3(2, 1.8, 1);
    }
  }

  focusOnTile(gx: number, gz: number) {
    const { wx, wz } = gridToWorld(gx, gz);
    this.camTargetLook = new THREE.Vector3(wx, 0.8, wz);
    this.camTargetPos = new THREE.Vector3(wx + 17, 16, wz + 21);
  }

  private updateLighting(hour: number) {
    const sunAngle = ((hour - 6) / 12) * Math.PI;
    const elevation = Math.sin(sunAngle);
    const daylight = Math.max(0, Math.min(1, (elevation + 0.18) / 0.85));
    const sunsetFactor = Math.max(0, 1 - Math.abs(elevation - 0.14) / 0.34);

    const r = 98;
    const sx = Math.cos(sunAngle) * r;
    const sy = Math.max(13, Math.abs(elevation) * r + 13);
    const sz = 44;
    this.sunLight.position.set(sx, sy, sz);
    _sunDir.set(sx, sy, sz).normalize();

    if (elevation < 0.04) {
      // Night moonlight
      _sunColor.set('#8aaad9');
      this.sunLight.intensity = 0.62 + daylight * 0.42;
      _skyHorizon.copy(NIGHT_HORIZON).lerp(SUNSET_HORIZON, sunsetFactor * 0.42);
      _skyZenith.copy(NIGHT_ZENITH).lerp(SUNSET_ZENITH, sunsetFactor * 0.32);
      _hemiSky.set('#2c446f');
      _hemiGround.set('#141c24');
      _rimColor.set('#466796');
      this.hemiLight.intensity = 0.52;
      this.rimLight.intensity = 0.35;
      this.skyUniforms.uSunGlow.value = 0.25;
    } else if (hour < 8.5) {
      _sunColor.set('#ffe0b5');
      this.sunLight.intensity = 1.72;
      _skyHorizon.copy(MORNING_HORIZON).lerp(DAY_HORIZON, daylight);
      _skyZenith.copy(MORNING_ZENITH).lerp(DAY_ZENITH, daylight);
      _hemiSky.set('#d2e1f0');
      _hemiGround.set('#5a624a');
      _rimColor.set('#8aaed8');
      this.hemiLight.intensity = 0.82;
      this.rimLight.intensity = 0.48;
      this.skyUniforms.uSunGlow.value = 0.92;
    } else if (hour > 16.5) {
      _sunColor.set('#ffa868');
      this.sunLight.intensity = 1.68;
      _skyHorizon.copy(SUNSET_HORIZON).lerp(DAY_HORIZON, Math.max(0, 1 - sunsetFactor));
      _skyZenith.copy(SUNSET_ZENITH).lerp(DAY_ZENITH, Math.max(0, 1 - sunsetFactor * 0.88));
      _hemiSky.set('#e0a084');
      _hemiGround.set('#3d3830');
      _rimColor.set('#7a8ec2');
      this.hemiLight.intensity = 0.68;
      this.rimLight.intensity = 0.66;
      this.skyUniforms.uSunGlow.value = 1.05;
    } else {
      _sunColor.set('#fff6e5');
      this.sunLight.intensity = 1.95;
      _skyHorizon.copy(DAY_HORIZON);
      _skyZenith.copy(DAY_ZENITH);
      _hemiSky.set('#dcecff');
      _hemiGround.set('#bfb49c');
      _rimColor.set('#a8c8e8');
      this.hemiLight.intensity = 1.12;
      this.rimLight.intensity = 0.45;
      this.skyUniforms.uSunGlow.value = 0.55;
    }

    this.sunLight.color.copy(_sunColor);
    this.hemiLight.color.copy(_hemiSky);
    this.hemiLight.groundColor.copy(_hemiGround);
    this.rimLight.color.copy(_rimColor);

    this.skyUniforms.uHorizon.value.copy(_skyHorizon);
    this.skyUniforms.uZenith.value.copy(_skyZenith);
    this.skyUniforms.uSunColor.value.copy(_sunColor);
    this.skyUniforms.uSunDir.value.copy(_sunDir);

    (this.scene.background as THREE.Color).copy(_skyHorizon);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_skyHorizon);
    }

    const nightGlow = Math.max(0, 1 - daylight * 1.15);
    const windowIntensity = 0.06 + nightGlow * 1.45 + sunsetFactor * 0.45;
    for (const m of this.materials.emissiveMaterials) {
      m.emissiveIntensity = windowIntensity;
    }
    this.materials.lampGlow.emissiveIntensity = 0.14 + nightGlow * 1.9 + sunsetFactor * 0.6;

    for (const v of this.vehicles) {
      v.headlightMat.emissiveIntensity = 0.18 + nightGlow * 2.25 + sunsetFactor * 0.55;
      v.taillightMat.emissiveIntensity = 0.55 + nightGlow * 1.3;
    }

    (this.starPoints.material as THREE.PointsMaterial).opacity = Math.max(0, nightGlow - 0.14) * 0.95;
  }

  private getGridUnderEvent(e: PointerEvent): { gx: number; gz: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_mouse, this.camera);
    if (!this.raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) return null;
    const { gx, gz } = worldToGrid(_hitPoint.x, _hitPoint.z);
    if (!isValidGridCoord(gx, gz)) return null;
    return { gx, gz };
  }

  private canPlaceAt(gx: number, gz: number): boolean {
    const def = BUILDING_CATALOG[this.state.buildType];
    if (!def) return false;
    if (this.state.isVisiting) return false;
    if (this.state.money < def.cost) return false;
    const { sx, sz } = tileToSector(gx, gz);
    if (!this.state.unlockedSectors.includes(sectorKey(sx, sz))) return false;
    if (this.gridOccupancy.has(`${gx},${gz}`)) return false;
    const river = isRiverTile(gx, gz);
    if (def.isBridge) return river;
    if (river) return false;
    return true;
  }

  private bindEvents() {
    const dom = this.renderer.domElement;

    const onResize = () => {
      if (this.disposed) return;
      const w = Math.max(this.container.clientWidth, 1);
      const h = Math.max(this.container.clientHeight, 1);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      if (this.state.toolMode === 'build' && BUILDING_CATALOG[this.state.buildType]?.isRoad && !this.state.isVisiting) {
        const hit = this.getGridUnderEvent(e);
        if (hit && this.canPlaceAt(hit.gx, hit.gz)) {
          this.isDraggingPaint = true;
          this.controls.enabled = false;
          this.lastPaintedTile = `${hit.gx},${hit.gz}`;
          this.callbacks.onRoadPaint?.(hit.gx, hit.gz);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const hit = this.getGridUnderEvent(e);
      if (!hit) {
        this.hoverGroup.visible = false;
        if (this.lastHoverKey !== '') {
          this.lastHoverKey = '';
          this.callbacks.onTileHover?.(null, null);
        }
        return;
      }

      const key = `${hit.gx},${hit.gz}`;
      if (this.isDraggingPaint && this.state.toolMode === 'build' && BUILDING_CATALOG[this.state.buildType]?.isRoad) {
        if (key !== this.lastPaintedTile) {
          this.lastPaintedTile = key;
          this.callbacks.onRoadPaint?.(hit.gx, hit.gz);
        }
      }

      if (key !== this.lastHoverKey) {
        this.lastHoverKey = key;
        this.callbacks.onTileHover?.(hit.gx, hit.gz);
      }

      const { wx, wz } = gridToWorld(hit.gx, hit.gz);
      this.hoverGroup.position.set(wx, 0, wz);

      if (this.state.toolMode === 'build' && !this.state.isVisiting) {
        const valid = this.canPlaceAt(hit.gx, hit.gz);
        (this.hoverMesh.material as THREE.MeshStandardMaterial).color.set(valid ? '#10b981' : '#ef4444');
        this.hoverGroup.visible = true;
      } else if (this.state.toolMode === 'demolish' && !this.state.isVisiting) {
        const occ = this.gridOccupancy.has(key);
        (this.hoverMesh.material as THREE.MeshStandardMaterial).color.set(occ ? '#ef4444' : '#64748b');
        this.hoverGroup.visible = true;
      } else if (this.state.toolMode === 'expand' && !this.state.isVisiting) {
        const { sx, sz } = tileToSector(hit.gx, hit.gz);
        const locked = !this.state.unlockedSectors.includes(sectorKey(sx, sz));
        (this.hoverMesh.material as THREE.MeshStandardMaterial).color.set(locked ? '#d4a24c' : '#64748b');
        this.hoverGroup.visible = true;
      } else {
        this.hoverGroup.visible = this.gridOccupancy.has(key);
        (this.hoverMesh.material as THREE.MeshStandardMaterial).color.set('#d4a24c');
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (this.isDraggingPaint) {
        this.isDraggingPaint = false;
        this.controls.enabled = true;
        return;
      }
      if (e.button !== 0) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist > 6) return;
      const hit = this.getGridUnderEvent(e);
      if (hit) {
        this.callbacks.onTileClick(hit.gx, hit.gz);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      this.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onWebGLContextLost?.();
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('webglcontextlost', onContextLost);

    this.cleanupListeners = () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('webglcontextlost', onContextLost);
    };
  }

  private cleanupListeners: () => void = () => {};

  private updateTraffic(dt: number) {
    if (this.roadTiles.length === 0) return;
    const dirs = [
      { dx: 0, dz: -1 }, // 0: N
      { dx: 1, dz: 0 }, // 1: E
      { dx: 0, dz: 1 }, // 2: S
      { dx: -1, dz: 0 }, // 3: W
    ];

    for (const v of this.vehicles) {
      if (!v.mesh.visible) continue;
      v.t += dt * v.speed;
      if (v.t >= 1) {
        v.t -= 1;
        const d = dirs[v.dir];
        v.gx += d.dx;
        v.gz += d.dz;

        const options: number[] = [];
        for (let i = 0; i < 4; i++) {
          if (i === (v.dir + 2) % 4) continue;
          const nd = dirs[i];
          if (this.roadLookup.has(`${v.gx + nd.dx},${v.gz + nd.dz}`)) {
            options.push(i);
          }
        }
        if (options.length > 0) {
          v.dir = options[Math.floor(Math.random() * options.length)];
        } else {
          const back = (v.dir + 2) % 4;
          const bd = dirs[back];
          if (this.roadLookup.has(`${v.gx + bd.dx},${v.gz + bd.dz}`)) {
            v.dir = back;
          } else {
            const tile = this.roadTiles[Math.floor(Math.random() * this.roadTiles.length)];
            v.gx = tile.x;
            v.gz = tile.z;
          }
        }
      }

      const d = dirs[v.dir];
      const a = gridToWorld(v.gx, v.gz);
      const b = gridToWorld(v.gx + d.dx, v.gz + d.dz);
      const x = a.wx + (b.wx - a.wx) * v.t;
      const z = a.wz + (b.wz - a.wz) * v.t;
      const laneOff = 0.54;
      const ox = -d.dz * laneOff;
      const oz = d.dx * laneOff;

      const isBridge = this.gridOccupancy.get(`${v.gx},${v.gz}`)?.type === 'bridge';
      v.mesh.position.set(x + ox, isBridge ? 0.41 : 0.115, z + oz);

      const targetHeading = Math.atan2(d.dx, d.dz);
      v.heading += shortestAngleDiff(v.heading, targetHeading) * Math.min(1, dt * 10);
      v.mesh.rotation.y = v.heading;
    }
  }

  private updatePedestrians(dt: number) {
    for (const p of this.pedestrians) {
      if (!p.mesh.visible) continue;
      p.angle += dt * p.speed;
      const nx = p.cx + Math.cos(p.angle) * p.radius;
      const nz = p.cz + Math.sin(p.angle) * p.radius;
      p.mesh.position.x = nx;
      p.mesh.position.z = nz;
      p.mesh.position.y = Math.abs(Math.sin(this.elapsed * 6.5 + p.bobPhase)) * 0.025;
      p.mesh.rotation.y = -p.angle;
    }
  }

  private updateTrafficLights() {
    const cycle = this.elapsed % 10;
    if (cycle < 4.5) {
      this.materials.trafficGreen.emissiveIntensity = 1.35;
      this.materials.trafficAmber.emissiveIntensity = 0.12;
      this.materials.trafficRed.emissiveIntensity = 0.15;
    } else if (cycle < 5.6) {
      this.materials.trafficGreen.emissiveIntensity = 0.12;
      this.materials.trafficAmber.emissiveIntensity = 1.35;
      this.materials.trafficRed.emissiveIntensity = 0.15;
    } else {
      this.materials.trafficGreen.emissiveIntensity = 0.12;
      this.materials.trafficAmber.emissiveIntensity = 0.12;
      this.materials.trafficRed.emissiveIntensity = 1.35;
    }
  }

  private updateKeyboardPan(dt: number) {
    if (this.keys.size === 0) return;
    let mx = 0;
    let mz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (mx === 0 && mz === 0) return;

    this.camTargetPos = null;
    this.camTargetLook = null;

    this.camera.getWorldDirection(_camForward);
    _camForward.y = 0;
    _camForward.normalize();
    _camRight.crossVectors(_camForward, _up).normalize();

    const speed = 28 * dt;
    const dx = (_camForward.x * mz + _camRight.x * mx) * speed;
    const dz = (_camForward.z * mz + _camRight.z * mx) * speed;
    this.camera.position.x += dx;
    this.camera.position.z += dz;
    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x + dx, -HALF_WORLD, HALF_WORLD);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z + dz, -HALF_WORLD, HALF_WORLD);
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  private tick() {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    // Animated flowing river ripples
    this.waterBumpTex.offset.y -= dt * 0.085;
    this.waterBumpTex.offset.x += Math.sin(this.elapsed * 0.25) * dt * 0.008;
    this.waterMesh.position.y = this.waterBaseY + Math.sin(this.elapsed * 0.95) * 0.032;

    // Traffic signal cycling
    this.updateTrafficLights();

    // Rotate active construction cranes
    for (const rec of this.buildingRecords.values()) {
      if (rec.scaffold) {
        const arm = rec.scaffold.getObjectByName('craneArm');
        if (arm) arm.rotation.y += dt * 0.45;
      }
    }

    // Orbit aircraft above skyline when airport exists
    if (this.aircraftGroup && this.hasAirport) {
      this.aircraftAngle += dt * 0.22;
      const rx = 44;
      const rz = 38;
      const ax = Math.cos(this.aircraftAngle) * rx;
      const az = Math.sin(this.aircraftAngle) * rz;
      const nx = Math.cos(this.aircraftAngle + 0.05) * rx;
      const nz = Math.sin(this.aircraftAngle + 0.05) * rz;
      this.aircraftGroup.position.set(ax, 22 + Math.sin(this.elapsed * 0.5) * 1.2, az);
      this.aircraftGroup.lookAt(nx, 22, nz);
    }

    // Animate multiplayer ping ring
    if (this.pingLife > 0) {
      this.pingLife = Math.max(0, this.pingLife - dt * 0.55);
      const scale = 1 + (1 - this.pingLife) * 6.5;
      this.pingRing.scale.setScalar(scale);
      (this.pingRing.material as THREE.MeshBasicMaterial).opacity = this.pingLife * 0.85;
    }

    // Smooth camera preset transitions
    if (this.camTargetPos && this.camTargetLook) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camTargetPos.x, 5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camTargetPos.y, 5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camTargetPos.z, 5, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camTargetLook.x, 5, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camTargetLook.y, 5, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camTargetLook.z, 5, dt);
      if (this.camera.position.distanceTo(this.camTargetPos) < 0.15) {
        this.camTargetPos = null;
        this.camTargetLook = null;
      }
    }

    this.updateKeyboardPan(dt);
    this.updateTraffic(dt);
    this.updatePedestrians(dt);
    this.controls.update();

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private disposeGroupGeometries(obj: THREE.Object3D) {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry?.dispose();
      }
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.cleanupListeners();
    this.controls.dispose();
    this.textures.dispose();
    this.materials.dispose();
    for (const d of this.extraDisposables) {
      d.dispose();
    }
    this.extraDisposables = [];
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
