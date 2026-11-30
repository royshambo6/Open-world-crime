import * as THREE from 'three';

export type WeaponId = 'fists' | 'pistol' | 'smg' | 'shotgun' | 'sniper';

export type PlayerStance = 'stand' | 'crouch' | 'prone';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type SideMissionId = 'ghost_alley' | 'sabotage' | 'vip_escort' | 'rooftop_snipe';

export type MissionMode = 'story' | 'side';

export type VehicleType = 'bicycle' | 'motorcycle' | 'car' | 'plane' | 'helicopter';

export type NpcRole =
  | 'civilian_flee'
  | 'civilian_brawler'
  | 'civilian_armed'
  | 'security'
  | 'syndicate_guard'
  | 'syndicate_boss'
  | 'vip_informant';

export type NpcState =
  | 'patrol'
  | 'idle'
  | 'alert'
  | 'flee'
  | 'melee'
  | 'shoot'
  | 'take_cover'
  | 'flank'
  | 'retreat'
  | 'downed';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  key: string;
  damage: number;
  fireRate: number; // shots per second
  range: number;
  magSize: number; // 0 for melee
  reloadTime: number;
  spread: number;
  pellets: number;
  automatic: boolean;
  isMelee: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  fists: {
    id: 'fists',
    name: 'Fists',
    key: '1',
    damage: 26,
    fireRate: 2.6,
    range: 2.7,
    magSize: 0,
    reloadTime: 0,
    spread: 0,
    pellets: 1,
    automatic: false,
    isMelee: true,
  },
  pistol: {
    id: 'pistol',
    name: '9mm Pistol',
    key: '2',
    damage: 32,
    fireRate: 4.5,
    range: 95,
    magSize: 15,
    reloadTime: 1.25,
    spread: 0.014,
    pellets: 1,
    automatic: false,
    isMelee: false,
  },
  smg: {
    id: 'smg',
    name: 'Carbine SMG',
    key: '3',
    damage: 19,
    fireRate: 11.0,
    range: 110,
    magSize: 32,
    reloadTime: 1.55,
    spread: 0.032,
    pellets: 1,
    automatic: true,
    isMelee: false,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Pump Shotgun',
    key: '4',
    damage: 18,
    fireRate: 1.25,
    range: 42,
    magSize: 8,
    reloadTime: 1.85,
    spread: 0.075,
    pellets: 6,
    automatic: false,
    isMelee: false,
  },
  sniper: {
    id: 'sniper',
    name: 'Bolt Sniper',
    key: '5',
    damage: 96,
    fireRate: 0.85,
    range: 390,
    magSize: 5,
    reloadTime: 2.15,
    spread: 0.0022,
    pellets: 1,
    automatic: false,
    isMelee: false,
  },
};

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isBuilding?: boolean;
  isRamp?: boolean;
  rampDir?: 'x+' | 'x-' | 'z+' | 'z-';
  rampHeight?: number;
  tag?: string;
}

export interface CoverNode {
  x: number;
  z: number;
  normalX: number;
  normalZ: number;
  occupiedBy: number | null;
}

export interface HumanoidRig {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  weaponMeshes: Partial<Record<WeaponId, THREE.Group>>;
  muzzlePoint: THREE.Object3D;
  healthBarBg?: THREE.Mesh;
  healthBarFill?: THREE.Mesh;
}

export interface VehicleEntity {
  id: string;
  type: VehicleType;
  label: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  throttle: number;
  steerAngle: number;
  rotorAngle: number;
  wheelSpin: number;
  seatOffset: THREE.Vector3;
  radius: number;
  height: number;
  // Animated parts
  wheels: THREE.Object3D[];
  frontWheels: THREE.Object3D[];
  handlebars?: THREE.Object3D;
  propeller?: THREE.Object3D;
  mainRotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  leanGroup?: THREE.Object3D;
  grounded: boolean;
  engineOn: boolean;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  spawnPos: THREE.Vector3;
  spawnYaw: number;
  respawnTimer: number;
  smokeTimer: number;
}

export interface NpcEntity {
  id: number;
  role: NpcRole;
  name: string;
  rig: HumanoidRig;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  state: NpcState;
  weapon: WeaponId;
  stateTimer: number;
  reactionTimer: number;
  fireCooldown: number;
  burstLeft: number;
  burstPause: number;
  meleeSwingTimer: number;
  crouchAmount: number;
  walkPhase: number;
  patrolTarget: THREE.Vector3;
  coverNode: CoverNode | null;
  strafeDir: number;
  hitFlash: number;
  downedTimer: number;
  calloutText: string;
  calloutTimer: number;
  dodgeCooldown: number;
  alertedByGunfire: boolean;
  missionTag?: string;
  sideMissionTag?: string;
  isFriendly?: boolean;
  patrolRoute?: THREE.Vector3[];
  patrolIndex?: number;
  stealthVisionRange?: number;
  stealthVisionHalfAngle?: number;
  sniperTargetVip?: boolean;
  roofBound?: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'vehicle' | 'npc_calm' | 'npc_hostile' | 'npc_flee' | 'waypoint' | 'mission_enemy' | 'vip';
  vehicleType?: VehicleType;
}

export interface EnemyHudMarker {
  id: number;
  label: string;
  screenX: number;
  screenY: number;
  distanceM: number;
  isFriendly?: boolean;
}

export interface MissionHudState {
  mode: MissionMode;
  sideMissionId?: SideMissionId;
  campaignTitle: string;
  missionIndex: number; // 1..5 for story, 1..4 for side
  totalMissions: number;
  title: string;
  objective: string;
  progressText: string;
  timerSec: number | null;
  distanceM: number | null;
  status: 'active' | 'stage_complete' | 'victory' | 'failed';
  stageCompleteSummary?: string;
  nextMissionTitle?: string;
  failReason?: string;
  interactPrompt?: string;
  vipHpPct?: number | null;
  stealthAlertPct?: number | null;
  completedMissions: number;
  elapsedStorySec?: number;
}

export interface HudSnapshot {
  started: boolean;
  paused: boolean;
  graphicsQuality: GraphicsQuality;
  alive: boolean;
  pointerLocked: boolean;
  hp: number;
  maxHp: number;
  stamina: number;
  weapon: WeaponId;
  ammo: number;
  magSize: number;
  reloading: boolean;
  reloadProgress: number;
  aiming: boolean;
  sniperZoom: boolean;
  adsWeapon: WeaponId | null;
  stance: PlayerStance;
  activeVehicle: {
    type: VehicleType;
    label: string;
    speedKmh: number;
    altitudeM: number;
    throttlePct: number;
    hp: number;
    maxHp: number;
    destroyed: boolean;
  } | null;
  nearbyVehicle: {
    type: VehicleType;
    label: string;
  } | null;
  wantedLevel: number; // 0-3
  hostilesCount: number;
  takedowns: number;
  cameraMode: 'third' | 'close';
  muted: boolean;
  hitMarker: number; // 0-1
  damageFlash: number; // 0-1
  crosshairSpread: number;
  statusBanner: string;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: MinimapBlip[];
  npcCallouts: { id: number; text: string; screenX: number; screenY: number; hostile: boolean }[];
  enemyMarkers: EnemyHudMarker[];
  mission: MissionHudState;
}
