import * as THREE from 'three';
import { HumanoidRig, NpcRole, VehicleEntity, VehicleType, WeaponId } from './types';
import { ProceduralTextureSet } from './textures';

function addContactShadow(parent: THREE.Group, shadowTex: THREE.Texture, w: number, d: number): void {
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.48,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.03;
  parent.add(plane);
}

/**
 * Composite procedural 3D weapons (multi-part receiver, barrel, grip, magazine/stock)
 */
export function buildWeaponModel(weapon: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.35, metalness: 0.85 });
  const darkGrip = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.85, metalness: 0.1 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x8b6747, roughness: 0.72, metalness: 0.1 });

  if (weapon === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.28), gunMetal);
    slide.position.set(0, 0.04, 0.12);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.15, 0.08), darkGrip);
    grip.position.set(0, -0.05, 0.02);
    grip.rotation.x = 0.2;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.08, 8), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.28);
    g.add(slide, grip, barrel);
  } else if (weapon === 'smg') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.42), gunMetal);
    receiver.position.set(0, 0.04, 0.18);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.05, 0.46);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, 0.07), darkGrip);
    mag.position.set(0, -0.1, 0.24);
    mag.rotation.x = -0.16;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.07), darkGrip);
    grip.position.set(0, -0.06, 0.04);
    grip.rotation.x = 0.22;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.2), darkGrip);
    stock.position.set(0, 0.03, -0.09);
    g.add(receiver, barrel, mag, grip, stock);
  } else if (weapon === 'shotgun') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.34), gunMetal);
    receiver.position.set(0, 0.04, 0.16);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.56, 8), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.065, 0.54);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.22), accentMat);
    pump.position.set(0, 0.01, 0.48);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.12, 0.28), accentMat);
    stock.position.set(0, 0.0, -0.12);
    stock.rotation.x = 0.12;
    g.add(receiver, barrel, pump, stock);
  } else if (weapon === 'sniper') {
    const scopeMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.25, metalness: 0.88 });
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x3da5d9, roughness: 0.08, metalness: 0.9 });
    const tacticalMat = new THREE.MeshStandardMaterial({ color: 0x3b473a, roughness: 0.72, metalness: 0.14 });

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.42), gunMetal);
    receiver.position.set(0, 0.04, 0.16);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.78, 8), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, 0.72);
    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.042, 0.09), scopeMat);
    muzzleBrake.position.set(0, 0.06, 1.13);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.13, 0.36), tacticalMat);
    stock.position.set(0, 0.0, -0.18);
    const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.075, 0.34), tacticalMat);
    foregrip.position.set(0, 0.01, 0.42);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.14, 0.09), darkGrip);
    mag.position.set(0, -0.07, 0.2);
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.34, 10), scopeMat);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.14, 0.22);
    const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 10), lensMat);
    scopeLens.rotation.x = Math.PI / 2;
    scopeLens.position.set(0, 0.14, 0.39);
    const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 6), gunMetal);
    boltHandle.rotation.z = Math.PI / 2;
    boltHandle.position.set(0.055, 0.06, 0.06);
    g.add(receiver, barrel, muzzleBrake, stock, foregrip, mag, scopeTube, scopeLens, boltHandle);
  }

  return g;
}

/**
 * Composite 10-part articulated humanoid rig (grounded bottom-center pivot)
 */
export function buildHumanoid(
  options: {
    isPlayer?: boolean;
    role?: NpcRole;
    seed?: number;
    shadowTex: THREE.Texture;
    castShadow: boolean;
  }
): HumanoidRig {
  const { isPlayer = false, role = 'civilian_flee', seed = 0, shadowTex, castShadow } = options;

  const skinTones = [0xe8be9e, 0xd4a17a, 0x9b6b49, 0xf0cbb0, 0x7a4f34];
  const civJackets = [0xc9523e, 0x2f7d6d, 0x456990, 0xd19436, 0x735982, 0x5c7c48];
  const civPants = [0x2a313b, 0x3b4859, 0x544b42, 0x2f363d];

  let jacketHex = 0x1f6aa5;
  let pantsHex = 0x232933;
  let skinHex = skinTones[seed % skinTones.length];
  let hairHex = 0x241d18;
  let hasShades = false;
  let hasCap = false;
  let capHex = 0x20354a;

  if (isPlayer) {
    jacketHex = 0xd96324; // Signature amber-rust street jacket for high visibility
    pantsHex = 0x202730;
    skinHex = 0xe4b592;
    hairHex = 0x1f1916;
    hasShades = true;
  } else if (role === 'security') {
    jacketHex = 0x1d3557;
    pantsHex = 0x162233;
    hasCap = true;
    capHex = 0x142640;
    hasShades = true;
  } else if (role === 'syndicate_guard') {
    jacketHex = 0x261a1d; // Dark charcoal-crimson Syndicate armor
    pantsHex = 0x181a1f;
    hasShades = true;
    hasCap = true;
    capHex = 0x8f1d24;
  } else if (role === 'syndicate_boss') {
    jacketHex = 0x7c1622; // Crimson Syndicate Boss coat
    pantsHex = 0x16181d;
    hasShades = true;
    hasCap = false;
  } else if (role === 'vip_informant') {
    jacketHex = 0x0d9488; // High-contrast teal trench coat for friendly VIP Informant
    pantsHex = 0xd6d3d1;
    skinHex = 0xe8be9e;
    hairHex = 0x1d1a18;
    hasShades = false;
  } else if (role === 'civilian_armed') {
    jacketHex = 0x3a3f47;
    pantsHex = 0x22262b;
    hasShades = true;
  } else if (role === 'civilian_brawler') {
    jacketHex = civJackets[(seed + 2) % civJackets.length];
    pantsHex = civPants[seed % civPants.length];
    hasCap = seed % 2 === 0;
    capHex = 0x8c2f27;
  } else {
    jacketHex = civJackets[seed % civJackets.length];
    pantsHex = civPants[(seed + 1) % civPants.length];
  }

  const jacketMat = new THREE.MeshStandardMaterial({ color: jacketHex, roughness: 0.72, metalness: 0.06 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.85, metalness: 0.02 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.84, metalness: 0.04 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.55, metalness: 0.15 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.65, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.88 });
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0x10141a, roughness: 0.12, metalness: 0.85 });

  const root = new THREE.Group();
  addContactShadow(root, shadowTex, 1.15, 1.15);

  const body = new THREE.Group();
  root.add(body);

  // Pelvis / Belt
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.25), pantsMat);
  pelvis.position.y = 0.86;
  body.add(pelvis);

  // Torso + Undershirt Stripe + Collar
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.58, 0.27), jacketMat);
  torso.position.y = 1.24;
  torso.castShadow = castShadow;
  body.add(torso);

  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.54, 0.285), shirtMat);
  chestStripe.position.set(0, 1.23, 0.005);
  body.add(chestStripe);

  if (role === 'security' || role === 'syndicate_boss') {
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.09, 0.035),
      new THREE.MeshStandardMaterial({
        color: role === 'syndicate_boss' ? 0xf59e0b : 0xe8b948,
        roughness: 0.22,
        metalness: 0.9,
      })
    );
    badge.position.set(-0.14, 1.34, 0.145);
    body.add(badge);
  }
  if (role === 'syndicate_boss') {
    root.scale.setScalar(1.16);
  }

  // Head group
  const head = new THREE.Group();
  head.position.set(0, 1.56, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 8), skinMat);
  neck.position.y = 0.03;
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.31, 0.29), skinMat);
  skull.position.y = 0.2;
  skull.castShadow = castShadow;
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.12, 0.31), hairMat);
  hair.position.set(0, 0.33, -0.01);
  head.add(neck, skull, hair);

  if (hasShades) {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.075, 0.05), shadeMat);
    visor.position.set(0, 0.22, 0.14);
    head.add(visor);
  }
  if (hasCap) {
    const capMat = new THREE.MeshStandardMaterial({ color: capHex, roughness: 0.65 });
    const capCrown = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.32), capMat);
    capCrown.position.set(0, 0.36, 0);
    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.03, 0.18), capMat);
    capBrim.position.set(0, 0.31, 0.19);
    head.add(capCrown, capBrim);
  }
  body.add(head);

  // Articulated Arms (pivoted at shoulder)
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.33, 1.46, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.17), jacketMat);
    sleeve.position.y = -0.16;
    sleeve.castShadow = castShadow;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.14), skinMat);
    forearm.position.y = -0.45;
    arm.add(sleeve, forearm);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  // Weapon mount attached to right hand
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.58, 0.06);
  rightArm.add(weaponMount);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.05, 0.6);
  weaponMount.add(muzzlePoint);

  const weaponMeshes: Partial<Record<WeaponId, THREE.Group>> = {};
  if (isPlayer) {
    (['pistol', 'smg', 'shotgun', 'sniper'] as WeaponId[]).forEach((wid) => {
      const m = buildWeaponModel(wid);
      m.visible = false;
      weaponMount.add(m);
      weaponMeshes[wid] = m;
    });
  } else if (role === 'security' || role === 'civilian_armed') {
    const wid: WeaponId = role === 'security' ? 'smg' : 'pistol';
    const m = buildWeaponModel(wid);
    m.visible = false;
    weaponMount.add(m);
    weaponMeshes[wid] = m;
  } else if (role === 'syndicate_guard' || role === 'syndicate_boss') {
    (['pistol', 'smg', 'shotgun'] as WeaponId[]).forEach((wid) => {
      const m = buildWeaponModel(wid);
      m.visible = false;
      weaponMount.add(m);
      weaponMeshes[wid] = m;
    });
  }

  // Articulated Legs (pivoted at hip)
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.13, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.2), pantsMat);
    thigh.position.y = -0.36;
    thigh.castShadow = castShadow;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.13, 0.29), shoeMat);
    shoe.position.set(0, -0.75, 0.04);
    leg.add(thigh, shoe);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  // Optional floating health bar above NPCs (hidden unless damaged/hostile)
  let healthBarBg: THREE.Mesh | undefined;
  let healthBarFill: THREE.Mesh | undefined;
  if (!isPlayer) {
    healthBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, 0.09),
      new THREE.MeshBasicMaterial({ color: 0x11161d, side: THREE.DoubleSide })
    );
    healthBarBg.position.set(0, 2.25, 0);
    healthBarBg.visible = false;
    root.add(healthBarBg);

    healthBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.71, 0.055),
      new THREE.MeshBasicMaterial({ color: 0xe6493e, side: THREE.DoubleSide })
    );
    healthBarFill.position.set(0, 0, 0.004);
    healthBarBg.add(healthBarFill);
  }

  return {
    root,
    body,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    weaponMeshes,
    muzzlePoint,
    healthBarBg,
    healthBarFill,
  };
}

function createWheel(radius: number, width: number, rimColor = 0xcfd6de): THREE.Group {
  const wheel = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.88, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.25, metalness: 0.85 });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
  tire.rotation.z = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 10), rimMat);
  rim.rotation.z = Math.PI / 2;
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, radius * 1.1, radius * 0.18), rimMat);
  wheel.add(tire, rim, spoke);
  return wheel;
}

/**
 * Build all 5 requested composite vehicle types (3-12 parts each, grounded at y=0, facing +Z)
 */
export function buildVehicle(
  id: string,
  type: VehicleType,
  position: THREE.Vector3,
  yaw: number,
  textures: ProceduralTextureSet,
  castShadow: boolean,
  paintHex?: number
): VehicleEntity {
  const shadowTex = textures.contactShadow;
  const root = new THREE.Group();
  root.position.copy(position);
  root.rotation.y = yaw;

  const wheels: THREE.Object3D[] = [];
  const frontWheels: THREE.Object3D[] = [];
  let handlebars: THREE.Object3D | undefined;
  let propeller: THREE.Object3D | undefined;
  let mainRotor: THREE.Object3D | undefined;
  let tailRotor: THREE.Object3D | undefined;
  let leanGroup: THREE.Object3D | undefined;
  let seatOffset = new THREE.Vector3(0, 0.7, 0);
  let radius = 1.6;
  let height = 1.6;
  let label = 'Vehicle';

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe3eaf2,
    roughness: 0.14,
    metalness: 0.94,
    clearcoat: 0.6,
    envMapIntensity: 1.4,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x262b33,
    roughness: 0.44,
    metalness: 0.74,
    bumpMap: textures.vehicleMetalBump,
    bumpScale: 0.01,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a354d,
    roughness: 0.06,
    metalness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.65,
    transparent: true,
    opacity: 0.74,
  });
  // High-luminance emissive headlights & taillights so UnrealBloomPass creates crisp realistic halos
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfffbe8,
    emissive: 0xffe8a3,
    emissiveIntensity: 2.35,
    roughness: 0.12,
    toneMapped: false,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xe62e2e,
    emissive: 0xff2b2b,
    emissiveIntensity: 1.85,
    roughness: 0.18,
    toneMapped: false,
  });
  const makeMetallicPaint = (hex: number, metal = 0.62, coat = 0.92) =>
    new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.95,
      roughnessMap: textures.vehicleMetalRoughness,
      bumpMap: textures.vehicleMetalBump,
      bumpScale: 0.014,
      metalness: metal,
      clearcoat: coat,
      clearcoatRoughness: 0.11,
      envMapIntensity: 1.32,
    });

  if (type === 'bicycle') {
    label = 'Road Bicycle';
    radius = 1.05;
    height = 1.3;
    seatOffset.set(0, 0.85, -0.15);
    addContactShadow(root, shadowTex, 1.3, 2.2);

    leanGroup = new THREE.Group();
    root.add(leanGroup);

    const frameMat = makeMetallicPaint(paintHex ?? 0x23a67c, 0.65, 0.85);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.9 });

    const makeBikeWheel = (zPos: number) => {
      const wg = new THREE.Group();
      wg.position.set(0, 0.38, zPos);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 20), tireMat);
      torus.rotation.y = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8), chromeMat);
      hub.rotation.z = Math.PI / 2;
      const spokeA = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.68, 0.02), chromeMat);
      const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.68), chromeMat);
      wg.add(torus, hub, spokeA, spokeB);
      return wg;
    };

    const rearW = makeBikeWheel(-0.62);
    const frontW = makeBikeWheel(0.62);
    leanGroup.add(rearW, frontW);
    wheels.push(rearW, frontW);
    frontWheels.push(frontW);

    // Diamond frame tubes
    const downTube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.92, 8), frameMat);
    downTube.position.set(0, 0.58, 0.04);
    downTube.rotation.x = 0.86;
    const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.72, 8), frameMat);
    topTube.position.set(0, 0.83, 0.04);
    topTube.rotation.x = Math.PI / 2;
    const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.64, 8), frameMat);
    seatPost.position.set(0, 0.68, -0.24);
    seatPost.rotation.x = -0.22;
    const chainStay = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.64, 8), frameMat);
    chainStay.position.set(0, 0.42, -0.34);
    chainStay.rotation.x = Math.PI / 2;
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.28), darkMetal);
    saddle.position.set(0, 1.0, -0.3);

    // Fork & handlebars
    const forkGroup = new THREE.Group();
    forkGroup.position.set(0, 0.82, 0.42);
    const forkTube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 8), chromeMat);
    forkTube.position.set(0, -0.18, 0.09);
    forkTube.rotation.x = -0.34;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.58, 8), darkMetal);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.16, -0.02);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 8), headlightMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.12, 0.08);
    forkGroup.add(forkTube, bar, lamp);
    handlebars = forkGroup;

    leanGroup.add(downTube, topTube, seatPost, chainStay, saddle, forkGroup);
  } else if (type === 'motorcycle') {
    label = 'Street Motorcycle';
    radius = 1.25;
    height = 1.35;
    seatOffset.set(0, 0.82, -0.18);
    addContactShadow(root, shadowTex, 1.6, 2.8);

    leanGroup = new THREE.Group();
    root.add(leanGroup);

    const bodyMat = makeMetallicPaint(paintHex ?? 0xd93829, 0.64, 0.95);
    const rearW = createWheel(0.38, 0.24, 0xb8c2cc);
    rearW.position.set(0, 0.38, -0.78);
    const frontW = createWheel(0.38, 0.2, 0xb8c2cc);
    frontW.position.set(0, 0.38, 0.82);
    leanGroup.add(rearW, frontW);
    wheels.push(rearW, frontW);
    frontWheels.push(frontW);

    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.72), darkMetal);
    engine.position.set(0, 0.52, -0.02);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.64), bodyMat);
    tank.position.set(0, 0.86, 0.16);
    tank.rotation.x = -0.15;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.68), darkMetal);
    seat.position.set(0, 0.78, -0.36);
    const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.42), bodyMat);
    tailCowl.position.set(0, 0.84, -0.72);
    tailCowl.rotation.x = 0.28;
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.44), bodyMat);
    fairing.position.set(0, 0.86, 0.64);
    fairing.rotation.x = -0.35;
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.08), glassMat);
    shield.position.set(0, 1.12, 0.64);
    shield.rotation.x = -0.58;

    const exhaustL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.88, 8), chromeMat);
    exhaustL.rotation.x = Math.PI / 2 - 0.16;
    exhaustL.position.set(-0.24, 0.46, -0.52);
    const exhaustR = exhaustL.clone();
    exhaustR.position.x = 0.24;

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), headlightMat);
    lamp.position.set(0, 0.9, 0.88);
    const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.06), tailLightMat);
    tailL.position.set(0, 0.9, -0.94);

    const forkG = new THREE.Group();
    forkG.position.set(0, 0.96, 0.56);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.72, 8), chromeMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.14, -0.05);
    forkG.add(bar);
    handlebars = forkG;

    leanGroup.add(engine, tank, seat, tailCowl, fairing, shield, exhaustL, exhaustR, lamp, tailL, forkG);
  } else if (type === 'car') {
    const isSuv = paintHex === 0x3b6e5c;
    label = isSuv ? 'Coastal SUV' : 'Sport Coupe';
    radius = 2.15;
    height = isSuv ? 1.9 : 1.55;
    seatOffset.set(-0.35, 0.65, -0.1);
    addContactShadow(root, shadowTex, 2.8, 5.2);

    const carPaint = makeMetallicPaint(paintHex ?? 0x2667b8, 0.66, 0.96);

    // Lower chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.64, 4.35), carPaint);
    chassis.position.set(0, 0.68, 0);
    // Front & rear bumpers
    const frontBump = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.28, 0.34), darkMetal);
    frontBump.position.set(0, 0.44, 2.12);
    const rearBump = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.28, 0.3), darkMetal);
    rearBump.position.set(0, 0.44, -2.1);

    // Cabin Greenhouse
    const cabH = isSuv ? 0.72 : 0.54;
    const cabLen = isSuv ? 2.55 : 1.95;
    const cabZ = isSuv ? -0.35 : -0.22;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.74, cabH, cabLen), glassMat);
    cabin.position.set(0, 1.0 + cabH * 0.45, cabZ);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.12, cabLen - 0.16), carPaint);
    roof.position.set(0, 1.0 + cabH * 0.94, cabZ);

    // Grille & Lights
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 0.08), darkMetal);
    grille.position.set(0, 0.66, 2.18);
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), headlightMat);
    hlL.position.set(-0.68, 0.72, 2.18);
    const hlR = hlL.clone();
    hlR.position.x = 0.68;
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.08), tailLightMat);
    tlL.position.set(-0.66, 0.74, -2.18);
    const tlR = tlL.clone();
    tlR.position.x = 0.66;

    root.add(chassis, frontBump, rearBump, cabin, roof, grille, hlL, hlR, tlL, tlR);

    if (!isSuv) {
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.08, 0.28), darkMetal);
      spoiler.position.set(0, 1.15, -1.96);
      const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.14), darkMetal);
      strutL.position.set(-0.62, 1.04, -1.96);
      const strutR = strutL.clone();
      strutR.position.x = 0.62;
      root.add(spoiler, strutL, strutR);
    }

    const wheelCoords: [number, number, boolean][] = [
      [-1.02, 1.38, true],
      [1.02, 1.38, true],
      [-1.02, -1.36, false],
      [1.02, -1.36, false],
    ];
    wheelCoords.forEach(([wx, wz, isFront]) => {
      const w = createWheel(0.42, 0.28, 0xd8dee6);
      w.position.set(wx, 0.42, wz);
      root.add(w);
      wheels.push(w);
      if (isFront) frontWheels.push(w);
    });
  } else if (type === 'plane') {
    label = 'Coastal Stunt Plane';
    radius = 3.2;
    height = 2.6;
    seatOffset.set(0, 1.15, 0.2);
    addContactShadow(root, shadowTex, 8.6, 7.6);

    const fuselageMat = makeMetallicPaint(paintHex ?? 0xf0ece3, 0.36, 0.85);
    const wingAccent = makeMetallicPaint(0xd9432b, 0.42, 0.88);

    // Fuselage body + tapered tail
    const fuseFront = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.24, 3.6), fuselageMat);
    fuseFront.position.set(0, 1.38, 0.7);
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.68, 1.25, 10), wingAccent);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.36, 3.1);
    const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.62, 3.8, 10), fuselageMat);
    tailBoom.rotation.x = Math.PI / 2;
    tailBoom.position.set(0, 1.44, -2.95);

    // Panoramic Cockpit Canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.72, 1.85), glassMat);
    canopy.position.set(0, 2.15, 0.55);

    // High-Lift Main Wings + Wingtips + Struts
    const mainWing = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.18, 1.85), fuselageMat);
    mainWing.position.set(0, 2.48, 0.75);
    const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 1.88), wingAccent);
    tipL.position.set(-5.35, 2.48, 0.75);
    const tipR = tipL.clone();
    tipR.position.x = 5.35;

    const strutL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.35, 6), darkMetal);
    strutL.position.set(-1.65, 1.72, 0.75);
    strutL.rotation.z = -0.82;
    const strutR = strutL.clone();
    strutR.position.x = 1.65;
    strutR.rotation.z = 0.82;

    // Tail Stabilizers
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.13, 0.92), wingAccent);
    hStab.position.set(0, 1.62, -4.45);
    const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.55, 1.15), wingAccent);
    vStab.position.set(0, 2.28, -4.42);

    // Landing Gear Wheels
    const lgL = createWheel(0.36, 0.22, 0xbec7d1);
    lgL.position.set(-1.15, 0.36, 1.35);
    const lgR = createWheel(0.36, 0.22, 0xbec7d1);
    lgR.position.set(1.15, 0.36, 1.35);
    const lgTail = createWheel(0.2, 0.14, 0xbec7d1);
    lgTail.position.set(0, 0.2, -4.4);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.18), darkMetal);
    legL.position.set(-0.85, 0.76, 1.35);
    legL.rotation.z = 0.45;
    const legR = legL.clone();
    legR.position.x = 0.85;
    legR.rotation.z = -0.45;
    wheels.push(lgL, lgR, lgTail);

    // Spinning Nose Propeller
    const propGroup = new THREE.Group();
    propGroup.position.set(0, 1.36, 3.82);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.45, 10), chromeMat);
    spinner.rotation.x = Math.PI / 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.18, 0.05), darkMetal);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.25, 0.05), darkMetal);
    propGroup.add(spinner, blade, blade2);
    propeller = propGroup;

    root.add(
      fuseFront, nose, tailBoom, canopy, mainWing, tipL, tipR,
      strutL, strutR, hStab, vStab, lgL, lgR, lgTail, legL, legR, propGroup
    );
  } else if (type === 'helicopter') {
    label = 'Rescue Helicopter';
    radius = 3.0;
    height = 3.2;
    seatOffset.set(0, 1.15, 0.65);
    addContactShadow(root, shadowTex, 5.2, 8.2);

    const hullMat = makeMetallicPaint(paintHex ?? 0xeb9b23, 0.48, 0.9);
    const stripeMat = makeMetallicPaint(0xf4f6f8, 0.32, 0.8);

    // Main Cabin + Rounded Nose Glass
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.55, 3.45), hullMat);
    cabin.position.set(0, 1.52, 0.35);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.09, 0.28, 3.5), stripeMat);
    stripe.position.set(0, 1.32, 0.35);
    const noseGlass = new THREE.Mesh(new THREE.BoxGeometry(1.88, 1.12, 1.55), glassMat);
    noseGlass.position.set(0, 1.62, 1.95);
    noseGlass.rotation.x = 0.22;
    const turbine = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.56, 2.1), darkMetal);
    turbine.position.set(0, 2.52, 0.15);

    // Tail Boom + Fin
    const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.42, 4.8, 8), hullMat);
    tailBoom.rotation.x = Math.PI / 2;
    tailBoom.position.set(0, 1.88, -3.55);
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.55, 0.86), hullMat);
    tailFin.position.set(0, 2.28, -5.85);
    const tailStab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.1, 0.45), stripeMat);
    tailStab.position.set(0, 1.88, -4.6);

    // Landing Skids
    const skidL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.1, 8), darkMetal);
    skidL.rotation.x = Math.PI / 2;
    skidL.position.set(-1.12, 0.12, 0.55);
    const skidR = skidL.clone();
    skidR.position.x = 1.12;
    [-0.55, 1.35].forEach((sz) => {
      const sL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.9, 6), darkMetal);
      sL.position.set(-0.98, 0.5, sz);
      sL.rotation.z = -0.28;
      const sR = sL.clone();
      sR.position.x = 0.98;
      sR.rotation.z = 0.28;
      root.add(sL, sR);
    });

    // Main 4-Blade Rotor
    const rotorMast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.65, 8), chromeMat);
    rotorMast.position.set(0, 2.95, 0.35);
    const mainR = new THREE.Group();
    mainR.position.set(0, 3.24, 0.35);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 10), darkMetal);
    const bladeA = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.05, 0.26), darkMetal);
    const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 8.8), darkMetal);
    mainR.add(hub, bladeA, bladeB);
    mainRotor = mainR;

    // Tail Rotor
    const tailR = new THREE.Group();
    tailR.position.set(0.22, 2.38, -5.85);
    const tBladeA = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.35, 0.14), darkMetal);
    const tBladeB = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 1.35), darkMetal);
    tailR.add(tBladeA, tBladeB);
    tailRotor = tailR;

    // Blooming nose searchlight & tail beacon on Rescue Helicopter
    const searchLight = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 10), headlightMat);
    searchLight.rotation.x = Math.PI / 2;
    searchLight.position.set(0, 0.86, 2.32);
    const tailBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), tailLightMat);
    tailBeacon.position.set(0, 3.08, -5.85);

    root.add(
      cabin, stripe, noseGlass, turbine, tailBoom, tailFin, tailStab,
      skidL, skidR, rotorMast, mainR, tailR, searchLight, tailBeacon
    );
  }

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.parent !== root) {
      obj.castShadow = castShadow;
      obj.receiveShadow = true;
    } else if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      if (!(m.material as THREE.MeshBasicMaterial).transparent) {
        m.castShadow = castShadow;
        m.receiveShadow = true;
      }
    }
  });

  const maxHp =
    type === 'car'
      ? 180
      : type === 'helicopter'
        ? 150
        : type === 'plane'
          ? 140
          : type === 'motorcycle'
            ? 95
            : 65;

  return {
    id,
    type,
    label,
    mesh: root,
    position: position.clone(),
    velocity: new THREE.Vector3(),
    yaw,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    steerAngle: 0,
    rotorAngle: 0,
    wheelSpin: 0,
    seatOffset,
    radius,
    height,
    wheels,
    frontWheels,
    handlebars,
    propeller,
    mainRotor,
    tailRotor,
    leanGroup,
    grounded: true,
    engineOn: false,
    hp: maxHp,
    maxHp,
    destroyed: false,
    spawnPos: position.clone(),
    spawnYaw: yaw,
    respawnTimer: 0,
    smokeTimer: 0,
  };
}
