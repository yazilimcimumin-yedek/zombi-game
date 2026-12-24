import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ARENA_OBSTACLES,
  BARREL_SPAWN_POINTS,
  MAX_PLAYERS_PER_ROOM,
  PLAYER_COLORS,
  PLAYER_HEIGHT,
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
  sanitizePlayerName,
  validatePurchase,
} from './src/game/rules';
import {
  BarrelState,
  ExplosionEvent,
  HitResultEvent,
  KillFeedEntry,
  LanInfo,
  PlayerSnapshot,
  ProjectileSnapshot,
  PurchaseLogEntry,
  RoomStateSnapshot,
  RoomSummary,
  TeamUpgrades,
  TurretState,
  WeaponId,
  ZombieSnapshot,
} from './src/game/types';

const PORT = Number(process.env.PORT || 3000);
const MAX_ROOMS = 32;
const ROOM_TICK_MS = 50; // 20 Hz server simulation & broadcast
const INITIAL_TEAM_CASH = 850;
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
  zombiesRemainingToSpawn: number;
  spawnTimer: number;
  intermissionTimer: number;
  teamCash: number;
  totalCashEarned: number;
  bestWave: number;
  elapsedSeconds: number;
  upgrades: TeamUpgrades;
  players: Map<string, PlayerSnapshot>;
  zombies: ZombieSnapshot[];
  turrets: TurretState[];
  barrels: BarrelState[];
  projectiles: ProjectileSnapshot[];
  purchaseLog: PurchaseLogEntry[];
  killFeed: KillFeedEntry[];
  pendingHits: HitResultEvent[];
  pendingExplosions: ExplosionEvent[];
  lastUpdateAt: number;
  lastActivityAt: number;
  nextId: number;
  wavePlan: ReturnType<typeof buildWavePlan>;
  ammoSyncRequests: Map<string, 'full' | WeaponId>;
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

function createRoom(solo: boolean): InternalRoom {
  const code = generateRoomCode();
  const now = Date.now();
  const wavePlan = buildWavePlan(1, 1);
  const room: InternalRoom = {
    code,
    solo,
    phase: 'lobby',
    wave: 1,
    zombiesRemainingToSpawn: wavePlan.totalCount,
    spawnTimer: 1.5,
    intermissionTimer: 0,
    teamCash: INITIAL_TEAM_CASH,
    totalCashEarned: INITIAL_TEAM_CASH,
    bestWave: 1,
    elapsedSeconds: 0,
    upgrades: {
      damageLevel: 0,
      reloadLevel: 0,
      maxHpLevel: 0,
      regenLevel: 0,
    },
    players: new Map(),
    zombies: [],
    turrets: [],
    barrels: createInitialBarrels(),
    projectiles: [],
    purchaseLog: [],
    killFeed: [],
    pendingHits: [],
    pendingExplosions: [],
    lastUpdateAt: now,
    lastActivityAt: now,
    nextId: 1,
    wavePlan,
    ammoSyncRequests: new Map(),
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
  const aliveZombies = room.zombies.filter((z) => z.state !== 'dead' && z.hp > 0).length;
  return {
    code: room.code,
    phase: room.phase,
    wave: room.wave,
    zombiesRemainingToSpawn: room.zombiesRemainingToSpawn,
    zombiesAlive: aliveZombies,
    intermissionTimer: Number(room.intermissionTimer.toFixed(1)),
    teamCash: room.teamCash,
    totalCashEarned: room.totalCashEarned,
    upgrades: { ...room.upgrades },
    players: Array.from(room.players.values()),
    zombies: room.zombies,
    turrets: room.turrets,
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

function startWave(room: InternalRoom, waveNum: number): void {
  room.wave = waveNum;
  room.bestWave = Math.max(room.bestWave, waveNum);
  room.wavePlan = buildWavePlan(waveNum, room.players.size);
  room.zombiesRemainingToSpawn = room.wavePlan.totalCount;
  room.spawnTimer = waveNum === 1 ? 1.2 : 0.7;
  room.phase = 'playing';
  room.intermissionTimer = 0;
  room.barrels = createInitialBarrels();

  // Revive any downed players at wave start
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
  room.elapsedSeconds = 0;
  room.upgrades = { damageLevel: 0, reloadLevel: 0, maxHpLevel: 0, regenLevel: 0 };
  room.zombies = [];
  room.turrets = [];
  room.barrels = createInitialBarrels();
  room.projectiles = [];
  room.purchaseLog = [];
  room.killFeed = [];
  room.pendingHits = [];
  room.pendingExplosions = [];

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
    i++;
  }

  startWave(room, 1);
  broadcastToRoom(room, { type: 'ammo:refill', scope: 'reset' });
}

function triggerExplosion(
  room: InternalRoom,
  x: number,
  y: number,
  z: number,
  radius: number,
  damage: number,
  ownerId: string,
  kind: 'grenade' | 'barrel' | 'acid'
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

  const shooter = room.players.get(ownerId);
  for (const zmb of room.zombies) {
    if (zmb.state === 'dead' || zmb.hp <= 0) continue;
    const dist = Math.hypot(zmb.x - x, zmb.z - z);
    if (dist <= radius) {
      const falloff = Math.max(0.3, 1 - (dist / radius) * 0.72);
      const dmg = Math.round(damage * falloff);
      zmb.hp = Math.max(0, zmb.hp - dmg);
      zmb.hitFlash = 0.14;
      const killed = zmb.hp <= 0;
      let cashAwarded = 0;
      if (killed) {
        zmb.state = 'dead';
        zmb.deathTimer = 0.55;
        cashAwarded = ZOMBIE_SPECS[zmb.kind].cashReward;
        room.teamCash += cashAwarded;
        room.totalCashEarned += cashAwarded;
        if (shooter) shooter.kills++;
        room.killFeed.push({
          id: `kf_${room.nextId++}`,
          killer: shooter?.name ?? 'Takım',
          victim: ZOMBIE_SPECS[zmb.kind].label,
          weapon: kind === 'barrel' ? 'Varil Patlaması' : 'El Bombası',
          headshot: false,
          at: Date.now(),
        });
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

  // Chain-detonate nearby explosive barrels
  for (const barrel of room.barrels) {
    if (barrel.exploded) continue;
    if (Math.hypot(barrel.x - x, barrel.z - z) <= radius * 0.85) {
      barrel.hp = 0;
      barrel.exploded = true;
      triggerExplosion(room, barrel.x, 0.8, barrel.z, 6.2, 260, ownerId, 'barrel');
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

  // Normalize ray direction safely
  const len = Math.hypot(payload.dx, payload.dy, payload.dz);
  if (!Number.isFinite(len) || len < 0.001) return;
  const dx = payload.dx / len;
  const dy = payload.dy / len;
  const dz = payload.dz / len;

  // Anchor ray near player's authoritative position (with mild lag tolerance)
  const ox = Math.max(player.x - 1.2, Math.min(player.x + 1.2, Number(payload.ox) || player.x));
  const oy = Math.max(0.4, Math.min(2.6, Number(payload.oy) || 1.58));
  const oz = Math.max(player.z - 1.2, Math.min(player.z + 1.2, Number(payload.oz) || player.z));

  player.weaponId = wId;
  player.shotsFired++;
  player.lastShotAt = Date.now();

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

  // Check explosive barrels along the same ray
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
    return;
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
    if (hit.headshot && zombie.state === 'chase' && zombie.kind !== 'brute') {
      zombie.state = 'stagger';
      zombie.attackTimer = 0.12;
    }

    const killed = zombie.hp <= 0;
    let cashAwarded = 0;
    if (killed) {
      zombie.state = 'dead';
      zombie.deathTimer = 0.55;
      cashAwarded = getKillCashReward(zombie.kind, hit.headshot, wId);
      room.teamCash += cashAwarded;
      room.totalCashEarned += cashAwarded;
      player.kills++;
      if (hit.headshot) player.headshots++;

      room.killFeed.push({
        id: `kf_${room.nextId++}`,
        killer: player.name,
        victim: ZOMBIE_SPECS[zombie.kind].label,
        weapon: wSpec.name,
        headshot: hit.headshot,
        at: Date.now(),
      });
    } else if (hit.headshot) {
      // small chip bonus on precision hit rewards skillful aim
      const chip = 5;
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

function handleBuy(room: InternalRoom, player: PlayerSnapshot, itemId: string): { ok: boolean; reason?: string; itemName?: string; cost?: number; weaponId?: WeaponId } {
  const check = validatePurchase({
    itemId,
    teamCash: room.teamCash,
    ownedWeapons: player.ownedWeapons,
    upgrades: room.upgrades,
    turretCount: room.turrets.length,
    hp: player.hp,
    maxHp: player.maxHp,
    armor: player.armor,
    maxArmor: player.maxArmor,
    grenades: player.grenades,
  });
  if (!check.ok) {
    return { ok: false, reason: check.reason };
  }

  const spec = SHOP_ITEMS.find((i) => i.id === itemId)!;
  room.teamCash -= check.cost;

  if (spec.weaponId) {
    player.ownedWeapons.push(spec.weaponId);
    player.weaponId = spec.weaponId;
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
  } else if (itemId === 'deploy_turret') {
    const tx = player.x - Math.sin(player.yaw) * 1.4;
    const tz = player.z - Math.cos(player.yaw) * 1.4;
    const pos = resolveCircleObstacles(tx, tz, 0.55, ARENA_OBSTACLES);
    room.turrets.push({
      id: `tur_${room.nextId++}`,
      x: pos.x,
      z: pos.z,
      yaw: player.yaw,
      hp: 250,
      maxHp: 250,
      ammo: 180,
      fireCooldown: 0.25,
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
  }

  room.purchaseLog.push({
    id: `buy_${room.nextId++}`,
    buyerName: player.name,
    itemName: spec.name,
    price: check.cost,
    at: Date.now(),
  });

  broadcastToRoom(room, {
    type: 'shop:bought',
    buyerName: player.name,
    itemName: spec.name,
    price: check.cost,
    teamCash: room.teamCash,
  });

  return { ok: true, itemName: spec.name, cost: check.cost, weaponId: spec.weaponId };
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

    // Spawn zombies up to concurrent limit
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

    // Revive downed teammates if another standing teammate is close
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

    // Check total squad defeat
    if (standingPlayers.length === 0) {
      room.phase = 'gameover';
      broadcastToRoom(room, { type: 'game:over', wave: room.wave, bestWave: room.bestWave });
      return;
    }

    // Update zombies AI with attack token pool & distinct archetype policies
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

      // Choose nearest standing player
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
            // Launch glowing acid glob toward player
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
          } else if (dist <= spec.attackRange + 0.65) {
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
        if (z.attackTimer <= 0) {
          z.state = 'chase';
        }
        continue;
      }

      // Chase behavior differs per archetype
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

      // Spitters keep mid-range & strafe slightly
      if (z.kind === 'spitter' && dist < 7.0) {
        moveX = -dirX * 0.45 + -dirZ * 0.65;
        moveZ = -dirZ * 0.45 + dirX * 0.65;
      } else if (z.kind === 'runner') {
        // Runners weave laterally when approaching
        const weave = Math.sin(Date.now() * 0.005 + i) * 0.32;
        moveX += -dirZ * weave;
        moveZ += dirX * weave;
      }

      // Soft separation force against nearby zombies so hordes spread organically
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
      const stepX = z.x + (moveX / mLen) * z.speed * dt;
      const stepZ = z.z + (moveZ / mLen) * z.speed * dt;
      const resolved = resolveCircleObstacles(stepX, stepZ, z.radius, ARENA_OBSTACLES);
      z.x = resolved.x;
      z.z = resolved.z;
    }

    // Update automated turrets
    for (let tIdx = room.turrets.length - 1; tIdx >= 0; tIdx--) {
      const t = room.turrets[tIdx];
      t.fireCooldown -= dt;
      let nearest: ZombieSnapshot | null = null;
      let nearDist = 20;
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
          t.fireCooldown = 0.24;
          t.ammo--;
          const dmg = Math.round(28 * (1 + room.upgrades.damageLevel * 0.15));
          nearest.hp = Math.max(0, nearest.hp - dmg);
          nearest.hitFlash = 0.09;
          const killed = nearest.hp <= 0;
          let cashAwarded = 0;
          if (killed) {
            nearest.state = 'dead';
            nearest.deathTimer = 0.55;
            cashAwarded = Math.round(ZOMBIE_SPECS[nearest.kind].cashReward * 0.85);
            room.teamCash += cashAwarded;
            room.totalCashEarned += cashAwarded;
            room.killFeed.push({
              id: `kf_${room.nextId++}`,
              killer: 'Oto-Taret',
              victim: ZOMBIE_SPECS[nearest.kind].label,
              weapon: 'Taret',
              headshot: false,
              at: Date.now(),
            });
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
      if (t.ammo <= 0) {
        room.turrets.splice(tIdx, 1);
      }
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

  // Update projectiles (acid & grenades)
  for (let i = room.projectiles.length - 1; i >= 0; i--) {
    const pr = room.projectiles[i];
    pr.ttl -= dt;
    pr.vy -= 9.8 * dt;
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.z += pr.vz * dt;

    if (pr.y <= 0.12 || pr.ttl <= 0) {
      if (pr.kind === 'grenade') {
        triggerExplosion(room, pr.x, 0.4, pr.z, 6.2, 240, pr.ownerId, 'grenade');
      } else {
        triggerExplosion(room, pr.x, 0.25, pr.z, 2.8, Math.round(16 * room.wavePlan.damageMult), pr.ownerId, 'acid');
      }
      room.projectiles.splice(i, 1);
    }
  }

  // Broadcast snapshot & transient combat events
  broadcastToRoom(room, {
    type: 'room:state',
    state: buildSnapshot(room),
    hits: room.pendingHits.length > 0 ? room.pendingHits : undefined,
    explosions: room.pendingExplosions.length > 0 ? room.pendingExplosions : undefined,
  });
  room.pendingHits = [];
  room.pendingExplosions = [];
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
      if (client.msgBurst > 120) return; // gentle flood guard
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
      if (Number.isFinite(ny)) {
        player.y = Math.max(0, Math.min(3.5, ny));
      }
      if (Number.isFinite(Number(msg.yaw))) player.yaw = Number(msg.yaw);
      if (Number.isFinite(Number(msg.pitch))) {
        player.pitch = Math.max(-1.45, Math.min(1.45, Number(msg.pitch)));
      }
      if (typeof msg.crouching === 'boolean') player.crouching = msg.crouching;
      if (typeof msg.sprinting === 'boolean') player.sprinting = msg.sprinting;
      const wid = msg.weaponId as WeaponId;
      if (wid && player.ownedWeapons.includes(wid)) {
        player.weaponId = wid;
      }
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

    if (type === 'shop:buy') {
      const result = handleBuy(room, player, String(msg.itemId || ''));
      sendJson(ws, { type: 'shop:result', itemId: String(msg.itemId || ''), ...result });
      return;
    }

    if (type === 'game:restart') {
      if (player.isHost || room.phase === 'gameover') {
        restartMatch(room);
      }
      return;
    }

    if (type === 'wave:skip_intermission') {
      if (room.phase === 'intermission' && player.isHost) {
        startWave(room, room.wave + 1);
      }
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

// Authoritative room simulation loop (20Hz)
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
