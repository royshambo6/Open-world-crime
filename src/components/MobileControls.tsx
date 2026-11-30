import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  Car,
  ChevronDown,
  Crosshair,
  LogOut,
  Repeat,
  RotateCw,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { HudSnapshot, WEAPONS } from '../game/types';

export interface MobileControlsProps {
  hud: HudSnapshot;
  onMove: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onLookActive: (active: boolean) => void;
  onAttackChange: (active: boolean) => void;
  onJumpAscendChange: (active: boolean) => void;
  onDescendBrakeChange: (active: boolean) => void;
  onVehicleToggle: () => void;
  onCycleWeapon: () => void;
  onToggleAim: () => void;
  onToggleCrouch: () => void;
  onToggleProne: () => void;
}

const STICK_MAX_RADIUS = 40;
const STICK_DEADZONE = 0.08;

export const MobileControls: React.FC<MobileControlsProps> = ({
  hud,
  onMove,
  onLookDelta,
  onLookActive,
  onAttackChange,
  onJumpAscendChange,
  onDescendBrakeChange,
  onVehicleToggle,
  onCycleWeapon,
  onToggleAim,
  onToggleCrouch,
  onToggleProne,
}) => {
  // Virtual joystick visual & pointer tracking state
  const stickBaseRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [sprinting, setSprinting] = useState(false);

  // Right-half drag-to-look tracking
  const lookPointerId = useRef<number | null>(null);
  const lastLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Active button pressed visual feedback
  const [attackPressed, setAttackPressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);

  // Reset all virtual inputs cleanly on unmount or death
  useEffect(() => {
    if (!hud.alive) {
      stickPointerId.current = null;
      lookPointerId.current = null;
      setKnobOffset({ x: 0, y: 0 });
      setStickActive(false);
      setSprinting(false);
      setAttackPressed(false);
      setJumpPressed(false);
      setBrakePressed(false);
      onMove(0, 0);
      onLookActive(false);
      onAttackChange(false);
      onJumpAscendChange(false);
      onDescendBrakeChange(false);
    }
  }, [
    hud.alive,
    onMove,
    onLookActive,
    onAttackChange,
    onJumpAscendChange,
    onDescendBrakeChange,
  ]);

  useEffect(() => {
    return () => {
      onMove(0, 0);
      onLookActive(false);
      onAttackChange(false);
      onJumpAscendChange(false);
      onDescendBrakeChange(false);
    };
  }, [onMove, onLookActive, onAttackChange, onJumpAscendChange, onDescendBrakeChange]);

  // Update joystick from pointer screen coordinates
  const updateStickFromPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = stickBaseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > STICK_MAX_RADIUS) {
        const s = STICK_MAX_RADIUS / dist;
        dx *= s;
        dy *= s;
      }

      setKnobOffset({ x: dx, y: dy });

      const nx = dx / STICK_MAX_RADIUS;
      const ny = -dy / STICK_MAX_RADIUS; // up on screen = +1 forward
      const mag = Math.hypot(nx, ny);
      if (mag < STICK_DEADZONE) {
        setSprinting(false);
        onMove(0, 0);
      } else {
        setSprinting(mag > 0.82 && ny > 0.35);
        onMove(nx, ny);
      }
    },
    [onMove]
  );

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickPointerId.current !== null) return;
    stickPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setStickActive(true);
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.stopPropagation();
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.stopPropagation();
    stickPointerId.current = null;
    setStickActive(false);
    setSprinting(false);
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0);
  };

  // Right-half drag-anywhere look/aim zone
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    onLookActive(true);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    const dx = e.clientX - lastLookPos.current.x;
    const dy = e.clientY - lastLookPos.current.y;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    onLookDelta(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    lookPointerId.current = null;
    onLookActive(false);
  };

  // Contextual button labels for current mode (on-foot vs ground vs aircraft)
  const vType = hud.activeVehicle?.type ?? null;
  const isAir = vType === 'plane' || vType === 'helicopter';
  const isGroundVeh = vType === 'car' || vType === 'motorcycle' || vType === 'bicycle';

  const weaponShort =
    hud.weapon === 'sniper'
      ? 'Sniper'
      : hud.weapon === 'smg'
        ? 'SMG'
        : hud.weapon === 'shotgun'
          ? 'Shotgun'
          : hud.weapon === 'pistol'
            ? 'Pistol'
            : 'Fists';

  const attackLabel = !vType
    ? WEAPONS[hud.weapon].isMelee
      ? 'Punch'
      : 'Shoot'
    : vType === 'bicycle'
      ? 'Bell'
      : 'Boost';

  const jumpLabel =
    vType === 'helicopter'
      ? 'Ascend'
      : vType === 'plane'
        ? 'Climb'
        : vType === 'bicycle'
          ? 'Hop'
          : vType === 'car' || vType === 'motorcycle'
            ? 'Boost'
            : 'Jump';

  const brakeLabel =
    vType === 'helicopter'
      ? 'Descend'
      : vType === 'plane'
        ? 'Dive'
        : isGroundVeh
          ? 'Brake'
          : 'Reload';

  const canEnterVehicle = !vType && !!hud.nearbyVehicle;
  const vehicleBtnLabel = vType ? 'Exit' : canEnterVehicle ? 'Board' : 'Vehicle';

  // Holdable pointer button helper
  const bindHold = (
    setPressed: (v: boolean) => void,
    onChange: (v: boolean) => void
  ) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setPressed(true);
      onChange(true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      setPressed(false);
      onChange(false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      setPressed(false);
      onChange(false);
    },
  });

  if (!hud.started || !hud.alive) return null;

  return (
    <>
      {/* Right-half full-height drag-anywhere camera / aim touch surface */}
      <div
        className="pointer-events-auto fixed top-0 bottom-0 right-0 left-[40%] z-10 touch-none"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        aria-label="Drag to rotate camera and aim"
      />

      {/* Bottom-Left Smooth Virtual Thumbstick */}
      <div
        className="pointer-events-auto fixed z-20 touch-none"
        style={{
          left: 'max(16px, env(safe-area-inset-left))',
          bottom: 'max(16px, env(safe-area-inset-bottom))',
        }}
      >
        <div
          ref={stickBaseRef}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          className={`relative w-[116px] h-[116px] sm:w-[128px] sm:h-[128px] rounded-full border-2 flex items-center justify-center transition-colors ${
            stickActive
              ? sprinting
                ? 'bg-zinc-950/75 border-amber-400/75'
                : 'bg-zinc-950/75 border-white/40'
              : 'bg-zinc-950/55 border-white/20'
          }`}
          aria-label="Move and steer joystick"
        >
          {/* Subtle inner guide ring & cardinal ticks */}
          <div className="pointer-events-none absolute inset-4 rounded-full border border-white/10" />
          <span className="pointer-events-none absolute top-2 text-[9px] font-semibold tracking-wider text-zinc-400">
            {!vType && sprinting ? 'RUN' : vType ? 'GAS' : 'FWD'}
          </span>
          <span className="pointer-events-none absolute bottom-2 text-[9px] font-medium text-zinc-500">
            {vType ? 'REV' : 'BACK'}
          </span>
          <span className="pointer-events-none absolute left-2.5 text-[9px] font-medium text-zinc-500">
            L
          </span>
          <span className="pointer-events-none absolute right-2.5 text-[9px] font-medium text-zinc-500">
            R
          </span>

          {/* Movable thumb knob */}
          <div
            className={`pointer-events-none w-12 h-12 rounded-full border-2 flex items-center justify-center ${
              stickActive
                ? sprinting
                  ? 'bg-amber-500/90 border-amber-200'
                  : 'bg-zinc-100/90 border-white'
                : 'bg-zinc-200/75 border-white/80'
            }`}
            style={{
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
              transition: stickActive ? 'none' : 'transform 140ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <div className="w-3 h-3 rounded-full bg-zinc-900/50" />
          </div>
        </div>
      </div>

      {/* Bottom-Right Ergonomic Action Button Cluster */}
      <div
        className="pointer-events-auto fixed z-20 flex flex-col items-end gap-2.5 touch-none"
        style={{
          right: 'max(14px, env(safe-area-inset-right))',
          bottom: 'max(14px, env(safe-area-inset-bottom))',
        }}
      >
        {/* Tactical Cover & Optics Row on Right Side: Lie Down + Crouch + Aim/Zoom */}
        {!vType && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onToggleProne();
              }}
              className={`min-w-[52px] h-[50px] px-2 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform cursor-pointer ${
                hud.stance === 'prone'
                  ? 'bg-emerald-400 border-white text-zinc-950 font-bold'
                  : 'bg-zinc-950/84 border-white/22 text-zinc-200'
              }`}
              aria-label="Lie down for cover"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span className="text-[10px] leading-none font-semibold whitespace-nowrap">
                Lie
              </span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onToggleCrouch();
              }}
              className={`min-w-[54px] h-[50px] px-2 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform cursor-pointer ${
                hud.stance === 'crouch'
                  ? 'bg-emerald-400 border-white text-zinc-950 font-bold'
                  : 'bg-zinc-950/84 border-white/22 text-zinc-200'
              }`}
              aria-label="Crouch for cover"
            >
              <ChevronDown className="w-4 h-4" />
              <span className="text-[10px] leading-none font-semibold whitespace-nowrap">
                Crouch
              </span>
            </button>

            {!WEAPONS[hud.weapon].isMelee && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onToggleAim();
                }}
                className={`min-w-[58px] h-[50px] px-2.5 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform cursor-pointer ${
                  hud.aiming
                    ? 'bg-sky-400 border-white text-zinc-950 font-bold'
                    : 'bg-zinc-950/84 border-sky-400/65 text-sky-200'
                }`}
                aria-label="Aim and zoom"
              >
                <ZoomIn className="w-4 h-4" />
                <span className="text-[10px] leading-none font-semibold whitespace-nowrap">
                  {hud.weapon === 'sniper'
                    ? hud.aiming
                      ? '4x On'
                      : 'Scope'
                    : hud.aiming
                      ? 'Zoom'
                      : 'Aim'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Upper utility row: Enter/Exit Vehicle (E) + Cycle Weapon (1-5) */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onVehicleToggle();
            }}
            className={`min-w-[54px] h-[52px] px-2.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform cursor-pointer ${
              vType
                ? 'bg-sky-500/90 border-sky-200 text-zinc-950 font-semibold'
                : canEnterVehicle
                  ? 'bg-amber-500/92 border-amber-200 text-zinc-950 font-semibold'
                  : 'bg-zinc-950/78 border-white/18 text-zinc-300'
            }`}
            aria-label="Enter or exit vehicle"
          >
            {vType ? <LogOut className="w-4 h-4" /> : <Car className="w-4 h-4" />}
            <span className="text-[10px] leading-none font-medium whitespace-nowrap">
              {vehicleBtnLabel}
            </span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onCycleWeapon();
            }}
            className="min-w-[58px] h-[52px] px-2.5 rounded-xl border bg-zinc-950/80 border-white/20 text-zinc-100 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform cursor-pointer"
            aria-label="Switch weapon"
          >
            <Repeat className="w-4 h-4 text-amber-400" />
            <span className="text-[10px] leading-none font-medium whitespace-nowrap">
              {weaponShort}
            </span>
          </button>
        </div>

        {/* Lower primary thumb row: Descend/Brake + Jump/Ascend + Attack/Shoot */}
        <div className="flex items-end gap-2.5">
          {/* Descend / Brake (or Reload on foot) */}
          <button
            type="button"
            {...bindHold(setBrakePressed, onDescendBrakeChange)}
            className={`w-[56px] h-[56px] rounded-full border-2 flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer ${
              brakePressed
                ? 'scale-92 bg-red-500/90 border-red-200 text-white'
                : isAir || isGroundVeh
                  ? 'bg-zinc-950/82 border-red-400/55 text-zinc-100'
                  : 'bg-zinc-950/78 border-white/22 text-zinc-200'
            }`}
            aria-label="Descend or brake"
          >
            {isAir || isGroundVeh ? (
              <ArrowDown className="w-4 h-4" />
            ) : (
              <RotateCw className="w-4 h-4" />
            )}
            <span className="text-[10px] leading-none font-medium whitespace-nowrap">
              {brakeLabel}
            </span>
          </button>

          {/* Jump / Ascend / Climb / Boost */}
          <button
            type="button"
            {...bindHold(setJumpPressed, onJumpAscendChange)}
            className={`w-[58px] h-[58px] rounded-full border-2 flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer ${
              jumpPressed
                ? 'scale-92 bg-sky-400 border-white text-zinc-950'
                : 'bg-zinc-950/82 border-sky-400/60 text-zinc-100'
            }`}
            aria-label="Jump or ascend"
          >
            <ArrowUp className="w-4 h-4" />
            <span className="text-[10px] leading-none font-medium whitespace-nowrap">
              {jumpLabel}
            </span>
          </button>

          {/* Primary Trigger: Attack / Shoot / Boost */}
          <button
            type="button"
            {...bindHold(setAttackPressed, onAttackChange)}
            className={`w-[68px] h-[68px] rounded-full border-2 flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer ${
              attackPressed
                ? 'scale-92 bg-amber-400 border-white text-zinc-950'
                : 'bg-amber-500/92 border-amber-200 text-zinc-950'
            }`}
            aria-label="Attack or shoot"
          >
            {vType ? <Zap className="w-5 h-5" /> : <Crosshair className="w-5 h-5" />}
            <span className="text-[11px] leading-none font-bold whitespace-nowrap">
              {attackLabel}
            </span>
          </button>
        </div>
      </div>
    </>
  );
};
