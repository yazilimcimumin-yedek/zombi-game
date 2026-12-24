import { Play, RotateCcw, Home } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onExit: () => void;
}

export function StatusModal({ hud, onResume, onRestart, onExit }: StatusModalProps) {
  const isPause = hud.phase === 'paused';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07090d]/84">
      <div className="w-full max-w-md tactical-panel tactical-cut p-7 space-y-6 text-center">
        <div className="space-y-1.5">
          <h2
            className={`text-3xl font-extrabold uppercase tracking-wider ${isPause ? 'text-amber-400' : 'text-red-400'}`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {isPause ? 'Oyun Duraklatıldı' : 'Karantina Düşürüldü'}
          </h2>
          <p className="text-xs text-stone-400 font-mono">
            {isPause ? `Oda: ${hud.roomCode || 'Tek Kişilik'} · Dalga ${hud.wave}` : 'Tüm ekip etkisiz hale geldi.'}
          </p>
        </div>

        {/* Tabular Stats */}
        <div className="grid grid-cols-3 gap-2.5 border-y border-white/10 py-4">
          <div>
            <div className="text-[10px] font-mono text-stone-400 uppercase">Dalga</div>
            <div className="text-2xl font-extrabold text-amber-400 tabular-nums" style={{ fontFamily: 'var(--font-display)' }}>
              {hud.wave}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono text-stone-400 uppercase">Öldürme</div>
            <div className="text-2xl font-extrabold text-white tabular-nums" style={{ fontFamily: 'var(--font-display)' }}>
              {hud.kills}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono text-stone-400 uppercase">Rekor Dalga</div>
            <div className="text-2xl font-extrabold text-emerald-400 tabular-nums" style={{ fontFamily: 'var(--font-display)' }}>
              {hud.bestWave}
            </div>
          </div>
        </div>

        <div className="flex justify-center gap-6 text-xs font-mono text-stone-300 tabular-nums">
          <span>Kafa Vuruşu: <strong className="text-amber-300">{hud.headshots}</strong></span>
          <span>İsabet: <strong className="text-white">%{hud.accuracy}</strong></span>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          {isPause ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full flex items-center justify-center gap-2 py-3 text-sm font-bold uppercase tracking-wider text-[#0c0e12] bg-amber-400 hover:bg-amber-300 tactical-cut-sm cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Devam Et</span>
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full flex items-center justify-center gap-2 py-3 text-sm font-bold uppercase tracking-wider text-[#0c0e12] bg-amber-400 hover:bg-amber-300 tactical-cut-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Tekrar Oyna</span>
            </button>
          )}

          {isPause && (
            <button
              type="button"
              onClick={onRestart}
              className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-bold uppercase tracking-wider text-stone-200 bg-[#1a212b] hover:bg-[#252e3c] border border-white/15 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Yeniden Başlat</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-bold uppercase tracking-wider text-stone-300 hover:text-white border border-white/10 hover:bg-white/5 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Ana Menü</span>
          </button>
        </div>
      </div>
    </div>
  );
}
