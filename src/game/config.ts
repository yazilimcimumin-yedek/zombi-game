import { ObstacleBox, ShopItemSpec, WeaponId, WeaponSpec, ZombieKind } from './types';

export const ARENA_HALF_SIZE = 32; // playable compound is 64m x 64m inside extended 220m terrain
export const MAX_PLAYERS_PER_ROOM = 4;
export const MAX_TURRETS = 4;
export const PLAYER_RADIUS = 0.45;
export const PLAYER_HEIGHT = 1.75;
export const PLAYER_EYE_HEIGHT = 1.58;
export const PLAYER_BASE_SPEED = 5.8;
export const PLAYER_SPRINT_MULT = 1.48;
export const PLAYER_CROUCH_MULT = 0.58;
export const GRAVITY = 22.0;
export const JUMP_VELOCITY = 7.4;

export const SHOP_CRATE_POS = { x: 0, z: -2.2 };
export const SHOP_INTERACT_RADIUS = 4.2;

export const PLAYER_COLORS = ['#f59e0b', '#38bdf8', '#22c55e', '#f43f5e'];

export const SPAWN_SLOTS = [
  { x: -3.2, z: 4.0, yaw: 0 },
  { x: 3.2, z: 4.0, yaw: 0 },
  { x: -1.8, z: 6.5, yaw: 0 },
  { x: 1.8, z: 6.5, yaw: 0 },
];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  m9: {
    id: 'm9',
    name: 'M9 Taktik',
    role: 'Yarı Otomatik Tabanca',
    price: 0,
    damage: 34,
    headshotMult: 2.35,
    fireRate: 5.5,
    magSize: 15,
    reserveStart: 90,
    reserveMax: 150,
    reloadTime: 1.35,
    spread: 0.016,
    adsSpread: 0.006,
    moveSpread: 0.018,
    recoilPitch: 0.022,
    recoilYaw: 0.008,
    pellets: 1,
    range: 75,
    automatic: false,
    adsFov: 60,
    killBonus: 1.15,
    slotIndex: 0,
    penetration: 1,
  },
  mp5: {
    id: 'mp5',
    name: 'MP5-K',
    role: 'Hızlı Hafif Makineli',
    price: 650,
    damage: 25,
    headshotMult: 2.0,
    fireRate: 12.2,
    magSize: 30,
    reserveStart: 180,
    reserveMax: 300,
    reloadTime: 1.75,
    spread: 0.032,
    adsSpread: 0.012,
    moveSpread: 0.02,
    recoilPitch: 0.014,
    recoilYaw: 0.011,
    pellets: 1,
    range: 65,
    automatic: true,
    adsFov: 56,
    killBonus: 1.0,
    slotIndex: 1,
    penetration: 1,
  },
  m4a1: {
    id: 'm4a1',
    name: 'M4A1 Karabin',
    role: 'Dengeli Taarruz Tüfeği',
    price: 1200,
    damage: 42,
    headshotMult: 2.25,
    fireRate: 8.6,
    magSize: 30,
    reserveStart: 180,
    reserveMax: 300,
    reloadTime: 2.05,
    spread: 0.024,
    adsSpread: 0.005,
    moveSpread: 0.022,
    recoilPitch: 0.019,
    recoilYaw: 0.009,
    pellets: 1,
    range: 110,
    automatic: true,
    adsFov: 50,
    killBonus: 1.0,
    slotIndex: 2,
    penetration: 1,
  },
  benelli: {
    id: 'benelli',
    name: 'Benelli M4',
    role: 'Yakın Mesafe Pompalı',
    price: 1450,
    damage: 26,
    headshotMult: 1.7,
    fireRate: 1.55,
    magSize: 8,
    reserveStart: 48,
    reserveMax: 80,
    reloadTime: 2.35,
    spread: 0.072,
    adsSpread: 0.048,
    moveSpread: 0.02,
    recoilPitch: 0.068,
    recoilYaw: 0.022,
    pellets: 8,
    range: 34,
    automatic: false,
    adsFov: 58,
    killBonus: 1.05,
    slotIndex: 3,
    penetration: 1,
  },
  awp: {
    id: 'awp',
    name: 'AWP-X',
    role: 'Delici Keskin Nişancı',
    price: 2100,
    damage: 195,
    headshotMult: 2.6,
    fireRate: 0.85,
    magSize: 5,
    reserveStart: 30,
    reserveMax: 50,
    reloadTime: 2.6,
    spread: 0.085,
    adsSpread: 0.0012,
    moveSpread: 0.065,
    recoilPitch: 0.095,
    recoilYaw: 0.018,
    pellets: 1,
    range: 160,
    automatic: false,
    adsFov: 28,
    killBonus: 1.25,
    slotIndex: 4,
    penetration: 3,
  },
  mg4: {
    id: 'mg4',
    name: 'MG4 Ağır',
    role: 'Yüksek Kapasiteli Destek',
    price: 2650,
    damage: 46,
    headshotMult: 2.0,
    fireRate: 10.5,
    magSize: 75,
    reserveStart: 225,
    reserveMax: 375,
    reloadTime: 3.1,
    spread: 0.04,
    adsSpread: 0.014,
    moveSpread: 0.03,
    recoilPitch: 0.02,
    recoilYaw: 0.015,
    pellets: 1,
    range: 95,
    automatic: true,
    adsFov: 54,
    killBonus: 1.0,
    slotIndex: 5,
    penetration: 2,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['m9', 'mp5', 'm4a1', 'benelli', 'awp', 'mg4'];

export const SHOP_ITEMS: ShopItemSpec[] = [
  // Weapons
  {
    id: 'weapon_mp5',
    category: 'weapons',
    name: 'MP5-K',
    description: 'Yüksek atış hızlı yakın-orta menzil hafif makineli tüfek.',
    price: WEAPONS.mp5.price,
    weaponId: 'mp5',
  },
  {
    id: 'weapon_m4a1',
    category: 'weapons',
    name: 'M4A1 Karabin',
    description: 'Holografik nişangahlı, isabetli ve güçlü taarruz tüfeği.',
    price: WEAPONS.m4a1.price,
    weaponId: 'm4a1',
  },
  {
    id: 'weapon_benelli',
    category: 'weapons',
    name: 'Benelli M4',
    description: '8 saçma atan, yakın mesafede sürüyü parçalayan pompalı.',
    price: WEAPONS.benelli.price,
    weaponId: 'benelli',
  },
  {
    id: 'weapon_awp',
    category: 'weapons',
    name: 'AWP-X',
    description: '3 zombiyi birden delebilen yüksek kalibre keskin nişancı.',
    price: WEAPONS.awp.price,
    weaponId: 'awp',
  },
  {
    id: 'weapon_mg4',
    category: 'weapons',
    name: 'MG4 Ağır',
    description: '75 mermilik şeritli şarjör ile kesintisiz baskı ateşi.',
    price: WEAPONS.mg4.price,
    weaponId: 'mg4',
  },
  // Gear
  {
    id: 'ammo_full',
    category: 'gear',
    name: 'Tam Cephane',
    description: 'Taşıdığın tüm silahların yedek mermilerini full doldurur.',
    price: 220,
  },
  {
    id: 'armor_vest',
    category: 'gear',
    name: 'Balistik Yelek',
    description: '+100 Zırh sağlar. Gelen hasarın %60 kısmını emer.',
    price: 350,
  },
  {
    id: 'medkit',
    category: 'gear',
    name: 'İlk Yardım Kiti',
    description: 'Kendi canını tamamen yeniler.',
    price: 280,
  },
  {
    id: 'grenade_pack',
    category: 'gear',
    name: 'El Bombası (x2)',
    description: 'Geniş alan etkili parça tesirli bomba (F tuşu ile at).',
    price: 320,
  },
  // Shared Team Upgrades
  {
    id: 'deploy_turret',
    category: 'team',
    name: 'Otomatik Taret',
    description: 'Konumuna otonom ateş eden savunma tareti kurar (En fazla 4).',
    price: 1100,
  },
  {
    id: 'team_heal',
    category: 'team',
    name: 'Takım Şifası & Canlandırma',
    description: 'Tüm takımı iyileştirir ve düşen arkadaşları ayağa kaldırır.',
    price: 650,
  },
  {
    id: 'upg_damage',
    category: 'team',
    name: 'AP Mühimmat (Takım)',
    description: 'Tüm takımın mermi hasarını kalıcı +%18 artırır.',
    price: 750,
    pricePerLevel: 550,
    maxLevel: 5,
  },
  {
    id: 'upg_reload',
    category: 'team',
    name: 'Hızlı Şarjör (Takım)',
    description: 'Tüm takımın şarjör değiştirme süresini -%12 hızlandırır.',
    price: 600,
    pricePerLevel: 450,
    maxLevel: 4,
  },
  {
    id: 'upg_maxhp',
    category: 'team',
    name: 'Taktik Kondisyon (Takım)',
    description: 'Tüm takımın maksimum canını kalıcı +25 yükseltir.',
    price: 700,
    pricePerLevel: 500,
    maxLevel: 4,
  },
];

export interface ZombieArchetypeSpec {
  kind: ZombieKind;
  label: string;
  baseHp: number;
  baseSpeed: number;
  damage: number;
  radius: number;
  height: number;
  headRadius: number;
  cashReward: number;
  headshotBonus: number;
  attackRange: number;
  windupDuration: number;
  attackCooldown: number;
}

export const ZOMBIE_SPECS: Record<ZombieKind, ZombieArchetypeSpec> = {
  walker: {
    kind: 'walker',
    label: 'Yürüyen',
    baseHp: 95,
    baseSpeed: 2.35,
    damage: 14,
    radius: 0.48,
    height: 1.85,
    headRadius: 0.3,
    cashReward: 65,
    headshotBonus: 35,
    attackRange: 1.75,
    windupDuration: 0.42,
    attackCooldown: 1.15,
  },
  runner: {
    kind: 'runner',
    label: 'Koşucu',
    baseHp: 62,
    baseSpeed: 4.55,
    damage: 11,
    radius: 0.42,
    height: 1.72,
    headRadius: 0.28,
    cashReward: 85,
    headshotBonus: 45,
    attackRange: 1.65,
    windupDuration: 0.28,
    attackCooldown: 0.85,
  },
  spitter: {
    kind: 'spitter',
    label: 'Asitçi',
    baseHp: 85,
    baseSpeed: 2.6,
    damage: 16,
    radius: 0.5,
    height: 1.8,
    headRadius: 0.3,
    cashReward: 110,
    headshotBonus: 55,
    attackRange: 14.5,
    windupDuration: 0.65,
    attackCooldown: 2.8,
  },
  brute: {
    kind: 'brute',
    label: 'Dev Zombi',
    baseHp: 460,
    baseSpeed: 1.85,
    damage: 32,
    radius: 0.78,
    height: 2.55,
    headRadius: 0.4,
    cashReward: 240,
    headshotBonus: 120,
    attackRange: 2.35,
    windupDuration: 0.68,
    attackCooldown: 1.85,
  },
};

/**
 * Single source of truth for arena collision & 3D world geometry.
 * Designed with wide sightlines (>= 5m corridors) around a central supply courtyard.
 */
export const ARENA_OBSTACLES: ObstacleBox[] = [
  // Central supply crate (lit armory station — players interact/buy near here)
  { id: 'supply_crate', x: 0, z: -2.2, w: 2.4, d: 1.3, h: 1.05, kind: 'crate', color: '#3b4a3f', blocksBullets: true },

  // Landmark: Central Watchtower pillars (open underneath so players can pass through)
  { id: 'tower_p1', x: -16.8, z: -15.8, w: 0.7, d: 0.7, h: 9.0, kind: 'pillar', blocksBullets: true },
  { id: 'tower_p2', x: -13.2, z: -15.8, w: 0.7, d: 0.7, h: 9.0, kind: 'pillar', blocksBullets: true },
  { id: 'tower_p3', x: -16.8, z: -12.2, w: 0.7, d: 0.7, h: 9.0, kind: 'pillar', blocksBullets: true },
  { id: 'tower_p4', x: -13.2, z: -12.2, w: 0.7, d: 0.7, h: 9.0, kind: 'pillar', blocksBullets: true },

  // Shipping containers framing combat lanes
  { id: 'cont_ne', x: 14.5, z: -14.0, w: 6.2, d: 2.6, h: 2.8, kind: 'container', color: '#6b3328', blocksBullets: true },
  { id: 'cont_nw', x: -4.5, z: -19.5, w: 6.0, d: 2.5, h: 2.8, kind: 'container', color: '#2b4452', blocksBullets: true },
  { id: 'cont_e', x: 20.5, z: 3.5, w: 2.6, d: 6.4, h: 2.8, kind: 'container', color: '#3f4a3c', blocksBullets: true },
  { id: 'cont_w', x: -20.0, z: 7.0, w: 2.6, d: 6.2, h: 2.8, kind: 'container', color: '#6b3328', blocksBullets: true },
  { id: 'cont_se', x: 12.0, z: 18.5, w: 6.0, d: 2.5, h: 2.8, kind: 'container', color: '#2b4452', blocksBullets: true },

  // Armored Supply Truck parked near south-west lane
  { id: 'truck_main', x: -10.5, z: 15.0, w: 2.8, d: 6.0, h: 2.5, kind: 'truck', color: '#454c40', blocksBullets: true },

  // Concrete Jersey barriers & low cover
  { id: 'bar_n1', x: -6.5, z: -7.5, w: 3.2, d: 0.9, h: 1.15, kind: 'concrete', blocksBullets: true },
  { id: 'bar_n2', x: 6.5, z: -7.5, w: 3.2, d: 0.9, h: 1.15, kind: 'concrete', blocksBullets: true },
  { id: 'bar_e1', x: 11.2, z: 1.5, w: 0.9, d: 3.4, h: 1.15, kind: 'concrete', blocksBullets: true },
  { id: 'bar_w1', x: -11.2, z: 0.8, w: 0.9, d: 3.4, h: 1.15, kind: 'concrete', blocksBullets: true },

  // Sandbag defensive arcs
  { id: 'sand_s1', x: -5.2, z: 9.2, w: 3.4, d: 0.95, h: 1.0, kind: 'sandbag', blocksBullets: true },
  { id: 'sand_s2', x: 5.2, z: 9.2, w: 3.4, d: 0.95, h: 1.0, kind: 'sandbag', blocksBullets: true },
  { id: 'sand_ne', x: 10.5, z: -9.5, w: 2.8, d: 0.95, h: 1.0, kind: 'sandbag', blocksBullets: true },

  // Ammo crate stacks
  { id: 'crate_1', x: 14.5, z: -10.2, w: 1.6, d: 1.4, h: 1.15, kind: 'crate', color: '#4e5542', blocksBullets: true },
  { id: 'crate_2', x: -16.8, z: 2.5, w: 1.8, d: 1.5, h: 1.25, kind: 'crate', color: '#584b3a', blocksBullets: true },
  { id: 'crate_3', x: 4.0, z: 16.5, w: 1.8, d: 1.4, h: 1.1, kind: 'crate', color: '#4e5542', blocksBullets: true },
];

export const ZOMBIE_SPAWN_POINTS = [
  { x: -24, z: -26 },
  { x: -10, z: -28 },
  { x: 6, z: -28 },
  { x: 24, z: -26 },
  { x: 28, z: -10 },
  { x: 28, z: 10 },
  { x: 24, z: 26 },
  { x: 6, z: 28 },
  { x: -10, z: 28 },
  { x: -24, z: 26 },
  { x: -28, z: 10 },
  { x: -28, z: -10 },
];

export const BARREL_SPAWN_POINTS = [
  { id: 'barrel_1', x: 8.5, z: -13.5 },
  { id: 'barrel_2', x: -9.0, z: -11.5 },
  { id: 'barrel_3', x: 15.5, z: 7.5 },
  { id: 'barrel_4', x: -15.5, z: 10.5 },
  { id: 'barrel_5', x: 0.0, z: -14.5 },
  { id: 'barrel_6', x: 1.5, z: 13.5 },
];
