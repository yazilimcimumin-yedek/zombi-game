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
} from './simulation';
import { PlayerSnapshot, WeaponId } from './types';

export class LocalSoloSession {
  public readonly playerId = 'local_p1';
  private room: SimRoom;
  private player: PlayerSnapshot;
  private emitter: RoomEmitter;
  private timer: number | null = null;
  private onMessage: (msg: Record<string, unknown>) => void;

  constructor(name: string, onMessage: (msg: Record<string, unknown>) => void) {
    this.onMessage = onMessage;
    this.emitter = {
      broadcast: (_room, payload) => this.onMessage(payload),
      sendToPlayer: (pid, payload) => {
        if (pid === this.playerId) this.onMessage(payload);
      },
    };
    this.room = createSimRoom('YEREL1', true);
    this.player = addPlayerToSimRoom(this.room, this.playerId, name || 'Kurt-1');
    startWave(this.room, 1, this.emitter);
    this.onMessage({ type: 'room:joined', state: buildSnapshot(this.room), solo: true });

    this.timer = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.1, Math.max(0.01, (now - this.room.lastUpdateAt) / 1000));
      this.room.lastUpdateAt = now;
      stepRoom(this.room, dt, this.emitter);
    }, 50);
  }

  public move(data: Record<string, unknown>): void {
    handlePlayerMove(this.player, data);
  }

  public shoot(data: {
    ox: number;
    oy: number;
    oz: number;
    dx: number;
    dy: number;
    dz: number;
    weaponId: WeaponId;
  }): void {
    handleShoot(this.room, this.player, data, this.emitter);
  }

  public grenade(dx: number, dy: number, dz: number): void {
    handleGrenade(this.room, this.player, dx, dy, dz);
  }

  public mine(): void {
    handleMine(this.room, this.player);
  }

  public airstrike(): void {
    handleAirstrike(this.room, this.player, this.emitter);
  }

  public useAmmoStation(stationId: string): void {
    handleAmmoStation(this.room, this.player, stationId, this.emitter);
  }

  public buy(itemId: string): void {
    const result = handleBuy(this.room, this.player, itemId, this.emitter);
    this.onMessage({ type: 'shop:result', itemId, ...result });
  }

  public restart(): void {
    restartMatch(this.room, this.emitter);
  }

  public skipIntermission(): void {
    if (this.room.phase === 'intermission') {
      startWave(this.room, this.room.wave + 1, this.emitter);
    }
  }

  public dispose(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }
}
