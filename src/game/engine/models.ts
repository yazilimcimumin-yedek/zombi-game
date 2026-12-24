import * as THREE from 'three';
import { ARENA_HALF_SIZE, ARENA_OBSTACLES, SHOP_CRATE_POS } from '../config';
import { ObstacleBox, PickupKind, RobotKind, WeaponId, ZombieKind } from '../types';
import { MaterialLibrary } from './materials';
import { ProceduralTextureSet } from './textures';
import { buildThirdPersonWeapon } from './weapons';

export interface ArticulatedZombie {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  eyeMat: THREE.MeshBasicMaterial;
  skinMat: THREE.MeshStandardMaterial;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  baseSkinColor: THREE.Color;
  baseEyeColor: THREE.Color;
}

export interface ArticulatedPlayer {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  currentWeaponId: WeaponId;
  nameSprite: THREE.Sprite;
}

export interface ArticulatedRobot {
  group: THREE.Group;
  body: THREE.Group;
  head?: THREE.Group;
  leftLeg?: THREE.Group;
  rightLeg?: THREE.Group;
  rotors: THREE.Object3D[];
}

export interface WorldRefs {
  beaconLights: THREE.Object3D[];
  searchlightGroup: THREE.Group;
  radarDish: THREE.Object3D;
  shopHolo: THREE.Group;
  shopHoloMat: THREE.MeshStandardMaterial;
  shopLight: THREE.PointLight;
  shockGroup: THREE.Group;
  barrelMeshes: Map<string, THREE.Group>;
}

/**
 * Creates a sculpted organic zombie with realistic proportions, necrotic skin/bump maps,
 * sunken glowing eye sockets, snarling jaw with teeth, clawed fingers, and tattered clothes.
 */
export function buildZombieModel(kind: ZombieKind, mats: MaterialLibrary, tex: ProceduralTextureSet): ArticulatedZombie {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const scale =
    kind === 'boss' ? 1.78 : kind === 'brute' ? 1.44 : kind === 'runner' ? 0.94 : kind === 'spitter' ? 1.03 : 1.0;

  const skinHex =
    kind === 'boss'
      ? 0x452b2d
      : kind === 'runner'
        ? 0x82746c
        : kind === 'spitter'
          ? 0x677d4f
          : kind === 'brute'
            ? 0x525a50
            : 0x707864;
  const clothHex =
    kind === 'boss'
      ? 0x1b1518
      : kind === 'runner'
        ? 0x3b2121
        : kind === 'spitter'
          ? 0x585729
          : kind === 'brute'
            ? 0x1e2226
            : 0x2c3330;
  const eyeHex =
    kind === 'boss'
      ? 0xff1e2d
      : kind === 'runner'
        ? 0xff3020
        : kind === 'spitter'
          ? 0xa3ff2e
          : kind === 'brute'
            ? 0xff7a18
            : 0xe89b38;

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinHex,
    map: tex.zombieSkinMap,
    bumpMap: tex.zombieSkinBump,
    bumpScale: 0.06,
    roughness: kind === 'spitter' ? 0.34 : 0.72,
    metalness: 0.02,
  });
  const clothMat = new THREE.MeshStandardMaterial({
    color: clothHex,
    map: tex.clothMap,
    roughness: 0.94,
    metalness: 0.02,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: eyeHex });
  const bloodMat = new THREE.MeshStandardMaterial({ color: 0x3d090b, roughness: 0.52, metalness: 0.05 });
  const goreMat = new THREE.MeshStandardMaterial({ color: 0x240607, roughness: 0.78, metalness: 0.02 });
  const socketMat = new THREE.MeshStandardMaterial({ color: 0x0b0808, roughness: 0.9 });
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xbcb39c, roughness: 0.68 });

  // Soft grounded contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.35 * scale, 1.35 * scale), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.018;
  group.add(shadow);

  // Pelvis (sculpted tapered oval with torn belt/hem)
  const hips = new THREE.Mesh(new THREE.SphereGeometry(kind === 'brute' ? 0.28 : 0.2, 12, 10), clothMat);
  hips.scale.set(1.06, 0.74, 0.78);
  hips.position.y = 0.89;
  hips.castShadow = true;
  bodyGroup.add(hips);

  // Torn hanging jacket skirt scraps around waist
  for (let s = 0; s < 5; s++) {
    const a = (s / 5) * Math.PI * 2 + 0.3;
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.03), clothMat);
    flap.position.set(Math.sin(a) * (kind === 'brute' ? 0.27 : 0.19), 0.82, Math.cos(a) * (kind === 'brute' ? 0.2 : 0.14));
    flap.rotation.y = a;
    flap.rotation.x = 0.18;
    bodyGroup.add(flap);
  }

  // Gaunt tapered waist/abdomen leaning menacingly forward
  const abdomen = new THREE.Mesh(
    new THREE.CylinderGeometry(kind === 'brute' ? 0.25 : 0.165, kind === 'brute' ? 0.23 : 0.145, 0.32, 12),
    kind === 'spitter' ? skinMat : clothMat
  );
  abdomen.scale.set(1.06, 1, 0.76);
  abdomen.position.set(0, 1.08, 0.02);
  abdomen.rotation.x = kind === 'runner' ? 0.38 : 0.22;
  bodyGroup.add(abdomen);

  // Hunched broad ribcage / upper back
  const chest = new THREE.Mesh(
    new THREE.SphereGeometry(kind === 'brute' ? 0.35 : kind === 'runner' ? 0.215 : 0.255, 14, 12),
    clothMat
  );
  chest.scale.set(kind === 'brute' ? 1.18 : 1.06, 1.14, 0.74);
  chest.position.set(0, 1.35, 0.06);
  chest.rotation.x = kind === 'runner' ? 0.44 : 0.26;
  chest.castShadow = true;
  bodyGroup.add(chest);

  // Hunched upper spine/traps giving an authentic undead silhouette
  const hump = new THREE.Mesh(new THREE.SphereGeometry(kind === 'brute' ? 0.22 : 0.14, 10, 8), clothMat);
  hump.scale.set(1.25, 0.78, 0.9);
  hump.position.set(0, 1.52, -0.02);
  bodyGroup.add(hump);

  // Sinewy angled neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.095, 0.22, 10), skinMat);
  neck.position.set(0, 1.57, 0.13);
  neck.rotation.x = kind === 'runner' ? 0.72 : 0.52;
  bodyGroup.add(neck);

  // Subtle recessed chest wound & torn flesh ribcage (flush with torso — NO protruding ball!)
  if (kind === 'walker' || kind === 'runner') {
    const gash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.21), goreMat);
    gash.position.set(0, 1.34, 0.242);
    gash.rotation.x = chest.rotation.x - 0.12;
    bodyGroup.add(gash);
    // Faint dark blood streaks below gash
    const smear = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.18), bloodMat);
    smear.position.set(0.01, 1.18, 0.195);
    smear.rotation.x = abdomen.rotation.x - 0.08;
    bodyGroup.add(smear);
    // Tightly recessed pale bone ribs across the torn chest
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14 - r * 0.012, 0.018, 0.022), boneMat);
      rib.position.set(0, 1.39 - r * 0.052, 0.236 - r * 0.006);
      rib.rotation.x = chest.rotation.x;
      rib.rotation.z = (r % 2 === 0 ? 1 : -1) * 0.05;
      bodyGroup.add(rib);
    }
    // Torn fabric collar frame flanking the wound
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.025), clothMat);
      edge.position.set(side * 0.095, 1.34, 0.232);
      edge.rotation.x = chest.rotation.x;
      edge.rotation.z = side * 0.16;
      bodyGroup.add(edge);
    }
  } else if (kind === 'spitter') {
    const pustuleMat = new THREE.MeshPhysicalMaterial({
      color: 0x8be020,
      emissive: 0x3b6f00,
      emissiveIntensity: 1.25,
      roughness: 0.22,
      clearcoat: 0.9,
    });
    const blobs: Array<[number, number, number, number]> = [
      [-0.2, 1.46, 0.06, 0.11],
      [0.19, 1.42, 0.08, 0.095],
      [-0.08, 1.46, -0.14, 0.14],
      [0.12, 1.3, -0.13, 0.1],
      [0.03, 1.3, 0.2, 0.085],
    ];
    for (const [bx, by, bz, br] of blobs) {
      const sac = new THREE.Mesh(new THREE.SphereGeometry(br, 10, 8), pustuleMat);
      sac.scale.set(1.0, 0.85, 0.72);
      sac.position.set(bx, by, bz);
      bodyGroup.add(sac);
    }
  } else if (kind === 'brute' || kind === 'boss') {
    const isBoss = kind === 'boss';
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(isBoss ? 0.25 : 0.22, 12, 10),
        isBoss ? mats.polymerDark : mats.gunmetal
      );
      pauldron.scale.set(1.18, 0.72, 1.15);
      pauldron.position.set(side * (isBoss ? 0.42 : 0.39), 1.48, 0.05);
      pauldron.rotation.z = side * -0.35;
      bodyGroup.add(pauldron);
      if (isBoss) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 6), boneMat);
        spike.position.set(side * 0.47, 1.66, 0.02);
        spike.rotation.z = side * -0.58;
        const vent = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xff2a3a })
        );
        vent.position.set(side * 0.36, 1.48, -0.14);
        bodyGroup.add(spike, vent);
      }
    }
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.29, 0.44, 12), mats.polymerDark);
    vest.scale.set(1.18, 1, 0.86);
    vest.position.set(0, 1.33, 0.06);
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(isBoss ? 0.14 : 0.12, 10, 8),
      new THREE.MeshBasicMaterial({ color: isBoss ? 0xff1e2d : 0xff6e1a })
    );
    core.position.set(0, 1.36, -0.2);
    bodyGroup.add(vest, core);
    if (isBoss) {
      // Recessed glowing crimson chest fissure (flush, organic!)
      const fissure = new THREE.Mesh(
        new THREE.PlaneGeometry(0.11, 0.34),
        new THREE.MeshBasicMaterial({ color: 0xff2233 })
      );
      fissure.position.set(0, 1.34, 0.305);
      fissure.rotation.x = chest.rotation.x - 0.1;
      bodyGroup.add(fissure);
    }
  }

  // Gaunt, sinister sculpted head: narrow cranium, heavy slanted brow, deep sockets, pinned glowing eyes, bloody jaw
  const head = new THREE.Group();
  head.position.set(0, 1.62, 0.2);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.142, 14, 12), skinMat);
  skull.scale.set(0.84, 1.06, 1.04);
  skull.position.set(0, 0.075, 0);
  skull.castShadow = true;
  head.add(skull);

  // Heavy furrowed brow ridge casting shadow over eyes
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.036, 0.065), skinMat);
  brow.position.set(0, 0.118, 0.115);
  brow.rotation.x = 0.2;
  head.add(brow);

  // Sunken dark eye sockets with small sinister pinpoint pupils
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), socketMat);
    socket.scale.set(1.15, 0.62, 0.55);
    socket.position.set(side * 0.046, 0.088, 0.12);
    socket.rotation.z = side * -0.18;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), eyeMat);
    pupil.position.set(side * 0.046, 0.086, 0.136);
    head.add(socket, pupil);
  }

  // Dark gaunt nose recess
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.038, 4), socketMat);
  nose.rotation.x = Math.PI;
  nose.position.set(0, 0.045, 0.138);
  head.add(nose);

  // Recessed bloody gaping jaw with jagged teeth and blood smear on chin
  const mouthCavity = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.052, 0.05), goreMat);
  mouthCavity.position.set(0, -0.012, 0.112);
  const jaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.065, 6, 8), skinMat);
  jaw.rotation.z = Math.PI / 2;
  jaw.position.set(0, -0.052, 0.105);
  const chinBlood = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.065), bloodMat);
  chinBlood.position.set(0, -0.055, 0.146);
  head.add(mouthCavity, jaw, chinBlood);
  for (let t = -2; t <= 2; t++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.022, 4), boneMat);
    tooth.rotation.x = Math.PI;
    tooth.position.set(t * 0.018, 0.008, 0.136);
    head.add(tooth);
  }

  // Cracked riot helmet for Brute / bone crown horns for Boss
  if (kind === 'brute') {
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), mats.polymerDark);
    helmet.position.set(0, 0.095, -0.01);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.085, 12, 1, true, -0.9, 1.8), mats.opticGlass);
    visor.position.set(0, 0.085, 0.02);
    head.add(helmet, visor);
  } else if (kind === 'boss') {
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.22, 6), boneMat);
      horn.position.set(side * 0.1, 0.2, 0.02);
      horn.rotation.z = side * -0.45;
      horn.rotation.x = 0.25;
      head.add(horn);
    }
  }
  bodyGroup.add(head);

  // Articulated organic arms with proper elbowGroup hierarchy so arms reach forward menacingly (NEVER jazz hands!)
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * (kind === 'brute' ? 0.4 : 0.255), 1.44, 0.07);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(kind === 'brute' ? 0.125 : 0.078, 10, 8), clothMat);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(kind === 'brute' ? 0.086 : 0.05, 0.26, 6, 8), clothMat);
    upper.position.set(side * 0.015, -0.15, 0);

    // Elbow pivot swings slightly forward only (-0.32 rad) so total arm angle points menacingly AT the player
    const elbowGroup = new THREE.Group();
    elbowGroup.position.set(side * 0.015, -0.31, 0);
    elbowGroup.rotation.x = -0.32;

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(kind === 'brute' ? 0.074 : 0.044, 8, 8), skinMat);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(kind === 'brute' ? 0.076 : 0.04, 0.26, 6, 8), skinMat);
    fore.position.set(0, -0.16, 0);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(kind === 'brute' ? 0.072 : 0.044, 8, 8), bloodMat);
    hand.scale.set(0.85, 1.1, 0.72);
    hand.position.set(0, -0.31, 0.01);

    // Curved hooked claw fingers pointing down-forward along the forearm
    for (let f = -1; f <= 1; f++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.095, 5), boneMat);
      claw.rotation.x = Math.PI - 0.35;
      claw.rotation.z = f * 0.16;
      claw.position.set(f * 0.022, -0.37, 0.025);
      elbowGroup.add(claw);
    }

    elbowGroup.add(elbow, fore, hand);
    arm.add(shoulder, upper, elbowGroup);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  bodyGroup.add(leftArm, rightArm);

  // Organic tapered legs with knees and worn combat boots
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * (kind === 'brute' ? 0.17 : 0.115), 0.85, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(kind === 'brute' ? 0.108 : 0.072, 0.32, 6, 8), clothMat);
    thigh.position.y = -0.2;
    const knee = new THREE.Mesh(new THREE.SphereGeometry(kind === 'brute' ? 0.09 : 0.062, 8, 8), clothMat);
    knee.position.set(0, -0.41, 0.02);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(kind === 'brute' ? 0.088 : 0.056, 0.31, 6, 8), clothMat);
    shin.position.set(0, -0.6, -0.01);
    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(kind === 'brute' ? 0.082 : 0.058, 0.13, 6, 8), mats.polymerDark);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(0, -0.79, 0.07);

    leg.add(thigh, knee, shin, boot);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyGroup.add(leftLeg, rightLeg);

  bodyGroup.scale.setScalar(scale);

  // Clean overhead floating HP bar (shown only when damaged)
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.02 * scale + 0.14, 0);
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.085),
    new THREE.MeshBasicMaterial({ color: 0x0b0d10, side: THREE.DoubleSide })
  );
  const fillGeo = new THREE.PlaneGeometry(0.7, 0.052);
  fillGeo.translate(0.35, 0, 0);
  const hpBarFill = new THREE.Mesh(
    fillGeo,
    new THREE.MeshBasicMaterial({
      color: kind === 'boss' ? 0xff1e2d : kind === 'brute' ? 0xf59e0b : 0xef4444,
      side: THREE.DoubleSide,
    })
  );
  hpBarFill.position.set(-0.35, 0, 0.01);
  hpBarGroup.add(bg, hpBarFill);
  hpBarGroup.visible = false;
  group.add(hpBarGroup);

  return {
    group,
    bodyGroup,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    eyeMat,
    skinMat,
    hpBarFill,
    hpBarGroup,
    baseSkinColor: new THREE.Color(skinHex),
    baseEyeColor: new THREE.Color(eyeHex),
  };
}

function makeNameSprite(name: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(12, 15, 20, 0.78)';
  ctx.fillRect(24, 14, 208, 36);
  ctx.fillStyle = color;
  ctx.fillRect(24, 14, 6, 36);
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f1f5f9';
  ctx.fillText(name.slice(0, 14), 132, 39);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.8, 0.45, 1);
  sprite.position.set(0, 2.15, 0);
  return sprite;
}

export function buildTeammateModel(
  name: string,
  color: string,
  weaponId: WeaponId,
  mats: MaterialLibrary
): ArticulatedPlayer {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const accentMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25 });

  // Shadow disc
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.018;
  group.add(shadow);

  // Plate carrier torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.28), mats.sleeveCamo);
  torso.position.y = 1.18;
  torso.castShadow = true;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.33), mats.polymerDark);
  vest.position.y = 1.22;
  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.35), accentMat);
  patch.position.y = 1.38;
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.16), mats.polymerOlive);
  backpack.position.set(0, 1.22, 0.22);
  bodyGroup.add(torso, vest, patch, backpack);

  // Tactical helmet head
  const head = new THREE.Group();
  head.position.set(0, 1.56, 0);
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.25, 0.24), mats.gloveLeather);
  face.position.y = 0.1;
  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.19, 0.31), mats.polymerOlive);
  helmet.position.set(0, 0.17, 0);
  const nvg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.09), mats.gunmetal);
  nvg.position.set(0, 0.19, -0.18);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.07, 0.03), accentMat);
  visor.position.set(0, 0.12, -0.13);
  head.add(face, helmet, nvg, visor);
  bodyGroup.add(head);

  // Weapon mount right arm
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.22, 1.22, -0.12);
  const gun = buildThirdPersonWeapon(weaponId, mats);
  weaponMount.add(gun);
  bodyGroup.add(weaponMount);

  const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.46, 0.13), mats.sleeveCamo);
  lArm.position.set(-0.26, 1.18, -0.14);
  lArm.rotation.x = 1.05;
  bodyGroup.add(lArm);

  // Legs
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.13, 0.85, 0);
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.72, 0.17), mats.sleeveCamo);
    l.position.y = -0.36;
    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.13, 0.19), mats.polymerDark);
    knee.position.set(0, -0.38, -0.02);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.15, 0.25), mats.polymerDark);
    boot.position.set(0, -0.76, -0.04);
    leg.add(l, knee, boot);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyGroup.add(leftLeg, rightLeg);

  const nameSprite = makeNameSprite(name, color);
  group.add(nameSprite);

  return { group, bodyGroup, head, leftLeg, rightLeg, weaponMount, currentWeaponId: weaponId, nameSprite };
}

export function buildTurretModel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);

  // Tripod legs
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.85, 0.09), mats.turretMetal);
    leg.position.set(Math.sin(a) * 0.34, 0.38, Math.cos(a) * 0.34);
    leg.rotation.order = 'YXZ';
    leg.rotation.y = a;
    leg.rotation.x = -0.45;
    g.add(leg);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.24, 10), mats.polymerDark);
  hub.position.y = 0.78;
  g.add(hub);

  // Rotating turret head
  const head = new THREE.Group();
  head.name = 'turretHead';
  head.position.y = 1.04;
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.54), mats.turretMetal);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.34), mats.turretAccent);
  stripe.position.y = 0.08;
  const barrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.62, 10), mats.chromeSteel);
  barrelL.rotation.x = Math.PI / 2;
  barrelL.position.set(-0.08, 0, -0.46);
  const barrelR = barrelL.clone();
  barrelR.position.x = 0.08;
  const sensor = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), mats.beaconAmber);
  sensor.position.set(0, 0.19, -0.14);
  head.add(housing, stripe, barrelL, barrelR, sensor);
  g.add(head);

  return g;
}

export function buildRobotModel(kind: RobotKind, mats: MaterialLibrary): ArticulatedRobot {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const rotors: THREE.Object3D[] = [];
  group.add(body);

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(kind === 'mech' ? 2.1 : 1.05, kind === 'mech' ? 2.1 : 1.05), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  group.add(shadow);

  if (kind === 'collector') {
    const amberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42, metalness: 0.35 });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.78), amberMat);
    chassis.position.y = 0.24;
    chassis.castShadow = true;
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.48), mats.polymerDark);
    basket.position.set(0, 0.42, 0.08);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.06), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    eye.position.set(0, 0.29, -0.39);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6), mats.chromeSteel);
    antenna.position.set(-0.22, 0.52, 0.28);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    tip.position.set(-0.22, 0.74, 0.28);
    for (const side of [-1, 1]) {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.82), mats.polymerDark);
      tread.position.set(side * 0.34, 0.13, 0);
      body.add(tread);
    }
    body.add(chassis, basket, eye, antenna, tip);
    return { group, body, rotors };
  }

  if (kind === 'medic') {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.25 });
    const greenGlow = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 14), whiteMat);
    shell.scale.set(1.1, 0.82, 1.1);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 8, 20), mats.gunmetal);
    ring.rotation.x = Math.PI / 2;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.05), greenGlow);
    crossH.position.set(0, 0.02, -0.34);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.05), greenGlow);
    crossV.position.set(0, 0.02, -0.34);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), greenGlow);
    lens.position.set(0, -0.22, 0);
    body.add(shell, ring, crossH, crossV, lens);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.015, 0.04), mats.chromeSteel);
      blade.position.set(Math.cos(a) * 0.42, 0.08, Math.sin(a) * 0.42);
      body.add(blade);
      rotors.push(blade);
    }
    return { group, body, rotors };
  }

  if (kind === 'drone') {
    const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.56), mats.turretMetal);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.06), cyanGlow);
    visor.position.set(0, 0.01, -0.29);
    const barrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8), mats.chromeSteel);
    barrelL.rotation.x = Math.PI / 2;
    barrelL.position.set(-0.14, -0.11, -0.24);
    const barrelR = barrelL.clone();
    barrelR.position.x = 0.14;
    body.add(hull, visor, barrelL, barrelR);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.08), mats.gunmetal);
      arm.position.set(side * 0.34, 0.04, 0.02);
      const duct = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 14), mats.polymerDark);
      duct.rotation.x = Math.PI / 2;
      duct.position.set(side * 0.5, 0.06, 0.02);
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.015, 0.045), mats.chromeSteel);
      rotor.position.set(side * 0.5, 0.075, 0.02);
      body.add(arm, duct, rotor);
      rotors.push(rotor);
    }
    return { group, body, rotors };
  }

  // Heavy bipedal combat Mech (Era 4)
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.68 });
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4 });
  const head = new THREE.Group();
  head.position.set(0, 1.55, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.88, 0.94), armorMat);
  torso.castShadow = true;
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.48, 0.22), mats.polymerDark);
  chestPlate.position.set(0, 0.06, -0.45);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), cyanMat);
  core.position.set(0, 0.06, -0.55);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.08), cyanMat);
  visor.position.set(0, 0.34, -0.47);
  head.add(torso, chestPlate, core, visor);

  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.72), mats.gunmetal);
    pod.position.set(side * 0.78, 0.08, -0.18);
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.92, 10), mats.chromeSteel);
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(side * 0.78, 0.06, -0.68);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), cyanMat);
    cap.position.set(side * 0.78, 0.06, -1.14);
    head.add(pod, cannon, cap);
  }
  body.add(head);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.62), mats.polymerDark);
  pelvis.position.set(0, 1.02, 0);
  body.add(pelvis);

  const makeMechLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.36, 0.96, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.56, 0.3), armorMat);
    upper.position.set(0, -0.26, 0);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.34), mats.gunmetal);
    lower.position.set(0, -0.68, 0.05);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.62), mats.polymerDark);
    foot.position.set(0, -0.92, -0.04);
    leg.add(upper, lower, foot);
    return leg;
  };
  const leftLeg = makeMechLeg(-1);
  const rightLeg = makeMechLeg(1);
  body.add(leftLeg, rightLeg);

  return { group, body, head, leftLeg, rightLeg, rotors };
}

export function buildPickupModel(kind: PickupKind, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const color = kind === 'ammo' ? 0x22c55e : kind === 'cash' ? 0xfbbf24 : 0xef4444;
  const glowMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.36, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.44, 18), glowMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'pickupSpin';
  bodyGroup.position.y = 0.42;

  if (kind === 'ammo') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.28), new THREE.MeshStandardMaterial({ color: 0x1e4d2b, roughness: 0.52, metalness: 0.35 }));
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.3), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
    stripe.position.y = 0.04;
    bodyGroup.add(box, stripe);
  } else if (kind === 'cash') {
    const caseBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.28), new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.38, metalness: 0.55 }));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.3), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    bodyGroup.add(caseBox, band);
  } else {
    const kit = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.24), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 }));
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.26), mats.beaconRed);
    const cv = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.26), mats.beaconRed);
    bodyGroup.add(kit, ch, cv);
  }
  g.add(bodyGroup);
  return g;
}

export function buildMineModel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.09, 12), mats.polymerOlive);
  base.position.y = 0.045;
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2233 }));
  led.name = 'mineLed';
  led.position.y = 0.11;
  g.add(base, led);
  return g;
}

function buildBarrel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.18, 14), mats.redBarrel);
  body.position.y = 0.59;
  body.castShadow = true;
  body.receiveShadow = true;
  const rib1 = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.026, 6, 16), mats.hazard);
  rib1.rotation.x = Math.PI / 2;
  rib1.position.y = 0.34;
  const rib2 = rib1.clone();
  rib2.position.y = 0.84;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 14), mats.gunmetal);
  cap.position.y = 1.18;
  g.add(shadow, body, rib1, rib2, cap);
  return g;
}

function buildContainer(o: ObstacleBox, mats: MaterialLibrary, tex: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: o.color || '#6b3328',
    map: tex.containerMap,
    roughness: 0.62,
    metalness: 0.42,
    bumpMap: tex.containerBump,
    bumpScale: 0.09,
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), mat);
  box.position.y = o.h * 0.5;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  // Corner steel posts & hazard band
  const trim = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.08, 0.16, o.d + 0.08), mats.gunmetal);
  trim.position.y = o.h - 0.08;
  const base = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.08, 0.16, o.d + 0.08), mats.gunmetal);
  base.position.y = 0.08;
  g.add(trim, base);
  return g;
}

function buildArmoredTruck(o: ObstacleBox, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const armorMat = new THREE.MeshStandardMaterial({ color: o.color || '#454c40', roughness: 0.64, metalness: 0.35 });
  // Lower chassis
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.95, 5.4), armorMat);
  hull.position.set(0, 0.85, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  // Cabin + rear cargo canopy
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.92, 2.2), armorMat);
  cab.position.set(0, 1.72, -0.35);
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.15, 2.45), mats.polymerOlive);
  cargo.position.set(0, 1.82, 1.55);
  // Tinted armored windshield
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.45, 0.08), mats.opticGlass);
  glass.position.set(0, 1.8, -1.46);
  // Heavy tread wheels (4)
  const wheelCoords: Array<[number, number]> = [
    [-1.22, -1.8],
    [1.22, -1.8],
    [-1.22, 1.6],
    [1.22, 1.6],
  ];
  for (const [wx, wz] of wheelCoords) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.38, 12), mats.polymerDark);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, 0.5, wz);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.41, 8), mats.gunmetalLight);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, 0.5, wz);
    g.add(tire, rim);
  }
  // Glowing headlights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffe4ad });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat);
  hlL.position.set(-0.78, 0.98, -2.71);
  const hlR = hlL.clone();
  hlR.position.x = 0.78;
  // Roof turret ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 8, 14), mats.gunmetal);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, 2.22, -0.3);
  g.add(hull, cab, cargo, glass, hlL, hlR, ring);
  return g;
}

function buildBunkerFacade(o: ObstacleBox, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  // Massive sloped reinforced concrete bunker body
  const main = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), mats.concrete);
  main.position.y = o.h * 0.5;
  main.castShadow = true;
  main.receiveShadow = true;
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.6, 0.72, o.d + 0.45), mats.concrete);
  parapet.position.y = o.h + 0.36;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.1, 0.28, 0.28), mats.hazard);
  trim.position.set(0, o.h - 0.18, o.d * 0.5 + 0.06);
  // Recessed twin heavy steel blast doors
  const frame = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.6, 0.45), mats.gunmetal);
  frame.position.set(0, 1.8, o.d * 0.5 + 0.05);
  const doorL = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.2, 0.24), mats.polymerDark);
  doorL.position.set(-1.55, 1.65, o.d * 0.5 + 0.16);
  const doorR = doorL.clone();
  doorR.position.x = 1.55;
  const doorHazard = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.26, 0.32), mats.hazard);
  doorHazard.position.set(0, 3.6, o.d * 0.5 + 0.14);
  // Glowing bunker entry slit lights
  const slitL = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.32, 0.18), new THREE.MeshBasicMaterial({ color: 0xff6b35 }));
  slitL.position.set(-5.8, 3.9, o.d * 0.5 + 0.08);
  const slitR = slitL.clone();
  slitR.position.x = 5.8;
  // Side buttress fins
  for (const bx of [-7.6, -4.0, 4.0, 7.6]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.9, o.h, 1.2), mats.concrete);
    fin.position.set(bx, o.h * 0.5, o.d * 0.5 + 0.4);
    fin.castShadow = true;
    g.add(fin);
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mats.beaconRed);
  beacon.position.set(0, o.h + 1.0, o.d * 0.5 - 0.2);
  const signPost = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.58, 0.18), mats.polymerDark);
  signPost.position.set(0, 4.45, o.d * 0.5 + 0.18);
  const signGlow = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  signGlow.position.set(0, 4.45, o.d * 0.5 + 0.22);
  g.add(main, parapet, trim, frame, doorL, doorR, doorHazard, slitL, slitR, beacon, signPost, signGlow);
  return g;
}

function buildRadarTower(o: ObstacleBox, mats: MaterialLibrary): { group: THREE.Group; dish: THREE.Object3D } {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), mats.concrete);
  base.position.y = o.h * 0.5;
  base.castShadow = true;
  base.receiveShadow = true;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.52, 8.6, 6), mats.gunmetal);
  mast.position.y = o.h + 4.3;
  mast.castShadow = true;
  // Cross collar & steel braces on mast
  for (const by of [3.2, 5.6, 7.8]) {
    const brace = new THREE.Mesh(new THREE.TorusGeometry(0.56 - by * 0.032, 0.045, 6, 8), mats.polymerDark);
    brace.rotation.x = Math.PI / 2;
    brace.position.y = o.h + by;
    g.add(brace);
  }
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.45, 10), mats.polymerOlive);
  collar.position.y = o.h + 8.5;

  const dishPivot = new THREE.Group();
  dishPivot.position.y = o.h + 9.2;

  const dishCup = new THREE.Group();
  dishCup.rotation.x = -0.52; // aim upward toward twilight sky
  const dishMat = new THREE.MeshStandardMaterial({
    color: 0x6b7685,
    roughness: 0.72,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  const R = 2.05;
  const theta = Math.PI * 0.34;
  // Bowl opens along +Y in SphereGeometry; rotate X by +PI/2 so it opens along +Z
  const dish = new THREE.Mesh(new THREE.SphereGeometry(R, 18, 10, 0, Math.PI * 2, 0, theta), dishMat);
  dish.rotation.x = Math.PI / 2;
  dish.position.z = -Math.cos(theta) * R;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(Math.sin(theta) * R, 0.065, 8, 22), mats.gunmetal);
  // Torus lies in XY plane facing +Z by default — perfectly flush with dish lip!
  rim.position.z = 0;
  const backHub = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.55, 8), mats.polymerDark);
  backHub.rotation.x = Math.PI / 2;
  backHub.position.z = -Math.cos(theta) * R - 0.12;
  const feedHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.09, 1.55, 8), mats.gunmetalLight);
  feedHorn.rotation.x = Math.PI / 2;
  feedHorn.position.z = 0.25;
  const feedTip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mats.beaconAmber);
  feedTip.position.z = 1.05;
  dishCup.add(dish, rim, backHub, feedHorn, feedTip);

  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), mats.beaconRed);
  lamp.position.set(0, 1.55, 0);
  dishPivot.add(dishCup, lamp);
  g.add(base, mast, collar, dishPivot);
  return { group: g, dish: dishPivot };
}

function buildBarracksBuilding(o: ObstacleBox, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: o.color || '#444b3e', roughness: 0.85, metalness: 0.18 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), wallMat);
  body.position.y = o.h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.5, 0.32, o.d + 0.5), mats.gunmetal);
  roof.position.y = o.h + 0.16;
  const ac = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 1.6), mats.gunmetalLight);
  ac.position.set(0, o.h + 0.68, -2.0);
  // Tinted illuminated window strip facing courtyard (-X)
  const winGlow = new THREE.MeshBasicMaterial({ color: 0xfcd34d, transparent: true, opacity: 0.72 });
  for (let wz = -3.4; wz <= 3.4; wz += 2.25) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 1.45), winGlow);
    win.position.set(-o.w * 0.5 - 0.02, 2.2, wz);
    g.add(win);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 1.3), mats.polymerDark);
  door.position.set(-o.w * 0.5 - 0.04, 1.1, 0);
  g.add(body, roof, ac, door);
  return g;
}

function buildAmmoStation(o: ObstacleBox, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1d432b, roughness: 0.52, metalness: 0.38 });
  const kiosk = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), bodyMat);
  kiosk.position.y = o.h * 0.5;
  kiosk.castShadow = true;
  kiosk.receiveShadow = true;
  const topLed = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.12, 0.14, o.d + 0.12), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  topLed.position.y = o.h + 0.07;
  const boxL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.36, 0.42), mats.polymerOlive);
  boxL.position.set(-0.4, o.h + 0.32, 0);
  const boxR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.36), mats.brass);
  boxR.position.set(0.38, o.h + 0.28, 0.04);
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.32, 24),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.03;
  g.add(kiosk, topLed, boxL, boxR, halo);
  return g;
}

function buildWatchtowerLandmark(mats: MaterialLibrary): { group: THREE.Group; searchlight: THREE.Group; beacon: THREE.Mesh } {
  const g = new THREE.Group();
  // Matches ARENA_OBSTACLES tower_p1..p4 at (-15, 22.6)
  g.position.set(-15, 0, 22.6);

  // Guardhouse platform above the 4 pillars (matches ARENA_OBSTACLES tower_p1..p4)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.45, 5.0), mats.concrete);
  deck.position.y = 8.9;
  const railN = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.0, 0.22), mats.gunmetal);
  railN.position.set(0, 9.6, -2.38);
  const railS = railN.clone();
  railS.position.z = 2.38;
  const railE = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.0, 5.0), mats.gunmetal);
  railE.position.set(2.38, 9.6, 0);
  const railW = railE.clone();
  railW.position.x = -2.38;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.35, 5.4), mats.polymerOlive);
  roof.position.y = 12.1;
  // Corner roof posts
  for (const sx of [-2.2, 2.2]) {
    for (const sz of [-2.2, 2.2]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.0, 0.24), mats.gunmetal);
      p.position.set(sx, 10.6, sz);
      g.add(p);
    }
  }

  // Red aircraft warning beacon atop roof
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), mats.beaconRed);
  beacon.position.y = 12.55;

  // Cross bracing struts spanning full pillar height (grounded at y=0 up to deck y=8.9)
  const makeBrace = (y: number, rotZ: number, zOff: number) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.9, 0.14), mats.gunmetal);
    b.position.set(0, y, zOff);
    b.rotation.z = rotZ;
    return b;
  };
  g.add(makeBrace(2.4, 0.68, -1.8), makeBrace(2.4, -0.68, -1.8));
  g.add(makeBrace(6.4, 0.68, -1.8), makeBrace(6.4, -0.68, -1.8));
  g.add(makeBrace(2.4, 0.68, 1.8), makeBrace(2.4, -0.68, 1.8));
  g.add(makeBrace(6.4, 0.68, 1.8), makeBrace(6.4, -0.68, 1.8));

  // Access ladder up the east face
  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 9.0, 0.08), mats.gunmetalLight);
  railL.position.set(2.15, 4.5, -0.35);
  const railR = railL.clone();
  railR.position.z = 0.35;
  g.add(railL, railR);
  for (let ry = 0.5; ry < 8.8; ry += 0.55) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.7), mats.gunmetalLight);
    rung.position.set(2.15, ry, 0);
    g.add(rung);
  }

  // Rotating volumetric searchlight cone
  const searchlight = new THREE.Group();
  searchlight.position.set(0, 10.2, 0);
  const coneGeo = new THREE.ConeGeometry(4.2, 24, 16, 1, true);
  coneGeo.translate(0, -12, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffd27d,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.rotation.x = 1.05;
  searchlight.add(cone);

  g.add(deck, railN, railS, railE, railW, roof, beacon, searchlight);
  return { group: g, searchlight, beacon };
}

function buildFloodlightTower(x: number, z: number, yaw: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 8.6, 8), mats.gunmetal);
  pole.position.y = 4.3;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 0.24), mats.gunmetal);
  bar.position.y = 8.4;
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffedd0 });
  const lampL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.36, 0.22), lampMat);
  lampL.position.set(-0.62, 8.55, 0.14);
  lampL.rotation.x = 0.45;
  const lampR = lampL.clone();
  lampR.position.x = 0.62;
  g.add(pole, bar, lampL, lampR);
  return g;
}

export function buildQuarantineWorld(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  tex: ProceduralTextureSet,
  barrelIds: Array<{ id: string; x: number; z: number }>
): WorldRefs {
  const beaconLights: THREE.Object3D[] = [];

  // 1. Extended outer mossy forest floor (organic transition beyond fence!)
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.forestGroundMap,
      roughness: 0.96,
      metalness: 0.02,
    })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.04;
  scene.add(outerGround);

  // 2. Playable military damp asphalt courtyard
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2, ARENA_HALF_SIZE * 2), mats.asphalt);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Subtle painted helipad/quarantine marking ring near center
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(4.2, 4.48, 40),
    new THREE.MeshBasicMaterial({ color: 0xd9a441, transparent: true, opacity: 0.35, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.022, -2.2);
  scene.add(ring);

  // 3. Perimeter barbed-wire chain-link fence & concrete curb around arena
  const fenceH = 3.2;
  const side = ARENA_HALF_SIZE * 2;
  const fenceMat = new THREE.MeshStandardMaterial({
    color: 0x2e353d,
    metalness: 0.65,
    roughness: 0.55,
    wireframe: true,
    transparent: true,
    opacity: 0.62,
  });
  const walls: Array<[number, number, number, number, number]> = [
    [0, -ARENA_HALF_SIZE, side, fenceH, 0],
    [0, ARENA_HALF_SIZE, side, fenceH, 0],
    [-ARENA_HALF_SIZE, 0, side, fenceH, Math.PI / 2],
    [ARENA_HALF_SIZE, 0, side, fenceH, Math.PI / 2],
  ];
  for (const [wx, wz, len, h, ry] of walls) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(len, 0.85, 0.65), mats.concrete);
    curb.position.set(wx, 0.425, wz);
    curb.rotation.y = ry;
    curb.receiveShadow = true;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, h - 0.8, 22, 4), fenceMat);
    mesh.position.set(wx, 0.85 + (h - 0.8) / 2, wz);
    mesh.rotation.y = ry;
    scene.add(curb, mesh);
  }

  // 4. All collision-matched ARENA_OBSTACLES
  const shopHolo = new THREE.Group();
  const shopHoloMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.0,
    roughness: 0.2,
    metalness: 0.4,
  });
  let radarDish: THREE.Object3D = new THREE.Object3D();

  for (const o of ARENA_OBSTACLES) {
    let obj: THREE.Object3D;
    if (o.kind === 'bunker') {
      obj = buildBunkerFacade(o, mats);
    } else if (o.kind === 'radar') {
      const r = buildRadarTower(o, mats);
      radarDish = r.dish;
      obj = r.group;
    } else if (o.kind === 'barracks') {
      obj = buildBarracksBuilding(o, mats);
    } else if (o.kind === 'station') {
      obj = buildAmmoStation(o, mats);
    } else if (o.kind === 'container') {
      obj = buildContainer(o, mats, tex);
    } else if (o.kind === 'truck') {
      obj = buildArmoredTruck(o, mats);
    } else if (o.kind === 'concrete') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), mats.concrete);
      m.position.y = o.h * 0.5;
      m.castShadow = true;
      m.receiveShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.04, 0.16, o.d + 0.04), mats.hazard);
      stripe.position.y = o.h - 0.12;
      const g = new THREE.Group();
      g.add(m, stripe);
      obj = g;
    } else if (o.kind === 'sandbag') {
      const g = new THREE.Group();
      const rows = 3;
      const cols = Math.max(2, Math.round(Math.max(o.w, o.d) / 0.82));
      const horiz = o.w >= o.d;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const bag = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 0.78 : 0.9, 0.31, horiz ? 0.9 : 0.78), mats.sandbag);
          const off = (c - (cols - 1) * 0.5) * 0.82 + (r % 2 === 0 ? 0 : 0.08);
          bag.position.set(horiz ? off : 0, 0.16 + r * 0.3, horiz ? 0 : off);
          bag.castShadow = true;
          bag.receiveShadow = true;
          g.add(bag);
        }
      }
      obj = g;
    } else if (o.kind === 'pillar') {
      const g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), mats.gunmetal);
      m.position.y = o.h * 0.5;
      m.castShadow = true;
      const footing = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.35, 0.35, o.d + 0.35), mats.concrete);
      footing.position.y = 0.175;
      g.add(m, footing);
      obj = g;
    } else {
      // Supply crate / armory box
      const m = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), mats.crate);
      m.position.y = o.h * 0.5;
      m.castShadow = true;
      m.receiveShadow = true;
      const g = new THREE.Group();
      g.add(m);
      if (o.id === 'supply_crate') {
        // Lit Armory & Era Upgrade Terminal with dynamic Era-tinted hologram
        const trim = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.1, 0.1, o.d + 0.1), shopHoloMat);
        trim.position.y = o.h + 0.04;
        g.add(trim);
        shopHolo.position.set(0, 1.95, 0);
        const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), shopHoloMat);
        const haloRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.55, 0.025, 8, 24),
          shopHoloMat
        );
        haloRing.rotation.x = Math.PI / 2;
        shopHolo.add(diamond, haloRing);
        g.add(shopHolo);
        beaconLights.push(trim);
      }
      obj = g;
    }

    obj.position.set(o.x, 0, o.z);
    scene.add(obj);
  }

  // Bunker Shock Barrier electrical coil posts (visible when shockBarrierLevel > 0)
  const shockGroup = new THREE.Group();
  shockGroup.visible = false;
  const arcMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });
  for (const px of [-9.5, -4.8, 0, 4.8, 9.5]) {
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.65, 8), mats.gunmetal);
    pylon.position.set(px, 0.825, -20.2);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0x06b6d4 }));
    orb.position.set(px, 1.72, -20.2);
    shockGroup.add(pylon, orb);
  }
  const railBar = new THREE.Mesh(new THREE.BoxGeometry(19.0, 0.07, 0.07), arcMat);
  railBar.position.set(0, 1.68, -20.2);
  shockGroup.add(railBar);
  scene.add(shockGroup);

  // Warm overhead pool light specifically over the Armory crate (dynamically recolored per Era!)
  const shopLight = new THREE.PointLight(0xffb44c, 18, 18, 1.5);
  shopLight.position.set(SHOP_CRATE_POS.x, 3.8, SHOP_CRATE_POS.z);
  scene.add(shopLight);

  // 5. Central Watchtower Landmark
  const tower = buildWatchtowerLandmark(mats);
  scene.add(tower.group);
  beaconLights.push(tower.beacon);

  // 6. Floodlight towers in opposite corners (warm/cool drama)
  scene.add(buildFloodlightTower(22, -22, -Math.PI * 0.75, mats));
  scene.add(buildFloodlightTower(-22, 22, Math.PI * 0.25, mats));
  scene.add(buildFloodlightTower(22, 22, Math.PI * 0.75, mats));

  // 7. Shootable explosive red barrels
  const barrelMeshes = new Map<string, THREE.Group>();
  for (const b of barrelIds) {
    const bm = buildBarrel(mats);
    bm.position.set(b.x, 0, b.z);
    scene.add(bm);
    barrelMeshes.set(b.id, bm);
  }

  // 8. Layered misty forested mountain/hill ridges encircling the valley (replaces boxy skyscrapers so moon shines cleanly!)
  const dummy = new THREE.Object3D();
  const ridgeGeo = new THREE.ConeGeometry(26, 22, 7);
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x151e26, roughness: 0.98, metalness: 0.0 });
  const ridges = new THREE.InstancedMesh(ridgeGeo, ridgeMat, 22);
  let seed = 4219;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 22; i++) {
    const angle = (i / 22) * Math.PI * 2 + (nextRand() - 0.5) * 0.14;
    const dist = 88 + nextRand() * 24;
    const sx = 1.2 + nextRand() * 1.1;
    const sy = 0.65 + nextRand() * 0.72;
    dummy.position.set(Math.cos(angle) * dist, 7.5 * sy - 2.0, Math.sin(angle) * dist);
    dummy.scale.set(sx, sy, 0.8 + nextRand() * 0.6);
    dummy.rotation.set(0, angle + Math.PI / 2, (nextRand() - 0.5) * 0.08);
    dummy.updateMatrix();
    ridges.setMatrixAt(i, dummy.matrix);
  }
  ridges.instanceMatrix.needsUpdate = true;
  ridges.computeBoundingSphere();
  scene.add(ridges);

  // Dense realistic 5-tier spruce/pine forest with jagged branch silhouettes encircling the compound
  const treeCount = 108;
  const pineTrunkGeo = new THREE.CylinderGeometry(0.18, 0.44, 5.4, 8);
  const pineTierGeo = new THREE.ConeGeometry(2.65, 3.25, 14, 3);
  // Sculpt organic jagged drooping spruce boughs directly on the geometry vertices
  const posAttr = pineTierGeo.attributes.position;
  for (let v = 0; v < posAttr.count; v++) {
    const vx = posAttr.getX(v);
    const vy = posAttr.getY(v);
    const vz = posAttr.getZ(v);
    const r = Math.hypot(vx, vz);
    if (r > 0.15) {
      const ang = Math.atan2(vz, vx);
      const lobe = 0.84 + Math.sin(ang * 7) * 0.16 + Math.cos(ang * 3) * 0.08;
      posAttr.setX(v, vx * lobe);
      posAttr.setZ(v, vz * lobe);
      // Slight downward droop on outer branch tips
      if (vy < 0.2) {
        posAttr.setY(v, vy - Math.max(0, lobe - 0.86) * 0.75);
      }
    }
  }
  pineTierGeo.computeVertexNormals();

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.barkMap,
    bumpMap: tex.barkBump,
    bumpScale: 0.09,
    roughness: 0.96,
    metalness: 0.01,
  });
  const needleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    bumpMap: tex.forestGroundMap,
    bumpScale: 0.08,
    roughness: 0.9,
    metalness: 0.0,
  });
  const trunks = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, treeCount);
  const boughs = new THREE.InstancedMesh(pineTierGeo, needleMat, treeCount * 5);
  const pinePalette = [
    new THREE.Color(0x112419),
    new THREE.Color(0x162b1d),
    new THREE.Color(0x1c3422),
    new THREE.Color(0x0e1d14),
    new THREE.Color(0x213524),
  ];

  let bIdx = 0;
  for (let i = 0; i < treeCount; i++) {
    const ring = i < 36 ? 0 : i < 68 ? 1 : i < 90 ? 2 : 3;
    const ringCount = ring === 0 ? 36 : ring === 1 ? 32 : ring === 2 ? 22 : 18;
    const localIdx = ring === 0 ? i : ring === 1 ? i - 36 : ring === 2 ? i - 68 : i - 90;
    const baseAngle = (localIdx / ringCount) * Math.PI * 2;
    const angle = baseAngle + (nextRand() - 0.5) * 0.14;
    const minDist = ring === 0 ? 35.0 : ring === 1 ? 42.5 : ring === 2 ? 52.0 : 63.0;
    const dist = minDist + nextRand() * 6.5;

    // Keep trees cleanly outside the 64x64 square fence (+2.8m margin)
    let tx = Math.cos(angle) * dist;
    let tz = Math.sin(angle) * dist;
    if (Math.abs(tx) < ARENA_HALF_SIZE + 2.8 && Math.abs(tz) < ARENA_HALF_SIZE + 2.8) {
      if (Math.abs(tx) > Math.abs(tz)) tx = Math.sign(tx) * (ARENA_HALF_SIZE + 3.2 + nextRand() * 4);
      else tz = Math.sign(tz) * (ARENA_HALF_SIZE + 3.2 + nextRand() * 4);
    }

    const s = 0.88 + nextRand() * 0.72;
    const leanX = (nextRand() - 0.5) * 0.05;
    const leanZ = (nextRand() - 0.5) * 0.05;

    dummy.position.set(tx, 2.5 * s, tz);
    dummy.scale.set(s * 0.9, s * 1.15, s * 0.9);
    dummy.rotation.set(leanX, nextRand() * Math.PI * 2, leanZ);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const tint = pinePalette[Math.floor(nextRand() * pinePalette.length)];
    // 5 dense overlapping jagged tiers starting low for lush natural forest wall
    const tierData: Array<[number, number, number]> = [
      [3.1, 1.24, 0.9],
      [4.9, 1.04, 0.88],
      [6.6, 0.86, 0.86],
      [8.2, 0.68, 0.88],
      [9.7, 0.44, 0.96],
    ];
    for (let t = 0; t < 5; t++) {
      const [ty, tw, th] = tierData[t];
      dummy.position.set(tx + (nextRand() - 0.5) * 0.18, ty * s, tz + (nextRand() - 0.5) * 0.18);
      dummy.scale.set(tw * s, th * s, tw * s);
      dummy.rotation.set(leanX + (nextRand() - 0.5) * 0.08, nextRand() * Math.PI * 2, leanZ + (nextRand() - 0.5) * 0.08);
      dummy.updateMatrix();
      boughs.setMatrixAt(bIdx, dummy.matrix);
      boughs.setColorAt(bIdx, tint);
      bIdx++;
    }
  }
  trunks.instanceMatrix.needsUpdate = true;
  boughs.instanceMatrix.needsUpdate = true;
  if (boughs.instanceColor) boughs.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  boughs.computeBoundingSphere();
  scene.add(trunks, boughs);

  // Forest undergrowth shrubs & ferns creeping right along the perimeter fence
  const shrubGeo = new THREE.DodecahedronGeometry(0.95, 1);
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 });
  const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, 80);
  for (let i = 0; i < 80; i++) {
    const sideIdx = i % 4;
    const posAlong = (nextRand() - 0.5) * (ARENA_HALF_SIZE * 2 + 8);
    const out = ARENA_HALF_SIZE + 0.8 + nextRand() * 9.5;
    let sx = 0;
    let sz = 0;
    if (sideIdx === 0) { sx = posAlong; sz = -out; }
    else if (sideIdx === 1) { sx = posAlong; sz = out; }
    else if (sideIdx === 2) { sx = -out; sz = posAlong; }
    else { sx = out; sz = posAlong; }

    // Occasional bush poking inside just past the fence curb
    if (i % 5 === 0) {
      const pullIn = ARENA_HALF_SIZE - 0.9;
      if (sideIdx === 0) sz = -pullIn;
      else if (sideIdx === 1) sz = pullIn;
      else if (sideIdx === 2) sx = -pullIn;
      else sx = pullIn;
    }

    const ss = 0.65 + nextRand() * 0.95;
    dummy.position.set(sx, 0.35 * ss, sz);
    dummy.scale.set(ss * 1.25, ss * 0.72, ss * 1.15);
    dummy.rotation.set(nextRand() * 0.4, nextRand() * Math.PI * 2, nextRand() * 0.4);
    dummy.updateMatrix();
    shrubs.setMatrixAt(i, dummy.matrix);
    shrubs.setColorAt(i, pinePalette[Math.floor(nextRand() * pinePalette.length)]);
  }
  shrubs.instanceMatrix.needsUpdate = true;
  if (shrubs.instanceColor) shrubs.instanceColor.needsUpdate = true;
  shrubs.computeBoundingSphere();
  scene.add(shrubs);

  // Mossy boulders & forest rock outcrops
  const rockGeo = new THREE.DodecahedronGeometry(1.1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x45494a, map: tex.concreteMap, bumpMap: tex.concreteBump, bumpScale: 0.06, roughness: 0.92 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 36);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + nextRand() * 0.2;
    const d = (ARENA_HALF_SIZE + 5) + nextRand() * 14;
    const rs = 0.7 + nextRand() * 1.3;
    dummy.position.set(Math.cos(a) * d, 0.25 * rs, Math.sin(a) * d);
    dummy.scale.set(rs * 1.3, rs * 0.65, rs * 1.1);
    dummy.rotation.set(nextRand() * 0.5, Math.PI * 2 * nextRand(), nextRand() * 0.5);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();
  scene.add(rocks);

  return {
    beaconLights,
    searchlightGroup: tower.searchlight,
    radarDish,
    shopHolo,
    shopHoloMat,
    shopLight,
    shockGroup,
    barrelMeshes,
  };
}
