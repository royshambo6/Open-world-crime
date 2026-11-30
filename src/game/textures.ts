import * as THREE from 'three';

export interface FacadePbrSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

export interface ProceduralTextureSet {
  asphalt: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  runway: THREE.CanvasTexture;
  terrain: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  sidewalkBump: THREE.CanvasTexture;
  roofConcrete: THREE.CanvasTexture;
  warehouseMetal: THREE.CanvasTexture;
  warehouseBump: THREE.CanvasTexture;
  vehicleMetalRoughness: THREE.CanvasTexture;
  vehicleMetalBump: THREE.CanvasTexture;
  facades: THREE.CanvasTexture[];
  facadePbr: FacadePbrSet[];
  helipad: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  skidMark: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function hash2d(x: number, y: number, seed: number): number {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function finishTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  const all: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    all.push(t);
    return t;
  };

  // 1. Detailed Asphalt Road PBR Set (Albedo + Roughness + Bump)
  const [asphC, asph] = makeCanvas(512, 512);
  const [asphRC, asphR] = makeCanvas(256, 256);
  const [asphBC, asphB] = makeCanvas(256, 256);

  asph.fillStyle = '#2d3239';
  asph.fillRect(0, 0, 512, 512);
  asphR.fillStyle = '#d4d4d4';
  asphR.fillRect(0, 0, 256, 256);
  asphB.fillStyle = '#808080';
  asphB.fillRect(0, 0, 256, 256);

  // Subtle polished tire wear lanes
  const laneGradL = asph.createLinearGradient(72, 0, 185, 0);
  laneGradL.addColorStop(0, 'rgba(18,20,24,0)');
  laneGradL.addColorStop(0.5, 'rgba(18,20,24,0.22)');
  laneGradL.addColorStop(1, 'rgba(18,20,24,0)');
  asph.fillStyle = laneGradL;
  asph.fillRect(72, 0, 113, 512);
  const laneGradR = asph.createLinearGradient(327, 0, 440, 0);
  laneGradR.addColorStop(0, 'rgba(18,20,24,0)');
  laneGradR.addColorStop(0.5, 'rgba(18,20,24,0.22)');
  laneGradR.addColorStop(1, 'rgba(18,20,24,0)');
  asph.fillStyle = laneGradR;
  asph.fillRect(327, 0, 113, 512);

  // Lower roughness along wheel tracks for subtle sun specular sheen
  asphR.fillStyle = '#9a9a9a';
  asphR.fillRect(46, 0, 44, 256);
  asphR.fillRect(166, 0, 44, 256);

  // Fine mineral aggregate & tar micro-grain
  for (let i = 0; i < 14000; i++) {
    const x = (i * 113 + (i >> 3) * 19) % 512;
    const y = (i * 227 + (i >> 4) * 31) % 512;
    const v = 34 + ((i * 29) % 34);
    asph.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    asph.fillRect(x, y, 2, 2);
    if ((i & 3) === 0) {
      const bv = 92 + ((i * 17) % 80);
      asphB.fillStyle = `rgb(${bv},${bv},${bv})`;
      asphB.fillRect(x >> 1, y >> 1, 2, 2);
    }
  }

  // Subtle tar expansion cracks
  asph.strokeStyle = 'rgba(18,20,24,0.45)';
  asph.lineWidth = 1.5;
  for (let c = 0; c < 6; c++) {
    const sy = 40 + c * 82;
    asph.beginPath();
    asph.moveTo(28, sy);
    asph.lineTo(140, sy + ((c % 2) * 12 - 6));
    asph.lineTo(240, sy + ((c % 3) * 8 - 8));
    asph.stroke();
  }

  // Crisp weathered edge lines + golden dashed divider + reflective cats-eye studs
  asph.fillStyle = '#e0e6ee';
  asph.fillRect(18, 0, 9, 512);
  asph.fillRect(485, 0, 9, 512);
  asph.fillStyle = '#ebb946';
  for (let y = 18; y < 512; y += 96) {
    asph.fillRect(250, y, 12, 54);
    // Subtle paint wear scuffs
    asph.fillStyle = 'rgba(45,50,57,0.22)';
    asph.fillRect(250, y + 18, 12, 4);
    asph.fillStyle = '#ebb946';
  }
  asphR.fillStyle = '#e8e8e8';
  asphR.fillRect(9, 0, 5, 256);
  asphR.fillRect(242, 0, 5, 256);

  const asphalt = track(finishTexture(asphC, maxAniso, 1, 1, true));
  const asphaltRoughness = track(finishTexture(asphRC, maxAniso, 1, 1, false));
  const asphaltBump = track(finishTexture(asphBC, maxAniso, 1, 1, false));

  // 2. Runway Tarmac Texture (with tire touchdown marks & crisp chevron/center lines)
  const [runC, run] = makeCanvas(256, 512);
  run.fillStyle = '#262b31';
  run.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 6500; i++) {
    const x = (i * 61) % 256;
    const y = (i * 193) % 512;
    const v = 30 + ((i * 17) % 28);
    run.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    run.fillRect(x, y, 2, 2);
  }
  // Rubber touchdown streaks near center
  run.fillStyle = 'rgba(12,14,18,0.34)';
  run.fillRect(92, 0, 24, 512);
  run.fillRect(140, 0, 24, 512);
  run.fillStyle = '#f2f5f8';
  run.fillRect(12, 0, 6, 512);
  run.fillRect(238, 0, 6, 512);
  for (let y = 24; y < 512; y += 96) {
    run.fillRect(121, y, 14, 54);
  }
  const runway = track(finishTexture(runC, maxAniso, 1, 4, true));

  // 3. Multi-layered Grass / Coastal Sand Terrain Grain + Bump Map
  const [terC, ter] = makeCanvas(512, 512);
  const [terBC, terB] = makeCanvas(256, 256);
  ter.fillStyle = '#8b997a'; // Neutral-warm base so vertex colors (grass, beach sand, cliff rock) stay rich
  ter.fillRect(0, 0, 512, 512);
  terB.fillStyle = '#808080';
  terB.fillRect(0, 0, 256, 256);

  // Soft organic ground patches
  for (let i = 0; i < 420; i++) {
    const px = hash2d(i, 1, 7) * 512;
    const py = hash2d(i, 2, 11) * 512;
    const rad = 10 + hash2d(i, 3, 19) * 28;
    const light = hash2d(i, 4, 23) > 0.5;
    ter.fillStyle = light ? 'rgba(220,228,196,0.14)' : 'rgba(65,78,52,0.15)';
    ter.beginPath();
    ter.arc(px, py, rad, 0, Math.PI * 2);
    ter.fill();
  }
  // Fine organic grass blades & sand grains
  for (let i = 0; i < 16000; i++) {
    const x = (i * 97 + (i >> 5) * 13) % 512;
    const y = (i * 151 + (i >> 4) * 29) % 512;
    const shade = (i * 31) % 44;
    const base = 118 + shade;
    ter.fillStyle = `rgb(${base},${base + 8},${base - 6})`;
    ter.fillRect(x, y, 2, 3);
    if ((i & 3) === 0) {
      const bv = 86 + ((i * 23) % 88);
      terB.fillStyle = `rgb(${bv},${bv},${bv})`;
      terB.fillRect(x >> 1, y >> 1, 2, 2);
    }
  }
  const terrain = track(finishTexture(terC, maxAniso, 32, 32, true));
  const terrainBump = track(finishTexture(terBC, maxAniso, 32, 32, false));

  // 4. Sidewalk Concrete Pavers (Albedo + Bump)
  const [swC, sw] = makeCanvas(512, 512);
  const [swBC, swB] = makeCanvas(256, 256);
  sw.fillStyle = '#c4c2bb';
  sw.fillRect(0, 0, 512, 512);
  swB.fillStyle = '#929292';
  swB.fillRect(0, 0, 256, 256);

  // Individual concrete slab subtle tonal variation
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const delta = Math.round((hash2d(gx, gy, 3) - 0.5) * 18);
      const c = 192 + delta;
      sw.fillStyle = `rgb(${c},${c - 1},${c - 6})`;
      sw.fillRect(gx * 128 + 2, gy * 128 + 2, 124, 124);
    }
  }
  for (let i = 0; i < 6500; i++) {
    const x = (i * 47) % 512;
    const y = (i * 89) % 512;
    const v = 162 + ((i * 13) % 36);
    sw.fillStyle = `rgba(${v},${v},${v - 5},0.48)`;
    sw.fillRect(x, y, 2, 2);
  }
  // Expansion seams (recessed in bump map)
  sw.strokeStyle = 'rgba(62,68,74,0.48)';
  sw.lineWidth = 3;
  swB.strokeStyle = '#303030';
  swB.lineWidth = 3;
  for (let k = 0; k <= 512; k += 128) {
    sw.beginPath();
    sw.moveTo(k, 0);
    sw.lineTo(k, 512);
    sw.stroke();
    sw.beginPath();
    sw.moveTo(0, k);
    sw.lineTo(512, k);
    sw.stroke();

    const kb = k >> 1;
    swB.beginPath();
    swB.moveTo(kb, 0);
    swB.lineTo(kb, 256);
    swB.stroke();
    swB.beginPath();
    swB.moveTo(0, kb);
    swB.lineTo(256, kb);
    swB.stroke();
  }
  const sidewalk = track(finishTexture(swC, maxAniso, 8, 8, true));
  const sidewalkBump = track(finishTexture(swBC, maxAniso, 8, 8, false));

  // 5. Roof Concrete Gravel Membrane
  const [rcC, rc] = makeCanvas(256, 256);
  rc.fillStyle = '#68707a';
  rc.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 53) % 256;
    const y = (i * 139) % 256;
    const v = 86 + ((i * 19) % 38);
    rc.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    rc.fillRect(x, y, 2, 2);
  }
  rc.strokeStyle = 'rgba(42,48,54,0.4)';
  rc.lineWidth = 2;
  for (let k = 32; k < 256; k += 64) {
    rc.beginPath();
    rc.moveTo(0, k);
    rc.lineTo(256, k);
    rc.stroke();
  }
  const roofConcrete = track(finishTexture(rcC, maxAniso, 3, 3, true));

  // 6. Corrugated Warehouse Metal Siding + Bump
  const [wmC, wm] = makeCanvas(256, 256);
  const [wmBC, wmB] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x++) {
    const rib = Math.sin((x / 256) * Math.PI * 32) * 0.5 + 0.5;
    const c = Math.round(78 + rib * 34);
    wm.fillStyle = `rgb(${c},${c + 8},${c + 16})`;
    wm.fillRect(x, 0, 1, 256);
    const b = Math.round(60 + rib * 155);
    wmB.fillStyle = `rgb(${b},${b},${b})`;
    wmB.fillRect(x, 0, 1, 256);
  }
  // Horizontal panel seams & subtle weathering
  wm.fillStyle = 'rgba(28,34,40,0.42)';
  wm.fillRect(0, 126, 256, 4);
  wm.fillRect(0, 252, 256, 4);
  const warehouseMetal = track(finishTexture(wmC, maxAniso, 3, 2, true));
  const warehouseBump = track(finishTexture(wmBC, maxAniso, 3, 2, false));

  // 7. Metallic Vehicle Micro-Flake Roughness & Panel Seam Bump
  const [vmRC, vmR] = makeCanvas(256, 256);
  const [vmBC, vmB] = makeCanvas(256, 256);
  vmR.fillStyle = '#3a3a3a'; // ~0.23 roughness glossy metallic paint
  vmR.fillRect(0, 0, 256, 256);
  vmB.fillStyle = '#808080';
  vmB.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const x = (i * 83) % 256;
    const y = (i * 157) % 256;
    const rv = 44 + ((i * 11) % 28);
    vmR.fillStyle = `rgb(${rv},${rv},${rv})`;
    vmR.fillRect(x, y, 2, 2);
    const bv = 120 + ((i * 7) % 16);
    vmB.fillStyle = `rgb(${bv},${bv},${bv})`;
    vmB.fillRect(x, y, 2, 2);
  }
  // Subtle automotive panel line grooves
  vmB.strokeStyle = '#525252';
  vmB.lineWidth = 2;
  vmB.strokeRect(10, 10, 236, 236);
  const vehicleMetalRoughness = track(finishTexture(vmRC, maxAniso, 2, 2, false));
  const vehicleMetalBump = track(finishTexture(vmBC, maxAniso, 2, 2, false));

  // 8. Architectural Concrete Building Facades PBR Sets (Albedo + Roughness + Bump + Lit Windows Emissive)
  const palettes = [
    { wall: '#e2dbd0', wallDark: '#cfc6b8', trim: '#b7aea0', glass: '#26435c', highlight: '#89b7d6', lit: '#ffe1a8' },
    { wall: '#d3dce3', wallDark: '#becad4', trim: '#98a9b8', glass: '#1f384e', highlight: '#76a5c9', lit: '#d8f0ff' },
    { wall: '#dfd0bc', wallDark: '#cbb89f', trim: '#ad987e', glass: '#2d4454', highlight: '#8eb1c7', lit: '#ffdfa0' },
    { wall: '#c7ced4', wallDark: '#b2bbc4', trim: '#8f9ba6', glass: '#1d3042', highlight: '#6d94b3', lit: '#fff0c4' },
  ];

  const facadePbr: FacadePbrSet[] = palettes.map((pal, idx) => {
    const [fc, f] = makeCanvas(512, 1024);
    const [rc2, rCtx] = makeCanvas(256, 512);
    const [bc2, bCtx] = makeCanvas(256, 512);
    const [ec2, eCtx] = makeCanvas(256, 512);

    // Base concrete facade gradient & micro-grain
    const wallGrad = f.createLinearGradient(0, 0, 0, 1024);
    wallGrad.addColorStop(0, pal.wall);
    wallGrad.addColorStop(1, pal.wallDark);
    f.fillStyle = wallGrad;
    f.fillRect(0, 0, 512, 1024);

    // Matte concrete in roughnessMap (~0.88), flat concrete in bump, black in emissive
    rCtx.fillStyle = '#e0e0e0';
    rCtx.fillRect(0, 0, 256, 512);
    bCtx.fillStyle = '#9a9a9a';
    bCtx.fillRect(0, 0, 256, 512);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 256, 512);

    // Subtle concrete aggregate noise
    for (let i = 0; i < 7500; i++) {
      const nx = (i * 71 + idx * 31) % 512;
      const ny = (i * 197 + idx * 53) % 1024;
      f.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(30,36,44,0.08)';
      f.fillRect(nx, ny, 3, 3);
    }

    // Horizontal architectural spandrel ledges
    for (let y = 0; y < 1024; y += 128) {
      f.fillStyle = pal.trim;
      f.fillRect(0, y, 512, 14);
      f.fillStyle = 'rgba(255,255,255,0.22)';
      f.fillRect(0, y + 14, 512, 3);
      f.fillStyle = 'rgba(20,26,34,0.22)';
      f.fillRect(0, y - 3, 512, 3);

      bCtx.fillStyle = '#d4d4d4';
      bCtx.fillRect(0, y >> 1, 256, 7);
    }

    // Reflective & partially lit windows grid
    const cols = idx % 2 === 0 ? 4 : 5;
    const padX = 28;
    const cellW = (512 - padX * 2) / cols;
    for (let row = 0; row < 8; row++) {
      const wy = row * 128 + 26;
      for (let col = 0; col < cols; col++) {
        const wx = padX + col * cellW + 9;
        const ww = cellW - 18;
        const wh = 82;
        const winSeed = hash2d(col + idx * 7, row, 41);
        const isLit = winSeed > 0.64;

        // Recessed shadow bezel
        f.fillStyle = 'rgba(18,24,30,0.48)';
        f.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

        // Window glass gradient (sky reflection + interior depth)
        const gGrad = f.createLinearGradient(wx, wy, wx, wy + wh);
        if (isLit) {
          gGrad.addColorStop(0, pal.highlight);
          gGrad.addColorStop(0.35, pal.lit);
          gGrad.addColorStop(1, '#c99b52');
        } else {
          gGrad.addColorStop(0, pal.highlight);
          gGrad.addColorStop(0.42, pal.glass);
          gGrad.addColorStop(1, '#142330');
        }
        f.fillStyle = gGrad;
        f.fillRect(wx, wy, ww, wh);

        // Diagonal specular reflection glint across pane
        f.fillStyle = 'rgba(255,255,255,0.20)';
        f.beginPath();
        f.moveTo(wx + 4, wy + 4);
        f.lineTo(wx + ww * 0.62, wy + 4);
        f.lineTo(wx + ww * 0.28, wy + wh - 4);
        f.lineTo(wx + 4, wy + wh - 4);
        f.closePath();
        f.fill();

        // Center mullion + transom bar
        f.fillStyle = pal.trim;
        f.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
        f.fillRect(wx, wy + wh * 0.54, ww, 3);

        // RoughnessMap: glossy glass (~0.14 = #242424) so environment reflects sharply on windows!
        rCtx.fillStyle = '#222222';
        rCtx.fillRect(wx >> 1, wy >> 1, ww >> 1, wh >> 1);
        rCtx.fillStyle = '#b8b8b8';
        rCtx.fillRect((wx + ww * 0.5 - 2) >> 1, wy >> 1, 2, wh >> 1);

        // BumpMap: recessed glass panes
        bCtx.fillStyle = '#484848';
        bCtx.fillRect(wx >> 1, wy >> 1, ww >> 1, wh >> 1);

        // EmissiveMap: warm sunlit/interior glow on select windows
        if (isLit) {
          eCtx.fillStyle = pal.lit;
          eCtx.fillRect((wx + 3) >> 1, (wy + 3) >> 1, (ww - 6) >> 1, (wh - 6) >> 1);
          eCtx.fillStyle = '#000000';
          eCtx.fillRect((wx + ww * 0.5 - 2) >> 1, wy >> 1, 2, wh >> 1);
        }
      }
    }

    return {
      map: track(finishTexture(fc, maxAniso, 1, 1, true)),
      roughnessMap: track(finishTexture(rc2, maxAniso, 1, 1, false)),
      bumpMap: track(finishTexture(bc2, maxAniso, 1, 1, false)),
      emissiveMap: track(finishTexture(ec2, maxAniso, 1, 1, true)),
    };
  });

  const facades = facadePbr.map((p) => p.map);

  // 9. Helipad Marking Texture
  const [hpC, hp] = makeCanvas(256, 256);
  hp.fillStyle = '#363d47';
  hp.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = (i * 59) % 256;
    const y = (i * 131) % 256;
    const v = 46 + ((i * 17) % 24);
    hp.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    hp.fillRect(x, y, 2, 2);
  }
  hp.strokeStyle = '#f4c137';
  hp.lineWidth = 14;
  hp.beginPath();
  hp.arc(128, 128, 96, 0, Math.PI * 2);
  hp.stroke();
  hp.fillStyle = '#f4f6f8';
  hp.fillRect(82, 68, 22, 120);
  hp.fillRect(152, 68, 22, 120);
  hp.fillRect(82, 117, 92, 22);
  const helipad = track(finishTexture(hpC, maxAniso, 1, 1, true));

  // 10. Soft Contact Shadow Radial Texture
  const [shC, sh] = makeCanvas(128, 128);
  const grad = sh.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10,14,20,0.68)');
  grad.addColorStop(0.55, 'rgba(10,14,20,0.30)');
  grad.addColorStop(1, 'rgba(10,14,20,0)');
  sh.fillStyle = grad;
  sh.fillRect(0, 0, 128, 128);
  const contactShadow = track(finishTexture(shC, 1, 1, 1, true));
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Tire Skid Mark Rubber Tread Texture (for drift/hard-braking instanced decals)
  const [skC, sk] = makeCanvas(64, 128);
  const skGrad = sk.createLinearGradient(0, 0, 64, 0);
  skGrad.addColorStop(0, 'rgba(14,16,19,0)');
  skGrad.addColorStop(0.18, 'rgba(14,16,19,0.72)');
  skGrad.addColorStop(0.45, 'rgba(18,20,24,0.45)');
  skGrad.addColorStop(0.55, 'rgba(18,20,24,0.45)');
  skGrad.addColorStop(0.82, 'rgba(14,16,19,0.72)');
  skGrad.addColorStop(1, 'rgba(14,16,19,0)');
  sk.fillStyle = skGrad;
  sk.fillRect(0, 0, 64, 128);
  // Subtle tread grooves
  sk.fillStyle = 'rgba(40,44,50,0.22)';
  for (let y = 0; y < 128; y += 16) {
    sk.fillRect(8, y, 48, 4);
  }
  const skidMark = track(finishTexture(skC, maxAniso, 1, 1, true));
  skidMark.wrapS = THREE.ClampToEdgeWrapping;
  skidMark.wrapT = THREE.ClampToEdgeWrapping;

  return {
    asphalt,
    asphaltRoughness,
    asphaltBump,
    runway,
    terrain,
    terrainBump,
    sidewalk,
    sidewalkBump,
    roofConcrete,
    warehouseMetal,
    warehouseBump,
    vehicleMetalRoughness,
    vehicleMetalBump,
    facades,
    facadePbr,
    helipad,
    contactShadow,
    skidMark,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
