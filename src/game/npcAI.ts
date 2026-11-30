import * as THREE from 'three';
import { CoverNode, NpcEntity, NpcRole, VehicleEntity, WEAPONS, WeaponId } from './types';
import { WorldData } from './world';
import { buildHumanoid } from './models';

const _toPlayer = new THREE.Vector3();
const _eyeA = new THREE.Vector3();
const _eyeB = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _vehDir = new THREE.Vector3();

const CALLOUTS = {
  flee: ['Watch out!', 'Run!', 'Get away!', 'Whoa!'],
  brawler: ['Back off!', 'Hey, watch it!', 'Leave me alone!'],
  armed: ['Stay back!', 'Keep away!', 'Taking cover!'],
  security: ['Hold it!', 'Drop the weapon!', 'Taking cover!'],
  syndicate: ['Intruder! Stop them!', 'Taking cover!', 'Flank them!', 'Lock it down!'],
  boss: ['Suncoast belongs to the Syndicate!', 'Finish them!', 'You will not leave this roof!'],
  retreat: ['Falling back!', 'Too hot—backing off!'],
  dodgeCar: ['Whoa—watch the road!', 'Hey! Careful!'],
};

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

function angleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export interface NpcCombatCallbacks {
  onNpcShoot: (npc: NpcEntity, origin: THREE.Vector3, target: THREE.Vector3, weapon: WeaponId) => void;
  onNpcMeleeHit: (npc: NpcEntity, damage: number) => void;
}

export function spawnInitialNpcs(
  scene: THREE.Scene,
  world: WorldData,
  shadowTex: THREE.Texture,
  castShadow: boolean
): NpcEntity[] {
  const roles: NpcRole[] = [
    'civilian_flee', 'civilian_flee', 'civilian_brawler', 'security',
    'civilian_flee', 'civilian_flee', 'civilian_armed', 'civilian_flee',
    'civilian_brawler', 'civilian_flee', 'security', 'civilian_flee',
    'civilian_armed', 'civilian_flee', 'civilian_brawler', 'security',
  ];

  const names = [
    'Alex', 'Maya', 'Devon', 'Ofc. Reyes',
    'Chloe', 'Marcus', 'Sam', 'Ofc. Vance',
    'Elena', 'Dante', 'Priya', 'Ofc. Cole',
    'Liam', 'Tessa', 'Victor', 'Ofc. Brooks',
  ];

  const npcs: NpcEntity[] = [];

  for (let i = 0; i < roles.length; i++) {
    const role = roles[i];
    const wp = world.patrolPoints[i % world.patrolPoints.length];
    const spawnPos = wp.clone();
    spawnPos.x += ((i % 3) - 1) * 2.2;
    spawnPos.z += (((i + 1) % 3) - 1) * 2.2;
    spawnPos.y = world.getGroundHeight(spawnPos.x, spawnPos.z);

    const rig = buildHumanoid({ role, seed: i * 11 + 3, shadowTex, castShadow });
    rig.root.position.copy(spawnPos);
    scene.add(rig.root);

    const weapon: WeaponId =
      role === 'security' ? 'smg' : role === 'civilian_armed' ? 'pistol' : 'fists';
    const maxHp = role === 'security' ? 120 : role === 'civilian_armed' ? 100 : role === 'civilian_brawler' ? 105 : 80;

    const nextWp = world.patrolPoints[(i + 3) % world.patrolPoints.length];

    npcs.push({
      id: i + 1,
      role,
      name: names[i % names.length],
      rig,
      position: spawnPos,
      velocity: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      state: 'patrol',
      weapon,
      stateTimer: 2 + (i % 4),
      reactionTimer: 0,
      fireCooldown: 0.4,
      burstLeft: 3,
      burstPause: 0,
      meleeSwingTimer: 0,
      crouchAmount: 0,
      walkPhase: i * 0.8,
      patrolTarget: nextWp.clone(),
      coverNode: null,
      strafeDir: i % 2 === 0 ? 1 : -1,
      hitFlash: 0,
      downedTimer: 0,
      calloutText: '',
      calloutTimer: 0,
      dodgeCooldown: 0,
      alertedByGunfire: false,
    });
  }

  return npcs;
}

/**
 * Notify nearby NPCs of a gunshot, melee attack, or direct hit so they react like humans
 */
export function alertNpcsOfThreat(
  npcs: NpcEntity[],
  threatPos: THREE.Vector3,
  radius: number,
  directVictimId: number | null,
  isGunfire: boolean
): void {
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.state === 'downed' || npc.isFriendly || npc.sideMissionTag) continue;

    const isSyndicate = npc.role === 'syndicate_guard' || npc.role === 'syndicate_boss';
    const dist = npc.position.distanceTo(threatPos);
    const isVictim = npc.id === directVictimId;
    const effectiveRadius = isSyndicate ? Math.max(radius, 38) : Math.min(radius, 24);
    if (!isVictim && dist > effectiveRadius) continue;

    // Already in active combat? Stay engaged (or retreat if low HP)
    if (npc.state === 'shoot' || npc.state === 'take_cover' || npc.state === 'flank' || npc.state === 'melee') {
      if (isVictim && npc.hp < npc.maxHp * 0.32 && npc.role !== 'security' && !isSyndicate) {
        npc.state = 'retreat';
        npc.calloutText = pick(CALLOUTS.retreat, npc.id);
        npc.calloutTimer = 2.2;
      }
      continue;
    }

    npc.alertedByGunfire = npc.alertedByGunfire || isGunfire;

    // Ambient city NPCs are much calmer: unless directly hit or very close, civilians flee rather than picking fights
    if (!isSyndicate && !isVictim) {
      if (npc.role === 'civilian_flee' || npc.role === 'civilian_brawler' || (npc.role === 'civilian_armed' && dist > 11)) {
        npc.state = 'flee';
        npc.stateTimer = 7;
        npc.calloutText = pick(CALLOUTS.flee, npc.id + Math.floor(dist));
        npc.calloutTimer = 2.0;
        continue;
      }
      // Security only intervenes on gunfire/threat within close-medium distance
      if (npc.role === 'security' && dist > 18) {
        continue;
      }
    }

    // Human reaction delay before raising guard/drawing weapon
    npc.reactionTimer = isVictim
      ? 0.25
      : isSyndicate
        ? 0.35 + (dist / Math.max(effectiveRadius, 1)) * 0.35
        : 0.55 + (dist / Math.max(effectiveRadius, 1)) * 0.45;
    npc.state = 'alert';

    if (npc.role === 'syndicate_boss') {
      npc.calloutText = pick(CALLOUTS.boss, npc.id);
      npc.calloutTimer = 2.8;
    } else if (npc.role === 'syndicate_guard') {
      npc.calloutText = pick(CALLOUTS.syndicate, npc.id);
      npc.calloutTimer = 2.4;
    } else if (npc.role === 'civilian_flee') {
      npc.calloutText = pick(CALLOUTS.flee, npc.id + Math.floor(dist));
      npc.calloutTimer = 2.2;
    } else if (npc.role === 'civilian_brawler') {
      if (isGunfire && !isVictim) {
        npc.state = 'flee';
        npc.calloutText = pick(CALLOUTS.flee, npc.id);
        npc.calloutTimer = 2.0;
      } else {
        npc.calloutText = pick(CALLOUTS.brawler, npc.id);
        npc.calloutTimer = 2.2;
      }
    } else if (npc.role === 'civilian_armed') {
      npc.calloutText = pick(CALLOUTS.armed, npc.id);
      npc.calloutTimer = 2.3;
    } else {
      npc.calloutText = pick(CALLOUTS.security, npc.id);
      npc.calloutTimer = 2.4;
    }
  }
}

function findBestCoverNode(
  npc: NpcEntity,
  playerPos: THREE.Vector3,
  world: WorldData
): CoverNode | null {
  let best: CoverNode | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < world.coverNodes.length; i++) {
    const node = world.coverNodes[i];
    if (node.occupiedBy !== null && node.occupiedBy !== npc.id) continue;

    const dNpc = Math.hypot(node.x - npc.position.x, node.z - npc.position.z);
    if (dNpc > 30) continue;

    const dPlayer = Math.hypot(node.x - playerPos.x, node.z - playerPos.z);
    if (dPlayer < 7 || dPlayer > 46) continue;

    // Prefer cover whose outward normal points AWAY from the player (meaning the wall sits between NPC and player)
    const toPx = (playerPos.x - node.x) / dPlayer;
    const toPz = (playerPos.z - node.z) / dPlayer;
    const dot = node.normalX * toPx + node.normalZ * toPz;
    if (dot > 0.25) continue; // exposed side of wall

    const score = dNpc + Math.abs(dPlayer - 18) * 0.65 + dot * 8;
    if (score < bestScore) {
      bestScore = score;
      best = node;
    }
  }
  return best;
}

function releaseCover(npc: NpcEntity): void {
  if (npc.coverNode && npc.coverNode.occupiedBy === npc.id) {
    npc.coverNode.occupiedBy = null;
  }
  npc.coverNode = null;
}

export function updateNpcs(
  npcs: NpcEntity[],
  playerPos: THREE.Vector3,
  playerTargetHeight: number,
  playerAlive: boolean,
  activeVehicle: VehicleEntity | null,
  cameraPos: THREE.Vector3,
  world: WorldData,
  dt: number,
  callbacks: NpcCombatCallbacks
): { hostilesCount: number } {
  let hostilesCount = 0;

  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    const isSyndicate = npc.role === 'syndicate_guard' || npc.role === 'syndicate_boss';

    // Timers
    if (npc.calloutTimer > 0) npc.calloutTimer = Math.max(0, npc.calloutTimer - dt);
    if (npc.hitFlash > 0) npc.hitFlash = Math.max(0, npc.hitFlash - dt * 5);
    if (npc.meleeSwingTimer > 0) npc.meleeSwingTimer = Math.max(0, npc.meleeSwingTimer - dt);
    if (npc.dodgeCooldown > 0) npc.dodgeCooldown = Math.max(0, npc.dodgeCooldown - dt);
    if (npc.fireCooldown > 0) npc.fireCooldown = Math.max(0, npc.fireCooldown - dt);

    // Hit flash visual feedback
    const torsoMat = npc.rig.torso.material as THREE.MeshStandardMaterial;
    torsoMat.emissive.setHex(npc.hitFlash > 0 ? 0xcc2211 : 0x000000);
    torsoMat.emissiveIntensity = npc.hitFlash * 0.85;

    // Handle downed / knocked-out state & respawn out of view (mission Syndicate enemies stay downed)
    if (npc.state === 'downed') {
      releaseCover(npc);
      npc.downedTimer -= dt;
      npc.rig.body.rotation.x = THREE.MathUtils.damp(npc.rig.body.rotation.x, -Math.PI / 2, 8, dt);
      npc.rig.body.position.y = THREE.MathUtils.damp(npc.rig.body.position.y, 0.22, 8, dt);
      if (npc.rig.healthBarBg) npc.rig.healthBarBg.visible = false;

      if (!npc.missionTag && !npc.sideMissionTag && npc.downedTimer <= 0) {
        const wp = world.patrolPoints[(npc.id * 5 + Math.floor(Math.random() * 10)) % world.patrolPoints.length];
        if (wp.distanceTo(playerPos) > 28) {
          npc.position.copy(wp);
          npc.position.y = world.getGroundHeight(wp.x, wp.z);
          npc.hp = npc.maxHp;
          npc.state = 'patrol';
          npc.rig.body.rotation.x = 0;
          npc.rig.body.position.y = 0;
          npc.crouchAmount = 0;
          npc.alertedByGunfire = false;
        } else {
          npc.downedTimer = 3;
        }
      }
      npc.rig.root.position.copy(npc.position);
      continue;
    }

    // Side-mission actors (Ghost Alley guards, VIP Informant, Rooftop Shooters, 300m Boss)
    // are driven directly by SideMissionController for precise, lightweight scripting
    if (npc.sideMissionTag) {
      if (npc.rig.healthBarBg && npc.rig.healthBarFill) {
        const showBar = !npc.isFriendly && npc.hp < npc.maxHp && npc.position.distanceTo(playerPos) < 90;
        npc.rig.healthBarBg.visible = showBar;
        if (showBar) {
          npc.rig.healthBarBg.lookAt(cameraPos);
          const ratio = Math.max(0.01, npc.hp / npc.maxHp);
          npc.rig.healthBarFill.scale.x = ratio;
          npc.rig.healthBarFill.position.x = -(1 - ratio) * 0.42;
        }
      }
      continue;
    }

    // Distance & LOS to player
    _toPlayer.subVectors(playerPos, npc.position);
    const distToPlayer = Math.hypot(_toPlayer.x, _toPlayer.z);
    const yawToPlayer = Math.atan2(_toPlayer.x, _toPlayer.z);

    // Human survival instinct: jump sideways out of the way of an incoming fast vehicle!
    if (activeVehicle && Math.abs(activeVehicle.speed) > 6 && npc.dodgeCooldown <= 0) {
      const dVeh = Math.hypot(
        activeVehicle.position.x - npc.position.x,
        activeVehicle.position.z - npc.position.z
      );
      if (dVeh < 10.5 && activeVehicle.position.y < npc.position.y + 3) {
        _vehDir.set(Math.sin(activeVehicle.yaw), 0, Math.cos(activeVehicle.yaw));
        const toNpcX = npc.position.x - activeVehicle.position.x;
        const toNpcZ = npc.position.z - activeVehicle.position.z;
        const forwardDot = (toNpcX * _vehDir.x + toNpcZ * _vehDir.z) / Math.max(dVeh, 0.01);
        if (forwardDot > 0.45) {
          // Dive perpendicular to vehicle path!
          const sideSign = (toNpcX * _vehDir.z - toNpcZ * _vehDir.x) >= 0 ? 1 : -1;
          npc.velocity.x = _vehDir.z * sideSign * 7.5;
          npc.velocity.z = -_vehDir.x * sideSign * 7.5;
          npc.dodgeCooldown = 1.6;
          npc.calloutText = pick(CALLOUTS.dodgeCar, npc.id);
          npc.calloutTimer = 1.8;
          if (npc.state === 'patrol' || npc.state === 'idle') {
            npc.state = 'flee';
            npc.stateTimer = 4.0;
          }
        }
      }
    }

    // If player died, calm down back to patrol
    if (!playerAlive && npc.state !== 'patrol' && npc.state !== 'idle') {
      releaseCover(npc);
      npc.state = 'patrol';
      npc.crouchAmount = 0;
    }

    let moveSpeed = 0;
    _moveDir.set(0, 0, 0);
    let desiredYaw = npc.yaw;
    let targetCrouch = 0;
    let showWeapon = false;
    let aimStance = false;
    let boxingGuard = false;

    // Syndicate mission enemies hold their post and alert when player approaches at matching height
    if (
      playerAlive &&
      npc.missionTag &&
      (npc.state === 'patrol' || npc.state === 'idle')
    ) {
      const sameElevation = Math.abs(playerPos.y - npc.position.y) < 12;
      if (distToPlayer < 32 && sameElevation) {
        npc.state = 'alert';
        npc.reactionTimer = 0.4;
        npc.calloutText =
          npc.role === 'syndicate_boss'
            ? pick(CALLOUTS.boss, npc.id)
            : pick(CALLOUTS.syndicate, npc.id);
        npc.calloutTimer = 2.4;
      }
    }

    if (npc.state === 'patrol') {
      const dx = npc.patrolTarget.x - npc.position.x;
      const dz = npc.patrolTarget.z - npc.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.2) {
        npc.state = 'idle';
        npc.stateTimer = 1.6 + (npc.id % 3) * 0.9;
      } else {
        _moveDir.set(dx / d, 0, dz / d);
        moveSpeed = 2.35;
        desiredYaw = Math.atan2(_moveDir.x, _moveDir.z);
      }
    } else if (npc.state === 'idle') {
      npc.stateTimer -= dt;
      if (npc.stateTimer <= 0) {
        if (npc.missionTag) {
          // Mission defenders guard their zone rather than wandering across the city
          npc.stateTimer = 2.0;
          desiredYaw = yawToPlayer;
        } else {
          const nextWp = world.patrolPoints[Math.floor(Math.random() * world.patrolPoints.length)];
          npc.patrolTarget.copy(nextWp);
          npc.state = 'patrol';
        }
      }
    } else if (npc.state === 'alert') {
      desiredYaw = yawToPlayer;
      npc.reactionTimer -= dt;
      if (npc.reactionTimer <= 0) {
        if (npc.role === 'civilian_flee') {
          npc.state = 'flee';
          npc.stateTimer = 8;
        } else if (npc.role === 'civilian_brawler' || npc.weapon === 'fists') {
          npc.state = 'melee';
          npc.stateTimer = 12;
        } else {
          // Armed NPCs & Syndicate guards seek tactical cover when on street level (rooftop defenders hold high ground)
          const node = !npc.roofBound ? findBestCoverNode(npc, playerPos, world) : null;
          if (node) {
            node.occupiedBy = npc.id;
            npc.coverNode = node;
            npc.state = 'take_cover';
            npc.stateTimer = 4.8;
          } else {
            npc.state = 'shoot';
            npc.stateTimer = 5.0;
          }
        }
      }
    } else if (npc.state === 'flee' || npc.state === 'retreat') {
      npc.stateTimer -= dt;
      // Sprint directly away from player, weaving slightly around obstacles
      if (distToPlayer > 0.01) {
        _moveDir.set(-_toPlayer.x / distToPlayer, 0, -_toPlayer.z / distToPlayer);
      }
      moveSpeed = npc.state === 'retreat' ? 5.2 : 6.1;
      desiredYaw = Math.atan2(_moveDir.x, _moveDir.z);
      if (distToPlayer > 52 || npc.stateTimer <= 0) {
        releaseCover(npc);
        npc.state = 'patrol';
      }
    } else if (npc.state === 'melee') {
      hostilesCount++;
      boxingGuard = true;
      desiredYaw = yawToPlayer;

      // Retreat if critically hurt
      if (npc.hp < npc.maxHp * 0.28) {
        npc.state = 'retreat';
        npc.stateTimer = 7;
        npc.calloutText = pick(CALLOUTS.retreat, npc.id);
        npc.calloutTimer = 2.2;
      } else if (distToPlayer > 36) {
        npc.state = 'patrol';
      } else if (distToPlayer > 2.05) {
        // Approach with subtle human side-stepping weave
        const inv = 1 / Math.max(distToPlayer, 0.01);
        const dirX = _toPlayer.x * inv;
        const dirZ = _toPlayer.z * inv;
        const strafeWeight = distToPlayer < 6 ? 0.35 : 0.12;
        _moveDir.set(
          dirX - dirZ * npc.strafeDir * strafeWeight,
          0,
          dirZ + dirX * npc.strafeDir * strafeWeight
        ).normalize();
        moveSpeed = distToPlayer > 6 ? 5.4 : 4.2;
      } else {
        // In punching range: bob/strafe & throw punches
        const inv = 1 / Math.max(distToPlayer, 0.01);
        _moveDir.set(-_toPlayer.z * inv * npc.strafeDir, 0, _toPlayer.x * inv * npc.strafeDir);
        moveSpeed = 1.6;
        if (npc.fireCooldown <= 0 && !activeVehicle) {
          npc.meleeSwingTimer = 0.28;
          npc.fireCooldown = 1.05 + Math.random() * 0.45;
          npc.strafeDir *= -1;
          callbacks.onNpcMeleeHit(npc, isSyndicate ? 8 : 6);
        }
      }
    } else if (npc.state === 'take_cover') {
      hostilesCount++;
      showWeapon = true;
      desiredYaw = yawToPlayer;

      if (!npc.coverNode) {
        npc.state = 'shoot';
      } else {
        const dx = npc.coverNode.x - npc.position.x;
        const dz = npc.coverNode.z - npc.position.z;
        const dCover = Math.hypot(dx, dz);

        if (dCover > 1.1) {
          // Sprint to cover
          _moveDir.set(dx / dCover, 0, dz / dCover);
          moveSpeed = 5.8;
          desiredYaw = Math.atan2(_moveDir.x, _moveDir.z);
        } else {
          // Arrived at cover: crouch down, peek & return fire!
          npc.stateTimer -= dt;
          const peeking = (npc.stateTimer % 2.4) < 1.15;
          targetCrouch = peeking ? 0.15 : 0.72;
          aimStance = peeking;

          if (peeking && npc.fireCooldown <= 0 && distToPlayer < 62) {
            _eyeA.set(npc.position.x, npc.position.y + 1.45, npc.position.z);
            _eyeB.set(playerPos.x, playerPos.y + playerTargetHeight, playerPos.z);
            if (world.hasLineOfSight(_eyeA, _eyeB)) {
              const spec = WEAPONS[npc.weapon];
              const rateScale = isSyndicate ? 0.42 : 0.32;
              npc.fireCooldown = 1 / Math.max(0.5, spec.fireRate * rateScale);
              npc.burstLeft--;
              if (npc.burstLeft <= 0) {
                npc.burstLeft = npc.role === 'syndicate_boss' ? 4 : isSyndicate ? 3 : 2;
                npc.fireCooldown = isSyndicate ? 1.35 + Math.random() * 0.65 : 1.85 + Math.random() * 0.8;
              }
              callbacks.onNpcShoot(npc, _eyeA, _eyeB, npc.weapon);
            }
          }

          if (npc.stateTimer <= 0 || distToPlayer < 6.5) {
            releaseCover(npc);
            npc.state = distToPlayer < 6.5 ? 'shoot' : 'flank';
            npc.stateTimer = 3.8;
            npc.strafeDir = Math.random() > 0.5 ? 1 : -1;
          }
        }
      }
    } else if (npc.state === 'shoot' || npc.state === 'flank') {
      hostilesCount++;
      showWeapon = true;
      aimStance = true;
      desiredYaw = yawToPlayer;
      npc.stateTimer -= dt;

      if (npc.hp < npc.maxHp * 0.3 && npc.role !== 'security' && !isSyndicate) {
        releaseCover(npc);
        npc.state = 'retreat';
        npc.stateTimer = 7;
        npc.calloutText = pick(CALLOUTS.retreat, npc.id);
        npc.calloutTimer = 2.2;
      } else if (!isSyndicate && distToPlayer > 52) {
        releaseCover(npc);
        npc.state = 'patrol';
      } else {
        _eyeA.set(npc.position.x, npc.position.y + 1.45, npc.position.z);
        _eyeB.set(playerPos.x, playerPos.y + playerTargetHeight, playerPos.z);
        const hasLos = world.hasLineOfSight(_eyeA, _eyeB);

        const inv = 1 / Math.max(distToPlayer, 0.01);
        const dirX = _toPlayer.x * inv;
        const dirZ = _toPlayer.z * inv;

        if (!hasLos || distToPlayer > 32) {
          const flankAmt = npc.state === 'flank' ? 0.65 : 0.35;
          _moveDir.set(
            dirX - dirZ * npc.strafeDir * flankAmt,
            0,
            dirZ + dirX * npc.strafeDir * flankAmt
          ).normalize();
          moveSpeed = npc.roofBound ? 2.6 : 4.2;
        } else if (distToPlayer < 9) {
          _moveDir.set(
            -dirX * 0.75 - dirZ * npc.strafeDir * 0.65,
            0,
            -dirZ * 0.75 + dirX * npc.strafeDir * 0.65
          ).normalize();
          moveSpeed = 2.7;
        } else {
          _moveDir.set(-dirZ * npc.strafeDir, 0, dirX * npc.strafeDir);
          moveSpeed = 2.1;
        }

        if (hasLos && npc.fireCooldown <= 0 && distToPlayer < 64) {
          const spec = WEAPONS[npc.weapon];
          const rateScale = isSyndicate ? 0.42 : 0.32;
          npc.fireCooldown = 1 / Math.max(0.5, spec.fireRate * rateScale);
          npc.burstLeft--;
          if (npc.burstLeft <= 0) {
            npc.burstLeft = npc.role === 'syndicate_boss' ? 4 : isSyndicate ? 3 : 2;
            npc.fireCooldown = isSyndicate ? 1.35 + Math.random() * 0.65 : 1.9 + Math.random() * 0.85;
            npc.strafeDir *= -1;
          }
          callbacks.onNpcShoot(npc, _eyeA, _eyeB, npc.weapon);
        }

        if (npc.stateTimer <= 0) {
          const node = !npc.roofBound ? findBestCoverNode(npc, playerPos, world) : null;
          if (node && Math.random() < 0.65) {
            node.occupiedBy = npc.id;
            npc.coverNode = node;
            npc.state = 'take_cover';
            npc.stateTimer = 4.6;
          } else {
            npc.state = 'shoot';
            npc.stateTimer = 3.8;
            npc.strafeDir *= -1;
          }
        }
      }
    }

    // Apply movement & smooth velocity damping (also preserves vehicle dodge impulse)
    const targetVx = _moveDir.x * moveSpeed;
    const targetVz = _moveDir.z * moveSpeed;
    npc.velocity.x = THREE.MathUtils.damp(npc.velocity.x, targetVx, 8, dt);
    npc.velocity.z = THREE.MathUtils.damp(npc.velocity.z, targetVz, 8, dt);

    npc.position.x += npc.velocity.x * dt;
    npc.position.z += npc.velocity.z * dt;

    // Obstacle avoidance & building collision
    if (world.resolveCircleCollision(npc.position, 0.48, 1.8)) {
      if (npc.state === 'patrol') {
        const nextWp = world.patrolPoints[Math.floor(Math.random() * world.patrolPoints.length)];
        npc.patrolTarget.copy(nextWp);
      } else {
        npc.strafeDir *= -1;
      }
    }

    // Keep rooftop defenders cleanly on their skyscraper roof deck
    if (npc.roofBound) {
      npc.position.x = THREE.MathUtils.clamp(npc.position.x, npc.roofBound.minX, npc.roofBound.maxX);
      npc.position.z = THREE.MathUtils.clamp(npc.position.z, npc.roofBound.minZ, npc.roofBound.maxZ);
    }

    // Ground / roof snap (keep out of ocean)
    const gy = world.getGroundHeight(npc.position.x, npc.position.z, npc.position.y + 0.4);
    if (gy < -0.5) {
      npc.position.x *= 0.96;
      npc.position.z *= 0.96;
    }
    npc.position.y = Math.max(0, gy);

    // Smooth yaw facing
    npc.yaw += angleDiff(desiredYaw, npc.yaw) * Math.min(1, dt * 10);

    // Weapon visibility
    const wMesh = npc.rig.weaponMeshes[npc.weapon];
    if (wMesh) wMesh.visible = showWeapon;

    // Procedural human limb animation
    const actualSpeed = Math.hypot(npc.velocity.x, npc.velocity.z);
    npc.walkPhase += actualSpeed * dt * 2.45;
    npc.crouchAmount = THREE.MathUtils.damp(npc.crouchAmount, targetCrouch, 9, dt);

    const stride = Math.min(1, actualSpeed / 4.5) * 0.72;
    npc.rig.leftLeg.rotation.x = Math.sin(npc.walkPhase) * stride;
    npc.rig.rightLeg.rotation.x = -Math.sin(npc.walkPhase) * stride;
    npc.rig.body.position.y = -npc.crouchAmount * 0.36 + Math.abs(Math.cos(npc.walkPhase)) * stride * 0.06;

    if (aimStance) {
      npc.rig.rightArm.rotation.x = -Math.PI * 0.48;
      npc.rig.leftArm.rotation.x = -Math.PI * 0.42;
      npc.rig.leftArm.rotation.z = 0.25;
    } else if (boxingGuard) {
      const punch = npc.meleeSwingTimer > 0 ? Math.sin((npc.meleeSwingTimer / 0.28) * Math.PI) * 1.15 : 0;
      npc.rig.rightArm.rotation.x = -1.1 - punch;
      npc.rig.leftArm.rotation.x = -1.05 + punch * 0.35;
      npc.rig.leftArm.rotation.z = 0.22;
    } else {
      npc.rig.leftArm.rotation.x = -Math.sin(npc.walkPhase) * stride * 0.85;
      npc.rig.rightArm.rotation.x = Math.sin(npc.walkPhase) * stride * 0.85;
      npc.rig.leftArm.rotation.z = 0;
    }

    // Floating health bar (only shown when damaged or actively fighting)
    if (npc.rig.healthBarBg && npc.rig.healthBarFill) {
      const showBar = npc.hp < npc.maxHp || hostilesCount > 0 && (npc.state === 'shoot' || npc.state === 'take_cover' || npc.state === 'flank' || npc.state === 'melee');
      npc.rig.healthBarBg.visible = showBar && distToPlayer < 45;
      if (npc.rig.healthBarBg.visible) {
        npc.rig.healthBarBg.lookAt(cameraPos);
        const ratio = Math.max(0.01, npc.hp / npc.maxHp);
        npc.rig.healthBarFill.scale.x = ratio;
        npc.rig.healthBarFill.position.x = -(1 - ratio) * 0.355;
      }
    }

    npc.rig.root.position.copy(npc.position);
    npc.rig.root.rotation.y = npc.yaw;
  }

  return { hostilesCount };
}
