import * as THREE from 'three';
import { BoxCollider, CoverNode, GraphicsQuality } from './types';
import { ProceduralTextureSet } from './textures';

export interface WorldData {
  colliders: BoxCollider[];
  coverNodes: CoverNode[];
  patrolPoints: THREE.Vector3[];
  getGroundHeight: (x: number, z: number, currentY?: number) => number;
  resolveCircleCollision: (pos: THREE.Vector3, radius: number, height: number, clampBoundary?: boolean) => boolean;
  hasLineOfSight: (a: THREE.Vector3, b: THREE.Vector3) => boolean;
  worldRadius: number;
  removeCollidersByTag: (tag: string) => void;
  setBlackout: (level: number) => void;
  updateEnvironment: (dt: number, cameraPos: THREE.Vector3, focusPos: THREE.Vector3) => void;
  applyQuality: (quality: GraphicsQuality, isSoftwareGl: boolean) => void;
}

export const WORLD_RADIUS = 290;

/**
 * Smooth open-world terrain elevation:
 * - Flat city & airstrip core inside |x|<120, |z|<120
 * - Gentle rolling coastal hills outside the core
 * - Drops smoothly into coastal beach/ocean beyond ~255m
 */
export function computeTerrainHeight(x: number, z: number): number {
  // Keep downtown & coastal airstrip completely flat at y=0
  if (x > -115 && x < 145 && z > -135 && z < 115) {
    return 0;
  }

  const distFromCore = Math.max(
    0,
    Math.max(Math.abs(x - 15) - 120, Math.abs(z + 10) - 118)
  );
  const blend = THREE.MathUtils.smoothstep(distFromCore, 0, 55);

  // Rolling hills
  const hill =
    Math.sin(x * 0.017) * Math.cos(z * 0.015) * 9.5 +
    Math.sin(x * 0.036 + 1.4) * Math.sin(z * 0.031) * 3.8 +
    6.2;

  let h = blend * Math.max(0, hill);

  // Coastal dropoff around island perimeter
  const radial = Math.hypot(x, z);
  if (radial > 225) {
    const coastT = THREE.MathUtils.smoothstep(radial, 225, 295);
    h = THREE.MathUtils.lerp(h, -4.5, coastT);
  }

  return h;
}

export function buildOpenWorld(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): WorldData {
  const colliders: BoxCollider[] = [];
  const coverNodes: CoverNode[] = [];
  const patrolPoints: THREE.Vector3[] = [];

  // Sky, Light Distant Coastal Fog (near: 180, far: 650) & Dynamic Gradient Sky Dome
  const horizonHex = 0xa8d1ec;
  scene.background = new THREE.Color(horizonHex);
  const fog = new THREE.Fog(horizonHex, 180, 650);
  scene.fog = fog;

  const sunDir = new THREE.Vector3(110, 140, 88).normalize();
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTime: { value: 0 },
      uZenithColor: { value: new THREE.Color(0x2867a8) },
      uMidSkyColor: { value: new THREE.Color(0x6fb2e2) },
      uHorizonColor: { value: new THREE.Color(horizonHex) },
      uSunColor: { value: new THREE.Color(0xfff6dc) },
      uGlowColor: { value: new THREE.Color(0xffc978) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uGlowColor;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, 0.0, 1.0);

        // Multi-stop coastal sky dome gradient
        vec3 col = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.28, elev));
        col = mix(col, uZenithColor, smoothstep(0.22, 0.85, elev));

        // Subtle drifting coastal cirrus wisps
        if (dir.y > 0.05) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.45 + vec2(uTime * 0.008, uTime * 0.004);
          float c1 = vnoise(cloudUv);
          float c2 = vnoise(cloudUv * 2.4 + vec2(4.2, -1.7));
          float clouds = smoothstep(0.54, 0.84, c1 * 0.65 + c2 * 0.35) * smoothstep(0.05, 0.24, dir.y) * 0.24;
          col = mix(col, vec3(0.98, 0.99, 1.0), clouds);
        }

        // Volumetric-style Mie atmospheric sun scattering + bright solar core
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float wideScatter = pow(sunDot, 4.0) * 0.26;
        float midHalo = pow(sunDot, 22.0) * 0.45;
        float solarCore = smoothstep(0.9965, 0.9993, sunDot) * 1.45;

        // Warm horizon atmospheric glow toward sun azimuth
        float horizonBand = pow(1.0 - elev, 4.5) * pow(sunDot, 2.0) * 0.25;
        col += uGlowColor * (wideScatter + horizonBand);
        col += uSunColor * (midHalo + solarCore);

        // Blend below-horizon neatly into coastal haze
        if (dir.y < 0.0) {
          col = mix(uHorizonColor, vec3(0.45, 0.64, 0.76), clamp(-dir.y * 2.5, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(620, 32, 20), skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // 3-Point Coastal Lighting Rig: Crisp Daylight Contrast without Washed-Out Glare
  const hemi = new THREE.HemisphereLight(0xaad9ff, 0x6f614c, 0.72);
  hemi.position.set(0, 140, 0);
  scene.add(hemi);

  const sunOffset = sunDir.clone().multiplyScalar(195);
  const sun = new THREE.DirectionalLight(0xfff0d1, 1.85);
  sun.position.copy(sunOffset);
  sun.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sun.shadow.mapSize.set(2048, 2048);
  }
  const shadowSpan = 105;
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.camera.near = 25;
  sun.shadow.camera.far = 380;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3.2;
  scene.add(sun);
  scene.add(sun.target);

  // Cool coastal rim/fill light from the ocean side for crisp vehicle & character form separation
  const rimLight = new THREE.DirectionalLight(0x9bd2ff, 0.36);
  rimLight.position.set(-120, 65, -90);
  scene.add(rimLight);

  // 1. Sculpted Terrain Mesh (680m x 680m island fading into coastal beach & ocean)
  const terrainGeo = new THREE.PlaneGeometry(680, 680, 92, 92);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color(0x789855);
  const cSand = new THREE.Color(0xe1cda5);
  const cRock = new THREE.Color(0x8c877c);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = computeTerrainHeight(vx, vz);
    posAttr.setY(i, vy);

    if (vy < 0.85 && Math.hypot(vx, vz) > 186) {
      cTmp.copy(cSand);
    } else if (vy > 10.5) {
      cTmp.copy(cGrass).lerp(cRock, THREE.MathUtils.clamp((vy - 10.5) / 8, 0, 0.78));
    } else {
      cTmp.copy(cGrass);
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrain,
    bumpMap: textures.terrainBump,
    bumpScale: 0.14,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 2. Surrounding Coastal Ocean Plane with sky/sun reflections
  const oceanGeo = new THREE.PlaneGeometry(1800, 1800, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x1d6a94,
    roughness: 0.14,
    metalness: 0.38,
    envMapIntensity: 1.35,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.y = -1.6;
  scene.add(ocean);

  // 3. City Concrete Foundation Plaza & Roads (offset +0.03 to +0.06 above y=0 to prevent Z-fighting)
  const plazaMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    bumpMap: textures.sidewalkBump,
    bumpScale: 0.035,
    roughness: 0.88,
    metalness: 0.04,
  });
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(186, 178), plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(-12, 0.03, -8);
  plaza.receiveShadow = true;
  scene.add(plaza);

  const cloneRep = (tex: THREE.CanvasTexture, rx: number, ry: number) => {
    const t = tex.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return t;
  };

  const roadMatNS = new THREE.MeshStandardMaterial({
    map: cloneRep(textures.asphalt, 1, 14),
    roughnessMap: cloneRep(textures.asphaltRoughness, 1, 14),
    bumpMap: cloneRep(textures.asphaltBump, 1, 14),
    bumpScale: 0.04,
    roughness: 1.0,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const roadMatEW = new THREE.MeshStandardMaterial({
    map: cloneRep(textures.asphalt, 1, 14),
    roughnessMap: cloneRep(textures.asphaltRoughness, 1, 14),
    bumpMap: cloneRep(textures.asphaltBump, 1, 14),
    bumpScale: 0.04,
    roughness: 1.0,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // North-South Avenues
  const nsRoadXs = [-76, -34, 8, 50];
  nsRoadXs.forEach((rx) => {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(12, 184), roadMatNS);
    road.rotation.x = -Math.PI / 2;
    road.position.set(rx, 0.055, -8);
    road.receiveShadow = true;
    scene.add(road);
  });

  // East-West Streets
  const ewRoadZs = [-74, -30, 14, 58];
  ewRoadZs.forEach((rz) => {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(12, 194), roadMatEW);
    road.rotation.x = -Math.PI / 2;
    road.rotation.z = Math.PI / 2;
    road.position.set(-10, 0.062, rz);
    road.receiveShadow = true;
    scene.add(road);
  });

  // Populate clean sidewalk patrol waypoints for NPCs
  const sidewalkCoords: [number, number][] = [
    [-25, 4], [-25, -20], [18, 4], [18, -20],
    [-2, 4], [-2, -20], [-25, 24], [18, 24],
    [-44, 4], [-44, -20], [40, 4], [40, -20],
    [-2, 46], [40, 46], [-44, 46], [58, -4],
    [58, 24], [-66, 4], [-66, -20], [18, -42],
  ];
  sidewalkCoords.forEach(([px, pz]) => patrolPoints.push(new THREE.Vector3(px, 0.04, pz)));

  // 4. Coastal Airstrip (East side of downtown, wide & clear for easy plane takeoff!)
  const runwayMat = new THREE.MeshStandardMaterial({
    map: textures.runway,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(24, 210), runwayMat);
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(106, 0.05, -16);
  runway.receiveShadow = true;
  scene.add(runway);

  // Taxiway connecting downtown east avenue to runway
  const taxiMat = new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.88 });
  const taxiway = new THREE.Mesh(new THREE.PlaneGeometry(46, 14), taxiMat);
  taxiway.rotation.x = -Math.PI / 2;
  taxiway.position.set(74, 0.045, 22);
  taxiway.receiveShadow = true;
  scene.add(taxiway);

  // Hangar next to runway (composite corrugated metal structure)
  const hangarGroup = new THREE.Group();
  const hangarMat = new THREE.MeshStandardMaterial({
    map: textures.warehouseMetal,
    bumpMap: textures.warehouseBump,
    bumpScale: 0.05,
    color: 0xaab6c2,
    roughness: 0.46,
    metalness: 0.52,
  });
  const hangarTrimMat = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.4, metalness: 0.28 });
  const hSideL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8.5, 20), hangarMat);
  hSideL.position.set(-10, 4.25, 0);
  const hSideR = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8.5, 20), hangarMat);
  hSideR.position.set(10, 4.25, 0);
  const hBack = new THREE.Mesh(new THREE.BoxGeometry(21.2, 8.5, 1.2), hangarMat);
  hBack.position.set(0, 4.25, -9.4);
  const hRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(10.6, 10.6, 20.4, 14, 1, false, 0, Math.PI),
    hangarMat
  );
  hRoof.rotation.z = Math.PI / 2;
  hRoof.rotation.y = Math.PI / 2;
  hRoof.scale.set(1, 0.36, 1);
  hRoof.position.set(0, 8.4, 0);
  const hStripe = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.9, 0.6), hangarTrimMat);
  hStripe.position.set(0, 8.1, 9.9);
  hangarGroup.add(hSideL, hSideR, hBack, hRoof, hStripe);
  hangarGroup.position.set(76, 0, -56);
  hangarGroup.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = !isSoftwareGl;
      c.receiveShadow = true;
    }
  });
  scene.add(hangarGroup);
  colliders.push({ minX: 65, maxX: 87, minY: 0, maxY: 12, minZ: -66.5, maxZ: -45.5, isBuilding: true });

  // Airfield Control Tower (composite multi-tier structure)
  const towerGroup = new THREE.Group();
  const towerBase = new THREE.Mesh(
    new THREE.BoxGeometry(7, 14, 7),
    new THREE.MeshStandardMaterial({ color: 0xded9cf, roughness: 0.78 })
  );
  towerBase.position.y = 7;
  const towerDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(5.8, 4.8, 3.8, 8),
    new THREE.MeshStandardMaterial({ color: 0x2a4559, roughness: 0.2, metalness: 0.6 })
  );
  towerDeck.position.y = 15.8;
  const towerCap = new THREE.Mesh(
    new THREE.CylinderGeometry(6.2, 6.2, 0.9, 8),
    new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.5, metalness: 0.25 })
  );
  towerCap.position.y = 18.1;
  const towerAnt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.22, 6, 6),
    new THREE.MeshStandardMaterial({ color: 0xc8d0d8, roughness: 0.3, metalness: 0.8 })
  );
  towerAnt.position.y = 21.4;
  towerGroup.add(towerBase, towerDeck, towerCap, towerAnt);
  towerGroup.position.set(78, 0, -26);
  towerGroup.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = !isSoftwareGl;
      c.receiveShadow = true;
    }
  });
  scene.add(towerGroup);
  colliders.push({ minX: 74, maxX: 82, minY: 0, maxY: 22, minZ: -30, maxZ: -22, isBuilding: true });

  // 5. Downtown Helipad (Right near spawn so the Helicopter is visible immediately!)
  const helipadBase = new THREE.Mesh(
    new THREE.CylinderGeometry(9.5, 10.2, 0.35, 24),
    new THREE.MeshStandardMaterial({ color: 0x4b535e, roughness: 0.85, metalness: 0.1 })
  );
  helipadBase.position.set(29, 0.18, -8);
  helipadBase.receiveShadow = true;
  scene.add(helipadBase);

  const helipadTop = new THREE.Mesh(
    new THREE.CircleGeometry(9.1, 24),
    new THREE.MeshStandardMaterial({
      map: textures.helipad,
      roughness: 0.82,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  helipadTop.rotation.x = -Math.PI / 2;
  helipadTop.position.set(29, 0.37, -8);
  helipadTop.receiveShadow = true;
  scene.add(helipadTop);

  // 6. Composite City Buildings (varied heights, rooftop parapets, HVAC units, street awnings)
  // Carefully leave central plaza around (-13, -8) and helipad (29, -8) open!
  interface BuildingSpec {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    facadeIdx: number;
    accentColor: number;
  }

  const buildings: BuildingSpec[] = [
    // North blocks
    { x: -55, z: -52, w: 22, d: 22, h: 22, facadeIdx: 0, accentColor: 0xc75b39 },
    { x: -13, z: -52, w: 24, d: 22, h: 30, facadeIdx: 1, accentColor: 0x2d6a8e },
    { x: 29, z: -52, w: 22, d: 22, h: 18, facadeIdx: 2, accentColor: 0xd18a32 },
    // West flank of central square
    { x: -55, z: -8, w: 22, d: 24, h: 26, facadeIdx: 3, accentColor: 0x3b7a68 },
    // South blocks
    { x: -55, z: 36, w: 22, d: 22, h: 16, facadeIdx: 2, accentColor: 0xb8523d },
    { x: -13, z: 36, w: 22, d: 22, h: 20, facadeIdx: 0, accentColor: 0x2e6685 },
    { x: 29, z: 36, w: 22, d: 22, h: 24, facadeIdx: 1, accentColor: 0x4b745a },
    // Far north & far west skyline
    { x: -95, z: -52, w: 18, d: 20, h: 15, facadeIdx: 0, accentColor: 0xc26e38 },
    { x: -95, z: -8, w: 18, d: 22, h: 19, facadeIdx: 1, accentColor: 0x355c7d },
    { x: -95, z: 36, w: 18, d: 20, h: 14, facadeIdx: 2, accentColor: 0x5c8068 },
    { x: -55, z: -96, w: 20, d: 18, h: 17, facadeIdx: 3, accentColor: 0x3d6e8f },
    { x: -13, z: -96, w: 22, d: 18, h: 24, facadeIdx: 0, accentColor: 0xc45e3c },
    { x: 29, z: -96, w: 20, d: 18, h: 16, facadeIdx: 2, accentColor: 0xd4943a },
    // Offshore Coastal Syndicate Tower (300m SE of tallest downtown skyscraper helipad for Rooftop Sniping Drop)
    { x: 187, z: 172, w: 20, d: 20, h: 34, facadeIdx: 1, accentColor: 0xb91c1c },
  ];

  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofConcrete,
    roughness: 0.88,
    metalness: 0.08,
  });
  const hvacMat = new THREE.MeshStandardMaterial({ color: 0x8e969e, roughness: 0.48, metalness: 0.58 });
  const lobbyMat = new THREE.MeshStandardMaterial({
    color: 0x223647,
    roughness: 0.16,
    metalness: 0.62,
    envMapIntensity: 1.3,
  });

  const buildingWallMats: THREE.MeshStandardMaterial[] = [];

  buildings.forEach((b) => {
    const group = new THREE.Group();
    const pbr = textures.facadePbr[b.facadeIdx % textures.facadePbr.length];
    const rx = Math.max(1, Math.round(b.w / 11));
    const ry = Math.max(1, Math.round(b.h / 14));

    const wallMat = new THREE.MeshStandardMaterial({
      map: cloneRep(pbr.map, rx, ry),
      roughnessMap: cloneRep(pbr.roughnessMap, rx, ry),
      bumpMap: cloneRep(pbr.bumpMap, rx, ry),
      bumpScale: 0.045,
      emissiveMap: cloneRep(pbr.emissiveMap, rx, ry),
      emissive: new THREE.Color(0xffe6b3),
      emissiveIntensity: 0.34,
      roughness: 1.0,
      metalness: 0.26,
      envMapIntensity: 1.25,
    });
    buildingWallMats.push(wallMat);
    const trimMat = new THREE.MeshStandardMaterial({
      color: b.accentColor,
      roughness: 0.42,
      metalness: 0.22,
    });

    // 1. Primary tower body
    const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
    body.position.y = b.h * 0.5;
    body.castShadow = !isSoftwareGl;
    body.receiveShadow = true;
    group.add(body);

    // 2. Ground-floor storefront podium
    const podium = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 3.6, b.d + 0.5), lobbyMat);
    podium.position.y = 1.8;
    group.add(podium);

    // 3. Colored architectural canopy awning
    const awning = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.4, 0.45, b.d + 1.4), trimMat);
    awning.position.y = 3.8;
    group.add(awning);

    // 4. Flat Landable Roof Deck & Parapet
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, 0.9, b.d + 0.6), roofMat);
    parapet.position.y = b.h + 0.45;
    parapet.receiveShadow = true;
    group.add(parapet);

    // 5. Compact corner mechanical HVAC (keeps central roof deck open for helicopter/plane landings)
    const hvac = new THREE.Mesh(
      new THREE.BoxGeometry(b.w * 0.22, 1.8, b.d * 0.2),
      hvacMat
    );
    hvac.position.set(b.w * 0.34, b.h + 1.8, -b.d * 0.34);
    group.add(hvac);

    // Add rooftop helipad markings on prominent downtown towers & coastal tower foundation
    if ((b.x === -13 && b.z === -52) || (b.x === 29 && b.z === 36) || (b.x === 187 && b.z === 172)) {
      const roofPad = new THREE.Mesh(
        new THREE.CircleGeometry(Math.min(b.w, b.d) * 0.34, 24),
        new THREE.MeshStandardMaterial({
          map: textures.helipad,
          roughness: 0.82,
          metalness: 0.08,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      roofPad.rotation.x = -Math.PI / 2;
      roofPad.position.set(-b.w * 0.06, b.h + 0.92, b.d * 0.06);
      roofPad.receiveShadow = true;
      group.add(roofPad);
    }
    if (b.x === 187 && b.z === 172) {
      const pierBase = new THREE.Mesh(new THREE.BoxGeometry(b.w + 6, 7, b.d + 6), roofMat);
      pierBase.position.y = -3.4;
      group.add(pierBase);
    }

    group.position.set(b.x, 0, b.z);
    scene.add(group);

    colliders.push({
      minX: b.x - b.w * 0.5 - 0.3,
      maxX: b.x + b.w * 0.5 + 0.3,
      minY: 0,
      maxY: b.h + 0.9,
      minZ: b.z - b.d * 0.5 - 0.3,
      maxZ: b.z + b.d * 0.5 + 0.3,
      isBuilding: true,
    });

    // Generate 4 tactical cover nodes around the corners of this building for human NPC AI
    const cx = b.w * 0.5 + 1.5;
    const cz = b.d * 0.5 + 1.5;
    coverNodes.push(
      { x: b.x - cx, z: b.z - cz + 2, normalX: -1, normalZ: 0, occupiedBy: null },
      { x: b.x + cx, z: b.z + cz - 2, normalX: 1, normalZ: 0, occupiedBy: null },
      { x: b.x - cx + 2, z: b.z + cz, normalX: 0, normalZ: 1, occupiedBy: null },
      { x: b.x + cx - 2, z: b.z - cz, normalX: 0, normalZ: -1, occupiedBy: null }
    );
  });

  // 7. Central Park Low Stone Planters & Cover Walls (gives urban cover in the central plaza!)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xbcb6aa, roughness: 0.85 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x7e878f, roughness: 0.6 });
  const coverWalls: [number, number, number, number][] = [
    [-19, -15, 6.5, 1.1],
    [-6, -15, 6.5, 1.1],
    [-19, 1, 6.5, 1.1],
    [-6, 1, 6.5, 1.1],
    [18, 22, 1.1, 6.0],
    [-42, 22, 6.0, 1.1],
    // Coastal Warehouse yard cargo barricades for Highway Ambush cover fire
    [66, -40, 4.4, 1.5],
    [76, -39, 4.8, 1.5],
    [85, -43, 1.5, 4.6],
  ];
  coverWalls.forEach(([wx, wz, ww, wd]) => {
    const wg = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(ww, 1.15, wd), wallMat);
    base.position.y = 0.575;
    base.castShadow = !isSoftwareGl;
    base.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.16, 0.14, wd + 0.16), capMat);
    cap.position.y = 1.2;
    wg.add(base, cap);
    wg.position.set(wx, 0.03, wz);
    scene.add(wg);

    colliders.push({
      minX: wx - ww * 0.5,
      maxX: wx + ww * 0.5,
      minY: 0,
      maxY: 1.35,
      minZ: wz - wd * 0.5,
      maxZ: wz + wd * 0.5,
    });
    coverNodes.push(
      { x: wx, z: wz + wd * 0.5 + 1.0, normalX: 0, normalZ: 1, occupiedBy: null },
      { x: wx, z: wz - wd * 0.5 - 1.0, normalX: 0, normalZ: -1, occupiedBy: null }
    );
  });

  // 7b. Coastal Syndicate Warehouse & Shipping Yard (South Coast at x=28, z=88 — Mission 3 Ambush Arena)
  const whGroup = new THREE.Group();
  const whWallMat = new THREE.MeshStandardMaterial({
    map: textures.warehouseMetal,
    bumpMap: textures.warehouseBump,
    bumpScale: 0.06,
    color: 0x9aa6b4,
    roughness: 0.52,
    metalness: 0.48,
  });
  const whRoofMat = new THREE.MeshStandardMaterial({ map: textures.roofConcrete, color: 0x848d98, roughness: 0.72, metalness: 0.35 });
  const whAccentMat = new THREE.MeshStandardMaterial({ color: 0xc94a34, roughness: 0.5, metalness: 0.2 });
  const whBody = new THREE.Mesh(new THREE.BoxGeometry(24, 8.5, 14), whWallMat);
  whBody.position.y = 4.25;
  whBody.castShadow = !isSoftwareGl;
  whBody.receiveShadow = true;
  const whRoof = new THREE.Mesh(new THREE.BoxGeometry(25, 0.8, 15), whRoofMat);
  whRoof.position.y = 8.9;
  whRoof.receiveShadow = true;
  const whStripe = new THREE.Mesh(new THREE.BoxGeometry(24.2, 1.1, 14.2), whAccentMat);
  whStripe.position.y = 7.4;
  const whBayDoor = new THREE.Mesh(
    new THREE.BoxGeometry(8, 5.2, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.6, metalness: 0.5 })
  );
  whBayDoor.position.set(0, 2.6, -7.05);
  whGroup.add(whBody, whRoof, whStripe, whBayDoor);
  whGroup.position.set(28, 0, 92);
  scene.add(whGroup);
  colliders.push({ minX: 15.8, maxX: 40.2, minY: 0, maxY: 9.3, minZ: 84.8, maxZ: 99.2, isBuilding: true });

  // Shipping containers & crates in front of Coastal Warehouse (provide realistic crouch/cover shootout lanes)
  const crateColors = [0x9e3b2e, 0x2c5c7a, 0x456b53, 0xb37b2c];
  const whCrates: [number, number, number, number, number][] = [
    [16, 76, 5.8, 2.4, 2.4],
    [26, 72, 4.6, 1.35, 1.8],
    [37, 75, 5.8, 2.4, 2.4],
    [22, 80, 3.6, 1.35, 1.6],
    [34, 81, 3.6, 1.35, 1.6],
  ];
  whCrates.forEach(([cx, cz, cw, ch, cd], idx) => {
    const cMat = new THREE.MeshStandardMaterial({
      color: crateColors[idx % crateColors.length],
      roughness: 0.65,
      metalness: 0.25,
    });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), cMat);
    crate.position.set(cx, ch * 0.5, cz);
    crate.castShadow = !isSoftwareGl;
    crate.receiveShadow = true;
    scene.add(crate);
    colliders.push({
      minX: cx - cw * 0.5,
      maxX: cx + cw * 0.5,
      minY: 0,
      maxY: ch,
      minZ: cz - cd * 0.5,
      maxZ: cz + cd * 0.5,
    });
    coverNodes.push(
      { x: cx, z: cz + cd * 0.5 + 1.0, normalX: 0, normalZ: 1, occupiedBy: null },
      { x: cx, z: cz - cd * 0.5 - 1.0, normalX: 0, normalZ: -1, occupiedBy: null }
    );
  });

  // 8. Stunt Ramps for Bikes / Motorcycles / Cars
  const rampMat = new THREE.MeshStandardMaterial({ color: 0xd9822b, roughness: 0.65, metalness: 0.15 });
  const addRamp = (rx: number, rz: number, w: number, len: number, h: number, dir: 'z-' | 'z+') => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(len, 0);
    shape.lineTo(len, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    geo.translate(-len / 2, 0, -w / 2);
    const mesh = new THREE.Mesh(geo, rampMat);
    mesh.rotation.y = dir === 'z-' ? Math.PI / 2 : -Math.PI / 2;
    mesh.position.set(rx, 0.04, rz);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    scene.add(mesh);
    colliders.push({
      minX: rx - w * 0.5,
      maxX: rx + w * 0.5,
      minY: 0,
      maxY: h,
      minZ: rz - len * 0.5,
      maxZ: rz + len * 0.5,
      isRamp: true,
      rampDir: dir,
      rampHeight: h,
    });
  };
  addRamp(50, 32, 6, 10, 2.6, 'z-');
  addRamp(-34, -48, 6, 10, 2.4, 'z+');

  // 9. Instanced Trees (composite 2-layer InstancedMesh: trunks + layered foliage crowns, zero draw-call bloat!)
  const treePositions: { x: number; z: number; y: number; scale: number }[] = [];
  // Park & boulevard trees
  const boulevardSpots: [number, number][] = [
    [-24, -18], [-24, 4], [-2, -18], [-2, 4],
    [16, -22], [16, 4], [42, -22], [42, 4],
    [-42, -22], [-42, 4], [-68, -22], [-68, 4],
    [-24, 24], [-2, 24], [16, 24], [42, 24],
    [-24, -40], [-2, -40], [16, -40], [42, -40],
  ];
  boulevardSpots.forEach(([tx, tz]) => {
    treePositions.push({ x: tx, z: tz, y: 0.03, scale: 0.9 + ((Math.abs(tx * 7 + tz) % 5) * 0.06) });
  });

  // Outer hillside & coastal grove trees (120 trees)
  for (let i = 0; i < 130; i++) {
    const angle = (i / 130) * Math.PI * 2 + (i % 7) * 0.13;
    const dist = 138 + ((i * 37) % 92);
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    // Keep clear of runway approach
    if (tx > 86 && tx < 130 && tz > -165 && tz < 130) continue;
    const ty = computeTerrainHeight(tx, tz);
    if (ty < 0.8) continue;
    treePositions.push({ x: tx, z: tz, y: ty, scale: 0.85 + ((i * 19) % 35) * 0.014 });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.44, 4.2, 7);
  trunkGeo.translate(0, 2.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4e38, roughness: 0.92 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  trunkInst.castShadow = !isSoftwareGl;

  const crown1Geo = new THREE.DodecahedronGeometry(2.3, 1);
  crown1Geo.translate(0, 5.1, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  const crown1Inst = new THREE.InstancedMesh(crown1Geo, crownMat, treePositions.length);
  crown1Inst.castShadow = !isSoftwareGl;

  const crown2Geo = new THREE.DodecahedronGeometry(1.55, 1);
  crown2Geo.translate(0.5, 6.7, -0.3);
  const crown2Inst = new THREE.InstancedMesh(crown2Geo, crownMat, treePositions.length);

  const dummy = new THREE.Object3D();
  const leafColor = new THREE.Color();

  treePositions.forEach((tp, idx) => {
    dummy.position.set(tp.x, tp.y, tp.z);
    dummy.rotation.set(0, (idx * 1.7) % (Math.PI * 2), 0);
    dummy.scale.setScalar(tp.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    crown1Inst.setMatrixAt(idx, dummy.matrix);
    crown2Inst.setMatrixAt(idx, dummy.matrix);

    leafColor.setHSL(0.27 + ((idx % 7) - 3) * 0.012, 0.42, 0.34 + (idx % 4) * 0.03);
    crown1Inst.setColorAt(idx, leafColor);
    leafColor.offsetHSL(0.01, 0.04, 0.05);
    crown2Inst.setColorAt(idx, leafColor);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crown1Inst.instanceMatrix.needsUpdate = true;
  crown2Inst.instanceMatrix.needsUpdate = true;
  if (crown1Inst.instanceColor) crown1Inst.instanceColor.needsUpdate = true;
  if (crown2Inst.instanceColor) crown2Inst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crown1Inst.computeBoundingSphere();
  crown2Inst.computeBoundingSphere();
  scene.add(trunkInst, crown1Inst, crown2Inst);

  // 10. Instanced Streetlights along Avenues
  const lampSpots: [number, number][] = [];
  [-27, 15, 43, -69].forEach((lx) => {
    [-64, -20, 24, 48].forEach((lz) => {
      lampSpots.push([lx, lz]);
    });
  });
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.6, 6);
  poleGeo.translate(0, 3.3, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.4, metalness: 0.75 });
  const lampHeadGeo = new THREE.BoxGeometry(0.9, 0.22, 0.42);
  lampHeadGeo.translate(0.4, 6.55, 0);
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: 0xffd98a,
    emissiveIntensity: 1.35,
    roughness: 0.25,
  });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampSpots.length);
  const headInst = new THREE.InstancedMesh(lampHeadGeo, lampHeadMat, lampSpots.length);
  lampSpots.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 0.04, lz);
    dummy.rotation.set(0, lx > 0 ? Math.PI : 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    headInst.setMatrixAt(i, dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  headInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  headInst.computeBoundingSphere();
  scene.add(poleInst, headInst);

  // 11. Instanced Coastal Rocks along perimeter cliffs
  const rockCount = 55;
  const rockGeo = new THREE.DodecahedronGeometry(3.2, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const rCol = new THREE.Color();
  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * Math.PI * 2;
    const r = 215 + ((i * 23) % 45);
    const rx = Math.cos(a) * r;
    const rz = Math.sin(a) * r;
    const ry = computeTerrainHeight(rx, rz);
    dummy.position.set(rx, ry + 0.6, rz);
    dummy.rotation.set(i * 0.4, i * 1.1, i * 0.3);
    dummy.scale.set(1.2 + (i % 3) * 0.5, 0.7 + (i % 4) * 0.25, 1.1 + (i % 5) * 0.35);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    rCol.setHSL(0.08, 0.08, 0.42 + (i % 4) * 0.04);
    rockInst.setColorAt(i, rCol);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  scene.add(rockInst);

  // Surface height including terrain, helipad, stunt ramps, and landable building roofs
  const getGroundHeight = (x: number, z: number, currentY?: number): number => {
    let h = computeTerrainHeight(x, z);
    // Ground-level Helipad deck
    const hd = Math.hypot(x - 29, z + 8);
    if (hd < 9.5) {
      h = Math.max(h, 0.37);
    }
    // Stunt ramps & landable building roofs / walls
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      if (c.isRamp) {
        const len = c.maxZ - c.minZ;
        const t = c.rampDir === 'z-'
          ? (c.maxZ - z) / len
          : (z - c.minZ) / len;
        h = Math.max(h, 0.04 + THREE.MathUtils.clamp(t, 0, 1) * (c.rampHeight || 2.5));
      } else if (currentY !== undefined && currentY >= c.maxY - 1.35) {
        // Entity is above or touching the roof deck -> allow landing & walking on top!
        h = Math.max(h, c.maxY);
      }
    }
    return h;
  };

  // Circle vs AABB collision resolution for players, NPCs, and vehicles
  const resolveCircleCollision = (
    pos: THREE.Vector3,
    radius: number,
    height: number,
    clampBoundary = true
  ): boolean => {
    let hit = false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.isRamp) continue;
      // Allow standing/landing cleanly on top of roofs without horizontal push-out
      if (pos.y >= c.maxY - 0.65 || pos.y + height < c.minY + 0.1) continue;

      const closestX = THREE.MathUtils.clamp(pos.x, c.minX, c.maxX);
      const closestZ = THREE.MathUtils.clamp(pos.z, c.minZ, c.maxZ);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hit = true;
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.z += (dz / dist) * overlap;
        } else {
          // Center inside box: push out nearest edge
          const penLeft = Math.abs(pos.x - c.minX);
          const penRight = Math.abs(c.maxX - pos.x);
          const penTop = Math.abs(pos.z - c.minZ);
          const penBot = Math.abs(c.maxZ - pos.z);
          const minPen = Math.min(penLeft, penRight, penTop, penBot);
          if (minPen === penLeft) pos.x = c.minX - radius;
          else if (minPen === penRight) pos.x = c.maxX + radius;
          else if (minPen === penTop) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }

    // Keep ground entities inside coastal boundary
    if (clampBoundary) {
      const radial = Math.hypot(pos.x, pos.z);
      if (radial > WORLD_RADIUS) {
        const s = WORLD_RADIUS / radial;
        pos.x *= s;
        pos.z *= s;
        hit = true;
      }
    }
    return hit;
  };

  // Segment vs AABB line-of-sight test for bullets & NPC vision
  const hasLineOfSight = (a: THREE.Vector3, b: THREE.Vector3): boolean => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.isRamp) continue;
      let tmin = 0;
      let tmax = 1;

      const axes: [number, number, number, number][] = [
        [a.x, dx, c.minX, c.maxX],
        [a.y, dy, c.minY, c.maxY],
        [a.z, dz, c.minZ, c.maxZ],
      ];
      let hit = true;
      for (let k = 0; k < 3; k++) {
        const [orig, dir, mn, mx] = axes[k];
        if (Math.abs(dir) < 1e-6) {
          if (orig < mn || orig > mx) {
            hit = false;
            break;
          }
        } else {
          const invD = 1 / dir;
          let t1 = (mn - orig) * invD;
          let t2 = (mx - orig) * invD;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
          }
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
          if (tmin > tmax) {
            hit = false;
            break;
          }
        }
      }
      if (hit && tmin > 0.01 && tmin < 0.99) {
        return false;
      }
    }
    return true;
  };

  const updateEnvironment = (dt: number, cameraPos: THREE.Vector3, focusPos: THREE.Vector3): void => {
    skyMat.uniforms.uTime.value += dt;
    skyDome.position.copy(cameraPos);

    // Keep shadow frustum smoothly anchored around player on a 4m texel-snapped grid (reduces shimmer!)
    if (sun.castShadow) {
      const snapX = Math.round(focusPos.x / 4) * 4;
      const snapZ = Math.round(focusPos.z / 4) * 4;
      sun.target.position.set(snapX, 0, snapZ);
      sun.position.set(snapX + sunOffset.x, sunOffset.y, snapZ + sunOffset.z);
    }
  };

  const applyQuality = (quality: GraphicsQuality, softwareGl: boolean): void => {
    const allowShadows = !softwareGl && quality !== 'low';
    sun.castShadow = allowShadows;
    if (allowShadows) {
      const sz = quality === 'high' ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== sz) {
        sun.shadow.mapSize.set(sz, sz);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      const span = quality === 'high' ? 110 : 88;
      sun.shadow.camera.left = -span;
      sun.shadow.camera.right = span;
      sun.shadow.camera.top = span;
      sun.shadow.camera.bottom = -span;
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.radius = quality === 'high' ? 3.4 : 2.2;
    }
    fog.near = quality === 'low' ? 160 : 180;
    fog.far = quality === 'low' ? 560 : 650;
    rimLight.intensity = quality === 'low' ? 0.22 : quality === 'medium' ? 0.34 : 0.4;
  };

  const dayZenith = new THREE.Color(0x2867a8);
  const dayMid = new THREE.Color(0x6fb2e2);
  const dayHorizon = new THREE.Color(horizonHex);
  const nightZenith = new THREE.Color(0x040712);
  const nightMid = new THREE.Color(0x0a1326);
  const nightHorizon = new THREE.Color(0x101c33);

  const setBlackout = (level: number): void => {
    const t = THREE.MathUtils.clamp(level, 0, 1);
    skyMat.uniforms.uZenithColor.value.copy(dayZenith).lerp(nightZenith, t);
    skyMat.uniforms.uMidSkyColor.value.copy(dayMid).lerp(nightMid, t);
    skyMat.uniforms.uHorizonColor.value.copy(dayHorizon).lerp(nightHorizon, t);
    (scene.background as THREE.Color).copy(dayHorizon).lerp(nightHorizon, t);
    fog.color.copy(dayHorizon).lerp(nightHorizon, t);

    sun.intensity = THREE.MathUtils.lerp(1.85, 0.28, t);
    hemi.intensity = THREE.MathUtils.lerp(0.72, 0.22, t);
    rimLight.intensity = THREE.MathUtils.lerp(0.36, 0.14, t);

    // Kill city power: building window lights & streetlights fade out to total blackout
    const powerRatio = t >= 0.99 ? 0 : Math.max(0.08, 1 - t * 0.85);
    for (let i = 0; i < buildingWallMats.length; i++) {
      buildingWallMats[i].emissiveIntensity = 0.34 * powerRatio;
    }
    lampHeadMat.emissiveIntensity = 1.35 * powerRatio;
  };

  const removeCollidersByTag = (tag: string): void => {
    for (let i = colliders.length - 1; i >= 0; i--) {
      if (colliders[i].tag === tag) {
        colliders.splice(i, 1);
      }
    }
  };

  return {
    colliders,
    coverNodes,
    patrolPoints,
    getGroundHeight,
    resolveCircleCollision,
    hasLineOfSight,
    worldRadius: WORLD_RADIUS,
    removeCollidersByTag,
    setBlackout,
    updateEnvironment,
    applyQuality,
  };
}
