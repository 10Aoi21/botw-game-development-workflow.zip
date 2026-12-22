import { useState } from 'react';
import type { Game, HudState, InvTab } from '../game/game';
import { INGREDIENTS, INGREDIENT_IDS, EFFECT_LABEL, EFFECT_COLOR, cook, heartsText, type IngredientId } from '../game/items';
import { WeaponIcon, IngredientIcon, DishIcon, EffectIcon, HeartIcon, WEAPON_DESC } from './icons';
import { StatBar, Key } from './common';

const TABS: { id: InvTab; label: string }[] = [
  { id: 'weapon', label: '武器' },
  { id: 'equip', label: '防具' },
  { id: 'food', label: '食料・料理' },
  { id: 'key', label: '大切なもの' },
];

function Btn({
  children,
  onClick,
  disabled,
  primary,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={
        'rounded-full px-5 py-2 text-[13px] font-bold tracking-wider transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 ' +
        (primary
          ? 'bg-amber-300 text-slate-900 shadow-[0_3px_14px_rgba(255,210,120,0.35)] hover:bg-amber-200'
          : 'border border-white/40 bg-white/5 text-white hover:bg-white/15')
      }
    >
      {children}
    </button>
  );
}

function Heal({ units }: { units: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-[12px] text-rose-200">
      <HeartIcon size={15} />
      <span className="tabular-nums">+{heartsText(units)}</span>
    </span>
  );
}

export function Inventory({ h, game }: { h: HudState; game: Game | null }) {
  const [wsel, setWsel] = useState<number | null>(null);
  const [fsel, setFsel] = useState<string>('i:apple');
  const [pot, setPot] = useState<IngredientId[]>([]);
  const tab = h.invTab;
  const slots = h.weapon.slots;

  const potCount = (id: IngredientId) => pot.filter((p) => p === id).length;
  const avail = (id: IngredientId) => h.inv.items[id] - potCount(id);
  const preview = cook(pot);
  const canCook = h.inv.nearFire && pot.length > 0 && !!preview;

  const doCook = () => {
    const d = game?.cookIngredients(pot);
    if (d) setPot([]);
  };

  const wIdx = wsel !== null && slots[wsel]?.id ? wsel : h.weapon.slot;
  const ws = slots[wIdx];

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(14,26,38,0.86),rgba(4,8,14,0.95))] backdrop-blur-md">
      <div className="glass flex h-[min(720px,92vh)] w-[min(1180px,95vw)] flex-col overflow-hidden rounded-3xl">
        {/* ヘッダー */}
        <div className="flex items-center justify-between border-b border-white/10 px-7 py-3">
          <div className="flex items-center gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => game?.setInvTab(t.id)}
                className={
                  'relative px-5 py-2 text-[15px] font-bold tracking-widest transition ' +
                  (tab === t.id ? 'text-amber-200' : 'text-white/55 hover:text-white/90')
                }
              >
                {t.label}
                {tab === t.id && <span className="absolute inset-x-3 -bottom-[13px] h-[3px] rounded-full bg-amber-300 shadow-[0_0_10px_rgba(255,210,120,0.8)]" />}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-5 text-[13px] text-white/80">
            <span className="flex items-center gap-1.5">
              <span className="text-emerald-300">◆</span>
              <span className="tabular-nums font-semibold">{h.rupees}</span>
            </span>
            <span className="text-white/45"><Key>Tab</Key>/<Key>Esc</Key> 閉じる　<Key>M</Key> 石版</span>
            <button onClick={() => game?.closeMenu()} className="rounded-full border border-white/30 px-3 py-1 text-[12px] hover:bg-white/15">✕ 閉じる</button>
          </div>
        </div>

        {/* 本文 */}
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {tab === 'weapon' && (
            <div className="grid h-full grid-cols-[1fr_380px] gap-6">
              <div className="flex flex-col gap-5">
                <div>
                  <div className="mb-2 text-[12px] tracking-[0.3em] text-amber-200/80">武器（{slots.filter((s) => s.id).length}/4）</div>
                  <div className="grid grid-cols-4 gap-3">
                    {slots.map((sl, i) => {
                      const isCur = i === h.weapon.slot;
                      const isSel = i === wIdx;
                      return (
                        <button
                          key={i}
                          disabled={!sl.id}
                          onClick={() => setWsel(i)}
                          onDoubleClick={() => sl.id && game?.equipWeapon(i)}
                          className={
                            'relative flex h-[132px] flex-col items-center justify-center gap-1.5 rounded-2xl border transition ' +
                            (isSel ? 'border-amber-300 bg-amber-200/15 shadow-[0_0_18px_rgba(255,210,120,0.25)]' : 'border-white/15 bg-white/5 hover:bg-white/10') +
                            (!sl.id ? ' opacity-40' : '')
                          }
                        >
                          <span className="absolute left-2 top-1.5 text-[10px] font-bold text-white/50">{i + 1}</span>
                          {isCur && <span className="absolute right-2 top-1.5 rounded bg-amber-300 px-1.5 text-[9px] font-black text-slate-900">装備中</span>}
                          {sl.id ? <WeaponIcon id={sl.id} className="h-14 w-14" /> : <span className="text-3xl text-white/20">·</span>}
                          <div className="text-[12px] font-semibold">{sl.id ? sl.name : '空き'}</div>
                          {sl.id && (
                            <div className="h-[4px] w-[70%] overflow-hidden rounded-full bg-white/15">
                              <div className="h-full rounded-full" style={{ width: `${(sl.dur / sl.max) * 100}%`, background: sl.dur / sl.max > 0.5 ? '#8be84f' : sl.dur / sl.max > 0.25 ? '#ffb02e' : '#ff4a3a' }} />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[12px] tracking-[0.3em] text-amber-200/80">いまの装備</div>
                  <div className="grid grid-cols-2 gap-3 text-[12px]">
                    {[
                      ['🧥', '旅人のジャケット', '丈夫な布で縫われた旅装。動きやすい。'],
                      ['🛡', '旅人の盾', '右クリック／Fでガード。正面からの攻撃を防ぐ。'],
                      ['🪂', 'パラセール', '空中でSpace。風をつかんで滑空できる。'],
                      ['📱', '旅の石版', 'Mで開く。地図・ピン・記憶・冒険記録。'],
                    ].map(([icon, name, desc]) => (
                      <div key={name} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
                        <div className="text-2xl">{icon}</div>
                        <div>
                          <div className="font-semibold">{name}</div>
                          <div className="text-white/60">{desc}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col rounded-2xl border border-white/10 bg-black/20 p-5">
                {ws && ws.id ? (
                  <>
                    <div className="flex items-center gap-4">
                      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-white/5">
                        <WeaponIcon id={ws.id} className="h-14 w-14" />
                      </div>
                      <div>
                        <div className="text-lg font-bold">{ws.name}</div>
                        <div className="text-[12px] text-white/55">耐久 {ws.dur} / {ws.max}</div>
                      </div>
                    </div>
                    <p className="mt-3 text-[13px] leading-relaxed text-white/75">{WEAPON_DESC[ws.id]}</p>
                    <div className="mt-4 flex flex-col gap-2.5">
                      <StatBar label="威力" value={ws.dmg / 28} color="#ff9a6a" text={String(ws.dmg)} />
                      <StatBar label="速さ" value={Math.min(1, 0.4 / ws.atk)} color="#6fd8ff" text={`${ws.atk.toFixed(2)}秒`} />
                      <StatBar label="リーチ" value={ws.range / 4.2} color="#c9a0ff" text={`${ws.range.toFixed(1)}m`} />
                      <StatBar label="耐久" value={ws.dur / ws.max} color="#8be84f" text={`${ws.dur}`} />
                    </div>
                    <div className="mt-auto flex gap-2 pt-5">
                      <Btn primary disabled={wIdx === h.weapon.slot} onClick={() => game?.equipWeapon(wIdx)}>
                        装備する
                      </Btn>
                      <Btn onClick={() => game?.discardWeapon(wIdx)}>手放す</Btn>
                    </div>
                  </>
                ) : (
                  <div className="m-auto text-center text-white/55">
                    <WeaponIcon id="fists" className="mx-auto h-16 w-16 opacity-70" />
                    <div className="mt-3">武器を持っていない</div>
                    <div className="text-[12px]">素手でも戦えるが、威力は低い</div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'equip' && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-3 gap-3">
                {h.armor.slots.map((slot) => {
                  const eqId = h.armor.equipped[slot.id];
                  const eq = h.armor.owned.find((a) => a.id === eqId);
                  return (
                    <div key={slot.id} className="rounded-2xl border border-white/15 bg-white/5 px-4 py-3">
                      <div className="text-[11px] tracking-[0.25em] text-amber-200/80">{slot.label}装備</div>
                      <div className="mt-1 flex items-center gap-2 text-[15px] font-bold">
                        <span className="text-xl">{eq ? eq.emoji : '—'}</span>
                        <span className="min-w-0 truncate">{eq ? eq.name : 'なし'}</span>
                      </div>
                      {eq && <div className="mt-1 text-[11px] text-white/60">防御 {eq.defense}　耐寒 {eq.cold}　耐暑 {eq.heat}</div>}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="rounded-full bg-sky-400/20 px-3 py-1 font-bold text-sky-100">🛡 防御力 {h.armor.defense}</span>
                <span className="rounded-full bg-cyan-400/15 px-3 py-1 font-bold text-cyan-100">❄ 耐寒 {h.armor.coldResist}</span>
                <span className="rounded-full bg-orange-400/15 px-3 py-1 font-bold text-orange-100">☀ 耐暑 {h.armor.heatResist}</span>
                <span className="text-[12px] text-white/55">防御力が高いほど受けるダメージが減る（最低1）。寒い高地・暑い砂漠では耐寒/耐暑装備か、温/冷の料理を。</span>
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {h.armor.owned.filter((a) => a.owned).map((a) => (
                  <div key={a.id} className={'rounded-2xl border p-4 ' + (a.equipped ? 'border-amber-300 bg-amber-200/10' : 'border-white/12 bg-white/5')}>
                    <div className="flex items-center gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl text-xl" style={{ background: a.color + '33' }}>{a.emoji}</span>
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-bold">{a.name}</div>
                        <div className="text-[11px] text-white/55">{a.slot === 'head' ? '頭' : a.slot === 'body' ? '身体' : '足'}　防御{a.defense}・耐寒{a.cold}・耐暑{a.heat}</div>
                      </div>
                      {a.equipped && <span className="ml-auto rounded bg-amber-300 px-1.5 text-[9px] font-black text-slate-900">装備中</span>}
                    </div>
                    <p className="mt-2 min-h-[2.6em] text-[12px] leading-relaxed text-white/65">{a.desc}</p>
                    <div className="mt-2 flex gap-2">
                      {a.equipped ? (
                        <Btn onClick={() => game?.unequipArmor(a.slot)}>外す</Btn>
                      ) : (
                        <Btn primary onClick={() => game?.equipArmor(a.id)}>装備する</Btn>
                      )}
                    </div>
                  </div>
                ))}
                {h.armor.owned.filter((a) => !a.owned).length > 0 && (
                  <div className="rounded-2xl border border-dashed border-white/15 p-4 text-[12px] leading-relaxed text-white/55">
                    その他の防具は、台地のミナの店で買える。店はミナの隣の屋台（Eキー）。
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'food' && (
            <div className="grid h-full grid-cols-[1fr_400px] gap-6">
              <div className="flex flex-col gap-5">
                <div>
                  <div className="mb-2 text-[12px] tracking-[0.3em] text-amber-200/80">食材</div>
                  <div className="grid grid-cols-5 gap-3">
                    {INGREDIENT_IDS.map((id) => {
                      const def = INGREDIENTS[id];
                      const n = h.inv.items[id];
                      const sel = fsel === 'i:' + id;
                      return (
                        <button
                          key={id}
                          onClick={() => setFsel('i:' + id)}
                          onDoubleClick={() => avail(id) > 0 && pot.length < 5 && setPot([...pot, id])}
                          className={
                            'relative flex h-[116px] flex-col items-center justify-center gap-1 rounded-2xl border transition ' +
                            (sel ? 'border-amber-300 bg-amber-200/15' : 'border-white/15 bg-white/5 hover:bg-white/10') +
                            (n === 0 ? ' opacity-45' : '')
                          }
                        >
                          <IngredientIcon id={id} className="h-11 w-11" />
                          <div className="text-[12px] font-semibold">{def.name}</div>
                          <div className="absolute right-2 top-1.5 rounded-full bg-black/60 px-2 text-[11px] font-bold tabular-nums">×{n}</div>
                          {def.effect && <div className="absolute left-2 top-1.5"><EffectIcon effect={def.effect} className="h-4 w-4" /></div>}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="min-h-0 flex-1">
                  <div className="mb-2 text-[12px] tracking-[0.3em] text-amber-200/80">料理（{h.inv.dishes.length}）</div>
                  {h.inv.dishes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-[13px] text-white/45">
                      まだ料理がない。食材を集めて、たき火のそばで料理してみよう
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2.5">
                      {h.inv.dishes.map((d, i) => {
                        const sel = fsel === 'd:' + i;
                        return (
                          <button
                            key={i}
                            onClick={() => setFsel('d:' + i)}
                            onDoubleClick={() => game?.eatDish(i)}
                            className={
                              'flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ' +
                              (sel ? 'border-amber-300 bg-amber-200/15' : 'border-white/15 bg-white/5 hover:bg-white/10')
                            }
                          >
                            <DishIcon color={d.effect ? EFFECT_COLOR[d.effect] : d.dubious ? '#8a7a6a' : '#ffd277'} className="h-9 w-9 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate text-[12px] font-semibold">{d.name}</div>
                              <div className="flex items-center gap-1.5"><Heal units={d.heal} />{d.effect && <EffectIcon effect={d.effect} className="h-3.5 w-3.5" />}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {/* 選択の詳細 */}
                <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  {fsel.startsWith('i:') ? (
                    (() => {
                      const id = fsel.slice(2) as IngredientId;
                      const def = INGREDIENTS[id];
                      return (
                        <>
                          <div className="flex items-center gap-3">
                            <IngredientIcon id={id} className="h-12 w-12" />
                            <div>
                              <div className="text-base font-bold">{def.name}</div>
                              <div className="flex items-center gap-2"><Heal units={def.heal} />
                                {def.effect && <span className="text-[11px]" style={{ color: EFFECT_COLOR[def.effect] }}>料理で {EFFECT_LABEL[def.effect]}</span>}
                              </div>
                            </div>
                          </div>
                          <p className="mt-2 text-[12px] leading-relaxed text-white/70">{def.desc}</p>
                          <div className="mt-3 flex gap-2">
                            <Btn primary disabled={h.inv.items[id] <= 0} onClick={() => game?.eatIngredient(id)}>食べる</Btn>
                            <Btn disabled={avail(id) <= 0 || pot.length >= 5} onClick={() => setPot([...pot, id])}>鍋に入れる</Btn>
                          </div>
                        </>
                      );
                    })()
                  ) : (
                    (() => {
                      const i = Number(fsel.slice(2));
                      const d = h.inv.dishes[i];
                      if (!d) return <div className="py-4 text-center text-[13px] text-white/45">料理を選ぶと詳細が出る</div>;
                      return (
                        <>
                          <div className="flex items-center gap-3">
                            <DishIcon color={d.effect ? EFFECT_COLOR[d.effect] : d.dubious ? '#8a7a6a' : '#ffd277'} className="h-12 w-12" />
                            <div>
                              <div className="text-base font-bold">{d.name}</div>
                              <Heal units={d.heal} />
                            </div>
                          </div>
                          {d.effect && (
                            <div className="mt-2 flex items-center gap-2 text-[12px]" style={{ color: EFFECT_COLOR[d.effect] }}>
                              <EffectIcon effect={d.effect} /> {EFFECT_LABEL[d.effect]} {'★'.repeat(d.level)}　{Math.floor(d.dur / 60)}分{d.dur % 60 ? `${d.dur % 60}秒` : ''}
                            </div>
                          )}
                          <p className="mt-2 text-[12px] text-white/60">材料：{d.ings.map((x) => INGREDIENTS[x].name).join('、')}</p>
                          <div className="mt-3"><Btn primary onClick={() => game?.eatDish(i)}>食べる</Btn></div>
                        </>
                      );
                    })()
                  )}
                </div>

                {/* 鍋 */}
                <div className="flex-1 rounded-2xl border border-amber-200/25 bg-gradient-to-b from-amber-200/10 to-transparent p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-[12px] tracking-[0.3em] text-amber-200/90">料理鍋</div>
                    <div className={'text-[11px] ' + (h.inv.nearFire ? 'text-emerald-300' : 'text-red-300')}>
                      {h.inv.nearFire ? '🔥 たき火のそばにいる' : 'たき火のそばで料理できる'}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {Array.from({ length: 5 }, (_, i) => {
                      const id = pot[i];
                      return (
                        <button
                          key={i}
                          onClick={() => id && setPot(pot.filter((_, k) => k !== i))}
                          title={id ? 'クリックで戻す' : ''}
                          className="flex h-[58px] flex-1 items-center justify-center rounded-xl border border-dashed border-white/25 bg-black/25 transition hover:bg-black/40"
                        >
                          {id ? <IngredientIcon id={id} className="h-9 w-9" /> : <span className="text-white/20">＋</span>}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 min-h-[64px] rounded-xl bg-black/25 px-3 py-2 text-[12px]">
                    {preview ? (
                      <>
                        <div className="text-[14px] font-bold">{preview.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-3">
                          <Heal units={preview.heal} />
                          {preview.effect && (
                            <span className="flex items-center gap-1" style={{ color: EFFECT_COLOR[preview.effect] }}>
                              <EffectIcon effect={preview.effect} className="h-4 w-4" />
                              {EFFECT_LABEL[preview.effect]} {'★'.repeat(preview.level)}
                            </span>
                          )}
                          {preview.dubious && <span className="text-red-300">効果が打ち消し合う…</span>}
                        </div>
                      </>
                    ) : (
                      <div className="py-2 text-white/45">食材を最大5つ入れよう。同じ効果の食材を重ねると強くなる</div>
                    )}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Btn primary disabled={!canCook} onClick={doCook}>料理する</Btn>
                    <Btn disabled={pot.length === 0} onClick={() => setPot([])}>全部戻す</Btn>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'key' && (
            <div className="grid grid-cols-2 gap-4">
              {[
                ['🪂', 'パラセール', 'ミナから借りた翼の布。空中でSpaceを押すと開く。滑空中にShiftで急降下。'],
                ['📱', '旅の石版', '世界の地図と記憶を映す不思議な石版。Mで開き、ピンを立てて目的地を決められる。'],
                ['🌟', `星のかけら ×${h.inv.orbs}`, '祠の試練を越えた証。胸の奥の光と響き合い、ハートの器を広げてくれる。'],
                ['✨', `光る綿毛 ${h.inv.seeds}/${h.totalSeeds}`, '星見の民の子どもたちが願いを託した綿毛。木のそばで瞬いている。'],
                ['📖', `記憶 ${h.inv.memories}/15`, '失った記憶のかけら。塔や祠、出会いをきっかけに思い出していく。'],
                ['◆', `ルピー ${h.rupees}`, '旅の通貨。ミナの店で食材・武器・防具・ハートの器が買える。集めた食材や料理は売ることもできる。'],
                ['🏹', h.hasBow ? `弓と矢 ×${h.arrows}` : '弓（まだ持っていない）', 'T長押しで構え、クリックで射る。空中では落下が緩やかになる。矢は店で買える。'],
                ['🐎', h.riding ? `騎乗中 — ${h.riding.name}` : '馬の笛', '調教済みの馬は Xキーで呼べる。野生馬はしゃがんでそっと近づこう。'], 
              ].map(([icon, name, desc]) => (
                <div key={name} className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-black/25 text-3xl">{icon}</div>
                  <div>
                    <div className="text-[15px] font-bold">{name}</div>
                    <div className="mt-1 text-[12.5px] leading-relaxed text-white/65">{desc}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
