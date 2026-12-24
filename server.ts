import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { MAX_PLAYERS_PER_ROOM } from './src/game/config';
import {
  addPlayerToSimRoom,
  buildSnapshot,
  createSimRoom,
  handleAirstrike,
  handleAmmoStation,
  handleBuy,
  handleGrenade,
  handleMine,
  handlePlayerMove,
  handleShoot,
  restartMatch,
  RoomEmitter,
  SimRoom,
  startWave,
  stepRoom,
} from './src/game/simulation';
import { LanInfo, PlayerSnapshot, RoomSummary, WeaponId } from './src/game/types';

const PORT = Number(process.env.PORT || 3000);
const MAX_ROOMS = 32;
const ROOM_TICK_MS = 50; // 20 Hz authoritative simulation

interface InternalClient {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  lastMsgAt: number;
  msgBurst: number;
}

const clients = new Map<string, InternalClient>();
const rooms = new Map<string, SimRoom>();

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

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(room: SimRoom, payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const [playerId] of room.players) {
    const client = clients.get(playerId);
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

const serverEmitter: RoomEmitter = {
  broadcast: (room, payload) => broadcastToRoom(room, payload),
  sendToPlayer: (playerId, payload) => {
    const client = clients.get(playerId);
    if (client) sendJson(client.ws, payload);
  },
};

function createRoom(solo: boolean): SimRoom {
  const room = createSimRoom(generateRoomCode(), solo);
  rooms.set(room.code, room);
  return room;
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

function addPlayerToRoom(room: SimRoom, client: InternalClient, name: string): PlayerSnapshot {
  const player = addPlayerToSimRoom(room, client.id, name);
  client.roomCode = room.code;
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
  noServer: true,
  maxPayload: 16384,
});

server.on('upgrade', (req, socket, head) => {
  try {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  } catch {
    socket.destroy();
  }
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
      startWave(room, 1, serverEmitter);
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
      handlePlayerMove(player, msg);
      return;
    }
    if (type === 'player:shoot') {
      handleShoot(
        room,
        player,
        {
          ox: Number(msg.ox),
          oy: Number(msg.oy),
          oz: Number(msg.oz),
          dx: Number(msg.dx),
          dy: Number(msg.dy),
          dz: Number(msg.dz),
          weaponId: msg.weaponId as WeaponId,
        },
        serverEmitter
      );
      return;
    }
    if (type === 'player:grenade') {
      handleGrenade(room, player, Number(msg.dx), Number(msg.dy), Number(msg.dz));
      return;
    }
    if (type === 'player:mine') {
      handleMine(room, player);
      return;
    }
    if (type === 'player:airstrike') {
      handleAirstrike(room, player, serverEmitter);
      return;
    }
    if (type === 'ammo:station') {
      handleAmmoStation(room, player, String(msg.stationId || ''), serverEmitter);
      return;
    }
    if (type === 'shop:buy') {
      const itemId = String(msg.itemId || '');
      const result = handleBuy(room, player, itemId, serverEmitter);
      sendJson(ws, { type: 'shop:result', itemId, ...result });
      return;
    }
    if (type === 'game:restart') {
      if (player.isHost || room.phase === 'gameover') restartMatch(room, serverEmitter);
      return;
    }
    if (type === 'wave:skip_intermission') {
      if (room.phase === 'intermission' && player.isHost) startWave(room, room.wave + 1, serverEmitter);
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
    stepRoom(room, dt, serverEmitter);
    if (now - room.lastActivityAt > 30 * 60 * 1000 && room.players.size === 0) {
      rooms.delete(room.code);
    }
  }
}, ROOM_TICK_MS);

async function bootstrap() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server, path: '/__vite_hmr' },
      },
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
    for (const u of lan.urls) {
      console.log(`  LAN:   ${u}`);
    }
  });
}

bootstrap().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
