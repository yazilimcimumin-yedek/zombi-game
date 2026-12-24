import * as THREE from 'three';
import { WeaponId } from '../types';
import { MaterialLibrary } from './materials';
import { ProceduralTextureSet } from './textures';

export interface WeaponViewModel {
  group: THREE.Group;
  muzzlePoint: THREE.Vector3;
  hipOffset: THREE.Vector3;
  adsOffset: THREE.Vector3;
  flashMesh: THREE.Mesh;
  slideOrBolt?: THREE.Object3D;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  len: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  segs = 12,
  rx = Math.PI / 2,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addGlovedArms(
  root: THREE.Group,
  mats: MaterialLibrary,
  leftPos: [number, number, number],
  rightPos: [number, number, number],
  leftForearmRot: [number, number, number] = [0.22, -0.35, -0.15]
): void {
  // Right hand gripping pistol grip
  const rHand = new THREE.Group();
  rHand.position.set(rightPos[0], rightPos[1], rightPos[2]);
  addBox(rHand, 0.056, 0.068, 0.082, 0, 0, 0, mats.gloveLeather);
  addBox(rHand, 0.062, 0.018, 0.05, 0, 0.02, -0.01, mats.polymerDark); // knuckle guard
  // Right forearm leading down-right offscreen
  const rArm = addCyl(rHand, 0.036, 0.048, 0.34, 0.045, -0.065, 0.19, mats.sleeveCamo, 10, 1.24, 0, -0.22);
  rArm.name = 'rArm';
  root.add(rHand);

  // Left support hand gripping handguard/magazine
  const lHand = new THREE.Group();
  lHand.position.set(leftPos[0], leftPos[1], leftPos[2]);
  addBox(lHand, 0.056, 0.056, 0.085, 0, 0, 0, mats.gloveLeather);
  addBox(lHand, 0.042, 0.042, 0.062, 0.025, 0.015, -0.02, mats.gloveLeather, 0, 0, -0.35);
  const lArm = addCyl(
    lHand,
    0.034,
    0.048,
    0.38,
    -0.085,
    -0.075,
    0.19,
    mats.sleeveCamo,
    10,
    leftForearmRot[0] + Math.PI / 2 - 0.15,
    leftForearmRot[1],
    leftForearmRot[2] + 0.36
  );
  lArm.name = 'lArm';
  root.add(lHand);
}

function createMuzzleFlash(tex: ProceduralTextureSet, pos: THREE.Vector3, scale: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex.muzzleFlash,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(scale, scale), mat);
  mesh.position.copy(pos);
  mesh.visible = false;
  return mesh;
}

export function buildWeaponViewModel(
  weaponId: WeaponId,
  mats: MaterialLibrary,
  tex: ProceduralTextureSet
): WeaponViewModel {
  const group = new THREE.Group();
  let muzzlePoint = new THREE.Vector3(0, 0.03, -0.5);
  let hipOffset = new THREE.Vector3(0.22, -0.22, -0.42);
  let adsOffset = new THREE.Vector3(0, -0.095, -0.31);
  let slideOrBolt: THREE.Object3D | undefined;
  let flashScale = 0.24;

  if (weaponId === 'm9') {
    // Frame & under-barrel rail
    addBox(group, 0.038, 0.036, 0.21, 0, -0.005, -0.04, mats.polymerDark);
    addBox(group, 0.032, 0.012, 0.075, 0, -0.026, -0.105, mats.gunmetal); // accessory rail
    // Reciprocating Slide
    const slide = new THREE.Group();
    addBox(slide, 0.04, 0.038, 0.225, 0, 0.024, -0.045, mats.gunmetalLight);
    addBox(slide, 0.034, 0.012, 0.08, 0, 0.044, -0.045, mats.chromeSteel); // barrel ejection hood
    // Tritium iron sights
    addBox(slide, 0.006, 0.008, 0.012, -0.012, 0.047, 0.055, mats.tritiumGlow);
    addBox(slide, 0.006, 0.008, 0.012, 0.012, 0.047, 0.055, mats.tritiumGlow);
    addBox(slide, 0.006, 0.01, 0.012, 0, 0.048, -0.148, mats.tritiumGlow);
    // Serations
    for (let i = 0; i < 4; i++) {
      addBox(slide, 0.043, 0.022, 0.004, 0, 0.024, 0.02 + i * 0.012, mats.polymerDark);
    }
    group.add(slide);
    slideOrBolt = slide;
    // Barrel & threaded suppressor tip
    addCyl(group, 0.011, 0.011, 0.06, 0, 0.024, -0.175, mats.chromeSteel);
    addCyl(group, 0.008, 0.008, 0.015, 0, 0.024, -0.205, mats.polymerDark);
    // Grip & magazine base
    addBox(group, 0.038, 0.13, 0.052, 0, -0.075, 0.035, mats.polymerDark, 0.24, 0, 0);
    addBox(group, 0.043, 0.095, 0.038, 0, -0.075, 0.036, mats.woodDark, 0.24, 0, 0);
    addBox(group, 0.04, 0.014, 0.058, 0, -0.138, 0.05, mats.gunmetal, 0.24, 0, 0);
    // Trigger guard
    addBox(group, 0.018, 0.008, 0.052, 0, -0.045, -0.018, mats.polymerDark);
    addBox(group, 0.012, 0.026, 0.008, 0, -0.032, -0.018, mats.gunmetalLight, 0.3, 0, 0);

    addGlovedArms(group, mats, [-0.042, -0.082, 0.03], [0.012, -0.068, 0.058]);
    muzzlePoint.set(0, 0.024, -0.23);
    hipOffset.set(0.14, -0.145, -0.37);
    adsOffset.set(0, -0.05, -0.26);
    flashScale = 0.18;
  } else if (weaponId === 'mp5') {
    // Upper receiver & rail
    addBox(group, 0.05, 0.068, 0.3, 0, 0.015, -0.08, mats.gunmetal);
    addBox(group, 0.038, 0.012, 0.16, 0, 0.053, -0.05, mats.polymerDark); // picatinny rail
    // Ribbed handguard
    addCyl(group, 0.029, 0.029, 0.18, 0, 0.002, -0.28, mats.polymerDark, 10);
    // Cocking tube + bolt handle
    addCyl(group, 0.014, 0.014, 0.21, 0, 0.045, -0.28, mats.gunmetal);
    const bolt = addBox(group, 0.038, 0.012, 0.014, -0.028, 0.046, -0.25, mats.chromeSteel);
    slideOrBolt = bolt;
    // Barrel + tactical suppressor
    addCyl(group, 0.019, 0.019, 0.15, 0, 0.018, -0.44, mats.polymerDark, 12);
    // Compact red-dot sight
    addBox(group, 0.036, 0.036, 0.058, 0, 0.074, -0.04, mats.polymerDark);
    addBox(group, 0.028, 0.024, 0.004, 0, 0.076, -0.015, mats.opticGlass);
    addBox(group, 0.004, 0.004, 0.004, 0, 0.076, -0.04, mats.redDotGlow);
    // Curved SMG magazine
    addBox(group, 0.028, 0.145, 0.044, 0, -0.08, -0.15, mats.gunmetalLight, -0.22, 0, 0);
    addBox(group, 0.028, 0.095, 0.044, 0, -0.18, -0.19, mats.gunmetal, -0.46, 0, 0);
    // Pistol grip & collapsed stock rails
    addBox(group, 0.038, 0.115, 0.05, 0, -0.068, 0.045, mats.polymerDark, 0.26, 0, 0);
    addBox(group, 0.01, 0.012, 0.18, -0.028, 0.012, 0.14, mats.chromeSteel);
    addBox(group, 0.01, 0.012, 0.18, 0.028, 0.012, 0.14, mats.chromeSteel);
    addBox(group, 0.058, 0.092, 0.026, 0, 0.004, 0.23, mats.polymerDark);

    addGlovedArms(group, mats, [-0.018, -0.032, -0.24], [0.015, -0.06, 0.06]);
    muzzlePoint.set(0, 0.018, -0.54);
    hipOffset.set(0.15, -0.155, -0.37);
    adsOffset.set(0, -0.076, -0.23);
    flashScale = 0.22;
  } else if (weaponId === 'm4a1') {
    // Lower + upper receiver
    addBox(group, 0.052, 0.064, 0.24, 0, 0.01, -0.02, mats.gunmetal);
    addBox(group, 0.046, 0.016, 0.068, 0.024, 0.016, -0.01, mats.gunmetalLight); // ejection port cover
    const ch = addBox(group, 0.036, 0.012, 0.025, 0, 0.044, 0.088, mats.chromeSteel); // charging handle
    slideOrBolt = ch;
    // Full-length picatinny rail
    addBox(group, 0.03, 0.011, 0.44, 0, 0.046, -0.13, mats.polymerDark);
    // Quad-rail tactical handguard with cooling vents
    addBox(group, 0.054, 0.054, 0.25, 0, 0.012, -0.265, mats.gunmetal);
    for (let i = 0; i < 6; i++) {
      addBox(group, 0.058, 0.012, 0.016, 0, 0.012, -0.175 - i * 0.034, mats.polymerDark);
    }
    // Angled foregrip
    addBox(group, 0.028, 0.052, 0.088, 0, -0.032, -0.285, mats.polymerOlive, 0.35, 0, 0);
    // PEQ laser box mounted on top rail
    addBox(group, 0.036, 0.024, 0.068, 0.028, 0.036, -0.32, mats.polymerOlive);
    addCyl(group, 0.005, 0.005, 0.01, 0.036, 0.036, -0.355, mats.redDotGlow, 8);
    // Fluted barrel + gas block + birdcage flash hider
    addCyl(group, 0.012, 0.013, 0.26, 0, 0.016, -0.44, mats.gunmetalLight, 10);
    addBox(group, 0.022, 0.048, 0.028, 0, 0.034, -0.42, mats.gunmetal); // front sight post
    addCyl(group, 0.015, 0.015, 0.058, 0, 0.016, -0.575, mats.chromeSteel, 10); // muzzle brake
    // Holographic EOTech-style optic
    addBox(group, 0.048, 0.018, 0.082, 0, 0.056, -0.04, mats.polymerDark);
    addBox(group, 0.046, 0.042, 0.008, 0, 0.082, -0.065, mats.gunmetal);
    addBox(group, 0.006, 0.042, 0.062, -0.02, 0.082, -0.04, mats.gunmetal);
    addBox(group, 0.006, 0.042, 0.062, 0.02, 0.082, -0.04, mats.gunmetal);
    addBox(group, 0.034, 0.032, 0.004, 0, 0.082, -0.035, mats.opticGlass);
    addBox(group, 0.0045, 0.0045, 0.004, 0, 0.082, -0.04, mats.redDotGlow);
    // Curved PMAG magazine
    addBox(group, 0.03, 0.145, 0.058, 0, -0.082, -0.095, mats.polymerOlive, -0.18, 0, 0);
    // Pistol grip & crane stock
    addBox(group, 0.036, 0.115, 0.048, 0, -0.068, 0.055, mats.polymerOlive, 0.25, 0, 0);
    addCyl(group, 0.018, 0.018, 0.19, 0, 0.016, 0.18, mats.gunmetal, 10); // buffer tube
    addBox(group, 0.048, 0.098, 0.12, 0, 0.004, 0.245, mats.polymerOlive); // crane stock

    addGlovedArms(group, mats, [-0.02, -0.036, -0.285], [0.014, -0.062, 0.065]);
    muzzlePoint.set(0, 0.016, -0.62);
    hipOffset.set(0.16, -0.165, -0.39);
    adsOffset.set(0, -0.082, -0.22);
    flashScale = 0.28;
  } else if (weaponId === 'benelli') {
    // Shotgun receiver
    addBox(group, 0.056, 0.072, 0.26, 0, 0.01, -0.06, mats.gunmetal);
    // Side saddle shell holder with bright red 12-gauge shells
    for (let i = 0; i < 4; i++) {
      addCyl(group, 0.01, 0.01, 0.054, -0.034, 0.004, -0.02 - i * 0.034, mats.shellRed, 8, 0, 0, 0);
      addCyl(group, 0.0105, 0.0105, 0.014, -0.034, -0.02, -0.02 - i * 0.034, mats.brass, 8, 0, 0, 0);
    }
    // Heavy barrel + vented heat shield
    addCyl(group, 0.017, 0.018, 0.48, 0, 0.024, -0.4, mats.gunmetalLight, 12);
    addBox(group, 0.038, 0.018, 0.26, 0, 0.036, -0.34, mats.polymerDark); // heat shield
    // Extended magazine tube underneath
    addCyl(group, 0.015, 0.015, 0.45, 0, -0.008, -0.39, mats.gunmetal, 10);
    // Ribbed pump forend
    const pump = addCyl(group, 0.028, 0.028, 0.16, 0, -0.008, -0.29, mats.polymerDark, 10);
    slideOrBolt = pump;
    // Ghost ring rear & red fiber front sight
    addBox(group, 0.034, 0.022, 0.024, 0, 0.056, 0.02, mats.gunmetal);
    addBox(group, 0.008, 0.016, 0.014, 0, 0.044, -0.61, mats.redDotGlow);
    // Pistol grip & skeletonized buttstock
    addBox(group, 0.038, 0.115, 0.048, 0, -0.068, 0.068, mats.polymerDark, 0.34, 0, 0);
    addBox(group, 0.042, 0.065, 0.22, 0, -0.015, 0.19, mats.polymerDark, -0.06, 0, 0);

    addGlovedArms(group, mats, [-0.018, -0.03, -0.29], [0.016, -0.062, 0.075]);
    muzzlePoint.set(0, 0.024, -0.66);
    hipOffset.set(0.16, -0.165, -0.39);
    adsOffset.set(0, -0.056, -0.28);
    flashScale = 0.38;
  } else if (weaponId === 'awp') {
    // Iconic olive tactical chassis
    addBox(group, 0.054, 0.078, 0.44, 0, -0.008, -0.14, mats.polymerOlive);
    addBox(group, 0.048, 0.036, 0.22, 0, 0.012, 0.16, mats.polymerOlive); // buttstock
    addBox(group, 0.044, 0.042, 0.085, 0, 0.036, 0.16, mats.polymerDark); // cheek riser
    // Receiver & bolt action handle
    addCyl(group, 0.024, 0.024, 0.26, 0, 0.036, -0.06, mats.gunmetal, 12);
    const bolt = new THREE.Group();
    addCyl(bolt, 0.006, 0.006, 0.06, 0.034, 0.028, 0.02, mats.chromeSteel, 8, 0, 0, 1.1);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 10), mats.polymerDark);
    knob.position.set(0.062, 0.014, 0.02);
    bolt.add(knob);
    group.add(bolt);
    slideOrBolt = bolt;
    // Heavy fluted barrel & large muzzle brake
    addCyl(group, 0.013, 0.018, 0.56, 0, 0.034, -0.45, mats.gunmetalLight, 12);
    addBox(group, 0.038, 0.03, 0.072, 0, 0.034, -0.74, mats.gunmetal); // suppressor brake
    // High-magnification sniper scope
    addBox(group, 0.026, 0.032, 0.024, 0, 0.068, -0.02, mats.gunmetal); // ring mount
    addBox(group, 0.026, 0.032, 0.024, 0, 0.068, -0.14, mats.gunmetal);
    addCyl(group, 0.021, 0.021, 0.28, 0, 0.092, -0.08, mats.polymerDark, 14);
    addCyl(group, 0.03, 0.022, 0.09, 0, 0.092, -0.25, mats.polymerDark, 14); // objective bell
    addCyl(group, 0.026, 0.026, 0.008, 0, 0.092, -0.296, mats.opticGlass, 12);
    addCyl(group, 0.019, 0.019, 0.008, 0, 0.092, 0.061, mats.opticGlass, 12);
    // Magazine & bipod
    addBox(group, 0.034, 0.085, 0.076, 0, -0.064, -0.09, mats.gunmetal);
    addCyl(group, 0.008, 0.008, 0.22, -0.028, -0.038, -0.44, mats.gunmetal, 8);
    addCyl(group, 0.008, 0.008, 0.22, 0.028, -0.038, -0.44, mats.gunmetal, 8);

    addGlovedArms(group, mats, [-0.018, -0.04, -0.26], [0.016, -0.045, 0.08]);
    muzzlePoint.set(0, 0.034, -0.79);
    hipOffset.set(0.16, -0.165, -0.39);
    adsOffset.set(0, -0.092, -0.18);
    flashScale = 0.42;
  } else if (weaponId === 'ak47') {
    // Classic milled receiver + wood furniture + curved steel banana mag
    addBox(group, 0.054, 0.068, 0.27, 0, 0.012, -0.04, mats.gunmetal);
    const bolt = addBox(group, 0.025, 0.012, 0.036, 0.034, 0.024, -0.04, mats.chromeSteel);
    slideOrBolt = bolt;
    // Wooden handguard & gas tube
    addBox(group, 0.052, 0.056, 0.22, 0, 0.008, -0.28, mats.woodDark);
    addCyl(group, 0.013, 0.013, 0.22, 0, 0.042, -0.29, mats.gunmetal, 10);
    // Long barrel + AK front sight block + slant muzzle brake
    addCyl(group, 0.012, 0.013, 0.34, 0, 0.016, -0.5, mats.gunmetalLight, 10);
    addBox(group, 0.02, 0.046, 0.024, 0, 0.036, -0.59, mats.gunmetal);
    addCyl(group, 0.016, 0.014, 0.045, 0, 0.016, -0.68, mats.chromeSteel, 8);
    // Iconic curved steel magazine
    addBox(group, 0.032, 0.135, 0.056, 0, -0.072, -0.12, mats.gunmetal, -0.18, 0, 0);
    addBox(group, 0.031, 0.12, 0.056, 0, -0.17, -0.17, mats.gunmetalLight, -0.45, 0, 0);
    // Wooden stock & bakelite grip
    addBox(group, 0.038, 0.118, 0.05, 0, -0.072, 0.055, mats.woodDark, 0.28, 0, 0);
    addBox(group, 0.044, 0.088, 0.23, 0, -0.006, 0.19, mats.woodDark, -0.06, 0, 0);

    addGlovedArms(group, mats, [-0.02, -0.035, -0.27], [0.015, -0.065, 0.065]);
    muzzlePoint.set(0, 0.016, -0.71);
    hipOffset.set(0.16, -0.165, -0.38);
    adsOffset.set(0, -0.068, -0.24);
    flashScale = 0.34;
  } else if (weaponId === 'vector') {
    // Distinct angular Super-V recoil housing + suppressor + compact red dot
    addBox(group, 0.052, 0.062, 0.32, 0, 0.018, -0.06, mats.polymerDark);
    addBox(group, 0.048, 0.118, 0.11, 0, -0.048, -0.15, mats.gunmetalLight); // angled mag housing
    addBox(group, 0.026, 0.13, 0.038, 0, -0.13, -0.17, mats.gunmetal, -0.26, 0, 0); // extended stick mag
    addCyl(group, 0.022, 0.022, 0.2, 0, 0.016, -0.34, mats.polymerDark, 12); // fat square-profile suppressor
    addBox(group, 0.036, 0.034, 0.055, 0, 0.068, -0.04, mats.gunmetal);
    addBox(group, 0.028, 0.022, 0.004, 0, 0.068, -0.018, mats.opticGlass);
    addBox(group, 0.004, 0.004, 0.004, 0, 0.068, -0.04, mats.redDotGlow);
    addBox(group, 0.036, 0.11, 0.046, 0, -0.068, 0.048, mats.polymerDark, 0.24, 0, 0);
    addBox(group, 0.04, 0.072, 0.19, 0, 0.01, 0.17, mats.polymerDark);
    const ch = addBox(group, 0.018, 0.016, 0.042, -0.03, 0.02, -0.12, mats.chromeSteel);
    slideOrBolt = ch;

    addGlovedArms(group, mats, [-0.02, -0.065, -0.18], [0.014, -0.06, 0.06]);
    muzzlePoint.set(0, 0.016, -0.45);
    hipOffset.set(0.15, -0.155, -0.36);
    adsOffset.set(0, -0.068, -0.22);
    flashScale = 0.2;
  } else if (weaponId === 'mgl') {
    // 6-chamber revolving drum grenade launcher
    addBox(group, 0.062, 0.072, 0.18, 0, 0.02, 0.02, mats.gunmetal);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.18, 12), mats.polymerOlive);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, -0.02, -0.13);
    group.add(drum);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addCyl(group, 0.022, 0.022, 0.19, Math.cos(a) * 0.052, -0.02 + Math.sin(a) * 0.052, -0.13, mats.brass, 8);
    }
    slideOrBolt = drum;
    addCyl(group, 0.038, 0.04, 0.34, 0, 0.02, -0.38, mats.gunmetalLight, 12);
    addBox(group, 0.034, 0.095, 0.042, 0, -0.065, -0.32, mats.polymerDark); // vertical foregrip
    addBox(group, 0.034, 0.036, 0.048, 0, 0.074, -0.04, mats.polymerDark);
    addBox(group, 0.005, 0.005, 0.005, 0, 0.074, -0.04, mats.redDotGlow);
    addBox(group, 0.04, 0.11, 0.05, 0, -0.072, 0.07, mats.polymerDark, 0.25, 0, 0);
    addBox(group, 0.048, 0.082, 0.2, 0, 0.008, 0.2, mats.polymerOlive);

    addGlovedArms(group, mats, [-0.015, -0.078, -0.32], [0.018, -0.065, 0.078]);
    muzzlePoint.set(0, 0.02, -0.57);
    hipOffset.set(0.18, -0.18, -0.4);
    adsOffset.set(0, -0.074, -0.25);
    flashScale = 0.38;
  } else if (weaponId === 'plasma') {
    // Sleek Sci-Fi white/obsidian chassis with glowing neon-cyan plasma coils
    const whiteShell = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.26, metalness: 0.32 });
    const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x06b6d4 });
    addBox(group, 0.068, 0.078, 0.44, 0, 0.014, -0.14, whiteShell);
    addBox(group, 0.072, 0.03, 0.34, 0, -0.018, -0.12, mats.polymerDark);
    // Glowing plasma accelerator rings
    for (let i = 0; i < 4; i++) {
      addCyl(group, 0.028, 0.028, 0.022, 0, 0.018, -0.28 - i * 0.065, cyanGlow, 12);
    }
    addBox(group, 0.038, 0.028, 0.28, 0, 0.064, -0.1, mats.polymerDark);
    addBox(group, 0.024, 0.02, 0.006, 0, 0.076, -0.04, cyanGlow); // holo bar
    addBox(group, 0.036, 0.095, 0.068, 0, -0.068, -0.06, cyanGlow); // energy cell
    addBox(group, 0.04, 0.115, 0.052, 0, -0.068, 0.08, mats.polymerDark, 0.24, 0, 0);
    addBox(group, 0.052, 0.085, 0.2, 0, 0.01, 0.19, whiteShell);

    addGlovedArms(group, mats, [-0.02, -0.042, -0.26], [0.016, -0.062, 0.082]);
    muzzlePoint.set(0, 0.018, -0.58);
    hipOffset.set(0.16, -0.16, -0.38);
    adsOffset.set(0, -0.076, -0.22);
    flashScale = 0.28;
  } else if (weaponId === 'railgun') {
    // Twin split electromagnetic rails with pulsing cyan capacitor core
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.78 });
    const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    addBox(group, 0.072, 0.086, 0.34, 0, 0.012, -0.06, hullMat);
    // Split twin rails extending forward
    addBox(group, 0.022, 0.034, 0.56, -0.028, 0.018, -0.44, mats.chromeSteel);
    addBox(group, 0.022, 0.034, 0.56, 0.028, 0.018, -0.44, mats.chromeSteel);
    // Glowing inner plasma spine
    addBox(group, 0.016, 0.018, 0.54, 0, 0.018, -0.43, cyanGlow);
    // Digital rail optic
    addBox(group, 0.042, 0.038, 0.14, 0, 0.078, -0.06, mats.polymerDark);
    addBox(group, 0.028, 0.024, 0.006, 0, 0.078, -0.01, cyanGlow);
    addBox(group, 0.048, 0.095, 0.095, 0, -0.072, -0.08, mats.polymerDark);
    addBox(group, 0.04, 0.014, 0.06, 0, -0.072, -0.13, cyanGlow);
    addBox(group, 0.042, 0.115, 0.054, 0, -0.072, 0.09, mats.polymerDark, 0.22, 0, 0);
    addBox(group, 0.056, 0.092, 0.2, 0, 0.01, 0.2, hullMat);

    addGlovedArms(group, mats, [-0.028, -0.044, -0.3], [0.018, -0.065, 0.095]);
    muzzlePoint.set(0, 0.018, -0.74);
    hipOffset.set(0.17, -0.17, -0.4);
    adsOffset.set(0, -0.078, -0.2);
    flashScale = 0.36;
  } else {
    // MG4 heavy support LMG
    addBox(group, 0.078, 0.086, 0.36, 0, 0.01, -0.08, mats.gunmetal);
    addBox(group, 0.082, 0.022, 0.19, 0, 0.056, -0.05, mats.gunmetalLight); // top feed cover
    // Visible brass ammo belt feeding into receiver
    for (let i = 0; i < 6; i++) {
      addCyl(group, 0.006, 0.006, 0.048, -0.058 - i * 0.006, -0.005 - i * 0.014, -0.07, mats.brass, 6, 1.57, 0, 0);
    }
    // Large square drum ammo box underneath
    addBox(group, 0.095, 0.115, 0.115, -0.035, -0.082, -0.09, mats.polymerOlive);
    // Ventilated heavy shroud + barrel + carry handle
    addBox(group, 0.068, 0.068, 0.28, 0, 0.016, -0.36, mats.polymerDark);
    addCyl(group, 0.017, 0.019, 0.24, 0, 0.016, -0.58, mats.gunmetalLight, 12);
    addBox(group, 0.026, 0.014, 0.095, 0, 0.094, -0.26, mats.polymerDark); // carry handle
    // Reflex optic
    addBox(group, 0.042, 0.036, 0.058, 0, 0.086, -0.03, mats.polymerDark);
    addBox(group, 0.03, 0.024, 0.004, 0, 0.086, -0.015, mats.opticGlass);
    addBox(group, 0.005, 0.005, 0.004, 0, 0.086, -0.03, mats.redDotGlow);
    // Pistol grip & chunky LMG stock
    addBox(group, 0.042, 0.115, 0.052, 0, -0.072, 0.072, mats.polymerDark, 0.22, 0, 0);
    addBox(group, 0.058, 0.092, 0.18, 0, 0.004, 0.19, mats.polymerOlive);

    addGlovedArms(group, mats, [-0.036, -0.05, -0.28], [0.02, -0.068, 0.08]);
    muzzlePoint.set(0, 0.016, -0.72);
    hipOffset.set(0.18, -0.175, -0.4);
    adsOffset.set(0, -0.086, -0.23);
    flashScale = 0.34;
  }

  const flashMesh = createMuzzleFlash(tex, muzzlePoint, flashScale);
  group.add(flashMesh);

  // Subtle contact ambient scale for crisp silhouette
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
    }
  });

  return { group, muzzlePoint, hipOffset, adsOffset, flashMesh, slideOrBolt };
}

/**
 * Simplified third-person weapon attached to remote teammate hands.
 */
export function buildThirdPersonWeapon(weaponId: WeaponId, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  if (weaponId === 'm9') {
    addBox(g, 0.05, 0.07, 0.26, 0, 0, -0.1, mats.gunmetalLight);
    addBox(g, 0.04, 0.12, 0.06, 0, -0.06, 0, mats.polymerDark);
  } else if (weaponId === 'awp') {
    addBox(g, 0.065, 0.09, 0.65, 0, 0, -0.25, mats.polymerOlive);
    addCyl(g, 0.018, 0.02, 0.55, 0, 0.02, -0.75, mats.gunmetalLight, 8);
    addCyl(g, 0.026, 0.026, 0.28, 0, 0.08, -0.22, mats.polymerDark, 8);
  } else if (weaponId === 'benelli') {
    addBox(g, 0.065, 0.09, 0.45, 0, 0, -0.18, mats.polymerDark);
    addCyl(g, 0.02, 0.02, 0.55, 0, 0.02, -0.52, mats.gunmetalLight, 8);
  } else if (weaponId === 'ak47') {
    addBox(g, 0.062, 0.092, 0.48, 0, 0, -0.18, mats.woodDark);
    addCyl(g, 0.016, 0.016, 0.44, 0, 0.02, -0.52, mats.gunmetalLight, 8);
    addBox(g, 0.036, 0.16, 0.06, 0, -0.1, -0.16, mats.gunmetal, -0.25, 0, 0);
  } else if (weaponId === 'mgl') {
    addCyl(g, 0.09, 0.09, 0.22, 0, -0.01, -0.15, mats.polymerOlive, 10);
    addCyl(g, 0.042, 0.042, 0.42, 0, 0.02, -0.42, mats.gunmetalLight, 8);
  } else if (weaponId === 'plasma' || weaponId === 'railgun') {
    addBox(g, 0.075, 0.095, 0.56, 0, 0, -0.2, mats.chromeSteel);
    addBox(g, 0.03, 0.03, 0.45, 0, 0.02, -0.38, new THREE.MeshBasicMaterial({ color: 0x06b6d4 }));
  } else if (weaponId === 'mg4') {
    addBox(g, 0.09, 0.11, 0.55, 0, 0, -0.22, mats.gunmetal);
    addBox(g, 0.11, 0.12, 0.13, -0.04, -0.09, -0.16, mats.polymerOlive);
    addCyl(g, 0.022, 0.022, 0.35, 0, 0.02, -0.58, mats.gunmetalLight, 8);
  } else {
    addBox(g, 0.06, 0.09, 0.46, 0, 0, -0.18, mats.gunmetal);
    addCyl(g, 0.016, 0.016, 0.36, 0, 0.02, -0.48, mats.gunmetalLight, 8);
    addBox(g, 0.036, 0.14, 0.06, 0, -0.09, -0.16, mats.polymerOlive);
  }
  return g;
}
