/** キーボード・マウス入力 */
export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private buttons = new Set<number>();
  private clickedBtn = new Set<number>();
  private pendingClick0 = false;
  private dragDist = 0;
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  /** ゲームパッド左スティック（-1..1） */
  padX = 0;
  padY = 0;
  /** タッチスティック（左スティック相当） */
  touchX = 0;
  touchY = 0;
  /** ゲームパッド右スティック（カメラ） */
  padRX = 0;
  padRY = 0;
  padConnected = false;
  private padPrev: boolean[] = [];
  private padHeldKey: string | null = null;
  locked = false;
  enabled = false;
  lookDrag = false;
  private el: HTMLElement;
  private cleanup: (() => void)[] = [];

  constructor(el: HTMLElement) {
    this.el = el;
    const on = <K extends keyof WindowEventMap>(t: K, fn: (e: WindowEventMap[K]) => void, target: Window | Document | HTMLElement = window) => {
      target.addEventListener(t, fn as EventListener);
      this.cleanup.push(() => target.removeEventListener(t, fn as EventListener));
    };
    on('keydown', (e) => {
      if (!this.enabled) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    on('keyup', (e) => {
      this.keys.delete(e.code);
    });
    on('blur', () => {
      this.keys.clear();
      this.buttons.clear();
    });
    on('mousedown', (e) => {
      if (!this.enabled) return;
      this.buttons.add(e.button);
      if (e.button === 2) this.lookDrag = true;
      if (e.button === 0) {
        // ロック中はクリック即攻撃。ロックされていない時はドラッグとの区別のため mouseup で判定
        this.dragDist = 0;
        if (this.locked) this.clickedBtn.add(0);
        else this.pendingClick0 = true;
      }
    });
    on('mouseup', (e) => {
      this.buttons.delete(e.button);
      if (e.button === 2) this.lookDrag = false;
      if (e.button === 0 && this.pendingClick0) {
        this.pendingClick0 = false;
        if (this.dragDist <= 8) this.clickedBtn.add(0);
      }
    });
    on('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.lookDrag || this.buttons.has(0)) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
        this.dragDist += Math.abs(e.movementX) + Math.abs(e.movementY);
      }
    });
    on('wheel', (e) => {
      if (!this.enabled) return;
      this.wheel += e.deltaY;
    });
    on('contextmenu', (e) => e.preventDefault());
    const onLock = () => {
      this.locked = document.pointerLockElement === this.el;
    };
    document.addEventListener('pointerlockchange', onLock);
    this.cleanup.push(() => document.removeEventListener('pointerlockchange', onLock));
  }

  /** ゲームパッドをポーリングし、ボタン対応付けでキーと同じ経路に流す */
  pollPad() {
    let gp: Gamepad | null = null;
    try {
      const list = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const g of list) if (g && g.connected) { gp = g; break; }
    } catch { gp = null; }
    this.padConnected = !!gp;
    if (!gp) {
      this.padX = 0; this.padY = 0; this.padRX = 0; this.padRY = 0;
      if (this.padHeldKey) { this.keys.delete(this.padHeldKey); this.padHeldKey = null; }
      return;
    }
    const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
    this.padX = dz(gp.axes[0] ?? 0);
    this.padY = dz(gp.axes[1] ?? 0);
    this.padRX = dz(gp.axes[2] ?? 0);
    this.padRY = dz(gp.axes[3] ?? 0);
    const b = (i: number) => !!gp!.buttons[i]?.pressed;
    const edge = (i: number) => b(i) && !this.padPrev[i];
    // A=ジャンプ(X→Space) X=攻撃(J) Y=話す(E) B=ガード(F保持) RB=爆弾(B) LB=時間停止(V) Start=一時停止(P) Back=持ち物(Tab)
    const press = (code: string) => { if (this.enabled) this.pressed.add(code); };
    if (edge(0)) press('Space');
    if (edge(2)) press('KeyJ');
    if (edge(3)) press('KeyE');
    if (edge(5)) press('KeyB');
    if (edge(4)) press('KeyV');
    if (edge(9)) press('KeyP');
    if (edge(8)) press('Tab');
    if (edge(1)) press('KeyM');
    // LT長押しで弓構え（KeyT）。キーボードのTは消さない
    if (b(6)) { if (this.enabled) this.keys.add('KeyT'); }
    else if (this.padPrev[6]) this.keys.delete('KeyT');
    // ガードは保持式としてキー集合に載せる
    if (b(1) || b(7)) { if (this.enabled) { this.keys.add('KeyF'); this.padHeldKey = 'KeyF'; } }
    else if (this.padHeldKey) { this.keys.delete(this.padHeldKey); this.padHeldKey = null; }
    // 左スティック押し込みでダッシュ（キーボードのShiftは消さない）
    if (b(10)) { if (this.enabled) this.keys.add('ShiftLeft'); }
    else if (this.padPrev[10]) this.keys.delete('ShiftLeft');
    this.padPrev = gp.buttons.map((x) => x.pressed);
  }

  /** 外部（タッチUIなど）から押下イベントを流す */
  press(code: string) {
    if (this.enabled) this.pressed.add(code);
  }
  /** 外部からキーの保持状態を切り替える */
  touchKey(code: string, held: boolean) {
    if (!this.enabled) return;
    if (held) this.keys.add(code);
    else this.keys.delete(code);
  }

  down(code: string) {
    return this.keys.has(code);
  }
  edge(code: string) {
    return this.pressed.has(code);
  }
  btn(b: number) {
    return this.buttons.has(b);
  }
  clicked(b: number) {
    if (b === 0 && !this.locked && this.dragDist > 8) return false;
    return this.clickedBtn.has(b);
  }
  /** 今フレームの押下イベントを消費（会話送りなどが攻撃に化けないように） */
  consume() {
    this.pressed.clear();
    this.clickedBtn.clear();
  }
  endFrame() {
    this.pressed.clear();
    this.clickedBtn.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
  releaseAll() {
    this.padX = 0; this.padY = 0; this.padRX = 0; this.padRY = 0;
    if (this.padHeldKey) { this.keys.delete(this.padHeldKey); this.padHeldKey = null; }
    this.keys.clear();
    this.buttons.clear();
    this.lookDrag = false;
  }
  dispose() {
    this.cleanup.forEach((c) => c());
  }
}
