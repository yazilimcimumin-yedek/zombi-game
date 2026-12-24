import assert from 'node:assert/strict';
import test from 'node:test';
import { ARENA_OBSTACLES } from './config';
import {
  applyIncomingDamage,
  buildWavePlan,
  calculateShotDamage,
  getShopItemEffectivePrice,
  pickZombieKind,
  raycastZombies,
  resolveCircleObstacles,
  rollPickupDrop,
  validatePurchase,
} from './rules';
import { TeamUpgrades, ZombieSnapshot } from './types';

const baseUpgrades: TeamUpgrades = {
  damageLevel: 0,
  reloadLevel: 0,
  maxHpLevel: 0,
  regenLevel: 0,
  shockBarrierLevel: 0,
  robotPowerLevel: 0,
};

test('buildWavePlan scales horde size and triggers boss every 5th wave', () => {
  const w1 = buildWavePlan(1, 1);
  const w5 = buildWavePlan(5, 2);
  assert.equal(w1.hasBoss, false);
  assert.equal(w5.hasBoss, true);
  assert.ok(w5.totalCount > w1.totalCount);
  assert.ok(w5.hpMult > w1.hpMult);
});

test('pickZombieKind respects weight distribution', () => {
  const kind = pickZombieKind({ walker: 100, runner: 0, spitter: 0, brute: 0, boss: 0 }, 0.5);
  assert.equal(kind, 'walker');
  const brute = pickZombieKind({ walker: 0, runner: 0, spitter: 0, brute: 100, boss: 0 }, 0.9);
  assert.equal(brute, 'brute');
});

test('validatePurchase enforces Era locks, robot caps, and era upgrades', () => {
  const locked = validatePurchase({
    itemId: 'weapon_railgun',
    teamCash: 9999,
    eraLevel: 2,
    ownedWeapons: ['m9'],
    upgrades: baseUpgrades,
    turretCount: 0,
    robots: [],
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 100,
    grenades: 1,
    mines: 0,
    airstrikes: 0,
  });
  assert.equal(locked.ok, false);
  assert.match(locked.reason || '', /Çağ 4/);

  const eraUp = validatePurchase({
    itemId: 'era_upgrade',
    teamCash: 1500,
    eraLevel: 1,
    ownedWeapons: ['m9'],
    upgrades: baseUpgrades,
    turretCount: 0,
    robots: [],
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 100,
    grenades: 1,
    mines: 0,
    airstrikes: 0,
  });
  assert.equal(eraUp.ok, true);
  assert.equal(eraUp.cost, getShopItemEffectivePrice('era_upgrade', baseUpgrades, 1));

  const maxCollector = validatePurchase({
    itemId: 'robot_collector',
    teamCash: 5000,
    eraLevel: 1,
    ownedWeapons: ['m9'],
    upgrades: baseUpgrades,
    turretCount: 0,
    robots: [
      { id: 'r1', kind: 'collector', ownerId: 'p', x: 0, y: 0, z: 0, yaw: 0, hp: 200, maxHp: 200, cooldown: 0, targetId: null },
      { id: 'r2', kind: 'collector', ownerId: 'p', x: 0, y: 0, z: 0, yaw: 0, hp: 200, maxHp: 200, cooldown: 0, targetId: null },
    ],
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 100,
    grenades: 1,
    mines: 0,
    airstrikes: 0,
  });
  assert.equal(maxCollector.ok, false);
});

test('rollPickupDrop always drops cash for boss and respects rates for walkers', () => {
  const bossDrop = rollPickupDrop('boss', 0.99);
  assert.equal(bossDrop?.kind, 'cash');
  assert.equal(rollPickupDrop('walker', 0.95), null);
  assert.equal(rollPickupDrop('walker', 0.02)?.kind, 'ammo');
});

test('calculateShotDamage handles railgun penetration and headshots', () => {
  const body = calculateShotDamage('railgun', 20, false, 0);
  const head = calculateShotDamage('railgun', 20, true, 0);
  assert.ok(head > body);
  assert.equal(body, 420);
});

test('applyIncomingDamage absorbs 60% into armor', () => {
  const res = applyIncomingDamage(100, 100, 50);
  assert.equal(res.armorAbsorbed, 30);
  assert.equal(res.healthDamage, 20);
  assert.equal(res.hp, 80);
  assert.equal(res.armor, 70);
});

test('resolveCircleObstacles pushes player outside bunker facade', () => {
  const pushed = resolveCircleObstacles(0, -26.5, 0.45, ARENA_OBSTACLES);
  assert.ok(pushed.z > -24 || pushed.z < -29);
});

test('raycastZombies supports piercing railgun shots through multiple zombies', () => {
  const zombies: ZombieSnapshot[] = [
    { id: 'z1', kind: 'walker', x: 0, y: 0, z: -10, yaw: 0, hp: 100, maxHp: 100, speed: 2, radius: 0.5, height: 1.85, state: 'chase', attackTimer: 0, hitFlash: 0, targetPlayerId: null, deathTimer: 0 },
    { id: 'z2', kind: 'walker', x: 0, y: 0, z: -15, yaw: 0, hp: 100, maxHp: 100, speed: 2, radius: 0.5, height: 1.85, state: 'chase', attackTimer: 0, hitFlash: 0, targetPlayerId: null, deathTimer: 0 },
  ];
  const r = raycastZombies(0, 1.2, 0, 0, 0, -1, 80, 4, zombies, []);
  assert.equal(r.hits.length, 2);
  assert.equal(r.hits[0].zombieId, 'z1');
  assert.equal(r.hits[1].zombieId, 'z2');
});
