import { useEffect, useRef, useState, useCallback } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { CityEngine } from './game/CityEngine';
import { useGameStore } from './store/gameStore';
import { BUILDING_CATALOG } from './game/catalog';
import { TopBar } from './components/TopBar';
import { LeftNavRail } from './components/LeftNavRail';
import { BottomDock } from './components/BottomDock';
import { BuildingInspector } from './components/BuildingInspector';
import { DrawerPanels } from './components/DrawerPanels';
import { NotificationPanel } from './components/NotificationPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, signInWithGoogle, signOutUser, testFirestoreConnection } from './lib/firebase';
import { saveCityToCloud, syncUserAccount } from './lib/cloudSync';
import { multiplayerClient, type ChatMessage, type PresenceMember } from './lib/multiplayer';
import type { CameraPreset } from './game/types';

function UniversalKingGame() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CityEngine | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  // Firebase Auth state
  const [user, setUser] = useState<User | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // WebSocket Multiplayer state
  const [onlineCount, setOnlineCount] = useState(1);
  const [roomMembers, setRoomMembers] = useState<PresenceMember[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const cityId = useGameStore((s) => s.cityId);
  const cityName = useGameStore((s) => s.cityName);

  // Load saved local city once on boot + test Firestore connectivity
  useEffect(() => {
    useGameStore.getState().loadLocal();
    void testFirestoreConnection();
  }, []);

  // Subscribe to Firebase Authentication
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        const displayName = nextUser.displayName || 'Ruler';
        useGameStore.getState().setOwnerIdentity(nextUser.uid, displayName);
        const snap = useGameStore.getState().getSnapshot();
        try {
          await syncUserAccount(displayName, '#D4A24C', snap.population, snap.score);
        } catch {
          // non-fatal during initial sync
        }
      }
    });
    return () => unsub();
  }, []);

  // Connect real WebSocket multiplayer client
  useEffect(() => {
    multiplayerClient.connect({
      onWelcome: ({ totalOnline, recentChat }) => {
        setOnlineCount(totalOnline);
        setChatMessages(recentChat);
      },
      onPresence: ({ members, totalOnline }) => {
        setRoomMembers(members);
        setOnlineCount(totalOnline);
      },
      onChat: (msg) => {
        setChatMessages((prev) => [...prev.slice(-39), msg]);
      },
      onPing: (ping) => {
        engineRef.current?.triggerPing(ping.gridX, ping.gridZ);
        useGameStore.getState().addNotification(
          'Visitor Ping',
          `${ping.senderName} highlighted tile (${ping.gridX + 1}, ${ping.gridZ + 1}).`,
          'info',
        );
      },
    });
    return () => multiplayerClient.disconnect();
  }, []);

  // Re-join WebSocket room when city or signed-in user changes
  useEffect(() => {
    const displayName = user?.displayName || cityName || 'Ruler';
    multiplayerClient.joinRoom(`city:${cityId}`, displayName, '#D4A24C');
  }, [cityId, user, cityName]);

  // Mount isolated Three.js CityEngine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new CityEngine(container, {
      onWebGLContextLost: () => setWebglLost(true),
      onTileHover: (gx, gz) => {
        useGameStore.getState().setHoverCoords(gx !== null && gz !== null ? { gx, gz } : null);
      },
      onRoadPaint: (gx, gz) => {
        useGameStore.getState().placeBuildingAt(gx, gz, true);
      },
      onTileClick: (gx, gz) => {
        const st = useGameStore.getState();
        if (st.isVisiting) {
          multiplayerClient.sendPing(gx, gz);
          engine.triggerPing(gx, gz);
          return;
        }
        if (st.toolMode === 'build') {
          st.placeBuildingAt(gx, gz);
        } else if (st.toolMode === 'demolish') {
          st.demolishAt(gx, gz);
        } else if (st.toolMode === 'expand') {
          st.purchaseSectorAt(gx, gz);
        } else {
          const hit = st.buildings.find((b) => b.x === gx && b.z === gz);
          st.setSelectedBuildingId(hit ? hit.id : null);
        }
      },
    });
    engineRef.current = engine;

    const pushState = () => {
      const s = useGameStore.getState();
      engine.syncState({
        buildings: s.buildings,
        unlockedSectors: s.unlockedSectors,
        selectedBuildingId: s.selectedBuildingId,
        toolMode: s.toolMode,
        buildType: s.buildType,
        buildRot: s.buildRot,
        timeOfDay: s.timeOfDay,
        money: s.money,
        isVisiting: s.isVisiting,
      });
    };

    pushState();
    const unsubStore = useGameStore.subscribe(pushState);

    return () => {
      unsubStore();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Game simulation tick loop (separate from WebGL render loop)
  useEffect(() => {
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      useGameStore.getState().stepSimulation(dt);
    }, 200);
    return () => window.clearInterval(timer);
  }, []);

  // Global keyboard shortcuts (H = Hide HUD, R = Rotate, Esc = Select mode)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const st = useGameStore.getState();
      if (e.key === 'h' || e.key === 'H') {
        st.toggleHudCollapsed();
      } else if (e.key === 'r' || e.key === 'R') {
        st.rotateBuild();
      } else if (e.key === 'Escape') {
        st.setToolMode('select');
        st.setSelectedBuildingId(null);
        st.setActiveDrawer(null);
      } else if (e.key === '1') {
        st.setSpeed(1);
      } else if (e.key === '2') {
        st.setSpeed(2);
      } else if (e.key === '3') {
        st.setSpeed(3);
      } else if (e.key === ' ') {
        e.preventDefault();
        st.setSpeed(st.speed === 0 ? 1 : 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    useGameStore.getState().setCameraPreset(preset);
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleResetCamera = useCallback(() => {
    useGameStore.getState().setCameraPreset('balanced');
    engineRef.current?.setCameraPreset('balanced');
  }, []);

  const handleCloudSave = useCallback(async () => {
    const st = useGameStore.getState();
    st.saveLocal();
    if (!auth.currentUser) {
      setSaveStatus('saved');
      st.addNotification('Saved Locally', 'Sign in from Kingdoms panel to back up to the cloud.', 'info');
      window.setTimeout(() => setSaveStatus('idle'), 2000);
      return;
    }
    setSaveStatus('saving');
    try {
      const updated = await saveCityToCloud(st.getSnapshot());
      st.loadSnapshot(updated, false);
      setSaveStatus('saved');
      st.addNotification('Cloud Save Complete', `${updated.name} synced to your account.`, 'success');
      window.setTimeout(() => setSaveStatus('idle'), 2200);
    } catch {
      setSaveStatus('error');
      st.addNotification('Cloud Save Failed', 'Progress remains saved locally on this device.', 'warning');
      window.setTimeout(() => setSaveStatus('idle'), 2500);
    }
  }, []);

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      useGameStore.getState().addNotification('Signed In', 'Cloud city slots and rankings are now active.', 'success');
    } catch {
      useGameStore.getState().addNotification('Sign In Cancelled', 'You can continue playing locally anytime.', 'info');
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    useGameStore.getState().addNotification('Signed Out', 'Switched to local play mode.', 'info');
  }, []);

  const buildType = useGameStore((s) => s.buildType);
  const toolMode = useGameStore((s) => s.toolMode);
  const isVisiting = useGameStore((s) => s.isVisiting);
  const activeHint = isVisiting
    ? 'Viewing another kingdom · Click any tile to send a ping'
    : toolMode === 'build'
      ? BUILDING_CATALOG[buildType]?.name
      : toolMode === 'expand'
        ? 'Click a highlighted border sector to expand your kingdom'
        : toolMode === 'demolish'
          ? 'Click any road or building to bulldoze (50% refund)'
          : null;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#dcebf7]">
      {/* Dedicated WebGL Mount Container */}
      <div
        ref={mountRef}
        className="w-full h-full"
        aria-label="Universal King interactive 3D city viewport"
      />

      {/* Graceful WebGL fallback */}
      {webglLost && (
        <div className="absolute inset-0 z-50 bg-[#f8f2e6] flex flex-col items-center justify-center p-6 text-center">
          <h1 className="font-display text-2xl font-bold text-[#2a241f] mb-2">Graphics Context Lost</h1>
          <p className="text-sm text-[#5c5147] mb-4 max-w-md">
            Your city progress is saved. Reload to restore the interactive 3D simulation viewport.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="uk-gold-btn px-4 py-2 rounded-lg text-sm font-semibold"
          >
            Restore Viewport
          </button>
        </div>
      )}

      {/* HUD Overlays */}
      <TopBar
        userDisplayName={user?.displayName ?? null}
        isSignedIn={Boolean(user)}
        onOpenAccount={() => useGameStore.getState().setActiveDrawer('kingdoms')}
        onQuickSave={() => void handleCloudSave()}
        saveStatus={saveStatus}
        onlineCount={onlineCount}
      />

      <LeftNavRail />

      {activeHint && (
        <div className="uk-panel pointer-events-none fixed left-1/2 -translate-x-1/2 top-[68px] z-10 px-3.5 py-1 rounded-full text-[11px] font-medium text-[#3a3129] whitespace-nowrap">
          {toolMode === 'build' && !isVisiting ? (
            <>
              Placing: <span className="text-[#c95f36] font-bold">{activeHint}</span> · R to rotate · Esc to cancel
            </>
          ) : (
            <span className={toolMode === 'demolish' ? 'text-rose-700 font-semibold' : ''}>{activeHint}</span>
          )}
        </div>
      )}

      <DrawerPanels
        isSignedIn={Boolean(user)}
        userDisplayName={user?.displayName ?? null}
        userEmail={user?.email ?? null}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        onlineCount={onlineCount}
        roomMembers={roomMembers}
        chatMessages={chatMessages}
        onSendChat={(text) => multiplayerClient.sendChat(text)}
        onManualCloudSave={handleCloudSave}
      />

      <NotificationPanel />
      <BuildingInspector />

      <BottomDock
        onCameraPreset={handleCameraPreset}
        onResetCamera={handleResetCamera}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UniversalKingGame />
    </ErrorBoundary>
  );
}
