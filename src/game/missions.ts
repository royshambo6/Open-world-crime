import * as THREE from 'three';
import {
  MinimapBlip,
  MissionHudState,
  NpcEntity,
  NpcRole,
  SideMissionId,
  VehicleEntity,
  VehicleType,
  WeaponId,
} from './types';
import { WorldData } from './world';
import { buildHumanoid } from './models';

export interface MainMissionMeta {
  index: number;
  title: string;
  tag: string;
  shortDesc: string;
  summary: string;
  nextTitle: string;
  tacticalId?: SideMissionId;
}

export const MAIN_MISSIONS: MainMissionMeta[] = [
  {
    index: 1,
    title: 'Street Intel',
    tag: 'Combat',
    shortDesc: 'Walk to the downtown beacon, defeat 3 guards, and collect the keycard.',
    summary: 'Keycard collected! You decrypted the Syndicate courier route into the west alley.',
    nextTitle: 'Ghost in the Alley',
  },
  {
    index: 2,
    title: 'Ghost in the Alley',
    tag: 'Stealth',
    shortDesc: 'Sneak past 4 patrolling guards using Crouch and Prone behind crates to steal the briefcase.',
    summary: 'Briefcase stolen unseen! You slipped past all 4 downtown alley guards without raising the alarm.',
    nextTitle: 'Need for Speed',
    tacticalId: 'ghost_alley',
  },
  {
    index: 3,
    title: 'Need for Speed',
    tag: 'Race',
    shortDesc: 'Race a bicycle or motorcycle through 5 street checkpoints before the 60-second timer ends.',
    summary: 'All 5 street checkpoints cleared in time! Syndicate fuel shipments traced to the south docks.',
    nextTitle: 'Sabotage',
  },
  {
    index: 4,
    title: 'Sabotage',
    tag: 'Demolition',
    shortDesc: 'Crawl Prone under a low fence at the docks, plant charges on 3 glowing fuel barrels, and escape in 20s.',
    summary: 'Fuel depot demolished! All 3 charges detonated cleanly after you cleared the blast zone.',
    nextTitle: 'Highway Ambush',
    tacticalId: 'sabotage',
  },
  {
    index: 5,
    title: 'Highway Ambush',
    tag: 'Assault',
    shortDesc: 'Drive a car to the coastal warehouse and eliminate 5 armed syndicate guards.',
    summary: 'Coastal warehouse cleared! An informant at the downtown café needs an armed escort.',
    nextTitle: 'VIP Escort',
  },
  {
    index: 6,
    title: 'VIP Escort',
    tag: 'Overwatch',
    shortDesc: 'Walk alongside a friendly AI informant from the café to a safe house while sniping 4 rooftop shooters.',
    summary: 'Informant Lena reached the safe house safely with all 4 rooftop snipers eliminated!',
    nextTitle: 'Sky High',
    tacticalId: 'vip_escort',
  },
  {
    index: 7,
    title: 'Sky High',
    tag: 'Flight',
    shortDesc: 'Board a stunt plane or helicopter at the airfield and fly through 4 high-altitude aerial rings.',
    summary: 'Airspace secured! Long-range recon pinpointed a Syndicate lieutenant across the bay.',
    nextTitle: 'Rooftop Sniping Drop',
  },
  {
    index: 8,
    title: 'Rooftop Sniping Drop',
    tag: '300m Snipe',
    shortDesc: 'Land a helicopter on the tallest skyscraper roof, step out, and snipe a boss 300m away using the 4.0x Sniper.',
    summary: '300-meter rooftop shot confirmed and chopper returned to Suncoast Airfield!',
    nextTitle: 'The Triathlon',
    tacticalId: 'rooftop_snipe',
  },
  {
    index: 9,
    title: 'The Triathlon',
    tag: 'Multi-Vehicle',
    shortDesc: 'Win a nonstop 3-stage checkpoint race against a rival AI racer (foot → bicycle → sports car → helicopter).',
    summary: 'First place! You outraced Rival Kai across foot, bicycle, sports car, and helicopter.',
    nextTitle: 'Airfield Takeover',
  },
  {
    index: 10,
    title: 'Airfield Takeover',
    tag: 'Heist',
    shortDesc: 'Snipe 3 watchtower guards from outside the fence, drive a car through the gate, and hijack the private stunt plane.',
    summary: 'Airborne! You breached Suncoast Airfield and hijacked the Syndicate private stunt plane.',
    nextTitle: 'Blackout',
  },
  {
    index: 11,
    title: 'Blackout',
    tag: 'Sabotage Air',
    shortDesc: 'Fly a helicopter to 4 skyscraper rooftops and destroy 4 glowing power generators with your sniper rifle.',
    summary: 'City power grid offline! Suncoast City is plunged into darkness—time for the Final Showdown.',
    nextTitle: 'Final Showdown',
  },
  {
    index: 12,
    title: 'Final Showdown',
    tag: 'Grand Finale',
    shortDesc: 'Land on the main skyscraper helipad and defeat the Syndicate Crime Lord and his guards.',
    summary: 'The Syndicate Crime Lord is defeated and Suncoast City is free!',
    nextTitle: '',
  },
];

export interface MissionCallbacks {
  onStatus: (msg: string) => void;
  onCheckpointSound: () => void;
  onMissionCompleteSound: () => void;
  onExplosion: (pos: THREE.Vector3) => void;
  onTeleportPlayer: (pos: THREE.Vector3, yaw: number, weapon?: WeaponId) => void;
  onStageVehicle: (type: VehicleType, pos: THREE.Vector3, yaw: number) => void;
  onEquipWeapon: (weapon: WeaponId) => void;
  onShotTracer: (origin: THREE.Vector3, end: THREE.Vector3, weapon: WeaponId) => void;
}

interface PowerGeneratorProp {
  id: number;
  name: string;
  pos: THREE.Vector3;
  hp: number;
  destroyed: boolean;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
}

const CAMPAIGN_TITLE = 'Operation: Suncoast Takedown';
const TOTAL_MAIN_MISSIONS = MAIN_MISSIONS.length;

// Mission 2: 5 street checkpoints
const STREET_CHECKPOINTS: THREE.Vector3[] = [
  new THREE.Vector3(-34, 0.08, -12),
  new THREE.Vector3(-34, 0.08, -54),
  new THREE.Vector3(8, 0.08, -54),
  new THREE.Vector3(50, 0.08, -28),
  new THREE.Vector3(50, 0.08, 16),
];

// Mission 4: 4 aerial rings
const AERIAL_RINGS: THREE.Vector3[] = [
  new THREE.Vector3(106, 36, -65),
  new THREE.Vector3(36, 46, -68),
  new THREE.Vector3(-26, 50, -18),
  new THREE.Vector3(24, 42, 40),
];

const DOWNTOWN_BEACON = new THREE.Vector3(-13, 0.06, -22);
const WAREHOUSE_BEACON = new THREE.Vector3(28, 0.06, 66);
const AIRFIELD_BEACON = new THREE.Vector3(106, 0.06, 54);
const SKYSCRAPER_HELIPAD = new THREE.Vector3(-13, 30.92, -52);

// Mission 6: The Triathlon coordinates
const TRI_START = new THREE.Vector3(-34, 0.04, 34);
const TRI_BIKE_POS = new THREE.Vector3(-34, 0.04, -10);
const TRI_CAR_POS = new THREE.Vector3(50, 0.04, -34);
const TRI_HELI_POS = new THREE.Vector3(84, 0.06, 52);
const TRI_FINISH_POS = new THREE.Vector3(-13, 33.5, -52);

const RIVAL_PATH: { pos: THREE.Vector3; leg: number; speed: number }[] = [
  { pos: new THREE.Vector3(-36.5, 0.04, 34), leg: 0, speed: 5.0 },
  { pos: new THREE.Vector3(-36, 0.04, -10), leg: 0, speed: 5.0 },
  { pos: new THREE.Vector3(-34, 0.04, -34), leg: 1, speed: 10.6 },
  { pos: new THREE.Vector3(50, 0.04, -34), leg: 1, speed: 10.6 },
  { pos: new THREE.Vector3(54, 0.04, 16), leg: 2, speed: 18.2 },
  { pos: new THREE.Vector3(84, 0.06, 52), leg: 2, speed: 18.2 },
  { pos: new THREE.Vector3(60, 26, 22), leg: 3, speed: 20.5 },
  { pos: new THREE.Vector3(-13, 33.5, -52), leg: 3, speed: 20.5 },
];

// Mission 7: Airfield Takeover coordinates
const M7_PLAYER_SPAWN = new THREE.Vector3(64, 0.04, 21);
const M7_CAR_SPAWN = new THREE.Vector3(64, 0.04, 13);
const M7_GATE_POS = new THREE.Vector3(88, 0.06, 21);
const M7_PLANE_POS = new THREE.Vector3(106, 0.06, 54);
const M7_WATCHTOWERS: { name: string; x: number; z: number }[] = [
  { name: 'North Tower Guard', x: 90, z: -14 },
  { name: 'South Tower Guard', x: 90, z: 50 },
  { name: 'East Tower Guard', x: 124, z: 18 },
];

// Mission 8: Blackout rooftop power generator coordinates (4 distinct downtown skyscrapers)
const M8_PLAYER_SPAWN = new THREE.Vector3(21, 0.04, -8);
const M8_HELI_SPAWN = new THREE.Vector3(29, 0.37, -8);
const M8_GENERATORS: { name: string; pos: THREE.Vector3 }[] = [
  { name: 'NW Roof Generator', pos: new THREE.Vector3(-55, 22.92, -52) },
  { name: 'Central Spire Generator', pos: new THREE.Vector3(-13, 30.92, -52) },
  { name: 'West Plaza Generator', pos: new THREE.Vector3(-55, 26.92, -8) },
  { name: 'SE Tower Generator', pos: new THREE.Vector3(29, 24.92, 36) },
];

const _tmpV1 = new THREE.Vector3();

export class MissionController {
  private scene: THREE.Scene;
  private world: WorldData;
  private npcs: NpcEntity[];
  private shadowTex: THREE.Texture;
  private castShadow: boolean;
  private callbacks: MissionCallbacks;

  private missionIndex = 1; // 1..8
  private phase = 0;
  private status: MissionHudState['status'] = 'active';
  private failReason = '';
  private completedMissions = 0;
  private elapsedStorySec = 0;
  private checkpointIdx = 0;
  private raceTimer = 60;
  private ringIdx = 0;
  private nextNpcId = 500;
  private animTime = 0;
  private vehicleHintCooldown = 0;

  // Lightweight reusable 3D glowing waypoint beacon
  private beaconGroup: THREE.Group;
  private beaconRing: THREE.Mesh;
  private beaconBeam: THREE.Mesh;
  private beaconDiamond: THREE.Mesh;
  private beaconPos = new THREE.Vector3();
  private beaconVisible = false;

  // Lightweight reusable 3D aerial rings for Mission 4
  private ringMeshes: THREE.Mesh[] = [];
  private activeRingMat: THREE.MeshBasicMaterial;
  private upcomingRingMat: THREE.MeshBasicMaterial;
  private suppressed = false;

  // Dynamic props container for Missions 6, 7, 8 (disposed cleanly on mission change)
  private propsGroup: THREE.Group;
  private enemyMarkerMeshes: { npc: NpcEntity; marker: THREE.Mesh }[] = [];

  // Mission 6: Rival AI Racer state
  private rivalGroup: THREE.Group | null = null;
  private rivalParts: THREE.Object3D[] = [];
  private rivalRotor: THREE.Object3D | null = null;
  private rivalPos = new THREE.Vector3();
  private rivalPathIdx = 1;
  private rivalLeg = 0;

  // Mission 7: Airfield Takeover state
  private gateArms: THREE.Object3D[] = [];
  private gateBreached = false;
  private reinforcementTimer = 35;

  // Mission 8: Blackout state
  private generators: PowerGeneratorProp[] = [];
  private nearbyHoverGen: PowerGeneratorProp | null = null;
  private blackoutVictory = false;

  constructor(
    scene: THREE.Scene,
    world: WorldData,
    npcs: NpcEntity[],
    shadowTex: THREE.Texture,
    castShadow: boolean,
    callbacks: MissionCallbacks
  ) {
    this.scene = scene;
    this.world = world;
    this.npcs = npcs;
    this.shadowTex = shadowTex;
    this.castShadow = castShadow;
    this.callbacks = callbacks;

    this.propsGroup = new THREE.Group();
    this.scene.add(this.propsGroup);

    // Build reusable glowing yellow waypoint beacon
    this.beaconGroup = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.beaconRing = new THREE.Mesh(new THREE.RingGeometry(2.3, 3.15, 24), ringMat);
    this.beaconRing.rotation.x = -Math.PI / 2;
    this.beaconRing.position.y = 0.12;

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.35, 48, 14, 1, true), beamMat);
    this.beaconBeam.position.y = 24;

    const diamondMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.beaconDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), diamondMat);
    this.beaconDiamond.position.y = 3.4;

    this.beaconGroup.add(this.beaconRing, this.beaconBeam, this.beaconDiamond);
    this.scene.add(this.beaconGroup);

    // Build 4 reusable high-altitude aerial rings (hidden until Mission 4)
    this.activeRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.94,
    });
    this.upcomingRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.44,
    });

    const torusGeo = new THREE.TorusGeometry(8.5, 0.55, 8, 24);
    for (let i = 0; i < AERIAL_RINGS.length; i++) {
      const m = new THREE.Mesh(torusGeo, this.upcomingRingMat);
      m.position.copy(AERIAL_RINGS[i]);
      const nextPt = AERIAL_RINGS[(i + 1) % AERIAL_RINGS.length];
      m.lookAt(nextPt);
      m.visible = false;
      this.scene.add(m);
      this.ringMeshes.push(m);
    }

    this.setupMission(1);
  }

  public getStatus(): MissionHudState['status'] {
    return this.status;
  }

  public getMissionIndex(): number {
    return this.missionIndex;
  }

  public isBlackoutVictory(): boolean {
    return this.blackoutVictory;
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
    this.beaconGroup.visible = !this.suppressed;
    (this.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.beaconBeam.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.beaconDiamond.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
  }

  private clearMissionEnemies(): void {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (n.missionTag) {
        if (n.coverNode && n.coverNode.occupiedBy === n.id) {
          n.coverNode.occupiedBy = null;
        }
        this.scene.remove(n.rig.root);
        this.npcs.splice(i, 1);
      }
    }
  }

  private clearStoryProps(): void {
    this.world.removeCollidersByTag('story_mission');
    this.enemyMarkerMeshes.length = 0;
    this.rivalGroup = null;
    this.rivalParts.length = 0;
    this.rivalRotor = null;
    this.gateArms.length = 0;
    this.gateBreached = false;
    this.generators.length = 0;
    this.nearbyHoverGen = null;

    while (this.propsGroup.children.length > 0) {
      const child = this.propsGroup.children[0];
      this.propsGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        }
      });
    }
  }

  private spawnSyndicateEnemy(
    role: NpcRole,
    name: string,
    x: number,
    y: number,
    z: number,
    weapon: WeaponId,
    maxHp: number,
    missionTag: string,
    roofBound?: { minX: number; maxX: number; minZ: number; maxZ: number },
    withMarker = false
  ): NpcEntity {
    const id = this.nextNpcId++;
    const rig = buildHumanoid({
      role,
      seed: id * 7,
      shadowTex: this.shadowTex,
      castShadow: this.castShadow,
    });
    const pos = new THREE.Vector3(x, y, z);
    rig.root.position.copy(pos);
    this.scene.add(rig.root);

    const npc: NpcEntity = {
      id,
      role,
      name,
      rig,
      position: pos,
      velocity: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      state: 'idle',
      weapon,
      stateTimer: 1.4,
      reactionTimer: 0.45,
      fireCooldown: 0.8,
      burstLeft: 2,
      burstPause: 0,
      meleeSwingTimer: 0,
      crouchAmount: 0,
      walkPhase: 0,
      patrolTarget: pos.clone(),
      coverNode: null,
      strafeDir: id % 2 === 0 ? 1 : -1,
      hitFlash: 0,
      downedTimer: 0,
      calloutText: '',
      calloutTimer: 0,
      dodgeCooldown: 0,
      alertedByGunfire: false,
      missionTag,
      roofBound,
    };
    this.npcs.push(npc);

    if (withMarker) {
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.5, 0),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      marker.position.set(x, y + 2.75, z);
      this.propsGroup.add(marker);
      this.enemyMarkerMeshes.push({ npc, marker });
    }
    return npc;
  }

  private countMissionStatus(tag: string): { alive: number; total: number } {
    let alive = 0;
    let total = 0;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (n.missionTag === tag) {
        total++;
        if (n.state !== 'downed') alive++;
      }
    }
    return { alive, total };
  }

  public startMission(index: number): void {
    const clamped = Math.max(1, Math.min(TOTAL_MAIN_MISSIONS, index));
    this.setupMission(clamped);
    const meta = MAIN_MISSIONS[clamped - 1];
    this.callbacks.onStatus(`Mission ${clamped}: ${meta.title}`);
  }

  public retryCurrentMission(): void {
    this.setupMission(this.missionIndex);
    const meta = MAIN_MISSIONS[this.missionIndex - 1];
    this.callbacks.onStatus(`Retrying Mission ${this.missionIndex}: ${meta.title}`);
  }

  private setupMission(index: number): void {
    this.missionIndex = index;
    this.phase = 0;
    this.status = 'active';
    this.failReason = '';
    this.blackoutVictory = false;
    // Keep dramatic blackout night sky for Mission 12 Final Showdown; daylight for all earlier stages
    this.world.setBlackout(index === 12 ? 0.92 : 0);
    this.clearMissionEnemies();
    this.clearStoryProps();
    this.ringMeshes.forEach((m) => (m.visible = false));

    if (index === 1) {
      this.setBeacon(DOWNTOWN_BEACON, 0xfacc15);
    } else if (index === 3) {
      this.checkpointIdx = 0;
      this.raceTimer = 60;
      this.setBeacon(STREET_CHECKPOINTS[0], 0xfacc15);
    } else if (index === 5) {
      this.setBeacon(WAREHOUSE_BEACON, 0xfacc15);
    } else if (index === 7) {
      this.ringIdx = 0;
      this.setBeacon(AIRFIELD_BEACON, 0x38bdf8);
    } else if (index === 9) {
      this.setupTriathlon();
    } else if (index === 10) {
      this.setupAirfieldTakeover();
    } else if (index === 11) {
      this.setupBlackout();
    } else if (index === 12) {
      this.setBeacon(SKYSCRAPER_HELIPAD, 0xf59e0b);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // MISSION 6: THE TRIATHLON
  // ═══════════════════════════════════════════════════════════════════════
  private setupTriathlon(): void {
    this.callbacks.onStageVehicle('bicycle', TRI_BIKE_POS, Math.PI * 0.5);
    this.callbacks.onStageVehicle('car', TRI_CAR_POS, 0);
    this.callbacks.onStageVehicle('helicopter', TRI_HELI_POS, -Math.PI * 0.72);
    this.callbacks.onTeleportPlayer(TRI_START, Math.PI, 'fists');

    // Build lightweight Rival AI Racer ("Rival Kai") with switchable runner/bike/car/heli silhouettes
    const rival = new THREE.Group();
    const rivalRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.45 });
    const rivalDark = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });
    const rivalGlow = new THREE.MeshBasicMaterial({ color: 0xf97316 });

    // Leg 0: Sprinter silhouette
    const runner = new THREE.Group();
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.9, 0.35), rivalRed);
    rBody.position.y = 1.05;
    const rHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), new THREE.MeshStandardMaterial({ color: 0xe4b592 }));
    rHead.position.y = 1.68;
    const rLegs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.65, 0.28), rivalDark);
    rLegs.position.y = 0.32;
    runner.add(rBody, rHead, rLegs);

    // Leg 1: Bicycle silhouette
    const bike = new THREE.Group();
    const bFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.55, 1.55), rivalRed);
    bFrame.position.y = 0.62;
    const bRider = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.78, 0.34), rivalRed);
    bRider.position.set(0, 1.28, -0.1);
    bike.add(bFrame, bRider);
    bike.visible = false;

    // Leg 2: Sports car silhouette
    const car = new THREE.Group();
    const cChassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 4.1), rivalRed);
    cChassis.position.y = 0.58;
    const cCabin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 2.0), rivalDark);
    cCabin.position.set(0, 1.12, -0.2);
    car.add(cChassis, cCabin);
    car.visible = false;

    // Leg 3: Helicopter silhouette
    const heli = new THREE.Group();
    const hBody = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.4, 3.8), rivalRed);
    hBody.position.y = 1.1;
    const hTail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 3.2), rivalDark);
    hTail.position.set(0, 1.25, -3.1);
    const hRotor = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.08, 0.28), rivalDark);
    hRotor.position.y = 2.05;
    heli.add(hBody, hTail, hRotor);
    heli.visible = false;
    this.rivalRotor = hRotor;

    // Floating rival marker chevron
    const chevron = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), rivalGlow);
    chevron.position.y = 3.2;

    rival.add(runner, bike, car, heli, chevron);
    this.rivalPos.copy(RIVAL_PATH[0].pos);
    rival.position.copy(this.rivalPos);
    this.propsGroup.add(rival);

    this.rivalGroup = rival;
    this.rivalParts = [runner, bike, car, heli];
    this.rivalPathIdx = 1;
    this.rivalLeg = 0;

    this.setBeacon(TRI_BIKE_POS, 0xfacc15);
    this.callbacks.onStatus('The Triathlon — Sprint on foot to the Bicycle and beat Rival Kai!');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // MISSION 7: AIRFIELD TAKEOVER
  // ═══════════════════════════════════════════════════════════════════════
  private setupAirfieldTakeover(): void {
    this.callbacks.onStageVehicle('car', M7_CAR_SPAWN, Math.PI * 0.5);
    this.callbacks.onStageVehicle('plane', M7_PLANE_POS, Math.PI);
    this.callbacks.onTeleportPlayer(M7_PLAYER_SPAWN, Math.PI * 0.5, 'sniper');
    this.gateBreached = false;
    this.reinforcementTimer = 35;

    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.58, metalness: 0.62 });
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.72, metalness: 0.35 });
    const gateStripeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x7f1d1d, emissiveIntensity: 0.4 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 });

    // Airfield west perimeter fence segments at x=88 (leaving Main Gate opening z=16..26)
    const addFence = (zMin: number, zMax: number) => {
      const len = zMax - zMin;
      const cz = (zMin + zMax) * 0.5;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.0, len), fenceMat);
      mesh.position.set(88, 1.5, cz);
      mesh.castShadow = this.castShadow;
      this.propsGroup.add(mesh);
      this.world.colliders.push({
        minX: 87.6,
        maxX: 88.4,
        minY: 0,
        maxY: 3.1,
        minZ: zMin,
        maxZ: zMax,
        tag: 'story_mission',
      });
    };
    addFence(-42, 16);
    addFence(26, 84);

    // Main Gate pillars + dual red barrier arms (swing open when player breaches with a car!)
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.4, 0.7), postMat);
    leftPost.position.set(88, 1.7, 16);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.4, 0.7), postMat);
    rightPost.position.set(88, 1.7, 26);

    const armLeft = new THREE.Group();
    armLeft.position.set(88, 1.25, 16.3);
    const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 4.6), gateStripeMat);
    armLMesh.position.z = 2.3;
    armLeft.add(armLMesh);

    const armRight = new THREE.Group();
    armRight.position.set(88, 1.25, 25.7);
    const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 4.6), gateStripeMat);
    armRMesh.position.z = -2.3;
    armRight.add(armRMesh);

    this.propsGroup.add(leftPost, rightPost, armLeft, armRight);
    this.gateArms = [armLeft, armRight];

    // 3 Elevated Watchtowers + 3 Watchtower Guards
    const deckH = 7.4;
    for (let i = 0; i < M7_WATCHTOWERS.length; i++) {
      const wt = M7_WATCHTOWERS[i];
      const tg = new THREE.Group();
      // 4 legs
      const legGeo = new THREE.BoxGeometry(0.32, deckH, 0.32);
      const offsets: [number, number][] = [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]];
      for (let k = 0; k < 4; k++) {
        const leg = new THREE.Mesh(legGeo, postMat);
        leg.position.set(offsets[k][0], deckH * 0.5, offsets[k][1]);
        tg.add(leg);
      }
      // Deck platform + railing
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 4.2), towerMat);
      deck.position.y = deckH;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.9, 4.3), fenceMat);
      rail.position.y = deckH + 0.5;
      rail.scale.set(1, 0.35, 1);
      tg.add(deck, rail);
      tg.position.set(wt.x, 0, wt.z);
      this.propsGroup.add(tg);

      this.world.colliders.push({
        minX: wt.x - 2.1,
        maxX: wt.x + 2.1,
        minY: 0,
        maxY: deckH + 0.2,
        minZ: wt.z - 2.1,
        maxZ: wt.z + 2.1,
        tag: 'story_mission',
      });

      this.spawnSyndicateEnemy(
        'syndicate_guard',
        wt.name,
        wt.x,
        deckH + 0.2,
        wt.z,
        'sniper',
        75,
        'm7_wt',
        { minX: wt.x - 1.5, maxX: wt.x + 1.5, minZ: wt.z - 1.5, maxZ: wt.z + 1.5 },
        true
      );
    }

    this.setBeacon(null);
    this.callbacks.onStatus('Airfield Takeover — Use 4.0x Sniper to eliminate all 3 watchtower guards!');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // MISSION 8: BLACKOUT
  // ═══════════════════════════════════════════════════════════════════════
  private setupBlackout(): void {
    this.callbacks.onStageVehicle('helicopter', M8_HELI_SPAWN, Math.PI * 0.5);
    this.callbacks.onTeleportPlayer(M8_PLAYER_SPAWN, Math.PI * 0.5, 'sniper');

    const housingMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.65 });
    for (let i = 0; i < M8_GENERATORS.length; i++) {
      const spec = M8_GENERATORS[i];
      const g = new THREE.Group();

      const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.35, 2.6), housingMat);
      base.position.y = 0.68;
      base.castShadow = this.castShadow;

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.9,
        roughness: 0.18,
        metalness: 0.4,
      });
      const coreMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.65, 14), coreMat);
      coreMesh.position.y = 1.95;

      const ringMesh = new THREE.Mesh(
        new THREE.TorusGeometry(1.55, 0.14, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
      );
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.y = 2.05;

      const beamMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 1.65, 42, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beamMesh.position.y = 21;

      g.add(base, coreMesh, ringMesh, beamMesh);
      g.position.copy(spec.pos);
      this.propsGroup.add(g);

      this.generators.push({
        id: 900 + i,
        name: spec.name,
        pos: spec.pos.clone(),
        hp: 70, // 1 clean Bolt Sniper shot destroys each generator!
        destroyed: false,
        group: g,
        coreMesh,
        ringMesh,
        beamMesh,
      });
    }

    this.setBeacon(M8_HELI_SPAWN, 0x38bdf8);
    this.callbacks.onStatus('Blackout — Board the Helicopter, fly to 4 rooftops, and snipe all 4 glowing power generators!');
  }

  private damageGenerator(gen: PowerGeneratorProp, damage: number): void {
    if (gen.destroyed) return;
    gen.hp -= damage;
    if (gen.hp <= 0) {
      gen.destroyed = true;
      gen.ringMesh.visible = false;
      gen.beamMesh.visible = false;
      const coreMat = gen.coreMesh.material as THREE.MeshStandardMaterial;
      coreMat.color.setHex(0x1f2937);
      coreMat.emissive.setHex(0x000000);
      coreMat.emissiveIntensity = 0;

      this.callbacks.onExplosion(gen.pos);
      this.callbacks.onCheckpointSound();

      const destroyedCount = this.generators.filter((g) => g.destroyed).length;
      // Progressive grid blackout as each rooftop generator goes down!
      this.world.setBlackout(destroyedCount / this.generators.length);

      if (destroyedCount >= this.generators.length) {
        this.blackoutVictory = true;
        this.completeStage();
      } else {
        this.callbacks.onStatus(
          `${gen.name} destroyed (${destroyedCount}/${this.generators.length}) — City power dropping!`
        );
      }
    }
  }

  /**
   * Allows player gunshots (especially Bolt Sniper) to shoot & destroy Mission 8 rooftop power generators!
   */
  public checkShootableProp(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    damage: number,
    weapon: WeaponId
  ): { hitPoint: THREE.Vector3; dist: number } | null {
    if (this.suppressed || this.missionIndex !== 11 || this.status !== 'active') return null;

    let bestDist = maxDist;
    let hitGen: PowerGeneratorProp | null = null;
    for (let i = 0; i < this.generators.length; i++) {
      const gen = this.generators[i];
      if (gen.destroyed) continue;
      const cx = gen.pos.x;
      const cy = gen.pos.y + 1.65;
      const cz = gen.pos.z;
      const proj = (cx - origin.x) * dir.x + (cy - origin.y) * dir.y + (cz - origin.z) * dir.z;
      if (proj < 0.5 || proj > bestDist) continue;
      const px = origin.x + dir.x * proj;
      const py = origin.y + dir.y * proj;
      const pz = origin.z + dir.z * proj;
      const rad = weapon === 'sniper' ? 2.4 : 1.95;
      const dSq = (px - cx) ** 2 + (py - cy) ** 2 + (pz - cz) ** 2;
      if (dSq <= rad * rad) {
        bestDist = proj;
        hitGen = gen;
      }
    }

    if (hitGen) {
      const finalDmg = weapon === 'sniper' ? Math.max(damage, 96) : damage;
      this.damageGenerator(hitGen, finalDmg);
      return {
        hitPoint: _tmpV1.copy(origin).addScaledVector(dir, bestDist).clone(),
        dist: bestDist,
      };
    }
    return null;
  }

  /**
   * While hovering nearby a rooftop power generator in a helicopter during Mission 11,
   * clicking/tapping Fire or pressing Interact fires a precision sniper shot at the generator!
   */
  public tryHelicopterGeneratorShot(heliPos: THREE.Vector3): boolean {
    if (this.suppressed || this.missionIndex !== 11 || this.status !== 'active') return false;
    if (!this.nearbyHoverGen || this.nearbyHoverGen.destroyed) return false;

    const target = this.nearbyHoverGen;
    const origin = new THREE.Vector3(heliPos.x, heliPos.y + 1.0, heliPos.z);
    const end = new THREE.Vector3(target.pos.x, target.pos.y + 1.8, target.pos.z);
    this.callbacks.onShotTracer(origin, end, 'sniper');
    this.damageGenerator(target, 96);
    return true;
  }

  private completeStage(): void {
    this.completedMissions = Math.max(this.completedMissions, this.missionIndex);
    this.setBeacon(null);
    this.ringMeshes.forEach((m) => (m.visible = false));
    this.callbacks.onMissionCompleteSound();

    if (this.missionIndex >= TOTAL_MAIN_MISSIONS) {
      this.status = 'victory';
      this.callbacks.onStatus('YOU SAVED SUNCOAST CITY! Operation: Suncoast Takedown Complete!');
    } else {
      this.status = 'stage_complete';
      this.callbacks.onStatus(
        `Mission ${this.missionIndex} Complete: ${MAIN_MISSIONS[this.missionIndex - 1].title}`
      );
    }
  }

  private failMission(reason: string): void {
    if (this.status !== 'active') return;
    this.status = 'failed';
    this.failReason = reason;
    this.callbacks.onStatus(`Mission Failed — ${reason}`);
  }

  public advanceAfterPopup(): void {
    if (this.status !== 'stage_complete') return;
    const next = this.missionIndex + 1;
    if (next <= TOTAL_MAIN_MISSIONS) {
      this.setupMission(next);
      this.callbacks.onStatus(`Mission ${next}: ${MAIN_MISSIONS[next - 1].title}`);
    }
  }

  public replayStory(): void {
    this.completedMissions = 0;
    this.elapsedStorySec = 0;
    this.blackoutVictory = false;
    this.world.setBlackout(0);
    this.setupMission(1);
    this.callbacks.onStatus('Operation: Suncoast Takedown — Mission 1 Started');
  }

  private updateAerialRingVisuals(): void {
    for (let i = 0; i < this.ringMeshes.length; i++) {
      const m = this.ringMeshes[i];
      if (i < this.ringIdx) {
        m.visible = false;
      } else {
        m.visible = true;
        m.material = i === this.ringIdx ? this.activeRingMat : this.upcomingRingMat;
        m.scale.setScalar(1);
      }
    }
  }

  public update(
    dt: number,
    started: boolean,
    alive: boolean,
    playerPos: THREE.Vector3,
    activeVehicle: VehicleEntity | null
  ): void {
    if (this.suppressed) return;
    this.animTime += dt;
    if (this.vehicleHintCooldown > 0) this.vehicleHintCooldown -= dt;

    // Lightweight animation for glowing 3D beacon
    if (this.beaconVisible) {
      this.beaconDiamond.rotation.y = this.animTime * 2.2;
      this.beaconDiamond.position.y = 3.2 + Math.sin(this.animTime * 3.4) * 0.45;
      const pulse = 1 + Math.sin(this.animTime * 4) * 0.08;
      this.beaconRing.scale.set(pulse, pulse, 1);
    }

    // Animate enemy 3D markers (watchtower guards)
    for (let i = 0; i < this.enemyMarkerMeshes.length; i++) {
      const em = this.enemyMarkerMeshes[i];
      if (em.npc.state === 'downed') {
        em.marker.visible = false;
      } else {
        em.marker.visible = true;
        em.marker.position.set(
          em.npc.position.x,
          em.npc.position.y + 2.75 + Math.sin(this.animTime * 3.5 + i) * 0.16,
          em.npc.position.z
        );
        em.marker.rotation.y = this.animTime * 2.5;
      }
    }

    // Animate Mission 11 glowing rooftop generators
    if (this.missionIndex === 11) {
      for (let i = 0; i < this.generators.length; i++) {
        const gen = this.generators[i];
        if (!gen.destroyed) {
          gen.ringMesh.rotation.z = this.animTime * 2.6;
          gen.ringMesh.position.y = 1.95 + Math.sin(this.animTime * 3.5 + i) * 0.22;
        }
      }
    }

    if (!started || !alive || this.status !== 'active') return;
    this.elapsedStorySec += dt;

    // ─── MISSION 1: STREET INTEL ───
    if (this.missionIndex === 1) {
      if (this.phase === 0) {
        const d = Math.hypot(playerPos.x - DOWNTOWN_BEACON.x, playerPos.z - DOWNTOWN_BEACON.z);
        if (d < 5.5) {
          this.phase = 1;
          this.setBeacon(null);
          this.callbacks.onCheckpointSound();
          const spots: [number, number][] = [
            [-19, -27],
            [-7, -27],
            [-13, -32],
          ];
          spots.forEach(([sx, sz], idx) => {
            this.spawnSyndicateEnemy(
              'syndicate_guard',
              `Syndicate Guard ${idx + 1}`,
              sx,
              this.world.getGroundHeight(sx, sz),
              sz,
              idx === 0 ? 'pistol' : 'fists',
              80,
              'm1'
            );
          });
          this.callbacks.onStatus('Syndicate guards spotted! Defeat all 3 to grab the keycard');
        }
      } else {
        const { alive: rem } = this.countMissionStatus('m1');
        if (rem === 0) {
          this.completeStage();
        }
      }
      return;
    }

    // ─── MISSION 3: NEED FOR SPEED ───
    if (this.missionIndex === 3) {
      const onTwoWheels =
        activeVehicle?.type === 'bicycle' || activeVehicle?.type === 'motorcycle';

      if (onTwoWheels || this.checkpointIdx > 0) {
        this.raceTimer = Math.max(0, this.raceTimer - dt);
        if (this.raceTimer <= 0) {
          this.checkpointIdx = 0;
          this.raceTimer = 60;
          this.setBeacon(STREET_CHECKPOINTS[0], 0xfacc15);
          this.callbacks.onStatus('Timer expired! Race reset — hop on a bike or motorcycle and go!');
          return;
        }
      }

      const target = STREET_CHECKPOINTS[this.checkpointIdx];
      const d = Math.hypot(playerPos.x - target.x, playerPos.z - target.z);
      if (d < 6.0) {
        if (!onTwoWheels) {
          if (this.vehicleHintCooldown <= 0) {
            this.callbacks.onStatus('Hop on a Bicycle or Motorcycle to trigger street checkpoints!');
            this.vehicleHintCooldown = 2.5;
          }
        } else {
          this.checkpointIdx++;
          this.callbacks.onCheckpointSound();
          if (this.checkpointIdx >= STREET_CHECKPOINTS.length) {
            this.completeStage();
          } else {
            this.setBeacon(STREET_CHECKPOINTS[this.checkpointIdx], 0xfacc15);
            this.callbacks.onStatus(
              `Checkpoint ${this.checkpointIdx}/${STREET_CHECKPOINTS.length} cleared!`
            );
          }
        }
      }
      return;
    }

    // ─── MISSION 5: HIGHWAY AMBUSH ───
    if (this.missionIndex === 5) {
      if (this.phase === 0) {
        const d = Math.hypot(playerPos.x - WAREHOUSE_BEACON.x, playerPos.z - WAREHOUSE_BEACON.z);
        if (d < 8.5) {
          if (activeVehicle && activeVehicle.type !== 'car') {
            if (this.vehicleHintCooldown <= 0) {
              this.callbacks.onStatus('Drive a car to trigger the coastal warehouse ambush!');
              this.vehicleHintCooldown = 2.5;
            }
          } else {
            this.phase = 1;
            this.setBeacon(null);
            this.callbacks.onCheckpointSound();
            const ambushSpots: [number, number, WeaponId][] = [
              [21, 76, 'pistol'],
              [35, 76, 'smg'],
              [28, 82, 'pistol'],
              [18, 84, 'pistol'],
              [38, 84, 'smg'],
            ];
            ambushSpots.forEach(([ex, ez, ew], idx) => {
              this.spawnSyndicateEnemy(
                'syndicate_guard',
                `Warehouse Enforcer ${idx + 1}`,
                ex,
                this.world.getGroundHeight(ex, ez),
                ez,
                ew,
                82,
                'm3'
              );
            });
            this.callbacks.onStatus('Ambush! Eliminate all 5 armed Syndicate enemies taking cover');
          }
        }
      } else {
        const { alive: rem } = this.countMissionStatus('m3');
        if (rem === 0) {
          this.completeStage();
        }
      }
      return;
    }

    // ─── MISSION 7: SKY HIGH ───
    if (this.missionIndex === 7) {
      const inAircraft =
        activeVehicle?.type === 'plane' || activeVehicle?.type === 'helicopter';

      if (this.phase === 0) {
        if (inAircraft) {
          this.phase = 1;
          this.setBeacon(null);
          this.callbacks.onCheckpointSound();
          this.updateAerialRingVisuals();
          this.callbacks.onStatus('Fly through all 4 glowing aerial rings above Suncoast City!');
        }
      } else {
        const activeRing = this.ringMeshes[this.ringIdx];
        if (activeRing) {
          const s = 1 + Math.sin(this.animTime * 4.5) * 0.06;
          activeRing.scale.setScalar(s);
        }

        if (inAircraft) {
          const target = AERIAL_RINGS[this.ringIdx];
          if (playerPos.distanceTo(target) < 15.5) {
            this.ringIdx++;
            this.callbacks.onCheckpointSound();
            if (this.ringIdx >= AERIAL_RINGS.length) {
              this.completeStage();
            } else {
              this.updateAerialRingVisuals();
              this.callbacks.onStatus(`Aerial Ring ${this.ringIdx}/${AERIAL_RINGS.length} cleared!`);
            }
          }
        }
      }
      return;
    }

    // ─── MISSION 9: THE TRIATHLON ───
    if (this.missionIndex === 9) {
      this.updateTriathlon(dt, playerPos, activeVehicle);
      return;
    }

    // ─── MISSION 10: AIRFIELD TAKEOVER ───
    if (this.missionIndex === 10) {
      this.updateAirfieldTakeover(dt, playerPos, activeVehicle);
      return;
    }

    // ─── MISSION 11: BLACKOUT ───
    if (this.missionIndex === 11) {
      this.updateBlackout(playerPos, activeVehicle);
      return;
    }

    // ─── MISSION 12: FINAL SHOWDOWN (GRAND FINALE) ───
    if (this.missionIndex === 12) {
      if (this.phase === 0) {
        const dHoriz = Math.hypot(
          playerPos.x - SKYSCRAPER_HELIPAD.x,
          playerPos.z - SKYSCRAPER_HELIPAD.z
        );
        const onRoofDeck = dHoriz < 15 && playerPos.y >= 28;
        if (onRoofDeck || (dHoriz < 36 && playerPos.y >= 22)) {
          this.phase = 1;
          this.setBeacon(null);
          this.callbacks.onCheckpointSound();

          const roofBound = { minX: -24.2, maxX: -1.8, minZ: -62.2, maxZ: -41.8 };
          const roofY = 30.92;
          this.spawnSyndicateEnemy(
            'syndicate_boss',
            'Syndicate Crime Lord',
            -13,
            roofY,
            -57,
            'smg',
            220,
            'm5',
            roofBound,
            true
          );
          const rooftopGuards: [number, number, WeaponId][] = [
            [-20, -54, 'pistol'],
            [-6, -54, 'smg'],
            [-13, -46, 'pistol'],
          ];
          rooftopGuards.forEach(([gx, gz, gw], idx) => {
            this.spawnSyndicateEnemy(
              'syndicate_guard',
              `Elite Guard ${idx + 1}`,
              gx,
              roofY,
              gz,
              gw,
              85,
              'm5',
              roofBound
            );
          });
          this.callbacks.onStatus('Final Showdown! Defeat the Syndicate Crime Lord and his guards!');
        }
      } else {
        const { alive: rem } = this.countMissionStatus('m5');
        if (rem === 0) {
          this.completeStage();
        }
      }
    }
  }

  private updateTriathlon(
    dt: number,
    playerPos: THREE.Vector3,
    activeVehicle: VehicleEntity | null
  ): void {
    // Advance Rival AI Racer along the nonstop 3-stage course
    if (this.rivalGroup && this.rivalPathIdx < RIVAL_PATH.length) {
      const node = RIVAL_PATH[this.rivalPathIdx];
      this.rivalLeg = node.leg;
      for (let i = 0; i < this.rivalParts.length; i++) {
        this.rivalParts[i].visible = i === this.rivalLeg;
      }
      if (this.rivalRotor && this.rivalLeg === 3) {
        this.rivalRotor.rotation.y += dt * 24;
      }

      _tmpV1.subVectors(node.pos, this.rivalPos);
      const dist = _tmpV1.length();
      if (dist < 1.8) {
        this.rivalPathIdx++;
        if (this.rivalPathIdx >= RIVAL_PATH.length) {
          this.failMission('Rival Kai reached the finish beacon first! Keep moving nonstop between vehicles.');
          return;
        }
      } else {
        _tmpV1.normalize();
        this.rivalPos.addScaledVector(_tmpV1, node.speed * dt);
        this.rivalGroup.position.copy(this.rivalPos);
        this.rivalGroup.rotation.y = Math.atan2(_tmpV1.x, _tmpV1.z);
      }
    }

    // Player triathlon relay progression
    if (this.phase === 0) {
      // Sprint on foot to Bicycle
      if (activeVehicle?.type === 'bicycle') {
        this.phase = 1;
        this.callbacks.onCheckpointSound();
        this.setBeacon(TRI_CAR_POS, 0xfacc15);
        this.callbacks.onStatus('Stage 2/4 — Pedal the Bicycle fast to the Sports Car!');
      }
    } else if (this.phase === 1) {
      // Ride Bicycle to Sports Car
      if (activeVehicle?.type === 'car') {
        this.phase = 2;
        this.callbacks.onCheckpointSound();
        this.setBeacon(TRI_HELI_POS, 0x38bdf8);
        this.callbacks.onStatus('Stage 3/4 — Drive the Sports Car to the Helicopter at the airfield apron!');
      }
    } else if (this.phase === 2) {
      // Drive Sports Car to Helicopter
      if (activeVehicle?.type === 'helicopter') {
        this.phase = 3;
        this.callbacks.onCheckpointSound();
        this.setBeacon(TRI_FINISH_POS, 0x10b981);
        this.callbacks.onStatus('Final Leg — Fly the Helicopter to the skyscraper Finish Beacon!');
      }
    } else if (this.phase === 3) {
      // Fly Helicopter to Finish Beacon
      if (activeVehicle?.type === 'helicopter' && playerPos.distanceTo(TRI_FINISH_POS) < 17.5) {
        this.completeStage();
      }
    }
  }

  private updateAirfieldTakeover(
    dt: number,
    playerPos: THREE.Vector3,
    activeVehicle: VehicleEntity | null
  ): void {
    // Animate breached gate arms swinging wide open
    if (this.gateBreached && this.gateArms.length === 2) {
      this.gateArms[0].rotation.y = THREE.MathUtils.damp(this.gateArms[0].rotation.y, 1.45, 7, dt);
      this.gateArms[1].rotation.y = THREE.MathUtils.damp(this.gateArms[1].rotation.y, -1.45, 7, dt);
    }

    if (this.phase === 0) {
      // Phase 0: Snipe all 3 watchtower guards
      const { alive } = this.countMissionStatus('m7_wt');
      if (alive === 0) {
        this.phase = 1;
        this.callbacks.onCheckpointSound();
        this.setBeacon(M7_GATE_POS, 0xfacc15);
        this.callbacks.onStatus('Watchtowers cleared! Hop in the Sports Car and smash through the Main Gate!');
      }
    } else if (this.phase === 1) {
      // Phase 1: Drive a car through the Main Gate
      const dGate = Math.hypot(playerPos.x - M7_GATE_POS.x, playerPos.z - M7_GATE_POS.z);
      if (dGate < 9.5) {
        if (activeVehicle?.type !== 'car') {
          if (this.vehicleHintCooldown <= 0) {
            this.callbacks.onStatus('Drive a car through the Main Gate to breach the airfield!');
            this.vehicleHintCooldown = 2.5;
          }
        } else {
          this.phase = 2;
          this.gateBreached = true;
          this.reinforcementTimer = 35;
          this.callbacks.onExplosion(M7_GATE_POS);
          this.callbacks.onCheckpointSound();
          this.setBeacon(M7_PLANE_POS, 0x38bdf8);

          // Spawn runway apron defenders
          const defenders: [number, number][] = [
            [113, 34],
            [116, 52],
            [97, 44],
          ];
          defenders.forEach(([dx, dz], i) => {
            this.spawnSyndicateEnemy(
              'syndicate_guard',
              `Runway Guard ${i + 1}`,
              dx,
              this.world.getGroundHeight(dx, dz),
              dz,
              i === 1 ? 'smg' : 'pistol',
              80,
              'm7_def'
            );
          });
          this.callbacks.onStatus('Gate breached! 35s — Hijack the Syndicate Stunt Plane and take off!');
        }
      }
    } else if (this.phase === 2) {
      // Phase 2: Hijack Stunt Plane and take off before reinforcements arrive
      this.reinforcementTimer = Math.max(0, this.reinforcementTimer - dt);
      if (activeVehicle?.type === 'plane' && activeVehicle.position.y >= 11.0) {
        this.completeStage();
        return;
      }
      if (this.reinforcementTimer <= 0) {
        this.failMission('Syndicate reinforcements locked down the runway before takeoff!');
      }
    }
  }

  private updateBlackout(playerPos: THREE.Vector3, activeVehicle: VehicleEntity | null): void {
    // Track nearest active generator and update beacon once player boards helicopter
    let nearest: PowerGeneratorProp | null = null;
    let nearestDist = Infinity;
    for (let i = 0; i < this.generators.length; i++) {
      const g = this.generators[i];
      if (g.destroyed) continue;
      const d = playerPos.distanceTo(g.pos);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = g;
      }
    }

    if (this.phase === 0 && activeVehicle?.type === 'helicopter') {
      this.phase = 1;
      this.callbacks.onCheckpointSound();
      this.callbacks.onStatus('Fly to the 4 marked rooftops — land or hover nearby to snipe each generator!');
    }

    if (this.phase >= 1 && nearest) {
      this.setBeacon(nearest.pos, 0x38bdf8);
    }

    // Hover-snipe helper when hovering nearby a generator in a helicopter
    if (activeVehicle?.type === 'helicopter' && nearest && nearestDist < 42) {
      this.nearbyHoverGen = nearest;
    } else {
      this.nearbyHoverGen = null;
    }
  }

  public getTrackedTargets(): { id: number; pos: THREE.Vector3; label: string }[] {
    if (this.suppressed || this.status !== 'active') return [];
    const out: { id: number; pos: THREE.Vector3; label: string }[] = [];

    if (this.missionIndex === 9 && this.rivalGroup) {
      out.push({ id: 6001, pos: this.rivalPos, label: 'RIVAL KAI' });
    } else if (this.missionIndex === 10 && this.phase === 0) {
      for (let i = 0; i < this.npcs.length; i++) {
        const n = this.npcs[i];
        if (n.missionTag === 'm7_wt' && n.state !== 'downed') {
          out.push({ id: n.id, pos: n.position, label: 'WATCHTOWER' });
        }
      }
    } else if (this.missionIndex === 11) {
      for (let i = 0; i < this.generators.length; i++) {
        const g = this.generators[i];
        if (!g.destroyed) {
          out.push({ id: g.id, pos: g.pos, label: 'GENERATOR' });
        }
      }
    } else if (this.missionIndex === 12 && this.phase === 1) {
      for (let i = 0; i < this.npcs.length; i++) {
        const n = this.npcs[i];
        if (n.missionTag === 'm5' && n.role === 'syndicate_boss' && n.state !== 'downed') {
          out.push({ id: n.id, pos: n.position, label: 'CRIME LORD' });
        }
      }
    }
    return out;
  }

  public getActiveWaypoint(): THREE.Vector3 | null {
    if (this.status !== 'active') return null;
    if (this.beaconVisible) return this.beaconPos;
    if (this.missionIndex === 7 && this.phase === 1 && this.ringIdx < AERIAL_RINGS.length) {
      return AERIAL_RINGS[this.ringIdx];
    }
    const tag =
      this.missionIndex === 1
        ? 'm1'
        : this.missionIndex === 5
          ? 'm3'
          : this.missionIndex === 12
            ? 'm5'
            : this.missionIndex === 10 && this.phase === 0
              ? 'm7_wt'
              : '';
    if (tag) {
      for (let i = 0; i < this.npcs.length; i++) {
        const n = this.npcs[i];
        if (n.missionTag === tag && n.state !== 'downed') return n.position;
      }
    }
    return null;
  }

  public getMinimapBlips(): MinimapBlip[] {
    const out: MinimapBlip[] = [];
    const wp = this.getActiveWaypoint();
    if (wp) {
      out.push({ x: wp.x, z: wp.z, kind: 'waypoint' });
    }
    if (this.missionIndex === 9 && this.rivalGroup && this.status === 'active') {
      out.push({ x: this.rivalPos.x, z: this.rivalPos.z, kind: 'mission_enemy' });
    }
    if (this.missionIndex === 11 && this.status === 'active') {
      for (let i = 0; i < this.generators.length; i++) {
        const g = this.generators[i];
        if (!g.destroyed) out.push({ x: g.pos.x, z: g.pos.z, kind: 'mission_enemy' });
      }
    }
    return out;
  }

  public setSuppressed(hidden: boolean): void {
    this.suppressed = hidden;
    this.propsGroup.visible = !hidden;
    if (hidden) {
      this.beaconGroup.visible = false;
      this.world.setBlackout(0);
      for (let i = 0; i < this.ringMeshes.length; i++) {
        this.ringMeshes[i].visible = false;
      }
      for (let i = 0; i < this.npcs.length; i++) {
        if (this.npcs[i].missionTag) {
          this.npcs[i].rig.root.visible = false;
        }
      }
    } else {
      this.beaconGroup.visible = this.beaconVisible;
      for (let i = 0; i < this.npcs.length; i++) {
        if (this.npcs[i].missionTag) {
          this.npcs[i].rig.root.visible = true;
        }
      }
    }
  }

  public getHudState(playerPos: THREE.Vector3, activeVehicle: VehicleEntity | null): MissionHudState {
    const meta = MAIN_MISSIONS[Math.min(this.missionIndex - 1, MAIN_MISSIONS.length - 1)];
    let objective = '';
    let progressText = '';
    let timerSec: number | null = null;
    let interactPrompt: string | undefined;

    if (this.missionIndex === 1) {
      if (this.phase === 0) {
        objective = 'Walk or run to the glowing yellow beacon in downtown';
        progressText = 'Guards 0/3';
      } else {
        const { alive, total } = this.countMissionStatus('m1');
        objective = 'Defeat 3 Syndicate guards (fists or pistol) for the keycard';
        progressText = `Guards ${total - alive}/${total}`;
      }
    } else if (this.missionIndex === 3) {
      const onTwo = activeVehicle?.type === 'bicycle' || activeVehicle?.type === 'motorcycle';
      objective = onTwo
        ? 'Race through all 5 glowing street checkpoints before time runs out'
        : 'Hop on a Bicycle or Motorcycle and hit 5 glowing street checkpoints';
      progressText = `Checkpoints ${this.checkpointIdx}/${STREET_CHECKPOINTS.length}`;
      timerSec = Math.ceil(this.raceTimer);
    } else if (this.missionIndex === 5) {
      if (this.phase === 0) {
        objective =
          activeVehicle?.type === 'car'
            ? 'Drive to the coastal warehouse beacon'
            : 'Drive a car to the coastal warehouse beacon';
        progressText = 'Guards 0/5';
      } else {
        const { alive, total } = this.countMissionStatus('m3');
        objective = 'Eliminate 5 armed Syndicate guards taking cover';
        progressText = `Guards ${total - alive}/${total}`;
      }
    } else if (this.missionIndex === 7) {
      if (this.phase === 0) {
        objective = 'Head to the airfield and board a stunt plane or helicopter';
        progressText = 'Rings 0/4';
      } else {
        objective = 'Fly through 4 glowing aerial rings above Suncoast City';
        progressText = `Rings ${this.ringIdx}/${AERIAL_RINGS.length}`;
      }
    } else if (this.missionIndex === 9) {
      const legLabels = ['Foot → Bike', 'Bike → Car', 'Car → Heli', 'Heli → Finish'];
      progressText = `Leg ${this.phase + 1}/4 · ${legLabels[this.phase]}`;
      if (this.phase === 0) {
        objective = 'Sprint on foot to the glowing Bicycle beacon before Rival Kai!';
      } else if (this.phase === 1) {
        objective = 'Ride the Bicycle nonstop to the Sports Car beacon!';
      } else if (this.phase === 2) {
        objective = 'Drive the Sports Car to the Rescue Helicopter beacon!';
      } else {
        objective = 'Fly the Helicopter to the skyscraper Finish Beacon ahead of Rival Kai!';
      }
    } else if (this.missionIndex === 10) {
      if (this.phase === 0) {
        const { alive, total } = this.countMissionStatus('m7_wt');
        objective = 'Snipe all 3 airfield watchtower guards from afar with your 4.0x Sniper';
        progressText = `Towers ${total - alive}/${total}`;
      } else if (this.phase === 1) {
        objective = 'Get in the Sports Car and drive through the Main Airfield Gate';
        progressText = 'Breach Gate';
      } else {
        objective = 'Hijack the Syndicate Stunt Plane on the runway and take off!';
        progressText = 'Take Off';
        timerSec = Math.ceil(this.reinforcementTimer);
      }
    } else if (this.missionIndex === 11) {
      const destroyed = this.generators.filter((g) => g.destroyed).length;
      progressText = `Generators ${destroyed}/${this.generators.length}`;
      if (this.phase === 0) {
        objective = 'Board the Rescue Helicopter and fly to 4 marked skyscraper rooftops';
      } else {
        objective = 'Land or hover near each skyscraper roof & snipe the glowing power generator!';
      }
      if (this.nearbyHoverGen && !this.nearbyHoverGen.destroyed) {
        interactPrompt = `Snipe ${this.nearbyHoverGen.name} from Chopper (Click / Tap)`;
      }
    } else if (this.missionIndex === 12) {
      if (this.phase === 0) {
        objective = 'Land on the main skyscraper helipad for the Final Showdown';
        progressText = 'Reach Helipad';
      } else {
        const { alive, total } = this.countMissionStatus('m5');
        objective = 'Defeat the Syndicate Crime Lord and his guards';
        progressText = `Targets ${total - alive}/${total}`;
      }
    }

    const wp = this.getActiveWaypoint();
    const distanceM = wp ? Math.round(playerPos.distanceTo(wp)) : null;

    return {
      mode: 'story',
      campaignTitle: CAMPAIGN_TITLE,
      missionIndex: this.missionIndex,
      totalMissions: TOTAL_MAIN_MISSIONS,
      title: meta.title,
      objective,
      progressText,
      timerSec,
      distanceM,
      status: this.status,
      stageCompleteSummary: this.status === 'stage_complete' ? meta.summary : undefined,
      nextMissionTitle: this.status === 'stage_complete' ? meta.nextTitle : undefined,
      failReason: this.status === 'failed' ? this.failReason : undefined,
      interactPrompt,
      completedMissions: this.completedMissions,
      elapsedStorySec: Math.round(this.elapsedStorySec),
    };
  }
}
