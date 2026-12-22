// 防具。防御力で受けるダメージが減り、寒さ/暑さへの耐性が付く
export type ArmorSlot = 'head' | 'body' | 'legs';

export interface ArmorDef {
  id: string;
  slot: ArmorSlot;
  name: string;
  desc: string;
  defense: number;
  /** 耐寒レベル（0以上の整数）。気温の厳しさ1段階ごとに1必要 */
  cold: number;
  /** 耐暑レベル */
  heat: number;
  price: number;
  color: string;
  emoji: string;
}

export const ARMOR_SLOTS: { id: ArmorSlot; label: string }[] = [
  { id: 'head', label: '頭' },
  { id: 'body', label: '身体' },
  { id: 'legs', label: '足' },
];

export const ARMORS: Record<string, ArmorDef> = {
  hood: { id: 'hood', slot: 'head', name: '草編みの帽子', desc: '日差し避けの編み笠。たいした防御ではないが、頭上を守る。', defense: 1, cold: 0, heat: 1, price: 60, color: '#c9a86a', emoji: '👒' },
  helm: { id: 'helm', slot: 'head', name: '守護の兜', desc: '遺跡で見つかった兜。頭への衝撃をしっかり吸収する。', defense: 3, cold: 1, heat: 0, price: 240, color: '#b8c4cc', emoji: '⛑' },
  crown: { id: 'crown', slot: 'head', name: '星見の冠', desc: '星見の民の祭祀冠。防御に加え、暑さも寒さも凌げる不思議な輝き。', defense: 4, cold: 1, heat: 1, price: 520, color: '#f0d58a', emoji: '👑' },
  traveler: { id: 'traveler', slot: 'body', name: '旅人の服', desc: '丈夫な布で縫われた旅装。最初から着ている。', defense: 1, cold: 0, heat: 0, price: 0, color: '#2a8c82', emoji: '🧥' },
  coat: { id: 'coat', slot: 'body', name: '厚手の旅装', desc: '裏地に獣皮を使った厚手の服。山の寒さに強い。', defense: 2, cold: 2, heat: 0, price: 200, color: '#7a5a3a', emoji: '🧣' },
  desert: { id: 'desert', slot: 'body', name: '砂漠の装束', desc: '白い布を重ねた凉しい装束。灼ける太陽の下でも体温を逃がす。', defense: 2, cold: 0, heat: 2, price: 220, color: '#e8e0cc', emoji: '🥻' },
  stararmor: { id: 'stararmor', slot: 'body', name: '星見の鎧', desc: '星見の民が遺した軽鎧。硬く、そして寒暑に強い旅人の理想形。', defense: 4, cold: 1, heat: 1, price: 560, color: '#9ab8d8', emoji: '🛡' },
  wraps: { id: 'wraps', slot: 'legs', name: '革の脚絆', desc: 'すね当て付きの脚絆。岩場での傷を防ぐ。', defense: 1, cold: 0, heat: 0, price: 70, color: '#8a6a4a', emoji: '🥾' },
  winterboots: { id: 'winterboots', slot: 'legs', name: '雪踏みの長靴', desc: '雪に埋もれない厚底の長靴。冷たい地面から足を守る。', defense: 2, cold: 2, heat: 0, price: 210, color: '#6a4a3a', emoji: '🥾' },
  sandboots: { id: 'sandboots', slot: 'legs', name: '砂渡りの草鞋', desc: '熱い砂でも平気な底の厚い草鞋。暑さ対策の要。', defense: 2, cold: 0, heat: 2, price: 210, color: '#d8c08a', emoji: '🩴' },
  starlegs: { id: 'starlegs', slot: 'legs', name: '星見の脚装', desc: '軽くて硬い脚装備。寒暑の両方に耐性がある。', defense: 3, cold: 1, heat: 1, price: 420, color: '#a8bdd8', emoji: '🦵' },
};

export const ARMOR_IDS = Object.keys(ARMORS);

export function isArmorId(id: string): id is keyof typeof ARMORS {
  return id in ARMORS;
}
