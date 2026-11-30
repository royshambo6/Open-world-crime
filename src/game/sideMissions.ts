import * as THREE from 'three';
import {
  MinimapBlip,
  MissionHudState,
  NpcEntity,
  NpcRole,
  PlayerStance,
  SideMissionId,
  VehicleEntity,
  WeaponId,
} from './types';
import { WorldData } from './world';
import { buildHumanoid } from './models';

export interface SideMissionMeta {
  id: SideMissionId;
  index: number;
  title: string;
  tag: string;
  shortDesc: string;
  completeSummary: string;
}

export const SIDE_MISSIONS: SideMissionMeta[] = [
  {
    id: 'ghost_alley',
    index: 1,
    title: 'Ghost in the Alley',
    tag: 'Stealth',
    shortDesc: 'Sneak past 4 patrolling guards behind alley crates, grab the briefcase, and extract.',
    completeSummary: 'Briefcase extracted unseen! You slipped past all 4 downtown alley guards without raising the alarm.',
  },
  {
    id: 'sabotage',
    index: 2,
    title: 'Sabotage',
    tag: 'Demolition',
    shortDesc: 'Crawl prone under the low docks fence, arm 3 fuel barrels, and escape the 20s blast.',
    completeSummary: 'Fuel depot demolished! All 3 charges detonated cleanly after you cleared the blast zone.',
  },
  {
    id: 'vip_escort',
    index: 3,
    title: 'VIP Escort',
    tag: 'Overwatch',
    shortDesc: 'Escort an informant from the downtown café to the safe house while sniping 4 rooftop shooters.',
    completeSummary: 'Informant Lena reached the safe house unharmed with all 4 rooftop shooters neutralized!',
  },
  {
    id: 'rooftop_snipe',
    index: 4,
    title: 'Rooftop Sniping Drop',
    tag: '300m Snipe',
    shortDesc: 'Land a helicopter on the tallest skyscraper, snipe a boss 300m away with 4.0x optic, and return to airfield.',
    completeSummary: '300-meter rooftop assassination complete and helicopter safely returned to Suncoast Airfield!',
  },
];

export interface SideMissionCallbacks {
  onStatus: (msg: string) => void;
  onCheckpointSound: () => void;
  onMissionCompleteSound: () => void;
  onExplosion: (pos: THREE.Vector3) => void;
  onShotTracer: (origin: THREE.Vector3, end: THREE.Vector3, weapon: WeaponId) => void;
  onTeleportPlayer: (pos: THREE.Vector3, yaw: number, weapon?: WeaponId) => void;
  onResetHelicopter: (pos: THREE.Vector3, yaw: number) => void;
  onEquipWeapon: (weapon: WeaponId) => void;
  onDamagePlayer: (amount: number) => void;
}

interface FuelBarrelProp {
  id: number;
  pos: THREE.Vector3;
  armed: boolean;
  plantHoldTimer: number;
  bodyMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  chargeMesh: THREE.Mesh;
}

interface GuardMarkerEntry {
  npc: NpcEntity;
  markerMesh: THREE.Mesh;
  coneMesh?: THREE.Mesh;
  coneMat?: THREE.MeshBasicMaterial;
}

// Pre-allocated scratch vectors (zero GC in hot update loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _eyeGuard = new THREE.Vector3();
const _eyeTarget = new THREE.Vector3();

// Mission 1: Downtown West Alley (between west skyscraper rows at x=-95 and x=-55)
const ALLEY_SPAWN = new THREE.Vector3(-76, 0.04, 42);
const ALLEY_BRIEFCASE_POS = new THREE.Vector3(-76, 0.04, -46);
const ALLEY_EXTRACT_POS = new THREE.Vector3(-42, 0.04, -36);

// Mission 2: South Docks Fenced Fuel Compound (flat ground east of coastal warehouse)
const DOCKS_SPAWN = new THREE.Vector3(68, 0.04, 52);
const DOCKS_CENTER = new THREE.Vector3(68, 0.04, 72);
const DOCKS_SAFE_ZONE = new THREE.Vector3(68, 0.06, 26);
const DOCKS_BLAST_RADIUS = 31;

// Mission 3: VIP Escort (Downtown Café to Safe House)
const VIP_PLAYER_SPAWN = new THREE.Vector3(-22, 0.04, 24);
const VIP_SAFEHOUSE_POS = new THREE.Vector3(-13, 0.06, -36);
const VIP_ROUTE: THREE.Vector3[] = [
  new THREE.Vector3(-20, 0.04, 21),
  new THREE.Vector3(-13, 0.04, 12),
  new THREE.Vector3(-13, 0.04, -4),
  new THREE.Vector3(-13, 0.04, -20),
  new THREE.Vector3(-13, 0.04, -36),
];

// Mission 4: Rooftop Sniping Drop
const HELIPAD_GROUND = new THREE.Vector3(29, 0.37, -8);
const HELIPAD_PLAYER_SPAWN = new THREE.Vector3(20, 0.04, -8);
const TALLEST_ROOF = new THREE.Vector3(-13, 30.92, -52);
// Offshore Coastal Syndicate Tower roof — exact 300.3m from (-13, -52)
const DISTANT_BOSS_ROOF = new THREE.Vector3(187, 34.92, 172);
const AIRFIELD_RETURN = new THREE.Vector3(106, 0.06, 20);

function angleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class SideMissionController {
  private scene: THREE.Scene;
  private world: WorldData;
  private npcs: NpcEntity[];
  private shadowTex: THREE.Texture;
  private castShadow: boolean;
  private callbacks: SideMissionCallbacks;

  private activeId: SideMissionId | null = null;
  private phase = 0;
  private status: MissionHudState['status'] = 'active';
  private failReason = '';
  private animTime = 0;
  private nextNpcId = 800;

  // Dynamic per-mission props container (disposed cleanly on exit/switch)
  private propsGroup: THREE.Group;
  private actorEntries: GuardMarkerEntry[] = [];

  // Reusable glowing 3D waypoint beacon
  private beaconGroup: THREE.Group;
  private beaconRing: THREE.Mesh;
  private beaconBeam: THREE.Mesh;
  private beaconDiamond: THREE.Mesh;
  private beaconPos = new THREE.Vector3();
  private beaconVisible = false;

  // Mission 1 state (Ghost in the Alley)
  private briefcaseMesh: THREE.Group | null = null;
  private stealthAlert = 0; // 0..100

  // Mission 2 state (Sabotage)
  private barrels: FuelBarrelProp[] = [];
  private blastRingMesh: THREE.Mesh | null = null;
  private sabotageTimer = 20;
  private interactPrompt = '';
  private nearbyUnarmedBarrel: FuelBarrelProp | null = null;

  // Mission 3 state (VIP Escort)
  private vipNpc: NpcEntity | null = null;
  private vipRouteIdx = 1;
  private vipPauseTimer = 0;

  // Mission 4 state (Rooftop Sniping Drop)
  private distantBossNpc: NpcEntity | null = null;
  private bossBeaconMesh: THREE.Group | null = null;

  // Shared lightweight geometries for markers
  private enemyMarkerGeo = new THREE.OctahedronGeometry(0.45, 0);
  private enemyMarkerMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  private vipMarkerMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });

  constructor(
    scene: THREE.Scene,
    world: WorldData,
    npcs: NpcEntity[],
    shadowTex: THREE.Texture,
    castShadow: boolean,
    callbacks: SideMissionCallbacks
  ) {
    this.scene = scene;
    this.world = world;
    this.npcs = npcs;
    this.shadowTex = shadowTex;
    this.castShadow = castShadow;
    this.callbacks = callbacks;

    this.propsGroup = new THREE.Group();
    this.scene.add(this.propsGroup);

    // Reusable glowing 3D waypoint beacon
    this.beaconGroup = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.beaconRing = new THREE.Mesh(new THREE.RingGeometry(2.1, 3.0, 24), ringMat);
    this.beaconRing.rotation.x = -Math.PI / 2;
    this.beaconRing.position.y = 0.14;

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 2.2, 52, 14, 1, true), beamMat);
    this.beaconBeam.position.y = 26;

    const diamondMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.beaconDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), diamondMat);
    this.beaconDiamond.position.y = 3.2;

    this.beaconGroup.add(this.beaconRing, this.beaconBeam, this.beaconDiamond);
    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);
  }

  public getActiveId(): SideMissionId | null {
    return this.activeId;
  }

  public getStatus(): MissionHudState['status'] {
    return this.status;
  }

  private setBeacon(pos: THREE.Vector3 | null, colorHex = 0xfacc15): void {
    if (!pos) {
      this.beaconVisible = false;
      this.beaconGroup.visible = false;
      return;
    }
    this.beaconVisible = true;
    this.beaconPos.copy(pos);
    this.beaconGroup.position.copy(pos);
    this.beaconGroup.visible = true;
    (this.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.beaconBeam.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.beaconDiamond.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
  }

  public clear(): void {
    this.activeId = null;
    this.phase = 0;
    this.status = 'active';
    this.failReason = '';
    this.stealthAlert = 0;
    this.sabotageTimer = 20;
    this.interactPrompt = '';
    this.nearbyUnarmedBarrel = null;
    this.briefcaseMesh = null;
    this.blastRingMesh = null;
    this.vipNpc = null;
    this.distantBossNpc = null;
    this.bossBeaconMesh = null;
    this.barrels.length = 0;
    this.actorEntries.length = 0;
    this.setBeacon(null);

    // Remove dynamic colliders added by side missions
    this.world.removeCollidersByTag('side_mission');

    // Remove side-mission NPCs cleanly from scene & array
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const npc = this.npcs[i];
      if (npc.sideMissionTag) {
        this.scene.remove(npc.rig.root);
        this.npcs.splice(i, 1);
      }
    }

    // Clear & dispose temporary side-mission 3D props
    while (this.propsGroup.children.length > 0) {
      const child = this.propsGroup.children[0];
      this.propsGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry !== this.enemyMarkerGeo) {
            m.geometry?.dispose();
          }
          const mat = m.material;
          if (mat !== this.enemyMarkerMat && mat !== this.vipMarkerMat) {
            if (Array.isArray(mat)) mat.forEach((mt) => mt.dispose());
            else mat?.dispose();
          }
        }
      });
    }
  }

  public start(id: SideMissionId): void {
    this.clear();
    this.activeId = id;
    this.phase = 0;
    this.status = 'active';
    this.failReason = '';

    if (id === 'ghost_alley') {
      this.setupGhostAlley();
    } else if (id === 'sabotage') {
      this.setupSabotage();
    } else if (id === 'vip_escort') {
      this.setupVipEscort();
    } else if (id === 'rooftop_snipe') {
      this.setupRooftopSnipe();
    }
  }

  public retry(): void {
    if (this.activeId) {
      this.start(this.activeId);
    }
  }

  public getNextMissionId(): SideMissionId {
    const idx = SIDE_MISSIONS.findIndex((m) => m.id === this.activeId);
    return SIDE_MISSIONS[(idx + 1) % SIDE_MISSIONS.length].id;
  }

  private spawnSideNpc(opts: {
    tag: string;
    role: NpcRole;
    name: string;
    pos: THREE.Vector3;
    yaw: number;
    weapon: WeaponId;
    hp: number;
    isFriendly?: boolean;
    patrolRoute?: THREE.Vector3[];
    stealthVisionRange?: number;
    stealthVisionHalfAngle?: number;
    sniperTargetVip?: boolean;
    withCone?: boolean;
  }): NpcEntity {
    const rig = buildHumanoid({
      role: opts.role,
      seed: this.nextNpcId * 7,
      shadowTex: this.shadowTex,
      castShadow: this.castShadow,
    });
    rig.root.position.copy(opts.pos);
    rig.root.rotation.y = opts.yaw;

    (['pistol', 'smg', 'shotgun', 'sniper'] as WeaponId[]).forEach((k) => {
      const m = rig.weaponMeshes[k];
      if (m) m.visible = k === opts.weapon;
    });

    this.scene.add(rig.root);

    const npc: NpcEntity = {
      id: this.nextNpcId++,
      role: opts.role,
      name: opts.name,
      rig,
      position: opts.pos.clone(),
      velocity: new THREE.Vector3(),
      yaw: opts.yaw,
      hp: opts.hp,
      maxHp: opts.hp,
      state: 'patrol',
      weapon: opts.weapon,
      stateTimer: 1.5,
      reactionTimer: 0,
      fireCooldown: 1.6 + Math.random() * 1.4,
      burstLeft: 1,
      burstPause: 0,
      meleeSwingTimer: 0,
      crouchAmount: 0,
      walkPhase: Math.random() * 5,
      patrolTarget: opts.pos.clone(),
      coverNode: null,
      strafeDir: 1,
      hitFlash: 0,
      downedTimer: 0,
      calloutText: '',
      calloutTimer: 0,
      dodgeCooldown: 0,
      alertedByGunfire: false,
      sideMissionTag: opts.tag,
      isFriendly: opts.isFriendly,
      patrolRoute: opts.patrolRoute,
      patrolIndex: 0,
      stealthVisionRange: opts.stealthVisionRange,
      stealthVisionHalfAngle: opts.stealthVisionHalfAngle,
      sniperTargetVip: opts.sniperTargetVip,
    };
    this.npcs.push(npc);

    // Floating 3D enemy/VIP diamond marker
    const markerMesh = new THREE.Mesh(
      this.enemyMarkerGeo,
      opts.isFriendly ? this.vipMarkerMat : this.enemyMarkerMat
    );
    markerMesh.position.set(opts.pos.x, opts.pos.y + 2.7, opts.pos.z);
    this.propsGroup.add(markerMesh);

    const entry: GuardMarkerEntry = { npc, markerMesh };

    if (opts.withCone && opts.stealthVisionRange && opts.stealthVisionHalfAngle) {
      const half = opts.stealthVisionHalfAngle;
      // Flat floor sector pointing along +Z (matches humanoid forward = (sin(yaw), cos(yaw)))
      const coneGeo = new THREE.CircleGeometry(opts.stealthVisionRange, 18, Math.PI / 2 - half, half * 2);
      coneGeo.rotateX(-Math.PI / 2);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const coneMesh = new THREE.Mesh(coneGeo, coneMat);
      coneMesh.position.set(opts.pos.x, opts.pos.y + 0.09, opts.pos.z);
      coneMesh.rotation.y = opts.yaw;
      this.propsGroup.add(coneMesh);
      entry.coneMesh = coneMesh;
      entry.coneMat = coneMat;
    }

    this.actorEntries.push(entry);
    return npc;
  }

  private addPropBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    addCollider = true,
    colliderMinY?: number,
    colliderMaxY?: number
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = true;
    this.propsGroup.add(mesh);

    if (addCollider) {
      this.world.colliders.push({
        minX: x - w * 0.5,
        maxX: x + w * 0.5,
        minY: colliderMinY !== undefined ? colliderMinY : y - h * 0.5,
        maxY: colliderMaxY !== undefined ? colliderMaxY : y + h * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
        tag: 'side_mission',
      });
    }
    return mesh;
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SIDE MISSION 1: GHOST IN THE ALLEY
  // ═══════════════════════════════════════════════════════════════════════
  private setupGhostAlley(): void {
    this.callbacks.onTeleportPlayer(ALLEY_SPAWN, Math.PI, 'pistol');
    this.stealthAlert = 0;

    // Stealth cover crates placed along the downtown alley (heights 1.35–1.85m so Crouch/Prone breaks LOS!)
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x8f6338, roughness: 0.85, metalness: 0.06 });
    const darkCrateMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.72, metalness: 0.25 });
    const crates: [number, number, number, number, number, boolean][] = [
      [-79.5, 31, 2.4, 1.5, 2.2, false],
      [-72.0, 22, 2.6, 1.55, 2.2, true],
      [-80.2, 13, 2.4, 1.6, 2.4, false],
      [-72.4, 2, 2.5, 1.5, 2.2, true],
      [-79.8, -6, 2.6, 1.65, 2.2, false],
      [-72.0, -16, 2.5, 1.55, 2.4, true],
      [-79.5, -24, 2.4, 1.55, 2.2, false],
      [-72.6, -34, 2.5, 1.6, 2.2, true],
      [-80.0, -40, 2.4, 1.45, 2.2, false],
      [-60.0, -34, 2.6, 1.5, 2.2, true],
    ];
    for (let i = 0; i < crates.length; i++) {
      const [cx, cz, cw, ch, cd, dark] = crates[i];
      this.addPropBox(cx, ch * 0.5, cz, cw, ch, cd, dark ? darkCrateMat : crateMat, true);
    }

    // 4 Patrolling Alley Guards with translucent floor detection cones
    const guardConfigs: { name: string; route: [number, number][] }[] = [
      { name: 'Alley Guard 1', route: [[-73, 28], [-79, 24], [-73, 18]] },
      { name: 'Alley Guard 2', route: [[-79, 8], [-72, 6], [-79, -2]] },
      { name: 'Alley Guard 3', route: [[-73, -11], [-79, -18], [-73, -23]] },
      { name: 'Alley Guard 4', route: [[-79, -30], [-73, -38], [-72, -30]] },
    ];
    for (let i = 0; i < guardConfigs.length; i++) {
      const g = guardConfigs[i];
      const pts = g.route.map(([rx, rz]) => new THREE.Vector3(rx, 0.04, rz));
      const yaw = Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
      this.spawnSideNpc({
        tag: 'ghost_alley',
        role: 'syndicate_guard',
        name: g.name,
        pos: pts[0],
        yaw,
        weapon: 'smg',
        hp: 90,
        patrolRoute: pts,
        stealthVisionRange: 14.2,
        stealthVisionHalfAngle: 0.56, // ~32 deg each side
        withCone: true,
      });
    }

    // Glowing golden Briefcase prop at far end of alley
    const bcGroup = new THREE.Group();
    const caseBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.44, 0.22),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.7,
        roughness: 0.28,
        metalness: 0.65,
      })
    );
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.12, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    handle.position.y = 0.26;
    bcGroup.add(caseBody, handle);
    bcGroup.position.set(ALLEY_BRIEFCASE_POS.x, 0.95, ALLEY_BRIEFCASE_POS.z);
    this.propsGroup.add(bcGroup);
    this.briefcaseMesh = bcGroup;

    this.setBeacon(ALLEY_BRIEFCASE_POS, 0xfacc15);
    this.callbacks.onStatus('Ghost in the Alley — Use Crouch (C) or Prone (Z) behind crates!');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SIDE MISSION 2: SABOTAGE
  // ═══════════════════════════════════════════════════════════════════════
  private setupSabotage(): void {
    this.callbacks.onTeleportPlayer(DOCKS_SPAWN, 0, 'smg');
    this.sabotageTimer = 20;
    this.interactPrompt = '';
    this.nearbyUnarmedBarrel = null;

    const fenceMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.55,
      metalness: 0.65,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.6,
      metalness: 0.7,
    });
    const hazardMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

    // Compound walls: x=58..78, z=62..82
    // West wall (solid full height)
    this.addPropBox(58, 1.4, 72, 0.45, 2.8, 20.4, fenceMat, true);
    // East wall (solid full height)
    this.addPropBox(78, 1.4, 72, 0.45, 2.8, 20.4, fenceMat, true);
    // South wall (solid full height)
    this.addPropBox(68, 1.4, 82, 20.4, 2.8, 0.45, fenceMat, true);
    // North wall left & right solid segments (leaving 5m wide center gate at x=65.5..70.5)
    this.addPropBox(61.75, 1.4, 62, 7.5, 2.8, 0.45, fenceMat, true);
    this.addPropBox(74.25, 1.4, 62, 7.5, 2.8, 0.45, fenceMat, true);

    // Gate steel support posts on both sides of crawl gap
    this.addPropBox(65.4, 1.5, 62, 0.35, 3.0, 0.55, postMat, false);
    this.addPropBox(70.6, 1.5, 62, 0.35, 3.0, 0.55, postMat, false);

    // LOW FENCE CRAWL-UNDER BARRIER (y = 0.78..2.65 -> blocks Standing & Crouch, lets Prone crawl under!)
    this.addPropBox(68, 1.72, 62, 5.0, 1.86, 0.36, fenceMat, true, 0.78, 2.75);
    // Glowing yellow bottom clearance bar + ground crawl-under stripes
    this.addPropBox(68, 0.81, 62, 5.05, 0.12, 0.42, hazardMat, false);
    for (let s = 0; s < 3; s++) {
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4 - s * 0.4, 0.35),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
      );
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(68, 0.08, 59.0 + s * 1.1);
      this.propsGroup.add(strip);
    }

    // 3 Glowing Fuel Barrels inside the fenced compound
    const barrelPositions = [
      new THREE.Vector3(62, 0.04, 68),
      new THREE.Vector3(74, 0.04, 70),
      new THREE.Vector3(68, 0.04, 78),
    ];
    for (let i = 0; i < barrelPositions.length; i++) {
      const bp = barrelPositions[i];
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0x991b1b,
        emissiveIntensity: 0.65,
        roughness: 0.38,
        metalness: 0.52,
      });
      const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.35, 14), bodyMat);
      bodyMesh.position.set(bp.x, bp.y + 0.68, bp.z);
      bodyMesh.castShadow = this.castShadow;
      this.propsGroup.add(bodyMesh);

      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1.18, 20),
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        })
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(bp.x, bp.y + 0.1, bp.z);
      this.propsGroup.add(ringMesh);

      const chargeMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.16, 0.24),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      chargeMesh.position.set(bp.x, bp.y + 1.44, bp.z);
      chargeMesh.visible = false;
      this.propsGroup.add(chargeMesh);

      this.world.colliders.push({
        minX: bp.x - 0.55,
        maxX: bp.x + 0.55,
        minY: 0,
        maxY: 1.4,
        minZ: bp.z - 0.55,
        maxZ: bp.z + 0.55,
        tag: 'side_mission',
      });

      this.barrels.push({
        id: i + 1,
        pos: bp,
        armed: false,
        plantHoldTimer: 0,
        bodyMesh,
        ringMesh,
        chargeMesh,
      });
    }

    // Glowing Red Blast-Zone Ring (shown once 20s countdown triggers)
    const blastRing = new THREE.Mesh(
      new THREE.RingGeometry(DOCKS_BLAST_RADIUS - 0.8, DOCKS_BLAST_RADIUS, 48),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    blastRing.rotation.x = -Math.PI / 2;
    blastRing.position.set(DOCKS_CENTER.x, 0.16, DOCKS_CENTER.z);
    blastRing.visible = false;
    this.propsGroup.add(blastRing);
    this.blastRingMesh = blastRing;

    // Guide beacon right at the low crawl-under gate first
    this.setBeacon(new THREE.Vector3(68, 0.06, 61.5), 0xfacc15);
    this.callbacks.onStatus('Sabotage — Press Z / Lie Down to crawl under the low docks fence!');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SIDE MISSION 3: VIP ESCORT
  // ═══════════════════════════════════════════════════════════════════════
  private setupVipEscort(): void {
    this.callbacks.onTeleportPlayer(VIP_PLAYER_SPAWN, Math.PI, 'sniper');
    this.vipRouteIdx = 1;
    this.vipPauseTimer = 0;

    // Lightweight Downtown Café patio awning prop at mission start
    const awningMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.65 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
    this.addPropBox(-23.2, 1.5, 22, 0.14, 3.0, 0.14, poleMat, false);
    this.addPropBox(-18.2, 1.5, 22, 0.14, 3.0, 0.14, poleMat, false);
    this.addPropBox(-20.7, 3.05, 22, 5.6, 0.22, 2.8, awningMat, false);

    // Friendly AI Informant ("Informant Lena") — 3.5x durability for fair rooftop-overwatch pacing
    this.vipNpc = this.spawnSideNpc({
      tag: 'vip_escort',
      role: 'vip_informant',
      name: 'Informant Lena',
      pos: VIP_ROUTE[0],
      yaw: Math.PI,
      weapon: 'fists',
      hp: 560,
      isFriendly: true,
    });

    // 4 Rooftop Shooters overlooking the downtown escort corridor
    const rooftopShooters: { name: string; pos: [number, number, number] }[] = [
      { name: 'Rooftop Sniper 1', pos: [-45, 26.9, -4] },
      { name: 'Rooftop Sniper 2', pos: [-20, 20.9, 27] },
      { name: 'Rooftop Sniper 3', pos: [20, 24.9, 27] },
      { name: 'Rooftop Sniper 4', pos: [20, 18.9, -43] },
    ];
    for (let i = 0; i < rooftopShooters.length; i++) {
      const s = rooftopShooters[i];
      const pos = new THREE.Vector3(s.pos[0], s.pos[1], s.pos[2]);
      const yaw = Math.atan2(VIP_ROUTE[0].x - pos.x, VIP_ROUTE[0].z - pos.z);
      this.spawnSideNpc({
        tag: 'vip_escort',
        role: 'syndicate_guard',
        name: s.name,
        pos,
        yaw,
        weapon: 'sniper',
        hp: 75,
        sniperTargetVip: true,
      });
    }

    this.setBeacon(VIP_SAFEHOUSE_POS, 0x10b981);
    this.callbacks.onStatus('VIP Escort — Use your scoped rifle (Right-Click / Aim) to snipe the 4 rooftop shooters!');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SIDE MISSION 4: ROOFTOP SNIPING DROP
  // ═══════════════════════════════════════════════════════════════════════
  private setupRooftopSnipe(): void {
    this.callbacks.onResetHelicopter(HELIPAD_GROUND, Math.PI * 0.5);
    this.callbacks.onTeleportPlayer(HELIPAD_PLAYER_SPAWN, Math.PI * 0.5, 'sniper');

    this.setBeacon(HELIPAD_GROUND, 0xfacc15);
    this.callbacks.onStatus('Rooftop Sniping Drop — Board the Rescue Helicopter at the helipad!');
  }

  private spawnDistantBoss(): void {
    if (this.distantBossNpc) return;
    const yawToSkyscraper = Math.atan2(
      TALLEST_ROOF.x - DISTANT_BOSS_ROOF.x,
      TALLEST_ROOF.z - DISTANT_BOSS_ROOF.z
    );
    this.distantBossNpc = this.spawnSideNpc({
      tag: 'rooftop_snipe',
      role: 'syndicate_boss',
      name: 'Syndicate Boss (300m)',
      pos: DISTANT_BOSS_ROOF,
      yaw: yawToSkyscraper,
      weapon: 'smg',
      hp: 70, // Guaranteed clean 1-shot kill with 4.0x Bolt Sniper at 300m
    });

    // Tall high-visibility crimson rooftop target beacon on the distant tower so he's unmistakable at 300m
    const bg = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 2.8, 78, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = 39;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 4.6, 20),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.22;
    bg.add(beam, ring);
    bg.position.copy(DISTANT_BOSS_ROOF);
    this.propsGroup.add(bg);
    this.bossBeaconMesh = bg;
  }

  // Triggered by E key or contextual mobile/HUD button
  public triggerInteract(): boolean {
    if (this.activeId === 'sabotage' && this.status === 'active' && this.phase === 0) {
      if (this.nearbyUnarmedBarrel && !this.nearbyUnarmedBarrel.armed) {
        this.armBarrel(this.nearbyUnarmedBarrel);
        return true;
      }
    }
    return false;
  }

  private armBarrel(barrel: FuelBarrelProp): void {
    if (barrel.armed) return;
    barrel.armed = true;
    barrel.chargeMesh.visible = true;
    (barrel.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(0xfacc15);
    (barrel.bodyMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0xf59e0b);
    this.callbacks.onCheckpointSound();

    const armedCount = this.barrels.filter((b) => b.armed).length;
    if (armedCount >= this.barrels.length) {
      this.phase = 1;
      this.sabotageTimer = 20;
      this.interactPrompt = '';
      if (this.blastRingMesh) this.blastRingMesh.visible = true;
      this.setBeacon(DOCKS_SAFE_ZONE, 0x10b981);
      this.callbacks.onStatus('All 3 charges armed! 20s — Crawl back out & sprint outside the red blast zone!');
    } else {
      this.callbacks.onStatus(`Charge planted (${armedCount}/${this.barrels.length})!`);
    }
  }

  private completeMission(): void {
    this.status = 'stage_complete';
    this.setBeacon(null);
    if (this.bossBeaconMesh) this.bossBeaconMesh.visible = false;
    this.interactPrompt = '';
    this.callbacks.onMissionCompleteSound();
    const meta = SIDE_MISSIONS.find((m) => m.id === this.activeId);
    this.callbacks.onStatus(`Mission Complete: ${meta?.title ?? 'Side Mission'}`);
  }

  private failMission(reason: string): void {
    if (this.status !== 'active') return;
    this.status = 'failed';
    this.failReason = reason;
    this.interactPrompt = '';
    this.callbacks.onStatus(`Mission Failed — ${reason}`);
  }

  public update(
    dt: number,
    started: boolean,
    alive: boolean,
    playerPos: THREE.Vector3,
    stance: PlayerStance,
    weapon: WeaponId,
    activeVehicle: VehicleEntity | null
  ): void {
    if (!this.activeId) return;
    this.animTime += dt;

    // Animate beacon
    if (this.beaconVisible) {
      this.beaconDiamond.rotation.y = this.animTime * 2.2;
      this.beaconDiamond.position.y = 3.2 + Math.sin(this.animTime * 3.4) * 0.45;
      const pulse = 1 + Math.sin(this.animTime * 4) * 0.08;
      this.beaconRing.scale.set(pulse, pulse, 1);
    }

    // Animate floating 3D enemy/VIP diamond markers
    for (let i = 0; i < this.actorEntries.length; i++) {
      const e = this.actorEntries[i];
      if (e.npc.state === 'downed') {
        e.markerMesh.visible = false;
        if (e.coneMesh) e.coneMesh.visible = false;
        continue;
      }
      e.markerMesh.visible = true;
      e.markerMesh.position.set(
        e.npc.position.x,
        e.npc.position.y + 2.65 + Math.sin(this.animTime * 3.5 + i) * 0.16,
        e.npc.position.z
      );
      e.markerMesh.rotation.y = this.animTime * 2.6;
    }

    if (!started || !alive || this.status !== 'active') return;

    if (this.activeId === 'ghost_alley') {
      this.updateGhostAlley(dt, playerPos, stance);
    } else if (this.activeId === 'sabotage') {
      this.updateSabotage(dt, playerPos);
    } else if (this.activeId === 'vip_escort') {
      this.updateVipEscort(dt);
    } else if (this.activeId === 'rooftop_snipe') {
      this.updateRooftopSnipe(dt, playerPos, weapon, activeVehicle);
    }
  }

  private animateWalkRig(npc: NpcEntity, speed: number, dt: number, aimRaised = false): void {
    npc.walkPhase += speed * dt * 2.4;
    const stride = Math.min(1, speed / 4.2) * 0.72;
    npc.rig.leftLeg.rotation.x = Math.sin(npc.walkPhase) * stride;
    npc.rig.rightLeg.rotation.x = -Math.sin(npc.walkPhase) * stride;
    if (aimRaised) {
      npc.rig.rightArm.rotation.x = -1.35;
      npc.rig.leftArm.rotation.x = -1.1;
    } else {
      npc.rig.leftArm.rotation.x = -Math.sin(npc.walkPhase) * stride * 0.65;
      npc.rig.rightArm.rotation.x = Math.sin(npc.walkPhase) * stride * 0.65;
    }
    npc.rig.root.position.copy(npc.position);
    npc.rig.root.rotation.y = npc.yaw;
  }

  // ─── UPDATE 1: GHOST IN THE ALLEY ───
  private updateGhostAlley(dt: number, playerPos: THREE.Vector3, stance: PlayerStance): void {
    if (this.briefcaseMesh && this.briefcaseMesh.visible) {
      this.briefcaseMesh.rotation.y = this.animTime * 1.8;
      this.briefcaseMesh.position.y = 0.92 + Math.sin(this.animTime * 3.2) * 0.14;
    }

    const playerEyeY =
      playerPos.y + (stance === 'prone' ? 0.36 : stance === 'crouch' ? 0.92 : 1.54);
    _eyeTarget.set(playerPos.x, playerEyeY, playerPos.z);

    let beingSeen = false;
    const stanceRangeMult = stance === 'prone' ? 0.56 : stance === 'crouch' ? 0.74 : 1.0;
    const detectRate = stance === 'prone' ? 46 : stance === 'crouch' ? 72 : 138;

    for (let i = 0; i < this.actorEntries.length; i++) {
      const entry = this.actorEntries[i];
      const npc = entry.npc;
      if (npc.state === 'downed') continue;

      // Patrol smoothly along assigned waypoints
      if (npc.patrolRoute && npc.patrolRoute.length > 1) {
        const idx = npc.patrolIndex ?? 0;
        const target = npc.patrolRoute[idx];
        const dx = target.x - npc.position.x;
        const dz = target.z - npc.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.75) {
          npc.stateTimer -= dt;
          this.animateWalkRig(npc, 0, dt, false);
          if (npc.stateTimer <= 0) {
            npc.patrolIndex = (idx + 1) % npc.patrolRoute.length;
            npc.stateTimer = 1.1;
          }
        } else {
          const moveSpeed = 2.05;
          const desiredYaw = Math.atan2(dx, dz);
          npc.yaw += angleDiff(desiredYaw, npc.yaw) * Math.min(1, dt * 6);
          npc.position.x += (dx / dist) * moveSpeed * dt;
          npc.position.z += (dz / dist) * moveSpeed * dt;
          this.animateWalkRig(npc, moveSpeed, dt, false);
        }
      }

      if (entry.coneMesh) {
        entry.coneMesh.position.set(npc.position.x, npc.position.y + 0.09, npc.position.z);
        entry.coneMesh.rotation.y = npc.yaw;
      }

      // Check player inside detection cone (blocked cleanly by crates when crouched/prone!)
      const range = (npc.stealthVisionRange ?? 14) * stanceRangeMult;
      const halfAngle = npc.stealthVisionHalfAngle ?? 0.55;
      const toPx = playerPos.x - npc.position.x;
      const toPz = playerPos.z - npc.position.z;
      const horizDist = Math.hypot(toPx, toPz);

      let guardSeesPlayer = false;
      if (horizDist < range) {
        const angleToPlayer = Math.atan2(toPx, toPz);
        const diff = Math.abs(angleDiff(angleToPlayer, npc.yaw));
        if (diff <= halfAngle || horizDist < 1.65) {
          _eyeGuard.set(npc.position.x, npc.position.y + 1.55, npc.position.z);
          if (this.world.hasLineOfSight(_eyeGuard, _eyeTarget)) {
            guardSeesPlayer = true;
            beingSeen = true;
            npc.calloutText = 'Hold it! Who is there?';
            npc.calloutTimer = 1.2;
          }
        }
      }

      if (entry.coneMat) {
        entry.coneMat.color.setHex(guardSeesPlayer ? 0xfacc15 : 0xef4444);
        entry.coneMat.opacity = guardSeesPlayer ? 0.44 : 0.22;
      }
    }

    if (beingSeen) {
      this.stealthAlert = Math.min(100, this.stealthAlert + detectRate * dt);
      if (this.stealthAlert >= 100) {
        this.failMission('Spotted in a guard detection cone! Stay Crouched (C) or Prone (Z) behind crates.');
        return;
      }
    } else {
      this.stealthAlert = Math.max(0, this.stealthAlert - 58 * dt);
    }

    // Phase 0: Grab the glowing briefcase
    if (this.phase === 0) {
      const dCase = Math.hypot(playerPos.x - ALLEY_BRIEFCASE_POS.x, playerPos.z - ALLEY_BRIEFCASE_POS.z);
      if (dCase < 2.8) {
        this.phase = 1;
        if (this.briefcaseMesh) this.briefcaseMesh.visible = false;
        this.callbacks.onCheckpointSound();
        this.setBeacon(ALLEY_EXTRACT_POS, 0x10b981);
        this.callbacks.onStatus('Briefcase secured! Slip out to the green Extraction Point unseen!');
      }
    } else if (this.phase === 1) {
      const dExt = Math.hypot(playerPos.x - ALLEY_EXTRACT_POS.x, playerPos.z - ALLEY_EXTRACT_POS.z);
      if (dExt < 4.5) {
        this.completeMission();
      }
    }
  }

  // ─── UPDATE 2: SABOTAGE ───
  private updateSabotage(dt: number, playerPos: THREE.Vector3): void {
    if (this.phase === 0) {
      // Once player crawls inside compound (z > 62.6), shift beacon to nearest unarmed barrel
      let nearest: FuelBarrelProp | null = null;
      let nearestDist = Infinity;

      for (let i = 0; i < this.barrels.length; i++) {
        const b = this.barrels[i];
        if (b.armed) {
          // Blink planted charge
          b.chargeMesh.visible = Math.floor(this.animTime * 8) % 2 === 0;
          continue;
        }
        const d = Math.hypot(playerPos.x - b.pos.x, playerPos.z - b.pos.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = b;
        }
      }

      if (nearest && playerPos.z > 62.5) {
        this.setBeacon(nearest.pos, 0xf97316);
      }

      if (nearest && nearestDist < 3.4) {
        this.nearbyUnarmedBarrel = nearest;
        this.interactPrompt = 'Plant Charge on Fuel Barrel (E)';
        // Also auto-plant if player stays right next to the barrel for 0.85s (effortless on mobile!)
        if (nearestDist < 2.15) {
          nearest.plantHoldTimer += dt;
          if (nearest.plantHoldTimer >= 0.85) {
            this.armBarrel(nearest);
          }
        } else {
          nearest.plantHoldTimer = 0;
        }
      } else {
        this.nearbyUnarmedBarrel = null;
        this.interactPrompt = '';
      }
    } else if (this.phase === 1) {
      this.sabotageTimer = Math.max(0, this.sabotageTimer - dt);

      // Blink all charges rapidly as detonation approaches
      const blinkHz = this.sabotageTimer < 6 ? 16 : 9;
      for (let i = 0; i < this.barrels.length; i++) {
        this.barrels[i].chargeMesh.visible = Math.floor(this.animTime * blinkHz) % 2 === 0;
      }

      const distFromBlast = Math.hypot(playerPos.x - DOCKS_CENTER.x, playerPos.z - DOCKS_CENTER.z);
      const distToSafe = Math.hypot(playerPos.x - DOCKS_SAFE_ZONE.x, playerPos.z - DOCKS_SAFE_ZONE.z);

      if (distFromBlast > DOCKS_BLAST_RADIUS + 1.5 || distToSafe < 6.0) {
        // Trigger spectacular multi-barrel detonation VFX!
        for (let i = 0; i < this.barrels.length; i++) {
          this.callbacks.onExplosion(this.barrels[i].pos);
          this.barrels[i].bodyMesh.visible = false;
          this.barrels[i].ringMesh.visible = false;
          this.barrels[i].chargeMesh.visible = false;
        }
        if (this.blastRingMesh) this.blastRingMesh.visible = false;
        this.completeMission();
        return;
      }

      if (this.sabotageTimer <= 0) {
        for (let i = 0; i < this.barrels.length; i++) {
          this.callbacks.onExplosion(this.barrels[i].pos);
        }
        this.callbacks.onDamagePlayer(45);
        this.failMission('Caught inside the blast zone! Crawl under the fence and sprint north before 0s.');
      }
    }
  }

  // ─── UPDATE 3: VIP ESCORT ───
  private updateVipEscort(dt: number): void {
    const vip = this.vipNpc;
    if (!vip) return;

    if (vip.hp <= 0 || vip.state === 'downed') {
      vip.state = 'downed';
      this.failMission('Informant Lena was taken out by rooftop shooters!');
      return;
    }

    // Count remaining rooftop shooters
    let shootersAlive = 0;
    for (let i = 0; i < this.actorEntries.length; i++) {
      const n = this.actorEntries[i].npc;
      if (n.sniperTargetVip && n.state !== 'downed') {
        shootersAlive++;
        // Face VIP and fire readable red sniper tracers on fair intervals
        const dx = vip.position.x - n.position.x;
        const dz = vip.position.z - n.position.z;
        const desiredYaw = Math.atan2(dx, dz);
        n.yaw += angleDiff(desiredYaw, n.yaw) * Math.min(1, dt * 8);
        this.animateWalkRig(n, 0, dt, true);

        n.fireCooldown -= dt;
        if (n.fireCooldown <= 0) {
          n.fireCooldown = 3.8 + Math.random() * 1.5;
          _vA.set(n.position.x, n.position.y + 1.5, n.position.z);
          // Readable sniper tracers with fair hit cadence so player can counter-snipe smoothly
          const hitsVip = Math.random() < 0.5;
          _vB.set(
            vip.position.x + (hitsVip ? 0 : (Math.random() - 0.5) * 3.2),
            vip.position.y + (hitsVip ? 1.1 : 0.4),
            vip.position.z + (hitsVip ? 0 : (Math.random() - 0.5) * 3.2)
          );
          this.callbacks.onShotTracer(_vA, _vB, 'sniper');
          if (hitsVip) {
            vip.hp = Math.max(0, vip.hp - 10);
            vip.hitFlash = 1;
            vip.calloutText = 'Sniper on the roofs! Cover me!';
            vip.calloutTimer = 2.0;
            this.vipPauseTimer = 0.6;
          }
        }
      }
    }

    // Move friendly VIP along the boulevard toward the Safe House
    if (this.vipRouteIdx < VIP_ROUTE.length) {
      if (this.vipPauseTimer > 0) {
        this.vipPauseTimer -= dt;
        this.animateWalkRig(vip, 0, dt, false);
      } else {
        const wp = VIP_ROUTE[this.vipRouteIdx];
        const dx = wp.x - vip.position.x;
        const dz = wp.z - vip.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.85) {
          this.vipRouteIdx++;
        } else {
          // Jog swiftly once all 4 rooftop shooters are down!
          const speed = shootersAlive === 0 ? 4.8 : 2.15;
          const desiredYaw = Math.atan2(dx, dz);
          vip.yaw += angleDiff(desiredYaw, vip.yaw) * Math.min(1, dt * 7);
          vip.position.x += (dx / d) * speed * dt;
          vip.position.z += (dz / d) * speed * dt;
          vip.position.y = this.world.getGroundHeight(vip.position.x, vip.position.z);
          this.animateWalkRig(vip, speed, dt, false);
        }
      }
    } else {
      this.animateWalkRig(vip, 0, dt, false);
      if (shootersAlive === 0) {
        this.completeMission();
      } else {
        vip.calloutText = `Eliminate the last ${shootersAlive} rooftop shooter${shootersAlive > 1 ? 's' : ''}!`;
        vip.calloutTimer = 0.5;
      }
    }
  }

  // ─── UPDATE 4: ROOFTOP SNIPING DROP ───
  private updateRooftopSnipe(
    dt: number,
    playerPos: THREE.Vector3,
    weapon: WeaponId,
    activeVehicle: VehicleEntity | null
  ): void {
    if (this.phase === 0) {
      // Stage 0: Board Helicopter
      if (activeVehicle && activeVehicle.type === 'helicopter') {
        this.phase = 1;
        this.callbacks.onCheckpointSound();
        this.setBeacon(TALLEST_ROOF, 0xfacc15);
        this.callbacks.onStatus('Fly & land safely on the tallest marked skyscraper roof!');
      }
    } else if (this.phase === 1) {
      // Stage 1: Land safely on tallest skyscraper roof (-13, 30.92, -52) with generous landing zone
      if (activeVehicle && activeVehicle.type === 'helicopter') {
        const horizDist = Math.hypot(
          activeVehicle.position.x - TALLEST_ROOF.x,
          activeVehicle.position.z - TALLEST_ROOF.z
        );
        const onRoof =
          horizDist < 15.5 &&
          activeVehicle.position.y >= 28.5 &&
          (activeVehicle.grounded || Math.abs(activeVehicle.velocity.y) < 4.5);
        if (onRoof) {
          this.phase = 2;
          this.callbacks.onCheckpointSound();
          this.setBeacon(null);
          this.callbacks.onStatus('Touchdown! Press E / Exit to step out onto the skyscraper roof.');
        }
      }
    } else if (this.phase === 2) {
      // Stage 2: Step out onto the roof
      const horizDist = Math.hypot(playerPos.x - TALLEST_ROOF.x, playerPos.z - TALLEST_ROOF.z);
      if (!activeVehicle && playerPos.y >= 28.4 && horizDist < 17) {
        this.phase = 3;
        this.spawnDistantBoss();
        this.callbacks.onEquipWeapon('sniper');
        this.callbacks.onCheckpointSound();
        this.callbacks.onStatus('Boss spotted 300m SE on the Coastal Tower! Aim with 4.0x Sniper and eliminate him!');
      }
    } else if (this.phase === 3) {
      // Stage 3: Eliminate distant Syndicate Boss 300m away
      if (this.distantBossNpc) {
        if (this.distantBossNpc.state === 'downed') {
          this.phase = 4;
          if (this.bossBeaconMesh) this.bossBeaconMesh.visible = false;
          this.callbacks.onCheckpointSound();
          this.setBeacon(AIRFIELD_RETURN, 0x10b981);
          this.callbacks.onStatus('300m target neutralized! Re-board your helicopter and fly back to the airfield!');
        } else {
          // Subtle idle stance on the distant tower roof
          this.distantBossNpc.yaw =
            Math.atan2(TALLEST_ROOF.x - DISTANT_BOSS_ROOF.x, TALLEST_ROOF.z - DISTANT_BOSS_ROOF.z) +
            Math.sin(this.animTime * 0.5) * 0.25;
          this.animateWalkRig(this.distantBossNpc, 0, dt, false);
        }
      }
      if (weapon !== 'sniper' && Math.floor(this.animTime) % 10 === 0) {
        // Objective bar reminds player to equip 4.0x Sniper
      }
    } else if (this.phase === 4) {
      // Stage 4: Fly helicopter back to Airfield Runway (generous approach/landing radius)
      if (activeVehicle && activeVehicle.type === 'helicopter') {
        const horizDist = Math.hypot(
          activeVehicle.position.x - AIRFIELD_RETURN.x,
          activeVehicle.position.z - AIRFIELD_RETURN.z
        );
        if (horizDist < 28 && activeVehicle.position.y < 8.0) {
          this.completeMission();
        }
      }
    }
  }

  public getTrackedActors(): { npc: NpcEntity; label: string; isFriendly: boolean }[] {
    const list: { npc: NpcEntity; label: string; isFriendly: boolean }[] = [];
    for (let i = 0; i < this.actorEntries.length; i++) {
      const n = this.actorEntries[i].npc;
      if (n.state === 'downed') continue;
      list.push({
        npc: n,
        label: n.isFriendly ? 'VIP' : n.role === 'syndicate_boss' ? 'BOSS' : 'HOSTILE',
        isFriendly: Boolean(n.isFriendly),
      });
    }
    return list;
  }

  public getMinimapBlips(): MinimapBlip[] {
    const out: MinimapBlip[] = [];
    if (!this.activeId) return out;
    if (this.beaconVisible) {
      out.push({ x: this.beaconPos.x, z: this.beaconPos.z, kind: 'waypoint' });
    }
    for (let i = 0; i < this.actorEntries.length; i++) {
      const n = this.actorEntries[i].npc;
      if (n.state === 'downed') continue;
      out.push({
        x: n.position.x,
        z: n.position.z,
        kind: n.isFriendly ? 'vip' : 'mission_enemy',
      });
    }
    return out;
  }

  public getHudState(playerPos: THREE.Vector3, weapon: WeaponId): MissionHudState {
    const meta = SIDE_MISSIONS.find((m) => m.id === this.activeId) ?? SIDE_MISSIONS[0];
    let objective = '';
    let progressText = '';
    let timerSec: number | null = null;
    let distanceM: number | null = this.beaconVisible ? Math.round(playerPos.distanceTo(this.beaconPos)) : null;
    let vipHpPct: number | null = null;
    let stealthAlertPct: number | null = null;

    if (this.activeId === 'ghost_alley') {
      stealthAlertPct = Math.round(this.stealthAlert);
      if (this.phase === 0) {
        objective = 'Sneak past 4 patrolling guards (Crouch/Prone behind crates) and grab the briefcase';
        progressText = 'Briefcase 0/1';
      } else {
        objective = 'Reach the green Extraction Point without entering guard detection cones';
        progressText = 'Extract';
      }
    } else if (this.activeId === 'sabotage') {
      const armed = this.barrels.filter((b) => b.armed).length;
      if (this.phase === 0) {
        objective =
          playerPos.z < 62.4
            ? 'Go Prone (Z / Lie Down) to crawl under the low docks fence'
            : 'Plant charges (E) on all 3 glowing fuel barrels';
        progressText = `Barrels ${armed}/${this.barrels.length}`;
      } else {
        objective = 'Crawl back out & sprint outside the red blast zone before detonation!';
        progressText = 'Escape!';
        timerSec = Math.ceil(this.sabotageTimer);
      }
    } else if (this.activeId === 'vip_escort') {
      const shootersAlive = this.actorEntries.filter(
        (e) => e.npc.sniperTargetVip && e.npc.state !== 'downed'
      ).length;
      vipHpPct = this.vipNpc ? Math.max(0, Math.round((this.vipNpc.hp / this.vipNpc.maxHp) * 100)) : 0;
      objective =
        shootersAlive > 0
          ? 'Escort Informant Lena to the safe house — snipe the 4 rooftop shooters'
          : 'All rooftop shooters cleared! Escort Informant Lena to the safe house';
      progressText = `Snipers ${4 - shootersAlive}/4`;
    } else if (this.activeId === 'rooftop_snipe') {
      if (this.phase === 0) {
        objective = 'Board the Rescue Helicopter at the downtown helipad';
        progressText = 'Step 1/5';
      } else if (this.phase === 1) {
        objective = 'Fly and land safely on the tallest marked skyscraper roof';
        progressText = 'Step 2/5';
      } else if (this.phase === 2) {
        objective = 'Step out of the helicopter onto the skyscraper roof (E / Exit)';
        progressText = 'Step 3/5';
      } else if (this.phase === 3) {
        objective =
          weapon === 'sniper'
            ? 'Use 4.0x Sniper zoom to eliminate the Syndicate Boss 300m SE on the Coastal Tower'
            : 'Equip Bolt Sniper (5) and eliminate the Syndicate Boss 300m away';
        progressText = 'Step 4/5';
        if (this.distantBossNpc) {
          distanceM = Math.round(playerPos.distanceTo(this.distantBossNpc.position));
        }
      } else {
        objective = 'Re-board your helicopter and fly back to the Airfield runway';
        progressText = 'Step 5/5';
      }
    }

    return {
      mode: 'side',
      sideMissionId: this.activeId ?? undefined,
      campaignTitle: 'Side Missions',
      missionIndex: meta.index,
      totalMissions: SIDE_MISSIONS.length,
      title: meta.title,
      objective,
      progressText,
      timerSec,
      distanceM,
      status: this.status,
      stageCompleteSummary: this.status === 'stage_complete' ? meta.completeSummary : undefined,
      failReason: this.status === 'failed' ? this.failReason : undefined,
      interactPrompt: this.interactPrompt || undefined,
      vipHpPct,
      stealthAlertPct,
      completedMissions: this.status === 'stage_complete' ? 1 : 0,
    };
  }
}
