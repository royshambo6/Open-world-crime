import * as THREE from 'three';
import { VehicleEntity } from './types';
import { WorldData } from './world';

export interface VehicleInput {
  forward: number; // -1..1 (W/S)
  turn: number; // -1..1 (A/D, +1 = left, -1 = right)
  strafe: number; // -1..1 (Q/Z for heli)
  up: boolean; // Space
  down: boolean; // C / Control
  boost: boolean; // Shift
}

export interface VehiclePhysicsResult {
  collisionDamage: number;
  hardLandingDamage: number;
  crashIntensity: number;
}

const GRAVITY = 13.5; // Realistic crisp 3D game gravity (m/s^2)
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _prevPos = new THREE.Vector3();

/**
 * Updates realistic physics, gravity, building-roof landings, and impact damage for all 5 vehicle classes
 */
export function updateVehiclePhysics(
  v: VehicleEntity,
  input: VehicleInput | null,
  dt: number,
  world: WorldData
): VehiclePhysicsResult {
  let collisionDamage = 0;
  let hardLandingDamage = 0;
  let crashIntensity = 0;

  // Destroyed vehicles cannot be powered — they coast or fall under real gravity
  const active = input !== null && !v.destroyed;
  const effInput = active ? input : null;
  v.engineOn = active;

  // Engine performance degrades smoothly when heavily damaged
  const hpRatio = v.maxHp > 0 ? Math.max(0, v.hp / v.maxHp) : 0;
  const perfScale = v.destroyed ? 0 : hpRatio < 0.55 ? 0.58 + (hpRatio / 0.55) * 0.42 : 1.0;

  _prevPos.copy(v.position);
  const groundY = world.getGroundHeight(v.position.x, v.position.z, v.position.y);

  if (v.type === 'bicycle' || v.type === 'motorcycle' || v.type === 'car') {
    const isBike = v.type === 'bicycle';
    const isMoto = v.type === 'motorcycle';

    const maxFwd = (isBike ? 15.5 : isMoto ? 35 : 32) * perfScale;
    const boostMult = isBike ? 1.28 : isMoto ? 1.32 : 1.28;
    const maxRev = (isBike ? 4 : isMoto ? 7 : 11) * perfScale;
    const accelRate = (isBike ? 12 : isMoto ? 26 : 21) * perfScale;
    const brakeRate = isBike ? 20 : isMoto ? 34 : 32;
    const drag = isBike ? 2.1 : isMoto ? 1.0 : 0.92;
    const turnRate = isBike ? 2.65 : isMoto ? 2.35 : 2.05;

    const fwdInput = effInput ? effInput.forward : 0;
    const turnInput = effInput ? effInput.turn : 0;
    const boost = effInput ? effInput.boost : false;
    const handbrake = effInput ? effInput.up : false;

    v.throttle = THREE.MathUtils.damp(v.throttle, fwdInput, 8, dt);

    if (v.grounded) {
      const topSpeed = boost && fwdInput > 0 ? maxFwd * boostMult : maxFwd;
      if (fwdInput > 0 && !v.destroyed) {
        if (v.speed < 0) v.speed += brakeRate * dt;
        else v.speed += accelRate * (boost ? 1.25 : 1) * fwdInput * dt;
      } else if (fwdInput < 0 && !v.destroyed) {
        if (v.speed > 0.5) v.speed -= brakeRate * dt;
        else v.speed += accelRate * 0.55 * fwdInput * dt;
      } else {
        // Rolling resistance & aerodynamic drag
        const sign = Math.sign(v.speed);
        const decel = Math.min(Math.abs(v.speed), (drag + (active ? 0.55 : 4.8)) * dt);
        v.speed -= sign * decel;
      }

      if (handbrake && active) {
        if (isBike && v.grounded) {
          v.velocity.y = 6.2;
          v.grounded = false;
        } else {
          v.speed = THREE.MathUtils.damp(v.speed, 0, 2.8, dt);
        }
      }

      if (!v.destroyed) {
        v.speed = THREE.MathUtils.clamp(v.speed, -maxRev, topSpeed);
      }

      // Steering with realistic tire slip
      const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 4.5, 0, 1);
      const steerDir = v.speed >= -0.1 ? 1 : -1;
      const driftBoost = !isBike && handbrake ? 1.45 : 1.0;
      const targetSteer = turnInput * 0.48;
      v.steerAngle = THREE.MathUtils.damp(v.steerAngle, targetSteer, 12, dt);

      if (speedFactor > 0.02 && active) {
        const highSpeedDamp = 1 / (1 + Math.abs(v.speed) * 0.02);
        v.yaw += turnInput * turnRate * speedFactor * highSpeedDamp * driftBoost * steerDir * dt;
      }

      _fwd.set(Math.sin(v.yaw), 0, Math.cos(v.yaw));
      const grip = !isBike && handbrake ? 2.2 : isBike ? 13 : 8.5;
      v.velocity.x = THREE.MathUtils.damp(v.velocity.x, _fwd.x * v.speed, grip, dt);
      v.velocity.z = THREE.MathUtils.damp(v.velocity.z, _fwd.z * v.speed, grip, dt);

      // Real ramp / rooftop edge launch velocity
      const aheadGround = world.getGroundHeight(
        v.position.x + _fwd.x * 1.4,
        v.position.z + _fwd.z * 1.4,
        v.position.y
      );
      const slope = aheadGround - groundY;
      if (slope > 0.14 && v.speed > 9) {
        v.velocity.y = Math.max(v.velocity.y, v.speed * Math.min(0.48, slope * 0.44));
      }
    } else {
      // Real airborne gravity & momentum conservation
      v.velocity.y -= GRAVITY * 1.35 * dt;
      v.velocity.x *= 1 - 0.08 * dt;
      v.velocity.z *= 1 - 0.08 * dt;
      if (active) v.yaw += turnInput * 0.45 * dt;
    }

    // Integrate position
    const preLandingVy = v.velocity.y;
    v.position.x += v.velocity.x * dt;
    v.position.z += v.velocity.z * dt;
    v.position.y += v.velocity.y * dt;

    // Ground & building roof contact
    const newGroundY = world.getGroundHeight(v.position.x, v.position.z, v.position.y);
    if (v.position.y <= newGroundY + 0.04) {
      if (!v.grounded && preLandingVy < -10.5) {
        // Real hard-landing structural shock damage
        const excess = Math.abs(preLandingVy) - 10.5;
        hardLandingDamage = Math.round(excess * (isBike ? 4.5 : 3.6));
        crashIntensity = Math.min(1, excess / 14);
      }
      v.position.y = newGroundY;
      if (v.velocity.y < 0) v.velocity.y = 0;
      v.grounded = true;
    } else if (v.position.y > newGroundY + 0.28) {
      v.grounded = false;
    }

    // Deep water flood damage for ground vehicles
    if (newGroundY < -1.15) {
      v.position.copy(_prevPos);
      v.speed *= -0.25;
      v.velocity.set(0, 0, 0);
      collisionDamage = Math.max(collisionDamage, 15);
      crashIntensity = Math.max(crashIntensity, 0.5);
    }

    // Building & wall collision with realistic momentum bounce & impact damage
    const impactSpeed = Math.hypot(v.velocity.x, v.velocity.z);
    if (world.resolveCircleCollision(v.position, v.radius * 0.85, v.height, true)) {
      if (impactSpeed > 7.5) {
        const excess = impactSpeed - 7.5;
        collisionDamage = Math.round(excess * (isBike ? 4.2 : isMoto ? 3.8 : 3.2));
        crashIntensity = Math.min(1, excess / 18);
      }
      v.speed *= -0.24;
      v.velocity.x *= -0.22;
      v.velocity.z *= -0.22;
    }

    // Visual wheel spin, handlebars, and banking lean
    v.wheelSpin += v.speed * dt * 2.4;
    for (let i = 0; i < v.wheels.length; i++) v.wheels[i].rotation.x = v.wheelSpin;
    for (let i = 0; i < v.frontWheels.length; i++) v.frontWheels[i].rotation.y = v.steerAngle;
    if (v.handlebars) v.handlebars.rotation.y = v.steerAngle * 0.9;

    const targetLean = (isBike || isMoto)
      ? -turnInput * THREE.MathUtils.clamp(Math.abs(v.speed) / 14, 0, 1) * (isMoto ? 0.52 : 0.36)
      : turnInput * THREE.MathUtils.clamp(Math.abs(v.speed) / 24, 0, 1) * 0.09;
    v.roll = THREE.MathUtils.damp(v.roll, targetLean, 9, dt);

    _fwd.set(Math.sin(v.yaw), 0, Math.cos(v.yaw));
    const frontG = world.getGroundHeight(v.position.x + _fwd.x * 1.5, v.position.z + _fwd.z * 1.5, v.position.y);
    const backG = world.getGroundHeight(v.position.x - _fwd.x * 1.5, v.position.z - _fwd.z * 1.5, v.position.y);
    const slopeDiff = Math.abs(frontG - backG) < 2.2 ? frontG - backG : 0;
    let targetPitch = v.grounded
      ? -Math.atan2(slopeDiff, 3.0)
      : THREE.MathUtils.clamp(-v.velocity.y * 0.032, -0.45, 0.45);
    if (isMoto && boost && fwdInput > 0 && v.speed > 6 && v.speed < 24 && v.grounded && active) {
      targetPitch -= 0.22;
    }
    v.pitch = THREE.MathUtils.damp(v.pitch, targetPitch, 8, dt);

    v.mesh.position.copy(v.position);
    v.mesh.rotation.order = 'YXZ';
    v.mesh.rotation.set(v.pitch, v.yaw, v.leanGroup ? 0 : v.roll);
    if (v.leanGroup) v.leanGroup.rotation.z = v.roll;
  } else if (v.type === 'plane') {
    // REALISTIC AIRPLANE AERODYNAMICS: thrust vs drag, gravity on climbs/dives, wing lift & stall, roof/runway landings
    const fwdIn = effInput ? effInput.forward : 0;
    const turnIn = effInput ? effInput.turn : 0;
    const climbIn = effInput ? (effInput.up ? 1 : 0) - (effInput.down ? 1 : 0) : 0;
    const boost = effInput ? effInput.boost : false;

    if (active) {
      if (fwdIn > 0) v.throttle = Math.min(1, v.throttle + dt * 0.72);
      else if (fwdIn < 0) v.throttle = Math.max(0, v.throttle - dt * 0.85);
      else if (v.grounded) v.throttle = Math.max(0, v.throttle - dt * 0.35);
      else v.throttle = THREE.MathUtils.damp(v.throttle, 0.64, 0.7, dt);
    } else {
      v.throttle = Math.max(0, v.throttle - dt * 1.1);
    }

    const thrustAccel = v.throttle * (boost ? 30 : 22) * perfScale;
    // Gravity pulls back when climbing (pitch < 0 => sin(-pitch) > 0) and speeds up dives!
    const climbSin = -Math.sin(v.pitch);
    const aeroDrag = 0.009 * v.speed * Math.abs(v.speed) + (v.grounded ? 0.55 : 0.14) * v.speed;
    const netFwdAccel = thrustAccel - aeroDrag - (v.grounded ? 0 : climbSin * GRAVITY * 0.85);
    v.speed = Math.max(0, Math.min(72, v.speed + netFwdAccel * dt));

    if (v.grounded) {
      const taxiTurn = turnIn * THREE.MathUtils.clamp(v.speed / 8, 0.22, 1) * 1.45;
      if (active) v.yaw += taxiTurn * dt;
      v.roll = THREE.MathUtils.damp(v.roll, 0, 8, dt);

      const canTakeoff = v.speed > 17.5 && active;
      if (canTakeoff && (climbIn > 0 || v.speed > 31)) {
        v.pitch = THREE.MathUtils.damp(v.pitch, -0.26, 4.5, dt);
        v.velocity.y = Math.max(v.velocity.y, (v.speed - 15) * 0.45);
        v.grounded = false;
      } else {
        v.pitch = THREE.MathUtils.damp(v.pitch, 0, 8, dt);
      }

      _fwd.set(Math.sin(v.yaw), 0, Math.cos(v.yaw));
      v.velocity.x = _fwd.x * v.speed;
      v.velocity.z = _fwd.z * v.speed;
    } else {
      // Airborne aerodynamics with true lift vs gravity
      const stallFactor = THREE.MathUtils.clamp(v.speed / 17.5, 0, 1);
      const liftRatio = stallFactor * stallFactor; // Lift scales with airspeed^2

      const targetRoll = active ? -turnIn * 0.72 * Math.max(0.35, stallFactor) : v.destroyed ? 0.65 : 0;
      v.roll = THREE.MathUtils.damp(v.roll, targetRoll, 4.5, dt);
      v.yaw += (-v.roll * 1.2 + turnIn * 0.5) * Math.max(0.25, stallFactor) * dt;

      // Below stall speed or when destroyed, nose naturally drops toward the ground!
      const stallNoseDrop = (1 - liftRatio) * 0.55;
      const targetPitch = active
        ? THREE.MathUtils.clamp(-climbIn * 0.48 + stallNoseDrop, -0.52, 0.68)
        : 0.42;
      v.pitch = THREE.MathUtils.damp(v.pitch, targetPitch, 3.8, dt);

      const cosP = Math.cos(v.pitch);
      const sinP = -Math.sin(v.pitch);
      _fwd.set(Math.sin(v.yaw) * cosP, sinP, Math.cos(v.yaw) * cosP);

      // Blend velocity toward aerodynamic nose vector, plus real gravity deficit when below stall lift
      const aeroAlign = 2.8 * Math.max(0.2, liftRatio);
      v.velocity.x = THREE.MathUtils.damp(v.velocity.x, _fwd.x * v.speed, aeroAlign, dt);
      v.velocity.z = THREE.MathUtils.damp(v.velocity.z, _fwd.z * v.speed, aeroAlign, dt);

      const targetAeroVy = _fwd.y * v.speed;
      const gravityDrop = (1 - liftRatio) * GRAVITY;
      v.velocity.y = THREE.MathUtils.damp(v.velocity.y, targetAeroVy, aeroAlign, dt) - gravityDrop * dt;
    }

    const preLandingVy = v.velocity.y;
    v.position.addScaledVector(v.velocity, dt);
    v.position.y = Math.min(v.position.y, 150);

    // Keep within coastal airspace
    const maxFlightR = world.worldRadius + 180;
    const rad = Math.hypot(v.position.x, v.position.z);
    if (rad > maxFlightR) {
      const toCenter = Math.atan2(-v.position.x, -v.position.z);
      let diff = toCenter - v.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.yaw += diff * dt * 1.8;
    }

    // Touchdown on runway, terrain, OR any flat building roof!
    const newGroundY = Math.max(-1.2, world.getGroundHeight(v.position.x, v.position.z, v.position.y));
    if (v.position.y <= newGroundY + 0.06) {
      if (!v.grounded && preLandingVy < -6.8) {
        const excess = Math.abs(preLandingVy) - 6.8;
        hardLandingDamage = Math.round(excess * 7.5);
        crashIntensity = Math.min(1, excess / 12);
      }
      v.position.y = newGroundY;
      v.velocity.y = 0;
      v.grounded = true;
      v.pitch = THREE.MathUtils.damp(v.pitch, 0, 10, dt);
      v.roll = THREE.MathUtils.damp(v.roll, 0, 10, dt);
    } else if (v.position.y > newGroundY + 0.35) {
      v.grounded = false;
    }

    // Water crash damage
    if (newGroundY <= -1.15 && v.grounded) {
      collisionDamage = Math.max(collisionDamage, 65);
      crashIntensity = 0.9;
      v.speed *= 0.2;
    }

    // Building side collision damage (clampBoundary=false so planes can fly over ocean)
    const impactSpeed = Math.hypot(v.velocity.x, v.velocity.z);
    if (world.resolveCircleCollision(v.position, v.radius * 0.78, v.height, false)) {
      if (impactSpeed > 6) {
        collisionDamage = Math.round(impactSpeed * 4.5);
        crashIntensity = Math.min(1, impactSpeed / 18);
      }
      v.speed *= 0.2;
      v.velocity.multiplyScalar(-0.2);
    }

    v.rotorAngle += (active ? 8 + v.throttle * 34 : 0) * dt;
    if (v.propeller) v.propeller.rotation.z = v.rotorAngle;
    if (v.grounded) {
      v.wheelSpin += v.speed * dt * 2.2;
      for (let i = 0; i < v.wheels.length; i++) v.wheels[i].rotation.x = v.wheelSpin;
    }

    v.mesh.position.copy(v.position);
    v.mesh.rotation.order = 'YXZ';
    v.mesh.rotation.set(v.pitch, v.yaw, v.roll);
  } else if (v.type === 'helicopter') {
    // REALISTIC HELICOPTER PHYSICS: collective lift vs gravity, cyclic acceleration & momentum, rooftop landings!
    const fwdIn = effInput ? effInput.forward : 0;
    const turnIn = effInput ? effInput.turn : 0;
    const strafeIn = effInput ? effInput.strafe : 0;
    const ascend = effInput ? effInput.up : false;
    const descend = effInput ? effInput.down : false;
    const boost = effInput ? effInput.boost : false;

    const targetRotorThrottle = active ? (ascend ? 1.0 : descend ? 0.38 : 0.72) : 0;
    v.throttle = THREE.MathUtils.damp(v.throttle, targetRotorThrottle, active ? 3.2 : 1.8, dt);

    if (active) {
      v.yaw += turnIn * 1.85 * dt;
    }

    _fwd.set(Math.sin(v.yaw), 0, Math.cos(v.yaw));
    _right.set(Math.cos(v.yaw), 0, -Math.sin(v.yaw));

    if (!active) {
      // Unoccupied or destroyed helicopter loses rotor lift -> falls under real gravity!
      if (!v.grounded) {
        const residualLift = v.throttle * GRAVITY * 0.75;
        v.velocity.y += (residualLift - GRAVITY) * dt;
        v.velocity.x *= 1 - 0.35 * dt;
        v.velocity.z *= 1 - 0.35 * dt;
        if (v.destroyed) {
          v.yaw += 2.2 * dt; // tail-rotor spinout when wrecked!
          v.roll = THREE.MathUtils.damp(v.roll, 0.45, 2, dt);
        }
      } else {
        v.velocity.x = THREE.MathUtils.damp(v.velocity.x, 0, 5, dt);
        v.velocity.z = THREE.MathUtils.damp(v.velocity.z, 0, 5, dt);
        v.pitch = THREE.MathUtils.damp(v.pitch, 0, 6, dt);
        v.roll = THREE.MathUtils.damp(v.roll, 0, 6, dt);
      }
    } else {
      // Collective lift vs real gravity (hover stabilizes gently when neither ascend nor descend held)
      if (v.grounded && ascend) {
        v.grounded = false;
      }

      if (!v.grounded) {
        let collectiveAccel = 0;
        if (ascend) {
          collectiveAccel = (GRAVITY + 13.5 * perfScale) - GRAVITY;
        } else if (descend) {
          collectiveAccel = (GRAVITY * 0.28) - GRAVITY;
        } else {
          // Hover hold damper fights vertical drift smoothly (weakens if critically damaged)
          collectiveAccel = -v.velocity.y * 3.4 - (hpRatio < 0.3 ? 1.6 : 0);
        }
        v.velocity.y = THREE.MathUtils.clamp(v.velocity.y + collectiveAccel * dt, -22, 16);

        // Realistic cyclic horizontal thrust + quadratic air drag (true momentum!)
        const cyclicAccel = (boost ? 26 : 18) * perfScale;
        v.velocity.x += (_fwd.x * fwdIn + _right.x * strafeIn) * cyclicAccel * dt;
        v.velocity.z += (_fwd.z * fwdIn + _right.z * strafeIn) * cyclicAccel * dt;

        // Air resistance
        const airDrag = 0.75;
        v.velocity.x *= Math.max(0, 1 - airDrag * dt);
        v.velocity.z *= Math.max(0, 1 - airDrag * dt);

        const targetPitch = fwdIn * 0.28;
        const targetRoll = -strafeIn * 0.26 - turnIn * 0.14;
        v.pitch = THREE.MathUtils.damp(v.pitch, targetPitch, 4.5, dt);
        v.roll = THREE.MathUtils.damp(v.roll, targetRoll, 4.5, dt);
      } else {
        v.velocity.x = THREE.MathUtils.damp(v.velocity.x, 0, 7, dt);
        v.velocity.z = THREE.MathUtils.damp(v.velocity.z, 0, 7, dt);
        v.pitch = THREE.MathUtils.damp(v.pitch, 0, 8, dt);
        v.roll = THREE.MathUtils.damp(v.roll, 0, 8, dt);
      }
    }

    const preLandingVy = v.velocity.y;
    v.position.addScaledVector(v.velocity, dt);
    v.position.y = Math.min(v.position.y, 140);

    const maxHeliR = world.worldRadius + 110;
    const rad = Math.hypot(v.position.x, v.position.z);
    if (rad > maxHeliR) {
      const s = maxHeliR / rad;
      v.position.x *= s;
      v.position.z *= s;
    }

    // Touchdown on terrain, ground helipad, OR ANY BUILDING ROOF!
    const newGroundY = Math.max(-1.0, world.getGroundHeight(v.position.x, v.position.z, v.position.y));
    if (v.position.y <= newGroundY + 0.06 && v.velocity.y <= 0.2) {
      if (!v.grounded && preLandingVy < -7.2) {
        const excess = Math.abs(preLandingVy) - 7.2;
        hardLandingDamage = Math.round(excess * 7.8);
        crashIntensity = Math.min(1, excess / 12);
      }
      v.position.y = newGroundY;
      v.velocity.y = 0;
      v.grounded = true;
      v.pitch = THREE.MathUtils.damp(v.pitch, 0, 8, dt);
      v.roll = THREE.MathUtils.damp(v.roll, 0, 8, dt);
    } else if (v.position.y > newGroundY + 0.25) {
      v.grounded = false;
    }

    // Water crash damage
    if (newGroundY <= -0.98 && v.grounded) {
      collisionDamage = Math.max(collisionDamage, 65);
      crashIntensity = 0.9;
    }

    // Building side collision damage
    const impactSpeed = Math.hypot(v.velocity.x, v.velocity.z);
    if (world.resolveCircleCollision(v.position, v.radius * 0.85, v.height, false)) {
      if (impactSpeed > 4.5) {
        collisionDamage = Math.round(impactSpeed * 5.2);
        crashIntensity = Math.min(1, impactSpeed / 14);
      }
      v.velocity.x *= -0.25;
      v.velocity.z *= -0.25;
    }

    v.speed = Math.hypot(v.velocity.x, v.velocity.z);

    v.rotorAngle += (v.throttle * 28 + (active ? 4 : 0)) * dt;
    if (v.mainRotor) v.mainRotor.rotation.y = v.rotorAngle;
    if (v.tailRotor) v.tailRotor.rotation.x = v.rotorAngle * 2.2;

    v.mesh.position.copy(v.position);
    v.mesh.rotation.order = 'YXZ';
    v.mesh.rotation.set(v.pitch, v.yaw, v.roll);
  }

  return { collisionDamage, hardLandingDamage, crashIntensity };
}
