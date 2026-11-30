import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Bike,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  Flag,
  Flame,
  Gamepad2,
  Pause,
  Plane,
  Play,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
  ZoomIn,
} from 'lucide-react';
import { GraphicsQuality, HudSnapshot, VehicleType, WEAPONS, WeaponId } from '../game/types';
import { MAIN_MISSIONS } from '../game/missions';
import { MobileControls } from './MobileControls';

interface GameHUDProps {
  hud: HudSnapshot;
  touchEnabled: boolean;
  isTouchDevice: boolean;
  onToggleTouch: () => void;
  onStart: () => void;
  onRespawn: () => void;
  onEquipWeapon: (id: WeaponId) => void;
  onWarpVehicle: (type: VehicleType) => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onToggleAim: () => void;
  onToggleCrouch: () => void;
  onToggleProne: () => void;
  onAdvanceMission: () => void;
  onRestartStory: () => void;
  onTogglePause: () => void;
  onSetGraphicsQuality: (q: GraphicsQuality) => void;
  onStartMainMission: (index: number) => void;
  onRetryMission: () => void;
  onMissionInteract: () => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchLookDelta: (dx: number, dy: number) => void;
  onTouchLookActive: (active: boolean) => void;
  onTouchAttackChange: (active: boolean) => void;
  onTouchJumpAscendChange: (active: boolean) => void;
  onTouchDescendBrakeChange: (active: boolean) => void;
  onTouchVehicleToggle: () => void;
  onTouchCycleWeapon: () => void;
}

const GRAPHICS_TIERS: { id: GraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const WEAPON_LIST: WeaponId[] = ['fists', 'pistol', 'smg', 'shotgun', 'sniper'];

const VEHICLE_SHORTCUTS: { type: VehicleType; label: string }[] = [
  { type: 'bicycle', label: 'Bike' },
  { type: 'motorcycle', label: 'Moto' },
  { type: 'car', label: 'Car' },
  { type: 'plane', label: 'Plane' },
  { type: 'helicopter', label: 'Heli' },
];

async function tryLockLandscape(): Promise<void> {
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen().catch(() => {});
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen().catch(() => {});
      }
    }
  } catch {
    // Fullscreen may be disallowed in embedded preview iframes
  }
  try {
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    await orient?.lock?.('landscape');
  } catch {
    // Orientation lock unsupported or restricted by browser
  }
}

function MiniRadar({ hud, compact }: { hud: HudSnapshot; compact: boolean }) {
  const size = compact ? 92 : 124;
  const half = size / 2;
  const range = 115;
  const scale = (half - 7) / range;

  // Rotate blips into player-forward-up frame (forward = (sinY, cosY), right = (-cosY, sinY))
  const sinY = Math.sin(hud.playerYaw);
  const cosY = Math.cos(hud.playerYaw);

  const toRadar = (wx: number, wz: number): [number, number] | null => {
    const dx = wx - hud.playerX;
    const dz = wz - hud.playerZ;
    const fwd = dx * sinY + dz * cosY;
    const right = -dx * cosY + dz * sinY;
    const rx = right * scale;
    const ry = -fwd * scale;
    const d = Math.hypot(rx, ry);
    if (d > half - 5) {
      const clamped = (half - 5) / d;
      return [half + rx * clamped, half + ry * clamped];
    }
    return [half + rx, half + ry];
  };

  return (
    <div
      className="relative rounded-full border border-white/15 bg-zinc-950/82 overflow-hidden"
      style={{ width: size, height: size }}
      aria-label="Tactical Radar"
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={half} cy={half} r={half - 1} fill="none" stroke="rgba(255,255,255,0.08)" />
        <circle cx={half} cy={half} r={half * 0.55} fill="none" stroke="rgba(255,255,255,0.08)" />
        <line x1={half} y1={4} x2={half} y2={size - 4} stroke="rgba(255,255,255,0.07)" />
        <line x1={4} y1={half} x2={size - 4} y2={half} stroke="rgba(255,255,255,0.07)" />

        <path
          d={`M ${half} ${half} L ${half - size * 0.16} ${half - size * 0.27} A ${size * 0.31} ${size * 0.31} 0 0 1 ${half + size * 0.16} ${half - size * 0.27} Z`}
          fill="rgba(245, 158, 11, 0.14)"
        />

        {hud.blips.map((b, idx) => {
          const pt = toRadar(b.x, b.z);
          if (!pt) return null;
          if (b.kind === 'waypoint') {
            return (
              <polygon
                key={`wp-${idx}`}
                points={`${pt[0]},${pt[1] - 5} ${pt[0] + 4.5},${pt[1]} ${pt[0]},${pt[1] + 5} ${pt[0] - 4.5},${pt[1]}`}
                fill="#facc15"
                stroke="#09090b"
                strokeWidth="1"
              />
            );
          }
          if (b.kind === 'mission_enemy') {
            return (
              <polygon
                key={`me-${idx}`}
                points={`${pt[0]},${pt[1] - 4.2} ${pt[0] + 3.8},${pt[1]} ${pt[0]},${pt[1] + 4.2} ${pt[0] - 3.8},${pt[1]}`}
                fill="#ef4444"
                stroke="#09090b"
                strokeWidth="0.9"
              />
            );
          }
          if (b.kind === 'vip') {
            return (
              <circle
                key={`vip-${idx}`}
                cx={pt[0]}
                cy={pt[1]}
                r={3.8}
                fill="#10b981"
                stroke="#09090b"
                strokeWidth="1"
              />
            );
          }
          if (b.kind === 'vehicle') {
            const color =
              b.vehicleType === 'plane' || b.vehicleType === 'helicopter'
                ? '#38bdf8'
                : '#f59e0b';
            return (
              <rect
                key={`v-${idx}`}
                x={pt[0] - 2.4}
                y={pt[1] - 2.4}
                width={4.8}
                height={4.8}
                rx={1}
                fill={color}
              />
            );
          }
          const fill =
            b.kind === 'npc_hostile'
              ? '#ef4444'
              : b.kind === 'npc_flee'
                ? '#facc15'
                : '#cbd5e1';
          return (
            <circle
              key={`n-${idx}`}
              cx={pt[0]}
              cy={pt[1]}
              r={b.kind === 'npc_hostile' ? 2.7 : 1.9}
              fill={fill}
            />
          );
        })}

        <polygon
          points={`${half},${half - 5.5} ${half - 3.8},${half + 4} ${half + 3.8},${half + 4}`}
          fill="#ffffff"
        />
      </svg>
    </div>
  );
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  touchEnabled,
  isTouchDevice,
  onToggleTouch,
  onStart,
  onRespawn,
  onEquipWeapon,
  onWarpVehicle,
  onToggleCamera,
  onToggleMute,
  onToggleAim,
  onToggleCrouch,
  onToggleProne,
  onAdvanceMission,
  onRestartStory,
  onTogglePause,
  onSetGraphicsQuality,
  onStartMainMission,
  onRetryMission,
  onMissionInteract,
  onTouchMove,
  onTouchLookDelta,
  onTouchLookActive,
  onTouchAttackChange,
  onTouchJumpAscendChange,
  onTouchDescendBrakeChange,
  onTouchVehicleToggle,
  onTouchCycleWeapon,
}) => {
  const [dockOpen, setDockOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [isCompactHeight, setIsCompactHeight] = useState(false);
  const [dismissPortraitHint, setDismissPortraitHint] = useState(false);
  const [selectedStartMission, setSelectedStartMission] = useState<number>(1);

  useEffect(() => {
    const checkViewport = () => {
      setIsPortrait(window.innerHeight > window.innerWidth && window.innerWidth < 900);
      setIsCompactHeight(window.innerHeight < 520 || window.innerWidth < 720);
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);
    window.addEventListener('orientationchange', checkViewport);
    return () => {
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('orientationchange', checkViewport);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleStartClick = () => {
    if (isTouchDevice || touchEnabled) {
      void tryLockLandscape();
    }
    if (selectedStartMission === 1) {
      onStart();
    } else {
      onStartMainMission(selectedStartMission);
    }
  };

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const spec = WEAPONS[hud.weapon];
  const gap = Math.round(6 + hud.crosshairSpread * 8);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Subtle red screen vignette when player takes damage */}
      {hud.damageFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background: `radial-gradient(circle at center, transparent 48%, rgba(220, 38, 38, ${hud.damageFlash * 0.48}) 100%)`,
          }}
        />
      )}

      {/* Mobile Touch Controls Layer (sits below top HUD bars & modals) */}
      {touchEnabled && !hud.paused && (
        <MobileControls
          hud={hud}
          onMove={onTouchMove}
          onLookDelta={onTouchLookDelta}
          onLookActive={onTouchLookActive}
          onAttackChange={onTouchAttackChange}
          onJumpAscendChange={onTouchJumpAscendChange}
          onDescendBrakeChange={onTouchDescendBrakeChange}
          onVehicleToggle={onTouchVehicleToggle}
          onCycleWeapon={onTouchCycleWeapon}
          onToggleAim={onToggleAim}
          onToggleCrouch={onToggleCrouch}
          onToggleProne={onToggleProne}
        />
      )}

      {/* Realistic Optical ADS / Scope Overlay for ALL Firearms (Sniper 4.0x, SMG 2.2x Holo, Pistol 1.6x Reflex, Shotgun 1.5x Ghost Ring) */}
      {hud.started && hud.alive && hud.adsWeapon && (
        <div
          className="pointer-events-none fixed inset-0 z-15 flex items-center justify-center"
          style={{
            background:
              hud.adsWeapon === 'sniper'
                ? 'radial-gradient(circle at center, transparent 0%, transparent 33vmin, rgba(5, 8, 12, 0.94) 34.5vmin, rgba(3, 5, 8, 0.99) 100%)'
                : hud.adsWeapon === 'smg'
                  ? 'radial-gradient(circle at center, transparent 0%, transparent 29vmin, rgba(6, 10, 14, 0.72) 33vmin, rgba(4, 6, 10, 0.9) 100%)'
                  : 'radial-gradient(circle at center, transparent 0%, transparent 34vmin, rgba(6, 9, 13, 0.45) 42vmin, rgba(4, 6, 10, 0.76) 100%)',
          }}
        >
          {hud.adsWeapon === 'sniper' && (
            <svg
              className="w-[72vmin] h-[72vmin] max-w-[92vw] max-h-[92vh]"
              viewBox="0 0 400 400"
              aria-label="Sniper 4x optical scope"
            >
              <circle cx="200" cy="200" r="186" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
              <line x1="14" y1="200" x2="188" y2="200" stroke="rgba(18,22,28,0.92)" strokeWidth="1.3" />
              <line x1="212" y1="200" x2="386" y2="200" stroke="rgba(18,22,28,0.92)" strokeWidth="1.3" />
              <line x1="200" y1="14" x2="200" y2="188" stroke="rgba(18,22,28,0.92)" strokeWidth="1.3" />
              <line x1="200" y1="212" x2="200" y2="386" stroke="rgba(18,22,28,0.92)" strokeWidth="1.3" />
              <line x1="14" y1="200" x2="94" y2="200" stroke="rgba(10,12,16,0.96)" strokeWidth="3.2" />
              <line x1="306" y1="200" x2="386" y2="200" stroke="rgba(10,12,16,0.96)" strokeWidth="3.2" />
              <line x1="200" y1="306" x2="200" y2="386" stroke="rgba(10,12,16,0.96)" strokeWidth="3.2" />
              {[-64, -44, -24, 24, 44, 64].map((offset) => (
                <g key={offset}>
                  <line x1={200 + offset} y1={196} x2={200 + offset} y2={204} stroke="rgba(15,18,24,0.9)" strokeWidth="1.3" />
                  <line x1={196} y1={200 + offset} x2={204} y2={200 + offset} stroke="rgba(15,18,24,0.9)" strokeWidth="1.3" />
                </g>
              ))}
              <circle cx="200" cy="200" r="2.2" fill="#ef4444" />
              {hud.hitMarker > 0.05 && (
                <g style={{ opacity: hud.hitMarker }}>
                  <line x1="187" y1="187" x2="195" y2="195" stroke="#ef4444" strokeWidth="2.4" />
                  <line x1="213" y1="187" x2="205" y2="195" stroke="#ef4444" strokeWidth="2.4" />
                  <line x1="187" y1="213" x2="195" y2="205" stroke="#ef4444" strokeWidth="2.4" />
                  <line x1="213" y1="213" x2="205" y2="205" stroke="#ef4444" strokeWidth="2.4" />
                </g>
              )}
            </svg>
          )}

          {hud.adsWeapon === 'smg' && (
            <svg
              className="w-[62vmin] h-[62vmin] max-w-[84vw] max-h-[84vh]"
              viewBox="0 0 320 320"
              aria-label="SMG 2.2x Holographic sight"
            >
              {/* Tactical Holographic Frame Housing */}
              <rect x="44" y="54" width="232" height="212" rx="28" fill="none" stroke="rgba(20,24,30,0.88)" strokeWidth="10" />
              <rect x="48" y="58" width="224" height="204" rx="24" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.2" />
              {/* EOTech-style Holo Ring & Dot */}
              <circle cx="160" cy="160" r="26" fill="none" stroke="rgba(239,68,68,0.85)" strokeWidth="1.8" />
              <line x1="160" y1="126" x2="160" y2="136" stroke="rgba(239,68,68,0.9)" strokeWidth="2" />
              <line x1="160" y1="184" x2="160" y2="194" stroke="rgba(239,68,68,0.9)" strokeWidth="2" />
              <line x1="126" y1="160" x2="136" y2="160" stroke="rgba(239,68,68,0.9)" strokeWidth="2" />
              <line x1="184" y1="160" x2="194" y2="160" stroke="rgba(239,68,68,0.9)" strokeWidth="2" />
              <circle cx="160" cy="160" r="2.6" fill="#ef4444" />
              {hud.hitMarker > 0.05 && (
                <g style={{ opacity: hud.hitMarker }}>
                  <line x1="149" y1="149" x2="155" y2="155" stroke="#facc15" strokeWidth="2.4" />
                  <line x1="171" y1="149" x2="165" y2="155" stroke="#facc15" strokeWidth="2.4" />
                  <line x1="149" y1="171" x2="155" y2="165" stroke="#facc15" strokeWidth="2.4" />
                  <line x1="171" y1="171" x2="165" y2="165" stroke="#facc15" strokeWidth="2.4" />
                </g>
              )}
            </svg>
          )}

          {hud.adsWeapon === 'pistol' && (
            <svg
              className="w-[54vmin] h-[54vmin] max-w-[78vw] max-h-[78vh]"
              viewBox="0 0 280 280"
              aria-label="Pistol 1.6x Tactical Reflex sight"
            >
              {/* Compact Reflex Glass Arch + Iron Sight Alignment Posts */}
              <path
                d="M 52 195 L 52 108 Q 52 56 140 56 Q 228 56 228 108 L 228 195"
                fill="none"
                stroke="rgba(18,22,28,0.85)"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <line x1="88" y1="140" x2="118" y2="140" stroke="rgba(255,255,255,0.65)" strokeWidth="2.2" />
              <line x1="162" y1="140" x2="192" y2="140" stroke="rgba(255,255,255,0.65)" strokeWidth="2.2" />
              <line x1="140" y1="158" x2="140" y2="188" stroke="rgba(255,255,255,0.65)" strokeWidth="2.4" />
              <circle cx="140" cy="140" r="3.2" fill="#22c55e" />
              {hud.hitMarker > 0.05 && (
                <g style={{ opacity: hud.hitMarker }}>
                  <line x1="129" y1="129" x2="135" y2="135" stroke="#ef4444" strokeWidth="2.4" />
                  <line x1="151" y1="129" x2="145" y2="135" stroke="#ef4444" strokeWidth="2.4" />
                  <line x1="129" y1="151" x2="135" y2="145" stroke="#ef4444" strokeWidth="2.4" />
                  <line x1="151" y1="151" x2="145" y2="145" stroke="#ef4444" strokeWidth="2.4" />
                </g>
              )}
            </svg>
          )}

          {hud.adsWeapon === 'shotgun' && (
            <svg
              className="w-[56vmin] h-[56vmin] max-w-[80vw] max-h-[80vh]"
              viewBox="0 0 280 280"
              aria-label="Shotgun 1.5x Ghost-Ring sight"
            >
              <circle cx="140" cy="140" r="88" fill="none" stroke="rgba(16,20,26,0.88)" strokeWidth="9" />
              <circle cx="140" cy="140" r="40" fill="none" stroke="rgba(245,158,11,0.75)" strokeWidth="1.8" strokeDasharray="7 5" />
              <line x1="140" y1="146" x2="140" y2="210" stroke="rgba(22,26,32,0.92)" strokeWidth="4.5" />
              <circle cx="140" cy="140" r="3" fill="#f59e0b" />
              {hud.hitMarker > 0.05 && (
                <g style={{ opacity: hud.hitMarker }}>
                  <line x1="128" y1="128" x2="135" y2="135" stroke="#ef4444" strokeWidth="2.5" />
                  <line x1="152" y1="128" x2="145" y2="135" stroke="#ef4444" strokeWidth="2.5" />
                  <line x1="128" y1="152" x2="135" y2="145" stroke="#ef4444" strokeWidth="2.5" />
                  <line x1="152" y1="152" x2="145" y2="145" stroke="#ef4444" strokeWidth="2.5" />
                </g>
              )}
            </svg>
          )}

          <div className="fixed bottom-32 left-1/2 -translate-x-1/2 font-mono-num text-[11px] tracking-wider text-sky-300 bg-zinc-950/85 border border-white/15 px-2.5 py-0.5 rounded">
            {hud.adsWeapon === 'sniper'
              ? '4.0x OPTIC'
              : hud.adsWeapon === 'smg'
                ? '2.2x HOLO'
                : hud.adsWeapon === 'pistol'
                  ? '1.6x REFLEX'
                  : '1.5x GHOST'}
          </div>
        </div>
      )}

      {/* Top-Left Minimal Player Vitals & Weapon Readout */}
      {hud.started && (
        <div
          className="fixed z-30 flex flex-col gap-1.5 bg-zinc-950/82 border border-white/10 rounded-lg px-3 py-2 sm:px-4 sm:py-3 min-w-[172px] sm:min-w-[232px]"
          style={{
            top: 'max(10px, env(safe-area-inset-top))',
            left: 'max(10px, env(safe-area-inset-left))',
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="font-display text-xs sm:text-sm font-semibold tracking-wide text-zinc-100 whitespace-nowrap">
              Suncoast
            </span>
            <span className="font-mono-num text-[11px] sm:text-xs text-zinc-400">
              KO {hud.takedowns}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[11px] sm:text-xs text-zinc-300">
              <span>Health</span>
              <span className="font-mono-num font-semibold text-zinc-100">{hud.hp}</span>
            </div>
            <div className="h-1.5 sm:h-2 w-full rounded-sm bg-zinc-800 overflow-hidden">
              <div
                className="h-full transition-transform duration-100 origin-left"
                style={{
                  transform: `scaleX(${hpPct / 100})`,
                  backgroundColor: hpPct > 35 ? '#22c55e' : '#ef4444',
                }}
              />
            </div>

            {!hud.activeVehicle && (
              <div className="h-1 w-full rounded-sm bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 origin-left"
                  style={{ transform: `scaleX(${hud.stamina / 100})` }}
                />
              </div>
            )}
          </div>

          <div className="pt-1 border-t border-white/10 flex flex-col gap-1.5 text-[11px] sm:text-xs">
            {hud.activeVehicle ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-amber-400 truncate max-w-[96px] sm:max-w-[130px]">
                    {hud.activeVehicle.label}
                  </span>
                  <span className="font-mono-num text-zinc-100 whitespace-nowrap">
                    {hud.activeVehicle.speedKmh} km/h
                    {(hud.activeVehicle.type === 'plane' || hud.activeVehicle.type === 'helicopter') && (
                      <span className="text-sky-400"> · {hud.activeVehicle.altitudeM}m</span>
                    )}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span>{hud.activeVehicle.destroyed ? 'Wrecked' : 'Hull'}</span>
                    <span className="font-mono-num text-zinc-200">
                      {hud.activeVehicle.hp}/{hud.activeVehicle.maxHp}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-sm bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full transition-transform duration-100 origin-left"
                      style={{
                        transform: `scaleX(${Math.max(0, Math.min(1, hud.activeVehicle.hp / Math.max(1, hud.activeVehicle.maxHp)))})`,
                        backgroundColor:
                          hud.activeVehicle.hp / Math.max(1, hud.activeVehicle.maxHp) > 0.6
                            ? '#38bdf8'
                            : hud.activeVehicle.hp / Math.max(1, hud.activeVehicle.maxHp) > 0.3
                              ? '#f59e0b'
                              : '#ef4444',
                      }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-zinc-200">
                  {spec.name}
                  {hud.stance !== 'stand' && (
                    <span className="ml-1.5 text-[10px] font-semibold text-emerald-400">
                      {hud.stance === 'prone' ? 'Prone' : 'Crouch'}
                    </span>
                  )}
                </span>
                <span className="font-mono-num text-zinc-100">
                  {spec.isMelee
                    ? 'Melee'
                    : hud.reloading
                      ? `${Math.round(hud.reloadProgress * 100)}%`
                      : `${hud.ammo}/${hud.magSize}`}
                </span>
              </div>
            )}
          </div>

          {(hud.wantedLevel > 0 || hud.hostilesCount > 0) && (
            <div className="flex items-center justify-between text-[11px] sm:text-xs text-red-400 pt-1 border-t border-white/10">
              <span className="flex items-center gap-1 font-medium whitespace-nowrap">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                Alert {Math.max(1, hud.wantedLevel)}
              </span>
              <span className="font-mono-num text-zinc-300 whitespace-nowrap">
                {hud.hostilesCount} hostile
              </span>
            </div>
          )}
        </div>
      )}

      {/* Top-Center Mission Tracker Banner ('Operation: Suncoast Takedown') + Touch Toolbar */}
      {hud.started && (
        <div
          className="pointer-events-auto fixed left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 max-w-[calc(100vw-240px)] sm:max-w-[440px]"
          style={{ top: 'max(10px, env(safe-area-inset-top))' }}
        >
          {/* Active Mission Tracker Card */}
          <div className="w-full bg-zinc-950/88 rounded-lg px-3 py-1.5 sm:px-3.5 sm:py-2 border border-amber-400/40">
            <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px]">
              <span className="flex items-center gap-1.5 font-display font-semibold truncate text-amber-400">
                <Flag className="w-3 h-3 shrink-0" />
                Mission {hud.mission.missionIndex}/{hud.mission.totalMissions}: {hud.mission.title}
              </span>
              <div className="flex items-center gap-1.5 shrink-0 font-mono-num">
                {hud.mission.timerSec !== null && (
                  <span
                    className={`font-bold ${
                      hud.mission.timerSec <= 10 ? 'text-red-400' : 'text-amber-300'
                    }`}
                  >
                    {hud.mission.timerSec}s
                  </span>
                )}
                <span className="text-zinc-200 font-semibold">{hud.mission.progressText}</span>
                {hud.mission.distanceM !== null && (
                  <span className="text-sky-400">{hud.mission.distanceM}m</span>
                )}
              </div>
            </div>
            <p className="mt-0.5 text-[11px] sm:text-xs text-zinc-200 leading-snug line-clamp-2">
              {hud.mission.objective}
            </p>
            {hud.mission.vipHpPct !== undefined && hud.mission.vipHpPct !== null && (
              <div className="mt-1.5 flex items-center gap-2 text-[10px] text-emerald-300">
                <span className="font-semibold whitespace-nowrap">VIP Health</span>
                <div className="flex-1 h-1.5 rounded-sm bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full origin-left transition-transform duration-100"
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(1, hud.mission.vipHpPct / 100))})`,
                      backgroundColor: hud.mission.vipHpPct > 40 ? '#10b981' : '#ef4444',
                    }}
                  />
                </div>
                <span className="font-mono-num font-semibold">{hud.mission.vipHpPct}%</span>
              </div>
            )}
            {hud.mission.stealthAlertPct !== undefined &&
              hud.mission.stealthAlertPct !== null &&
              hud.mission.stealthAlertPct > 0 && (
                <div className="mt-1.5 flex items-center gap-2 text-[10px] text-amber-300">
                  <span className="font-semibold whitespace-nowrap">Detection</span>
                  <div className="flex-1 h-1.5 rounded-sm bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full origin-left transition-transform duration-75"
                      style={{
                        transform: `scaleX(${Math.max(0, Math.min(1, hud.mission.stealthAlertPct / 100))})`,
                        backgroundColor: hud.mission.stealthAlertPct > 65 ? '#ef4444' : '#f59e0b',
                      }}
                    />
                  </div>
                  <span className="font-mono-num font-semibold">{hud.mission.stealthAlertPct}%</span>
                </div>
              )}
          </div>

          {/* Compact Touch Toolbar (stacked cleanly below Mission Tracker when touch controls are active) */}
          {touchEnabled && (
            <div className="flex items-center gap-1 bg-zinc-950/82 border border-white/12 rounded-lg p-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="px-2.5 py-1 rounded-md text-xs font-medium text-zinc-100 bg-zinc-900 hover:bg-zinc-800 whitespace-nowrap cursor-pointer"
              >
                {mobileMenuOpen ? 'Close Vehicles' : 'Vehicles'}
              </button>
              <button
                type="button"
                onClick={onToggleCamera}
                className="p-1.5 rounded-md text-zinc-200 bg-zinc-900 hover:bg-zinc-800 cursor-pointer"
                title="Camera View"
                aria-label="Toggle camera view"
              >
                <Eye className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                className="p-1.5 rounded-md text-zinc-200 bg-zinc-900 hover:bg-zinc-800 cursor-pointer"
                title="Audio"
                aria-label="Toggle audio"
              >
                {hud.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onTogglePause}
                className="p-1.5 rounded-md text-zinc-200 bg-zinc-900 hover:bg-zinc-800 cursor-pointer"
                title="Pause & Graphics Settings"
                aria-label="Pause game"
              >
                <Pause className="w-4 h-4 text-amber-400" />
              </button>
              {!isTouchDevice && (
                <button
                  type="button"
                  onClick={onToggleTouch}
                  className="px-2 py-1 rounded-md text-xs font-medium text-amber-400 bg-zinc-900 hover:bg-zinc-800 whitespace-nowrap cursor-pointer"
                  title="Hide Touch Overlay"
                >
                  Desktop
                </button>
              )}
            </div>
          )}

          {touchEnabled && mobileMenuOpen && (
            <div className="flex flex-wrap items-center justify-center gap-1 bg-zinc-950/92 border border-white/15 rounded-lg p-1.5 max-w-[90vw]">
              {VEHICLE_SHORTCUTS.map((vs) => {
                const active = hud.activeVehicle?.type === vs.type;
                const Icon =
                  vs.type === 'plane' || vs.type === 'helicopter'
                    ? Plane
                    : vs.type === 'car'
                      ? Car
                      : Bike;
                return (
                  <button
                    key={vs.type}
                    type="button"
                    onClick={() => {
                      onWarpVehicle(vs.type);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-1 px-2.5 py-2 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-zinc-950 font-semibold'
                        : 'bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {vs.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Non-blocking Landscape Recommendation Bar when playing on portrait smartphone */}
          {touchEnabled && isTouchDevice && isPortrait && !dismissPortraitHint && (
            <div className="flex items-center gap-2 bg-zinc-950/90 border border-amber-400/45 rounded-lg px-2.5 py-1.5 text-[11px] text-zinc-200">
              <Smartphone className="w-3.5 h-3.5 text-amber-400 rotate-90 shrink-0" />
              <span className="whitespace-nowrap">Rotate for landscape</span>
              <button
                type="button"
                onClick={() => void tryLockLandscape()}
                className="px-2 py-0.5 rounded bg-amber-500 text-zinc-950 font-semibold whitespace-nowrap cursor-pointer"
              >
                Lock
              </button>
              <button
                type="button"
                onClick={() => setDismissPortraitHint(true)}
                className="px-1 text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Dismiss rotate hint"
              >
                ×
              </button>
            </div>
          )}
        </div>
      )}

      {/* Top-Right Compact Radar Minimap */}
      {hud.started && (
        <div
          className="fixed z-30 flex flex-col items-end gap-1"
          style={{
            top: 'max(10px, env(safe-area-inset-top))',
            right: 'max(10px, env(safe-area-inset-right))',
          }}
        >
          <MiniRadar hud={hud} compact={isCompactHeight} />
          {!isCompactHeight && (
            <div className="flex items-center gap-2 text-[11px] text-zinc-300 bg-zinc-950/75 px-2.5 py-1 rounded border border-white/10">
              <span className="text-amber-400">Ground</span>
              <span aria-hidden="true">·</span>
              <span className="text-sky-400">Air</span>
              <span aria-hidden="true">·</span>
              <span className="text-red-400">Hostile</span>
            </div>
          )}
        </div>
      )}

      {/* Projected 2D Human NPC Speech Callouts */}
      {hud.started &&
        hud.npcCallouts.map((c) => (
          <div
            key={c.id}
            className="fixed z-20 -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap border"
            style={{
              left: `${c.screenX}px`,
              top: `${c.screenY}px`,
              backgroundColor: 'rgba(12, 16, 22, 0.85)',
              borderColor: c.hostile ? 'rgba(239, 68, 68, 0.5)' : 'rgba(255, 255, 255, 0.16)',
              color: c.hostile ? '#fca5a5' : '#f4f4f5',
            }}
          >
            {c.text}
          </div>
        ))}

      {/* Projected 3D Side-Mission Enemy & VIP Target Markers (Rooftop Shooters, 300m Boss, VIP) */}
      {hud.started &&
        hud.alive &&
        hud.enemyMarkers.map((m) => (
          <div
            key={`em-${m.id}`}
            className="pointer-events-none fixed z-20 -translate-x-1/2 -translate-y-full flex flex-col items-center gap-0.5"
            style={{ left: `${m.screenX}px`, top: `${m.screenY}px` }}
          >
            <div
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-semibold whitespace-nowrap border ${
                m.isFriendly
                  ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-300'
                  : 'bg-red-950/90 border-red-400/75 text-red-200'
              }`}
            >
              {m.label} · {m.distanceM}m
            </div>
            <div
              className={`w-2 h-2 rotate-45 border ${
                m.isFriendly
                  ? 'bg-emerald-400 border-emerald-950'
                  : 'bg-red-500 border-red-950'
              }`}
            />
          </div>
        ))}

      {/* Dynamic Center Crosshair (On Foot, hidden while Optical ADS sight is active) */}
      {hud.started && hud.alive && !hud.activeVehicle && !hud.adsWeapon && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20">
          <div className="relative w-12 h-12 flex items-center justify-center">
            <div className="w-1 h-1 rounded-full bg-white" />
            <div
              className="absolute w-2.5 h-[2px] bg-white/90"
              style={{ transform: `translateX(${-gap - 4}px)` }}
            />
            <div
              className="absolute w-2.5 h-[2px] bg-white/90"
              style={{ transform: `translateX(${gap + 4}px)` }}
            />
            <div
              className="absolute h-2.5 w-[2px] bg-white/90"
              style={{ transform: `translateY(${-gap - 4}px)` }}
            />
            <div
              className="absolute h-2.5 w-[2px] bg-white/90"
              style={{ transform: `translateY(${gap + 4}px)` }}
            />
            {hud.hitMarker > 0.05 && (
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                className="absolute"
                style={{ opacity: hud.hitMarker }}
              >
                <line x1="4" y1="4" x2="9" y2="9" stroke="#ef4444" strokeWidth="2.2" />
                <line x1="18" y1="4" x2="13" y2="9" stroke="#ef4444" strokeWidth="2.2" />
                <line x1="4" y1="18" x2="9" y2="13" stroke="#ef4444" strokeWidth="2.2" />
                <line x1="18" y1="18" x2="13" y2="13" stroke="#ef4444" strokeWidth="2.2" />
              </svg>
            )}
          </div>
        </div>
      )}

      {/* Right-Side Tactical Action Column for Desktop & Hybrid Play (Aim/Zoom + Crouch + Lie Down) */}
      {hud.started && hud.alive && !touchEnabled && !hud.activeVehicle && (
        <div className="pointer-events-auto fixed right-4 top-1/2 -translate-y-1/2 z-30 flex flex-col gap-2">
          {!spec.isMelee && (
            <button
              type="button"
              onClick={onToggleAim}
              className={`min-w-[74px] px-3 py-2 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                hud.aiming
                  ? 'bg-sky-400 border-white text-zinc-950 font-semibold'
                  : 'bg-zinc-950/85 border-sky-400/55 text-zinc-100 hover:border-sky-300'
              }`}
              title="Aim / Zoom (Right-Click)"
              aria-label="Aim and zoom"
            >
              <ZoomIn className="w-4 h-4" />
              <span className="text-[11px] leading-none font-semibold whitespace-nowrap">
                {hud.weapon === 'sniper'
                  ? hud.aiming
                    ? '4x On'
                    : 'Scope'
                  : hud.aiming
                    ? 'Zoom On'
                    : 'Aim'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCrouch}
            className={`min-w-[74px] px-3 py-2 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              hud.stance === 'crouch'
                ? 'bg-emerald-400 border-white text-zinc-950 font-semibold'
                : 'bg-zinc-950/85 border-white/20 text-zinc-200 hover:border-white/40'
            }`}
            title="Crouch behind cover (C)"
            aria-label="Crouch"
          >
            <ChevronDown className="w-4 h-4" />
            <span className="text-[11px] leading-none font-semibold whitespace-nowrap">
              Crouch
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleProne}
            className={`min-w-[74px] px-3 py-2 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              hud.stance === 'prone'
                ? 'bg-emerald-400 border-white text-zinc-950 font-semibold'
                : 'bg-zinc-950/85 border-white/20 text-zinc-200 hover:border-white/40'
            }`}
            title="Lie down prone for cover (Z)"
            aria-label="Lie down"
          >
            <ArrowDownToLine className="w-4 h-4" />
            <span className="text-[11px] leading-none font-semibold whitespace-nowrap">
              Lie Down
            </span>
          </button>
        </div>
      )}

      {/* Contextual Prompt & Status Line */}
      {hud.started && hud.alive && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-25 flex flex-col items-center gap-1.5 ${
            touchEnabled ? 'bottom-6' : 'bottom-28'
          }`}
        >
          {hud.mission.interactPrompt && (
            <button
              type="button"
              onClick={onMissionInteract}
              className="pointer-events-auto inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold px-4 py-2 rounded-lg text-xs shadow-lg cursor-pointer whitespace-nowrap"
            >
              <Flame className="w-4 h-4 shrink-0" />
              {hud.mission.interactPrompt}
            </button>
          )}
          {hud.nearbyVehicle && !hud.activeVehicle && !touchEnabled && (
            <div className="bg-zinc-950/90 border border-amber-400/50 text-zinc-100 px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap">
              Press <span className="font-mono-num text-amber-400 font-semibold">E</span> to board {hud.nearbyVehicle.label}
            </div>
          )}
          {hud.nearbyVehicle && !hud.activeVehicle && touchEnabled && (
            <div className="bg-zinc-950/88 border border-amber-400/50 text-zinc-100 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap">
              Tap <span className="text-amber-400 font-semibold">Board</span> for {hud.nearbyVehicle.label}
            </div>
          )}
          {hud.statusBanner && (
            <div className="bg-zinc-950/82 border border-white/10 text-zinc-200 px-3 py-1 rounded text-xs whitespace-nowrap max-w-[60vw] truncate">
              {hud.statusBanner}
            </div>
          )}
        </div>
      )}

      {/* Unified Collapsible Desktop Bottom Dock (hidden while Touch Controls are active so thumbs stay unobstructed) */}
      {hud.started && !touchEnabled && (
        <div className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center max-w-[95vw]">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="mb-1.5 flex items-center gap-1.5 px-3 py-1 rounded-md bg-zinc-950/88 border border-white/12 text-xs font-medium text-zinc-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer whitespace-nowrap"
          >
            {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            {dockOpen ? 'Hide Controls (H)' : 'Show Controls (H)'}
          </button>

          {dockOpen && (
            <div className="flex flex-wrap items-center justify-center gap-2 bg-zinc-950/88 border border-white/12 rounded-xl px-3.5 py-2.5">
              {/* Weapons Segmented Controls */}
              <div className="flex items-center gap-1 bg-zinc-900/90 p-1 rounded-lg border border-white/8">
                {WEAPON_LIST.map((wid) => {
                  const w = WEAPONS[wid];
                  const active = hud.weapon === wid && !hud.activeVehicle;
                  return (
                    <button
                      key={wid}
                      type="button"
                      onClick={() => onEquipWeapon(wid)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                      }`}
                    >
                      <span className="font-mono-num opacity-75 mr-1">{w.key}</span>
                      {w.id === 'sniper'
                        ? 'Sniper'
                        : w.id === 'smg'
                          ? 'SMG'
                          : w.id === 'shotgun'
                            ? 'Shotgun'
                            : w.id === 'pistol'
                              ? 'Pistol'
                              : 'Fists'}
                    </button>
                  );
                })}
              </div>

              <div className="h-6 w-px bg-white/10 hidden sm:block" />

              {/* Instant Ride / Board Any of the 5 Vehicles */}
              <div className="flex items-center gap-1 bg-zinc-900/90 p-1 rounded-lg border border-white/8">
                {VEHICLE_SHORTCUTS.map((vs) => {
                  const active = hud.activeVehicle?.type === vs.type;
                  const Icon =
                    vs.type === 'plane' || vs.type === 'helicopter'
                      ? Plane
                      : vs.type === 'car'
                        ? Car
                        : Bike;
                  return (
                    <button
                      key={vs.type}
                      type="button"
                      onClick={() => onWarpVehicle(vs.type)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-sky-500 text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      {vs.label}
                    </button>
                  );
                })}
              </div>

              <div className="h-6 w-px bg-white/10 hidden sm:block" />

              {/* Utility Buttons */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-zinc-900 border border-white/10 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  title="Switch Camera Distance (V)"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {hud.cameraMode === 'third' ? 'Wide' : 'Close'}
                </button>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-zinc-900 border border-white/10 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  title="Toggle Audio (M)"
                >
                  {hud.muted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {hud.muted ? 'Muted' : 'Sound'}
                </button>
                <button
                  type="button"
                  onClick={onToggleTouch}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-zinc-900 border border-white/10 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  title="Enable Mobile Touch Controls Overlay"
                >
                  <Gamepad2 className="w-3.5 h-3.5 text-amber-400" />
                  Touch
                </button>
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-zinc-900 border border-white/10 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  title="Pause & Graphics Settings (P / Esc)"
                >
                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                  Pause
                </button>
              </div>

              {/* Compact Key Legend */}
              <div className="w-full text-center text-[11px] text-zinc-400 pt-0.5">
                {hud.activeVehicle?.type === 'plane'
                  ? 'W/S Throttle · Space Climb · C Dive · A/D Bank · Shift Boost · E Exit'
                  : hud.activeVehicle?.type === 'helicopter'
                    ? 'Space Ascend · C Descend · W/S Pitch · A/D Yaw · Q/Z Strafe · E Exit'
                    : hud.activeVehicle
                      ? 'W/S Drive · A/D Steer · Shift Boost · Space Brake/Hop · E Exit'
                      : 'WASD Move · C Crouch · Z Lie Down · Space Jump · Click Shoot · Right-Click Optical Zoom · R Reload · E Vehicle'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Responsive Start Overlay — Single Unified 12-Mission Campaign ('Operation: Suncoast Takedown') */}
      {!hud.started && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/50 p-3 sm:p-6">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-zinc-950/94 border border-white/15 rounded-xl p-4 sm:p-6 text-left shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                  Suncoast Sandbox
                </h1>
                <div className="mt-0.5 text-xs font-semibold text-amber-400">
                  Operation: Suncoast Takedown · 12-Mission Storyline
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleTouch}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  touchEnabled
                    ? 'bg-amber-500/18 border-amber-400/50 text-amber-300'
                    : 'bg-zinc-900 border-white/12 text-zinc-300 hover:text-white'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                {touchEnabled ? 'Touch On' : 'Touch Off'}
              </button>
            </div>

            <p className="mt-3 text-xs sm:text-sm leading-relaxed text-zinc-300">
              Take down the Syndicate across 12 sequential missions—from downtown stealth, docks sabotage, and VIP escort to multi-vehicle races, airfield heists, rooftop blackouts, and the final skyscraper showdown.
            </p>

            {touchEnabled ? (
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:text-xs text-zinc-300 border-t border-white/10 pt-3">
                <div><span className="font-semibold text-amber-400">Left Stick</span> — Walk, Run &amp; Steer</div>
                <div><span className="font-semibold text-amber-400">Right Drag</span> — Look &amp; Aim</div>
                <div><span className="font-semibold text-amber-400">Aim / Crouch / Lie</span> — Optics &amp; Cover</div>
                <div><span className="font-semibold text-amber-400">Board / Weapon</span> — Vehicles &amp; Loadout</div>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:text-xs text-zinc-300 border-t border-white/10 pt-3">
                <div><span className="font-mono-num text-amber-400">WASD + C / Z</span> — Move, Crouch &amp; Prone</div>
                <div><span className="font-mono-num text-amber-400">1–5 / Right-Click</span> — Guns &amp; Optical Zoom</div>
                <div><span className="font-mono-num text-amber-400">E / Vehicles</span> — Bikes, Cars &amp; Aircraft</div>
                <div><span className="font-mono-num text-amber-400">Beacons</span> — 12 Story Missions</div>
              </div>
            )}

            {/* Graphics Quality Selector (Low / Medium / High) */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                Graphics:
              </span>
              <div className="inline-flex items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-white/10">
                {GRAPHICS_TIERS.map((tier) => {
                  const active = hud.graphicsQuality === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => onSetGraphicsQuality(tier.id)}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                      }`}
                    >
                      {tier.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Mission Select Dropdown for Replaying Any Stage (1-12) */}
            <div className="mt-3 border-t border-white/10 pt-3">
              <label
                htmlFor="mission-select-dropdown"
                className="block text-[11px] font-medium text-zinc-400 mb-1.5"
              >
                Mission Select (replay any stage)
              </label>
              <select
                id="mission-select-dropdown"
                value={selectedStartMission}
                onChange={(e) => setSelectedStartMission(Number(e.target.value))}
                className="w-full rounded-lg bg-zinc-900 border border-white/15 px-3 py-2 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                {MAIN_MISSIONS.map((m) => (
                  <option key={m.index} value={m.index} className="bg-zinc-950 text-zinc-100">
                    Mission {m.index}: {m.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleStartClick}
                className="flex-1 min-h-[44px] px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                {selectedStartMission === 1
                  ? 'Start Story Campaign'
                  : `Play Mission ${selectedStartMission}: ${MAIN_MISSIONS[selectedStartMission - 1].title}`}
              </button>
              {isTouchDevice && isPortrait && (
                <button
                  type="button"
                  onClick={() => void tryLockLandscape()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 border border-white/15 text-zinc-200 hover:text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Smartphone className="w-4 h-4 rotate-90 text-amber-400" />
                  Landscape
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu Overlay (Options & Live Graphics Toggle) */}
      {hud.started && hud.paused && hud.alive && hud.mission.status === 'active' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/55 p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-zinc-950/94 border border-white/15 rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
              <span className="font-mono-num text-[11px] font-semibold text-amber-400">
                Mission {hud.mission.missionIndex}/{hud.mission.totalMissions}
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {hud.mission.title} — {hud.mission.objective}
            </p>

            {/* Graphics Quality Toggle */}
            <div className="mt-4 border-t border-white/10 pt-3.5">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-300 mb-2">
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                  Graphics
                </span>
                <span className="text-[11px] text-zinc-400 capitalize">{hud.graphicsQuality}</span>
              </div>
              <div className="grid grid-cols-3 gap-1 bg-zinc-900 p-1 rounded-lg border border-white/10">
                {GRAPHICS_TIERS.map((tier) => {
                  const active = hud.graphicsQuality === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => onSetGraphicsQuality(tier.id)}
                      className={`py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                      }`}
                    >
                      {tier.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-400">
                {hud.graphicsQuality === 'low'
                  ? 'Max FPS: 1x pixel ratio, fast contact shadows, bloom off.'
                  : hud.graphicsQuality === 'medium'
                    ? 'Balanced (mobile default): soft 1024px shadows, subtle bloom, capped pixel ratio.'
                    : 'Full fidelity: crisp 2048px shadows, subtle bloom, rich reflections & sparks.'}
              </p>
            </div>

            {/* Quick Audio & Touch Toggles */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleMute}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-zinc-900 border border-white/10 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                {hud.muted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-amber-400" />}
                {hud.muted ? 'Audio Muted' : 'Audio On'}
              </button>
              <button
                type="button"
                onClick={onToggleTouch}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-zinc-900 border border-white/10 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <Gamepad2 className="w-3.5 h-3.5 text-amber-400" />
                {touchEnabled ? 'Touch On' : 'Touch Off'}
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={onRetryMission}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-zinc-900 border border-white/15 text-zinc-200 hover:text-white hover:bg-zinc-800 text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry Stage
              </button>
              <button
                type="button"
                onClick={() => {
                  onTogglePause();
                  onRestartStory();
                }}
                className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900/70 border border-white/10 text-zinc-400 hover:text-white hover:bg-zinc-800 text-xs font-medium cursor-pointer"
              >
                Restart Campaign from Mission 1
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mission Complete Popup (Stages 1–11 with Next Mission auto-advance button) */}
      {hud.started && hud.alive && hud.mission.status === 'stage_complete' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/60 p-4">
          <div className="max-w-md w-full bg-zinc-950/95 rounded-xl p-5 sm:p-6 text-center shadow-2xl border border-amber-400/50">
            <div className="mx-auto w-11 h-11 rounded-full flex items-center justify-center border bg-amber-500/18 border-amber-400/45 text-amber-400">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="mt-2.5 text-[11px] font-mono-num uppercase tracking-wider text-amber-400">
              {hud.mission.campaignTitle} · Mission {hud.mission.missionIndex}/{hud.mission.totalMissions}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              Mission Complete: {hud.mission.title}
            </h2>
            <p className="mt-2 text-sm text-zinc-300 leading-relaxed">
              {hud.mission.stageCompleteSummary}
            </p>
            <div className="mt-4 h-1.5 w-full rounded-sm bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-transform duration-300 origin-left"
                style={{ transform: `scaleX(${hud.mission.missionIndex / hud.mission.totalMissions})` }}
              />
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onAdvanceMission}
                className="min-h-[44px] px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                Next Mission{hud.mission.nextMissionTitle ? `: ${hud.mission.nextMissionTitle}` : ''}
              </button>
              <button
                type="button"
                onClick={onRetryMission}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-zinc-900 border border-white/15 text-zinc-200 hover:text-white text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Replay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mission Failed Popup */}
      {hud.started && hud.alive && hud.mission.status === 'failed' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/65 p-4">
          <div className="max-w-md w-full bg-zinc-950/95 border border-red-500/50 rounded-xl p-5 sm:p-6 text-center shadow-2xl">
            <div className="mx-auto w-11 h-11 rounded-full bg-red-500/18 border border-red-400/45 flex items-center justify-center text-red-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="mt-2.5 text-[11px] font-mono-num uppercase tracking-wider text-red-400">
              Mission {hud.mission.missionIndex} Failed
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              {hud.mission.title}
            </h2>
            <p className="mt-2 text-sm text-zinc-300 leading-relaxed">
              {hud.mission.failReason}
            </p>
            <div className="mt-5 flex items-center justify-center">
              <button
                type="button"
                onClick={onRetryMission}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Retry Mission
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grand Finale Victory Screen ('You Saved Suncoast City!') */}
      {hud.started && hud.mission.status === 'victory' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/75 p-4">
          <div className="max-w-md w-full bg-zinc-950/96 border border-amber-400/60 rounded-xl p-6 sm:p-7 text-center shadow-2xl">
            <div className="mx-auto w-14 h-14 rounded-full bg-amber-500/20 border border-amber-400/55 flex items-center justify-center text-amber-400">
              <Trophy className="w-7 h-7" />
            </div>
            <div className="mt-3 text-xs font-mono-num uppercase tracking-wider text-amber-400">
              {hud.mission.campaignTitle} — Complete
            </div>
            <h2 className="mt-1 font-display text-3xl font-bold text-white">
              You Saved Suncoast City!
            </h2>
            <p className="mt-2.5 text-sm text-zinc-300 leading-relaxed">
              You dismantled every Syndicate operation from downtown alleys and docks to the darkened skyline helipad and defeated the Syndicate Crime Lord. All 12 missions cleared!
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs bg-zinc-900/90 border border-white/10 rounded-lg p-3">
              <div>
                <div className="text-zinc-400">Missions Cleared</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-amber-400">
                  {hud.mission.totalMissions} / {hud.mission.totalMissions}
                </div>
              </div>
              <div>
                <div className="text-zinc-400">Total Takedowns</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-white">{hud.takedowns}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onRestartStory}
              className="mt-5 min-h-[46px] inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Replay Story
            </button>
          </div>
        </div>
      )}

      {/* Respawn Overlay */}
      {hud.started && !hud.alive && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/65 p-4">
          <div className="max-w-sm w-full bg-zinc-950/95 border border-red-500/35 rounded-xl p-5 sm:p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-white">Knocked Out</h2>
            <p className="mt-2 text-sm text-zinc-300">
              You took down <span className="font-mono-num text-white font-semibold">{hud.takedowns}</span> opponents across Suncoast.
            </p>
            <button
              type="button"
              onClick={onRespawn}
              className="mt-5 min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Respawn
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
