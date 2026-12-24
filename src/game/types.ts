export type WeaponId =
  | 'm9'
  | 'mp5'
  | 'benelli'
  | 'm4a1'
  | 'ak47'
  | 'awp'
  | 'vector'
  | 'mg4'
  | 'mgl'
  | 'plasma'
  | 'railgun';

export type WeaponProjectileType = 'hitscan' | 'launcher' | 'plasma' | 'rail';

export type EraLevel = 1 | 2 | 3 | 4;

export type ZombieKind = 'walker' | 'runner' | 'spitter' | 'brute' | 'boss';

export type RobotKind = 'drone' | 'mech' | 'medic' | 'collector';

export type PickupKind = 'ammo' | 'cash' | 'medkit';

export type GamePhase = 'title' | 'lobby' | 'playing' | 'intermission' | 'paused' | 'gameover';

export type ShopCategory = 'weapons' | 'gear' | 'robots' | 'team';

export interface EraSpec {
  level: EraLevel;
  name: string;
  shortLabel: string;
  color: string;
  upgradeCost: number;
  summary: string;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  role: string;
  requiredEra: EraLevel;
  projectileType: WeaponProjectileType;
  price: number;
  damage: number;
  headshotMult: number;
  splashRadius?: number;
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

export interface RobotSpec {
  kind: RobotKind;
  name: string;
  description: string;
  requiredEra: EraLevel;
  price: number;
  maxCount: number;
  maxHp: number;
  speed: number;
  range: number;
  damage: number;
  fireRate: number;
  color: string;
}

export interface ShopItemSpec {
  id: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  requiredEra: EraLevel;
  pricePerLevel?: number;
  maxLevel?: number;
  weaponId?: WeaponId;
  robotKind?: RobotKind;
  isEraUpgrade?: boolean;
}

export interface AmmoStationSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  cost: number;
}

export interface ObstacleBox {
  id: string;
  x: number;
  z: number;
  w: number; // X width
  d: number; // Z depth
  h: number; // height
  kind: 'container' | 'concrete' | 'sandbag' | 'truck' | 'tower' | 'crate' | 'pillar' | 'fence' | 'bunker' | 'radar' | 'barracks' | 'station';
  color?: string;
  rotation?: number;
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

export interface RobotState {
  id: string;
  kind: RobotKind;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  cooldown: number;
  targetId: string | null;
  actionBeamTarget?: { x: number; y: number; z: number } | null;
}

export interface PickupState {
  id: string;
  kind: PickupKind;
  x: number;
  z: number;
  value: number;
  ttl: number;
}

export interface MineState {
  id: string;
  ownerId: string;
  x: number;
  z: number;
  armed: boolean;
  ttl: number;
}

export interface AirstrikeState {
  id: string;
  x: number;
  z: number;
  timer: number;
  salvosLeft: number;
  nextSalvoIn: number;
}

export interface TeamUpgrades {
  damageLevel: number; // +18% per level
  reloadLevel: number; // -12% reload per level
  maxHpLevel: number; // +25 max HP per level
  regenLevel: number; // passive team hp regen
  shockBarrierLevel: number; // bunker & perimeter shock slowing/damaging fence
  robotPowerLevel: number; // +25% robot effectiveness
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
  kind: 'acid' | 'grenade' | 'launcher' | 'plasma';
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
  mines: number;
  airstrikes: number;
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
  eraLevel: EraLevel;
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
  eraLevel: EraLevel;
  bossActive: boolean;
  zombiesRemainingToSpawn: number;
  zombiesAlive: number;
  intermissionTimer: number;
  teamCash: number;
  totalCashEarned: number;
  upgrades: TeamUpgrades;
  players: PlayerSnapshot[];
  zombies: ZombieSnapshot[];
  turrets: TurretState[];
  robots: RobotState[];
  pickups: PickupState[];
  mines: MineState[];
  airstrikes: AirstrikeState[];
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
  isRobot?: boolean;
}

export interface ExplosionEvent {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: 'grenade' | 'barrel' | 'acid' | 'launcher' | 'mine' | 'airstrike' | 'plasma';
}

export interface BeamEvent {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  color: number;
  kind: 'rail' | 'drone' | 'medic' | 'shock' | 'mech';
}

export interface PickupEvent {
  playerId: string;
  kind: PickupKind;
  value: number;
  x: number;
  z: number;
  byRobot?: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  roomCode: string;
  connected: boolean;
  solo: boolean;
  pingMs: number;
  playerId: string;
  wave: number;
  eraLevel: EraLevel;
  bossActive: boolean;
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
  mines: number;
  airstrikes: number;
  upgrades: TeamUpgrades;
  turretCount: number;
  maxTurrets: number;
  robots: RobotState[];
  pickups: PickupState[];
  players: PlayerSnapshot[];
  purchaseLog: PurchaseLogEntry[];
  killFeed: KillFeedEntry[];
  kills: number;
  headshots: number;
  accuracy: number;
  bestWave: number;
  elapsedSeconds: number;
  nearShopCrate: boolean;
  nearAmmoStation: AmmoStationSpec | null;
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
