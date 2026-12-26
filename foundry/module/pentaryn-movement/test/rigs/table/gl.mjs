/**
 * A WebGL2 context that draws nothing: enough for PIXI's renderer, its shaders and framebuffers to be built as in a
 * browser. Runs inside a client's realm. Every shader compiles, every framebuffer is complete, every read is zero.
 */
const LIMITS = { MAX_TEXTURE_SIZE: 16384, MAX_TEXTURE_IMAGE_UNITS: 16, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 16, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 32, MAX_RENDERBUFFER_SIZE: 16384, MAX_SAMPLES: 4,
  MAX_VERTEX_UNIFORM_VECTORS: 4096, MAX_FRAGMENT_UNIFORM_VECTORS: 1024, MAX_DRAW_BUFFERS: 8, MAX_COLOR_ATTACHMENTS: 8, MAX_VARYING_VECTORS: 30, MAX_VERTEX_ATTRIBS: 16, MAX_UNIFORM_BLOCK_SIZE: 65536, MAX_ARRAY_TEXTURE_LAYERS: 2048 };
/** Real values where PIXI or Foundry compare against their own copy of the enum. */
const ENUM = { FRAMEBUFFER_COMPLETE: 0x8CD5, NO_ERROR: 0, ACTIVE_ATTRIBUTES: 0x8B89, ACTIVE_UNIFORMS: 0x8B86, LINK_STATUS: 0x8B82, COMPILE_STATUS: 0x8B81, HIGH_FLOAT: 0x8DF2, VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30,
  VERSION: 0x1F02, SHADING_LANGUAGE_VERSION: 0x8B8C, VENDOR: 0x1F00, RENDERER: 0x1F01, VIEWPORT: 0x0BA2, SCISSOR_BOX: 0x0C10, UNPACK_ALIGNMENT: 0x0CF5,
  TEXTURE_2D: 0x0DE1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_2D_ARRAY: 0x8C1A, TEXTURE_3D: 0x806F, TEXTURE0: 0x84C0, COLOR_ATTACHMENT0: 0x8CE0, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
  RED: 0x1903, RG: 0x8227, RGB: 0x1907, RGBA: 0x1908, ALPHA: 0x1906, LUMINANCE: 0x1909, DEPTH_COMPONENT: 0x1902, DEPTH_STENCIL: 0x84F9, BYTE: 0x1400, UNSIGNED_BYTE: 0x1401, SHORT: 0x1402,
  UNSIGNED_SHORT: 0x1403, INT: 0x1404, UNSIGNED_INT: 0x1405, FLOAT: 0x1406, HALF_FLOAT: 0x140B, ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, UNIFORM_BUFFER: 0x8A11 };

globalThis.__makeGL = function makeGL(canvas) {
  const ids = new Map(), names = new Map();
  let next = 0x20000;
  const idOf = name => { if (!ids.has(name)) { const v = ENUM[name] ?? next++; ids.set(name, v); names.set(v, name); } return ids.get(name); };
  for (const k of [...Object.keys(ENUM), ...Object.keys(LIMITS)]) idOf(k);
  let made = 0;
  const thing = () => ({ gl: ++made });
  const own = Object.assign(Object.create(WebGL2RenderingContext.prototype), {
    canvas, drawingBufferWidth: canvas.width, drawingBufferHeight: canvas.height,
    getContextAttributes: () => ({ alpha: true, stencil: true, antialias: false, premultipliedAlpha: true }),
    isContextLost: () => false,
    getExtension: name => (name === "WEBGL_lose_context" ? { loseContext() {}, restoreContext() {} } : new Proxy({}, { get: (_t, k) => (typeof k === "string" && k === k.toUpperCase() ? idOf(k) : () => null) })),
    getSupportedExtensions: () => [],
    getParameter(p) {
      const name = names.get(p) ?? "";
      if (name in LIMITS) return LIMITS[name];
      if (name === "VERSION") return "WebGL 2.0";
      if (name === "SHADING_LANGUAGE_VERSION") return "WebGL GLSL ES 3.00";
      if (name === "VENDOR" || name === "RENDERER") return "table";
      if (name === "VIEWPORT" || name === "SCISSOR_BOX") return new Int32Array([0, 0, canvas.width, canvas.height]);
      return null;
    },
    getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
    getShaderParameter: () => true,
    getProgramParameter: (_p, what) => (what === ENUM.ACTIVE_ATTRIBUTES || what === ENUM.ACTIVE_UNIFORMS ? 0 : true),
    getShaderInfoLog: () => "", getProgramInfoLog: () => "", getShaderSource: () => "",
    getError: () => 0,
    checkFramebufferStatus: () => ENUM.FRAMEBUFFER_COMPLETE,
    getAttribLocation: () => 0, getUniformBlockIndex: () => 0,
    clientWaitSync: () => idOf("CONDITION_SATISFIED"), getSyncParameter: () => idOf("SIGNALED"),
    readPixels() {}, getBufferSubData() {},
  });
  const noop = () => undefined;
  return new Proxy(own, {
    get(t, k) {
      if (k in t || typeof k !== "string") return t[k];
      if (/^[A-Z0-9_]+$/.test(k)) return idOf(k);
      return t[k] = /^(create|fence|getUniformLocation)/.test(k) ? thing : noop;
    },
    has: () => true,
  });
};
