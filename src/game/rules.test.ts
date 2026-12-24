import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyIncomingDamage,
  buildWavePlan,
  calculateShotDamage,
  canAcquireAttackToken,
  getKillCashReward,
  getShopItemEffectivePrice,
  pickZombieKind,
  raycastZombies,
  resolveCircleObstacles,
  sanitizePlayerName,
  validatePurchase,
} from './rules';
import { ARENA_OBSTACLES } from './config';
import { TeamUpgrades, ZombieSnapshot } from './types';

test('wave plan scales smoothly across waves and player counts', () => {
  const w1Solo = buildWavePlan(1, 1);
  const w1Squad = buildWavePlan(1, 4);
  const w6Solo = buildWavePlan(6, 1);

  assert.ok(w1Solo.totalCount >= 10);
  assert.ok(w1Squad.totalCount > w1Solo.totalCount);
  assert.ok(w6Solo.totalCount > w1Solo.totalCount);
  assert.ok(w6Solo.hpMult > w1Solo.hpMult);
  assert.ok(w6Solo.weights.brute > 0);
  assert.equal(w1Solo.weights.brute, 0);
});

test('pickZombieKind respects weight distribution', () => {
  assert.equal(pickZombieKind({ walker: 100, runner: 0, spitter: 0, brute: 0 }, 0.5), 'walker');
  assert.equal(pickZombieKind({ walker: 0, runner: 100, spitter: 0, brute: 0 }, 0.2), 'runner');
  assert.equal(pickZombieKind({ walker: 50, runner: 50, spitter: 0, brute: 0 }, 0.75), 'runner');
});

test('shared shop purchase validation enforces balance, ownership, and caps', () => {
  const baseUpgrades: TeamUpgrades = { damageLevel: 0, reloadLevel: 0, maxHpLevel: 0, regenLevel: 0 };

  // Cannot afford M4A1 with 500
  const poor = validatePurchase({
    itemId: 'weapon_m4a1',
    teamCash: 500,
    ownedWeapons: ['m9'],
    upgrades: baseUpgrades,
    turretCount: 0,
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 100,
    grenades: 1,
  });
  assert.equal(poor.ok, false);

  // Can afford M4A1 with 1500
  const ok = validatePurchase({
    itemId: 'weapon_m4a1',
    teamCash: 1500,
    ownedWeapons: ['m9'],
    upgrades: baseUpgrades,
    turretCount: 0,
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 100,
    grenades: 1,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.cost, 1200);

  // Rejects duplicate weapon ownership
  const dup = validatePurchase({
    itemId: 'weapon_m4a1',
    teamCash: 5000,
    ownedWeapons: ['m9', 'm4a1'],
    upgrades: baseUpgrades,
    turretCount: 0,
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 100,
    grenades: 1,
  });
  assert.equal(dup.ok, false);

  // Price escalates per upgrade level
  const lvl0 = getShopItemEffectivePrice('upg_damage', baseUpgrades);
  const lvl2 = getShopItemEffectivePrice('upg_damage', { ...baseUpgrades, damageLevel: 2 });
  assert.ok(lvl2 > lvl0);
});

test('armor absorbs 60% of incoming damage and HP never goes negative', () => {
  const hit1 = applyIncomingDamage(100, 100, 50);
  assert.equal(hit1.armorAbsorbed, 30);
  assert.equal(hit1.healthDamage, 20);
  assert.equal(hit1.armor, 70);
  assert.equal(hit1.hp, 80);

  const lethal = applyIncomingDamage(15, 0, 50);
  assert.equal(lethal.hp, 0);
});

test('headshots deal substantially more damage and grant more cash', () => {
  const body = calculateShotDamage('m4a1', 10, false, 0);
  const head = calculateShotDamage('m4a1', 10, true, 0);
  assert.ok(head > body * 2);

  const upgraded = calculateShotDamage('m4a1', 10, false, 2);
  assert.ok(upgraded > body);

  assert.ok(getKillCashReward('walker', true, 'm9') > getKillCashReward('walker', false, 'm9'));
});

test('collision solver pushes player cleanly out of central supply crate and clamps to arena', () => {
  const crate = ARENA_OBSTACLES.find((o) => o.id === 'supply_crate')!;
  const resolved = resolveCircleObstacles(crate.x, crate.z, 0.5, [crate]);
  const outsideX = Math.abs(resolved.x - crate.x) >= crate.w * 0.5 + 0.49;
  const outsideZ = Math.abs(resolved.z - crate.z) >= crate.d * 0.5 + 0.49;
  assert.ok(outsideX || outsideZ);

  const clamped = resolveCircleObstacles(999, -999, 0.5, []);
  assert.ok(clamped.x < 32 && clamped.z > -32);
});

test('raycast detects headshot vs bodyshot and respects wall occlusion', () => {
  const zombie: ZombieSnapshot = {
    id: 'z1',
    kind: 'walker',
    x: 0,
    y: 0,
    z: -10,
    yaw: 0,
    hp: 95,
    maxHp: 95,
    speed: 2.3,
    radius: 0.48,
    height: 1.85,
    state: 'chase',
    attackTimer: 0,
    hitFlash: 0,
    targetPlayerId: 'p1',
    deathTimer: 0,
  };

  // Aim at head height
  const headRes = raycastZombies(0, 1.6, 0, 0, 0, -1, 50, 1, [zombie], []);
  assert.equal(headRes.hits.length, 1);
  assert.equal(headRes.hits[0].headshot, true);

  // Aim at chest height
  const bodyRes = raycastZombies(0, 1.0, 0, 0, 0, -1, 50, 1, [zombie], []);
  assert.equal(bodyRes.hits.length, 1);
  assert.equal(bodyRes.hits[0].headshot, false);

  // Wall in between blocks shot
  const blocked = raycastZombies(0, 1.0, 0, 0, 0, -1, 50, 1, [zombie], [
    { id: 'w', x: 0, z: -5, w: 4, d: 1, h: 3, kind: 'concrete', blocksBullets: true },
  ]);
  assert.equal(blocked.hits.length, 0);
});

test('attack token pool caps concurrent attackers and name sanitizer cleans input', () => {
  const mkZombie = (id: string, state: ZombieSnapshot['state']): ZombieSnapshot => ({
    id,
    kind: 'walker',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    hp: 50,
    maxHp: 50,
    speed: 2,
    radius: 0.5,
    height: 1.8,
    state,
    attackTimer: 0,
    hitFlash: 0,
    targetPlayerId: null,
    deathTimer: 0,
  });

  assert.equal(canAcquireAttackToken([mkZombie('1', 'windup'), mkZombie('2', 'attack')], 4), true);
  assert.equal(
    canAcquireAttackToken(
      [mkZombie('1', 'windup'), mkZombie('2', 'attack'), mkZombie('3', 'windup'), mkZombie('4', 'attack')],
      4
    ),
    false
  );
  assert.equal(sanitizePlayerName('<script>Kurt</script>'), 'scriptKurtscript');
  assert.equal(sanitizePlayerName('   '), 'Asker');
});
