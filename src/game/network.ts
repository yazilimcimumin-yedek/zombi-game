import { LocalSoloSession } from './localSolo';
import {
  BeamEvent,
  EraLevel,
  ExplosionEvent,
  HitResultEvent,
  LanInfo,
  PickupEvent,
  RoomStateSnapshot,
  RoomSummary,
  WeaponId,
} from './types';

export interface NetworkCallbacks {
  onWelcome?: (playerId: string, lan: LanInfo, rooms: RoomSummary[]) => void;
  onRoomsList?: (rooms: RoomSummary[]) => void;
  onRoomJoined?: (state: RoomStateSnapshot, solo: boolean) => void;
  onRoomState?: (
    state: RoomStateSnapshot,
    hits?: HitResultEvent[],
    explosions?: ExplosionEvent[],
    beams?: BeamEvent[],
    pickups?: PickupEvent[]
  ) => void;
  onWaveStart?: (wave: number, total: number) => void;
  onWaveClear?: (wave: number, bonus: number) => void;
  onWaveBoss?: (wave: number) => void;
  onEraUpgraded?: (eraLevel: EraLevel, name: string, buyerName: string) => void;
  onAirstrikeCalled?: (x: number, z: number, by: string) => void;
  onGameOver?: (wave: number, bestWave: number) => void;
  onPlayerHurt?: (playerId: string, damage: number, fromX: number, fromZ: number) => void;
  onShopBought?: (buyerName: string, itemName: string, price: number, teamCash: number) => void;
  onShopResult?: (result: {
    ok: boolean;
    itemId: string;
    reason?: string;
    itemName?: string;
    cost?: number;
    weaponId?: WeaponId;
    eraLevel?: EraLevel;
  }) => void;
  onAmmoRefill?: (scope: 'full' | 'single' | 'bonus' | 'reset') => void;
  onError?: (message: string) => void;
  onConnectionChange?: (connected: boolean) => void;
  onPing?: (ms: number) => void;
}

export class GameNetworkClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private disposed = false;
  private callbacks: NetworkCallbacks;
  private localSolo: LocalSoloSession | null = null;
  private pendingLanCommands: Record<string, unknown>[] = [];
  private serverPlayerId = '';
  public connected = false;
  public playerId = '';

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  private dispatchMessage = (msg: Record<string, unknown>): void => {
    switch (msg.type) {
      case 'welcome':
        this.serverPlayerId = String(msg.playerId || '');
        if (!this.localSolo) {
          this.playerId = this.serverPlayerId;
        }
        this.callbacks.onWelcome?.(
          this.serverPlayerId,
          msg.lan as LanInfo,
          (msg.rooms as RoomSummary[]) ?? []
        );
        break;
      case 'pong':
        this.callbacks.onPing?.(Math.max(1, Date.now() - Number(msg.t || Date.now())));
        break;
      case 'rooms:list':
        this.callbacks.onRoomsList?.((msg.rooms as RoomSummary[]) ?? []);
        break;
      case 'room:joined':
        this.callbacks.onRoomJoined?.(msg.state as RoomStateSnapshot, Boolean(msg.solo));
        break;
      case 'room:state':
        this.callbacks.onRoomState?.(
          msg.state as RoomStateSnapshot,
          msg.hits as HitResultEvent[] | undefined,
          msg.explosions as ExplosionEvent[] | undefined,
          msg.beams as BeamEvent[] | undefined,
          msg.pickups as PickupEvent[] | undefined
        );
        break;
      case 'wave:start':
        this.callbacks.onWaveStart?.(Number(msg.wave), Number(msg.total));
        break;
      case 'wave:clear':
        this.callbacks.onWaveClear?.(Number(msg.wave), Number(msg.bonus));
        break;
      case 'wave:boss':
        this.callbacks.onWaveBoss?.(Number(msg.wave));
        break;
      case 'era:upgraded':
        this.callbacks.onEraUpgraded?.(msg.eraLevel as EraLevel, String(msg.name), String(msg.buyerName));
        break;
      case 'airstrike:called':
        this.callbacks.onAirstrikeCalled?.(Number(msg.x), Number(msg.z), String(msg.by));
        break;
      case 'game:over':
        this.callbacks.onGameOver?.(Number(msg.wave), Number(msg.bestWave));
        break;
      case 'player:hurt':
        this.callbacks.onPlayerHurt?.(String(msg.playerId), Number(msg.damage), Number(msg.fromX), Number(msg.fromZ));
        break;
      case 'shop:bought':
        this.callbacks.onShopBought?.(String(msg.buyerName), String(msg.itemName), Number(msg.price), Number(msg.teamCash));
        break;
      case 'shop:result':
        this.callbacks.onShopResult?.(
          msg as {
            ok: boolean;
            itemId: string;
            reason?: string;
            itemName?: string;
            cost?: number;
            weaponId?: WeaponId;
            eraLevel?: EraLevel;
          }
        );
        break;
      case 'ammo:refill':
        this.callbacks.onAmmoRefill?.(msg.scope as 'full' | 'single' | 'bonus' | 'reset');
        break;
      case 'error':
        this.callbacks.onError?.(String(msg.message || 'Bağlantı hatası.'));
        break;
    }
  };

  private stopLocalSolo(): void {
    if (this.localSolo) {
      this.localSolo.dispose();
      this.localSolo = null;
      this.playerId = this.serverPlayerId;
    }
  }

  public connect(): void {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.callbacks.onConnectionChange?.(true);
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'ping', t: Date.now() });
        }, 4000);
        this.send({ type: 'ping', t: Date.now() });

        if (this.pendingLanCommands.length > 0 && !this.localSolo) {
          const queued = this.pendingLanCommands.splice(0);
          for (const cmd of queued) {
            this.send(cmd);
          }
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
          // Ignore stale server messages while playing local solo
          if (this.localSolo && msg.type !== 'welcome' && msg.type !== 'pong' && msg.type !== 'rooms:list') {
            return;
          }
          this.dispatchMessage(msg);
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        this.connected = false;
        this.callbacks.onConnectionChange?.(false);
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (this.pendingLanCommands.length > 0) {
          this.pendingLanCommands = [];
          this.callbacks.onError?.('LAN sunucusuna bağlanılamadı. Tek kişilik modu hemen başlatabilirsin.');
        }
        if (!this.disposed) {
          this.reconnectTimer = window.setTimeout(() => this.connect(), 2000);
        }
      };

      ws.onerror = () => {};
    } catch {
      this.connected = false;
    }
  }

  public send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createRoom(name: string, solo: boolean): void {
    this.stopLocalSolo();
    this.pendingLanCommands = [];

    if (solo) {
      // Singleplayer uses the server when connected, otherwise runs immediately inside the browser
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.serverPlayerId) {
        this.playerId = this.serverPlayerId;
        this.send({ type: 'room:create', name, solo: true });
        return;
      }
      this.playerId = 'local_p1';
      this.localSolo = new LocalSoloSession(name, this.dispatchMessage);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.playerId = this.serverPlayerId;
      this.send({ type: 'room:create', name, solo: false });
    } else if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      this.pendingLanCommands.push({ type: 'room:create', name, solo: false });
    } else {
      this.connect();
      this.callbacks.onError?.('LAN sunucusuna bağlanılamadı. Tek kişilik modu hemen açabilirsin.');
    }
  }

  public joinRoom(code: string, name: string): void {
    this.stopLocalSolo();
    this.pendingLanCommands = [];
    const normalized = code.toUpperCase();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.playerId = this.serverPlayerId;
      this.send({ type: 'room:join', code: normalized, name });
    } else if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      this.pendingLanCommands.push({ type: 'room:join', code: normalized, name });
    } else {
      this.connect();
      this.callbacks.onError?.('LAN sunucusuna bağlanılamadı. Tekrar deneniyor...');
    }
  }

  public leaveRoom(): void {
    this.pendingLanCommands = [];
    if (this.localSolo) {
      this.stopLocalSolo();
      return;
    }
    this.send({ type: 'room:leave' });
  }

  public refreshRooms(): void {
    this.send({ type: 'rooms:list' });
  }

  public sendMove(data: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouching: boolean;
    sprinting: boolean;
    weaponId: WeaponId;
  }): void {
    if (this.localSolo) {
      this.localSolo.move(data);
      return;
    }
    this.send({ type: 'player:move', ...data });
  }

  public sendShoot(data: {
    ox: number;
    oy: number;
    oz: number;
    dx: number;
    dy: number;
    dz: number;
    weaponId: WeaponId;
  }): void {
    if (this.localSolo) {
      this.localSolo.shoot(data);
      return;
    }
    this.send({ type: 'player:shoot', ...data });
  }

  public sendGrenade(dx: number, dy: number, dz: number): void {
    if (this.localSolo) {
      this.localSolo.grenade(dx, dy, dz);
      return;
    }
    this.send({ type: 'player:grenade', dx, dy, dz });
  }

  public sendMine(): void {
    if (this.localSolo) {
      this.localSolo.mine();
      return;
    }
    this.send({ type: 'player:mine' });
  }

  public sendAirstrike(): void {
    if (this.localSolo) {
      this.localSolo.airstrike();
      return;
    }
    this.send({ type: 'player:airstrike' });
  }

  public useAmmoStation(stationId: string): void {
    if (this.localSolo) {
      this.localSolo.useAmmoStation(stationId);
      return;
    }
    this.send({ type: 'ammo:station', stationId });
  }

  public buyItem(itemId: string): void {
    if (this.localSolo) {
      this.localSolo.buy(itemId);
      return;
    }
    this.send({ type: 'shop:buy', itemId });
  }

  public restartGame(): void {
    if (this.localSolo) {
      this.localSolo.restart();
      return;
    }
    this.send({ type: 'game:restart' });
  }

  public skipIntermission(): void {
    if (this.localSolo) {
      this.localSolo.skipIntermission();
      return;
    }
    this.send({ type: 'wave:skip_intermission' });
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLocalSolo();
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // noop
      }
      this.ws = null;
    }
  }
}
