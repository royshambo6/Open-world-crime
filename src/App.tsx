import { useCallback, useEffect, useRef, useState } from 'react';
import { OpenWorldEngine } from './game/engine';
import { GraphicsQuality, HudSnapshot, VehicleType, WEAPONS, WeaponId } from './game/types';
import { GameHUD } from './components/GameHUD';

const INITIAL_HUD: HudSnapshot = {
  started: false,
  paused: false,
  graphicsQuality: 'medium',
  alive: true,
  pointerLocked: false,
  hp: 100,
  maxHp: 100,
  stamina: 100,
  weapon: 'pistol',
  ammo: WEAPONS.pistol.magSize,
  magSize: WEAPONS.pistol.magSize,
  reloading: false,
  reloadProgress: 0,
  activeVehicle: null,
  nearbyVehicle: null,
  wantedLevel: 0,
  hostilesCount: 0,
  takedowns: 0,
  cameraMode: 'third',
  aiming: false,
  sniperZoom: false,
  adsWeapon: null,
  stance: 'stand',
  muted: false,
  hitMarker: 0,
  damageFlash: 0,
  crosshairSpread: 0.75,
  statusBanner: '',
  playerX: -8,
  playerZ: 1,
  playerYaw: 0,
  blips: [],
  npcCallouts: [],
  enemyMarkers: [],
  mission: {
    mode: 'story',
    campaignTitle: 'Operation: Suncoast Takedown',
    missionIndex: 1,
    totalMissions: 12,
    title: 'Street Intel',
    objective: 'Walk or run to the glowing yellow beacon in downtown',
    progressText: 'Guards 0/3',
    timerSec: null,
    distanceM: 30,
    status: 'active',
    completedMissions: 0,
    elapsedStorySec: 0,
  },
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia?.('(pointer: coarse)').matches
  );
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OpenWorldEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isTouchDevice] = useState<boolean>(() => detectTouchDevice());
  const [touchEnabled, setTouchEnabled] = useState<boolean>(() => detectTouchDevice());

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    try {
      const engine = new OpenWorldEngine(mount, (snapshot) => {
        setHud(snapshot);
      });
      engineRef.current = engine;
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize WebGL context.');
    }

    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setTouchControlsEnabled(touchEnabled);
  }, [touchEnabled]);

  const handleToggleTouch = useCallback(() => {
    setTouchEnabled((prev) => !prev);
  }, []);

  const handleStart = useCallback(() => engineRef.current?.startGame(), []);
  const handleRespawn = useCallback(() => engineRef.current?.respawnPlayer(), []);
  const handleEquip = useCallback((id: WeaponId) => engineRef.current?.equipWeapon(id), []);
  const handleWarp = useCallback((type: VehicleType) => engineRef.current?.warpToVehicle(type), []);
  const handleCamera = useCallback(() => engineRef.current?.toggleCameraMode(), []);
  const handleMute = useCallback(() => engineRef.current?.toggleMute(), []);
  const handleToggleAim = useCallback(() => engineRef.current?.toggleAim(), []);
  const handleToggleCrouch = useCallback(() => engineRef.current?.toggleCrouch(), []);
  const handleToggleProne = useCallback(() => engineRef.current?.toggleProne(), []);
  const handleAdvanceMission = useCallback(() => engineRef.current?.advanceMission(), []);
  const handleRestartStory = useCallback(() => engineRef.current?.restartStory(), []);
  const handleTogglePause = useCallback(() => engineRef.current?.togglePause(), []);
  const handleSetGraphicsQuality = useCallback(
    (q: GraphicsQuality) => engineRef.current?.setGraphicsQuality(q),
    []
  );
  const handleStartMainMission = useCallback(
    (index: number) => engineRef.current?.startMainMission(index),
    []
  );
  const handleRetryMission = useCallback(() => engineRef.current?.retryCurrentMission(), []);
  const handleMissionInteract = useCallback(() => engineRef.current?.triggerSideMissionInteract(), []);

  // Virtual touch control callbacks
  const handleTouchMove = useCallback((x: number, y: number) => engineRef.current?.setTouchMove(x, y), []);
  const handleTouchLookDelta = useCallback((dx: number, dy: number) => engineRef.current?.applyTouchLook(dx, dy), []);
  const handleTouchLookActive = useCallback((active: boolean) => engineRef.current?.setTouchLooking(active), []);
  const handleTouchAttack = useCallback((active: boolean) => engineRef.current?.setTouchAttack(active), []);
  const handleTouchJumpAscend = useCallback((active: boolean) => engineRef.current?.setTouchJumpAscend(active), []);
  const handleTouchDescendBrake = useCallback((active: boolean) => engineRef.current?.setTouchDescendBrake(active), []);
  const handleTouchVehicleToggle = useCallback(() => engineRef.current?.triggerVehicleToggle(), []);
  const handleTouchCycleWeapon = useCallback(() => engineRef.current?.cycleWeapon(), []);

  if (webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-zinc-950 text-zinc-100 p-6">
        <div className="max-w-md border border-white/15 rounded-xl p-6 bg-zinc-900">
          <h1 className="font-display text-xl font-bold">3D Graphics Unavailable</h1>
          <p className="mt-2 text-sm text-zinc-300">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b1118] touch-none">
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={canvasMountRef} className="w-full h-full touch-none" />

      {/* Semantic HUD & Mobile Touch Controls overlay */}
      <GameHUD
        hud={hud}
        touchEnabled={touchEnabled}
        isTouchDevice={isTouchDevice}
        onToggleTouch={handleToggleTouch}
        onStart={handleStart}
        onRespawn={handleRespawn}
        onEquipWeapon={handleEquip}
        onWarpVehicle={handleWarp}
        onToggleCamera={handleCamera}
        onToggleMute={handleMute}
        onToggleAim={handleToggleAim}
        onToggleCrouch={handleToggleCrouch}
        onToggleProne={handleToggleProne}
        onAdvanceMission={handleAdvanceMission}
        onRestartStory={handleRestartStory}
        onTogglePause={handleTogglePause}
        onSetGraphicsQuality={handleSetGraphicsQuality}
        onStartMainMission={handleStartMainMission}
        onRetryMission={handleRetryMission}
        onMissionInteract={handleMissionInteract}
        onTouchMove={handleTouchMove}
        onTouchLookDelta={handleTouchLookDelta}
        onTouchLookActive={handleTouchLookActive}
        onTouchAttackChange={handleTouchAttack}
        onTouchJumpAscendChange={handleTouchJumpAscend}
        onTouchDescendBrakeChange={handleTouchDescendBrake}
        onTouchVehicleToggle={handleTouchVehicleToggle}
        onTouchCycleWeapon={handleTouchCycleWeapon}
      />
    </main>
  );
}
