import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  containerBump: THREE.CanvasTexture;
  containerMap: THREE.CanvasTexture;
  sandbagMap: THREE.CanvasTexture;
  sandbagBump: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  crateMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  muzzleFlash: THREE.CanvasTexture;
  smokeSoft: THREE.CanvasTexture;
  zombieSkinMap: THREE.CanvasTexture;
  zombieSkinBump: THREE.CanvasTexture;
  clothMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  forestGroundMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// Fast deterministic pseudo-random for crisp repeatable procedural textures
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setupTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Damp cracked military asphalt
  const [aCanvas, aCtx] = makeCanvas(512);
  const [arCanvas, arCtx] = makeCanvas(512);
  const [abCanvas, abCtx] = makeCanvas(512);
  const rngA = mulberry32(101);

  aCtx.fillStyle = '#2d3135';
  aCtx.fillRect(0, 0, 512, 512);
  arCtx.fillStyle = '#c8c8c8';
  arCtx.fillRect(0, 0, 512, 512);
  abCtx.fillStyle = '#808080';
  abCtx.fillRect(0, 0, 512, 512);

  // Subtle aggregate speckles
  for (let i = 0; i < 6500; i++) {
    const x = rngA() * 512;
    const y = rngA() * 512;
    const sz = 1 + rngA() * 2.2;
    const shade = 34 + Math.floor(rngA() * 26);
    aCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 4})`;
    aCtx.fillRect(x, y, sz, sz);
    const bVal = 100 + Math.floor(rngA() * 56);
    abCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    abCtx.fillRect(x, y, sz, sz);
  }

  // Subtle asphalt tonal blotches & expansion joints (realistic overcast damp sheen, no polka dots)
  arCtx.fillStyle = '#d4d4d4';
  arCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18; i++) {
    const px = rngA() * 512;
    const py = rngA() * 512;
    const rad = 70 + rngA() * 120;
    const grad = aCtx.createRadialGradient(px, py, 10, px, py, rad);
    grad.addColorStop(0, 'rgba(20, 23, 27, 0.24)');
    grad.addColorStop(1, 'rgba(20, 23, 27, 0)');
    aCtx.fillStyle = grad;
    aCtx.beginPath();
    aCtx.arc(px, py, rad, 0, Math.PI * 2);
    aCtx.fill();

    const rGrad = arCtx.createRadialGradient(px, py, 12, px, py, rad);
    rGrad.addColorStop(0, 'rgba(138, 138, 138, 0.48)');
    rGrad.addColorStop(1, 'rgba(212, 212, 212, 0)');
    arCtx.fillStyle = rGrad;
    arCtx.beginPath();
    arCtx.arc(px, py, rad, 0, Math.PI * 2);
    arCtx.fill();
  }

  // Subtle weathered concrete/asphalt grid joints
  aCtx.strokeStyle = 'rgba(14, 16, 20, 0.34)';
  aCtx.lineWidth = 2;
  aCtx.beginPath();
  aCtx.moveTo(0, 256);
  aCtx.lineTo(512, 256);
  aCtx.moveTo(256, 0);
  aCtx.lineTo(256, 512);
  aCtx.stroke();

  // Subtle asphalt cracks
  aCtx.strokeStyle = 'rgba(14, 15, 18, 0.38)';
  abCtx.strokeStyle = 'rgba(40, 40, 40, 0.55)';
  for (let c = 0; c < 6; c++) {
    let cx = rngA() * 512;
    let cy = rngA() * 512;
    aCtx.lineWidth = 0.8 + rngA() * 1.1;
    abCtx.lineWidth = aCtx.lineWidth + 0.5;
    aCtx.beginPath();
    abCtx.beginPath();
    aCtx.moveTo(cx, cy);
    abCtx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rngA() - 0.5) * 44;
      cy += (rngA() - 0.5) * 44;
      aCtx.lineTo(cx, cy);
      abCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
    abCtx.stroke();
  }

  // Faint faded military lane stripe
  aCtx.fillStyle = 'rgba(192, 156, 76, 0.14)';
  aCtx.fillRect(0, 248, 512, 6);

  const asphaltMap = setupTex(aCanvas, true, aniso, 8, 8);
  const asphaltRough = setupTex(arCanvas, false, aniso, 8, 8);
  const asphaltBump = setupTex(abCanvas, false, aniso, 8, 8);

  // 2. Weathered reinforced concrete
  const [cCanvas, cCtx] = makeCanvas(256);
  const [cbCanvas, cbCtx] = makeCanvas(256);
  const rngC = mulberry32(202);
  cCtx.fillStyle = '#6f7375';
  cCtx.fillRect(0, 0, 256, 256);
  cbCtx.fillStyle = '#808080';
  cbCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2400; i++) {
    const x = rngC() * 256;
    const y = rngC() * 256;
    const v = 90 + Math.floor(rngC() * 44);
    cCtx.fillStyle = `rgba(${v},${v + 2},${v + 3},0.38)`;
    cCtx.fillRect(x, y, 2, 2);
    const bv = 95 + Math.floor(rngC() * 65);
    cbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    cbCtx.fillRect(x, y, 2, 2);
  }
  // Vertical water streaks & form seams
  for (let i = 0; i < 8; i++) {
    const sx = rngC() * 256;
    const sw = 6 + rngC() * 16;
    const g = cCtx.createLinearGradient(sx, 0, sx, 256);
    g.addColorStop(0, 'rgba(30, 32, 34, 0.35)');
    g.addColorStop(1, 'rgba(30, 32, 34, 0)');
    cCtx.fillStyle = g;
    cCtx.fillRect(sx, 0, sw, 140 + rngC() * 110);
  }
  cCtx.strokeStyle = 'rgba(28, 30, 32, 0.45)';
  cCtx.lineWidth = 2;
  cCtx.strokeRect(2, 2, 252, 252);
  cCtx.beginPath();
  cCtx.moveTo(0, 128);
  cCtx.lineTo(256, 128);
  cCtx.stroke();

  const concreteMap = setupTex(cCanvas, true, aniso, 2, 1);
  const concreteBump = setupTex(cbCanvas, false, aniso, 2, 1);

  // 3. Corrugated shipping container bump map
  const [ctbCanvas, ctbCtx] = makeCanvas(256);
  for (let x = 0; x < 256; x++) {
    const wave = Math.sin((x / 16) * Math.PI * 2);
    const val = Math.floor(128 + wave * 90);
    ctbCtx.fillStyle = `rgb(${val},${val},${val})`;
    ctbCtx.fillRect(x, 0, 1, 256);
  }
  // Frame rail borders
  ctbCtx.fillStyle = 'rgb(215,215,215)';
  ctbCtx.fillRect(0, 0, 256, 18);
  ctbCtx.fillRect(0, 238, 256, 18);
  const containerBump = setupTex(ctbCanvas, false, aniso, 2, 1);

  // 4. Woven burlap sandbag
  const [sCanvas, sCtx] = makeCanvas(256);
  const [sbCanvas, sbCtx] = makeCanvas(256);
  const rngS = mulberry32(404);
  sCtx.fillStyle = '#8b7b60';
  sCtx.fillRect(0, 0, 256, 256);
  sbCtx.fillStyle = '#808080';
  sbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 6) {
    for (let x = 0; x < 256; x += 6) {
      const alt = ((x + y) / 6) % 2 === 0;
      const d = Math.floor((rngS() - 0.5) * 18);
      sCtx.fillStyle = alt
        ? `rgb(${144 + d},${126 + d},${96 + d})`
        : `rgb(${120 + d},${104 + d},${78 + d})`;
      sCtx.fillRect(x, y, 5, 5);
      sbCtx.fillStyle = alt ? '#c2c2c2' : '#4a4a4a';
      sbCtx.fillRect(x, y, 5, 5);
    }
  }
  const sandbagMap = setupTex(sCanvas, true, aniso, 2, 1);
  const sandbagBump = setupTex(sbCanvas, false, aniso, 2, 1);

  // 5. Brushed gunmetal micro-grain
  const [mCanvas, mCtx] = makeCanvas(256);
  const rngM = mulberry32(505);
  mCtx.fillStyle = '#808080';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 112 + Math.floor(rngM() * 32);
    mCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    mCtx.fillRect(0, y, 256, 1);
  }
  const metalBump = setupTex(mCanvas, false, aniso, 2, 2);

  // 6. Military stenciled supply crate
  const [crCanvas, crCtx] = makeCanvas(256);
  crCtx.fillStyle = '#434d3e';
  crCtx.fillRect(0, 0, 256, 256);
  crCtx.strokeStyle = '#262d24';
  crCtx.lineWidth = 14;
  crCtx.strokeRect(7, 7, 242, 242);
  crCtx.fillStyle = 'rgba(20, 24, 18, 0.35)';
  crCtx.fillRect(14, 78, 228, 6);
  crCtx.fillRect(14, 172, 228, 6);
  crCtx.fillStyle = '#d9a441';
  crCtx.font = 'bold 28px sans-serif';
  crCtx.textAlign = 'center';
  crCtx.fillText('CEPHANE', 128, 134);
  crCtx.fillStyle = 'rgba(217, 164, 65, 0.65)';
  crCtx.fillRect(62, 148, 132, 5);
  const crateMap = setupTex(crCanvas, true, aniso, 1, 1);

  // 7. Hazard caution stripes
  const [hCanvas, hCtx] = makeCanvas(256);
  hCtx.fillStyle = '#d99b1e';
  hCtx.fillRect(0, 0, 256, 256);
  hCtx.fillStyle = '#181a1d';
  for (let i = -256; i < 512; i += 48) {
    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i + 24, 0);
    hCtx.lineTo(i + 280, 256);
    hCtx.lineTo(i + 256, 256);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardStripe = setupTex(hCanvas, true, aniso, 4, 1);

  // 8. Soft radial contact shadow
  const [shCanvas, shCtx] = makeCanvas(128);
  const sg = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  sg.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  sg.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)');
  sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shCtx.fillStyle = sg;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 9. Starburst muzzle flash sprite
  const [mfCanvas, mfCtx] = makeCanvas(128);
  const mfg = mfCtx.createRadialGradient(64, 64, 2, 64, 64, 58);
  mfg.addColorStop(0, 'rgba(255, 252, 220, 1)');
  mfg.addColorStop(0.28, 'rgba(255, 198, 92, 0.92)');
  mfg.addColorStop(0.65, 'rgba(255, 112, 32, 0.35)');
  mfg.addColorStop(1, 'rgba(255, 80, 10, 0)');
  mfCtx.fillStyle = mfg;
  mfCtx.fillRect(0, 0, 128, 128);
  mfCtx.translate(64, 64);
  for (let i = 0; i < 6; i++) {
    mfCtx.rotate(Math.PI / 3);
    mfCtx.fillStyle = 'rgba(255, 232, 165, 0.8)';
    mfCtx.beginPath();
    mfCtx.ellipse(26, 0, 26, 5, 0, 0, Math.PI * 2);
    mfCtx.fill();
  }
  const muzzleFlash = new THREE.CanvasTexture(mfCanvas);
  muzzleFlash.colorSpace = THREE.SRGBColorSpace;

  // 10. Soft smoke puff
  const [smCanvas, smCtx] = makeCanvas(128);
  const smg = smCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  smg.addColorStop(0, 'rgba(180, 186, 194, 0.55)');
  smg.addColorStop(0.55, 'rgba(110, 116, 124, 0.25)');
  smg.addColorStop(1, 'rgba(60, 64, 70, 0)');
  smCtx.fillStyle = smg;
  smCtx.fillRect(0, 0, 128, 128);
  const smokeSoft = new THREE.CanvasTexture(smCanvas);
  smokeSoft.colorSpace = THREE.SRGBColorSpace;

  // 11. Weathered shipping container albedo with ribs, rust streaks & KZ-04 stencil
  const [ctCanvas, ctCtx] = makeCanvas(512);
  const rngCt = mulberry32(606);
  ctCtx.fillStyle = '#c8ccca';
  ctCtx.fillRect(0, 0, 512, 512);
  // Subtle vertical corrugation shading
  for (let x = 0; x < 512; x++) {
    const wave = Math.sin((x / 32) * Math.PI * 2);
    const v = Math.floor(194 + wave * 34);
    ctCtx.fillStyle = `rgb(${v},${v + 2},${v + 3})`;
    ctCtx.fillRect(x, 0, 1, 512);
  }
  // Frame rail border grime
  ctCtx.fillStyle = 'rgba(42, 36, 30, 0.55)';
  ctCtx.fillRect(0, 0, 512, 26);
  ctCtx.fillRect(0, 486, 512, 26);
  ctCtx.fillRect(0, 0, 22, 512);
  ctCtx.fillRect(490, 0, 22, 512);
  // Rust streaks dripping down
  for (let i = 0; i < 42; i++) {
    const rx = rngCt() * 512;
    const ry = rngCt() > 0.35 ? 20 : rngCt() * 280;
    const rh = 60 + rngCt() * 260;
    const rw = 4 + rngCt() * 14;
    const rg = ctCtx.createLinearGradient(rx, ry, rx, ry + rh);
    rg.addColorStop(0, `rgba(${98 + Math.floor(rngCt() * 35)}, ${46 + Math.floor(rngCt() * 16)}, 24, ${0.42 + rngCt() * 0.3})`);
    rg.addColorStop(1, 'rgba(92, 42, 20, 0)');
    ctCtx.fillStyle = rg;
    ctCtx.fillRect(rx, ry, rw, rh);
  }
  // Bottom mud splash & scuff marks
  for (let i = 0; i < 650; i++) {
    const sx = rngCt() * 512;
    const sy = 360 + rngCt() * 152;
    const shade = 48 + Math.floor(rngCt() * 44);
    ctCtx.fillStyle = `rgba(${shade + 12}, ${shade + 2}, ${shade - 8}, 0.25)`;
    ctCtx.fillRect(sx, sy, 2 + rngCt() * 5, 2 + rngCt() * 6);
  }
  // Crisp military stencil
  ctCtx.fillStyle = 'rgba(28, 30, 32, 0.55)';
  ctCtx.font = 'bold 46px monospace';
  ctCtx.fillText('KZ-04', 52, 132);
  ctCtx.fillStyle = 'rgba(180, 128, 42, 0.45)';
  ctCtx.fillRect(52, 146, 154, 7);
  const containerMap = setupTex(ctCanvas, true, aniso, 1, 1);

  // 12. Necrotic organic zombie skin albedo & micro-bump (mottled flesh, bruises, veins, grime)
  const [zsCanvas, zsCtx] = makeCanvas(512);
  const [zsbCanvas, zsbCtx] = makeCanvas(512);
  const rngZs = mulberry32(707);
  zsCtx.fillStyle = '#c4cab8';
  zsCtx.fillRect(0, 0, 512, 512);
  zsbCtx.fillStyle = '#808080';
  zsbCtx.fillRect(0, 0, 512, 512);

  // Mottled necrotic flesh patches & bruises
  for (let i = 0; i < 55; i++) {
    const px = rngZs() * 512;
    const py = rngZs() * 512;
    const rad = 24 + rngZs() * 68;
    const isBruise = rngZs() < 0.35;
    const isBlood = rngZs() > 0.84;
    const grad = zsCtx.createRadialGradient(px, py, 4, px, py, rad);
    if (isBlood) {
      grad.addColorStop(0, 'rgba(110, 22, 20, 0.48)');
      grad.addColorStop(1, 'rgba(110, 22, 20, 0)');
    } else if (isBruise) {
      grad.addColorStop(0, 'rgba(84, 62, 86, 0.38)');
      grad.addColorStop(1, 'rgba(84, 62, 86, 0)');
    } else {
      grad.addColorStop(0, 'rgba(128, 134, 108, 0.32)');
      grad.addColorStop(1, 'rgba(128, 134, 108, 0)');
    }
    zsCtx.fillStyle = grad;
    zsCtx.beginPath();
    zsCtx.arc(px, py, rad, 0, Math.PI * 2);
    zsCtx.fill();
  }
  // Fine skin pores & mottled bump noise
  for (let i = 0; i < 4200; i++) {
    const x = rngZs() * 512;
    const y = rngZs() * 512;
    const bv = 90 + Math.floor(rngZs() * 82);
    zsbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    zsbCtx.fillRect(x, y, 2, 2);
    if (rngZs() < 0.35) {
      const sv = 100 + Math.floor(rngZs() * 90);
      zsCtx.fillStyle = `rgba(${sv},${sv - 4},${sv - 10},0.16)`;
      zsCtx.fillRect(x, y, 2, 2);
    }
  }
  // Dark branching infected veins
  zsCtx.strokeStyle = 'rgba(54, 42, 62, 0.42)';
  zsbCtx.strokeStyle = 'rgba(175, 175, 175, 0.45)';
  for (let v = 0; v < 22; v++) {
    let vx = rngZs() * 512;
    let vy = rngZs() * 512;
    zsCtx.lineWidth = 0.8 + rngZs() * 1.6;
    zsbCtx.lineWidth = zsCtx.lineWidth + 0.8;
    zsCtx.beginPath();
    zsbCtx.beginPath();
    zsCtx.moveTo(vx, vy);
    zsbCtx.moveTo(vx, vy);
    for (let s = 0; s < 9; s++) {
      vx += (rngZs() - 0.5) * 34;
      vy += (rngZs() - 0.5) * 34;
      zsCtx.lineTo(vx, vy);
      zsbCtx.lineTo(vx, vy);
    }
    zsCtx.stroke();
    zsbCtx.stroke();
  }
  const zombieSkinMap = setupTex(zsCanvas, true, aniso, 1, 1);
  const zombieSkinBump = setupTex(zsbCanvas, false, aniso, 1, 1);

  // 13. Dirty tattered clothing weave with bloodstains
  const [clCanvas, clCtx] = makeCanvas(256);
  const rngCl = mulberry32(808);
  clCtx.fillStyle = '#9aa09a';
  clCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    const shade = 132 + Math.floor(rngCl() * 28);
    clCtx.fillStyle = `rgba(${shade},${shade},${shade - 6},0.45)`;
    clCtx.fillRect(0, y, 256, 1.5);
  }
  for (let x = 0; x < 256; x += 3) {
    const shade = 112 + Math.floor(rngCl() * 26);
    clCtx.fillStyle = `rgba(${shade},${shade - 2},${shade - 6},0.35)`;
    clCtx.fillRect(x, 0, 1.5, 256);
  }
  // Grime gradient near bottom
  const clGrime = clCtx.createLinearGradient(0, 120, 0, 256);
  clGrime.addColorStop(0, 'rgba(38, 30, 22, 0)');
  clGrime.addColorStop(1, 'rgba(38, 30, 22, 0.55)');
  clCtx.fillStyle = clGrime;
  clCtx.fillRect(0, 120, 256, 136);
  // Dried blood splatters
  for (let i = 0; i < 14; i++) {
    const bx = rngCl() * 256;
    const by = rngCl() * 200;
    const br = 6 + rngCl() * 22;
    const bg = clCtx.createRadialGradient(bx, by, 1, bx, by, br);
    bg.addColorStop(0, 'rgba(88, 16, 14, 0.65)');
    bg.addColorStop(1, 'rgba(88, 16, 14, 0)');
    clCtx.fillStyle = bg;
    clCtx.beginPath();
    clCtx.arc(bx, by, br, 0, Math.PI * 2);
    clCtx.fill();
  }
  const clothMap = setupTex(clCanvas, true, aniso, 1, 1);

  // 14. Furrowed conifer tree bark albedo & bump with subtle moss
  const [bkCanvas, bkCtx] = makeCanvas(256);
  const [bkbCanvas, bkbCtx] = makeCanvas(256);
  const rngBk = mulberry32(909);
  bkCtx.fillStyle = '#473628';
  bkCtx.fillRect(0, 0, 256, 256);
  bkbCtx.fillStyle = '#707070';
  bkbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    const bx = rngBk() * 256;
    const bw = 2 + rngBk() * 7;
    const isCrevice = rngBk() < 0.45;
    if (isCrevice) {
      bkCtx.fillStyle = `rgba(24, 18, 13, ${0.45 + rngBk() * 0.4})`;
      bkbCtx.fillStyle = `rgba(22, 22, 22, ${0.5 + rngBk() * 0.3})`;
    } else {
      const r = 74 + Math.floor(rngBk() * 28);
      bkCtx.fillStyle = `rgba(${r}, ${Math.floor(r * 0.74)}, ${Math.floor(r * 0.56)}, 0.55)`;
      bkbCtx.fillStyle = `rgba(${160 + Math.floor(rngBk() * 60)}, ${160 + Math.floor(rngBk() * 60)}, ${160 + Math.floor(rngBk() * 60)}, 0.5)`;
    }
    bkCtx.fillRect(bx, 0, bw, 256);
    bkbCtx.fillRect(bx, 0, bw, 256);
  }
  // Subtle damp moss flecks on bark
  for (let i = 0; i < 28; i++) {
    const mx = rngBk() * 256;
    const my = rngBk() * 256;
    const mr = 6 + rngBk() * 16;
    const mg = bkCtx.createRadialGradient(mx, my, 1, mx, my, mr);
    mg.addColorStop(0, 'rgba(54, 78, 42, 0.42)');
    mg.addColorStop(1, 'rgba(54, 78, 42, 0)');
    bkCtx.fillStyle = mg;
    bkCtx.beginPath();
    bkCtx.arc(mx, my, mr, 0, Math.PI * 2);
    bkCtx.fill();
  }
  const barkMap = setupTex(bkCanvas, true, aniso, 1, 2);
  const barkBump = setupTex(bkbCanvas, false, aniso, 1, 2);

  // 15. Mossy forest floor with pine needles, rich soil & humus
  const [fgCanvas, fgCtx] = makeCanvas(512);
  const rngFg = mulberry32(1010);
  fgCtx.fillStyle = '#2d3726';
  fgCtx.fillRect(0, 0, 512, 512);
  // Soil & moss patches
  for (let i = 0; i < 64; i++) {
    const fx = rngFg() * 512;
    const fy = rngFg() * 512;
    const fr = 24 + rngFg() * 72;
    const isSoil = rngFg() < 0.42;
    const grad = fgCtx.createRadialGradient(fx, fy, 4, fx, fy, fr);
    if (isSoil) {
      grad.addColorStop(0, 'rgba(58, 44, 30, 0.55)');
      grad.addColorStop(1, 'rgba(58, 44, 30, 0)');
    } else {
      grad.addColorStop(0, 'rgba(42, 66, 36, 0.52)');
      grad.addColorStop(1, 'rgba(42, 66, 36, 0)');
    }
    fgCtx.fillStyle = grad;
    fgCtx.beginPath();
    fgCtx.arc(fx, fy, fr, 0, Math.PI * 2);
    fgCtx.fill();
  }
  // Scattered fallen pine needles & twigs
  for (let i = 0; i < 2400; i++) {
    const nx = rngFg() * 512;
    const ny = rngFg() * 512;
    const ang = rngFg() * Math.PI;
    const len = 3 + rngFg() * 7;
    const pick = rngFg();
    fgCtx.strokeStyle =
      pick < 0.45
        ? 'rgba(72, 92, 46, 0.55)'
        : pick < 0.8
          ? 'rgba(98, 70, 40, 0.5)'
          : 'rgba(42, 34, 24, 0.55)';
    fgCtx.lineWidth = 1;
    fgCtx.beginPath();
    fgCtx.moveTo(nx, ny);
    fgCtx.lineTo(nx + Math.cos(ang) * len, ny + Math.sin(ang) * len);
    fgCtx.stroke();
  }
  const forestGroundMap = setupTex(fgCanvas, true, aniso, 14, 14);

  const all: THREE.CanvasTexture[] = [
    asphaltMap,
    asphaltRough,
    asphaltBump,
    concreteMap,
    concreteBump,
    containerBump,
    containerMap,
    sandbagMap,
    sandbagBump,
    metalBump,
    crateMap,
    contactShadow,
    hazardStripe,
    muzzleFlash,
    smokeSoft,
    zombieSkinMap,
    zombieSkinBump,
    clothMap,
    barkMap,
    barkBump,
    forestGroundMap,
  ];

  return {
    asphaltMap,
    asphaltRough,
    asphaltBump,
    concreteMap,
    concreteBump,
    containerBump,
    containerMap,
    sandbagMap,
    sandbagBump,
    metalBump,
    crateMap,
    contactShadow,
    hazardStripe,
    muzzleFlash,
    smokeSoft,
    zombieSkinMap,
    zombieSkinBump,
    clothMap,
    barkMap,
    barkBump,
    forestGroundMap,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
