import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';

export interface MaterialLibrary {
  gunmetal: THREE.MeshStandardMaterial;
  gunmetalLight: THREE.MeshStandardMaterial;
  polymerDark: THREE.MeshStandardMaterial;
  polymerOlive: THREE.MeshStandardMaterial;
  chromeSteel: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  gloveLeather: THREE.MeshStandardMaterial;
  sleeveCamo: THREE.MeshStandardMaterial;
  opticGlass: THREE.MeshPhysicalMaterial;
  redDotGlow: THREE.MeshBasicMaterial;
  tritiumGlow: THREE.MeshBasicMaterial;
  shellRed: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  sandbag: THREE.MeshStandardMaterial;
  crate: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  redBarrel: THREE.MeshStandardMaterial;
  turretMetal: THREE.MeshStandardMaterial;
  turretAccent: THREE.MeshStandardMaterial;
  beaconRed: THREE.MeshStandardMaterial;
  beaconAmber: THREE.MeshStandardMaterial;
  contactShadowMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createMaterialLibrary(tex: ProceduralTextureSet, isSoftwareGl: boolean): MaterialLibrary {
  const gunmetal = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    metalness: 0.88,
    roughness: 0.28,
    bumpMap: tex.metalBump,
    bumpScale: 0.008,
  });

  const gunmetalLight = new THREE.MeshStandardMaterial({
    color: 0x7b828b,
    metalness: 0.92,
    roughness: 0.22,
    bumpMap: tex.metalBump,
    bumpScale: 0.006,
  });

  const polymerDark = new THREE.MeshStandardMaterial({
    color: 0x1d2024,
    metalness: 0.12,
    roughness: 0.72,
  });

  const polymerOlive = new THREE.MeshStandardMaterial({
    color: 0x4b533e,
    metalness: 0.08,
    roughness: 0.74,
  });

  const chromeSteel = new THREE.MeshStandardMaterial({
    color: 0xbec5cc,
    metalness: 0.96,
    roughness: 0.16,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: 0xc8a44d,
    metalness: 0.9,
    roughness: 0.24,
  });

  const gloveLeather = new THREE.MeshStandardMaterial({
    color: 0x262422,
    metalness: 0.04,
    roughness: 0.78,
  });

  const sleeveCamo = new THREE.MeshStandardMaterial({
    color: 0x3b4135,
    metalness: 0.02,
    roughness: 0.9,
  });

  const opticGlass = new THREE.MeshPhysicalMaterial({
    color: 0x78d8ff,
    metalness: 0.08,
    roughness: 0.08,
    transparent: true,
    opacity: isSoftwareGl ? 0.32 : 0.42,
    clearcoat: 1.0,
    depthWrite: false,
  });

  const redDotGlow = new THREE.MeshBasicMaterial({
    color: 0xff3b2f,
  });

  const tritiumGlow = new THREE.MeshBasicMaterial({
    color: 0x6dff8c,
  });

  const shellRed = new THREE.MeshStandardMaterial({
    color: 0xa12622,
    metalness: 0.1,
    roughness: 0.48,
  });

  const woodDark = new THREE.MeshStandardMaterial({
    color: 0x4f3522,
    metalness: 0.02,
    roughness: 0.82,
  });

  const concrete = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.concreteMap,
    bumpMap: tex.concreteBump,
    bumpScale: 0.035,
    roughness: 0.86,
    metalness: 0.04,
  });

  const sandbag = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.sandbagMap,
    bumpMap: tex.sandbagBump,
    bumpScale: 0.05,
    roughness: 0.94,
    metalness: 0.0,
  });

  const crate = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.crateMap,
    roughness: 0.72,
    metalness: 0.18,
  });

  const asphalt = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.asphaltMap,
    roughnessMap: tex.asphaltRough,
    bumpMap: tex.asphaltBump,
    bumpScale: 0.04,
    roughness: 0.9,
    metalness: 0.06,
  });

  const hazard = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.hazardStripe,
    roughness: 0.65,
    metalness: 0.15,
  });

  const redBarrel = new THREE.MeshStandardMaterial({
    color: 0xa92822,
    metalness: 0.42,
    roughness: 0.44,
    bumpMap: tex.metalBump,
    bumpScale: 0.015,
  });

  const turretMetal = new THREE.MeshStandardMaterial({
    color: 0x434a52,
    metalness: 0.78,
    roughness: 0.34,
  });

  const turretAccent = new THREE.MeshStandardMaterial({
    color: 0xd99b1e,
    metalness: 0.3,
    roughness: 0.48,
  });

  const beaconRed = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xff2b1f,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  const beaconAmber = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.9,
    roughness: 0.25,
  });

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });

  const list: THREE.Material[] = [
    gunmetal,
    gunmetalLight,
    polymerDark,
    polymerOlive,
    chromeSteel,
    brass,
    gloveLeather,
    sleeveCamo,
    opticGlass,
    redDotGlow,
    tritiumGlow,
    shellRed,
    woodDark,
    concrete,
    sandbag,
    crate,
    asphalt,
    hazard,
    redBarrel,
    turretMetal,
    turretAccent,
    beaconRed,
    beaconAmber,
    contactShadowMat,
  ];

  return {
    gunmetal,
    gunmetalLight,
    polymerDark,
    polymerOlive,
    chromeSteel,
    brass,
    gloveLeather,
    sleeveCamo,
    opticGlass,
    redDotGlow,
    tritiumGlow,
    shellRed,
    woodDark,
    concrete,
    sandbag,
    crate,
    asphalt,
    hazard,
    redBarrel,
    turretMetal,
    turretAccent,
    beaconRed,
    beaconAmber,
    contactShadowMat,
    dispose: () => {
      for (const m of list) m.dispose();
    },
  };
}
