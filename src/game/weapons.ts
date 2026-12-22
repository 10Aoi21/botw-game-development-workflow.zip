// 武器の定義。dmg=威力 dur=所要時間(秒) range=届く距離 arc=前方判定の広さ durab=耐久(攻撃回数)
export type WeaponId = 'fists' | 'sword' | 'axe' | 'spear' | 'greatsword' | 'club';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  dmg: number;
  dur: number;
  range: number;
  /** 1=正面のみ寄り 0=360度 */
  arc: number;
  durab: number;
  knock: number;
  /** ダッシュ速度への倍率 */
  run: number;
  color: string;
  /** 店での買値 */
  price: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: { id: 'fists', name: '素手', dmg: 6, dur: 0.4, range: 2.0, arc: 0.35, durab: Infinity, knock: 4, run: 1, color: '#e8c9a8', price: 0 },
  sword: { id: 'sword', name: '旅人の剣', dmg: 10, dur: 0.4, range: 2.7, arc: 0.42, durab: 40, knock: 6, run: 1, color: '#dfe8ee', price: 80 },
  axe: { id: 'axe', name: '戦斧', dmg: 17, dur: 0.62, range: 2.6, arc: 0.38, durab: 24, knock: 10, run: 0.94, color: '#c9d3da', price: 130 },
  spear: { id: 'spear', name: '長槍', dmg: 9, dur: 0.36, range: 4.0, arc: 0.5, durab: 32, knock: 5, run: 1, color: '#e6dcc4', price: 140 },
  greatsword: { id: 'greatsword', name: '大剣', dmg: 26, dur: 0.78, range: 3.4, arc: 0.55, durab: 16, knock: 14, run: 0.86, color: '#f0e2b8', price: 260 },
  club: { id: 'club', name: '骨の棍棒', dmg: 13, dur: 0.5, range: 2.5, arc: 0.4, durab: 28, knock: 8, run: 0.97, color: '#efe6cf', price: 60 },
};

export const HAND_WEAPON_IDS: WeaponId[] = ['sword', 'axe', 'spear', 'greatsword', 'club'];

export function isHandWeapon(id: string): id is WeaponId {
  return HAND_WEAPON_IDS.includes(id as WeaponId);
}
