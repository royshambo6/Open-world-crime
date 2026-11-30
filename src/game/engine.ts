import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  EnemyHudMarker,
  GraphicsQuality,
  HudSnapshot,
  HumanoidRig,
  MinimapBlip,
  MissionMode,
  NpcEntity,
  PlayerStance,
  SideMissionId,
  VehicleEntity,
  VehicleType,
  WEAPONS,
  WeaponId,
} from './types';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { SoundEngine } from './audio';
import { buildOpenWorld, WorldData } from './world';
import { buildHumanoid, buildVehicle } from './models';
import { updateVehiclePhysics, VehicleInput } from './vehicles';
import { alertNpcsOfThreat, spawnInitialNpcs, updateNpcs } from './npcAI';
import { MAIN_MISSIONS, MissionController } from './missions';
import { SideMissionController } from './sideMissions';

// Pre-allocated scratch math helpers (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _aimOrigin = new THREE.Vector3();
const _aimDir = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _endPt = new THREE.Vector3();
const _skidDummy = new THREE.Object3D();
const _sparkLook = new THREE.Vector3();

interface TracerFx {
  line: THREE.Line;
  posAttr: THREE.BufferAttribute;
  life: number;
  maxLife: number;
}

interface SparkFx {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface SmokeFx {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  isFire: boolean;
}

export class OpenWorldEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private usePostProcessing = false;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private sound: SoundEngine;
  private world: WorldData;
  private isSoftwareGl: boolean;
  private graphicsQuality: GraphicsQuality;
  private clock: THREE.Clock;
  private frameId = 0;
  private disposed = false;

  // Game state
  private started = false;
  private paused = false;
  private alive = true;
  private pointerLocked = false;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Player state
  private playerRig: HumanoidRig;
  private playerPos = new THREE.Vector3(-8, 0.04, 1);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI * 0.2;
  private playerGrounded = true;
  private hp = 100;
  private maxHp = 100;
  private stamina = 100;
  private walkPhase = 0;
  private weapon: WeaponId = 'pistol';
  private ammoMap: Record<WeaponId, number> = {
    fists: 0,
    pistol: WEAPONS.pistol.magSize,
    smg: WEAPONS.smg.magSize,
    shotgun: WEAPONS.shotgun.magSize,
    sniper: WEAPONS.sniper.magSize,
  };
  private fireCooldown = 0;
  private reloading = false;
  private reloadTimer = 0;
  private punchTimer = 0;
  private punchCombo = 0;
  private recoilKick = 0;
  private aiming = false;
  private stance: PlayerStance = 'stand';
  private stanceBlend = 0;
  private hitMarker = 0;
  private damageFlash = 0;
  private takedowns = 0;
  private wantedLevel = 0;
  private wantedDecay = 0;
  private statusBanner = '';
  private statusTimer = 0;

  // Camera state
  private camYaw = Math.PI * 0.2;
  private camPitch = 0.24;
  private camMode: 'third' | 'close' = 'third';
  private camInitialized = false;
  private introAngle = 0;

  // Entities & Storyline / Side Missions
  private vehicles: VehicleEntity[] = [];
  private activeVehicle: VehicleEntity | null = null;
  private nearbyVehicle: VehicleEntity | null = null;
  private npcs: NpcEntity[] = [];
  private activeMode: MissionMode = 'story';
  private storyIndex = 1; // 1..12 unified Operation: Suncoast Takedown
  private completedMissions = 0;
  private missions!: MissionController;
  private sideMissions!: SideMissionController;

  // VFX pools
  private tracers: TracerFx[] = [];
  private sparks: SparkFx[] = [];
  private smokes: SmokeFx[] = [];
  private skidMesh!: THREE.InstancedMesh;
  private skidHead = 0;
  private skidMax = 240;
  private skidStampTimer = 0;
  private muzzleLight: THREE.PointLight;
  private muzzleFlashMesh!: THREE.Mesh;
  private muzzleFlashTimer = 0;

  // Input state
  private keys = new Set<string>();
  private mouseDown = false;
  private hudTimer = 0;

  // Touch / mobile input state
  private isTouchDevice: boolean;
  private touchControlsEnabled = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchAttack = false;
  private touchJumpAscend = false;
  private touchDescendBrake = false;
  private touchLooking = false;

  // Event handler refs for clean teardown
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundPointerLock: () => void;
  private boundResize: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.clock = new THREE.Clock();
    this.sound = new SoundEngine();
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia?.('(pointer: coarse)').matches);
    this.touchControlsEnabled = this.isTouchDevice;

    // Detect software WebGL via GPU renderer string
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // Default to 'medium' on touchscreens/mobile & software WebGL, 'high' on desktop GPUs
    this.graphicsQuality = this.isTouchDevice || this.isSoftwareGl ? 'medium' : 'high';

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const initW = container.clientWidth || window.innerWidth;
    const initH = Math.max(1, container.clientHeight || window.innerHeight);
    this.renderer.setSize(initW, initH);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, initW / initH, 0.15, 900);

    // Mandatory studio environment map for smooth metallic vehicle & building glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Post-processing pipeline (crisp selective bloom on bright headlights, muzzle flashes & glowing beacons only)
    if (!this.isSoftwareGl) {
      const rt = new THREE.WebGLRenderTarget(initW, initH, {
        type: THREE.HalfFloatType,
        samples: this.isTouchDevice ? 0 : 2,
      });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(initW * 0.5)), Math.max(1, Math.floor(initH * 0.5))),
        0.25,
        0.3,
        0.95
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    // Build procedural PBR textures & open world
    this.textures = createProceduralTextures(this.renderer);
    this.world = buildOpenWorld(this.scene, this.textures, this.isSoftwareGl);

    // Build Player
    this.playerRig = buildHumanoid({
      isPlayer: true,
      shadowTex: this.textures.contactShadow,
      castShadow: !this.isSoftwareGl,
    });
    this.playerRig.root.position.copy(this.playerPos);
    this.scene.add(this.playerRig.root);
    this.equipWeapon('pistol', true);

    // Build all 5 Vehicle Types right around downtown + airstrip
    this.spawnVehicles();

    // Spawn 16 calmer human-like city NPCs
    this.npcs = spawnInitialNpcs(this.scene, this.world, this.textures.contactShadow, !this.isSoftwareGl);

    // Initialize 8-mission linear adventure storyline: Operation: Suncoast Takedown
    this.missions = new MissionController(
      this.scene,
      this.world,
      this.npcs,
      this.textures.contactShadow,
      !this.isSoftwareGl,
      {
        onStatus: (msg: string) => this.showStatus(msg),
        onCheckpointSound: () => this.sound.playCheckpoint(),
        onMissionCompleteSound: () => this.sound.playMissionComplete(),
        onExplosion: (pos: THREE.Vector3) => {
          this.sound.playExplosion();
          this.spawnSmoke(pos, 10, true, 5.2);
          this.spawnSmoke(pos, 8, false, 3.0);
          this.spawnSparks(pos, 14);
        },
        onTeleportPlayer: (pos: THREE.Vector3, yaw: number, weapon?: WeaponId) => {
          this.teleportPlayerForMission(pos, yaw, weapon);
        },
        onStageVehicle: (type: VehicleType, pos: THREE.Vector3, yaw: number) => {
          this.stageVehicleForMission(type, pos, yaw);
        },
        onEquipWeapon: (weapon: WeaponId) => {
          this.ammoMap[weapon] = WEAPONS[weapon].magSize;
          this.equipWeapon(weapon, false);
        },
        onShotTracer: (origin: THREE.Vector3, end: THREE.Vector3, weapon: WeaponId) => {
          const dist = origin.distanceTo(this.playerPos);
          this.sound.playWeapon(weapon, Math.max(0.22, 1 - dist / 110));
          this.spawnTracer(origin, end, false);
          this.spawnSparks(end, 6);
        },
      }
    );

    // Initialize modular standalone Side Missions controller
    this.sideMissions = new SideMissionController(
      this.scene,
      this.world,
      this.npcs,
      this.textures.contactShadow,
      !this.isSoftwareGl,
      {
        onStatus: (msg: string) => this.showStatus(msg),
        onCheckpointSound: () => this.sound.playCheckpoint(),
        onMissionCompleteSound: () => this.sound.playMissionComplete(),
        onExplosion: (pos: THREE.Vector3) => {
          this.sound.playExplosion();
          this.spawnSmoke(pos, 10, true, 5.2);
          this.spawnSmoke(pos, 8, false, 3.0);
          this.spawnSparks(pos, 14);
        },
        onShotTracer: (origin: THREE.Vector3, end: THREE.Vector3, weapon: WeaponId) => {
          const dist = origin.distanceTo(this.playerPos);
          this.sound.playWeapon(weapon, Math.max(0.18, 1 - dist / 95));
          this.spawnTracer(origin, end, true);
        },
        onTeleportPlayer: (pos: THREE.Vector3, yaw: number, weapon?: WeaponId) => {
          this.teleportPlayerForMission(pos, yaw, weapon);
        },
        onResetHelicopter: (pos: THREE.Vector3, yaw: number) => {
          this.stageVehicleForMission('helicopter', pos, yaw);
        },
        onEquipWeapon: (weapon: WeaponId) => {
          this.ammoMap[weapon] = WEAPONS[weapon].magSize;
          this.equipWeapon(weapon, false);
        },
        onDamagePlayer: (amount: number) => this.damagePlayer(amount),
      }
    );

    // Pre-allocate tracer, blooming muzzle flash, bullet impact spark & instanced tire skid pools
    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 14);
    this.scene.add(this.muzzleLight);
    this.initVfxPools();

    // Apply initial Graphics Quality tier (Medium on touchscreens, High on desktop GPUs)
    this.applyGraphicsQuality(this.graphicsQuality);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind input & lifecycle events
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
    this.boundPointerLock = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      this.emitHud();
    };
    this.boundResize = this.handleResize.bind(this);
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
    };
    this.boundContextRestored = () => {
      this.clock.getDelta();
      this.tick();
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.addEventListener('wheel', this.boundWheel, { passive: true });
    this.renderer.domElement.addEventListener('contextmenu', this.boundContextMenu);
    document.addEventListener('pointerlockchange', this.boundPointerLock);
    window.addEventListener('resize', this.boundResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored);

    this.emitHud();
    this.tick();
  }

  private spawnVehicles(): void {
    const specs: { id: string; type: VehicleType; x: number; z: number; yaw: number; color?: number }[] = [
      // Right next to starting plaza so players can ride immediately!
      { id: 'bike-1', type: 'bicycle', x: -3.5, z: -2.5, yaw: 0.4, color: 0x22a87c },
      { id: 'moto-1', type: 'motorcycle', x: 2.5, z: -4.5, yaw: -0.35, color: 0xd93829 },
      { id: 'car-1', type: 'car', x: 8.5, z: 4.5, yaw: Math.PI, color: 0x2567ba },
      { id: 'heli-1', type: 'helicopter', x: 29, z: -8, yaw: -Math.PI * 0.5, color: 0xeb9b23 },
      // Second car, bike & motorcycle across downtown
      { id: 'car-2', type: 'car', x: -34, z: -6, yaw: 0, color: 0x3b6e5c },
      { id: 'moto-2', type: 'motorcycle', x: 50, z: 10, yaw: Math.PI, color: 0xe6a119 },
      { id: 'bike-2', type: 'bicycle', x: -24, z: 18, yaw: 1.5, color: 0xd96324 },
      // Two coastal stunt planes on the waterfront runway facing straight down the tarmac
      { id: 'plane-1', type: 'plane', x: 106, z: 54, yaw: Math.PI, color: 0xf2eee6 },
      { id: 'plane-2', type: 'plane', x: 106, z: -84, yaw: 0, color: 0x3578b8 },
    ];

    specs.forEach((s) => {
      const gy = this.world.getGroundHeight(s.x, s.z);
      const v = buildVehicle(
        s.id,
        s.type,
        new THREE.Vector3(s.x, gy, s.z),
        s.yaw,
        this.textures,
        !this.isSoftwareGl,
        s.color
      );
      this.scene.add(v.mesh);
      this.vehicles.push(v);
    });
  }

  private initVfxPools(): void {
    // Glowing HDR muzzle flash core (triggers subtle UnrealBloomPass flare on shots)
    const mfGeo = new THREE.OctahedronGeometry(0.18, 0);
    const mfMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(3.2, 2.1, 0.8),
      toneMapped: false,
      transparent: true,
      opacity: 0.95,
    });
    this.muzzleFlashMesh = new THREE.Mesh(mfGeo, mfMat);
    this.muzzleFlashMesh.visible = false;
    this.scene.add(this.muzzleFlashMesh);

    for (let i = 0; i < 24; i++) {
      const arr = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(arr, 3);
      geo.setAttribute('position', posAttr);
      const mat = new THREE.LineBasicMaterial({ color: 0xffe49c, transparent: true, opacity: 0.9 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);
      this.tracers.push({ line, posAttr, life: 0, maxLife: 0.08 });
    }

    // Stretched HDR metallic bullet impact spark streaks (bloom-reactive)
    const sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.28);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.6, 1.75, 0.45),
      toneMapped: false,
    });
    for (let i = 0; i < 44; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({ mesh, vel: new THREE.Vector3(), life: 0 });
    }

    const smokeGeo = new THREE.DodecahedronGeometry(0.45, 0);
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x3b4046,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(smokeGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.smokes.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 1.2, isFire: false });
    }

    // Instanced Tire Skid Mark Decals (single draw call ring buffer — mobile optimized!)
    const skidGeo = new THREE.PlaneGeometry(0.36, 1.35);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      map: this.textures.skidMark,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidMax);
    this.skidMesh.frustumCulled = false;
    _skidDummy.position.set(0, -100, 0);
    _skidDummy.scale.set(0, 0, 0);
    _skidDummy.updateMatrix();
    for (let i = 0; i < this.skidMax; i++) {
      this.skidMesh.setMatrixAt(i, _skidDummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);
  }

  private stampSkidMark(x: number, y: number, z: number, headingYaw: number, widthScale = 1): void {
    _skidDummy.position.set(x, y + 0.085, z);
    _skidDummy.rotation.set(0, headingYaw, 0);
    _skidDummy.scale.set(widthScale, 1, 1);
    _skidDummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidHead, _skidDummy.matrix);
    this.skidHead = (this.skidHead + 1) % this.skidMax;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnSmoke(pos: THREE.Vector3, count: number, isFire: boolean, burstSpeed = 1.6): void {
    let spawned = 0;
    for (let i = 0; i < this.smokes.length && spawned < count; i++) {
      const p = this.smokes[i];
      if (p.life <= 0) {
        p.mesh.position.set(
          pos.x + (Math.random() - 0.5) * 0.9,
          pos.y + 0.6 + Math.random() * 0.5,
          pos.z + (Math.random() - 0.5) * 0.9
        );
        p.mesh.scale.setScalar(isFire ? 0.8 : 0.65);
        p.mesh.visible = true;
        p.isFire = isFire;
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.color.setHex(isFire ? (Math.random() > 0.4 ? 0xff7b24 : 0xffd152) : 0x343a40);
        mat.opacity = isFire ? 0.92 : 0.65;
        p.vel.set(
          (Math.random() - 0.5) * burstSpeed,
          1.8 + Math.random() * burstSpeed * 1.4,
          (Math.random() - 0.5) * burstSpeed
        );
        p.maxLife = isFire ? 0.48 + Math.random() * 0.25 : 1.0 + Math.random() * 0.5;
        p.life = p.maxLife;
        spawned++;
      }
    }
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, isEnemy: boolean): void {
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (t.life <= 0) {
        t.posAttr.setXYZ(0, from.x, from.y, from.z);
        t.posAttr.setXYZ(1, to.x, to.y, to.z);
        t.posAttr.needsUpdate = true;
        (t.line.material as THREE.LineBasicMaterial).color.setHex(isEnemy ? 0xff6b57 : 0xffe89e);
        t.line.visible = true;
        t.life = 0.075;
        t.maxLife = 0.075;
        return;
      }
    }
  }

  private spawnSparks(pos: THREE.Vector3, count = 4): void {
    const effCount =
      this.graphicsQuality === 'low' ? Math.max(2, Math.ceil(count * 0.5)) :
      this.graphicsQuality === 'high' ? Math.ceil(count * 1.45) :
      count;
    let spawned = 0;
    for (let i = 0; i < this.sparks.length && spawned < effCount; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) {
        s.mesh.position.copy(pos);
        s.mesh.visible = true;
        s.vel.set(
          (Math.random() - 0.5) * 8.2,
          2.2 + Math.random() * 4.8,
          (Math.random() - 0.5) * 8.2
        );
        s.life = 0.22 + Math.random() * 0.18;
        spawned++;
      }
    }
  }

  private applyGraphicsQuality(q: GraphicsQuality): void {
    this.graphicsQuality = q;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const maxPr = this.isSoftwareGl
      ? 1
      : q === 'low'
        ? 1
        : q === 'medium'
          ? this.isTouchDevice
            ? 1.35
            : 1.5
          : 2.0;
    this.renderer.setPixelRatio(Math.min(dpr, maxPr));

    const allowShadows = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.enabled = allowShadows;
    this.renderer.shadowMap.needsUpdate = true;
    this.world.applyQuality(q, this.isSoftwareGl);

    // Balanced vehicle & window reflections (prevents bright washout on matte asphalt & concrete)
    this.scene.environmentIntensity = q === 'low' ? 0.48 : q === 'medium' ? 0.72 : 0.85;

    // Post-processing selective bloom (disabled on Low & software WebGL; crisp 0.95 threshold / 0.25 strength on Medium & High)
    this.usePostProcessing = !this.isSoftwareGl && this.composer !== null && q !== 'low';
    if (this.composer && this.bloomPass) {
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.composer.setPixelRatio(Math.min(dpr, maxPr));
      this.composer.setSize(w, h);
      const bloomScale = q === 'high' ? 1.0 : 0.5;
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(w * bloomScale)),
        Math.max(1, Math.floor(h * bloomScale))
      );
      this.bloomPass.strength = 0.25;
      this.bloomPass.radius = q === 'high' ? 0.32 : 0.26;
      this.bloomPass.threshold = 0.95;
    }
  }

  public setGraphicsQuality(q: GraphicsQuality): void {
    if (this.graphicsQuality === q) return;
    this.applyGraphicsQuality(q);
    this.showStatus(`Graphics set to ${q.charAt(0).toUpperCase() + q.slice(1)}`);
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (!this.started) return;
    this.paused = paused;
    if (paused) {
      this.mouseDown = false;
      this.touchAttack = false;
      this.isDraggingLook = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else {
      this.clock.getDelta();
    }
    this.emitHud();
  }

  public togglePause(): void {
    if (!this.started) return;
    this.setPaused(!this.paused);
  }

  // Public actions triggered from HUD buttons
  public startGame(): void {
    this.sound.unlock();
    this.started = true;
    this.paused = false;
    this.alive = true;
    this.camInitialized = false;
    this.showStatus(
      this.touchControlsEnabled
        ? 'Use left stick to move · Drag right screen to look'
        : 'Explore Suncoast — Walk, fight, or press E near any vehicle'
    );
    if (!this.isTouchDevice && !this.touchControlsEnabled) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Fallback drag-look works seamlessly if iframe blocks pointer lock
      }
    }
    this.emitHud();
  }

  public setTouchControlsEnabled(enabled: boolean): void {
    this.touchControlsEnabled = enabled;
    if (enabled && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    if (!enabled) {
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchAttack = false;
      this.touchJumpAscend = false;
      this.touchDescendBrake = false;
      this.touchLooking = false;
    }
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
  }

  private getZoomFov(w: WeaponId): number {
    if (w === 'sniper') return 16;
    if (w === 'smg') return 28;
    if (w === 'pistol') return 38;
    if (w === 'shotgun') return 40;
    return 62;
  }

  private getZoomLookScale(w: WeaponId): number {
    if (w === 'sniper') return 0.25;
    if (w === 'smg') return 0.46;
    if (w === 'pistol') return 0.62;
    if (w === 'shotgun') return 0.65;
    return 1.0;
  }

  public applyTouchLook(dx: number, dy: number): void {
    if (!this.started) return;
    const zoomScale = this.aiming && this.weapon !== 'fists' ? this.getZoomLookScale(this.weapon) : 1.0;
    this.camYaw -= dx * 0.0062 * zoomScale;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005 * zoomScale, -0.78, 0.95);
  }

  public toggleAim(): void {
    if (!this.started || !this.alive || this.activeVehicle || this.weapon === 'fists') return;
    this.aiming = !this.aiming;
    if (!this.aiming) {
      this.playerRig.root.visible = true;
    }
    this.emitHud();
  }

  private hasLowOverheadObstruction(): boolean {
    const px = this.playerPos.x;
    const py = this.playerPos.y;
    const pz = this.playerPos.z;
    for (let i = 0; i < this.world.colliders.length; i++) {
      const c = this.world.colliders[i];
      if (c.isRamp) continue;
      if (
        px >= c.minX - 0.35 &&
        px <= c.maxX + 0.35 &&
        pz >= c.minZ - 0.35 &&
        pz <= c.maxZ + 0.35 &&
        c.minY > py + 0.45 &&
        c.minY < py + 1.75
      ) {
        return true;
      }
    }
    return false;
  }

  public toggleCrouch(): void {
    if (!this.started || !this.alive || this.activeVehicle) return;
    if (this.stance === 'prone' && this.hasLowOverheadObstruction()) {
      this.showStatus('Low clearance — keep crawling until clear of the fence');
      return;
    }
    this.stance = this.stance === 'crouch' ? 'stand' : 'crouch';
    this.emitHud();
  }

  public toggleProne(): void {
    if (!this.started || !this.alive || this.activeVehicle) return;
    if (this.stance === 'prone' && this.hasLowOverheadObstruction()) {
      this.showStatus('Low clearance — keep crawling until clear of the fence');
      return;
    }
    this.stance = this.stance === 'prone' ? 'stand' : 'prone';
    this.emitHud();
  }

  private teleportPlayerForMission(pos: THREE.Vector3, yaw: number, weapon?: WeaponId): void {
    if (this.activeVehicle) this.exitVehicle();
    this.alive = true;
    this.hp = this.maxHp;
    this.stamina = 100;
    this.aiming = false;
    this.stance = 'stand';
    this.stanceBlend = 0;
    this.wantedLevel = 0;
    this.playerPos.copy(pos);
    this.playerPos.y = Math.max(pos.y, this.world.getGroundHeight(pos.x, pos.z, pos.y + 0.5));
    this.playerVel.set(0, 0, 0);
    this.playerGrounded = true;
    this.playerYaw = yaw;
    this.camYaw = yaw - Math.PI;
    this.camPitch = 0.22;
    this.camInitialized = false;
    this.playerRig.root.visible = true;
    this.playerRig.body.rotation.set(0, 0, 0);
    this.playerRig.body.position.y = 0;
    this.playerRig.root.position.copy(this.playerPos);
    this.ammoMap.pistol = WEAPONS.pistol.magSize;
    this.ammoMap.smg = WEAPONS.smg.magSize;
    this.ammoMap.shotgun = WEAPONS.shotgun.magSize;
    this.ammoMap.sniper = WEAPONS.sniper.magSize;
    this.reloading = false;
    if (weapon) this.equipWeapon(weapon, true);
  }

  private stageVehicleForMission(type: VehicleType, pos: THREE.Vector3, yaw: number): void {
    const veh = this.vehicles.find((v) => v.type === type);
    if (!veh) return;
    if (this.activeVehicle === veh) this.exitVehicle();
    this.repairAndResetVehicle(veh);
    const groundY = Math.max(pos.y, this.world.getGroundHeight(pos.x, pos.z, pos.y + 1.0));
    veh.position.set(pos.x, groundY, pos.z);
    veh.yaw = yaw;
    veh.mesh.position.copy(veh.position);
    veh.mesh.rotation.set(0, yaw, 0);
  }

  public startMainMission(index: number): void {
    this.sound.unlock();
    const clamped = Math.max(1, Math.min(MAIN_MISSIONS.length, index));
    this.storyIndex = clamped;
    this.started = true;
    this.paused = false;
    this.alive = true;

    const meta = MAIN_MISSIONS[clamped - 1];
    if (meta.tacticalId) {
      this.activeMode = 'side';
      this.missions.setSuppressed(true);
      this.sideMissions.start(meta.tacticalId);
    } else {
      this.sideMissions.clear();
      this.activeMode = 'story';
      this.missions.setSuppressed(false);
      this.missions.startMission(clamped);
    }

    if (!this.isTouchDevice && !this.touchControlsEnabled) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // ignore if blocked
      }
    }
    this.emitHud();
  }

  public startSideMission(id: SideMissionId): void {
    const found = MAIN_MISSIONS.find((m) => m.tacticalId === id);
    if (found) {
      this.startMainMission(found.index);
    }
  }

  public retryCurrentMission(): void {
    this.sound.unlock();
    this.paused = false;
    this.alive = true;
    if (this.activeMode === 'side') {
      this.sideMissions.retry();
    } else {
      this.missions.retryCurrentMission();
    }
    this.emitHud();
  }

  public retrySideMission(): void {
    this.retryCurrentMission();
  }

  public triggerSideMissionInteract(): void {
    if (this.activeMode === 'side') {
      this.sideMissions.triggerInteract();
      this.emitHud();
    } else if (this.activeMode === 'story' && this.activeVehicle?.type === 'helicopter') {
      if (this.missions.tryHelicopterGeneratorShot(this.activeVehicle.position)) {
        this.hitMarker = 1;
        this.emitHud();
      }
    }
  }

  public advanceMission(): void {
    this.sound.unlock();
    this.completedMissions = Math.max(this.completedMissions, this.storyIndex);
    const next = this.storyIndex + 1;
    if (next <= MAIN_MISSIONS.length) {
      this.startMainMission(next);
    }
  }

  public restartStory(): void {
    this.sound.unlock();
    this.takedowns = 0;
    this.wantedLevel = 0;
    this.completedMissions = 0;
    this.storyIndex = 1;
    this.sideMissions.clear();
    this.activeMode = 'story';
    this.missions.setSuppressed(false);
    this.respawnPlayer();
    this.missions.replayStory();
    this.emitHud();
  }

  public setTouchLooking(active: boolean): void {
    this.touchLooking = active;
  }

  public setTouchAttack(active: boolean): void {
    this.sound.unlock();
    this.touchAttack = active;
    if (active && this.started && this.alive) {
      if (!this.activeVehicle) {
        this.triggerPrimaryAttack();
      } else if (this.activeVehicle.type === 'bicycle') {
        this.sound.playBikeBell();
      } else if (this.activeVehicle.type === 'helicopter' && this.activeMode === 'story') {
        if (this.missions.tryHelicopterGeneratorShot(this.activeVehicle.position)) {
          this.hitMarker = 1;
          this.emitHud();
        }
      }
    }
  }

  public setTouchJumpAscend(active: boolean): void {
    this.sound.unlock();
    this.touchJumpAscend = active;
  }

  public setTouchDescendBrake(active: boolean): void {
    this.sound.unlock();
    this.touchDescendBrake = active;
    if (active && this.started && this.alive && !this.activeVehicle) {
      this.startReload();
    }
  }

  public triggerVehicleToggle(): void {
    this.sound.unlock();
    if (!this.started || !this.alive) return;
    this.toggleVehicleEntry();
  }

  public cycleWeapon(): void {
    this.sound.unlock();
    if (!this.started || !this.alive) return;
    const order: WeaponId[] = ['fists', 'pistol', 'smg', 'shotgun', 'sniper'];
    const idx = order.indexOf(this.weapon);
    const next = order[(idx + 1) % order.length];
    this.equipWeapon(next);
  }

  public triggerReload(): void {
    this.sound.unlock();
    if (!this.started || !this.alive || this.activeVehicle) return;
    this.startReload();
  }

  public respawnPlayer(): void {
    this.sound.unlock();
    if (this.activeMode === 'side') {
      this.retrySideMission();
      return;
    }
    this.alive = true;
    this.hp = this.maxHp;
    this.stamina = 100;
    this.aiming = false;
    this.stance = 'stand';
    this.stanceBlend = 0;
    this.activeVehicle = null;
    this.playerRig.root.visible = true;
    this.playerPos.set(-8, this.world.getGroundHeight(-8, 1), 1);
    this.playerVel.set(0, 0, 0);
    this.wantedLevel = 0;
    this.ammoMap.pistol = WEAPONS.pistol.magSize;
    this.ammoMap.smg = WEAPONS.smg.magSize;
    this.ammoMap.shotgun = WEAPONS.shotgun.magSize;
    this.ammoMap.sniper = WEAPONS.sniper.magSize;
    this.reloading = false;
    this.playerRig.body.rotation.x = 0;
    this.playerRig.body.position.y = 0;
    this.showStatus('Respawned at Central Plaza');
    this.emitHud();
  }

  public equipWeapon(id: WeaponId, silent = false): void {
    if (this.weapon === id && !silent) return;
    this.weapon = id;
    this.reloading = false;
    this.reloadTimer = 0;
    if (id === 'fists') this.aiming = false;
    if (!this.activeVehicle) this.playerRig.root.visible = true;
    (['pistol', 'smg', 'shotgun', 'sniper'] as WeaponId[]).forEach((k) => {
      const m = this.playerRig.weaponMeshes[k];
      if (m) m.visible = k === id;
    });
    if (!silent) {
      this.showStatus(`Equipped ${WEAPONS[id].name}`);
      this.emitHud();
    }
  }

  private repairAndResetVehicle(v: VehicleEntity): void {
    v.hp = v.maxHp;
    v.destroyed = false;
    v.respawnTimer = 0;
    v.position.copy(v.spawnPos);
    v.velocity.set(0, 0, 0);
    v.yaw = v.spawnYaw;
    v.pitch = 0;
    v.roll = 0;
    v.speed = 0;
    v.throttle = 0;
    v.grounded = true;
    v.mesh.position.copy(v.position);
    v.mesh.rotation.set(0, v.yaw, 0);
    v.mesh.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (mat && mat.emissive && mat.userData.origColor !== undefined) {
          mat.color.setHex(mat.userData.origColor);
        }
      }
    });
  }

  public warpToVehicle(type: VehicleType): void {
    this.sound.unlock();
    if (!this.started) this.started = true;
    if (!this.alive) this.respawnPlayer();

    let target = this.vehicles.find((v) => v.type === type && !v.destroyed);
    if (!target) {
      target = this.vehicles.find((v) => v.type === type);
      if (target) this.repairAndResetVehicle(target);
    }
    if (!target) return;

    if (this.activeVehicle) {
      this.exitVehicle();
    }
    this.enterVehicle(target);
    this.showStatus(`Boarded ${target.label}`);
    this.emitHud();
  }

  public toggleCameraMode(): void {
    this.camMode = this.camMode === 'third' ? 'close' : 'third';
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.muted);
    this.emitHud();
  }

  public showStatus(msg: string): void {
    this.statusBanner = msg;
    this.statusTimer = 3.2;
  }

  // Input handlers
  private handleKeyDown(e: KeyboardEvent): void {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.sound.unlock();
    this.keys.add(e.code);

    if (!this.started) {
      if (e.code === 'Enter' || e.code === 'Space') this.startGame();
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      this.togglePause();
      return;
    }
    if (this.paused) return;
    if (!this.alive) {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') this.respawnPlayer();
      return;
    }
    const activeMissionStatus =
      this.activeMode === 'side' ? this.sideMissions.getStatus() : this.missions.getStatus();
    if (activeMissionStatus === 'stage_complete' && (e.code === 'Enter' || e.code === 'Space')) {
      this.advanceMission();
      return;
    }
    if (
      activeMissionStatus === 'failed' &&
      (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR')
    ) {
      this.retryCurrentMission();
      return;
    }

    if (e.code === 'Digit1') this.equipWeapon('fists');
    else if (e.code === 'Digit2') this.equipWeapon('pistol');
    else if (e.code === 'Digit3') this.equipWeapon('smg');
    else if (e.code === 'Digit4') this.equipWeapon('shotgun');
    else if (e.code === 'Digit5') this.equipWeapon('sniper');
    else if (e.code === 'KeyR' && !this.activeVehicle) this.startReload();
    else if (e.code === 'KeyC' && !this.activeVehicle) this.toggleCrouch();
    else if ((e.code === 'KeyZ' || e.code === 'KeyX') && !this.activeVehicle) this.toggleProne();
    else if (e.code === 'KeyE') {
      if (this.activeMode === 'side' && this.sideMissions.triggerInteract()) return;
      this.toggleVehicleEntry();
    }
    else if (e.code === 'KeyV') this.toggleCameraMode();
    else if (e.code === 'KeyM') this.toggleMute();
    else if (e.code === 'KeyF') {
      if (this.activeVehicle?.type === 'bicycle') {
        this.sound.playBikeBell();
      } else if (this.activeVehicle?.type === 'helicopter' && this.activeMode === 'story') {
        if (this.missions.tryHelicopterGeneratorShot(this.activeVehicle.position)) {
          this.hitMarker = 1;
          this.emitHud();
        }
      } else if (!this.activeVehicle) {
        this.performMeleeAttack();
      }
    } else if (e.code === 'KeyJ') {
      if (!this.activeVehicle) {
        this.triggerPrimaryAttack();
      } else if (this.activeVehicle.type === 'helicopter' && this.activeMode === 'story') {
        if (this.missions.tryHelicopterGeneratorShot(this.activeVehicle.position)) {
          this.hitMarker = 1;
          this.emitHud();
        }
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent): void {
    this.sound.unlock();
    if (!this.started || this.paused || this.isTouchDevice || this.touchControlsEnabled) return;

    if (e.button === 0) {
      if (!this.pointerLocked) {
        try {
          this.renderer.domElement.requestPointerLock?.();
        } catch {
          // ignore if blocked
        }
      }
      this.mouseDown = true;
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (this.alive && !this.activeVehicle) {
        this.triggerPrimaryAttack();
      } else if (this.alive && this.activeVehicle?.type === 'bicycle') {
        this.sound.playBikeBell();
      } else if (this.alive && this.activeVehicle?.type === 'helicopter' && this.activeMode === 'story') {
        if (this.missions.tryHelicopterGeneratorShot(this.activeVehicle.position)) {
          this.hitMarker = 1;
          this.emitHud();
        }
      }
    } else if (e.button === 2) {
      this.aiming = true;
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.mouseDown = false;
      this.isDraggingLook = false;
    } else if (e.button === 2) {
      this.aiming = false;
      this.isDraggingLook = false;
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.started) return;
    const zoomScale = this.aiming && this.weapon !== 'fists' ? this.getZoomLookScale(this.weapon) : 1.0;
    if (this.pointerLocked) {
      this.camYaw -= e.movementX * 0.0024 * zoomScale;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0022 * zoomScale, -0.78, 0.95);
    } else if (this.isDraggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.camYaw -= dx * 0.0055 * zoomScale;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045 * zoomScale, -0.78, 0.95);
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.started || !this.alive || this.activeVehicle) return;
    const order: WeaponId[] = ['fists', 'pistol', 'smg', 'shotgun', 'sniper'];
    const idx = order.indexOf(this.weapon);
    const next = (idx + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length;
    this.equipWeapon(order[next]);
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer && this.bloomPass) {
      const bloomScale = this.graphicsQuality === 'high' ? 1.0 : 0.5;
      this.composer.setSize(w, h);
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(w * bloomScale)),
        Math.max(1, Math.floor(h * bloomScale))
      );
    }
  }

  private toggleVehicleEntry(): void {
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }
    if (this.nearbyVehicle) {
      this.enterVehicle(this.nearbyVehicle);
    }
  }

  private enterVehicle(v: VehicleEntity): void {
    if (v.destroyed) {
      this.showStatus(`${v.label} is wrecked`);
      return;
    }
    this.activeVehicle = v;
    this.aiming = false;
    this.stance = 'stand';
    this.stanceBlend = 0;
    this.reloading = false;
    // Align camera nicely behind vehicle
    this.camYaw = v.yaw + Math.PI;
    this.camPitch = v.type === 'plane' || v.type === 'helicopter' ? 0.24 : 0.22;

    if (v.type === 'bicycle' || v.type === 'motorcycle') {
      this.playerRig.root.visible = true;
      (['pistol', 'smg', 'shotgun', 'sniper'] as WeaponId[]).forEach((k) => {
        const m = this.playerRig.weaponMeshes[k];
        if (m) m.visible = false;
      });
    } else {
      // Seated inside enclosed cabin
      this.playerRig.root.visible = false;
    }

    const hint =
      v.type === 'plane'
        ? 'W Throttle · Space Climb · C Dive · A/D Bank · E Bail'
        : v.type === 'helicopter'
          ? 'Space Ascend · C Descend · WASD Fly · Q/Z Strafe · E Exit'
          : v.type === 'bicycle'
            ? 'WASD Pedal · Shift Sprint · Space Hop · F Bell · E Dismount'
            : 'WASD Drive · Shift Boost · Space Drift · E Exit';
    this.showStatus(`${v.label} — ${hint}`);
    this.emitHud();
  }

  private exitVehicle(): void {
    const v = this.activeVehicle;
    if (!v) return;
    this.activeVehicle = null;
    this.playerRig.root.visible = true;
    this.equipWeapon(this.weapon, true);

    // Place player cleanly beside the vehicle (supporting building roofs!)
    const sideX = Math.cos(v.yaw) * (v.radius + 0.9);
    const sideZ = -Math.sin(v.yaw) * (v.radius + 0.9);
    const ex = v.position.x + sideX;
    const ez = v.position.z + sideZ;
    const surfY = this.world.getGroundHeight(ex, ez, v.position.y + 0.5);
    this.playerPos.set(ex, Math.max(v.position.y, surfY), ez);
    this.playerVel.set(v.velocity.x * 0.45, v.velocity.y * 0.5, v.velocity.z * 0.45);
    this.playerGrounded = this.playerPos.y <= surfY + 0.35;
    this.world.resolveCircleCollision(this.playerPos, 0.5, 1.8);
    this.playerRig.body.rotation.set(0, 0, 0);
    this.sound.updateVehicleEngine(null, 0, 0);
    this.showStatus('On foot');
    this.emitHud();
  }

  private startReload(): void {
    const spec = WEAPONS[this.weapon];
    if (spec.isMelee || this.reloading) return;
    if (this.ammoMap[this.weapon] >= spec.magSize) return;
    this.reloading = true;
    this.reloadTimer = spec.reloadTime;
    this.sound.playReload();
    this.emitHud();
  }

  private triggerPrimaryAttack(): void {
    if (this.fireCooldown > 0 || this.reloading) return;
    const spec = WEAPONS[this.weapon];
    if (spec.isMelee) {
      this.performMeleeAttack();
      return;
    }

    if (this.ammoMap[this.weapon] <= 0) {
      this.startReload();
      return;
    }

    this.ammoMap[this.weapon]--;
    this.fireCooldown = 1 / spec.fireRate;
    this.recoilKick = Math.min(1, this.recoilKick + (this.weapon === 'shotgun' ? 0.85 : 0.32));
    this.sound.playWeapon(this.weapon, 1);

    // Face player along camera aim direction when firing
    const aimYaw = this.camYaw + Math.PI;
    this.playerYaw = aimYaw;

    // Muzzle flash light + glowing HDR flash core (triggers subtle bloom!)
    this.playerRig.muzzlePoint.getWorldPosition(_v1);
    this.muzzleLight.position.copy(_v1);
    this.muzzleLight.intensity = 7.5;
    this.muzzleFlashMesh.position.copy(_v1);
    this.muzzleFlashMesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    const mfScale = this.weapon === 'shotgun' || this.weapon === 'sniper' ? 1.35 : 0.85;
    this.muzzleFlashMesh.scale.setScalar(mfScale);
    this.muzzleFlashMesh.visible = !this.aiming;
    this.muzzleFlashTimer = 0.058;

    // Alert nearby NPCs to gunfire (smaller radius so ambient city NPCs stay less aggressive)
    alertNpcsOfThreat(this.npcs, this.playerPos, 26, null, true);

    // Compute crosshair ray from camera center
    this.camera.getWorldPosition(_aimOrigin);
    this.camera.getWorldDirection(_aimDir);

    // Find world point camera center is aiming at (exact analytical raycast so 300m sniper shots stay dead-accurate!)
    let aimDist = spec.range;
    for (let c = 0; c < this.world.colliders.length; c++) {
      const b = this.world.colliders[c];
      if (b.isRamp) continue;
      const t = this.rayBoxDist(_aimOrigin, _aimDir, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ);
      if (t !== null && t < aimDist) {
        aimDist = t;
      }
    }
    const hitTargetPoint = _v2.copy(_aimOrigin).addScaledVector(_aimDir, aimDist);

    // Fire pellets (realistic ADS optical accuracy + crouch/prone steadiness!)
    const stanceScale = this.stance === 'prone' ? 0.55 : this.stance === 'crouch' ? 0.78 : 1.0;
    const spreadScale =
      (this.weapon === 'sniper'
        ? this.aiming
          ? 0.05
          : 12.0
        : this.aiming
          ? 0.34
          : 1.0) * stanceScale;

    // When ADS-zoomed on any firearm, shoot straight along optical sight axis so shots land dead-center!
    const shotOrigin = this.aiming && this.weapon !== 'fists' ? _aimOrigin : _v1;
    for (let p = 0; p < spec.pellets; p++) {
      const dir =
        this.aiming && this.weapon !== 'fists'
          ? _v3.copy(_aimDir)
          : _v3.subVectors(hitTargetPoint, shotOrigin).normalize();
      dir.x += (Math.random() - 0.5) * spec.spread * spreadScale;
      dir.y += (Math.random() - 0.5) * spec.spread * spreadScale;
      dir.z += (Math.random() - 0.5) * spec.spread * spreadScale;
      dir.normalize();

      this.resolvePlayerShot(shotOrigin, dir, spec.range, spec.damage);
    }

    if (this.ammoMap[this.weapon] <= 0) {
      this.startReload();
    }
  }

  private resolvePlayerShot(origin: THREE.Vector3, dir: THREE.Vector3, range: number, damage: number): void {
    let bestT = range;
    let hitNpc: NpcEntity | null = null;
    let hitVeh: VehicleEntity | null = null;
    let headshot = false;

    // Check buildings/walls first to cap ray length
    for (let i = 0; i < this.world.colliders.length; i++) {
      const c = this.world.colliders[i];
      if (c.isRamp) continue;
      const t = this.rayBoxDist(origin, dir, c.minX, c.maxX, c.minY, c.maxY, c.minZ, c.maxZ);
      if (t !== null && t < bestT) {
        bestT = t;
      }
    }

    // Check ground intersection
    if (dir.y < -0.001) {
      const tG = -origin.y / dir.y;
      if (tG > 0.1 && tG < bestT) bestT = tG;
    }

    // Check NPC hit cylinders (skip friendly VIP to prevent accidental friendly fire)
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.state === 'downed' || npc.isFriendly) continue;
      const toX = npc.position.x - origin.x;
      const toZ = npc.position.z - origin.z;
      const proj = toX * dir.x + (npc.position.y + 1.0 - origin.y) * dir.y + toZ * dir.z;
      if (proj < 0.3 || proj > bestT) continue;

      const px = origin.x + dir.x * proj;
      const py = origin.y + dir.y * proj;
      const pz = origin.z + dir.z * proj;
      const horizSq = (px - npc.position.x) ** 2 + (pz - npc.position.z) ** 2;
      const npcTop = npc.position.y + (1.88 - npc.crouchAmount * 0.4);
      // Generous hit cylinder on extreme long-range 4x sniper shots (>110m) so 300m sniping feels crisp & fair
      const hitRad = this.weapon === 'sniper' && proj > 110 ? 1.55 : 0.52;
      const vertPad = this.weapon === 'sniper' && proj > 110 ? 0.55 : 0;

      if (horizSq < hitRad * hitRad && py >= npc.position.y - vertPad && py <= npcTop + vertPad) {
        bestT = proj;
        hitNpc = npc;
        hitVeh = null;
        headshot = py > npcTop - 0.36;
      }
    }

    // Check Vehicle hitboxes so players can shoot & damage vehicles!
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.destroyed) continue;
      const t = this.rayBoxDist(
        origin,
        dir,
        v.position.x - v.radius,
        v.position.x + v.radius,
        v.position.y,
        v.position.y + v.height,
        v.position.z - v.radius,
        v.position.z + v.radius
      );
      if (t !== null && t < bestT) {
        bestT = t;
        hitVeh = v;
        hitNpc = null;
      }
    }

    // Check Mission 8 shootable rooftop power generators
    if (this.activeMode === 'story') {
      const genHit = this.missions.checkShootableProp(origin, dir, bestT, damage, this.weapon);
      if (genHit) {
        this.hitMarker = 1;
        this.spawnTracer(origin, genHit.hitPoint, false);
        this.spawnSparks(genHit.hitPoint, 7);
        return;
      }
    }

    _endPt.copy(origin).addScaledVector(dir, bestT);
    this.spawnTracer(origin, _endPt, false);
    this.spawnSparks(_endPt, hitNpc || hitVeh ? 5 : 2);

    if (hitNpc) {
      const finalDmg = headshot ? Math.round(damage * 1.65) : damage;
      this.damageNpc(hitNpc, finalDmg, dir, false);
    } else if (hitVeh) {
      this.hitMarker = 0.85;
      this.damageVehicle(hitVeh, Math.round(damage * 0.55), 0.25);
    }
  }

  private damageVehicle(v: VehicleEntity, amount: number, crashIntensity: number): void {
    if (v.destroyed || amount <= 0) return;
    v.hp = Math.max(0, v.hp - amount);
    if (crashIntensity > 0.2) {
      this.sound.playCrash(crashIntensity);
    }
    if (v.hp <= 0) {
      v.destroyed = true;
      v.respawnTimer = 24;
      v.throttle = 0;
      this.sound.playExplosion();
      this.spawnSmoke(v.position, 12, true, 5.5);
      this.spawnSmoke(v.position, 10, false, 3.2);
      this.spawnSparks(v.position, 14);
      alertNpcsOfThreat(this.npcs, v.position, 55, null, true);

      // Char vehicle meshes visually
      v.mesh.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (mat && mat.color && !mat.transparent) {
            if (mat.userData.origColor === undefined) {
              mat.userData.origColor = mat.color.getHex();
            }
            mat.color.setHex(0x232528);
          }
        }
      });

      if (this.activeVehicle === v) {
        this.showStatus(`${v.label} destroyed!`);
        this.exitVehicle();
        this.damagePlayer(42);
      } else {
        this.showStatus(`${v.label} exploded!`);
      }
    } else if (v === this.activeVehicle && v.hp < v.maxHp * 0.3 && amount >= 8) {
      this.showStatus(`${v.label} hull critical!`);
    }
  }

  private performMeleeAttack(): void {
    const spec = WEAPONS.fists;
    if (this.fireCooldown > 0) return;
    this.fireCooldown = 1 / spec.fireRate;
    this.punchTimer = 0.24;
    this.punchCombo = (this.punchCombo + 1) % 2;
    this.sound.playWeapon('fists', 1);

    // Slight forward punch lunge
    const aimYaw = this.camYaw + Math.PI;
    this.playerYaw = aimYaw;
    const fx = Math.sin(aimYaw);
    const fz = Math.cos(aimYaw);
    this.playerVel.x += fx * 3.8;
    this.playerVel.z += fz * 3.8;

    let landed = false;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.state === 'downed') continue;
      const dx = npc.position.x - this.playerPos.x;
      const dz = npc.position.z - this.playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d < spec.range) {
        const dot = (dx * fx + dz * fz) / Math.max(d, 0.01);
        if (dot > 0.25 || d < 1.15) {
          _v1.set(fx, 0, fz);
          this.damageNpc(npc, spec.damage + (this.punchCombo === 1 ? 8 : 0), _v1, true);
          landed = true;
          break;
        }
      }
    }
    if (landed) {
      alertNpcsOfThreat(this.npcs, this.playerPos, 14, null, false);
    }
  }

  private damageNpc(npc: NpcEntity, damage: number, pushDir: THREE.Vector3, isMelee: boolean): void {
    npc.hp -= damage;
    npc.hitFlash = 1;
    this.hitMarker = 1;
    this.sound.playImpact(isMelee);

    // Physical knockback
    npc.velocity.x += pushDir.x * (isMelee ? 7.5 : 3.0);
    npc.velocity.z += pushDir.z * (isMelee ? 7.5 : 3.0);

    // Escalate wanted heat & alert nearby NPCs (Syndicate combat doesn't provoke the entire city)
    const isSyndicate = npc.role === 'syndicate_guard' || npc.role === 'syndicate_boss';
    if (!isSyndicate) {
      this.wantedLevel = Math.min(3, Math.max(this.wantedLevel, npc.role === 'security' ? 2 : 1));
      this.wantedDecay = 14;
    }
    alertNpcsOfThreat(this.npcs, this.playerPos, isMelee ? 14 : 26, npc.id, !isMelee);

    if (npc.hp <= 0) {
      npc.hp = 0;
      npc.state = 'downed';
      npc.downedTimer = 14;
      this.takedowns++;
      if (npc.role === 'security') {
        this.wantedLevel = Math.min(3, this.wantedLevel + 1);
      }
      this.showStatus(`${npc.name} knocked out`);
    }
  }

  private damagePlayer(amount: number): void {
    if (!this.alive) return;
    // Slight vehicle armor protection when inside car/plane/helicopter
    const armorMult =
      this.activeVehicle && (this.activeVehicle.type === 'car' || this.activeVehicle.type === 'plane' || this.activeVehicle.type === 'helicopter')
        ? 0.45
        : 1.0;
    this.hp = Math.max(0, this.hp - amount * armorMult);
    this.damageFlash = 1;
    this.sound.playImpact(true);

    if (this.hp <= 0) {
      this.alive = false;
      if (this.activeVehicle) this.exitVehicle();
      this.showStatus('Downed — Press Space or Respawn to continue');
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.emitHud();
    }
  }

  private rayBoxDist(
    o: THREE.Vector3,
    d: THREE.Vector3,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number
  ): number | null {
    let tmin = -Infinity;
    let tmax = Infinity;

    const pairs: [number, number, number, number][] = [
      [o.x, d.x, minX, maxX],
      [o.y, d.y, minY, maxY],
      [o.z, d.z, minZ, maxZ],
    ];
    for (let i = 0; i < 3; i++) {
      const [orig, dir, mn, mx] = pairs[i];
      if (Math.abs(dir) < 1e-6) {
        if (orig < mn || orig > mx) return null;
      } else {
        let t1 = (mn - orig) / dir;
        let t2 = (mx - orig) / dir;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    return tmin > 0.05 ? tmin : null;
  }

  private updatePlayerOnFoot(dt: number): void {
    // Keyboard camera look fallback (Q/E or Left/Right arrow keys when not using mouse)
    const lookLeft = this.keys.has('KeyQ') || this.keys.has('ArrowLeft');
    const lookRight = this.keys.has('KeyE') ? false : this.keys.has('ArrowRight');
    if (lookLeft) this.camYaw += 2.0 * dt;
    if (lookRight) this.camYaw -= 2.0 * dt;

    // Movement relative to camera forward (keyboard + analog virtual joystick)
    const kbMoveF = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const kbMoveR = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);

    const moveF = THREE.MathUtils.clamp(kbMoveF + this.touchMoveY, -1, 1);
    const moveR = THREE.MathUtils.clamp(kbMoveR + this.touchMoveX, -1, 1);
    const stickMag = Math.hypot(this.touchMoveX, this.touchMoveY);

    const touchSprint = stickMag > 0.82 && this.touchMoveY > 0.35 && this.stance === 'stand';
    const kbSprint = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && moveF > 0;
    if (kbSprint && this.stance !== 'stand' && !this.hasLowOverheadObstruction()) {
      this.stance = 'stand';
    }
    const wantsSprint = (kbSprint || touchSprint) && !this.aiming && this.stance === 'stand' && this.stamina > 4;
    if (wantsSprint) {
      this.stamina = Math.max(0, this.stamina - 22 * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + 18 * dt);
    }

    // Forward vector from camera yaw (camera sits behind player at +sin(camYaw), +cos(camYaw))
    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let dirX = fwdX * moveF + rightX * moveR;
    let dirZ = fwdZ * moveF + rightZ * moveR;
    const len = Math.hypot(dirX, dirZ);
    const analogScale = Math.min(1, len);
    if (len > 0.001) {
      dirX /= len;
      dirZ /= len;
    }

    const baseSpeed =
      this.stance === 'prone'
        ? 1.85
        : this.stance === 'crouch'
          ? 3.35
          : this.aiming
            ? 3.8
            : wantsSprint
              ? 9.6
              : 5.6;
    const topSpeed = baseSpeed * analogScale;
    const dampRate = this.playerGrounded ? 12 : 3.5;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, dirX * topSpeed, dampRate, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, dirZ * topSpeed, dampRate, dt);

    // Jump (automatically stands up cleanly from crouch or prone if headroom is clear)
    if ((this.keys.has('Space') || this.touchJumpAscend) && this.playerGrounded) {
      if (this.stance !== 'stand') {
        if (!this.hasLowOverheadObstruction()) {
          this.stance = 'stand';
        }
      } else {
        this.playerVel.y = 7.4;
        this.playerGrounded = false;
      }
    }

    // Real gravity acceleration & terminal velocity (no slow fake float!)
    const preLandingVy = this.playerVel.y;
    this.playerVel.y = Math.max(-48, this.playerVel.y - 13.5 * dt);

    this.playerPos.addScaledVector(this.playerVel, dt);

    // Ground, building roofs, & ocean boundary
    const gy = this.world.getGroundHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y);
    const floorY = Math.max(-0.9, gy);
    if (this.playerPos.y <= floorY + 0.04) {
      if (!this.playerGrounded && preLandingVy < -11.5) {
        const fallDmg = Math.round((Math.abs(preLandingVy) - 11.5) * 6.5);
        this.damagePlayer(fallDmg);
        this.showStatus(`Hard fall (-${fallDmg} HP)`);
      }
      this.playerPos.y = floorY;
      this.playerVel.y = 0;
      this.playerGrounded = true;
    } else if (this.playerPos.y > floorY + 0.3) {
      this.playerGrounded = false;
    }

    // Use stance-accurate physical height so Prone (0.52m) can crawl underneath low fenced perimeters!
    const playerHeight = this.stance === 'prone' ? 0.52 : this.stance === 'crouch' ? 1.15 : 1.78;
    this.world.resolveCircleCollision(this.playerPos, 0.46, playerHeight);

    // Character facing
    if (this.aiming || this.recoilKick > 0.05 || this.punchTimer > 0) {
      const targetYaw = this.camYaw + Math.PI;
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 16);
    } else if (len > 0.1) {
      const targetYaw = Math.atan2(dirX, dirZ);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 12);
    }

    // Continuous fire while holding mouse (auto weapons) or touch attack button
    if ((this.mouseDown && WEAPONS[this.weapon].automatic) || this.touchAttack) {
      this.triggerPrimaryAttack();
    }

    // Reload timer
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.ammoMap[this.weapon] = WEAPONS[this.weapon].magSize;
      }
    }

    // Procedural Player Animation (with smooth Crouch & Prone cover posture)
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.walkPhase += horizSpeed * dt * 2.4;
    const stride = this.playerGrounded ? Math.min(1, horizSpeed / 6.2) * 0.8 : 0.25;

    const targetStanceVal = this.stance === 'prone' ? 1.0 : this.stance === 'crouch' ? 0.5 : 0.0;
    this.stanceBlend = THREE.MathUtils.damp(this.stanceBlend, targetStanceVal, 10, dt);

    const crouchAmt = THREE.MathUtils.clamp(this.stanceBlend * 2, 0, 1);
    const proneAmt = THREE.MathUtils.clamp((this.stanceBlend - 0.5) * 2, 0, 1);

    const bob = Math.abs(Math.cos(this.walkPhase)) * stride * 0.06 * (1 - proneAmt);
    const crouchDrop = -crouchAmt * 0.42;
    const proneY = 0.24;
    this.playerRig.body.position.y = THREE.MathUtils.lerp(crouchDrop + bob, proneY, proneAmt);
    this.playerRig.body.rotation.x = proneAmt * (Math.PI * 0.44);

    if (proneAmt > 0.4) {
      // Low crawl leg shuffle
      this.playerRig.leftLeg.rotation.x = Math.sin(this.walkPhase * 1.4) * stride * 0.25;
      this.playerRig.rightLeg.rotation.x = -Math.sin(this.walkPhase * 1.4) * stride * 0.25;
    } else {
      const kneeBend = crouchAmt * 0.35;
      this.playerRig.leftLeg.rotation.x = Math.sin(this.walkPhase) * stride - kneeBend;
      this.playerRig.rightLeg.rotation.x = -Math.sin(this.walkPhase) * stride - kneeBend;
    }

    const holdingGun = this.weapon !== 'fists';
    if (holdingGun) {
      const aimRaise = this.aiming || this.recoilKick > 0.05 ? 1 : 0.65;
      const proneAimPitch = proneAmt * 0.72;
      this.playerRig.rightArm.rotation.x = -Math.PI * 0.47 * aimRaise - this.recoilKick * 0.28 - proneAimPitch;
      this.playerRig.leftArm.rotation.x = -Math.PI * 0.38 * aimRaise - proneAimPitch;
      this.playerRig.leftArm.rotation.z = this.aiming ? 0.28 : 0.12;
    } else if (this.punchTimer > 0) {
      const pT = Math.sin((this.punchTimer / 0.24) * Math.PI);
      if (this.punchCombo === 0) {
        this.playerRig.rightArm.rotation.x = -1.65 * pT;
        this.playerRig.leftArm.rotation.x = -0.8;
      } else {
        this.playerRig.leftArm.rotation.x = -1.65 * pT;
        this.playerRig.rightArm.rotation.x = -0.8;
      }
      this.playerRig.leftArm.rotation.z = 0.15;
    } else {
      this.playerRig.leftArm.rotation.x = -Math.sin(this.walkPhase) * stride * 0.85;
      this.playerRig.rightArm.rotation.x = Math.sin(this.walkPhase) * stride * 0.85;
      this.playerRig.leftArm.rotation.z = 0;
    }

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.root.rotation.z = 0;
  }

  private updateVehicles(dt: number): void {
    let closestVeh: VehicleEntity | null = null;
    let closestDist = 4.6;

    const isAirVehicle =
      this.activeVehicle?.type === 'plane' || this.activeVehicle?.type === 'helicopter';
    const isGroundVehicle = !!this.activeVehicle && !isAirVehicle;

    const kbFwd =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const kbTurn =
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);

    const brakeFwd = isGroundVehicle && this.touchDescendBrake ? -1 : 0;

    const vInput: VehicleInput = {
      forward: THREE.MathUtils.clamp(kbFwd + this.touchMoveY + brakeFwd, -1, 1),
      turn: THREE.MathUtils.clamp(kbTurn - this.touchMoveX, -1, 1),
      strafe: (this.keys.has('KeyQ') ? -1 : 0) + (this.keys.has('KeyE') ? 0 : 0),
      up:
        this.keys.has('Space') ||
        (this.touchJumpAscend && (isAirVehicle || this.activeVehicle?.type === 'bicycle')),
      down:
        this.keys.has('KeyC') ||
        this.keys.has('ControlLeft') ||
        this.keys.has('ControlRight') ||
        (isAirVehicle && this.touchDescendBrake),
      boost:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        (isGroundVehicle && this.touchMoveY > 0.88) ||
        (this.touchAttack && !!this.activeVehicle && this.activeVehicle.type !== 'bicycle') ||
        (this.touchJumpAscend &&
          (this.activeVehicle?.type === 'car' || this.activeVehicle?.type === 'motorcycle')),
    };
    // Helicopter lateral strafe with Q / Z (since E exits vehicle!)
    if (this.activeVehicle?.type === 'helicopter') {
      vInput.strafe = (this.keys.has('KeyZ') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0);
    }

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const isDriven = v === this.activeVehicle && this.alive && !v.destroyed;
      const phys = updateVehiclePhysics(v, isDriven ? vInput : null, dt, this.world);

      const impactDmg = phys.collisionDamage + phys.hardLandingDamage;
      if (impactDmg > 0 && !v.destroyed) {
        this.damageVehicle(v, impactDmg, phys.crashIntensity);
        if (isDriven && phys.crashIntensity > 0.32) {
          this.damagePlayer(Math.round(phys.crashIntensity * 22));
        }
      }

      // Instanced tire skid marks when drifting, handbraking, or cornering hard on cars/motorcycles
      if (
        isDriven &&
        v.grounded &&
        (v.type === 'car' || v.type === 'motorcycle') &&
        Math.abs(v.speed) > 6.5
      ) {
        const hardBraking = vInput.up || (vInput.forward < -0.35 && v.speed > 9);
        const hardCorner = Math.abs(vInput.turn) > 0.55 && Math.abs(v.speed) > 14;
        if (hardBraking || hardCorner) {
          this.skidStampTimer -= dt;
          const interval = this.graphicsQuality === 'low' ? 0.08 : 0.036;
          if (this.skidStampTimer <= 0) {
            this.skidStampTimer = interval;
            const moveYaw = Math.atan2(v.velocity.x, v.velocity.z);
            const sinY = Math.sin(v.yaw);
            const cosY = Math.cos(v.yaw);
            const rightX = cosY;
            const rightZ = -sinY;
            const rearDist = v.type === 'car' ? -1.36 : -0.78;
            const rx = v.position.x + sinY * rearDist;
            const rz = v.position.z + cosY * rearDist;
            if (v.type === 'car') {
              this.stampSkidMark(rx - rightX * 0.96, v.position.y, rz - rightZ * 0.96, moveYaw, 1.0);
              this.stampSkidMark(rx + rightX * 0.96, v.position.y, rz + rightZ * 0.96, moveYaw, 1.0);
            } else {
              this.stampSkidMark(rx, v.position.y, rz, moveYaw, 0.72);
            }
          }
        }
      }

      // Progressive smoke & fire VFX on damaged/wrecked vehicles
      if (v.hp < v.maxHp * 0.6 || v.destroyed) {
        v.smokeTimer -= dt;
        const rate = v.destroyed ? 0.14 : v.hp < v.maxHp * 0.3 ? 0.18 : 0.34;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = rate;
          this.spawnSmoke(v.position, 1, false, 1.1);
          if (v.hp < v.maxHp * 0.3 || v.destroyed) {
            this.spawnSmoke(v.position, 1, true, 1.5);
          }
        }
      }

      // Respawn destroyed vehicles cleanly after cooldown
      if (v.destroyed) {
        v.respawnTimer -= dt;
        if (v.respawnTimer <= 0 && this.activeVehicle !== v) {
          this.repairAndResetVehicle(v);
        }
      }

      if (!this.activeVehicle && !v.destroyed) {
        const d = this.playerPos.distanceTo(v.position);
        if (d < Math.max(closestDist, v.radius + 2.4)) {
          closestDist = d;
          closestVeh = v;
        }
      }

      // Check vehicle impact against NPCs
      if (isDriven && Math.abs(v.speed) > 7.5 && v.position.y < 3.5) {
        for (let n = 0; n < this.npcs.length; n++) {
          const npc = this.npcs[n];
          if (npc.state === 'downed') continue;
          const d = Math.hypot(npc.position.x - v.position.x, npc.position.z - v.position.z);
          if (d < v.radius + 0.55) {
            _v1.set(Math.sin(v.yaw), 0, Math.cos(v.yaw));
            this.damageNpc(npc, Math.round(Math.abs(v.speed) * 3.8), _v1, true);
          }
        }
      }
    }

    this.nearbyVehicle = closestVeh;

    if (this.activeVehicle) {
      const v = this.activeVehicle;
      this.playerPos.copy(v.position);
      this.playerYaw = v.yaw;
      this.sound.updateVehicleEngine(v.type, Math.abs(v.speed), v.throttle);

      // Position visible rider on bicycle & motorcycle
      if (v.type === 'bicycle' || v.type === 'motorcycle') {
        const cosY = Math.cos(v.yaw);
        const sinY = Math.sin(v.yaw);
        this.playerRig.root.position.set(
          v.position.x + sinY * v.seatOffset.z,
          v.position.y + v.seatOffset.y - 0.72,
          v.position.z + cosY * v.seatOffset.z
        );
        this.playerRig.root.rotation.order = 'YXZ';
        this.playerRig.root.rotation.set(v.pitch, v.yaw, v.roll);
        // Rider arm & leg posture
        this.playerRig.leftArm.rotation.x = -1.05;
        this.playerRig.rightArm.rotation.x = -1.05;
        this.playerRig.leftLeg.rotation.x = v.type === 'bicycle' ? -0.45 + Math.sin(v.wheelSpin * 0.7) * 0.35 : -0.5;
        this.playerRig.rightLeg.rotation.x = v.type === 'bicycle' ? -0.45 - Math.sin(v.wheelSpin * 0.7) * 0.35 : -0.5;
      }
    } else {
      this.sound.updateVehicleEngine(null, 0, 0);
    }
  }

  private updateCamera(dt: number): void {
    if (!this.started) {
      // Smooth orbital showcase over Suncoast Plaza before starting
      this.introAngle += dt * 0.16;
      const r = 34;
      this.camera.position.set(
        6 + Math.cos(this.introAngle) * r,
        15.5,
        -4 + Math.sin(this.introAngle) * r
      );
      this.camera.lookAt(6, 2.5, -4);
      return;
    }

    if (this.activeVehicle) {
      const v = this.activeVehicle;
      // Gently auto-follow vehicle heading when driving unless user is orbiting
      if (!this.isDraggingLook && !this.touchLooking) {
        const behindYaw = v.yaw + Math.PI;
        let diff = behindYaw - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const followRate = Math.abs(v.speed) > 1.5 || v.type === 'plane' || v.type === 'helicopter' ? 3.2 : 1.0;
        this.camYaw += diff * Math.min(1, dt * followRate);
      }

      const dist =
        v.type === 'plane' ? 14.5 :
        v.type === 'helicopter' ? 13.5 :
        v.type === 'car' ? (this.camMode === 'close' ? 5.8 : 7.8) :
        this.camMode === 'close' ? 3.8 : 5.2;
      const heightOff = v.type === 'plane' || v.type === 'helicopter' ? 4.2 : 2.3;

      _camTarget.set(v.position.x, v.position.y + (v.type === 'plane' || v.type === 'helicopter' ? 1.8 : 1.3), v.position.z);
      const horiz = Math.cos(this.camPitch) * dist;
      _camGoal.set(
        _camTarget.x + Math.sin(this.camYaw) * horiz,
        Math.max(this.world.getGroundHeight(_camTarget.x, _camTarget.z) + 0.8, _camTarget.y + Math.sin(this.camPitch) * dist + heightOff * 0.45),
        _camTarget.z + Math.cos(this.camYaw) * horiz
      );

      // Speed-responsive FOV widening
      const targetFov = 62 + THREE.MathUtils.clamp(Math.abs(v.speed) * 0.42, 0, 18);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.aiming && this.weapon !== 'fists' && this.alive) {
      // Realistic First-Person Optical ADS Zoom for ALL Firearms (Pistol, SMG, Shotgun, Sniper)
      this.playerRig.root.visible = false;
      const eyeHeight = THREE.MathUtils.lerp(1.62, 0.54, this.stanceBlend);
      _camGoal.set(this.playerPos.x, this.playerPos.y + eyeHeight, this.playerPos.z);
      const lookDist = 30;
      const horiz = Math.cos(this.camPitch) * lookDist;
      _camTarget.set(
        _camGoal.x - Math.sin(this.camYaw) * horiz,
        _camGoal.y - Math.sin(this.camPitch) * lookDist,
        _camGoal.z - Math.cos(this.camYaw) * horiz
      );
      const targetFov = this.getZoomFov(this.weapon);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 12, dt);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(_camGoal);
      this.camera.lookAt(_camTarget);
      return;
    } else {
      // Third-person over-the-shoulder character camera (adjusts smoothly for crouch & prone cover)
      this.playerRig.root.visible = true;
      const dist = this.camMode === 'close' ? 3.6 : 5.2;
      const shoulderOffset = 0.45;
      const rightX = Math.cos(this.camYaw) * shoulderOffset;
      const rightZ = -Math.sin(this.camYaw) * shoulderOffset;
      const targetY = THREE.MathUtils.lerp(1.58, 0.58, this.stanceBlend);

      _camTarget.set(
        this.playerPos.x + rightX,
        this.playerPos.y + targetY,
        this.playerPos.z + rightZ
      );

      const horiz = Math.cos(this.camPitch) * dist;
      _camGoal.set(
        _camTarget.x + Math.sin(this.camYaw) * horiz,
        _camTarget.y + Math.sin(this.camPitch) * dist,
        _camTarget.z + Math.cos(this.camYaw) * horiz
      );

      // Keep camera from clipping below terrain/roof surface
      const camGround = this.world.getGroundHeight(_camGoal.x, _camGoal.z, _camGoal.y);
      if (_camGoal.y < camGround + 0.45) _camGoal.y = camGround + 0.45;

      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 62, 9, dt);
      this.camera.updateProjectionMatrix();
    }

    if (!this.camInitialized) {
      this.camera.position.copy(_camGoal);
      this.camInitialized = true;
    } else {
      const k = 1 - Math.exp(-13 * dt);
      this.camera.position.lerp(_camGoal, k);
    }
    this.camera.lookAt(_camTarget);
  }

  private updateVfx(dt: number): void {
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleLight.intensity = 0;
        this.muzzleFlashMesh.visible = false;
      }
    }

    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) t.line.visible = false;
        else (t.line.material as THREE.LineBasicMaterial).opacity = t.life / t.maxLife;
      }
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (s.life > 0) {
        s.life -= dt;
        if (s.life <= 0) {
          s.mesh.visible = false;
        } else {
          s.vel.y -= 14.5 * dt;
          s.mesh.position.addScaledVector(s.vel, dt);
          _sparkLook.copy(s.mesh.position).add(s.vel);
          s.mesh.lookAt(_sparkLook);
        }
      }
    }

    for (let i = 0; i < this.smokes.length; i++) {
      const p = this.smokes[i];
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
        } else {
          const ratio = p.life / p.maxLife;
          p.mesh.position.addScaledVector(p.vel, dt);
          p.mesh.scale.setScalar(p.isFire ? 0.5 + (1 - ratio) * 1.1 : 0.65 + (1 - ratio) * 1.8);
          (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * (p.isFire ? 0.9 : 0.58);
        }
      }
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);

    let hostilesCount = 0;
    if (!this.paused) {
      // Timers & feedback decay
      if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      if (this.punchTimer > 0) this.punchTimer = Math.max(0, this.punchTimer - dt);
      this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 10, dt);
      this.hitMarker = Math.max(0, this.hitMarker - dt * 4.5);
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.6);
      if (this.statusTimer > 0) {
        this.statusTimer -= dt;
        if (this.statusTimer <= 0) this.statusBanner = '';
      }
      if (this.wantedLevel > 0) {
        this.wantedDecay -= dt;
        if (this.wantedDecay <= 0) {
          this.wantedLevel = Math.max(0, this.wantedLevel - 1);
          this.wantedDecay = 16;
        }
      }
      // Gentle out-of-combat health regeneration
      if (this.alive && this.hp < this.maxHp && this.damageFlash <= 0 && this.wantedLevel === 0) {
        this.hp = Math.min(this.maxHp, this.hp + 2.5 * dt);
      }

      // Core simulation updates
      if (this.started && this.alive) {
        if (!this.activeVehicle) {
          this.updatePlayerOnFoot(dt);
        }
      } else if (!this.alive) {
        this.playerRig.body.rotation.x = THREE.MathUtils.damp(this.playerRig.body.rotation.x, -Math.PI / 2, 7, dt);
        this.playerRig.body.position.y = THREE.MathUtils.damp(this.playerRig.body.position.y, 0.22, 7, dt);
      }

      this.updateVehicles(dt);
      if (this.activeMode === 'side') {
        this.sideMissions.update(
          dt,
          this.started,
          this.alive,
          this.playerPos,
          this.stance,
          this.weapon,
          this.activeVehicle
        );
      } else {
        this.missions.update(dt, this.started, this.alive, this.playerPos, this.activeVehicle);
      }

      const playerTargetHeight = this.activeVehicle
        ? 1.15
        : this.stance === 'prone'
          ? 0.34
          : this.stance === 'crouch'
            ? 0.72
            : 1.15;

      const npcRes = updateNpcs(
        this.npcs,
        this.playerPos,
        playerTargetHeight,
        this.alive && this.started,
        this.activeVehicle,
        this.camera.position,
        this.world,
        dt,
        {
          onNpcShoot: (npc, origin, target, weapon) => {
            const dist = origin.distanceTo(target);
            this.sound.playWeapon(weapon, Math.max(0.15, 1 - dist / 65));

            // Balanced, less-aggressive human aim spread (taking cover or going prone makes you harder to hit!)
            const isSyndicate = npc.role === 'syndicate_guard' || npc.role === 'syndicate_boss';
            const baseSpread =
              npc.role === 'syndicate_boss'
                ? 0.1
                : isSyndicate
                  ? 0.125
                  : npc.role === 'security'
                    ? 0.135
                    : 0.165;
            const stanceMult = this.activeVehicle
              ? 1.35
              : this.stance === 'prone'
                ? 1.35
                : this.stance === 'crouch'
                  ? 1.18
                  : 1.0;
            const spread = baseSpread * stanceMult;
            const dir = _v1.subVectors(target, origin).normalize();
            dir.x += (Math.random() - 0.5) * spread;
            dir.y += (Math.random() - 0.5) * spread;
            dir.z += (Math.random() - 0.5) * spread;
            dir.normalize();

            const endPt = _v2.copy(origin).addScaledVector(dir, dist + 2);
            this.spawnTracer(origin, endPt, true);

            // Evaluate hit against player (respecting crouch/prone smaller vertical profile)
            const px = origin.x + dir.x * dist;
            const py = origin.y + dir.y * dist;
            const pz = origin.z + dir.z * dist;
            const hitRadius = this.activeVehicle ? this.activeVehicle.radius * 0.75 : 0.7;
            const hitVert = this.activeVehicle
              ? 1.2
              : this.stance === 'prone'
                ? 0.48
                : this.stance === 'crouch'
                  ? 0.82
                  : 1.15;
            if (Math.hypot(px - target.x, pz - target.z) < hitRadius && Math.abs(py - target.y) < hitVert) {
              const shotDmg =
                npc.role === 'syndicate_boss'
                  ? 8
                  : isSyndicate || npc.role === 'security'
                    ? 6
                    : 5;
              if (this.activeVehicle) {
                this.damageVehicle(this.activeVehicle, shotDmg, 0.12);
              }
              this.damagePlayer(shotDmg);
              this.spawnSparks(target, 4);
            }
          },
          onNpcMeleeHit: (_npc, damage) => {
            this.sound.playWeapon('fists', 0.8);
            if (this.playerPos.distanceTo(_npc.position) < 2.55) {
              this.damagePlayer(damage);
            }
          },
        }
      );
      hostilesCount = npcRes.hostilesCount;

      this.updateVfx(dt);
      this.updateCamera(dt);
    }

    // Keep dynamic sky dome & directional shadow frustum aligned smoothly
    this.world.updateEnvironment(this.paused ? 0 : dt, this.camera.position, this.playerPos);

    if (this.usePostProcessing && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Emit HUD snapshot at ~15Hz
    this.hudTimer += dt;
    if (this.hudTimer >= 0.066) {
      this.hudTimer = 0;
      this.emitHud(hostilesCount);
    }

    // Pace continuous loop properly on software WebGL
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private emitHud(hostilesCount = 0): void {
    const blips: MinimapBlip[] = [];
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      blips.push({ x: v.position.x, z: v.position.z, kind: 'vehicle', vehicleType: v.type });
    }
    const npcCallouts: HudSnapshot['npcCallouts'] = [];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.state === 'downed') continue;
      const hostile =
        npc.state === 'shoot' || npc.state === 'take_cover' || npc.state === 'flank' || npc.state === 'melee';
      const flee = npc.state === 'flee' || npc.state === 'retreat';
      blips.push({
        x: npc.position.x,
        z: npc.position.z,
        kind: hostile ? 'npc_hostile' : flee ? 'npc_flee' : 'npc_calm',
      });

      if (this.started && npc.calloutTimer > 0 && npc.position.distanceTo(this.playerPos) < 38) {
        _projVec.set(npc.position.x, npc.position.y + 2.45, npc.position.z);
        _projVec.project(this.camera);
        if (_projVec.z < 1) {
          const sx = (_projVec.x * 0.5 + 0.5) * w;
          const sy = (-_projVec.y * 0.5 + 0.5) * h;
          if (sx > 60 && sx < w - 60 && sy > 50 && sy < h - 90) {
            npcCallouts.push({ id: npc.id, text: npc.calloutText, screenX: sx, screenY: sy, hostile });
          }
        }
      }
    }

    const missionBlips =
      this.activeMode === 'side'
        ? this.sideMissions.getMinimapBlips()
        : this.missions.getMinimapBlips();
    for (let i = 0; i < missionBlips.length; i++) {
      blips.push(missionBlips[i]);
    }

    // Project 3D mission target markers into screen space (Side Missions + Story Missions 6/7/8)
    const enemyMarkers: EnemyHudMarker[] = [];
    if (this.started && this.activeMode === 'side') {
      const tracked = this.sideMissions.getTrackedActors();
      for (let i = 0; i < tracked.length; i++) {
        const { npc, label, isFriendly } = tracked[i];
        _projVec.set(npc.position.x, npc.position.y + 2.55, npc.position.z);
        _projVec.project(this.camera);
        if (_projVec.z < 1) {
          const sx = (_projVec.x * 0.5 + 0.5) * w;
          const sy = (-_projVec.y * 0.5 + 0.5) * h;
          if (sx > 24 && sx < w - 24 && sy > 24 && sy < h - 24) {
            enemyMarkers.push({
              id: npc.id,
              label,
              screenX: sx,
              screenY: sy,
              distanceM: Math.round(npc.position.distanceTo(this.playerPos)),
              isFriendly,
            });
          }
        }
      }
    } else if (this.started && this.activeMode === 'story') {
      const targets = this.missions.getTrackedTargets();
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        _projVec.set(t.pos.x, t.pos.y + 2.9, t.pos.z);
        _projVec.project(this.camera);
        if (_projVec.z < 1) {
          const sx = (_projVec.x * 0.5 + 0.5) * w;
          const sy = (-_projVec.y * 0.5 + 0.5) * h;
          if (sx > 24 && sx < w - 24 && sy > 24 && sy < h - 24) {
            enemyMarkers.push({
              id: t.id,
              label: t.label,
              screenX: sx,
              screenY: sy,
              distanceM: Math.round(t.pos.distanceTo(this.playerPos)),
              isFriendly: false,
            });
          }
        }
      }
    }

    const spec = WEAPONS[this.weapon];
    const v = this.activeVehicle;
    const adsWeapon = this.aiming && !v && this.weapon !== 'fists' ? this.weapon : null;

    this.onHudUpdate({
      started: this.started,
      paused: this.paused,
      graphicsQuality: this.graphicsQuality,
      alive: this.alive,
      pointerLocked: this.pointerLocked,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      stamina: Math.round(this.stamina),
      weapon: this.weapon,
      ammo: this.ammoMap[this.weapon],
      magSize: spec.magSize,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - this.reloadTimer / Math.max(0.1, spec.reloadTime) : 0,
      aiming: this.aiming,
      sniperZoom: adsWeapon === 'sniper',
      adsWeapon,
      stance: this.stance,
      activeVehicle: v
        ? {
            type: v.type,
            label: v.label,
            speedKmh: Math.round(Math.abs(v.speed) * 3.6),
            altitudeM: Math.max(0, Math.round(v.position.y)),
            throttlePct: Math.round(Math.abs(v.throttle) * 100),
            hp: Math.round(v.hp),
            maxHp: v.maxHp,
            destroyed: v.destroyed,
          }
        : null,
      nearbyVehicle: this.nearbyVehicle
        ? { type: this.nearbyVehicle.type, label: this.nearbyVehicle.label }
        : null,
      wantedLevel: this.wantedLevel,
      hostilesCount,
      takedowns: this.takedowns,
      cameraMode: this.camMode,
      muted: this.sound.muted,
      hitMarker: this.hitMarker,
      damageFlash: this.damageFlash,
      crosshairSpread: this.aiming ? 0.35 : 0.75 + this.recoilKick * 1.4,
      statusBanner: this.statusBanner,
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      playerYaw: this.camYaw + Math.PI,
      blips,
      npcCallouts,
      enemyMarkers,
      mission: (() => {
        const raw =
          this.activeMode === 'side'
            ? this.sideMissions.getHudState(this.playerPos, this.weapon)
            : this.missions.getHudState(this.playerPos, v);
        const meta = MAIN_MISSIONS[Math.min(this.storyIndex - 1, MAIN_MISSIONS.length - 1)];
        return {
          ...raw,
          mode: 'story' as const,
          campaignTitle: 'Operation: Suncoast Takedown',
          missionIndex: this.storyIndex,
          totalMissions: MAIN_MISSIONS.length,
          title: meta.title,
          stageCompleteSummary:
            raw.status === 'stage_complete' ? meta.summary || raw.stageCompleteSummary : undefined,
          nextMissionTitle: raw.status === 'stage_complete' ? meta.nextTitle : undefined,
          completedMissions: Math.max(this.completedMissions, raw.completedMissions),
        };
      })(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.removeEventListener('wheel', this.boundWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    document.removeEventListener('pointerlockchange', this.boundPointerLock);
    window.removeEventListener('resize', this.boundResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.boundContextRestored);

    this.composer?.dispose();
    this.scene.environment?.dispose();
    this.sound.dispose();
    this.textures.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
