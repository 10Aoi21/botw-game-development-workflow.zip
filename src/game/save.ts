// セーブデータ（localStorage）。リロードしても進行が消えないようにする
export interface WorldSave {
  towers: boolean[];
  shrines: boolean[];
  chests: boolean[];
  pickups: number[];
}

export interface EnemySave {
  hp: number;
  alive: boolean;
  x: number;
  z: number;
  yaw: number;
}

export interface SaveData {
  v: number;
  gs: {
    hearts: number;
    hp: number;
    rupees: number;
    arrows?: number;
    hasBow?: boolean;
    seeds: number;
    orbs: number;
    towers: number;
    shrines: number;
    kills: number;
  };
  items: Record<string, number>;
  dishes: { name: string; heal: number; effect?: string; level: number; dur: number; dubious: boolean; ings: string[] }[];
  flags: Record<string, boolean>;
  memories: Record<string, string>;
  pins: { x: number; z: number; type: number }[];
  checkpoint: { x: number; y: number; z: number };
  player: { x: number; y: number; z: number; yaw: number };
  enemies: EnemySave[];
  weapons?: { slots: (string | null)[]; idx: number; dur: number[] };
  armor?: { owned: string[]; equipped: Record<string, string | null> };
  horses?: { x: number; z: number; yaw: number; owned: boolean }[];
  world: WorldSave;
  explored: string;
  hour: number;
  savedAt: number;
}

const KEY = 'wild-horizon-save-v3';
const OLD_KEYS = ['wild-horizon-save-v2', 'wild-horizon-save-v1'];
const VERSION = 3;

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEYS[0]);
    if (!raw) return null;
    const d = JSON.parse(raw) as SaveData;
    if (!d || (d.v !== VERSION && d.v !== 2) || !d.world || !d.gs || !Array.isArray(d.enemies)) return null;
    return d;
  } catch {
    return null;
  }
}

export function writeSave(d: SaveData): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
    for (const k of OLD_KEYS) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

export function hasSave(): boolean {
  try {
    return !!localStorage.getItem(KEY) || !!localStorage.getItem(OLD_KEYS[0]);
  } catch {
    return false;
  }
}

export const SAVE_KEY = KEY;
