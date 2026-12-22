import * as THREE from 'three';
import { INGREDIENTS, heartsText, type IngredientId, type Dish, type Effect } from './items';
import { ARMORS, isArmorId, type ArmorSlot } from './armor';

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'good' | 'warn' | 'item' | 'tip';
  t: number;
}

export interface Dialogue {
  name: string;
  lines: string[];
  idx: number;
}

export interface Pin {
  x: number;
  z: number;
  type: number;
}

export interface Buff {
  t: number;
  level: number;
}

/** プレイヤーの進行状況・所持品・通知を保持 */
export class GameState {
  hearts = 3;
  hp = 12;
  rupees = 0;
  arrows = 10;
  hasBow = false;
  seeds = 0;
  orbs = 0;
  towers = 0;
  shrines = 0;
  kills = 0;

  items: Record<IngredientId, number> = { apple: 0, meat: 0, mushroom: 0, herb: 0, honey: 0, pepper: 0, iceberry: 0 };
  dishes: Dish[] = [];
  armorOwned: string[] = ['traveler'];
  armorEquipped: Record<ArmorSlot, string | null> = { head: null, body: 'traveler', legs: null };
  buffs: Partial<Record<Effect, Buff>> = {};
  flags: Record<string, boolean> = {};
  /** 解放済みの記憶 id → サムネイル(dataURL。空文字なら無し) */
  memories: Record<string, string> = {};
  pins: Pin[] = [];

  readonly totalTowers = 2;
  readonly totalShrines = 4;
  readonly totalSeeds = 18;
  readonly totalEnemies = 12;

  checkpoint = new THREE.Vector3();
  toasts: Toast[] = [];
  banner: { text: string; sub: string; t: number } | null = null;
  dialogue: Dialogue | null = null;
  private nextId = 1;

  get maxHp() {
    return this.hearts * 4;
  }

  // ── 防具 ──
  private equippedArmor() {
    return (Object.values(this.armorEquipped) as (string | null)[]).filter((id): id is string => !!id && isArmorId(id));
  }
  get defense() {
    return this.equippedArmor().reduce((s, id) => s + ARMORS[id].defense, 0);
  }
  get coldResist() {
    const buff = this.buffs.warm ? this.buffs.warm.level : 0;
    return this.equippedArmor().reduce((s, id) => s + ARMORS[id].cold, 0) + buff;
  }
  get heatResist() {
    const buff = this.buffs.cool ? this.buffs.cool.level : 0;
    return this.equippedArmor().reduce((s, id) => s + ARMORS[id].heat, 0) + buff;
  }
  equipArmor(id: string) {
    if (!isArmorId(id) || !this.armorOwned.includes(id)) return;
    this.armorEquipped[ARMORS[id].slot] = id;
  }
  unequipArmor(slot: ArmorSlot) {
    this.armorEquipped[slot] = null;
  }
  addArmor(id: string) {
    if (!isArmorId(id) || this.armorOwned.includes(id)) return false;
    this.armorOwned.push(id);
    this.equipArmor(id);
    return true;
  }
  /** 防御力でダメージを軽減（最低1） */
  mitigate(dmg: number) {
    return Math.max(1, Math.round(dmg - this.defense * 0.6));
  }
  get apples() {
    return this.items.apple;
  }
  set apples(v: number) {
    this.items.apple = v;
  }
  get meat() {
    return this.items.meat;
  }
  set meat(v: number) {
    this.items.meat = v;
  }

  toast(text: string, kind: Toast['kind'] = 'info', t = 4) {
    this.toasts.push({ id: this.nextId++, text, kind, t });
    if (this.toasts.length > 5) this.toasts.shift();
  }

  tip(key: string, text: string, t = 7) {
    if (this.flags['tip_' + key]) return;
    this.flags['tip_' + key] = true;
    this.toast(text, 'tip', t);
  }

  showBanner(text: string, sub = '') {
    this.banner = { text, sub, t: 4.5 };
  }

  // ── 食べる ──
  eatIngredient(id: IngredientId): string | null {
    if (this.items[id] <= 0) return null;
    const def = INGREDIENTS[id];
    if (this.hp >= this.maxHp) return '体力は満タンだ';
    this.items[id]--;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + def.heal);
    return `${def.name}を食べた！ ハート +${heartsText(this.hp - before)}`;
  }

  eatDish(i: number): string | null {
    const d = this.dishes[i];
    if (!d) return null;
    if (this.hp >= this.maxHp && !d.effect) return '体力は満タンだ';
    this.dishes.splice(i, 1);
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + d.heal);
    if (d.effect) this.buffs[d.effect] = { t: d.dur, level: d.level };
    const gained = this.hp - before;
    return `${d.name}を食べた！ ハート +${heartsText(gained)}${d.effect ? '（効果発動）' : d.dubious ? '（…微妙な味）' : ''}`;
  }

  /** Rキー用：いちばん良いものを自動で選んで食べる */
  quickEat(): string | null {
    if (this.dishes.length > 0) {
      let best = 0;
      this.dishes.forEach((d, i) => {
        if (d.heal + (d.effect ? 4 : 0) > this.dishes[best].heal + (this.dishes[best].effect ? 4 : 0)) best = i;
      });
      return this.eatDish(best);
    }
    const order: IngredientId[] = ['meat', 'honey', 'apple', 'mushroom', 'herb'];
    for (const id of order) if (this.items[id] > 0) return this.eatIngredient(id);
    return null;
  }

  update(dt: number) {
    for (const t of this.toasts) t.t -= dt;
    this.toasts = this.toasts.filter((t) => t.t > 0);
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }
    for (const k of Object.keys(this.buffs) as Effect[]) {
      const b = this.buffs[k];
      if (!b) continue;
      b.t -= dt;
      if (b.t <= 0) {
        delete this.buffs[k];
        this.toast('料理の効果が切れた', 'info');
      }
    }
  }
}
