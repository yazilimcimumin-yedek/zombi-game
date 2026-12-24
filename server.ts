import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  AMMO_STATION_INTERACT_RADIUS,
  AMMO_STATIONS,
  ARENA_OBSTACLES,
  BARREL_SPAWN_POINTS,
  ERAS,
  MAX_PLAYERS_PER_ROOM,
  PLAYER_COLORS,
  PLAYER_HEIGHT,
  ROBOT_SPECS,
  SHOP_ITEMS,
  SPAWN_SLOTS,
  WEAPONS,
  ZOMBIE_SPAWN_POINTS,
  ZOMBIE_SPECS,
} from './src/game/config';
import {
  applyIncomingDamage,
  buildWavePlan,
  calculateShotDamage,
  canAcquireAttackToken,
  createZombieStats,
  getKillCashReward,
  getWaveClearBonus,
  pickZombieKind,
  raycastZombies,
  resolveCircleObstacles,
  rollPickupDrop,
  sanitizePlayerName,
  validatePurchase,
} from './src/game/rules';
import {
  AirstrikeState,
  BarrelState,
  BeamEvent,
  EraLevel,
  ExplosionEvent,
  HitResultEvent,
  KillFeedEntry,
  LanInfo,
  MineState,
  PickupEvent,
  PickupKind,
  PickupState,
  PlayerSnapshot,
  ProjectileSnapshot,
  PurchaseLogEntry,
  RobotState,
  RoomStateSnapshot,
  RoomSummary,
  TeamUpgrades,
  TurretState,
  WeaponId,
  ZombieSnapshot,
} from './src/game/types';

const PORT = Number(process.env.PORT || 3000);
const MAX_ROOMS = 32;
const ROOM_TICK_MS = 50; // 20 Hz authoritative simulation
const INITIAL_TEAM_CASH = 950;
const INTERMISSION_SECONDS = 12;

interface InternalClient {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  lastMsgAt: number;
  msgBurst: number;
}

interface InternalRoom {
  code: string;
  solo: boolean;
  phase: 'lobby' | 'playing' | 'intermission' | 'gameover';
  wave: number;
  eraLevel: EraLevel;
  bossSpawnedForWave: boolean;
  zombiesRemainingToSpawn: number;
  spawnTimer: number;
  intermissionTimer: number;
  shockTimer: number;
  teamCash: number;
  totalCashEarned: number;
  bestWave: number;
  elapsedSeconds: number;
  upgrades: TeamUpgrades;
  players: Map<string, PlayerSnapshot>;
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
  pendingHits: HitResultEvent[];
  pendingExplosions: ExplosionEvent[];
  pendingBeams: BeamEvent[];
  pendingPickups: PickupEvent[];
  lastUpdateAt: number;
  lastActivityAt: number;
  nextId: number;
  wavePlan: ReturnType<typeof buildWavePlan>;
}

const clients = new Map<string, InternalClient>();
const rooms = new Map<string, InternalRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function getLanInfo(): LanInfo {
  const urls: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    const list = ifaces[name];
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${PORT}`);
      }
    }
  }
  if (urls.length === 0) {
    urls.push(`http://localhost:${PORT}`);
  }
  return { port: PORT, urls, hostname: os.hostname() };
}

function createInitialBarrels(): BarrelState[] {
  return BARREL_SPAWN_POINTS.map((b) => ({
    id: b.id,
    x: b.x,
    z: b.z,
    hp: 40,
    exploded: false,
  }));
}

function createInitialUpgrades(): TeamUpgrades {
  return {
    damageLevel: 0,
    reloadLevel: 0,
    maxHpLevel: 0,
    regenLevel: 0,
    shockBarrierLevel: 0,
    robotPowerLevel: 0,
  };
}

function createRoom(solo: boolean): InternalRoom {
  const code = generateRoomCode();
  const now = Date.now();
  const wavePlan = buildWavePlan(1, 1);
  const room: InternalRoom = {
    code,
    solo,
    phase: 'lobby',
    wave: 1,
    eraLevel: 1,
    bossSpawnedForWave: false,
    zombiesRemainingToSpawn: wavePlan.totalCount,
    spawnTimer: 1.5,
    intermissionTimer: 0,
    shockTimer: 0,
    teamCash: INITIAL_TEAM_CASH,
    totalCashEarned: INITIAL_TEAM_CASH,
    bestWave: 1,
    elapsedSeconds: 0,
    upgrades: createInitialUpgrades(),
    players: new Map(),
    zombies: [],
    turrets: [],
    robots: [],
    pickups: [],
    mines: [],
    airstrikes: [],
    barrels: createInitialBarrels(),
    projectiles: [],
    purchaseLog: [],
    killFeed: [],
    pendingHits: [],
    pendingExplosions: [],
    pendingBeams: [],
    pendingPickups: [],
    lastUpdateAt: now,
    lastActivityAt: now,
    nextId: 1,
    wavePlan,
  };
  rooms.set(code, room);
  return room;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(room: InternalRoom, payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const [playerId] of room.players) {
    const client = clients.get(playerId);
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function buildSnapshot(room: InternalRoom): RoomStateSnapshot {
  const aliveZombies = room.zombies.filter((z) => z.state !== 'dead' && z.hp > 0);
  const bossActive = aliveZombies.some((z) => z.kind === 'boss');
  return {
    code: room.code,
    phase: room.phase,
    wave: room.wave,
    eraLevel: room.eraLevel,
    bossActive,
    zombiesRemainingToSpawn: room.zombiesRemainingToSpawn,
    zombiesAlive: aliveZombies.length,
    intermissionTimer: Number(room.intermissionTimer.toFixed(1)),
    teamCash: room.teamCash,
    totalCashEarned: room.totalCashEarned,
    upgrades: { ...room.upgrades },
    players: Array.from(room.players.values()),
    zombies: room.zombies,
    turrets: room.turrets,
    robots: room.robots,
    pickups: room.pickups,
    mines: room.mines,
    airstrikes: room.airstrikes,
    barrels: room.barrels,
    projectiles: room.projectiles,
    purchaseLog: room.purchaseLog.slice(-6),
    killFeed: room.killFeed.slice(-6),
    serverTime: Date.now(),
    bestWave: room.bestWave,
    elapsedSeconds: Math.floor(room.elapsedSeconds),
  };
}

function listOpenRooms(): RoomSummary[] {
  const list: RoomSummary[] = [];
  for (const room of rooms.values()) {
    if (room.solo || room.players.size === 0) continue;
    const host = Array.from(room.players.values()).find((p) => p.isHost) ?? Array.from(room.players.values())[0];
    list.push({
      code: room.code,
      hostName: host?.name ?? 'Kurucu',
      playerCount: room.players.size,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      wave: room.wave,
      eraLevel: room.eraLevel,
      phase: room.phase,
    });
  }
  return list.slice(0, 12);
}

function addPlayerToRoom(room: InternalRoom, client: InternalClient, name: string): PlayerSnapshot {
  const idx = room.players.size;
  const slot = SPAWN_SLOTS[idx % SPAWN_SLOTS.length];
  const color = PLAYER_COLORS[idx % PLAYER_COLORS.length];
  const maxHp = 100 + room.upgrades.maxHpLevel * 25;
  const player: PlayerSnapshot = {
    id: client.id,
    name: sanitizePlayerName(name),
    color,
    x: slot.x,
    y: 0,
    z: slot.z,
    yaw: slot.yaw,
    pitch: 0,
    hp: maxHp,
    maxHp,
    armor: 25,
    maxArmor: 100,
    alive: true,
    downed: false,
    reviveProgress: 0,
    weaponId: 'm9',
    ownedWeapons: ['m9'],
    kills: 0,
    headshots: 0,
    deaths: 0,
    shotsFired: 0,
    shotsHit: 0,
    grenades: 1,
    mines: 0,
    airstrikes: 0,
    ready: true,
    isHost: room.players.size === 0,
    lastShotAt: 0,
    crouching: false,
    sprinting: false,
  };
  room.players.set(client.id, player);
  client.roomCode = room.code;
  room.lastActivityAt = Date.now();
  return player;
}

function removePlayerFromRoom(client: InternalClient): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;
  const removed = room.players.get(client.id);
  room.players.delete(client.id);
  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }
  if (removed?.isHost) {
    const nextHost = room.players.values().next().value as PlayerSnapshot | undefined;
    if (nextHost) nextHost.isHost = true;
  }
  broadcastToRoom(room, { type: 'room:state', state: buildSnapshot(room) });
}

function maybeDropPickup(room: InternalRoom, zombie: ZombieSnapshot): void {
  if (room.pickups.length >= 24) return;
  const drop = rollPickupDrop(zombie.kind, Math.random());
  if (!drop) return;
  room.pickups.push({
    id: `pk_${room.nextId++}`,
    kind: drop.kind,
    x: zombie.x + (Math.random() - 0.5) * 0.6,
    z: zombie.z + (Math.random() - 0.5) * 0.6,
    value: drop.value,
    ttl: 28,
  });
}

function applyPickupEffect(room: InternalRoom, kind: PickupKind, value: number, playerId: string | null, x: number, z: number, byRobot: boolean): void {
  if (kind === 'cash') {
    room.teamCash += value;
    room.totalCashEarned += value;
  } else if (kind === 'ammo') {
    if (byRobot) {
      broadcastToRoom(room, { type: 'ammo:refill', scope: 'bonus' });
    } else if (playerId) {
      const client = clients.get(playerId);
      if (client) sendJson(client.ws, { type: 'ammo:refill', scope: 'bonus' });
    }
  } else if (kind === 'medkit') {
    if (byRobot) {
      for (const p of room.players.values()) {
        if (!p.downed) p.hp = Math.min(p.maxHp, p.hp + Math.round(value * 0.7));
      }
    } else if (playerId) {
      const p = room.players.get(playerId);
      if (p && !p.downed) {
        p.hp = Math.min(p.maxHp, p.hp + value);
      }
    }
  }
  room.pendingPickups.push({
    playerId: playerId || 'team',
    kind,
    value,
    x,
    z,
    byRobot,
  });
}

function startWave(room: InternalRoom, waveNum: number): void {
  room.wave = waveNum;
  room.bestWave = Math.max(room.bestWave, waveNum);
  room.wavePlan = buildWavePlan(waveNum, room.players.size);
  room.zombiesRemainingToSpawn = room.wavePlan.totalCount;
  room.bossSpawnedForWave = false;
  room.spawnTimer = waveNum === 1 ? 1.2 : 0.7;
  room.phase = 'playing';
  room.intermissionTimer = 0;
  room.barrels = createInitialBarrels();

  for (const p of room.players.values()) {
    if (p.downed || !p.alive) {
      p.downed = false;
      p.alive = true;
      p.reviveProgress = 0;
      p.hp = Math.max(p.hp, Math.round(p.maxHp * 0.65));
    }
  }

  broadcastToRoom(room, { type: 'wave:start', wave: waveNum, total: room.wavePlan.totalCount });
}

function restartMatch(room: InternalRoom): void {
  room.teamCash = INITIAL_TEAM_CASH;
  room.totalCashEarned = INITIAL_TEAM_CASH;
  room.eraLevel = 1;
  room.elapsedSeconds = 0;
  room.upgrades = createInitialUpgrades();
  room.zombies = [];
  room.turrets = [];
  room.robots = [];
  room.pickups = [];
  room.mines = [];
  room.airstrikes = [];
  room.barrels = createInitialBarrels();
  room.projectiles = [];
  room.purchaseLog = [];
  room.killFeed = [];
  room.pendingHits = [];
  room.pendingExplosions = [];
  room.pendingBeams = [];
  room.pendingPickups = [];

  let i = 0;
  for (const p of room.players.values()) {
    const slot = SPAWN_SLOTS[i % SPAWN_SLOTS.length];
    p.x = slot.x;
    p.y = 0;
    p.z = slot.z;
    p.yaw = slot.yaw;
    p.pitch = 0;
    p.maxHp = 100;
    p.hp = 100;
    p.armor = 25;
    p.alive = true;
    p.downed = false;
    p.reviveProgress = 0;
    p.weaponId = 'm9';
    p.ownedWeapons = ['m9'];
    p.kills = 0;
    p.headshots = 0;
    p.deaths = 0;
    p.shotsFired = 0;
    p.shotsHit = 0;
    p.grenades = 1;
    p.mines = 0;
    p.airstrikes = 0;
    i++;
  }

  startWave(room, 1);
  broadcastToRoom(room, { type: 'ammo:refill', scope: 'reset' });
}

function killZombie(
  room: InternalRoom,
  zmb: ZombieSnapshot,
  killerName: string,
  weaponName: string,
  cashAwarded: number,
  headshot: boolean,
  shooter?: PlayerSnapshot
): void {
  zmb.state = 'dead';
  zmb.deathTimer = zmb.kind === 'boss' ? 1.1 : 0.55;
  room.teamCash += cashAwarded;
  room.totalCashEarned += cashAwarded;
  if (shooter) {
    shooter.kills++;
    if (headshot) shooter.headshots++;
  }
  room.killFeed.push({
    id: `kf_${room.nextId++}`,
    killer: killerName,
    victim: ZOMBIE_SPECS[zmb.kind].label,
    weapon: weaponName,
    headshot,
    at: Date.now(),
  });
  maybeDropPickup(room, zmb);
}

function triggerExplosion(
  room: InternalRoom,
  x: number,
  y: number,
  z: number,
  radius: number,
  damage: number,
  ownerId: string,
  kind: ExplosionEvent['kind']
): void {
  room.pendingExplosions.push({ x, y, z, radius, kind });

  if (kind === 'acid') {
    for (const p of room.players.values()) {
      if (p.downed || !p.alive) continue;
      const dist = Math.hypot(p.x - x, p.z - z);
      if (dist <= radius) {
        const falloff = Math.max(0.35, 1 - dist / radius);
        const res = applyIncomingDamage(p.hp, p.armor, Math.round(damage * falloff));
        p.hp = res.hp;
        p.armor = res.armor;
        if (p.hp <= 0) {
          p.downed = true;
          p.deaths++;
        }
        broadcastToRoom(room, {
          type: 'player:hurt',
          playerId: p.id,
          damage: res.healthDamage,
          fromX: x,
          fromZ: z,
        });
      }
    }
    return;
  }

  const label =
    kind === 'barrel'
      ? 'Varil Patlaması'
      : kind === 'launcher'
        ? 'MGL-6'
        : kind === 'mine'
          ? 'Yakınlık Mayını'
          : kind === 'airstrike'
            ? 'Hava Desteği'
            : kind === 'plasma'
              ? 'Plazma-X9'
              : 'El Bombası';

  const shooter = room.players.get(ownerId);
  for (const zmb of room.zombies) {
    if (zmb.state === 'dead' || zmb.hp <= 0) continue;
    const dist = Math.hypot(zmb.x - x, zmb.z - z);
    if (dist <= radius) {
      const falloff = Math.max(0.32, 1 - (dist / radius) * 0.68);
      const dmg = Math.round(damage * falloff);
      zmb.hp = Math.max(0, zmb.hp - dmg);
      zmb.hitFlash = 0.14;
      const killed = zmb.hp <= 0;
      let cashAwarded = 0;
      if (killed) {
        cashAwarded = ZOMBIE_SPECS[zmb.kind].cashReward;
        killZombie(room, zmb, shooter?.name ?? 'Takım', label, cashAwarded, false, shooter);
      }
      room.pendingHits.push({
        shooterId: ownerId,
        zombieId: zmb.id,
        x: zmb.x,
        y: zmb.y + zmb.height * 0.55,
        z: zmb.z,
        damage: dmg,
        headshot: false,
        killed,
        cashAwarded,
      });
    }
  }

  if (kind !== 'plasma') {
    for (const barrel of room.barrels) {
      if (barrel.exploded) continue;
      if (Math.hypot(barrel.x - x, barrel.z - z) <= radius * 0.85) {
        barrel.hp = 0;
        barrel.exploded = true;
        triggerExplosion(room, barrel.x, 0.8, barrel.z, 6.2, 260, ownerId, 'barrel');
      }
    }
  }
}

function handleShoot(
  room: InternalRoom,
  player: PlayerSnapshot,
  payload: { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; weaponId: WeaponId }
): void {
  if (room.phase !== 'playing' && room.phase !== 'intermission') return;
  if (player.downed || !player.alive) return;

  const wId = payload.weaponId;
  const wSpec = WEAPONS[wId];
  if (!wSpec || !player.ownedWeapons.includes(wId)) return;

  const len = Math.hypot(payload.dx, payload.dy, payload.dz);
  if (!Number.isFinite(len) || len < 0.001) return;
  const dx = payload.dx / len;
  const dy = payload.dy / len;
  const dz = payload.dz / len;

  const ox = Math.max(player.x - 1.2, Math.min(player.x + 1.2, Number(payload.ox) || player.x));
  const oy = Math.max(0.4, Math.min(2.6, Number(payload.oy) || 1.58));
  const oz = Math.max(player.z - 1.2, Math.min(player.z + 1.2, Number(payload.oz) || player.z));

  player.weaponId = wId;
  player.shotsFired++;
  player.lastShotAt = Date.now();

  // Projectile weapons: MGL-6 launcher & Plasma-X9
  if (wSpec.projectileType === 'launcher') {
    room.projectiles.push({
      id: `mgl_${room.nextId++}`,
      x: ox + dx * 0.7,
      y: oy - 0.1,
      z: oz + dz * 0.7,
      vx: dx * 28,
      vy: dy * 28 + 3.2,
      vz: dz * 28,
      kind: 'launcher',
      ownerId: player.id,
      ttl: 2.2,
    });
    return;
  }

  if (wSpec.projectileType === 'plasma') {
    room.projectiles.push({
      id: `pls_${room.nextId++}`,
      x: ox + dx * 0.8,
      y: oy - 0.05,
      z: oz + dz * 0.8,
      vx: dx * 42,
      vy: dy * 42,
      vz: dz * 42,
      kind: 'plasma',
      ownerId: player.id,
      ttl: 1.8,
    });
    return;
  }

  const { wallDist, hits } = raycastZombies(
    ox,
    oy,
    oz,
    dx,
    dy,
    dz,
    wSpec.range,
    wSpec.penetration,
    room.zombies,
    ARENA_OBSTACLES
  );

  // Bright cyan piercing beam for Railgun
  if (wSpec.projectileType === 'rail') {
    const endDist = hits.length > 0 ? Math.max(wallDist, hits[hits.length - 1].dist) : wallDist;
    room.pendingBeams.push({
      x1: ox + dx * 0.6,
      y1: oy - 0.06,
      z1: oz + dz * 0.6,
      x2: ox + dx * endDist,
      y2: oy + dy * endDist,
      z2: oz + dz * endDist,
      color: 0x06e6ff,
      kind: 'rail',
    });
  }

  // Explosive barrel check
  let hitBarrel: { barrel: BarrelState; dist: number } | null = null;
  for (const barrel of room.barrels) {
    if (barrel.exploded) continue;
    const bx = barrel.x - ox;
    const by = 0.65 - oy;
    const bz = barrel.z - oz;
    const proj = bx * dx + by * dy + bz * dz;
    if (proj < 0 || proj > wallDist) continue;
    const cx = ox + dx * proj - barrel.x;
    const cy = oy + dy * proj - 0.65;
    const cz = oz + dz * proj - barrel.z;
    if (cx * cx + cz * cz <= 0.45 * 0.45 && Math.abs(cy) <= 0.72) {
      if (!hitBarrel || proj < hitBarrel.dist) {
        hitBarrel = { barrel, dist: proj };
      }
    }
  }

  if (hitBarrel && (hits.length === 0 || hitBarrel.dist < hits[0].dist)) {
    const barrel = hitBarrel.barrel;
    const dmg = calculateShotDamage(wId, hitBarrel.dist, false, room.upgrades.damageLevel);
    barrel.hp -= dmg;
    player.shotsHit++;
    const exploded = barrel.hp <= 0;
    room.pendingHits.push({
      shooterId: player.id,
      barrelId: barrel.id,
      x: ox + dx * hitBarrel.dist,
      y: oy + dy * hitBarrel.dist,
      z: oz + dz * hitBarrel.dist,
      damage: dmg,
      headshot: false,
      killed: exploded,
      cashAwarded: 0,
    });
    if (exploded) {
      barrel.exploded = true;
      triggerExplosion(room, barrel.x, 0.8, barrel.z, 6.4, 280, player.id, 'barrel');
    }
    if (wSpec.projectileType !== 'rail') return;
  }

  if (hits.length > 0) {
    player.shotsHit++;
  }

  for (const hit of hits) {
    const zombie = room.zombies.find((z) => z.id === hit.zombieId);
    if (!zombie || zombie.state === 'dead' || zombie.hp <= 0) continue;

    const dmg = calculateShotDamage(wId, hit.dist, hit.headshot, room.upgrades.damageLevel);
    zombie.hp = Math.max(0, zombie.hp - dmg);
    zombie.hitFlash = 0.12;
    if (hit.headshot && zombie.state === 'chase' && zombie.kind !== 'brute' && zombie.kind !== 'boss') {
      zombie.state = 'stagger';
      zombie.attackTimer = 0.12;
    }

    const killed = zombie.hp <= 0;
    let cashAwarded = 0;
    if (killed) {
      cashAwarded = getKillCashReward(zombie.kind, hit.headshot, wId);
      killZombie(room, zombie, player.name, wSpec.name, cashAwarded, hit.headshot, player);
    } else if (hit.headshot) {
      const chip = 6;
      room.teamCash += chip;
      room.totalCashEarned += chip;
      cashAwarded = chip;
    }

    room.pendingHits.push({
      shooterId: player.id,
      zombieId: zombie.id,
      x: hit.hitX,
      y: hit.hitY,
      z: hit.hitZ,
      damage: dmg,
      headshot: hit.headshot,
      killed,
      cashAwarded,
    });
  }
}

function handleBuy(
  room: InternalRoom,
  player: PlayerSnapshot,
  itemId: string
): { ok: boolean; reason?: string; itemName?: string; cost?: number; weaponId?: WeaponId; eraLevel?: EraLevel } {
  const check = validatePurchase({
    itemId,
    teamCash: room.teamCash,
    eraLevel: room.eraLevel,
    ownedWeapons: player.ownedWeapons,
    upgrades: room.upgrades,
    turretCount: room.turrets.length,
    robots: room.robots,
    hp: player.hp,
    maxHp: player.maxHp,
    armor: player.armor,
    maxArmor: player.maxArmor,
    grenades: player.grenades,
    mines: player.mines,
    airstrikes: player.airstrikes,
  });
  if (!check.ok) {
    return { ok: false, reason: check.reason };
  }

  const spec = SHOP_ITEMS.find((i) => i.id === itemId)!;
  room.teamCash -= check.cost;
  let itemName = spec.name;

  if (spec.isEraUpgrade && room.eraLevel < 4) {
    room.eraLevel = (room.eraLevel + 1) as EraLevel;
    itemName = `${ERAS[room.eraLevel].name}`;
    broadcastToRoom(room, {
      type: 'era:upgraded',
      eraLevel: room.eraLevel,
      name: ERAS[room.eraLevel].name,
      buyerName: player.name,
    });
  } else if (spec.weaponId) {
    player.ownedWeapons.push(spec.weaponId);
    player.weaponId = spec.weaponId;
  } else if (spec.robotKind) {
    const rSpec = ROBOT_SPECS[spec.robotKind];
    const rx = player.x + (Math.random() - 0.5) * 2.4;
    const rz = player.z + (Math.random() - 0.5) * 2.4;
    const pos = resolveCircleObstacles(rx, rz, 0.55, ARENA_OBSTACLES);
    room.robots.push({
      id: `bot_${room.nextId++}`,
      kind: spec.robotKind,
      ownerId: player.id,
      x: pos.x,
      y: spec.robotKind === 'drone' || spec.robotKind === 'medic' ? 2.15 : 0,
      z: pos.z,
      yaw: player.yaw,
      hp: rSpec.maxHp,
      maxHp: rSpec.maxHp,
      cooldown: 0.4,
      targetId: null,
      actionBeamTarget: null,
    });
  } else if (itemId === 'ammo_single') {
    const client = clients.get(player.id);
    if (client) sendJson(client.ws, { type: 'ammo:refill', scope: 'single' });
  } else if (itemId === 'ammo_full') {
    const client = clients.get(player.id);
    if (client) sendJson(client.ws, { type: 'ammo:refill', scope: 'full' });
  } else if (itemId === 'armor_vest') {
    player.armor = player.maxArmor;
  } else if (itemId === 'medkit') {
    player.hp = player.maxHp;
    player.downed = false;
    player.alive = true;
  } else if (itemId === 'grenade_pack') {
    player.grenades = Math.min(6, player.grenades + 2);
  } else if (itemId === 'mine_pack') {
    player.mines = Math.min(6, player.mines + 2);
  } else if (itemId === 'airstrike_call') {
    player.airstrikes = Math.min(3, player.airstrikes + 1);
  } else if (itemId === 'deploy_turret') {
    const tx = player.x - Math.sin(player.yaw) * 1.4;
    const tz = player.z - Math.cos(player.yaw) * 1.4;
    const pos = resolveCircleObstacles(tx, tz, 0.55, ARENA_OBSTACLES);
    room.turrets.push({
      id: `tur_${room.nextId++}`,
      x: pos.x,
      z: pos.z,
      yaw: player.yaw,
      hp: 260,
      maxHp: 260,
      ammo: 220,
      fireCooldown: 0.22,
      targetId: null,
    });
  } else if (itemId === 'team_heal') {
    for (const mate of room.players.values()) {
      mate.downed = false;
      mate.alive = true;
      mate.reviveProgress = 0;
      mate.hp = mate.maxHp;
    }
  } else if (itemId === 'upg_damage') {
    room.upgrades.damageLevel++;
  } else if (itemId === 'upg_reload') {
    room.upgrades.reloadLevel++;
  } else if (itemId === 'upg_maxhp') {
    room.upgrades.maxHpLevel++;
    for (const mate of room.players.values()) {
      mate.maxHp += 25;
      mate.hp = Math.min(mate.maxHp, mate.hp + 25);
    }
  } else if (itemId === 'upg_shock') {
    room.upgrades.shockBarrierLevel++;
  } else if (itemId === 'upg_robot') {
    room.upgrades.robotPowerLevel++;
  }

  room.purchaseLog.push({
    id: `buy_${room.nextId++}`,
    buyerName: player.name,
    itemName,
    price: check.cost,
    at: Date.now(),
  });

  broadcastToRoom(room, {
    type: 'shop:bought',
    buyerName: player.name,
    itemName,
    price: check.cost,
    teamCash: room.teamCash,
  });

  return { ok: true, itemName, cost: check.cost, weaponId: spec.weaponId, eraLevel: room.eraLevel };
}

function stepRobots(room: InternalRoom, dt: number, standingPlayers: PlayerSnapshot[]): void {
  const powerMult = 1 + room.upgrades.robotPowerLevel * 0.25;
  const aliveZombies = room.zombies.filter((z) => z.state !== 'dead' && z.hp > 0);

  for (let i = 0; i < room.robots.length; i++) {
    const bot = room.robots[i];
    const spec = ROBOT_SPECS[bot.kind];
    bot.cooldown = Math.max(0, bot.cooldown - dt);
    bot.actionBeamTarget = null;

    if (bot.kind === 'collector') {
      // Chase nearest dropped pickup on the map and collect it for the squad
      let best: PickupState | null = null;
      let bestD = spec.range;
      for (const pk of room.pickups) {
        const d = Math.hypot(pk.x - bot.x, pk.z - bot.z);
        if (d < bestD) {
          bestD = d;
          best = pk;
        }
      }
      if (best) {
        const dx = best.x - bot.x;
        const dz = best.z - bot.z;
        const d = Math.max(0.01, bestD);
        bot.yaw = Math.atan2(dx, dz);
        if (d > 1.0) {
          const pos = resolveCircleObstacles(bot.x + (dx / d) * spec.speed * dt, bot.z + (dz / d) * spec.speed * dt, 0.45, ARENA_OBSTACLES);
          bot.x = pos.x;
          bot.z = pos.z;
        } else {
          const idx = room.pickups.indexOf(best);
          if (idx >= 0) {
            room.pickups.splice(idx, 1);
            applyPickupEffect(room, best.kind, best.value, bot.ownerId, best.x, best.z, true);
          }
        }
      } else if (standingPlayers.length > 0) {
        const owner = room.players.get(bot.ownerId) || standingPlayers[0];
        const tx = owner.x + Math.cos(i * 2.1 + Date.now() * 0.0008) * 3.0;
        const tz = owner.z + Math.sin(i * 2.1 + Date.now() * 0.0008) * 3.0;
        const dx = tx - bot.x;
        const dz = tz - bot.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.2) {
          bot.yaw = Math.atan2(dx, dz);
          const pos = resolveCircleObstacles(bot.x + (dx / d) * spec.speed * 0.65 * dt, bot.z + (dz / d) * spec.speed * 0.65 * dt, 0.45, ARENA_OBSTACLES);
          bot.x = pos.x;
          bot.z = pos.z;
        }
      }
      continue;
    }

    if (bot.kind === 'medic') {
      // Hover near the most injured or downed teammate and heal/revive them
      const allPlayers = Array.from(room.players.values());
      let patient = allPlayers[0];
      let worstRatio = 2;
      for (const p of allPlayers) {
        const ratio = p.downed ? -1 : p.hp / Math.max(1, p.maxHp);
        if (ratio < worstRatio) {
          worstRatio = ratio;
          patient = p;
        }
      }
      if (patient) {
        const tx = patient.x + 1.8 * Math.cos(Date.now() * 0.001 + i);
        const tz = patient.z + 1.8 * Math.sin(Date.now() * 0.001 + i);
        bot.x += (tx - bot.x) * Math.min(1, dt * 2.8);
        bot.z += (tz - bot.z) * Math.min(1, dt * 2.8);
        bot.y = 2.15 + Math.sin(Date.now() * 0.004 + i) * 0.16;
        bot.yaw = Math.atan2(patient.x - bot.x, patient.z - bot.z);

        const dist = Math.hypot(patient.x - bot.x, patient.z - bot.z);
        if (dist <= spec.range && (patient.downed || patient.hp < patient.maxHp || patient.armor < patient.maxArmor)) {
          bot.actionBeamTarget = { x: patient.x, y: 1.15, z: patient.z };
          if (bot.cooldown <= 0) {
            bot.cooldown = 0.65;
            if (patient.downed) {
              patient.reviveProgress = Math.min(1, patient.reviveProgress + 0.35 * powerMult);
              if (patient.reviveProgress >= 1) {
                patient.downed = false;
                patient.reviveProgress = 0;
                patient.hp = Math.round(patient.maxHp * 0.55);
              }
            } else {
              patient.hp = Math.min(patient.maxHp, patient.hp + Math.round(7 * powerMult));
              patient.armor = Math.min(patient.maxArmor, patient.armor + Math.round(4 * powerMult));
            }
            room.pendingBeams.push({
              x1: bot.x,
              y1: bot.y - 0.15,
              z1: bot.z,
              x2: patient.x,
              y2: 1.2,
              z2: patient.z,
              color: 0x22c55e,
              kind: 'medic',
            });
          }
        }
      }
      continue;
    }

    // Combat Robots: Drone & Mech
    let nearest: ZombieSnapshot | null = null;
    let nearDist = spec.range;
    for (const z of aliveZombies) {
      const d = Math.hypot(z.x - bot.x, z.z - bot.z);
      // Mech prioritizes boss/brute targets inside range
      const score = bot.kind === 'mech' && (z.kind === 'boss' || z.kind === 'brute') ? d * 0.55 : d;
      if (score < nearDist) {
        nearDist = score;
        nearest = z;
      }
    }

    if (bot.kind === 'drone') {
      const owner = room.players.get(bot.ownerId) || standingPlayers[0];
      if (owner) {
        const ang = Date.now() * 0.0012 + i * 2.2;
        const tx = owner.x + Math.cos(ang) * 2.7;
        const tz = owner.z + Math.sin(ang) * 2.7;
        bot.x += (tx - bot.x) * Math.min(1, dt * 3.0);
        bot.z += (tz - bot.z) * Math.min(1, dt * 3.0);
        bot.y = 2.45 + Math.sin(Date.now() * 0.005 + i) * 0.2;
      }
    } else if (bot.kind === 'mech') {
      if (nearest) {
        const dist = Math.hypot(nearest.x - bot.x, nearest.z - bot.z);
        if (dist > 7.5) {
          const dx = nearest.x - bot.x;
          const dz = nearest.z - bot.z;
          const pos = resolveCircleObstacles(
            bot.x + (dx / dist) * spec.speed * dt,
            bot.z + (dz / dist) * spec.speed * dt,
            0.78,
            ARENA_OBSTACLES
          );
          bot.x = pos.x;
          bot.z = pos.z;
        }
      }
    }

    if (nearest) {
      bot.targetId = nearest.id;
      bot.yaw = Math.atan2(nearest.x - bot.x, nearest.z - bot.z);
      if (bot.cooldown <= 0) {
        bot.cooldown = 1 / spec.fireRate;
        const dmg = Math.round(spec.damage * powerMult);
        nearest.hp = Math.max(0, nearest.hp - dmg);
        nearest.hitFlash = 0.09;
        const killed = nearest.hp <= 0;
        let cashAwarded = 0;
        if (killed) {
          cashAwarded = Math.round(ZOMBIE_SPECS[nearest.kind].cashReward * 0.9);
          killZombie(room, nearest, spec.name, spec.name, cashAwarded, false);
        }
        room.pendingBeams.push({
          x1: bot.x,
          y1: bot.kind === 'drone' ? bot.y - 0.1 : 1.55,
          z1: bot.z,
          x2: nearest.x,
          y2: nearest.y + nearest.height * 0.58,
          z2: nearest.z,
          color: bot.kind === 'drone' ? 0x38bdf8 : 0x06e6ff,
          kind: bot.kind === 'drone' ? 'drone' : 'mech',
        });
        room.pendingHits.push({
          shooterId: bot.id,
          zombieId: nearest.id,
          x: nearest.x,
          y: nearest.y + nearest.height * 0.58,
          z: nearest.z,
          damage: dmg,
          headshot: false,
          killed,
          cashAwarded,
          isRobot: true,
        });
      }
    } else {
      bot.targetId = null;
    }
  }
}

function stepRoom(room: InternalRoom, dt: number): void {
  if (room.players.size === 0) return;

  if (room.phase === 'intermission') {
    room.intermissionTimer -= dt;
    if (room.intermissionTimer <= 0) {
      startWave(room, room.wave + 1);
    }
  }

  if (room.phase === 'playing') {
    room.elapsedSeconds += dt;
    const aliveZombies = room.zombies.filter((z) => z.state !== 'dead' && z.hp > 0);

    // Spawn Boss on every 5th wave!
    if (room.wavePlan.hasBoss && !room.bossSpawnedForWave && room.zombiesRemainingToSpawn <= Math.floor(room.wavePlan.totalCount * 0.7)) {
      room.bossSpawnedForWave = true;
      const stats = createZombieStats('boss', room.wavePlan);
      room.zombies.push({
        id: `boss_${room.nextId++}`,
        kind: 'boss',
        x: 0,
        y: 0,
        z: -20.5,
        yaw: 0,
        hp: stats.hp,
        maxHp: stats.hp,
        speed: stats.speed,
        radius: stats.radius,
        height: stats.height,
        state: 'chase',
        attackTimer: 0,
        hitFlash: 0,
        targetPlayerId: null,
        deathTimer: 0,
      });
      broadcastToRoom(room, { type: 'wave:boss', wave: room.wave });
    }

    // Regular zombie spawns
    if (room.zombiesRemainingToSpawn > 0 && aliveZombies.length < room.wavePlan.maxSimultaneous) {
      room.spawnTimer -= dt;
      if (room.spawnTimer <= 0) {
        room.spawnTimer = room.wavePlan.spawnInterval;
        room.zombiesRemainingToSpawn--;

        const sp = ZOMBIE_SPAWN_POINTS[crypto.randomInt(ZOMBIE_SPAWN_POINTS.length)];
        const kind = pickZombieKind(room.wavePlan.weights, Math.random());
        const stats = createZombieStats(kind, room.wavePlan);
        const jitterX = (Math.random() - 0.5) * 3.0;
        const jitterZ = (Math.random() - 0.5) * 3.0;

        room.zombies.push({
          id: `z_${room.nextId++}`,
          kind,
          x: sp.x + jitterX,
          y: 0,
          z: sp.z + jitterZ,
          yaw: 0,
          hp: stats.hp,
          maxHp: stats.hp,
          speed: stats.speed,
          radius: stats.radius,
          height: stats.height,
          state: 'chase',
          attackTimer: 0,
          hitFlash: 0,
          targetPlayerId: null,
          deathTimer: 0,
        });
      }
    }

    // Revive downed teammates
    const activePlayers = Array.from(room.players.values());
    for (const mate of activePlayers) {
      if (!mate.downed) continue;
      let rescuerNearby = false;
      for (const other of activePlayers) {
        if (other.id === mate.id || other.downed || !other.alive) continue;
        if (Math.hypot(other.x - mate.x, other.z - mate.z) <= 2.3) {
          rescuerNearby = true;
          break;
        }
      }
      if (rescuerNearby) {
        mate.reviveProgress = Math.min(1, mate.reviveProgress + dt * 0.42);
        if (mate.reviveProgress >= 1) {
          mate.downed = false;
          mate.reviveProgress = 0;
          mate.hp = Math.round(mate.maxHp * 0.6);
        }
      } else {
        mate.reviveProgress = Math.max(0, mate.reviveProgress - dt * 0.2);
      }
    }

    const standingPlayers = activePlayers.filter((p) => p.alive && !p.downed);
    if (standingPlayers.length === 0) {
      room.phase = 'gameover';
      broadcastToRoom(room, { type: 'game:over', wave: room.wave, bestWave: room.bestWave });
      return;
    }

    // Bunker Shock Barrier zap (Era III+ upgrade)
    if (room.upgrades.shockBarrierLevel > 0) {
      room.shockTimer -= dt;
      if (room.shockTimer <= 0) {
        room.shockTimer = 1.1;
        const zapDmg = 28 * room.upgrades.shockBarrierLevel;
        for (const z of room.zombies) {
          if (z.state === 'dead' || z.hp <= 0) continue;
          if (z.z < -11.5 && z.z > -24 && Math.abs(z.x) < 11.5) {
            z.hp = Math.max(0, z.hp - zapDmg);
            z.hitFlash = 0.14;
            room.pendingBeams.push({
              x1: Math.sign(z.x || 1) * 10.5,
              y1: 1.8,
              z1: -18,
              x2: z.x,
              y2: 1.1,
              z2: z.z,
              color: 0x38e8ff,
              kind: 'shock',
            });
            if (z.hp <= 0) {
              killZombie(room, z, 'Şok Bariyeri', 'Bunker Şok', ZOMBIE_SPECS[z.kind].cashReward, false);
            }
          }
        }
      }
    }

    // Update zombies AI
    for (let i = room.zombies.length - 1; i >= 0; i--) {
      const z = room.zombies[i];
      z.hitFlash = Math.max(0, z.hitFlash - dt);

      if (z.state === 'dead') {
        z.deathTimer -= dt;
        if (z.deathTimer <= 0) {
          room.zombies.splice(i, 1);
        }
        continue;
      }

      const spec = ZOMBIE_SPECS[z.kind];
      let target = standingPlayers[0];
      let bestDist = Infinity;
      for (const p of standingPlayers) {
        const d = Math.hypot(p.x - z.x, p.z - z.z);
        if (d < bestDist) {
          bestDist = d;
          target = p;
        }
      }
      z.targetPlayerId = target.id;

      const toX = target.x - z.x;
      const toZ = target.z - z.z;
      const dist = Math.max(0.001, bestDist);
      const dirX = toX / dist;
      const dirZ = toZ / dist;
      z.yaw = Math.atan2(dirX, dirZ);

      if (z.state === 'stagger') {
        z.attackTimer -= dt;
        if (z.attackTimer <= 0) z.state = 'chase';
        continue;
      }

      if (z.state === 'windup') {
        z.attackTimer -= dt;
        if (z.attackTimer <= 0) {
          z.state = 'attack';
          z.attackTimer = spec.attackCooldown * 0.45;
          if (z.kind === 'spitter') {
            const flightTime = Math.min(1.1, Math.max(0.35, dist / 14.5));
            room.projectiles.push({
              id: `acid_${room.nextId++}`,
              x: z.x + dirX * 0.5,
              y: 1.38,
              z: z.z + dirZ * 0.5,
              vx: toX / flightTime,
              vy: (1.0 - 1.38 + 0.5 * 9.8 * flightTime * flightTime) / flightTime,
              vz: toZ / flightTime,
              kind: 'acid',
              ownerId: z.id,
              ttl: flightTime + 0.5,
            });
          } else if (dist <= spec.attackRange + 0.7) {
            const scaledDmg = Math.round(spec.damage * room.wavePlan.damageMult);
            const res = applyIncomingDamage(target.hp, target.armor, scaledDmg);
            target.hp = res.hp;
            target.armor = res.armor;
            if (target.hp <= 0) {
              target.downed = true;
              target.deaths++;
            }
            broadcastToRoom(room, {
              type: 'player:hurt',
              playerId: target.id,
              damage: res.healthDamage,
              fromX: z.x,
              fromZ: z.z,
            });
          }
        }
        continue;
      }

      if (z.state === 'attack') {
        z.attackTimer -= dt;
        if (z.attackTimer <= 0) z.state = 'chase';
        continue;
      }

      const wantsAttack =
        z.kind === 'spitter'
          ? dist <= spec.attackRange && dist >= 4.2 && z.attackTimer <= 0
          : dist <= spec.attackRange && z.attackTimer <= 0;

      if (wantsAttack && canAcquireAttackToken(room.zombies, 4)) {
        z.state = 'windup';
        z.attackTimer = spec.windupDuration;
        continue;
      }

      z.attackTimer = Math.max(0, z.attackTimer - dt);
      let moveX = dirX;
      let moveZ = dirZ;

      if (z.kind === 'spitter' && dist < 7.0) {
        moveX = -dirX * 0.45 + -dirZ * 0.65;
        moveZ = -dirZ * 0.45 + dirX * 0.65;
      } else if (z.kind === 'runner') {
        const weave = Math.sin(Date.now() * 0.005 + i) * 0.3;
        moveX += -dirZ * weave;
        moveZ += dirX * weave;
      }

      for (let j = 0; j < room.zombies.length; j++) {
        if (i === j) continue;
        const other = room.zombies[j];
        if (other.state === 'dead') continue;
        const sx = z.x - other.x;
        const sz = z.z - other.z;
        const sdSq = sx * sx + sz * sz;
        const minSep = z.radius + other.radius + 0.15;
        if (sdSq > 0.0001 && sdSq < minSep * minSep) {
          const sd = Math.sqrt(sdSq);
          const push = (minSep - sd) * 2.2;
          moveX += (sx / sd) * push;
          moveZ += (sz / sd) * push;
        }
      }

      const mLen = Math.hypot(moveX, moveZ) || 1;
      const slowMult = room.upgrades.shockBarrierLevel > 0 && z.z < -11.5 && z.z > -24 && Math.abs(z.x) < 11.5 ? 0.58 : 1;
      const resolved = resolveCircleObstacles(
        z.x + (moveX / mLen) * z.speed * slowMult * dt,
        z.z + (moveZ / mLen) * z.speed * slowMult * dt,
        z.radius,
        ARENA_OBSTACLES
      );
      z.x = resolved.x;
      z.z = resolved.z;
    }

    // Step proximity mines
    for (let mIdx = room.mines.length - 1; mIdx >= 0; mIdx--) {
      const m = room.mines[mIdx];
      m.ttl -= dt;
      if (m.ttl <= 0) {
        room.mines.splice(mIdx, 1);
        continue;
      }
      let triggered = false;
      for (const z of room.zombies) {
        if (z.state === 'dead' || z.hp <= 0) continue;
        if (Math.hypot(z.x - m.x, z.z - m.z) <= 2.25) {
          triggered = true;
          break;
        }
      }
      if (triggered) {
        room.mines.splice(mIdx, 1);
        triggerExplosion(room, m.x, 0.35, m.z, 6.4, 340, m.ownerId, 'mine');
      }
    }

    // Step airstrike salvos
    for (let aIdx = room.airstrikes.length - 1; aIdx >= 0; aIdx--) {
      const a = room.airstrikes[aIdx];
      a.timer -= dt;
      a.nextSalvoIn -= dt;
      if (a.nextSalvoIn <= 0 && a.salvosLeft > 0) {
        a.salvosLeft--;
        a.nextSalvoIn = 0.65;
        const ox = a.x + (Math.random() - 0.5) * 6.5;
        const oz = a.z + (Math.random() - 0.5) * 6.5;
        triggerExplosion(room, ox, 0.4, oz, 8.2, 460, 'team', 'airstrike');
      }
      if (a.salvosLeft <= 0) {
        room.airstrikes.splice(aIdx, 1);
      }
    }

    // Step player pickup collection
    for (let pIdx = room.pickups.length - 1; pIdx >= 0; pIdx--) {
      const pk = room.pickups[pIdx];
      pk.ttl -= dt;
      if (pk.ttl <= 0) {
        room.pickups.splice(pIdx, 1);
        continue;
      }
      for (const p of standingPlayers) {
        if (Math.hypot(p.x - pk.x, p.z - pk.z) <= 2.1) {
          room.pickups.splice(pIdx, 1);
          applyPickupEffect(room, pk.kind, pk.value, p.id, pk.x, pk.z, false);
          break;
        }
      }
    }

    // Step helper robots
    stepRobots(room, dt, standingPlayers);

    // Step turrets
    for (let tIdx = room.turrets.length - 1; tIdx >= 0; tIdx--) {
      const t = room.turrets[tIdx];
      t.fireCooldown -= dt;
      let nearest: ZombieSnapshot | null = null;
      let nearDist = 22;
      for (const z of room.zombies) {
        if (z.state === 'dead' || z.hp <= 0) continue;
        const d = Math.hypot(z.x - t.x, z.z - t.z);
        if (d < nearDist) {
          nearDist = d;
          nearest = z;
        }
      }
      if (nearest) {
        t.targetId = nearest.id;
        t.yaw = Math.atan2(nearest.x - t.x, nearest.z - t.z);
        if (t.fireCooldown <= 0 && t.ammo > 0) {
          t.fireCooldown = 0.22;
          t.ammo--;
          const dmg = Math.round(30 * (1 + room.upgrades.damageLevel * 0.15));
          nearest.hp = Math.max(0, nearest.hp - dmg);
          nearest.hitFlash = 0.09;
          const killed = nearest.hp <= 0;
          let cashAwarded = 0;
          if (killed) {
            cashAwarded = Math.round(ZOMBIE_SPECS[nearest.kind].cashReward * 0.85);
            killZombie(room, nearest, 'Oto-Taret', 'Taret', cashAwarded, false);
          }
          room.pendingHits.push({
            shooterId: t.id,
            zombieId: nearest.id,
            x: nearest.x,
            y: nearest.y + nearest.height * 0.6,
            z: nearest.z,
            damage: dmg,
            headshot: false,
            killed,
            cashAwarded,
            isTurret: true,
          });
        }
      } else {
        t.targetId = null;
      }
      if (t.ammo <= 0) room.turrets.splice(tIdx, 1);
    }

    // Check wave completion
    const remainingLiving = room.zombies.filter((z) => z.state !== 'dead' && z.hp > 0).length;
    if (room.zombiesRemainingToSpawn <= 0 && remainingLiving === 0) {
      const bonus = getWaveClearBonus(room.wave);
      room.teamCash += bonus;
      room.totalCashEarned += bonus;
      room.phase = 'intermission';
      room.intermissionTimer = INTERMISSION_SECONDS;
      broadcastToRoom(room, { type: 'wave:clear', wave: room.wave, bonus });
    }
  }

  // Update projectiles (acid, grenade, MGL launcher, plasma)
  for (let i = room.projectiles.length - 1; i >= 0; i--) {
    const pr = room.projectiles[i];
    pr.ttl -= dt;
    if (pr.kind !== 'plasma') {
      pr.vy -= 9.8 * dt;
    }
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.z += pr.vz * dt;

    let hitEnemy = false;
    if (pr.kind === 'launcher' || pr.kind === 'plasma') {
      for (const z of room.zombies) {
        if (z.state === 'dead' || z.hp <= 0) continue;
        if (Math.hypot(z.x - pr.x, z.z - pr.z) <= z.radius + 0.55 && Math.abs(pr.y - (z.y + z.height * 0.5)) <= 1.15) {
          hitEnemy = true;
          break;
        }
      }
    }

    if (hitEnemy || pr.y <= 0.14 || pr.ttl <= 0) {
      if (pr.kind === 'grenade') {
        triggerExplosion(room, pr.x, 0.4, pr.z, 6.2, 240, pr.ownerId, 'grenade');
      } else if (pr.kind === 'launcher') {
        triggerExplosion(room, pr.x, 0.45, pr.z, 5.6, Math.round(245 * (1 + room.upgrades.damageLevel * 0.18)), pr.ownerId, 'launcher');
      } else if (pr.kind === 'plasma') {
        triggerExplosion(room, pr.x, Math.max(0.4, pr.y), pr.z, 3.3, Math.round(145 * (1 + room.upgrades.damageLevel * 0.18)), pr.ownerId, 'plasma');
      } else {
        triggerExplosion(room, pr.x, 0.25, pr.z, 2.8, Math.round(16 * room.wavePlan.damageMult), pr.ownerId, 'acid');
      }
      room.projectiles.splice(i, 1);
    }
  }

  broadcastToRoom(room, {
    type: 'room:state',
    state: buildSnapshot(room),
    hits: room.pendingHits.length > 0 ? room.pendingHits : undefined,
    explosions: room.pendingExplosions.length > 0 ? room.pendingExplosions : undefined,
    beams: room.pendingBeams.length > 0 ? room.pendingBeams : undefined,
    pickups: room.pendingPickups.length > 0 ? room.pendingPickups : undefined,
  });
  room.pendingHits = [];
  room.pendingExplosions = [];
  room.pendingBeams = [];
  room.pendingPickups = [];
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, players: clients.size });
});

app.get('/api/lan-info', (_req, res) => {
  res.json(getLanInfo());
});

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: listOpenRooms() });
});

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 16384,
});

wss.on('connection', (ws) => {
  const clientId = `p_${crypto.randomBytes(6).toString('hex')}`;
  const client: InternalClient = {
    id: clientId,
    ws,
    roomCode: null,
    lastMsgAt: Date.now(),
    msgBurst: 0,
  };
  clients.set(clientId, client);

  sendJson(ws, {
    type: 'welcome',
    playerId: clientId,
    lan: getLanInfo(),
    rooms: listOpenRooms(),
  });

  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - client.lastMsgAt < 1000) {
      client.msgBurst++;
      if (client.msgBurst > 120) return;
    } else {
      client.lastMsgAt = now;
      client.msgBurst = 0;
    }

    let msg: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw.toString());
      if (!parsed || typeof parsed !== 'object') return;
      msg = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(msg.type || '');
    if (type === 'ping') {
      sendJson(ws, { type: 'pong', t: Number(msg.t) || now });
      return;
    }
    if (type === 'rooms:list') {
      sendJson(ws, { type: 'rooms:list', rooms: listOpenRooms() });
      return;
    }
    if (type === 'room:create') {
      removePlayerFromRoom(client);
      if (rooms.size >= MAX_ROOMS) {
        sendJson(ws, { type: 'error', message: 'Sunucu oda limiti dolu.' });
        return;
      }
      const solo = Boolean(msg.solo);
      const room = createRoom(solo);
      addPlayerToRoom(room, client, String(msg.name || 'Komutan'));
      startWave(room, 1);
      sendJson(ws, { type: 'room:joined', state: buildSnapshot(room), solo });
      return;
    }
    if (type === 'room:join') {
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      const room = rooms.get(code);
      if (!room || room.solo) {
        sendJson(ws, { type: 'error', message: `"${code}" kodlu LAN odası bulunamadı.` });
        return;
      }
      if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
        sendJson(ws, { type: 'error', message: 'Oda dolu (Maksimum 4 oyuncu).' });
        return;
      }
      removePlayerFromRoom(client);
      addPlayerToRoom(room, client, String(msg.name || 'Asker'));
      sendJson(ws, { type: 'room:joined', state: buildSnapshot(room), solo: false });
      broadcastToRoom(room, { type: 'room:state', state: buildSnapshot(room) });
      return;
    }
    if (type === 'room:leave') {
      removePlayerFromRoom(client);
      sendJson(ws, { type: 'rooms:list', rooms: listOpenRooms() });
      return;
    }

    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    if (!room) return;
    const player = room.players.get(client.id);
    if (!player) return;
    room.lastActivityAt = now;

    if (type === 'player:move') {
      const nx = Number(msg.x);
      const ny = Number(msg.y);
      const nz = Number(msg.z);
      if (Number.isFinite(nx) && Number.isFinite(nz)) {
        const clamped = resolveCircleObstacles(nx, nz, 0.45, ARENA_OBSTACLES);
        player.x = clamped.x;
        player.z = clamped.z;
      }
      if (Number.isFinite(ny)) player.y = Math.max(0, Math.min(3.5, ny));
      if (Number.isFinite(Number(msg.yaw))) player.yaw = Number(msg.yaw);
      if (Number.isFinite(Number(msg.pitch))) player.pitch = Math.max(-1.45, Math.min(1.45, Number(msg.pitch)));
      if (typeof msg.crouching === 'boolean') player.crouching = msg.crouching;
      if (typeof msg.sprinting === 'boolean') player.sprinting = msg.sprinting;
      const wid = msg.weaponId as WeaponId;
      if (wid && player.ownedWeapons.includes(wid)) player.weaponId = wid;
      return;
    }

    if (type === 'player:shoot') {
      handleShoot(room, player, {
        ox: Number(msg.ox),
        oy: Number(msg.oy),
        oz: Number(msg.oz),
        dx: Number(msg.dx),
        dy: Number(msg.dy),
        dz: Number(msg.dz),
        weaponId: msg.weaponId as WeaponId,
      });
      return;
    }

    if (type === 'player:grenade') {
      if (player.downed || player.grenades <= 0) return;
      player.grenades--;
      const dx = Number(msg.dx) || 0;
      const dy = Number(msg.dy) || 0.25;
      const dz = Number(msg.dz) || -1;
      const len = Math.hypot(dx, dy, dz) || 1;
      room.projectiles.push({
        id: `gr_${room.nextId++}`,
        x: player.x + (dx / len) * 0.6,
        y: Math.max(1.2, player.y + PLAYER_HEIGHT * 0.8),
        z: player.z + (dz / len) * 0.6,
        vx: (dx / len) * 16.5,
        vy: Math.max(3.5, (dy / len) * 14 + 4.2),
        vz: (dz / len) * 16.5,
        kind: 'grenade',
        ownerId: player.id,
        ttl: 1.55,
      });
      return;
    }

    if (type === 'player:mine') {
      if (player.downed || player.mines <= 0 || room.mines.length >= 12) return;
      player.mines--;
      const mx = player.x - Math.sin(player.yaw) * 1.1;
      const mz = player.z - Math.cos(player.yaw) * 1.1;
      const pos = resolveCircleObstacles(mx, mz, 0.35, ARENA_OBSTACLES);
      room.mines.push({ id: `mn_${room.nextId++}`, ownerId: player.id, x: pos.x, z: pos.z, armed: true, ttl: 90 });
      return;
    }

    if (type === 'player:airstrike') {
      if (player.downed || player.airstrikes <= 0) return;
      player.airstrikes--;
      const alive = room.zombies.filter((z) => z.state !== 'dead' && z.hp > 0);
      let ax = player.x - Math.sin(player.yaw) * 12;
      let az = player.z - Math.cos(player.yaw) * 12;
      if (alive.length > 0) {
        const target = alive[0];
        ax = target.x;
        az = target.z;
      }
      room.airstrikes.push({
        id: `as_${room.nextId++}`,
        x: ax,
        z: az,
        timer: 2.2,
        salvosLeft: 3,
        nextSalvoIn: 0.75,
      });
      broadcastToRoom(room, { type: 'airstrike:called', x: ax, z: az, by: player.name });
      return;
    }

    if (type === 'ammo:station') {
      const stationId = String(msg.stationId || '');
      const st = AMMO_STATIONS.find((s) => s.id === stationId);
      if (!st) return;
      if (Math.hypot(player.x - st.x, player.z - st.z) > AMMO_STATION_INTERACT_RADIUS + 0.8) return;
      if (room.teamCash < st.cost) {
        sendJson(ws, { type: 'error', message: `Cephane için $${st.cost} gerekli.` });
        return;
      }
      room.teamCash -= st.cost;
      sendJson(ws, { type: 'ammo:refill', scope: 'full' });
      broadcastToRoom(room, {
        type: 'shop:bought',
        buyerName: player.name,
        itemName: st.label,
        price: st.cost,
        teamCash: room.teamCash,
      });
      return;
    }

    if (type === 'shop:buy') {
      const result = handleBuy(room, player, String(msg.itemId || ''));
      sendJson(ws, { type: 'shop:result', itemId: String(msg.itemId || ''), ...result });
      return;
    }

    if (type === 'game:restart') {
      if (player.isHost || room.phase === 'gameover') restartMatch(room);
      return;
    }

    if (type === 'wave:skip_intermission') {
      if (room.phase === 'intermission' && player.isHost) startWave(room, room.wave + 1);
    }
  });

  ws.on('close', () => {
    removePlayerFromRoom(client);
    clients.delete(clientId);
  });
  ws.on('error', () => {
    removePlayerFromRoom(client);
    clients.delete(clientId);
  });
});

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    const dt = Math.min(0.1, Math.max(0.01, (now - room.lastUpdateAt) / 1000));
    room.lastUpdateAt = now;
    stepRoom(room, dt);
    if (now - room.lastActivityAt > 30 * 60 * 1000 && room.players.size === 0) {
      rooms.delete(room.code);
    }
  }
}, ROOM_TICK_MS);

async function bootstrap() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    const lan = getLanInfo();
    console.log(`Kizil Karantina server listening on:`);
    console.log(`  Local: http://localhost:${PORT}`);
    for (const url of lan.urls) {
      console.log(`  LAN:   ${url}`);
    }
  });
}

bootstrap().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
