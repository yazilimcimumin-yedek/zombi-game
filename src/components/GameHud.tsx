import { useEffect, useRef } from 'react';
import { Pause, ShoppingCart, Volume2, VolumeX } from 'lucide-react';
import { AMMO_STATIONS, ARENA_HALF_SIZE, ARENA_OBSTACLES, ERAS, SHOP_CRATE_POS, WEAPONS } from '../game/config';
import { HudSnapshot } from '../game/types';
import { WeaponSvg } from './WeaponSvg';

interface GameHudProps {
  hud: HudSnapshot;
  onOpenShop: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onSkipIntermission: () => void;
}

function Minimap({ hud }: { hud: HudSnapshot }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const sz = c.width;
    const half = sz / 2;
    const scale = sz / (ARENA_HALF_SIZE * 2);

    ctx.clearRect(0, 0, sz, sz);
    ctx.fillStyle = 'rgba(11, 14, 19, 0.86)';
    ctx.fillRect(0, 0, sz, sz);

    // Grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, sz);
    ctx.moveTo(0, half);
    ctx.lineTo(sz, half);
    ctx.stroke();

    // Real arena obstacles
    ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
    for (const o of ARENA_OBSTACLES) {
      const rx = half + (o.x - o.w * 0.5) * scale;
      const rz = half + (o.z - o.d * 0.5) * scale;
      ctx.fillRect(rx, rz, Math.max(2, o.w * scale), Math.max(2, o.d * scale));
    }

    // Armory crate beacon (colored by Era!)
    const sx = half + SHOP_CRATE_POS.x * scale;
    const szPos = half + SHOP_CRATE_POS.z * scale;
    ctx.fillStyle = ERAS[hud.eraLevel].color;
    ctx.fillRect(sx - 3, szPos - 3, 6, 6);

    // Ammo stations (green squares)
    ctx.fillStyle = '#22c55e';
    for (const st of AMMO_STATIONS) {
      const ax = half + st.x * scale;
      const az = half + st.z * scale;
      ctx.fillRect(ax - 2.5, az - 2.5, 5, 5);
    }

    // Ground pickups (tiny dots)
    for (const pk of hud.pickups) {
      ctx.fillStyle = pk.kind === 'ammo' ? '#4ade80' : pk.kind === 'cash' ? '#fbbf24' : '#ef4444';
      ctx.fillRect(half + pk.x * scale - 1.2, half + pk.z * scale - 1.2, 2.4, 2.4);
    }

    // Autonomous robots (cyan triangles/diamonds)
    for (const r of hud.robots) {
      ctx.fillStyle = r.kind === 'medic' ? '#22c55e' : r.kind === 'collector' ? '#f59e0b' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(half + r.x * scale, half + r.z * scale, r.kind === 'mech' ? 2.8 : 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Players
    for (const p of hud.players) {
      const px = half + p.x * scale;
      const pz = half + p.z * scale;
      const isMe = p.id === hud.playerId;
      ctx.fillStyle = p.downed ? '#ef4444' : isMe ? '#ffffff' : p.color;
      ctx.beginPath();
      ctx.arc(px, pz, isMe ? 3.5 : 2.8, 0, Math.PI * 2);
      ctx.fill();
      if (isMe) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, pz);
        ctx.lineTo(px - Math.sin(p.yaw) * 10, pz - Math.cos(p.yaw) * 10);
        ctx.stroke();
      }
    }

    // Outer frame
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, sz - 2, sz - 2);
  }, [hud.players, hud.playerId, hud.pickups, hud.robots, hud.eraLevel]);

  return (
    <div className="relative">
      <canvas ref={canvasRef} width={116} height={116} className="block border border-white/15" />
      <div className="mt-1 flex justify-between text-[10px] font-mono text-stone-400">
        <span>KASA: SARI</span>
        <span>{hud.roomCode || 'SOLO'}</span>
      </div>
    </div>
  );
}

export function GameHud({ hud, onOpenShop, onTogglePause, onToggleMute, onSkipIntermission }: GameHudProps) {
  const activeWeapon = WEAPONS[hud.weaponId];
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const armorPct = Math.max(0, Math.min(100, (hud.armor / Math.max(1, hud.maxArmor)) * 100));
  const isSniperAds = hud.ads && hud.weaponId === 'awp';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
      {/* Low HP & Damage Vignette */}
      <div
        className="fixed inset-0 pointer-events-none transition-opacity duration-75"
        style={{
          opacity: Math.max(hud.damageFlash * 0.65, hpPct < 30 ? 0.38 : 0),
          background: 'radial-gradient(circle at center, transparent 42%, rgba(185, 28, 28, 0.72) 100%)',
        }}
      />

      {/* AWP Sniper Scope Overlay when ADS */}
      {isSniperAds && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center">
          <div
            className="w-full h-full"
            style={{
              background:
                'radial-gradient(circle at center, transparent 22%, rgba(6,8,11,0.96) 24.5%, rgba(6,8,11,0.99) 100%)',
            }}
          />
          <div className="fixed left-0 right-0 top-1/2 h-[1px] bg-black/85" />
          <div className="fixed top-0 bottom-0 left-1/2 w-[1px] bg-black/85" />
          <div className="fixed left-1/2 top-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
        </div>
      )}

      {/* Center Dynamic Crosshair & Hitmarker */}
      {!hud.shopOpen && !isSniperAds && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          {!hud.ads && (
            <>
              <span
                className="block absolute w-[2px] h-2.5 bg-white/90 shadow-[0_0_2px_black] left-1/2 -translate-x-1/2"
                style={{ bottom: `${hud.spreadPx * 0.6 + 4}px` }}
              />
              <span
                className="block absolute w-[2px] h-2.5 bg-white/90 shadow-[0_0_2px_black] left-1/2 -translate-x-1/2"
                style={{ top: `${hud.spreadPx * 0.6 + 4}px` }}
              />
              <span
                className="block absolute h-[2px] w-2.5 bg-white/90 shadow-[0_0_2px_black] top-1/2 -translate-y-1/2"
                style={{ right: `${hud.spreadPx * 0.6 + 4}px` }}
              />
              <span
                className="block absolute h-[2px] w-2.5 bg-white/90 shadow-[0_0_2px_black] top-1/2 -translate-y-1/2"
                style={{ left: `${hud.spreadPx * 0.6 + 4}px` }}
              />
            </>
          )}
          <span className="block w-1 h-1 rounded-full bg-amber-300 shadow-[0_0_3px_black]" />

          {/* Hitmarker */}
          {hud.hitmarkerKind !== 'none' && (
            <svg viewBox="0 0 36 36" className="w-9 h-9 fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <g
                stroke={hud.hitmarkerKind === 'headshot' ? '#f59e0b' : hud.hitmarkerKind === 'kill' ? '#ef4444' : '#ffffff'}
                strokeWidth="2.6"
                strokeLinecap="round"
              >
                <line x1="7" y1="7" x2="13" y2="13" />
                <line x1="29" y1="7" x2="23" y2="13" />
                <line x1="7" y1="29" x2="13" y2="23" />
                <line x1="29" y1="29" x2="23" y2="23" />
              </g>
            </svg>
          )}
        </div>
      )}

      {/* Top-Left Cluster: Wave, Zombies Remaining, Shared Team Cash, Squad Roster */}
      <div className="fixed top-4 left-4 flex flex-col gap-2.5">
        <div className="flex items-stretch gap-3">
          <div className="tactical-panel tactical-cut-sm px-4 py-2 flex items-baseline gap-2.5">
            <span className="text-[10px] font-mono text-stone-400 tracking-widest uppercase">Dalga</span>
            <span
              className="text-3xl font-extrabold text-amber-400 tabular-nums hud-stroke leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.wave}
            </span>
          </div>

          <div className="tactical-panel tactical-cut-sm px-4 py-2 flex items-baseline gap-2.5">
            <span className="text-[10px] font-mono text-stone-400 tracking-widest uppercase">Zombi</span>
            <span
              className="text-2xl font-bold text-red-400 tabular-nums leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.zombiesLeft}
            </span>
          </div>

          <div className="tactical-panel tactical-cut-sm px-4 py-2 flex items-baseline gap-2 border-amber-400/35">
            <span className="text-[10px] font-mono text-amber-300/80 tracking-widest uppercase">Ortak Kasa</span>
            <span
              className="text-2xl font-extrabold text-emerald-400 tabular-nums leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              ${hud.teamCash}
            </span>
          </div>

          <div
            className="tactical-panel tactical-cut-sm px-3 py-2 flex items-center gap-1.5 border"
            style={{ borderColor: `${ERAS[hud.eraLevel].color}80` }}
          >
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ERAS[hud.eraLevel].color }} />
            <span
              className="text-xs font-extrabold tracking-widest uppercase whitespace-nowrap"
              style={{ color: ERAS[hud.eraLevel].color, fontFamily: 'var(--font-display)' }}
            >
              {ERAS[hud.eraLevel].shortLabel}
            </span>
          </div>
        </div>

        {hud.robots.length > 0 && (
          <div className="text-[10px] font-mono text-sky-300 bg-[#0d1117]/82 px-2.5 py-1 border border-sky-400/25 w-fit">
            AKTİF ROBOT: <strong className="text-white">{hud.robots.length}</strong>
          </div>
        )}

        {/* Squad members compact list */}
        <div className="flex flex-col gap-1 max-w-[230px]">
          {hud.players.map((p) => (
            <div key={p.id} className="flex items-center gap-2 bg-[#0d1117]/82 px-2.5 py-1 border border-white/10">
              <span className="w-1.5 h-3.5 shrink-0" style={{ backgroundColor: p.color }} />
              <span className="text-[11px] font-medium text-stone-200 truncate flex-1">
                {p.name}
                {p.downed ? ' (Düştü)' : ''}
              </span>
              <span className="text-[11px] font-mono text-stone-400 tabular-nums">{p.kills}</span>
              <div className="w-12 h-1.5 bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100))}%`,
                    backgroundColor: p.downed ? '#ef4444' : '#22c55e',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top-Right Cluster: Utility buttons + Minimap + Kill Feed */}
      <div className="fixed top-4 right-4 flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenShop();
            }}
            aria-label="Cephanelik mağazasını aç (B)"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#0b0d10] bg-amber-400 hover:bg-amber-300 tactical-cut-sm cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Mağaza [B]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Sesi aç' : 'Sesi kapat'}
            className="p-2 bg-[#12161d]/90 hover:bg-[#1e2530] border border-white/15 text-stone-200 cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            aria-label="Duraklat"
            className="p-2 bg-[#12161d]/90 hover:bg-[#1e2530] border border-white/15 text-stone-200 cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        <Minimap hud={hud} />

        {/* Subtle kill feed */}
        {hud.killFeed.length > 0 && (
          <div className="flex flex-col items-end gap-1 mt-1">
            {hud.killFeed.slice(-3).map((kf) => (
              <div
                key={kf.id}
                className="text-[11px] font-mono bg-[#0b0e13]/78 px-2.5 py-0.5 text-stone-300 border-r-2 border-amber-400/70"
              >
                <span className="text-white font-semibold">{kf.killer}</span>
                <span className="text-stone-500 mx-1.5">·</span>
                <span className={kf.headshot ? 'text-amber-400' : 'text-red-300'}>
                  {kf.victim}
                  {kf.headshot ? ' (Kafa)' : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Boss Alert Bar */}
      {hud.bossActive && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 px-5 py-1.5 bg-red-950/92 border border-red-500/80">
          <div className="text-xs font-extrabold tracking-widest uppercase text-red-200 whitespace-nowrap" style={{ fontFamily: 'var(--font-display)' }}>
            KIZIL ALFA BOSS AKTİF
          </div>
        </div>
      )}

      {/* Wave Banner / Intermission Countdown */}
      {hud.lastBanner && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 px-6 py-2 bg-[#0d1117]/92 border-y border-amber-400/60">
          <div
            className="text-lg font-extrabold tracking-widest uppercase text-amber-400 hud-text-shadow whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {hud.lastBanner}
          </div>
        </div>
      )}

      {hud.phase === 'intermission' && !hud.shopOpen && (
        <div className="fixed top-28 left-1/2 -translate-x-1/2 flex items-center gap-4 px-5 py-2.5 tactical-panel tactical-cut-sm pointer-events-auto">
          <div className="text-xs font-mono text-stone-200 tabular-nums">
            Sonraki dalga: <span className="text-amber-400 font-bold">{Math.ceil(hud.intermissionTimer)}sn</span>
          </div>
          <button
            type="button"
            onClick={onSkipIntermission}
            className="px-3 py-1 text-xs font-bold uppercase bg-amber-400 hover:bg-amber-300 text-[#0c0e12] cursor-pointer"
          >
            Şimdi Başlat
          </button>
        </div>
      )}

      {/* Contextual Interact Prompts */}
      {hud.nearAmmoStation && !hud.shopOpen && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#0c1d13]/92 border border-emerald-400/70 text-xs font-mono text-emerald-200">
          {hud.nearAmmoStation.label} — Tüm Cephaneyi Doldur <strong className="text-white">[E]</strong> (${hud.nearAmmoStation.cost})
        </div>
      )}
      {!hud.nearAmmoStation && hud.nearShopCrate && !hud.shopOpen && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#0d1117]/90 border border-amber-400/60 text-xs font-mono text-amber-300">
          Ortak Cephaneliği Açmak İçin <strong className="text-white">[E]</strong> veya <strong className="text-white">[B]</strong>
        </div>
      )}

      {hud.nearDownedMate && (
        <div className="fixed bottom-36 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-red-950/90 border border-red-400/60 text-xs font-mono text-red-100">
          {hud.nearDownedMate} canlandırılıyor — yanında bekle
        </div>
      )}

      {hud.downed && (
        <div className="fixed top-1/3 left-1/2 -translate-x-1/2 px-6 py-3 bg-red-950/92 border border-red-400 text-center">
          <div className="text-lg font-extrabold uppercase text-red-300 tracking-wider" style={{ fontFamily: 'var(--font-display)' }}>
            Yere Düştün
          </div>
          <div className="text-xs text-stone-200 mt-1">
            Arkadaşın yanına gelirse veya dalga bitince canlanırsın.
          </div>
        </div>
      )}

      {/* Reload Progress Ring/Bar */}
      {hud.reloading && (
        <div className="fixed left-1/2 top-[58%] -translate-x-1/2 w-28">
          <div className="h-1 bg-white/15 overflow-hidden">
            <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
          </div>
          <div className="text-[10px] font-mono text-center text-stone-300 mt-1 hud-text-shadow">ŞARJÖR</div>
        </div>
      )}

      {/* Bottom-Left: Vitality, Armor, Stamina */}
      <div className="fixed bottom-4 left-4 w-64 space-y-2 tactical-panel tactical-cut-sm p-3.5">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[10px] font-mono text-stone-400 uppercase tracking-widest">Sağlık</div>
            <div
              className={`text-3xl font-extrabold tabular-nums leading-none ${hpPct < 30 ? 'text-red-400' : 'text-white'}`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.hp}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-mono text-sky-300/80 uppercase tracking-widest">Zırh</div>
            <div className="text-xl font-bold text-sky-400 tabular-nums leading-none" style={{ fontFamily: 'var(--font-display)' }}>
              {hud.armor}
            </div>
          </div>
        </div>

        {/* HP bar */}
        <div className="h-2 bg-white/10 overflow-hidden">
          <div
            className="h-full transition-all duration-150"
            style={{
              width: `${hpPct}%`,
              backgroundColor: hpPct < 30 ? '#ef4444' : '#22c55e',
            }}
          />
        </div>
        {/* Armor bar */}
        <div className="h-1.5 bg-white/10 overflow-hidden">
          <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${armorPct}%` }} />
        </div>
        {/* Gadgets & Defenses */}
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono text-stone-400 pt-0.5">
          <span>BOMBA [F]: <strong className="text-amber-300">{hud.grenades}</strong></span>
          <span>MAYIN [G]: <strong className="text-rose-300">{hud.mines}</strong></span>
          <span>HAVA [H]: <strong className="text-sky-300">{hud.airstrikes}</strong></span>
          <span>TARET: <strong className="text-stone-200">{hud.turretCount}/{hud.maxTurrets}</strong></span>
        </div>
      </div>

      {/* Bottom-Right: Active Weapon & Ammo */}
      <div className="fixed bottom-4 right-4 w-56 tactical-panel tactical-cut-sm p-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-amber-400 tracking-wide uppercase" style={{ fontFamily: 'var(--font-display)' }}>
              {activeWeapon.name}
            </div>
            <div className="text-[10px] text-stone-400">{activeWeapon.role}</div>
          </div>
          <WeaponSvg id={hud.weaponId} className="w-20 h-8 text-stone-200 shrink-0" />
        </div>

        <div className="flex items-baseline justify-between border-t border-white/10 pt-2">
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span
              className={`text-3xl font-extrabold leading-none ${hud.magAmmo === 0 ? 'text-red-400' : 'text-white'}`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.magAmmo}
            </span>
            <span className="text-sm font-mono text-stone-400">/ {hud.reserveAmmo}</span>
          </div>
          <div className="text-[10px] font-mono text-stone-400">
            {activeWeapon.automatic ? 'OTOMATİK' : 'TEK ATIM'}
          </div>
        </div>

        {/* Owned Weapon Slot Keys */}
        <div className="flex items-center gap-1 pt-0.5">
          {hud.ownedWeapons.map((wid, idx) => (
            <div
              key={wid}
              className={`px-1.5 py-0.5 text-[10px] font-mono border ${
                wid === hud.weaponId
                  ? 'border-amber-400 text-amber-300 bg-amber-400/15'
                  : 'border-white/10 text-stone-400'
              }`}
            >
              {idx + 1}·{WEAPONS[wid].name.split(' ')[0]}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
