import { useState } from 'react';
import { Check, Copy, Play, RefreshCw, ShieldAlert, Users, Wifi } from 'lucide-react';
import { LanInfo, RoomSummary } from '../game/types';

interface TitleScreenProps {
  playerName: string;
  onNameChange: (name: string) => void;
  onStartSolo: () => void;
  onCreateLan: () => void;
  onJoinLan: (code: string) => void;
  onRefreshRooms: () => void;
  lanInfo: LanInfo | null;
  rooms: RoomSummary[];
  connected: boolean;
  errorMsg: string | null;
}

export function TitleScreen({
  playerName,
  onNameChange,
  onStartSolo,
  onCreateLan,
  onJoinLan,
  onRefreshRooms,
  lanInfo,
  rooms,
  connected,
  errorMsg,
}: TitleScreenProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [showLanPanel, setShowLanPanel] = useState(false);

  const primaryLanUrl = lanInfo?.urls?.[0] || window.location.origin;

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 1800);
    } catch {
      // clipboard blocked in sandbox
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none bg-gradient-to-r from-[#0a0d12]/88 via-[#0a0d12]/42 to-transparent">
      {/* Top subtle connection readout */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 text-xs font-mono text-stone-300/90 tracking-wider">
          <Wifi className={`w-3.5 h-3.5 ${connected ? 'text-amber-400' : 'text-emerald-400'}`} />
          <span>{connected ? 'LAN SUNUCUSU HAZIR' : 'TEK KİŞİLİK HAZIR · LAN ARANIYOR'}</span>
          <span className="text-stone-500">·</span>
          <span>1–4 OYUNCU</span>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowLanPanel((v) => !v);
            onRefreshRooms();
          }}
          className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-stone-200 bg-[#141921]/90 hover:bg-[#1c232d] border border-white/15 transition-colors tactical-cut-sm whitespace-nowrap cursor-pointer"
        >
          <Users className="w-3.5 h-3.5 text-amber-400" />
          <span>{showLanPanel ? 'Paneli Gizle' : 'LAN Odaları'}</span>
          {rooms.length > 0 && (
            <span className="font-mono text-amber-400 font-bold tabular-nums">({rooms.length})</span>
          )}
        </button>
      </div>

      {/* Main asymmetric hero lockup (left third, leaves right 60% clear to admire 3D courtyard) */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 my-auto">
        <div className="max-w-md pointer-events-auto space-y-6">
          {/* Custom inline SVG Title Emblem */}
          <div className="space-y-2">
            <svg
              viewBox="0 0 420 96"
              className="w-full max-w-[390px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.8)]"
              role="img"
              aria-label="Kızıl Karantina"
            >
              {/* Hazard chevron emblem */}
              <polygon points="0,10 14,10 26,46 14,82 0,82 12,46" fill="#f59e0b" />
              <polygon points="18,10 26,10 38,46 26,82 18,82 30,46" fill="#ef4444" opacity="0.88" />
              <text
                x="48"
                y="45"
                fill="#f8fafc"
                fontFamily="Oxanium, sans-serif"
                fontWeight="800"
                fontSize="42"
                letterSpacing="3"
              >
                KIZIL
              </text>
              <text
                x="48"
                y="82"
                fill="#f59e0b"
                fontFamily="Oxanium, sans-serif"
                fontWeight="700"
                fontSize="36"
                letterSpacing="5.5"
              >
                KARANTİNA
              </text>
              <rect x="48" y="89" width="296" height="2" fill="#f59e0b" opacity="0.55" />
            </svg>
            <p className="text-sm text-stone-300 leading-relaxed max-w-sm">
              Aynı LAN ağında arkadaşlarınla sırt sırta ver, ortak kasadan silah ve taret al, zombi dalgalarına diren.
            </p>
          </div>

          {/* Player Name Input */}
          <div className="space-y-1.5">
            <label htmlFor="callsign-input" className="block text-[11px] font-mono text-stone-400 tracking-widest uppercase">
              Çağrı Adın
            </label>
            <input
              id="callsign-input"
              type="text"
              maxLength={16}
              value={playerName}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Örn: Kurt-1"
              className="w-full px-4 py-2.5 text-sm font-medium bg-[#12161d]/92 text-white border border-white/15 focus:border-amber-400 focus:outline-none tactical-cut-sm"
            />
          </div>

          {/* Primary Actions (<= 3 clean buttons) */}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onStartSolo}
              className="w-full flex items-center justify-center gap-2.5 px-6 py-3.5 text-sm font-bold tracking-wider uppercase text-[#0c0e12] bg-amber-400 hover:bg-amber-300 transition-colors tactical-cut cursor-pointer"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Hemen Başla (Tek Kişilik)</span>
            </button>

            <button
              type="button"
              onClick={onCreateLan}
              className="w-full flex items-center justify-center gap-2.5 px-6 py-3 text-sm font-semibold tracking-wider uppercase text-white bg-[#181f29]/95 hover:bg-[#222b38] border border-amber-400/50 transition-colors tactical-cut cursor-pointer"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Users className="w-4 h-4 text-amber-400" />
              <span>LAN Odası Kur (Co-op)</span>
            </button>
          </div>

          {/* Compact Join by Code */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim().length >= 4) onJoinLan(joinCode.trim().toUpperCase());
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="ODA KODU (ÖRN: KZ48M2)"
              aria-label="LAN oda kodu"
              className="flex-1 px-3.5 py-2.5 text-xs font-mono tracking-widest uppercase bg-[#12161d]/92 text-white border border-white/15 focus:border-amber-400 focus:outline-none tactical-cut-sm"
            />
            <button
              type="submit"
              disabled={joinCode.trim().length < 4}
              className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-stone-100 bg-[#1f2632] hover:bg-[#2c3545] disabled:opacity-40 disabled:cursor-not-allowed border border-white/15 tactical-cut-sm cursor-pointer whitespace-nowrap"
            >
              Katıl
            </button>
          </form>

          {errorMsg && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-red-200 bg-red-950/80 border border-red-500/40">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Optional LAN Rooms & Share IP Drawer */}
        {showLanPanel && (
          <div className="pointer-events-auto w-full max-w-sm tactical-panel tactical-cut p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h2 className="text-sm font-bold tracking-wider uppercase text-amber-400" style={{ fontFamily: 'var(--font-display)' }}>
                Aynı Ağ (LAN) Bağlantısı
              </h2>
              <button
                type="button"
                onClick={onRefreshRooms}
                aria-label="Odaları yenile"
                className="p-1.5 text-stone-300 hover:text-amber-400 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-mono text-stone-400 uppercase">Arkadaşların Bu Adresi Açsın</div>
              <div className="flex items-center gap-2 bg-[#0c0f14] border border-white/10 px-3 py-2">
                <span className="text-xs font-mono text-amber-300 truncate flex-1">{primaryLanUrl}</span>
                <button
                  type="button"
                  onClick={() => copyUrl(primaryLanUrl)}
                  aria-label="LAN adresini kopyala"
                  className="text-stone-300 hover:text-white cursor-pointer shrink-0"
                >
                  {copiedUrl === primaryLanUrl ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-mono text-stone-400 uppercase">Açık Odalar</div>
              {rooms.length === 0 ? (
                <div className="text-xs text-stone-400 py-3 border border-dashed border-white/10 text-center">
                  Henüz açık LAN odası yok. Yeni oda kurabilirsin.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto tactical-scroll">
                  {rooms.map((r) => (
                    <div
                      key={r.code}
                      className="flex items-center justify-between bg-[#0f131a] border border-white/10 px-3 py-2"
                    >
                      <div>
                        <div className="text-xs font-bold text-white font-mono">{r.code}</div>
                        <div className="text-[11px] text-stone-400">
                          {r.hostName} · {r.playerCount}/{r.maxPlayers} · Dalga {r.wave}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinLan(r.code)}
                        className="px-3 py-1 text-[11px] font-bold uppercase text-[#0c0e12] bg-amber-400 hover:bg-amber-300 cursor-pointer"
                      >
                        Gir
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom single-line controls hint */}
      <div className="text-xs font-mono text-stone-300/80 hud-text-shadow tracking-wide">
        WASD Hareket · Fare Nişan / Ateş · Sağ Tık Dürbün · R Şarjör · F Bomba · B Cephanelik · Esc Duraklat
      </div>
    </div>
  );
}
