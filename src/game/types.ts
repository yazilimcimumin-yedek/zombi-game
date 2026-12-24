export type WeaponId = 'm9' | 'mp5' | 'm4a1' | 'benelli' | 'awp' | 'mg4';

export type ZombieKind = 'walker' | 'runner' | 'spitter' | 'brute';

export type GamePhase = 'title' | 'lobby' | 'playing' | 'intermission' | 'paused' | 'gameover';

export type ShopCategory = 'weapons' | 'gear' | 'team';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  role: string;
  price: number;
  damage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  magSize: number;
  reserveStart: number;
  reserveMax: number;
  reloadTime: number; // seconds
  spread: number; // radians hipfire base
  adsSpread: number; // radians ADS
  moveSpread: number;
  recoilPitch: number;
  recoilYaw: number;
  pellets: number;
  range: number;
  automatic: boolean;
  adsFov: number;
  killBonus: number;
  slotIndex: number; // 0-based order hint
  penetration: number;
}

export interface ShopItemSpec {
  id: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  pricePerLevel?: number;
  maxLevel?: number;
  weaponId?: WeaponId;
}

export interface ObstacleBox {
  id: string;
  x: number;
  z: number;
  w: number; // X width
  d: number; // Z depth
  h: number; // height
  kind: 'container' | 'concrete' | 'sandbag' | 'truck' | 'tower' | 'crate' | 'pillar' | 'fence';
  color?: string;
  rotation?: number; // 0 or PI/2 supported in axis-aligned box by swapping w/d
  blocksBullets: boolean;
}

export interface BarrelState {
  id: string;
  x: number;
  z: number;
  hp: number;
  exploded: boolean;
}

export interface TurretState {
  id: string;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  ammo: number;
  fireCooldown: number;
  targetId: string | null;
}

export interface TeamUpgrades {
  damageLevel: number; // +15% per level
  reloadLevel: number; // -12% reload per level
  maxHpLevel: number; // +20 max HP per level
  regenLevel: number; // passive team hp regen
}

export interface ZombieSnapshot {
  id: string;
  kind: ZombieKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  height: number;
  state: 'chase' | 'windup' | 'attack' | 'stagger' | 'dead';
  attackTimer: number;
  hitFlash: number;
  targetPlayerId: string | null;
  deathTimer: number;
}

export interface ProjectileSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  kind: 'acid' | 'grenade';
  ownerId: string;
  ttl: number;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  downed: boolean;
  reviveProgress: number;
  weaponId: WeaponId;
  ownedWeapons: WeaponId[];
  kills: number;
  headshots: number;
  deaths: number;
  shotsFired: number;
  shotsHit: number;
  grenades: number;
  ready: boolean;
  isHost: boolean;
  lastShotAt: number;
  crouching: boolean;
  sprinting: boolean;
}

export interface PurchaseLogEntry {
  id: string;
  buyerName: string;
  itemName: string;
  price: number;
  at: number;
}

export interface KillFeedEntry {
  id: string;
  killer: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  at: number;
}

export interface RoomSummary {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  wave: number;
  phase: 'lobby' | 'playing' | 'intermission' | 'gameover';
}

export interface LanInfo {
  port: number;
  urls: string[];
  hostname: string;
}

export interface RoomStateSnapshot {
  code: string;
  phase: 'lobby' | 'playing' | 'intermission' | 'gameover';
  wave: number;
  zombiesRemainingToSpawn: number;
  zombiesAlive: number;
  intermissionTimer: number;
  teamCash: number;
  totalCashEarned: number;
  upgrades: TeamUpgrades;
  players: PlayerSnapshot[];
  zombies: ZombieSnapshot[];
  turrets: TurretState[];
  barrels: BarrelState[];
  projectiles: ProjectileSnapshot[];
  purchaseLog: PurchaseLogEntry[];
  killFeed: KillFeedEntry[];
  serverTime: number;
  bestWave: number;
  elapsedSeconds: number;
}

export interface HitResultEvent {
  shooterId: string;
  zombieId?: string;
  barrelId?: string;
  x: number;
  y: number;
  z: number;
  damage: number;
  headshot: boolean;
  killed: boolean;
  cashAwarded: number;
  isTurret?: boolean;
}

export interface ExplosionEvent {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: 'grenade' | 'barrel' | 'acid';
}

export interface HudSnapshot {
  phase: GamePhase;
  roomCode: string;
  connected: boolean;
  solo: boolean;
  pingMs: number;
  playerId: string;
  wave: number;
  zombiesLeft: number;
  intermissionTimer: number;
  teamCash: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  stamina: number;
  weaponId: WeaponId;
  ownedWeapons: WeaponId[];
  magAmmo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
  spreadPx: number;
  grenades: number;
  upgrades: TeamUpgrades;
  turretCount: number;
  maxTurrets: number;
  players: PlayerSnapshot[];
  purchaseLog: PurchaseLogEntry[];
  killFeed: KillFeedEntry[];
  kills: number;
  headshots: number;
  accuracy: number;
  bestWave: number;
  elapsedSeconds: number;
  nearShopCrate: boolean;
  nearDownedMate: string | null;
  reviveProgress: number;
  downed: boolean;
  pointerLocked: boolean;
  muted: boolean;
  damageFlash: number;
  damageAngle: number;
  hitmarkerKind: 'none' | 'hit' | 'headshot' | 'kill';
  lastBanner: string | null;
  shopOpen: boolean;
}
