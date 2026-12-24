import { useState } from 'react';
import { Bot, Lock, Shield, Users, Wrench, X } from 'lucide-react';
import { ERAS, ROBOT_SPECS, SHOP_ITEMS, WEAPONS } from '../game/config';
import { countRobotsByKind, getShopItemEffectivePrice, validatePurchase } from '../game/rules';
import { EraLevel, HudSnapshot, ShopCategory } from '../game/types';
import { WeaponSvg } from './WeaponSvg';

interface ShopModalProps {
  hud: HudSnapshot;
  onBuy: (itemId: string) => void;
  onClose: () => void;
}

export function ShopModal({ hud, onBuy, onClose }: ShopModalProps) {
  const [category, setCategory] = useState<ShopCategory>('weapons');

  const filtered = SHOP_ITEMS.filter((i) => i.category === category);
  const currentEra = ERAS[hud.eraLevel];
  const nextEra = hud.eraLevel < 4 ? ERAS[(hud.eraLevel + 1) as EraLevel] : null;

  const getLevelLabel = (id: string): string | null => {
    if (id === 'upg_damage') return `Sv. ${hud.upgrades.damageLevel}/5`;
    if (id === 'upg_reload') return `Sv. ${hud.upgrades.reloadLevel}/4`;
    if (id === 'upg_maxhp') return `Sv. ${hud.upgrades.maxHpLevel}/4`;
    if (id === 'upg_shock') return `Sv. ${hud.upgrades.shockBarrierLevel}/3`;
    if (id === 'upg_robot') return `Sv. ${hud.upgrades.robotPowerLevel}/4`;
    if (id === 'deploy_turret') return `${hud.turretCount}/${hud.maxTurrets}`;
    const item = SHOP_ITEMS.find((x) => x.id === id);
    if (item?.robotKind) {
      return `${countRobotsByKind(hud.robots, item.robotKind)}/${ROBOT_SPECS[item.robotKind].maxCount}`;
    }
    return null;
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07090d]/85">
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col tactical-panel tactical-cut overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-extrabold uppercase tracking-wider text-white" style={{ fontFamily: 'var(--font-display)' }}>
                Ortak Cephanelik
              </h2>
              <span
                className="px-2 py-0.5 text-[11px] font-mono font-bold border"
                style={{ color: currentEra.color, borderColor: `${currentEra.color}80` }}
              >
                {currentEra.shortLabel} · {currentEra.name}
              </span>
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              Tüm harcamalar ortak kasadan düşülür. Çağ yükselterek yeni silah, robot ve savunma aç.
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
        <div className="flex items-center gap-2 px-6 py-3 border-b border-white/10 bg-[#0c0f14] overflow-x-auto">
          {(
            [
              { id: 'weapons', label: 'Silahlar', Icon: Wrench },
              { id: 'gear', label: 'Mermi & Ekipman', Icon: Shield },
              { id: 'robots', label: 'Yardımcı Robotlar', Icon: Bot },
              { id: 'team', label: 'Çağ & Üs', Icon: Users },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                category === id
                  ? 'bg-amber-400 text-[#0c0e12]'
                  : 'bg-[#151b24] text-stone-300 hover:text-white hover:bg-[#1e2633]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
          <span className="ml-auto text-[11px] font-mono text-stone-400 hidden sm:inline whitespace-nowrap">[B] / [Esc]</span>
        </div>

        {/* Items Grid */}
        <div className="flex-1 overflow-y-auto tactical-scroll p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((item) => {
            const cost = getShopItemEffectivePrice(item.id, hud.upgrades, hud.eraLevel);
            const check = validatePurchase({
              itemId: item.id,
              teamCash: hud.teamCash,
              eraLevel: hud.eraLevel,
              ownedWeapons: hud.ownedWeapons,
              upgrades: hud.upgrades,
              turretCount: hud.turretCount,
              robots: hud.robots,
              hp: hud.hp,
              maxHp: hud.maxHp,
              armor: hud.armor,
              maxArmor: hud.maxArmor,
              grenades: hud.grenades,
              mines: hud.mines,
              airstrikes: hud.airstrikes,
            });
            const ownedWeapon = item.weaponId ? hud.ownedWeapons.includes(item.weaponId) : false;
            const eraLocked = !item.isEraUpgrade && hud.eraLevel < item.requiredEra;
            const wSpec = item.weaponId ? WEAPONS[item.weaponId] : null;
            const rSpec = item.robotKind ? ROBOT_SPECS[item.robotKind] : null;
            const lvl = getLevelLabel(item.id);
            const accentColor = item.isEraUpgrade && nextEra ? nextEra.color : ERAS[item.requiredEra].color;

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between p-4 gap-3 border ${
                  item.isEraUpgrade
                    ? 'bg-[#101c28] border-sky-400/50 md:col-span-2 lg:col-span-3'
                    : eraLocked
                      ? 'bg-[#0e1218] border-white/5 opacity-75'
                      : 'bg-[#121720] border-white/10'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="text-sm font-bold text-white uppercase tracking-wide" style={{ fontFamily: 'var(--font-display)' }}>
                          {item.isEraUpgrade ? (nextEra ? `Yükselt: ${nextEra.name}` : 'Tüm Çağlar Açık') : item.name}
                        </div>
                        {!item.isEraUpgrade && item.requiredEra > 1 && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-mono border"
                            style={{ color: accentColor, borderColor: `${accentColor}66` }}
                          >
                            {eraLocked && <Lock className="w-2.5 h-2.5" />}
                            {ERAS[item.requiredEra].shortLabel}
                          </span>
                        )}
                      </div>
                      {lvl && <div className="text-[11px] font-mono text-amber-400">{lvl}</div>}
                    </div>
                    <span className="text-sm font-mono font-bold text-emerald-400 tabular-nums">
                      {cost > 0 ? `$${cost}` : 'MAKS'}
                    </span>
                  </div>

                  {wSpec && (
                    <div className="py-1.5 flex items-center justify-center bg-[#0b0e14] border border-white/5">
                      <WeaponSvg id={wSpec.id} className="w-28 h-10 text-stone-200" />
                    </div>
                  )}

                  <p className="text-xs text-stone-400 leading-relaxed">
                    {item.isEraUpgrade ? (nextEra ? nextEra.summary : 'En üst Bilim Kurgu teknolojisi aktif.') : item.description}
                  </p>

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

                  {rSpec && (
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[10px] font-mono text-stone-300 tabular-nums">
                      <div>
                        <div className="text-stone-500">CAN</div>
                        <div className="font-bold">{rSpec.maxHp}</div>
                      </div>
                      <div>
                        <div className="text-stone-500">MENZİL</div>
                        <div className="font-bold">{rSpec.range}m</div>
                      </div>
                      <div>
                        <div className="text-stone-500">HASAR</div>
                        <div className="font-bold">{rSpec.damage > 0 ? rSpec.damage : 'Destek'}</div>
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
                    : eraLocked
                      ? `Çağ ${item.requiredEra} Gerekli`
                      : check.ok
                        ? item.isEraUpgrade && nextEra
                          ? `${nextEra.shortLabel} Aç ($${cost})`
                          : `Satın Al ($${cost})`
                        : cost > 0 && hud.teamCash < cost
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
