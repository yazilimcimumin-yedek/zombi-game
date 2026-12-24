import { useState } from 'react';
import { Shield, Users, Wrench, X } from 'lucide-react';
import { SHOP_ITEMS, WEAPONS } from '../game/config';
import { getShopItemEffectivePrice, validatePurchase } from '../game/rules';
import { HudSnapshot, ShopCategory } from '../game/types';
import { WeaponSvg } from './WeaponSvg';

interface ShopModalProps {
  hud: HudSnapshot;
  onBuy: (itemId: string) => void;
  onClose: () => void;
}

export function ShopModal({ hud, onBuy, onClose }: ShopModalProps) {
  const [category, setCategory] = useState<ShopCategory>('weapons');

  const filtered = SHOP_ITEMS.filter((i) => i.category === category);

  const getLevelLabel = (id: string): string | null => {
    if (id === 'upg_damage') return `Sv. ${hud.upgrades.damageLevel}/5`;
    if (id === 'upg_reload') return `Sv. ${hud.upgrades.reloadLevel}/4`;
    if (id === 'upg_maxhp') return `Sv. ${hud.upgrades.maxHpLevel}/4`;
    if (id === 'deploy_turret') return `${hud.turretCount}/${hud.maxTurrets}`;
    return null;
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07090d]/82">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col tactical-panel tactical-cut overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-xl font-extrabold uppercase tracking-wider text-white" style={{ fontFamily: 'var(--font-display)' }}>
              Ortak Cephanelik
            </h2>
            <p className="text-xs text-stone-400">
              Tüm harcamalar takımın ortak kasasından düşülür. Arkadaşlarınla paylaşarak hayatta kal.
            </p>
          </div>
          <div className="flex items-center gap-5">
            <div className="text-right">
              <div className="text-[10px] font-mono text-stone-400 uppercase tracking-widest">Ortak Kasa</div>
              <div className="text-2xl font-extrabold text-emerald-400 tabular-nums leading-none" style={{ fontFamily: 'var(--font-display)' }}>
                ${hud.teamCash}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Mağazayı kapat"
              className="p-2 text-stone-300 hover:text-white bg-white/5 hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 px-6 py-3 border-b border-white/10 bg-[#0c0f14]">
          {(
            [
              { id: 'weapons', label: 'Silahlar', Icon: Wrench },
              { id: 'gear', label: 'Ekipman', Icon: Shield },
              { id: 'team', label: 'Takım Yükseltmeleri', Icon: Users },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                category === id
                  ? 'bg-amber-400 text-[#0c0e12]'
                  : 'bg-[#151b24] text-stone-300 hover:text-white hover:bg-[#1e2633]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
          <span className="ml-auto text-[11px] font-mono text-stone-400 hidden sm:inline">Kapatmak için [B] / [Esc]</span>
        </div>

        {/* Items Grid */}
        <div className="flex-1 overflow-y-auto tactical-scroll p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((item) => {
            const cost = getShopItemEffectivePrice(item.id, hud.upgrades);
            const check = validatePurchase({
              itemId: item.id,
              teamCash: hud.teamCash,
              ownedWeapons: hud.ownedWeapons,
              upgrades: hud.upgrades,
              turretCount: hud.turretCount,
              hp: hud.hp,
              maxHp: hud.maxHp,
              armor: hud.armor,
              maxArmor: hud.maxArmor,
              grenades: hud.grenades,
            });
            const ownedWeapon = item.weaponId ? hud.ownedWeapons.includes(item.weaponId) : false;
            const wSpec = item.weaponId ? WEAPONS[item.weaponId] : null;
            const lvl = getLevelLabel(item.id);

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between bg-[#121720] border border-white/10 p-4 gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-white uppercase tracking-wide" style={{ fontFamily: 'var(--font-display)' }}>
                        {item.name}
                      </div>
                      {lvl && <div className="text-[11px] font-mono text-amber-400">{lvl}</div>}
                    </div>
                    <span className="text-sm font-mono font-bold text-emerald-400 tabular-nums">${cost}</span>
                  </div>

                  {wSpec && (
                    <div className="py-1.5 flex items-center justify-center bg-[#0b0e14] border border-white/5">
                      <WeaponSvg id={wSpec.id} className="w-28 h-10 text-stone-200" />
                    </div>
                  )}

                  <p className="text-xs text-stone-400 leading-relaxed">{item.description}</p>

                  {wSpec && (
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[10px] font-mono text-stone-300 tabular-nums">
                      <div>
                        <div className="text-stone-500">HASAR</div>
                        <div className="font-bold">{wSpec.damage * wSpec.pellets}</div>
                      </div>
                      <div>
                        <div className="text-stone-500">HIZ</div>
                        <div className="font-bold">{wSpec.fireRate.toFixed(1)}/s</div>
                      </div>
                      <div>
                        <div className="text-stone-500">ŞARJÖR</div>
                        <div className="font-bold">{wSpec.magSize}</div>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!check.ok}
                  onClick={() => onBuy(item.id)}
                  className={`w-full py-2.5 text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap ${
                    ownedWeapon
                      ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 cursor-default'
                      : check.ok
                        ? 'bg-amber-400 hover:bg-amber-300 text-[#0c0e12] cursor-pointer'
                        : 'bg-white/5 text-stone-400 border border-white/10 cursor-not-allowed'
                  }`}
                >
                  {ownedWeapon
                    ? 'Sende Var'
                    : check.ok
                      ? `Satın Al ($${cost})`
                      : hud.teamCash < cost
                        ? `Yetersiz Bakiye ($${cost})`
                        : check.reason || 'Alınamaz'}
                </button>
              </div>
            );
          })}
        </div>

        {/* Shared Purchase Log Footer */}
        {hud.purchaseLog.length > 0 && (
          <div className="px-6 py-2.5 border-t border-white/10 bg-[#0b0e13] flex items-center gap-4 overflow-x-auto text-[11px] font-mono text-stone-400">
            <span className="text-amber-400 shrink-0">Son Harcamalar:</span>
            {hud.purchaseLog.slice(-4).reverse().map((log) => (
              <span key={log.id} className="whitespace-nowrap">
                <strong className="text-stone-200">{log.buyerName}</strong> · {log.itemName} (-${log.price})
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
