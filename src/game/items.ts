// 食材と料理。回復量は「1/4ハート = 1」の単位
export type IngredientId = 'apple' | 'meat' | 'mushroom' | 'herb' | 'honey' | 'pepper' | 'iceberry';
export type Effect = 'attack' | 'stamina' | 'speed' | 'warm' | 'cool';

export interface IngredientDef {
  id: IngredientId;
  name: string;
  heal: number;
  effect?: Effect;
  desc: string;
  color: string;
  /** 店での売値（買値）。売るときは半額 */
  price: number;
}

export const INGREDIENTS: Record<IngredientId, IngredientDef> = {
  apple: { id: 'apple', name: 'リンゴ', heal: 4, desc: '甘酸っぱい野生のリンゴ。そのままでもおいしい。', color: '#d63a35', price: 10 },
  meat: { id: 'meat', name: '肉', heal: 8, desc: 'コボルドや獣から取れる肉。火を通すとごちそうになる。', color: '#b4572f', price: 25 },
  mushroom: { id: 'mushroom', name: 'きのこ', heal: 3, effect: 'attack', desc: '木陰に生える。料理すると力がみなぎる。', color: '#c9773a', price: 15 },
  herb: { id: 'herb', name: '活力草', heal: 2, effect: 'stamina', desc: '青々とした薬草。料理するとスタミナが増える。', color: '#58b84a', price: 12 },
  honey: { id: 'honey', name: 'はちみつ', heal: 4, effect: 'speed', desc: '古木の洞にたまった蜜。料理すると足が軽くなる。', color: '#f0b429', price: 30 },
  pepper: { id: 'pepper', name: '太陽唐辛子', heal: 2, effect: 'warm', desc: '低地の灼けた畑に実る赤い唐辛子。料理すると体が温まり、寒さに強くなる。', color: '#e03a2a', price: 18 },
  iceberry: { id: 'iceberry', name: '氷結の実', heal: 2, effect: 'cool', desc: '高地の雪のほとりに実る青い実。料理すると熱を逃がし、暑さに強くなる。', color: '#5ac8e8', price: 20 },
};
export const INGREDIENT_IDS = Object.keys(INGREDIENTS) as IngredientId[];

export const EFFECT_LABEL: Record<Effect, string> = {
  attack: '攻撃力アップ',
  stamina: 'スタミナ増強',
  speed: 'ダッシュ強化',
  warm: '防寒（寒さに強くなる）',
  cool: '耐暑（暑さに強くなる）',
};
export const EFFECT_COLOR: Record<Effect, string> = {
  attack: '#ff8a5c',
  stamina: '#8be84f',
  speed: '#6fd8ff',
  warm: '#ffb35c',
  cool: '#7ad8ff',
};

export interface Dish {
  name: string;
  heal: number;
  effect?: Effect;
  level: number;
  dur: number;
  dubious: boolean;
  ings: IngredientId[];
}

/** 鍋に入れた食材から料理を作る（同じ関数でプレビューにも使う） */
export function cook(ings: IngredientId[]): Dish | null {
  if (ings.length === 0) return null;
  const count: Record<string, number> = {};
  let sum = 0;
  for (const id of ings) {
    sum += INGREDIENTS[id].heal;
    count[id] = (count[id] ?? 0) + 1;
  }
  const effects = Array.from(new Set(ings.map((i) => INGREDIENTS[i].effect).filter((e): e is Effect => !!e)));
  if (effects.length >= 2) {
    return { name: '怪しい料理', heal: 2, level: 0, dur: 0, dubious: true, ings: [...ings] };
  }
  const meat = (count.meat ?? 0) > 0;
  const fruit = (count.apple ?? 0) > 0;
  const effect = effects[0];
  let name: string;
  if (effect === 'attack') name = meat ? 'きのこステーキ' : fruit ? 'きのこと林檎のソテー' : 'きのこの炭火焼き';
  else if (effect === 'stamina') name = meat ? '活力草の肉巻き' : fruit ? '活力草のフルーツ和え' : '活力草の蒸し焼き';
  else if (effect === 'speed') name = meat ? 'はちみつ漬けの焼き肉' : fruit ? 'はちみつ焼きリンゴ' : 'はちみつ湯';
  else if (effect === 'warm') name = meat ? '唐辛子の焼き肉' : '熱々唐辛子スープ';
  else if (effect === 'cool') name = fruit ? '氷結の実のシャーベット' : '氷結の実の冷スープ';
  else if (meat && fruit) name = '肉とリンゴの炒め物';
  else if (meat) name = '焼き肉';
  else name = '焼きリンゴ';
  const n = effect ? ings.filter((i) => INGREDIENTS[i].effect === effect).length : 0;
  const level = effect ? Math.min(3, n) : 0;
  return {
    name,
    heal: Math.round(sum * 1.5) + 1,
    effect,
    level,
    dur: effect ? 90 + 45 * level : 0,
    dubious: false,
    ings: [...ings],
  };
}

export function heartsText(units: number): string {
  const h = units / 4;
  return Number.isInteger(h) ? String(h) : h.toFixed(2).replace(/0$/, '');
}
