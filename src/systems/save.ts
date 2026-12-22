const KEY = "wild-realm-save-v1";

export interface SaveData {
  player: {
    pos: [number, number, number];
    yaw: number;
    hearts: number;
    heartsMax: number;
    staminaMax: number;
    arrows: number;
    rupees: number;
    apples: number;
    weapons: { id: string; dur: number; max: number }[];
    weaponIdx: number;
  };
  world: {
    towers?: boolean[];
    shrines?: string[];
    chests?: boolean[];
    pickups?: number[];
  };
  explored: number[]; // 地形探索グリッドのインデックス
  time: number; // 世界時刻
  shrineOrder?: number[]; // 試練の生成順（再現用）
  at: number;
}

export function saveGame(data: SaveData): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as SaveData;
    if (!d || typeof d !== "object" || !d.player) return null;
    return d;
  } catch {
    return null;
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
}

export function hasSave(): boolean {
  try {
    return !!localStorage.getItem(KEY);
  } catch {
    return false;
  }
}
