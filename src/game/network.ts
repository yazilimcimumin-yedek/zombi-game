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
  public connected = false;
  public playerId = '';

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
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
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data));
          switch (msg.type) {
            case 'welcome':
              this.playerId = msg.playerId;
              this.callbacks.onWelcome?.(msg.playerId, msg.lan, msg.rooms ?? []);
              break;
            case 'pong':
              this.callbacks.onPing?.(Math.max(1, Date.now() - Number(msg.t || Date.now())));
              break;
            case 'rooms:list':
              this.callbacks.onRoomsList?.(msg.rooms ?? []);
              break;
            case 'room:joined':
              this.callbacks.onRoomJoined?.(msg.state, Boolean(msg.solo));
              break;
            case 'room:state':
              this.callbacks.onRoomState?.(msg.state, msg.hits, msg.explosions, msg.beams, msg.pickups);
              break;
            case 'wave:start':
              this.callbacks.onWaveStart?.(msg.wave, msg.total);
              break;
            case 'wave:clear':
              this.callbacks.onWaveClear?.(msg.wave, msg.bonus);
              break;
            case 'wave:boss':
              this.callbacks.onWaveBoss?.(msg.wave);
              break;
            case 'era:upgraded':
              this.callbacks.onEraUpgraded?.(msg.eraLevel, msg.name, msg.buyerName);
              break;
            case 'airstrike:called':
              this.callbacks.onAirstrikeCalled?.(msg.x, msg.z, msg.by);
              break;
            case 'game:over':
              this.callbacks.onGameOver?.(msg.wave, msg.bestWave);
              break;
            case 'player:hurt':
              this.callbacks.onPlayerHurt?.(msg.playerId, msg.damage, msg.fromX, msg.fromZ);
              break;
            case 'shop:bought':
              this.callbacks.onShopBought?.(msg.buyerName, msg.itemName, msg.price, msg.teamCash);
              break;
            case 'shop:result':
              this.callbacks.onShopResult?.(msg);
              break;
            case 'ammo:refill':
              this.callbacks.onAmmoRefill?.(msg.scope);
              break;
            case 'error':
              this.callbacks.onError?.(String(msg.message || 'Bağlantı hatası.'));
              break;
          }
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
        if (!this.disposed) {
          this.reconnectTimer = window.setTimeout(() => this.connect(), 1800);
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
    this.send({ type: 'room:create', name, solo });
  }

  public joinRoom(code: string, name: string): void {
    this.send({ type: 'room:join', code: code.toUpperCase(), name });
  }

  public leaveRoom(): void {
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
    this.send({ type: 'player:shoot', ...data });
  }

  public sendGrenade(dx: number, dy: number, dz: number): void {
    this.send({ type: 'player:grenade', dx, dy, dz });
  }

  public sendMine(): void {
    this.send({ type: 'player:mine' });
  }

  public sendAirstrike(): void {
    this.send({ type: 'player:airstrike' });
  }

  public useAmmoStation(stationId: string): void {
    this.send({ type: 'ammo:station', stationId });
  }

  public buyItem(itemId: string): void {
    this.send({ type: 'shop:buy', itemId });
  }

  public restartGame(): void {
    this.send({ type: 'game:restart' });
  }

  public skipIntermission(): void {
    this.send({ type: 'wave:skip_intermission' });
  }

  public dispose(): void {
    this.disposed = true;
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
