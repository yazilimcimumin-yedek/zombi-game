import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { ShopModal } from './components/ShopModal';
import { StatusModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { QuarantineEngine } from './game/engine/scene';
import { HudSnapshot, LanInfo, RoomSummary } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  roomCode: '',
  connected: false,
  solo: true,
  pingMs: 0,
  playerId: '',
  wave: 1,
  eraLevel: 1,
  bossActive: false,
  zombiesLeft: 0,
  intermissionTimer: 0,
  teamCash: 950,
  hp: 100,
  maxHp: 100,
  armor: 25,
  maxArmor: 100,
  stamina: 100,
  weaponId: 'm9',
  ownedWeapons: ['m9'],
  magAmmo: 15,
  magSize: 15,
  reserveAmmo: 90,
  reloading: false,
  reloadProgress: 0,
  ads: false,
  spreadPx: 8,
  grenades: 1,
  mines: 0,
  airstrikes: 0,
  upgrades: {
    damageLevel: 0,
    reloadLevel: 0,
    maxHpLevel: 0,
    regenLevel: 0,
    shockBarrierLevel: 0,
    robotPowerLevel: 0,
  },
  turretCount: 0,
  maxTurrets: 4,
  robots: [],
  pickups: [],
  players: [],
  purchaseLog: [],
  killFeed: [],
  kills: 0,
  headshots: 0,
  accuracy: 100,
  bestWave: 1,
  elapsedSeconds: 0,
  nearShopCrate: false,
  nearAmmoStation: null,
  nearDownedMate: null,
  reviveProgress: 0,
  downed: false,
  pointerLocked: false,
  muted: false,
  damageFlash: 0,
  damageAngle: 0,
  hitmarkerKind: 'none',
  lastBanner: null,
  shopOpen: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<QuarantineEngine | null>(null);
  const autostartDoneRef = useRef(false);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [lanInfo, setLanInfo] = useState<LanInfo | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem('kizil_callsign') || 'Kurt-1';
    } catch {
      return 'Kurt-1';
    }
  });

  const nameRef = useRef(playerName);
  nameRef.current = playerName;

  useEffect(() => {
    try {
      localStorage.setItem('kizil_callsign', playerName);
    } catch {
      // noop
    }
  }, [playerName]);

  useEffect(() => {
    if (!mountRef.current) return;
    let errTimer: number | null = null;
    let toastTimer: number | null = null;

    const engine = new QuarantineEngine(mountRef.current, {
      onHudUpdate: (snap) => setHud(snap),
      onLanInfo: (lan) => setLanInfo(lan),
      onRoomsList: (list) => setRooms(list),
      onError: (msg) => {
        setErrorMsg(msg);
        if (errTimer) window.clearTimeout(errTimer);
        errTimer = window.setTimeout(() => setErrorMsg(null), 3200);
      },
      onShopToast: (msg) => {
        setToastMsg(msg);
        if (toastTimer) window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => setToastMsg(null), 3200);
      },
    });
    engineRef.current = engine;

    // Fetch LAN info immediately over HTTP too
    fetch('/api/lan-info')
      .then((r) => r.json())
      .then((data: LanInfo) => setLanInfo(data))
      .catch(() => {});

    return () => {
      if (errTimer) window.clearTimeout(errTimer);
      if (toastTimer) window.clearTimeout(toastTimer);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Support ?autostart=1 once WebSocket connects
  useEffect(() => {
    if (autostartDoneRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && hud.connected && hud.phase === 'title') {
      autostartDoneRef.current = true;
      engineRef.current?.startSolo(nameRef.current || 'Kurt-1');
    }
  }, [hud.connected, hud.phase]);

  // Enter / Space starts from title screen
  useEffect(() => {
    if (hud.phase !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.startSolo(nameRef.current || 'Kurt-1');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0d1014]">
      {/* Isolated WebGL canvas mount — never torn down on HUD updates */}
      <div ref={mountRef} className="w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen
          playerName={playerName}
          onNameChange={setPlayerName}
          onStartSolo={() => engineRef.current?.startSolo(playerName || 'Kurt-1')}
          onCreateLan={() => engineRef.current?.createLanRoom(playerName || 'Kurt-1')}
          onJoinLan={(code) => engineRef.current?.joinLanRoom(code, playerName || 'Kurt-1')}
          onRefreshRooms={() => engineRef.current?.net.refreshRooms()}
          lanInfo={lanInfo}
          rooms={rooms}
          connected={hud.connected}
          errorMsg={errorMsg}
        />
      )}

      {(hud.phase === 'playing' || hud.phase === 'intermission' || hud.phase === 'paused') && (
        <GameHud
          hud={hud}
          onOpenShop={() => engineRef.current?.setShopOpen(true)}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSkipIntermission={() => engineRef.current?.skipIntermission()}
        />
      )}

      {hud.shopOpen && (hud.phase === 'playing' || hud.phase === 'intermission') && (
        <ShopModal
          hud={hud}
          onBuy={(itemId) => engineRef.current?.buyShopItem(itemId)}
          onClose={() => engineRef.current?.setShopOpen(false)}
        />
      )}

      {(hud.phase === 'paused' || hud.phase === 'gameover') && (
        <StatusModal
          hud={hud}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.restartGame()}
          onExit={() => engineRef.current?.leaveToTitle()}
        />
      )}

      {/* Subtle transient team shop notification toast */}
      {toastMsg && hud.phase !== 'title' && (
        <div className="fixed bottom-44 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 bg-[#0c1016]/92 border border-emerald-400/50 text-xs font-mono text-emerald-300 pointer-events-none">
          {toastMsg}
        </div>
      )}

      {errorMsg && hud.phase !== 'title' && (
        <div className="fixed bottom-44 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 bg-red-950/92 border border-red-400/60 text-xs font-mono text-red-200 pointer-events-none">
          {errorMsg}
        </div>
      )}
    </div>
  );
}
