import { useState } from 'react';
import type { Game, HudState } from '../game/game';
import { INGREDIENTS, INGREDIENT_IDS, EFFECT_LABEL, EFFECT_COLOR } from '../game/items';
import { WEAPONS, HAND_WEAPON_IDS } from '../game/weapons';
import type { WeaponId } from '../game/weapons';
import { ARMORS } from '../game/armor';
import { WeaponIcon, IngredientIcon, DishIcon, EffectIcon } from './icons';
import { Key } from './common';

function Btn({ children, onClick, disabled, primary }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={
        'rounded-full px-4 py-1.5 text-[12px] font-bold tracking-wider transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 ' +
        (primary ? 'bg-amber-300 text-slate-900 hover:bg-amber-200' : 'border border-white/40 bg-white/5 text-white hover:bg-white/15')
      }
    >
      {children}
    </button>
  );
}

type ShopTab = 'food' | 'weapon' | 'armor' | 'sell';

export function Shop({ h, game }: { h: HudState; game: Game | null }) {
  const [tab, setTab] = useState<ShopTab>('food');
  const tabs: { id: ShopTab; label: string }[] = [
    { id: 'food', label: '食材' },
    { id: 'weapon', label: '武器' },
    { id: 'armor', label: '防具' },
    { id: 'sell', label: '売る' },
  ];
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(14,26,38,0.85),rgba(4,8,14,0.94))] backdrop-blur-md">
      <div className="glass flex h-[min(680px,92vh)] w-[min(1040px,95vw)] flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-white/10 px-7 py-3">
          <div>
            <div className="title-font text-xl tracking-[0.2em]">ミナの店</div>
            <div className="text-[12px] text-white/55">「旅のお供に、何か買っていくかい？ 素材は買い取るよ」</div>
          </div>
          <div className="flex items-center gap-5 text-[13px] text-white/80">
            <span className="flex items-center gap-1.5">
              <span className="text-emerald-300">◆</span>
              <span className="tabular-nums font-semibold">{h.rupees}</span>
            </span>
            <span className="text-white/45"><Key>Esc</Key> 閉じる</span>
            <button onClick={() => game?.closeMenu()} className="rounded-full border border-white/30 px-3 py-1 text-[12px] hover:bg-white/15">✕ 閉じる</button>
          </div>
        </div>
        <div className="flex gap-1 border-b border-white/10 px-6 pt-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={'relative px-4 py-2 text-[14px] font-bold tracking-widest transition ' + (tab === t.id ? 'text-amber-200' : 'text-white/55 hover:text-white/90')}
            >
              {t.label}
              {tab === t.id && <span className="absolute inset-x-2 -bottom-[1px] h-[3px] rounded bg-amber-300" />}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {tab === 'food' && (
            <div className="grid grid-cols-3 gap-3 lg:grid-cols-4">
              {INGREDIENT_IDS.map((id) => {
                const d = INGREDIENTS[id];
                return (
                  <div key={id} className="rounded-2xl border border-white/12 bg-white/5 p-4">
                    <div className="flex items-center gap-2">
                      <IngredientIcon id={id} className="h-10 w-10" />
                      <div>
                        <div className="text-[14px] font-bold">{d.name}</div>
                        <div className="text-[11px] text-white/55">所持 ×{h.inv.items[id]}　買値 {d.price}◆</div>
                      </div>
                    </div>
                    <p className="mt-2 min-h-[2.6em] text-[12px] leading-relaxed text-white/65">{d.desc}</p>
                    {d.effect && <div className="mb-2 text-[11px]" style={{ color: EFFECT_COLOR[d.effect] }}>料理で{EFFECT_LABEL[d.effect]}</div>}
                    <Btn primary disabled={h.rupees < d.price} onClick={() => game?.buyIngredient(id)}>買う（{d.price}◆）</Btn>
                  </div>
                );
              })}
              <div className="rounded-2xl border border-amber-200/30 bg-amber-200/10 p-4">
                <div className="flex items-center gap-2">
                  <span className="text-3xl">❤</span>
                  <div>
                    <div className="text-[14px] font-bold">ハートの器</div>
                    <div className="text-[11px] text-white/55">いまの器 ×{h.hearts}　200◆</div>
                  </div>
                </div>
                <p className="mt-2 min-h-[2.6em] text-[12px] leading-relaxed text-white/70">命の器が1つ増え、体力が全回復する。旅の強い味方。</p>
                <Btn primary disabled={h.rupees < 200 || h.hearts >= 12} onClick={() => game?.buyHeart()}>買う（200◆）</Btn>
              </div>
            </div>
          )}

          {tab === 'weapon' && (
            <div className="grid grid-cols-3 gap-3 lg:grid-cols-5">
              {HAND_WEAPON_IDS.map((id: WeaponId) => {
                const w = WEAPONS[id];
                const ownedCount = h.weapon.slots.filter((s) => s.id === id).length;
                return (
                  <div key={id} className="rounded-2xl border border-white/12 bg-white/5 p-4 text-center">
                    <WeaponIcon id={id} className="mx-auto h-14 w-14" />
                    <div className="mt-1 text-[14px] font-bold">{w.name}</div>
                    <div className="text-[11px] text-white/55">威力{w.dmg}・耐久{w.durab}回 {ownedCount > 0 && `（所持×${ownedCount}）`}</div>
                    <div className="mt-3">
                      <Btn primary disabled={h.rupees < w.price} onClick={() => game?.buyWeapon(id)}>買う（{w.price}◆）</Btn>
                    </div>
                  </div>
                );
              })}
              <div className="rounded-2xl border border-amber-200/40 bg-amber-200/10 p-4 text-center">
                <div className="text-4xl">🏹</div>
                <div className="mt-1 text-[14px] font-bold">弓</div>
                <div className="text-[11px] text-white/60">T長押しで構え、クリックで射る{h.hasBow ? '（所持中）' : ''}</div>
                <div className="mt-3"><Btn primary disabled={h.hasBow || h.rupees < 150} onClick={() => game?.buyBow()}>{h.hasBow ? '所持中' : '買う（150◆）'}</Btn></div>
              </div>
              <div className="rounded-2xl border border-white/12 bg-white/5 p-4 text-center">
                <div className="text-4xl">➶</div>
                <div className="mt-1 text-[14px] font-bold">矢 ×10</div>
                <div className="text-[11px] text-white/60">現在の矢 ×{h.arrows}</div>
                <div className="mt-3"><Btn primary disabled={h.rupees < 30} onClick={() => game?.buyArrows()}>買う（30◆）</Btn></div>
              </div>
              <div className="col-span-full text-[12px] text-white/50">武器欄は4枠まで。新しい武器を買うと自動で装備される。耐久が尽きると砕ける。</div>
            </div>
          )}

          {tab === 'armor' && (
            <div className="grid grid-cols-3 gap-3 lg:grid-cols-4">
              {Object.values(ARMORS).filter((a) => a.id !== 'traveler').map((a) => {
                const view = h.armor.owned.find((x) => x.id === a.id);
                const owned = !!view?.owned;
                return (
                  <div key={a.id} className={'rounded-2xl border p-4 ' + (owned ? 'border-emerald-300/50 bg-emerald-200/5' : 'border-white/12 bg-white/5')}>
                    <div className="flex items-center gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl text-xl" style={{ background: a.color + '33' }}>{a.emoji}</span>
                      <div>
                        <div className="text-[14px] font-bold">{a.name}</div>
                        <div className="text-[11px] text-white/55">{a.slot === 'head' ? '頭' : a.slot === 'body' ? '身体' : '足'}　防御{a.defense}・耐寒{a.cold}・耐暑{a.heat}</div>
                      </div>
                    </div>
                    <p className="mt-2 min-h-[2.6em] text-[12px] leading-relaxed text-white/65">{a.desc}</p>
                    {owned ? (
                      <span className={"text-[12px] font-bold " + (view?.equipped ? 'text-amber-200' : 'text-emerald-200')}>{view?.equipped ? '装備中（Tabの防具タブで切替）' : '所持中（装備する）'}</span>
                    ) : (
                      <Btn primary disabled={h.rupees < a.price} onClick={() => game?.buyArmor(a.id)}>買う（{a.price}◆）</Btn>
                    )}
                    {owned && !view?.equipped && (
                      <div className="mt-2"><Btn onClick={() => game?.equipArmor(a.id)}>装備する</Btn></div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'sell' && (
            <div className="flex flex-col gap-5">
              <div>
                <div className="mb-2 text-[12px] tracking-[0.3em] text-amber-200/80">食材を売る（買値の半額で買い取る）</div>
                <div className="grid grid-cols-3 gap-3 lg:grid-cols-4">
                  {INGREDIENT_IDS.map((id) => {
                    const d = INGREDIENTS[id];
                    const n = h.inv.items[id];
                    const v = Math.max(1, Math.floor(d.price / 2));
                    return (
                      <div key={id} className={'rounded-2xl border border-white/12 bg-white/5 p-3 ' + (n === 0 ? 'opacity-45' : '')}>
                        <div className="flex items-center gap-2">
                          <IngredientIcon id={id} className="h-9 w-9" />
                          <div className="text-[13px] font-bold">{d.name} <span className="text-white/50">×{n}</span></div>
                        </div>
                        <div className="mt-2"><Btn disabled={n <= 0} onClick={() => game?.sellIngredient(id)}>売る（+{v}◆）</Btn></div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div>
                <div className="mb-2 text-[12px] tracking-[0.3em] text-amber-200/80">料理を売る</div>
                {h.inv.dishes.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 px-4 py-5 text-center text-[13px] text-white/45">売れる料理がない。たき火で料理を作ろう</div>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-4">
                    {h.inv.dishes.map((d, i) => {
                      const v = 8 + d.heal * 2 + (d.effect ? d.level * 14 : 0);
                      return (
                        <div key={i} className="flex items-center gap-2.5 rounded-xl border border-white/12 bg-white/5 px-3 py-2">
                          <DishIcon color={d.effect ? EFFECT_COLOR[d.effect] : d.dubious ? '#8a7a6a' : '#ffd277'} className="h-9 w-9 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[12px] font-semibold">{d.name}</div>
                            <div className="flex items-center gap-1">{d.effect && <span className="flex items-center gap-1 text-[11px]" style={{ color: EFFECT_COLOR[d.effect] }}><EffectIcon effect={d.effect} className="h-3.5 w-3.5" />★{d.level}</span>}</div>
                          </div>
                          <Btn onClick={() => game?.sellDish(i)}>+{v}◆</Btn>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
