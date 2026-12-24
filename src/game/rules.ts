import {
  ARENA_HALF_SIZE,
  ERAS,
  MAX_TURRETS,
  PLAYER_RADIUS,
  ROBOT_SPECS,
  SHOP_ITEMS,
  WEAPONS,
  ZOMBIE_SPECS,
} from './config';
import {
  EraLevel,
  ObstacleBox,
  PickupKind,
  RobotKind,
  RobotState,
  TeamUpgrades,
  WeaponId,
  ZombieKind,
  ZombieSnapshot,
} from './types';

export interface WavePlan {
  totalCount: number;
  maxSimultaneous: number;
  spawnInterval: number;
  weights: Record<ZombieKind, number>;
  hpMult: number;
  speedMult: number;
  damageMult: number;
  hasBoss: boolean;
}

/**
 * Computes balanced multi-knob difficulty scaling for any wave number.
 * Every 5th wave introduces a heavily armored Boss mutant.
 */
export function buildWavePlan(wave: number, playerCount: number): WavePlan {
  const safeWave = Math.max(1, Math.floor(wave));
  const safePlayers = Math.max(1, Math.min(4, Math.floor(playerCount)));
  const playerScale = 1 + (safePlayers - 1) * 0.45;

  const totalCount = Math.round((8 + safeWave * 5 + Math.floor(safeWave * safeWave * 0.35)) * playerScale);
  const maxSimultaneous = Math.min(34, Math.round((10 + safeWave * 2) * (1 + (safePlayers - 1) * 0.2)));
  const spawnInterval = Math.max(0.32, 1.32 - safeWave * 0.085);

  const weights: Record<ZombieKind, number> = {
    walker: Math.max(22, 100 - safeWave * 8),
    runner: safeWave >= 2 ? Math.min(42, (safeWave - 1) * 11) : 14,
    spitter: safeWave >= 3 ? Math.min(26, (safeWave - 2) * 8) : 0,
    brute: safeWave >= 4 ? Math.min(18, (safeWave - 3) * 5.5) : 0,
    boss: 0,
  };

  return {
    totalCount,
    maxSimultaneous,
    spawnInterval,
    weights,
    hpMult: 1 + (safeWave - 1) * 0.14,
    speedMult: Math.min(1.45, 1 + (safeWave - 1) * 0.042),
    damageMult: 1 + (safeWave - 1) * 0.09,
    hasBoss: safeWave >= 5 && safeWave % 5 === 0,
  };
}

/**
 * Deterministically picks a zombie archetype given a uniform random value in [0, 1).
 */
export function pickZombieKind(weights: Record<ZombieKind, number>, roll01: number): ZombieKind {
  const entries: Array<[ZombieKind, number]> = [
    ['walker', Math.max(0, weights.walker)],
    ['runner', Math.max(0, weights.runner)],
    ['spitter', Math.max(0, weights.spitter)],
    ['brute', Math.max(0, weights.brute)],
  ];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  if (total <= 0) return 'walker';

  let cursor = Math.min(0.999999, Math.max(0, roll01)) * total;
  for (const [kind, w] of entries) {
    if (cursor < w) return kind;
    cursor -= w;
  }
  return 'walker';
}

export function createZombieStats(kind: ZombieKind, plan: WavePlan) {
  const spec = ZOMBIE_SPECS[kind];
  const bossScale = kind === 'boss' ? Math.max(1, plan.hpMult * 0.65) : plan.hpMult;
  return {
    hp: Math.round(spec.baseHp * bossScale),
    speed: Number((spec.baseSpeed * plan.speedMult).toFixed(2)),
    damage: Math.round(spec.damage * plan.damageMult),
    radius: spec.radius,
    height: spec.height,
    headRadius: spec.headRadius,
    cashReward: spec.cashReward,
    headshotBonus: spec.headshotBonus,
    attackRange: spec.attackRange,
    windupDuration: spec.windupDuration,
    attackCooldown: spec.attackCooldown,
  };
}

export function getNextEraCost(eraLevel: EraLevel): number {
  if (eraLevel >= 4) return 0;
  return ERAS[(eraLevel + 1) as EraLevel].upgradeCost;
}

export function getShopItemEffectivePrice(
  itemId: string,
  upgrades: TeamUpgrades,
  eraLevel: EraLevel = 1
): number {
  const spec = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!spec) return Number.POSITIVE_INFINITY;
  if (spec.isEraUpgrade) {
    return getNextEraCost(eraLevel);
  }
  const perLevel = spec.pricePerLevel ?? 0;
  if (itemId === 'upg_damage') return spec.price + upgrades.damageLevel * perLevel;
  if (itemId === 'upg_reload') return spec.price + upgrades.reloadLevel * perLevel;
  if (itemId === 'upg_maxhp') return spec.price + upgrades.maxHpLevel * perLevel;
  if (itemId === 'upg_shock') return spec.price + upgrades.shockBarrierLevel * perLevel;
  if (itemId === 'upg_robot') return spec.price + upgrades.robotPowerLevel * perLevel;
  return spec.price;
}

export function countRobotsByKind(robots: RobotState[], kind: RobotKind): number {
  let n = 0;
  for (let i = 0; i < robots.length; i++) {
    if (robots[i].kind === kind) n++;
  }
  return n;
}

export interface PurchaseCheckInput {
  itemId: string;
  teamCash: number;
  eraLevel: EraLevel;
  ownedWeapons: WeaponId[];
  upgrades: TeamUpgrades;
  turretCount: number;
  robots: RobotState[];
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  grenades: number;
  mines: number;
  airstrikes: number;
}

export interface PurchaseCheckResult {
  ok: boolean;
  cost: number;
  reason?: string;
}

export function validatePurchase(input: PurchaseCheckInput): PurchaseCheckResult {
  const spec = SHOP_ITEMS.find((i) => i.id === input.itemId);
  if (!spec) {
    return { ok: false, cost: 0, reason: 'Ürün bulunamadı.' };
  }

  const cost = getShopItemEffectivePrice(input.itemId, input.upgrades, input.eraLevel);

  if (spec.isEraUpgrade) {
    if (input.eraLevel >= 4) {
      return { ok: false, cost: 0, reason: 'Maksimum Çağ (IV) açık.' };
    }
    if (input.teamCash < cost) {
      return { ok: false, cost, reason: `Çağ ${input.eraLevel + 1} için yetersiz bakiye.` };
    }
    return { ok: true, cost };
  }

  // Enforce Era unlock gate
  if (input.eraLevel < spec.requiredEra) {
    return { ok: false, cost, reason: `Çağ ${spec.requiredEra} Gerekli` };
  }

  if (spec.weaponId && input.ownedWeapons.includes(spec.weaponId)) {
    return { ok: false, cost, reason: 'Bu silaha zaten sahipsin.' };
  }
  if (spec.robotKind) {
    const rSpec = ROBOT_SPECS[spec.robotKind];
    if (countRobotsByKind(input.robots, spec.robotKind) >= rSpec.maxCount) {
      return { ok: false, cost, reason: `En fazla ${rSpec.maxCount} adet.` };
    }
  }
  if (input.itemId === 'armor_vest' && input.armor >= input.maxArmor) {
    return { ok: false, cost, reason: 'Zırhın zaten dolu.' };
  }
  if (input.itemId === 'medkit' && input.hp >= input.maxHp) {
    return { ok: false, cost, reason: 'Canın zaten dolu.' };
  }
  if (input.itemId === 'grenade_pack' && input.grenades >= 6) {
    return { ok: false, cost, reason: 'Bomba kapasitesi dolu (6).' };
  }
  if (input.itemId === 'mine_pack' && input.mines >= 6) {
    return { ok: false, cost, reason: 'Mayın kapasitesi dolu (6).' };
  }
  if (input.itemId === 'airstrike_call' && input.airstrikes >= 3) {
    return { ok: false, cost, reason: 'Hava desteği dolu (3).' };
  }
  if (input.itemId === 'deploy_turret' && input.turretCount >= MAX_TURRETS) {
    return { ok: false, cost, reason: 'Maksimum taret (4).' };
  }
  if (input.itemId === 'upg_damage' && input.upgrades.damageLevel >= (spec.maxLevel ?? 5)) {
    return { ok: false, cost, reason: 'Maksimum seviye.' };
  }
  if (input.itemId === 'upg_reload' && input.upgrades.reloadLevel >= (spec.maxLevel ?? 4)) {
    return { ok: false, cost, reason: 'Maksimum seviye.' };
  }
  if (input.itemId === 'upg_maxhp' && input.upgrades.maxHpLevel >= (spec.maxLevel ?? 4)) {
    return { ok: false, cost, reason: 'Maksimum seviye.' };
  }
  if (input.itemId === 'upg_shock' && input.upgrades.shockBarrierLevel >= (spec.maxLevel ?? 3)) {
    return { ok: false, cost, reason: 'Maksimum seviye.' };
  }
  if (input.itemId === 'upg_robot' && input.upgrades.robotPowerLevel >= (spec.maxLevel ?? 4)) {
    return { ok: false, cost, reason: 'Maksimum seviye.' };
  }
  if (input.teamCash < cost) {
    return { ok: false, cost, reason: 'Ortak kasada yeterli bakiye yok.' };
  }

  return { ok: true, cost };
}

/**
 * Rolls whether a slain zombie drops a physical pickup (ammo box, cash bundle, or medkit).
 */
export function rollPickupDrop(kind: ZombieKind, roll01: number): { kind: PickupKind; value: number } | null {
  if (kind === 'boss') {
    return { kind: 'cash', value: 450 };
  }
  const threshold = kind === 'brute' ? 0.52 : 0.24;
  if (roll01 >= threshold) return null;
  const sub = roll01 / threshold;
  if (sub < 0.5) return { kind: 'ammo', value: 1 };
  if (sub < 0.82) return { kind: 'cash', value: kind === 'brute' ? 140 : 65 };
  return { kind: 'medkit', value: 35 };
}

export function calculateShotDamage(
  weaponId: WeaponId,
  distance: number,
  headshot: boolean,
  damageUpgradeLevel: number
): number {
  const w = WEAPONS[weaponId];
  const upgradeMult = 1 + damageUpgradeLevel * 0.18;
  const falloffStart = w.range * 0.55;
  let falloff = 1;
  if (distance > falloffStart) {
    const t = Math.min(1, (distance - falloffStart) / Math.max(1, w.range - falloffStart));
    falloff = 1 - t * 0.45;
  }
  const headMult = headshot ? w.headshotMult : 1;
  return Math.max(1, Math.round(w.damage * upgradeMult * falloff * headMult));
}

export function applyIncomingDamage(
  hp: number,
  armor: number,
  rawDamage: number
): { hp: number; armor: number; healthDamage: number; armorAbsorbed: number } {
  const dmg = Math.max(0, rawDamage);
  let nextArmor = armor;
  let armorAbsorbed = 0;
  let healthDamage = dmg;

  if (nextArmor > 0) {
    const absorbDesired = Math.round(dmg * 0.6);
    armorAbsorbed = Math.min(nextArmor, absorbDesired);
    nextArmor -= armorAbsorbed;
    healthDamage = dmg - armorAbsorbed;
  }

  const nextHp = Math.max(0, hp - healthDamage);
  return {
    hp: nextHp,
    armor: Math.max(0, nextArmor),
    healthDamage,
    armorAbsorbed,
  };
}

export function getWaveClearBonus(wave: number): number {
  return 280 + Math.max(1, wave) * 105;
}

export function getKillCashReward(kind: ZombieKind, headshot: boolean, weaponId: WeaponId): number {
  const spec = ZOMBIE_SPECS[kind];
  const weapon = WEAPONS[weaponId];
  const base = spec.cashReward + (headshot ? spec.headshotBonus : 0);
  return Math.round(base * weapon.killBonus);
}

/**
 * Resolves a circle (actor in XZ plane) against arena bounds and AABB obstacles.
 */
export function resolveCircleObstacles(
  x: number,
  z: number,
  radius: number,
  obstacles: ObstacleBox[],
  arenaHalf: number = ARENA_HALF_SIZE - 0.8
): { x: number; z: number } {
  let nx = Math.max(-arenaHalf + radius, Math.min(arenaHalf - radius, x));
  let nz = Math.max(-arenaHalf + radius, Math.min(arenaHalf - radius, z));

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const hw = o.w * 0.5;
      const hd = o.d * 0.5;
      const minX = o.x - hw;
      const maxX = o.x + hw;
      const minZ = o.z - hd;
      const maxZ = o.z + hd;

      const closestX = Math.max(minX, Math.min(maxX, nx));
      const closestZ = Math.max(minZ, Math.min(maxZ, nz));

      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          nx += (dx / dist) * overlap;
          nz += (dz / dist) * overlap;
        } else {
          const penLeft = Math.abs(nx - minX);
          const penRight = Math.abs(maxX - nx);
          const penTop = Math.abs(nz - minZ);
          const penBottom = Math.abs(maxZ - nz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) nx = minX - radius;
          else if (minPen === penRight) nx = maxX + radius;
          else if (minPen === penTop) nz = minZ - radius;
          else nz = maxZ + radius;
        }
      }
    }
    nx = Math.max(-arenaHalf + radius, Math.min(arenaHalf - radius, nx));
    nz = Math.max(-arenaHalf + radius, Math.min(arenaHalf - radius, nz));
  }

  return { x: nx, z: nz };
}

export function intersectRayAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

export function intersectRaySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  maxDist: number
): number | null {
  const lx = ox - cx;
  const ly = oy - cy;
  const lz = oz - cz;
  const b = lx * dx + ly * dy + lz * dz;
  const c = lx * lx + ly * ly + lz * lz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  let t = -b - sqrtD;
  if (t < 0) t = -b + sqrtD;
  if (t < 0 || t > maxDist) return null;
  return t;
}

export interface ZombieRayHit {
  zombieId: string;
  dist: number;
  headshot: boolean;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export function raycastZombies(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  penetration: number,
  zombies: ZombieSnapshot[],
  obstacles: ObstacleBox[]
): { wallDist: number; hits: ZombieRayHit[] } {
  let wallDist = maxDist;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (!o.blocksBullets) continue;
    const hit = intersectRayAABB(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      o.x - o.w * 0.5,
      0,
      o.z - o.d * 0.5,
      o.x + o.w * 0.5,
      o.h,
      o.z + o.d * 0.5,
      wallDist
    );
    if (hit !== null && hit < wallDist) {
      wallDist = hit;
    }
  }

  const hits: ZombieRayHit[] = [];
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (z.state === 'dead' || z.hp <= 0) continue;
    const spec = ZOMBIE_SPECS[z.kind];

    const headY = z.y + z.height - spec.headRadius * 0.85;
    const headHit = intersectRaySphere(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      z.x,
      headY,
      z.z,
      spec.headRadius * 1.15,
      wallDist
    );
    if (headHit !== null) {
      hits.push({
        zombieId: z.id,
        dist: headHit,
        headshot: true,
        hitX: ox + dx * headHit,
        hitY: oy + dy * headHit,
        hitZ: oz + dz * headHit,
      });
      continue;
    }

    const bodyHalf = z.radius * 1.1;
    const bodyHit = intersectRayAABB(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      z.x - bodyHalf,
      z.y,
      z.z - bodyHalf,
      z.x + bodyHalf,
      z.y + z.height - spec.headRadius * 0.4,
      z.z + bodyHalf,
      wallDist
    );
    if (bodyHit !== null) {
      hits.push({
        zombieId: z.id,
        dist: bodyHit,
        headshot: false,
        hitX: ox + dx * bodyHit,
        hitY: oy + dy * bodyHit,
        hitZ: oz + dz * bodyHit,
      });
    }
  }

  hits.sort((a, b) => a.dist - b.dist);
  return {
    wallDist,
    hits: hits.slice(0, Math.max(1, penetration)),
  };
}

export function canAcquireAttackToken(zombies: ZombieSnapshot[], maxConcurrent: number = 4): boolean {
  let active = 0;
  for (let i = 0; i < zombies.length; i++) {
    const s = zombies[i].state;
    if (s === 'windup' || s === 'attack') active++;
  }
  return active < maxConcurrent;
}

export function sanitizePlayerName(raw: string | undefined | null): string {
  const cleaned = String(raw ?? '')
    .replace(/[<>{}[\]\\\/`~]/g, '')
    .trim()
    .slice(0, 16);
  return cleaned || 'Asker';
}

export function isValidSpawnDistance(x: number, z: number, playerX: number, playerZ: number): boolean {
  const dx = x - playerX;
  const dz = z - playerZ;
  return dx * dx + dz * dz >= 14 * 14 && Math.abs(x) <= ARENA_HALF_SIZE - PLAYER_RADIUS && Math.abs(z) <= ARENA_HALF_SIZE - PLAYER_RADIUS;
}
