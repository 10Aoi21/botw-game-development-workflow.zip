/**
 * Node環境用のDOM/WebGLスタブ（smokeテスト専用）
 */

type AnyObj = Record<string, unknown>;

class FakeContext2D {
  canvas: unknown;
  fillStyle = "";
  strokeStyle = "";
  lineWidth = 1;
  font = "";
  textAlign = "";
  globalAlpha = 1;
  filter = "";
  shadowBlur = 0;
  shadowColor = "";
  lineCap = "butt";
  lineJoin = "miter";
  save() {}
  restore() {}
  beginPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  arc() {}
  arcTo() {}
  ellipse() {}
  rect() {}
  fillRect() {}
  strokeRect() {}
  clearRect() {}
  fill() {}
  stroke() {}
  clip() {}
  translate() {}
  rotate() {}
  scale() {}
  transform() {}
  setTransform() {}
  resetTransform() {}
  drawImage() {}
  fillText() {}
  strokeText() {}
  measureText() {
    return { width: 0 };
  }
  createLinearGradient() {
    return { addColorStop() {} };
  }
  createRadialGradient() {
    return { addColorStop() {} };
  }
  createPattern() {
    return null;
  }
  getImageData(_x: number, _y: number, w: number, h: number) {
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  }
  createImageData(w: number, h: number) {
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  }
  putImageData() {}
  setLineDash() {}
  getLineDash() {
    return [];
  }
}

class FakeCanvas {
  width = 300;
  height = 150;
  tagName = "CANVAS";
  style: Record<string, string> = {};
  parentNode: unknown = null;
  private listeners = new Map<string, Set<(e: unknown) => void>>();
  getContext() {
    return new FakeContext2D();
  }
  toDataURL() {
    return "data:,";
  }
  toBlob(cb: (b: Blob | null) => void) {
    cb(null);
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: (e: unknown) => void) {
    this.listeners.get(type)?.delete(fn);
  }
  remove() {}
  dispatchEvent(e: { type: string }) {
    const set = this.listeners.get(e.type);
    if (set) for (const fn of [...set]) fn(e);
    return true;
  }
  setAttribute() {}
  getAttribute() {
    return null;
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
  }
  requestPointerLock() {}
}

// グローバル環境
const g = globalThis as AnyObj;

g.HTMLCanvasElement = FakeCanvas;
// NodeにはHTMLElement等が無いので最小の疑似クラスを注入
if (typeof g.HTMLElement === "undefined") {
  class FakeHTMLElement {
    tagName = "DIV";
    style: Record<string, string> = {};
    children: unknown[] = [];
    childNodes: unknown[] = [];
    innerHTML = "";
    textContent = "";
    className = "";
    id = "";
    dataset: Record<string, string> = {};
    classList = makeClassList();
    appendChild(c: unknown) {
      this.children.push(c);
      return c;
    }
    removeChild(c: unknown) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      return c;
    }
    remove() {}
    insertBefore(c: unknown) {
      this.children.push(c);
      return c;
    }
    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() {
      return true;
    }
    setAttribute() {}
    getAttribute() {
      return null;
    }
    removeAttribute() {}
    querySelector() {
      return null;
    }
    querySelectorAll() {
      return [];
    }
    getBoundingClientRect() {
      return { x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
    }
    focus() {}
    blur() {}
    click() {}
    get offsetWidth() {
      return 1280;
    }
    get offsetHeight() {
      return 720;
    }
    requestPointerLock() {}
  }
  g.HTMLElement = FakeHTMLElement;
}
if (typeof g.CustomEvent === "undefined") {
  class FakeCustomEvent<T = unknown> {
    type: string;
    detail: T;
    bubbles = false;
    cancelable = false;
    constructor(type: string, init?: { detail?: T }) {
      this.type = type;
      this.detail = init?.detail as T;
    }
    preventDefault() {}
    stopPropagation() {}
  }
  g.CustomEvent = FakeCustomEvent;
}
if (typeof g.Event === "undefined") {
  class FakeEvent {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
    preventDefault() {}
    stopPropagation() {}
  }
  g.Event = FakeEvent;
}
g.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16) as unknown as number;
g.cancelAnimationFrame = (id: number) => clearTimeout(id);
g.devicePixelRatio = 1;
g.innerWidth = 1280;
g.innerHeight = 720;

// document エミュレーション
const elements = new Map<string, AnyObj>();

function makeClassList() {
  const set = new Set<string>();
  return {
    add(...cs: string[]) {
      cs.forEach((c) => set.add(c));
    },
    remove(...cs: string[]) {
      cs.forEach((c) => set.delete(c));
    },
    toggle(c: string, force?: boolean) {
      const has = set.has(c);
      const shouldAdd = force === undefined ? !has : force;
      if (shouldAdd) set.add(c);
      else set.delete(c);
    },
    contains(c: string) {
      return set.has(c);
    },
  };
}

function makeElement(tag: string): AnyObj {
  const children: AnyObj[] = [];
  const childNodes: AnyObj[] = [];
  const classList = makeClassList();
  const listeners = new Map<string, Set<(e: AnyObj) => void>>();
  const base: AnyObj = {
    tagName: tag.toUpperCase(),
    style: new Proxy({}, { get: () => "", set: () => true }),
    children,
    childNodes,
    innerHTML: "",
    textContent: "",
    className: "",
    id: "",
    width: 300,
    height: 150,
    dataset: {},
    classList,
    appendChild(child: AnyObj) {
      children.push(child);
      childNodes.push(child);
      return child;
    },
    removeChild(child: AnyObj) {
      const i = children.indexOf(child);
      if (i >= 0) children.splice(i, 1);
      return child;
    },
    remove() {},
    insertBefore(child: AnyObj) {
      children.push(child);
      return child;
    },
    addEventListener(type: string, fn: (e: AnyObj) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (e: AnyObj) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(e: AnyObj) {
      const set = listeners.get(String(e?.type ?? ""));
      if (set) {
        for (const fn of [...set]) fn(e);
      }
      return true;
    },
    setAttribute() {},
    getAttribute() {
      return null;
    },
    removeAttribute() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    getBoundingClientRect() {
      return { x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
    },
    focus() {},
    blur() {},
    click() {},
    getContext() {
      return new FakeContext2D();
    },
    get offsetWidth() {
      return 1280;
    },
    get offsetHeight() {
      return 720;
    },
    requestPointerLock() {},
  };
  return base;
}

const rootEl = makeElement("div");
rootEl.id = "root";

const doc: AnyObj = {
  readyState: "complete",
  body: makeElement("body"),
  documentElement: makeElement("html"),
  hidden: false,
  pointerLockElement: null,
  createElement(tag: string) {
    if (tag === "canvas") {
      const c = new FakeCanvas();
      return c as unknown as AnyObj;
    }
    return makeElement(tag);
  },
  createElementNS(_ns: string, tag: string) {
    if (tag === "canvas") {
      const c = new FakeCanvas();
      return c as unknown as AnyObj;
    }
    return makeElement(tag);
  },
  getElementById(id: string): AnyObj {
    if (id === "root") return rootEl;
    const hit = elements.get(id);
    if (hit) return hit;
    const el = makeElement("div");
    el.id = id;
    elements.set(id, el);
    return el;
  },
  querySelector() {
    return rootEl;
  },
  querySelectorAll() {
    return [];
  },
  addEventListener(type: string, fn: (e: unknown) => void) {
    const el = rootEl as { addEventListener?: (t: string, f: (e: AnyObj) => void) => void };
    el.addEventListener?.(type, fn as (e: AnyObj) => void);
  },
  removeEventListener(type: string, fn: (e: unknown) => void) {
    const el = rootEl as { removeEventListener?: (t: string, f: (e: AnyObj) => void) => void };
    el.removeEventListener?.(type, fn as (e: AnyObj) => void);
  },
  exitPointerLock() {},
  requestPointerLock() {},
  hasFocus() {
    return true;
  },
};

g.document = doc;
g.window = g;
// NodeのglobalThisにDOM風イベントAPIを足す（Inputがwindow.addEventListenerを使う）
if (typeof (g as AnyObj).addEventListener !== "function") {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  g.addEventListener = (type: string, fn: (e: unknown) => void) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type)!.add(fn);
  };
  g.removeEventListener = (type: string, fn: (e: unknown) => void) => {
    listeners.get(type)?.delete(fn);
  };
  g.dispatchEvent = () => true;
}
g.localStorage = (() => {
  let m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => void m.clear(),
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
  };
})();

g.performance = g.performance ?? { now: () => Date.now() };
g.AudioContext = undefined;
g.webkitAudioContext = undefined;

// WebGLRendererの土台：canvas getContext("webgl2") 等を拒否しないようダミー
const origGetContext = FakeCanvas.prototype.getContext;
FakeCanvas.prototype.getContext = function (type: string) {
  if (type === "2d") return new FakeContext2D();
  // WebGLコンテキストは three.js 側でエラーにならないよう最小限のダミー
  return makeGLContext();
} as typeof FakeCanvas.prototype.getContext;
void origGetContext;

function makeGLContext(): AnyObj {
  const noop = () => undefined;
  const objStore = new Map<string, unknown>();
  let constCounter = 1;
  const base: AnyObj = {
    canvas: null as unknown,
    drawingBufferWidth: 1280,
    drawingBufferHeight: 720,
    getParameter(p: number) {
      if (p === base.MAX_TEXTURE_SIZE) return 4096;
      if (p === base.VENDOR) return "Fake";
      if (p === base.RENDERER) return "FakeGL";
      if (p === base.VERSION) return "WebGL 2.0 (fake)";
      if (p === base.SHADING_LANGUAGE_VERSION) return "WebGL GLSL ES 3.00 (fake)";
      if (p === base.MAX_TEXTURE_IMAGE_UNITS) return 16;
      if (p === base.MAX_VERTEX_ATTRIBS) return 16;
      if (p === base.MAX_COMBINED_TEXTURE_IMAGE_UNITS) return 32;
      if (p === base.MAX_CUBE_MAP_TEXTURE_SIZE) return 4096;
      if (p === base.MAX_RENDERBUFFER_SIZE) return 4096;
      if (p === base.MAX_VERTEX_TEXTURE_IMAGE_UNITS) return 16;
      if (p === base.MAX_VARYING_VECTORS) return 15;
      if (p === base.MAX_VERTEX_UNIFORM_VECTORS) return 1024;
      if (p === base.MAX_FRAGMENT_UNIFORM_VECTORS) return 1024;
      return 0;
    },
    getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
    getShaderParameter: () => true,
    getProgramParameter(_p: unknown, name: string | number) {
      // ACTIVE_UNIFORMS / ACTIVE_ATTRIBUTES は0を返してループをスキップ
      if (name === "ACTIVE_UNIFORMS" || name === base.ACTIVE_UNIFORMS) return 0;
      if (name === "ACTIVE_ATTRIBUTES" || name === base.ACTIVE_ATTRIBUTES) return 0;
      if (name === "ACTIVE_UNIFORM_BLOCKS" || name === base.ACTIVE_UNIFORM_BLOCKS) return 0;
      return true; // LINK_STATUS など
    },
    getShaderInfoLog: () => "",
    getProgramInfoLog: () => "",
    getAttribLocation: () => 0,
    getUniformLocation: () => ({}),
    getActiveUniform: () => ({ name: "", size: 1, type: 0 }),
    getActiveAttrib: () => ({ name: "", size: 1, type: 0 }),
    createShader: () => ({}),
    createProgram: () => ({}),
    createBuffer: () => ({}),
    createTexture: () => ({}),
    createFramebuffer: () => ({}),
    createRenderbuffer: () => ({}),
    createVertexArray: () => ({}),
    getExtension: () => null,
    getSupportedExtensions: () => [] as string[],
    checkFramebufferStatus: () => base.FRAMEBUFFER_COMPLETE,
    getError: () => base.NO_ERROR,
    getContextAttributes: () => ({
      alpha: true,
      depth: true,
      stencil: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: "default",
      failIfMajorPerformanceCaveat: false,
      desynchronized: false,
      xrCompatible: false,
    }),
    isContextLost: () => false,
    isEnabled: () => false,
  };

  const consts = [
    "VERTEX_SHADER","FRAGMENT_SHADER","COMPILE_STATUS","LINK_STATUS","ARRAY_BUFFER",
    "STATIC_DRAW","DYNAMIC_DRAW","FLOAT","TRIANGLES","UNSIGNED_BYTE","UNSIGNED_SHORT",
    "UNSIGNED_INT","DEPTH_TEST","CULL_FACE","BLEND","SRC_ALPHA","ONE_MINUS_SRC_ALPHA",
    "COLOR_BUFFER_BIT","DEPTH_BUFFER_BIT","TEXTURE_2D","TEXTURE0","RGBA","LINEAR",
    "NEAREST","CLAMP_TO_EDGE","REPEAT","TEXTURE_MAG_FILTER","TEXTURE_MIN_FILTER",
    "TEXTURE_WRAP_S","TEXTURE_WRAP_T","FRAMEBUFFER","RENDERBUFFER","COLOR_ATTACHMENT0",
    "DEPTH_ATTACHMENT","DEPTH_COMPONENT16","FRAMEBUFFER_COMPLETE","NO_ERROR",
    "OUT_OF_MEMORY","VENDOR","RENDERER","VERSION","SHADING_LANGUAGE_VERSION",
    "MAX_TEXTURE_SIZE","SCISSOR_TEST","PACK_ALIGNMENT","UNPACK_ALIGNMENT",
    "UNPACK_FLIP_Y_WEBGL","UNPACK_PREMULTIPLY_ALPHA_WEBGL","UNPACK_COLORSPACE_CONVERSION_WEBGL",
    "DEPTH_COMPONENT","DEPTH_BUFFER","STENCIL_BUFFER",
    "COLOR_ATTACHMENT1","COLOR_ATTACHMENT2","COLOR_ATTACHMENT3","COLOR_ATTACHMENT4",
    "COLOR_ATTACHMENT5","COLOR_ATTACHMENT6","COLOR_ATTACHMENT7","MAX_DRAW_BUFFERS",
    "DRAW_FRAMEBUFFER","READ_FRAMEBUFFER","RGBA8","RGB8","DEPTH_COMPONENT24",
    "HALF_FLOAT","SRGB8_ALPHA8","TEXTURE_COMPARE_MODE","TEXTURE_COMPARE_FUNC",
    "COMPARE_REF_TO_TEXTURE","NONE","LEQUAL","GREATER","KEEP","REPLACE","INCR","DECR",
    "ZERO","ONE","DST_COLOR","SRC_COLOR","ONE_MINUS_SRC_COLOR","DST_ALPHA","FUNC_ADD",
    "FUNC_SUBTRACT","CULL_FACE_FRONT","CULL_FACE_BACK","FRONT","BACK","FRONT_AND_BACK",
    "LINES","LINE_LOOP","LINE_STRIP","POINTS","TRIANGLE_STRIP","TRIANGLE_FAN",
    "BYTE","SHORT","INT","UNSIGNED_INT_24_8","FLOAT_32_INT_24_24_REV",
    "MAX_TEXTURE_IMAGE_UNITS","MAX_VERTEX_ATTRIBS","MAX_COMBINED_TEXTURE_IMAGE_UNITS",
    "MAX_CUBE_MAP_TEXTURE_SIZE","MAX_RENDERBUFFER_SIZE","MAX_VERTEX_TEXTURE_IMAGE_UNITS",
    "MAX_VARYING_VECTORS","MAX_VERTEX_UNIFORM_VECTORS","MAX_FRAGMENT_UNIFORM_VECTORS",
    "ALIASED_LINE_WIDTH_RANGE","ALIASED_POINT_SIZE_RANGE","MAX_SAMPLES",
    "RED_BITS","GREEN_BITS","BLUE_BITS","ALPHA_BITS","DEPTH_BITS","STENCIL_BITS",
    "MAX_VIEWPORT_DIMS","SUBPIXEL_BITS","IMPLEMENTATION_COLOR_READ_FORMAT",
    "IMPLEMENTATION_COLOR_READ_TYPE","POINT_SIZE_RANGE","LINE_WIDTH_RANGE",
    "ACTIVE_UNIFORMS","ACTIVE_ATTRIBUTES","ACTIVE_UNIFORM_BLOCKS",
    "DELETE_STATUS","ATTACHED_SHADERS","VALIDATE_STATUS",
  ];
  consts.forEach((c) => {
    base[c] = constCounter++;
  });

  return new Proxy(base, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol") return Reflect.get(target, prop, receiver);
      if (prop in target) return (target as AnyObj)[prop];
      // 未知のメソッドはnoop関数を返す（three.jsが呼ぶ関数を網羅しなくてよい）
      if (objStore.has(prop)) return objStore.get(prop);
      const fn = noop;
      objStore.set(prop, fn);
      return fn;
    },
    set(target, prop, value) {
      if (typeof prop === "symbol") return Reflect.set(target, prop, value);
      target[prop] = value;
      return true;
    },
    has() {
      return true;
    },
  });
}

// WebGLRenderer が canvas を生成する際 FakeCanvas が返るように
export {};
