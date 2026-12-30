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

import {
  createVehicleLibrary,
  type VehicleKind,
  type VehicleLibrary,
  type VehicleRig,
} from './vehicleModels';
import {
  createHumanLibrary,
  updateHumanAnimation,
  type HumanLibrary,
  type HumanRig,
} from './humanModels';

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

interface VehicleAgent {
  rig: VehicleRig;
  mesh: THREE.Group;
  kind: VehicleKind;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  gx: number;
  gz: number;
  inDir: number; // direction entering current tile
  dir: number; // direction exiting current tile (0:N, 1:E, 2:S, 3:W)
  heading: number;
  t: number; // progress along current tile curve 0..1
  speed: number; // current speed (world units / sec)
  maxSpeed: number; // preferred cruise speed (world units / sec)
  steerAngle: number;
  pitchAngle: number;
  rollAngle: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  braking: number; // 0..1 intensity
  lastTurnDir: number; // -1, 0, +1
}

type PedState = 'walk' | 'waitCross' | 'cross' | 'enterPause';

interface PedestrianAgent {
  rig: HumanRig;
  mesh: THREE.Group;
  gx: number;
  gz: number;
  dir: number; // 0:N, 1:E, 2:S, 3:W
  side: -1 | 1; // which sidewalk side relative to dir
  t: number; // 0..1 along tile sidewalk or crosswalk
  speed: number;
  walkBlend: number; // 0 idle .. 1 walking
  walkPhase: number;
  idleTime: number;
  heading: number;
  state: PedState;
  stateTimer: number;
  crossStartX: number;
  crossStartZ: number;
  crossEndX: number;
  crossEndZ: number;
  crossAxis: 'ns' | 'ew'; // which vehicle roadway is being crossed ('ns' road -> safe on ew_green; 'ew' road -> safe on ns_green)
  crossEndSide: -1 | 1;
  crossEndT: number;
  worldX: number;
  worldY: number;
  worldZ: number;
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

  private vehicleLib: VehicleLibrary;
  private humanLib: HumanLibrary;
  private vehicles: VehicleAgent[] = [];
  private vehiclesRoot = new THREE.Group();
  private pedestrians: PedestrianAgent[] = [];
  private pedsRoot = new THREE.Group();
  private aircraftGroup: THREE.Group | null = null;
  private aircraftAngle = 0;
  private trafficPhase: 'ns_green' | 'ns_amber' | 'all_red_1' | 'ew_green' | 'ew_amber' | 'all_red_2' = 'ns_green';
  private trafficPhaseRemaining = 5.2;
  private baseNightGlow = 0;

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
    this.vehicleLib = createVehicleLibrary(maxAniso);
    this.humanLib = createHumanLibrary(this.vehicleLib.shadowTexture, maxAniso);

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

    // Realistic Kenyan vehicles & articulated rigged pedestrians
    this.initTrafficAgents(32);
    this.initPedestrians(44);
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

  private initTrafficAgents(count: number) {
    // Realistic Kenyan fleet mix: saloons, matatus, SUVs, vans, buses, trucks, boda-bodas, emergency
    const fleetPattern: VehicleKind[] = [
      'sedan', 'matatu', 'suv', 'sedan', 'motorcycle', 'van',
      'sedan', 'bus', 'matatu', 'truck', 'suv', 'sedan',
      'emergency', 'matatu', 'van', 'sedan', 'suv', 'motorcycle',
      'sedan', 'truck', 'bus', 'matatu', 'sedan', 'emergency',
    ];

    for (let i = 0; i < count; i++) {
      const kind = fleetPattern[i % fleetPattern.length];
      const rig = this.vehicleLib.build(kind, i, !this.isSoftwareGl);
      rig.group.visible = false;
      this.vehiclesRoot.add(rig.group);

      const speedVar = 0.88 + ((i * 37) % 100) / 380; // ~0.88..1.14 variation
      const maxSpeed = rig.baseSpeed * 3.1 * speedVar; // world units / sec (tile = 4 units)
      this.vehicles.push({
        rig,
        mesh: rig.group,
        kind,
        headlightMat: rig.headlightMat,
        taillightMat: rig.taillightMat,
        gx: 10,
        gz: 12,
        inDir: 1,
        dir: 1,
        heading: Math.PI / 2,
        t: (i * 0.27) % 1,
        speed: maxSpeed * 0.65,
        maxSpeed,
        steerAngle: 0,
        pitchAngle: 0,
        rollAngle: 0,
        worldX: 0,
        worldY: 0.116,
        worldZ: 0,
        braking: 0,
        lastTurnDir: 0,
      });
    }
  }

  private initPedestrians(count: number) {
    for (let i = 0; i < count; i++) {
      const rig = this.humanLib.build(i, !this.isSoftwareGl);
      rig.root.visible = false;
      this.pedsRoot.add(rig.root);

      const baseWalk = 0.66 * rig.walkSpeedMult; // world units / sec along sidewalk
      this.pedestrians.push({
        rig,
        mesh: rig.root,
        gx: 10,
        gz: 12,
        dir: i % 4,
        side: i % 2 === 0 ? -1 : 1,
        t: (i * 0.31) % 0.9,
        speed: baseWalk,
        walkBlend: 1,
        walkPhase: i * 1.43,
        idleTime: i * 0.77,
        heading: 0,
        state: 'walk',
        stateTimer: 0,
        crossStartX: 0,
        crossStartZ: 0,
        crossEndX: 0,
        crossEndZ: 0,
        crossAxis: 'ns',
        crossEndSide: 1,
        crossEndT: 0.9,
        worldX: 0,
        worldY: 0.102,
        worldZ: 0,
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
      const roadDirs = [
        { dx: 0, dz: -1 },
        { dx: 1, dz: 0 },
        { dx: 0, dz: 1 },
        { dx: -1, dz: 0 },
      ];
      const targetVehicles = Math.min(this.vehicles.length, Math.max(6, Math.floor(this.roadTiles.length * 0.92)));
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        const onValidRoad = this.roadLookup.has(`${v.gx},${v.gz}`);
        if (i < targetVehicles && (!v.mesh.visible || !onValidRoad)) {
          // Pick a road tile not already crowded with another visible vehicle
          let tile = this.roadTiles[(i * 3) % this.roadTiles.length];
          let chosenT = (i * 0.23) % 0.72;
          for (let attempt = 0; attempt < this.roadTiles.length; attempt++) {
            const candidate = this.roadTiles[(i * 3 + attempt) % this.roadTiles.length];
            const occupied = this.vehicles.some(
              (other, oi) =>
                oi !== i &&
                other.mesh.visible &&
                other.gx === candidate.x &&
                other.gz === candidate.z &&
                Math.abs(other.t - chosenT) < 0.55,
            );
            if (!occupied && this.roadNeighborCount(candidate.x, candidate.z) < 3) {
              tile = candidate;
              break;
            }
            if (!occupied) {
              tile = candidate;
            }
          }
          v.gx = tile.x;
          v.gz = tile.z;
          // Pick an outgoing direction that actually leads onto a road neighbor!
          const validDirs: number[] = [];
          for (let d = 0; d < 4; d++) {
            const nd = roadDirs[d];
            if (this.roadLookup.has(`${tile.x + nd.dx},${tile.z + nd.dz}`)) validDirs.push(d);
          }
          const chosenDir = validDirs.length > 0 ? validDirs[i % validDirs.length] : 1;
          v.dir = chosenDir;
          v.inDir = chosenDir;
          v.heading = Math.atan2(roadDirs[chosenDir].dx, roadDirs[chosenDir].dz);
          v.t = chosenT;
          v.speed = v.maxSpeed * 0.45;
          v.mesh.visible = true;
        } else if (i >= targetVehicles) {
          v.mesh.visible = false;
        }
      }
      const targetPeds = Math.min(this.pedestrians.length, Math.max(12, Math.floor(this.roadTiles.length * 1.4)));
      for (let i = 0; i < this.pedestrians.length; i++) {
        const p = this.pedestrians[i];
        const onValidRoad = this.roadLookup.has(`${p.gx},${p.gz}`);
        if (i < targetPeds && (!p.mesh.visible || !onValidRoad)) {
          const tile = this.roadTiles[(i * 2 + 1) % this.roadTiles.length];
          p.gx = tile.x;
          p.gz = tile.z;
          const validDirs: number[] = [];
          for (let d = 0; d < 4; d++) {
            const nd = roadDirs[d];
            if (this.roadLookup.has(`${tile.x + nd.dx},${tile.z + nd.dz}`)) validDirs.push(d);
          }
          p.dir = validDirs.length > 0 ? validDirs[(i + 1) % validDirs.length] : i % 4;
          p.side = i % 2 === 0 ? -1 : 1;
          p.t = (i * 0.19) % 0.85;
          p.state = 'walk';
          p.walkBlend = 1;
          p.mesh.visible = true;
        } else if (i >= targetPeds) {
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
    this.baseNightGlow = nightGlow;
    const windowIntensity = 0.06 + nightGlow * 1.45 + sunsetFactor * 0.45;
    for (const m of this.materials.emissiveMaterials) {
      m.emissiveIntensity = windowIntensity;
    }
    this.materials.lampGlow.emissiveIntensity = 0.14 + nightGlow * 1.9 + sunsetFactor * 0.6;

    for (const v of this.vehicles) {
      v.headlightMat.emissiveIntensity = 0.22 + nightGlow * 2.4 + sunsetFactor * 0.6;
      v.taillightMat.emissiveIntensity = 0.35 + nightGlow * 1.2 + v.braking * 1.45;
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

  private roadNeighborCount(gx: number, gz: number): number {
    return (
      (this.roadLookup.has(`${gx},${gz - 1}`) ? 1 : 0) +
      (this.roadLookup.has(`${gx},${gz + 1}`) ? 1 : 0) +
      (this.roadLookup.has(`${gx + 1},${gz}`) ? 1 : 0) +
      (this.roadLookup.has(`${gx - 1},${gz}`) ? 1 : 0)
    );
  }

  private getRoadSurfaceY(gx: number, gz: number): number {
    const b = this.gridOccupancy.get(`${gx},${gz}`);
    if (b?.type === 'bridge') return 0.392;
    const nc = this.roadNeighborCount(gx, gz);
    // Intersection asphalt slab sits slightly higher than straight tile planes
    const n = this.roadLookup.has(`${gx},${gz - 1}`);
    const s = this.roadLookup.has(`${gx},${gz + 1}`);
    const e = this.roadLookup.has(`${gx + 1},${gz}`);
    const w = this.roadLookup.has(`${gx - 1},${gz}`);
    const isStraight = nc === 0 || ((n || s) && !e && !w) || ((e || w) && !n && !s);
    return isStraight ? 0.116 : 0.126;
  }

  private updateTraffic(dt: number) {
    if (this.roadTiles.length === 0) return;
    const dirs = [
      { dx: 0, dz: -1 }, // 0: N
      { dx: 1, dz: 0 }, // 1: E
      { dx: 0, dz: 1 }, // 2: S
      { dx: -1, dz: 0 }, // 3: W
    ];
    const hs = TILE_SIZE * 0.5;
    const camPos = this.camera.position;

    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      if (!v.mesh.visible) continue;

      const curTile = this.gridOccupancy.get(`${v.gx},${v.gz}`);
      const isAvenue = curTile?.type === 'avenue';
      const laneOff = isAvenue ? 0.68 : 0.54; // Kenya left-hand drive lane center
      const d = dirs[v.dir];
      const nextX = v.gx + d.dx;
      const nextZ = v.gz + d.dz;
      const curIsIntersection = this.roadNeighborCount(v.gx, v.gz) >= 3;
      const nextIsIntersection = this.roadNeighborCount(nextX, nextZ) >= 3;

      // Exact stop-line progress on approach tile so front bumper stays strictly behind zebra crosswalk
      const stopT = THREE.MathUtils.clamp(1 - (v.rig.halfLength + 0.34) / TILE_SIZE, 0.44, 0.80);

      // Determine desired cruise speed (slow down smoothly around corners!)
      const isTurning = v.inDir !== v.dir;
      let targetSpeed = isTurning ? v.maxSpeed * 0.60 : v.maxSpeed;
      let holdAtStopLine = false;

      // 1. Strict traffic signal obedience for EVERY moving vehicle (including emergency units)
      if (nextIsIntersection && v.t >= 0.30 && v.t <= stopT + 0.06) {
        const movingNS = v.dir === 0 || v.dir === 2;
        const axisGreen = movingNS ? this.trafficPhase === 'ns_green' : this.trafficPhase === 'ew_green';
        const axisAmber = movingNS ? this.trafficPhase === 'ns_amber' : this.trafficPhase === 'ew_amber';

        if (!axisGreen) {
          // Stop cleanly behind the stop line on red, all-red clearance, and amber before commitment point
          if (!axisAmber || v.t < stopT - 0.06 || v.speed < 1.2) {
            const distToStop = Math.max(0, (stopT - v.t) * TILE_SIZE);
            if (distToStop < 0.25) {
              targetSpeed = 0;
              holdAtStopLine = true;
            } else {
              targetSpeed = Math.min(targetSpeed, v.maxSpeed * Math.min(1, distToStop / 2.2));
            }
          }
        }
      }

      // 2. Yield to ALL pedestrians currently crossing the roadway ahead
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      const yieldLateral = v.rig.halfWidth + 0.88;
      for (let pi = 0; pi < this.pedestrians.length; pi++) {
        const p = this.pedestrians[pi];
        if (!p.mesh.visible || p.state !== 'cross') continue;
        const px = p.worldX - v.worldX;
        const pz = p.worldZ - v.worldZ;
        const pDistSq = px * px + pz * pz;
        if (pDistSq > 20.0) continue;
        const pAhead = px * fx + pz * fz;
        const pLat = Math.abs(px * fz - pz * fx);
        const safePedGap = v.rig.halfLength + 1.05;
        if (pAhead > -0.15 && pAhead < safePedGap + 1.8 && pLat < yieldLateral) {
          if (pAhead <= safePedGap) {
            targetSpeed = 0;
            if (nextIsIntersection && v.t <= stopT + 0.06) holdAtStopLine = true;
          } else {
            const factor = (pAhead - safePedGap) / 1.8;
            targetSpeed = Math.min(targetSpeed, v.maxSpeed * factor * 0.65);
          }
        }
      }

      // 3. Vehicle-to-vehicle safe following distance, box-blocking prevention & cross-traffic yield
      for (let oi = 0; oi < this.vehicles.length; oi++) {
        if (oi === vi) continue;
        const o = this.vehicles[oi];
        if (!o.mesh.visible) continue;
        const rx = o.worldX - v.worldX;
        const rz = o.worldZ - v.worldZ;
        const distSq = rx * rx + rz * rz;
        if (distSq > 18.0) continue;
        const ahead = rx * fx + rz * fz;
        const lateral = Math.abs(rx * fz - rz * fx);
        const minGap = v.rig.halfLength + o.rig.halfLength + 0.62;
        const laneHalfCone = isTurning || curIsIntersection ? v.rig.halfWidth + o.rig.halfWidth + 0.58 : v.rig.halfWidth + o.rig.halfWidth + 0.24;

        // Forward bumper-to-bumper spacing
        if (ahead > 0.05 && ahead < minGap + 1.45 && lateral < laneHalfCone) {
          if (ahead <= minGap) {
            targetSpeed = 0;
            if (nextIsIntersection && v.t <= stopT + 0.06) holdAtStopLine = true;
          } else {
            const factor = (ahead - minGap) / 1.45;
            targetSpeed = Math.min(targetSpeed, Math.min(v.maxSpeed * factor, o.speed + 0.25));
          }
        }

        // Before entering an intersection on green, wait if cross-traffic is still clearing the box
        if (nextIsIntersection && !curIsIntersection && v.t > stopT - 0.16 && v.t <= stopT + 0.06) {
          const otherInBox = o.gx === nextX && o.gz === nextZ;
          const angleSep = Math.abs(shortestAngleDiff(v.heading, o.heading));
          if (otherInBox && (angleSep > 0.6 || (ahead > 0 && distSq < 6.8))) {
            targetSpeed = 0;
            holdAtStopLine = true;
          }
        }
      }

      // Smooth acceleration & braking physics
      const prevSpeed = v.speed;
      const accelRate = targetSpeed > v.speed ? 2.5 : 5.4;
      v.speed += (targetSpeed - v.speed) * Math.min(1, dt * accelRate);
      if (v.speed < 0.03 && targetSpeed === 0) v.speed = 0;

      const decel = Math.max(0, prevSpeed - v.speed) / Math.max(0.008, dt);
      const wantBrake = v.speed < 0.08 || decel > 0.65 ? 1 : 0;
      v.braking = THREE.MathUtils.damp(v.braking, wantBrake, 10, dt);

      // Advance along quadratic Bezier tile curve (clamping strictly behind stop line while held)
      const approxCurveLen = isTurning ? TILE_SIZE * 0.9 : TILE_SIZE;
      const stepDist = v.speed * dt;
      v.t += stepDist / approxCurveLen;
      if (holdAtStopLine && v.t > stopT && v.t < stopT + 0.08) {
        v.t = stopT;
        v.speed = 0;
      }

      if (v.t >= 1) {
        v.t -= 1;
        const prevDir = v.dir;
        v.gx += dirs[prevDir].dx;
        v.gz += dirs[prevDir].dz;

        if (!this.roadLookup.has(`${v.gx},${v.gz}`)) {
          const tile = this.roadTiles[Math.floor(Math.random() * this.roadTiles.length)];
          v.gx = tile.x;
          v.gz = tile.z;
        }

        v.inDir = prevDir;
        const options: number[] = [];
        for (let i = 0; i < 4; i++) {
          if (i === (prevDir + 2) % 4) continue;
          const nd = dirs[i];
          if (this.roadLookup.has(`${v.gx + nd.dx},${v.gz + nd.dz}`)) {
            options.push(i);
          }
        }
        if (options.length > 0) {
          // Slight preference for continuing straight for calmer, realistic traffic flow
          if (options.includes(prevDir) && Math.random() < 0.58) {
            v.dir = prevDir;
          } else {
            v.dir = options[Math.floor(Math.random() * options.length)];
          }
        } else {
          const back = (prevDir + 2) % 4;
          const bd = dirs[back];
          if (this.roadLookup.has(`${v.gx + bd.dx},${v.gz + bd.dz}`)) {
            v.dir = back;
          } else {
            const tile = this.roadTiles[Math.floor(Math.random() * this.roadTiles.length)];
            v.gx = tile.x;
            v.gz = tile.z;
            v.inDir = prevDir;
            v.dir = prevDir;
          }
        }
      }

      // Compute exact smooth curved lane path (left-hand drive!)
      const c = gridToWorld(v.gx, v.gz);
      const curIn = dirs[v.inDir];
      const curOut = dirs[v.dir];
      const p0x = c.wx - curIn.dx * hs + curIn.dz * laneOff;
      const p0z = c.wz - curIn.dz * hs - curIn.dx * laneOff;
      const p2x = c.wx + curOut.dx * hs + curOut.dz * laneOff;
      const p2z = c.wz + curOut.dz * hs - curOut.dx * laneOff;

      let p1x: number;
      let p1z: number;
      if (v.inDir === v.dir) {
        p1x = (p0x + p2x) * 0.5;
        p1z = (p0z + p2z) * 0.5;
      } else if ((v.inDir + 2) % 4 === v.dir) {
        // Gentle cul-de-sac U-turn loop
        p1x = c.wx + curIn.dx * 0.85;
        p1z = c.wz + curIn.dz * 0.85;
      } else {
        // Exact perpendicular lane intersection point!
        p1x = curIn.dx !== 0 ? p2x : p0x;
        p1z = curIn.dz !== 0 ? p2z : p0z;
      }

      const u = THREE.MathUtils.clamp(v.t, 0, 1);
      const invU = 1 - u;
      const bx = invU * invU * p0x + 2 * invU * u * p1x + u * u * p2x;
      const bz = invU * invU * p0z + 2 * invU * u * p1z + u * u * p2z;
      const tx = 2 * invU * (p1x - p0x) + 2 * u * (p2x - p1x);
      const tz = 2 * invU * (p1z - p0z) + 2 * u * (p2z - p1z);

      const targetY = this.getRoadSurfaceY(v.gx, v.gz);
      v.worldX = bx;
      v.worldZ = bz;
      v.worldY = THREE.MathUtils.damp(v.worldY, targetY, 12, dt);
      v.mesh.position.set(v.worldX, v.worldY, v.worldZ);

      // Smooth steering alignment to Bezier tangent
      let targetHeading = v.heading;
      if (tx * tx + tz * tz > 0.0001) {
        targetHeading = Math.atan2(tx, tz);
      }
      const angleDiff = shortestAngleDiff(v.heading, targetHeading);
      v.heading += angleDiff * Math.min(1, dt * 11);
      v.mesh.rotation.y = v.heading;

      // Exact wheel rolling + steerable front wheels!
      const wheelDelta = stepDist / v.rig.wheelRadius;
      for (let wi = 0; wi < v.rig.allWheels.length; wi++) {
        v.rig.allWheels[wi].rotation.x += wheelDelta;
      }
      const desiredSteer = THREE.MathUtils.clamp(angleDiff * 1.4, -0.44, 0.44);
      v.steerAngle = THREE.MathUtils.damp(v.steerAngle, desiredSteer, 12, dt);
      for (let si = 0; si < v.rig.frontSteerPivots.length; si++) {
        v.rig.frontSteerPivots[si].rotation.y = v.steerAngle;
      }

      // Subtle suspension pitch on braking/accel and natural body roll (motorcycles lean INTO turns!)
      const targetPitch = v.braking * 0.022 - (targetSpeed > v.speed + 0.25 ? 0.014 : 0);
      const rollSign = v.kind === 'motorcycle' ? 1.85 : -1.0;
      const targetRoll = THREE.MathUtils.clamp(rollSign * angleDiff * v.speed * 0.024, -0.14, 0.14);
      v.pitchAngle = THREE.MathUtils.damp(v.pitchAngle, targetPitch, 8, dt);
      v.rollAngle = THREE.MathUtils.damp(v.rollAngle, targetRoll, 8, dt);
      v.rig.bodyPivot.rotation.x = v.pitchAngle;
      v.rig.bodyPivot.rotation.z = v.rollAngle;

      // Dynamic brake lights
      v.taillightMat.emissiveIntensity = 0.35 + this.baseNightGlow * 1.2 + v.braking * 1.65;

      // Flashing alternating red/blue lightbars on Kenyan ambulance & police cruiser
      if (v.rig.isEmergency && v.rig.emergencyRedMat && v.rig.emergencyBlueMat) {
        const pulse = Math.sin(this.elapsed * 14 + v.rig.flashOffset);
        v.rig.emergencyRedMat.emissiveIntensity = pulse > 0 ? 2.6 : 0.14;
        v.rig.emergencyBlueMat.emissiveIntensity = pulse <= 0 ? 2.6 : 0.14;
      }

      // Subtle LOD: hide tiny mirrors/roof racks when camera is very far away
      const camDistSq =
        (camPos.x - v.worldX) * (camPos.x - v.worldX) +
        (camPos.y - v.worldY) * (camPos.y - v.worldY) +
        (camPos.z - v.worldZ) * (camPos.z - v.worldZ);
      const showDetails = camDistSq < 3600; // ~60 world units
      for (let di = 0; di < v.rig.detailNodes.length; di++) {
        v.rig.detailNodes[di].visible = showDetails;
      }
    }
  }

  private updatePedestrians(dt: number) {
    if (this.roadTiles.length === 0) return;
    const dirs = [
      { dx: 0, dz: -1 }, // 0: N
      { dx: 1, dz: 0 }, // 1: E
      { dx: 0, dz: 1 }, // 2: S
      { dx: -1, dz: 0 }, // 3: W
    ];
    const hs = TILE_SIZE * 0.5;
    const camPos = this.camera.position;

    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      if (!p.mesh.visible) continue;

      p.idleTime += dt;
      const curTile = this.gridOccupancy.get(`${p.gx},${p.gz}`);
      const isAvenue = curTile?.type === 'avenue';
      const isBridge = curTile?.type === 'bridge';
      const swOff = isBridge ? 1.56 : isAvenue ? 1.78 : 1.62;
      const sidewalkY = isBridge ? 0.392 : 0.102;
      const d = dirs[p.dir];
      const c = gridToWorld(p.gx, p.gz);

      if (p.state === 'waitCross') {
        // Queue neatly behind the curb at the zebra crosswalk & strictly obey walk signal!
        p.walkBlend = THREE.MathUtils.damp(p.walkBlend, 0, 8, dt);
        const crossDX = p.crossEndX - p.crossStartX;
        const crossDZ = p.crossEndZ - p.crossStartZ;
        const crossDist = Math.max(0.5, Math.hypot(crossDX, crossDZ));
        const targetCrossHeading = Math.atan2(crossDX, crossDZ);
        p.heading += shortestAngleDiff(p.heading, targetCrossHeading) * Math.min(1, dt * 8);
        p.worldY = THREE.MathUtils.damp(p.worldY, sidewalkY, 10, dt);

        // Orderly sidewalk queuing behind anyone ahead waiting at the same corner
        let queueIdx = 0;
        for (let oi = 0; oi < i; oi++) {
          const o = this.pedestrians[oi];
          if (
            o.mesh.visible &&
            o.state === 'waitCross' &&
            o.gx === p.gx &&
            o.gz === p.gz &&
            o.dir === p.dir &&
            o.side === p.side
          ) {
            queueIdx++;
          }
        }
        const qOff = queueIdx * 0.36;
        p.worldX = THREE.MathUtils.damp(p.worldX, p.crossStartX - d.dx * qOff, 8, dt);
        p.worldZ = THREE.MathUtils.damp(p.worldZ, p.crossStartZ - d.dz * qOff, 8, dt);

        // Strictly obey walk signal for the exact roadway axis being crossed
        const pedSignalOpen = p.crossAxis === 'ns' ? this.trafficPhase === 'ew_green' : this.trafficPhase === 'ns_green';
        const estCrossTime = crossDist / (p.speed * 1.22);
        const enoughGreenLeft = this.trafficPhaseRemaining >= estCrossTime + 0.45;

        // Also check no moving vehicle is sweeping across this crosswalk right now
        let roadClear = true;
        if (pedSignalOpen && enoughGreenLeft && queueIdx === 0) {
          const cxMid = (p.crossStartX + p.crossEndX) * 0.5;
          const czMid = (p.crossStartZ + p.crossEndZ) * 0.5;
          for (let vi = 0; vi < this.vehicles.length; vi++) {
            const v = this.vehicles[vi];
            if (!v.mesh.visible || v.speed < 0.25) continue;
            const dxV = cxMid - v.worldX;
            const dzV = czMid - v.worldZ;
            const distV = Math.hypot(dxV, dzV);
            if (distV < v.rig.halfLength + 2.2) {
              const vfx = Math.sin(v.heading);
              const vfz = Math.cos(v.heading);
              const movingToward = dxV * vfx + dzV * vfz > -0.35;
              if (movingToward) {
                roadClear = false;
                break;
              }
            }
          }
        }

        // Front-of-queue pedestrian steps off curb ONLY on open walk signal + clear road (zero jaywalking!)
        if (pedSignalOpen && enoughGreenLeft && roadClear && queueIdx === 0) {
          p.state = 'cross';
          p.t = 0;
        }
      } else if (p.state === 'cross') {
        // Brisk natural crossing over zebra crosswalk onto opposite sidewalk
        p.walkBlend = THREE.MathUtils.damp(p.walkBlend, 1, 9, dt);
        const crossSpeed = p.speed * 1.22;
        const crossDist = Math.max(0.5, Math.hypot(p.crossEndX - p.crossStartX, p.crossEndZ - p.crossStartZ));
        const crossStep = crossSpeed * dt;
        const singleStrideLen = Math.max(0.14, 2 * p.rig.hipBaseY * p.rig.heightScale * Math.sin(p.rig.strideAmp));
        p.t += crossStep / crossDist;
        p.walkPhase += (crossStep / singleStrideLen) * Math.PI;

        const u = Math.min(1, p.t);
        p.worldX = p.crossStartX + (p.crossEndX - p.crossStartX) * u;
        p.worldZ = p.crossStartZ + (p.crossEndZ - p.crossStartZ) * u;
        const roadY = u > 0.12 && u < 0.88 ? 0.128 : sidewalkY;
        p.worldY = THREE.MathUtils.damp(p.worldY, roadY, 14, dt);
        const ch = Math.atan2(p.crossEndX - p.crossStartX, p.crossEndZ - p.crossStartZ);
        p.heading += shortestAngleDiff(p.heading, ch) * Math.min(1, dt * 10);

        if (p.t >= 1) {
          p.side = p.crossEndSide;
          p.t = p.crossEndT;
          p.state = 'walk';
        }
      } else if (p.state === 'enterPause') {
        // Brief pause facing adjacent building doorway as if entering/leaving a shop
        p.stateTimer -= dt;
        const enterPhase = p.stateTimer > 2.2 ? (p.stateTimer - 2.2) / 0.8 : p.stateTimer < 0.8 ? 1 - p.stateTimer / 0.8 : 0;
        p.walkBlend = THREE.MathUtils.damp(p.walkBlend, enterPhase > 0.1 ? 0.3 : 0, 8, dt);
        p.mesh.visible = true;
        const baseScale = p.stateTimer > 0.9 && p.stateTimer < 2.1 ? 0.01 : 1;
        p.rig.shadowMesh.visible = baseScale > 0.5;
        p.rig.hips.visible = baseScale > 0.5;

        if (p.stateTimer <= 0) {
          p.rig.shadowMesh.visible = true;
          p.rig.hips.visible = true;
          p.state = 'walk';
        }
      } else {
        // Respect spacing behind pedestrians ahead on the same sidewalk
        let paceMult = 1;
        for (let oi = 0; oi < this.pedestrians.length; oi++) {
          if (oi === i) continue;
          const o = this.pedestrians[oi];
          if (!o.mesh.visible || o.gx !== p.gx || o.gz !== p.gz || o.dir !== p.dir || o.side !== p.side) continue;
          if (o.state === 'enterPause') continue;
          const distAhead = (o.worldX - p.worldX) * d.dx + (o.worldZ - p.worldZ) * d.dz;
          if (distAhead > 0.02 && distAhead < 0.52) {
            paceMult = o.state === 'waitCross' ? 0 : Math.min(paceMult, (distAhead - 0.30) / 0.22);
          }
        }
        paceMult = Math.max(0, Math.min(1, paceMult));

        p.walkBlend = THREE.MathUtils.damp(p.walkBlend, paceMult, 8, dt);
        const walkStep = p.speed * paceMult * dt;
        const singleStrideLen = Math.max(0.14, 2 * p.rig.hipBaseY * p.rig.heightScale * Math.sin(p.rig.strideAmp));
        p.t += walkStep / TILE_SIZE;
        p.walkPhase += (walkStep / singleStrideLen) * Math.PI;

        // Occasional natural shop/entrance stop on mid-block non-bridge tiles
        if (!isBridge && paceMult > 0.5 && p.t > 0.45 && p.t < 0.50 && Math.random() < dt * 0.65) {
          const outGx = p.gx + -d.dz * p.side;
          const outGz = p.gz + d.dx * p.side;
          const adjBld = this.gridOccupancy.get(`${outGx},${outGz}`);
          if (adjBld && !BUILDING_CATALOG[adjBld.type]?.isRoad) {
            p.state = 'enterPause';
            p.stateTimer = 3.0;
            p.heading = Math.atan2(-d.dz * p.side, d.dx * p.side);
          }
        }

        if (p.t >= 1) {
          p.t -= 1;
          const nextX = p.gx + d.dx;
          const nextZ = p.gz + d.dz;
          const canContinue = this.roadLookup.has(`${nextX},${nextZ}`);
          const nc = this.roadNeighborCount(p.gx, p.gz);
          const nextNc = canContinue ? this.roadNeighborCount(nextX, nextZ) : 0;

          if (nc >= 3 && !isBridge && Math.random() < 0.36) {
            // Queue cleanly behind curb at zebra crosswalk across the current road arm
            const cwInset = isAvenue ? TILE_SIZE * 0.40 : TILE_SIZE * 0.335;
            p.crossStartX = c.wx + d.dx * cwInset + -d.dz * p.side * swOff;
            p.crossStartZ = c.wz + d.dz * cwInset + d.dx * p.side * swOff;
            p.crossEndX = c.wx + d.dx * cwInset - -d.dz * p.side * swOff;
            p.crossEndZ = c.wz + d.dz * cwInset - d.dx * p.side * swOff;
            p.crossAxis = p.dir === 0 || p.dir === 2 ? 'ns' : 'ew';
            p.crossEndSide = p.side === 1 ? -1 : 1;
            p.crossEndT = 0.90;
            p.state = 'waitCross';
            p.stateTimer = 0;
            p.t = 0;
          } else if (canContinue && nextNc >= 3) {
            // Approaching an intersection straight ahead: stop at the near curb & obey WALK signal before crossing the perpendicular road!
            const nextTileData = this.gridOccupancy.get(`${nextX},${nextZ}`);
            const nextIsAve = nextTileData?.type === 'avenue';
            const nextSwOff = nextIsAve ? 1.78 : 1.62;
            const nextCwInset = nextIsAve ? TILE_SIZE * 0.40 : TILE_SIZE * 0.335;
            const ncWorld = gridToWorld(nextX, nextZ);
            p.gx = nextX;
            p.gz = nextZ;
            p.crossStartX = ncWorld.wx - d.dx * nextCwInset + -d.dz * p.side * nextSwOff;
            p.crossStartZ = ncWorld.wz - d.dz * nextCwInset + d.dx * p.side * nextSwOff;
            p.crossEndX = ncWorld.wx + d.dx * nextCwInset + -d.dz * p.side * nextSwOff;
            p.crossEndZ = ncWorld.wz + d.dz * nextCwInset + d.dx * p.side * nextSwOff;
            p.crossAxis = p.dir === 0 || p.dir === 2 ? 'ew' : 'ns';
            p.crossEndSide = p.side;
            p.crossEndT = 0.92;
            p.state = 'waitCross';
            p.stateTimer = 0;
            p.t = 0;
          } else if (canContinue) {
            p.gx = nextX;
            p.gz = nextZ;
          } else {
            // Try perpendicular turn onto connecting sidewalk, else reverse politely
            const options: number[] = [];
            for (let k = 0; k < 4; k++) {
              if (k === p.dir) continue;
              const nd = dirs[k];
              if (this.roadLookup.has(`${p.gx + nd.dx},${p.gz + nd.dz}`)) options.push(k);
            }
            if (options.length > 0) {
              p.dir = options[Math.floor(Math.random() * options.length)];
            } else {
              p.dir = (p.dir + 2) % 4;
              p.side = p.side === 1 ? -1 : 1;
            }
          }
        }

        const nc2 = gridToWorld(p.gx, p.gz);
        const nd2 = dirs[p.dir];
        const sideX = -nd2.dz * p.side * swOff;
        const sideZ = nd2.dx * p.side * swOff;
        const along = -hs + p.t * TILE_SIZE;
        p.worldX = nc2.wx + nd2.dx * along + sideX;
        p.worldZ = nc2.wz + nd2.dz * along + sideZ;
        p.worldY = THREE.MathUtils.damp(p.worldY, sidewalkY, 12, dt);

        const targetH = Math.atan2(nd2.dx, nd2.dz);
        p.heading += shortestAngleDiff(p.heading, targetH) * Math.min(1, dt * 9);
      }

      p.mesh.position.set(p.worldX, p.worldY, p.worldZ);
      p.mesh.rotation.y = p.heading;

      // Distance-based LOD for fine facial features & accessories
      const camDistSq =
        (camPos.x - p.worldX) * (camPos.x - p.worldX) +
        (camPos.y - p.worldY) * (camPos.y - p.worldY) +
        (camPos.z - p.worldZ) * (camPos.z - p.worldZ);
      const showFaceDetails = camDistSq < 1800;
      for (let di = 0; di < p.rig.detailNodes.length; di++) {
        p.rig.detailNodes[di].visible = showFaceDetails;
      }

      // Blended skeletal human walk/idle animation
      if (camDistSq < 6800) {
        updateHumanAnimation(p.rig, p.walkBlend, p.walkPhase, p.idleTime);
      }
    }
  }

  private updateTrafficLights() {
    // 16.0s two-axis cycle with dedicated all-red clearance windows
    const cycle = this.elapsed % 16.0;
    const setNS = (r: number, a: number, g: number) => {
      this.materials.trafficRed.emissiveIntensity = r;
      this.materials.trafficAmber.emissiveIntensity = a;
      this.materials.trafficGreen.emissiveIntensity = g;
    };
    const setEW = (r: number, a: number, g: number) => {
      this.materials.trafficEWRed.emissiveIntensity = r;
      this.materials.trafficEWAmber.emissiveIntensity = a;
      this.materials.trafficEWGreen.emissiveIntensity = g;
    };

    if (cycle < 5.2) {
      this.trafficPhase = 'ns_green';
      this.trafficPhaseRemaining = 5.2 - cycle;
      setNS(0.14, 0.12, 1.45);
      setEW(1.45, 0.12, 0.12);
    } else if (cycle < 6.8) {
      this.trafficPhase = 'ns_amber';
      this.trafficPhaseRemaining = 6.8 - cycle;
      setNS(0.14, 1.45, 0.12);
      setEW(1.45, 0.12, 0.12);
    } else if (cycle < 8.0) {
      this.trafficPhase = 'all_red_1';
      this.trafficPhaseRemaining = 8.0 - cycle;
      setNS(1.45, 0.12, 0.12);
      setEW(1.45, 0.12, 0.12);
    } else if (cycle < 13.2) {
      this.trafficPhase = 'ew_green';
      this.trafficPhaseRemaining = 13.2 - cycle;
      setNS(1.45, 0.12, 0.12);
      setEW(0.14, 0.12, 1.45);
    } else if (cycle < 14.8) {
      this.trafficPhase = 'ew_amber';
      this.trafficPhaseRemaining = 14.8 - cycle;
      setNS(1.45, 0.12, 0.12);
      setEW(0.14, 1.45, 0.12);
    } else {
      this.trafficPhase = 'all_red_2';
      this.trafficPhaseRemaining = 16.0 - cycle;
      setNS(1.45, 0.12, 0.12);
      setEW(1.45, 0.12, 0.12);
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
    this.vehicleLib.dispose();
    this.humanLib.dispose();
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
