/** キーボード・マウス入力（ポインターロック＋フォールバックのドラッグ視点） */

export interface InputLike {
  down(code: string): boolean;
  edge(code: string): boolean;
  btn(b: number): boolean;
  clicked(b: number): boolean;
  mouseDX: number;
  mouseDY: number;
  wheel: number;
  endFrame(): void;
}

export class Input implements InputLike {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private buttons = new Set<number>();
  private clickedBtn = new Set<number>();
  private pendingClick0 = false;
  private dragDist = 0;
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  locked = false;
  enabled = true;
  lookDrag = false;
  /** 視点感度（mouseDX/DYに掛かる） */
  sensitivity = 1;
  private el: HTMLElement;
  private cleanup: (() => void)[] = [];

  constructor(el: HTMLElement) {
    this.el = el;
    const on = <K extends keyof WindowEventMap>(
      t: K,
      fn: (e: WindowEventMap[K]) => void,
      target: Window | Document | HTMLElement = window,
    ) => {
      target.addEventListener(t, fn as EventListener);
      this.cleanup.push(() => target.removeEventListener(t, fn as EventListener));
    };
    on("keydown", (e) => {
      if (!this.enabled) return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    on("keyup", (e) => {
      this.keys.delete(e.code);
    });
    on("blur", () => {
      this.keys.clear();
      this.buttons.clear();
    });
    on("mousedown", (e) => {
      if (!this.enabled) return;
      this.buttons.add(e.button);
      if (e.button === 2) this.lookDrag = true;
      if (e.button === 0) {
        this.dragDist = 0;
        if (this.locked) this.clickedBtn.add(0);
        else this.pendingClick0 = true;
      }
    });
    on("mouseup", (e) => {
      this.buttons.delete(e.button);
      if (e.button === 2) this.lookDrag = false;
      if (e.button === 0 && this.pendingClick0) {
        this.pendingClick0 = false;
        if (this.dragDist <= 8) this.clickedBtn.add(0);
      }
    });
    on("mousemove", (e) => {
      if (!this.enabled) return;
      if (this.locked || this.lookDrag || this.buttons.has(0)) {
        this.mouseDX += e.movementX * this.sensitivity;
        this.mouseDY += e.movementY * this.sensitivity;
        this.dragDist += Math.abs(e.movementX) + Math.abs(e.movementY);
      }
    });
    on("wheel", (e) => {
      if (!this.enabled) return;
      this.wheel += e.deltaY;
    });
    on("contextmenu", (e) => e.preventDefault());
    const onLock = () => {
      this.locked = document.pointerLockElement === this.el;
    };
    document.addEventListener("pointerlockchange", onLock);
    this.cleanup.push(() => document.removeEventListener("pointerlockchange", onLock));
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
  /** 今フレームの押下を消費（会話送りが攻撃に化けないように） */
  consume() {
    this.pressed.clear();
    this.clickedBtn.clear();
  }
  /** マウス移動量を取り出してリセット */
  takeMouseDelta() {
    const d = { x: this.mouseDX, y: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return d;
  }
  get mouseActive() {
    return this.locked || this.lookDrag;
  }
  endFrame() {
    this.pressed.clear();
    this.clickedBtn.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
  releaseAll() {
    this.keys.clear();
    this.buttons.clear();
    this.lookDrag = false;
  }
  /** ポインターロックを要求（呼び出しはユーザー操作の直後が望ましい） */
  lock() {
    try {
      this.el.requestPointerLock?.();
    } catch {
      /* ブラウザが拒否した場合はドラッグ視点にフォールバック */
    }
  }
  dispose() {
    this.cleanup.forEach((c) => c());
  }
}
