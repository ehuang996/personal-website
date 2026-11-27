/* ==========================================================================
   Jun Rui Huang — Minimal Site & Procedural 3D Transformer (Three.js)
   1. Live Los Angeles date & ticking clock (earvin.ca inspired)
   2. Monochrome light / dark theme toggle
   3. Keyboard shortcut ("/" -> email)
   4. Figure lightbox
   5. Progressive text generation (starts only after the model computes)
   6. Exploded 3D Transformer machine built in code (see section 6)
      - Scroll assembles the machine top-to-bottom
      - One orange compute pass runs through it, then the text on the left
        starts generating; afterwards it keeps sampling tokens autoregressively
   ========================================================================== */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const root = document.documentElement;
const prefersReduced =
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- 1. Live Los Angeles Clock ---------- */
const dateEl = document.getElementById("la-date");
const clockEl = document.getElementById("la-clock");

if (dateEl && clockEl && typeof Intl !== "undefined" && Intl.DateTimeFormat) {
  const dateFmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const timeFmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  const updateClock = () => {
    const now = new Date();
    dateEl.textContent = dateFmt.format(now);
    clockEl.textContent = timeFmt.format(now);
  };

  updateClock();
  window.setInterval(updateClock, 1000);
}

/* ---------- 2. Monochrome Theme Toggle ---------- */
function isDark() {
  const explicit = root.getAttribute("data-theme");
  if (explicit === "dark") return true;
  if (explicit === "light") return false;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

const themeListeners = [];
function notifyThemeChange() {
  const dark = isDark();
  themeListeners.forEach((fn) => fn(dark));
}

const toggleBtn = document.getElementById("theme-toggle");
if (toggleBtn) {
  toggleBtn.addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch (e) {}
    notifyThemeChange();
  });
}

if (window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", notifyThemeChange);
}

/* ---------- 3. "/" Shortcut to Email ---------- */
const emailLink = document.getElementById("footer-email");
if (emailLink) {
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable)) return;
    e.preventDefault();
    emailLink.click();
  });
}

/* ---------- 4. Figure Lightbox ---------- */
const lightbox = document.getElementById("lightbox");
if (lightbox) {
  const lbImg = lightbox.querySelector(".lightbox-img");
  const lbCap = lightbox.querySelector(".lightbox-caption");
  const lbClose = lightbox.querySelector(".lightbox-close");
  let lastTrigger = null;

  const openLightbox = (src, alt, caption, trigger) => {
    lastTrigger = trigger || null;
    lbImg.src = src;
    lbImg.alt = alt || "";
    lbCap.textContent = caption || alt || "";
    lightbox.classList.add("is-open");
    lightbox.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    if (lbClose) lbClose.focus();
  };

  const closeLightbox = () => {
    lightbox.classList.remove("is-open");
    lightbox.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (lastTrigger) lastTrigger.focus();
  };

  document.querySelectorAll("[data-lightbox-src]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openLightbox(
        btn.getAttribute("data-lightbox-src"),
        btn.getAttribute("data-lightbox-alt"),
        btn.getAttribute("data-lightbox-caption"),
        btn
      );
    });
  });

  if (lbClose) lbClose.addEventListener("click", closeLightbox);
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && lightbox.classList.contains("is-open")) closeLightbox();
  });
}

/* ==========================================================================
   5. Progressive Text Generation (Starts ONLY After 3D Model Fully Appears!)
      Page height grows strictly with generated text — zero blank scroll space.
   ========================================================================== */
const assembleCue = document.getElementById("assemble-cue");
const assembleLabel = document.getElementById("assemble-label");
const assembleFill = document.getElementById("assemble-fill");

let genBlocks = [];
let generationStarted = false;
let modelFullyRevealed = prefersReduced;

function tokenizeBlock(el) {
  const tokens = [];

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue;
      if (!text || !text.trim()) return;
      // Attach any leading/trailing whitespace onto tokens so display:none leaves zero stray gaps
      const parts = text.match(/(\s*[\u4e00-\u9fff]\s*|\s*[^\s\u4e00-\u9fff]+\s*)/g);
      if (!parts) return;
      const frag = document.createDocumentFragment();
      parts.forEach((part) => {
        const span = document.createElement("span");
        span.className = "gen-tok";
        span.textContent = part;

        // Collect all ancestor elements inside `el` so empty containers/links stay collapsed until reached
        const ancestors = [];
        let cur = node.parentElement;
        while (cur && cur !== el) {
          ancestors.push(cur);
          cur = cur.parentElement;
        }
        ancestors.forEach((anc) => anc.classList.add("gen-collapsed"));
        span._ancestors = ancestors;

        frag.appendChild(span);
        tokens.push(span);
      });
      node.parentNode.replaceChild(frag, node);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.classList.contains("sr-only")) return;
      Array.from(node.childNodes).forEach(walk);
    }
  }

  walk(el);
  el.classList.add("gen-collapsed");
  return { el, tokens };
}

if (!prefersReduced) {
  genBlocks = Array.from(document.querySelectorAll("[data-gen-block]")).map(tokenizeBlock);
} else if (assembleCue) {
  assembleCue.classList.add("is-hidden");
}

function revealAllImmediately() {
  if (assembleCue) assembleCue.classList.add("is-hidden");
  genBlocks.forEach((b) => {
    b.el.classList.remove("gen-collapsed");
    b.tokens.forEach((tok) => {
      if (tok._ancestors) tok._ancestors.forEach((a) => a.classList.remove("gen-collapsed"));
      tok.classList.add("is-shown");
    });
  });
}

function streamAllBlocksSequentially() {
  if (prefersReduced || genBlocks.length === 0) return;

  const caret = document.createElement("span");
  caret.className = "gen-caret";
  caret.setAttribute("aria-hidden", "true");

  let blockIdx = 0;
  let tokIdx = 0;

  function step() {
    if (blockIdx >= genBlocks.length) {
      if (caret.parentNode) caret.parentNode.removeChild(caret);
      return;
    }

    const blk = genBlocks[blockIdx];
    if (tokIdx === 0) {
      blk.el.classList.remove("gen-collapsed");
    }

    if (tokIdx >= blk.tokens.length) {
      blockIdx += 1;
      tokIdx = 0;
      window.setTimeout(step, 90);
      return;
    }

    const tok = blk.tokens[tokIdx];
    if (tok._ancestors) {
      tok._ancestors.forEach((anc) => anc.classList.remove("gen-collapsed"));
    }
    tok.classList.add("is-shown");
    if (tok.parentNode) {
      tok.parentNode.insertBefore(caret, tok.nextSibling);
    }

    tokIdx += 1;
    window.setTimeout(step, 14);
  }

  step();
}

/* ==========================================================================
   6. Procedural 3D Transformer (Three.js — no model file)

   A tiny character-level decoder-only Transformer drawn as a precision machine
   in exploded view, every stage threaded on the residual stream (the shaft):

     tokens     a carousel of keycaps; the lit key holds the newest character
     embed      a toothed flange, one tooth per embedding dimension
     attention  L1: a drum wrapped in the attention matrix, covers pulled off
                L2: eight head blocks around a hub
     mlp        L1: a stack of wide fins (the 4x expansion)
                L2: a swept-vane impeller
     softmax    a knurled dial with radial probability bars and a needle

   Rendered as cel-shaded CAD: flat tones, glints on chamfers that face the key
   light, and ink outlines from a normal/depth edge pass. Orange is reserved
   for the signal that runs down the shaft on every forward pass.
   ========================================================================== */
const canvas = document.getElementById("transformer-canvas");
if (canvas) {
  initTransformer3D(canvas);
}

function initTransformer3D(canvasEl) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: false, // the colour pass renders into its own multisampled target
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch (err) {
    // Graceful fallback if WebGL is unavailable
    revealAllImmediately();
    return;
  }

  const PR = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)); // supersample 1x screens
  renderer.setPixelRatio(PR);
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(17, 1, 1, 200);
  const rootGroup = new THREE.Group(); // sway + pointer parallax
  scene.add(rootGroup);
  const machine = new THREE.Group(); // local +Y is the residual stream, input on top
  machine.rotation.set(0.5, 0, -0.42, "ZYX"); // tip the top toward the viewer, then lean it right
  machine.position.set(0.3, -0.18, 0);
  rootGroup.add(machine);

  /* ---------- Palette (display colours; the toon shader picks one per band) ---------- */
  const PALETTES = {
    light: {
      body: [0xc6c3be, 0xdbd8d3, 0xece9e5], // shadow, base, lit
      deep: [0x8e8a85, 0xa29e98, 0xb6b2ac],
      glint: 0xffffff,
      line: 0x1a1918,
      sig: [0xe24a00, 0xff5500, 0xff7a3c],
      sigGlint: 0xffc2a0,
      glyph: 0x1a1918,
    },
    dark: {
      body: [0x2c2b2a, 0x3c3a38, 0x4f4c49],
      deep: [0x1c1b1a, 0x272625, 0x343230],
      glint: 0xe9a47e,
      line: 0x090909,
      sig: [0xc9460e, 0xff5f1a, 0xff8242],
      sigGlint: 0xffc7a5,
      glyph: 0xd6d1cb,
    },
  };

  /* ---------- Small math helpers ---------- */
  const TAU = Math.PI * 2;
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const smooth = (e0, e1, x) => {
    const t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };
  const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
  const easeInOut = (t) => {
    t = clamp01(t);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  // Quick attack, short hold, quick release
  const envelope = (t) => (t < 0 ? 0 : t < 0.08 ? t / 0.08 : 1 - smooth(0.42, 0.78, t));
  const randn = () => {
    const u = 1 - Math.random();
    const v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const softmax = (xs) => {
    const m = Math.max(...xs);
    const ex = xs.map((x) => Math.exp(x - m));
    const s = ex.reduce((a, b) => a + b, 0);
    return ex.map((e) => e / s);
  };
  const hash01 = (a, b) => {
    const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  /* ---------- Shared uniforms ---------- */
  const C = () => ({ value: new THREE.Color() });
  const U = {
    body: [C(), C(), C()],
    deep: [C(), C(), C()],
    glint: C(),
    sig: [C(), C(), C()],
    sigGlint: C(),
    glyph: C(),
    line: C(),
    light: { value: new THREE.Vector3(-0.52, 0.76, 0.4).normalize() }, // view space
    hiT: { value: 0.9 },
    depthBase: { value: 30 },
  };

  /* ---------- Shaders ---------- */
  // Shared vertex stage. aLift raises the top half of a part (bars grow without
  // stretching their chamfers); aGlow is a per-instance signal flag.
  const TOON_VERT = /* glsl */ `
    attribute float aGlow;
    attribute float aLift;
    varying vec3 vN;
    varying float vGlow;
    varying float vY;
    varying float vDepth;
    void main() {
      vec3 p = position;
      if (p.y > 0.0) p.y += aLift;
      vec3 n = normal;
      #ifdef USE_INSTANCING
        mat3 im = mat3(instanceMatrix);
        vec3 s2 = vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]));
        n = im * (n / s2);
        p = (instanceMatrix * vec4(p, 1.0)).xyz;
      #endif
      vN = normalize(normalMatrix * n);
      vGlow = aGlow;
      vY = p.y;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;

  // Four flat bands: shadow / base / lit, plus a glint on faces that look
  // straight at the key light (in practice: chamfers on the upper-left edges).
  const TOON_FRAG = /* glsl */ `
    uniform vec3 uS;
    uniform vec3 uB;
    uniform vec3 uL;
    uniform vec3 uHi;
    uniform vec3 uSigS;
    uniform vec3 uSigB;
    uniform vec3 uSigL;
    uniform vec3 uSigHi;
    uniform vec3 uLight;
    uniform float uHiT;
    uniform float uGlow;
    uniform float uBandY;
    uniform float uBandW;
    uniform float uClipY;
    varying vec3 vN;
    varying float vGlow;
    varying float vY;
    void main() {
      if (vY < uClipY) discard;
      float d = dot(normalize(vN), uLight);
      float g = max(uGlow, vGlow);
      if (uBandW > 0.0 && abs(vY - uBandY) < uBandW) g = 1.0;
      vec3 c;
      if (g > 0.5) c = d > uHiT ? uSigHi : d > 0.5 ? uSigL : d > 0.0 ? uSigB : uSigS;
      else c = d > uHiT ? uHi : d > 0.5 ? uL : d > 0.0 ? uB : uS;
      gl_FragColor = vec4(c, 1.0);
    }`;

  // View-space normal + depth for the outline pass
  const NORMAL_FRAG = /* glsl */ `
    uniform float uDepthBase;
    uniform float uClipY;
    varying vec3 vN;
    varying float vY;
    varying float vDepth;
    void main() {
      if (vY < uClipY) discard;
      gl_FragColor = vec4(normalize(vN), vDepth - uDepthBase);
    }`;

  const GLYPH_VERT = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  const GLYPH_FRAG = /* glsl */ `
    uniform sampler2D tAtlas;
    uniform vec2 uCell;
    uniform vec3 uInk;
    varying vec2 vUv;
    void main() {
      float a = texture2D(tAtlas, (uCell + vUv) / vec2(8.0, 4.0)).a;
      if (a < 0.02) discard;
      gl_FragColor = vec4(uInk, a);
    }`;

  // Outlines: silhouettes (coverage), creases (normals) and depth steps
  // (second difference, so tilted planes don't trip it).
  const POST_FRAG = /* glsl */ `
    uniform sampler2D tColor;
    uniform sampler2D tNormal;
    uniform vec2 uTexel;
    uniform vec3 uLine;
    varying vec2 vUv;
    vec4 S(float x, float y) { return texture2D(tNormal, vUv + vec2(x, y) * uTexel); }
    float occ(vec4 s) { return step(0.25, dot(s.xyz, s.xyz)); }
    float nE(vec4 a, vec4 b) {
      return smoothstep(0.08, 0.18, 1.0 - dot(normalize(a.xyz), normalize(b.xyz)));
    }
    float dE(vec4 a, vec4 c, vec4 b) { return smoothstep(0.03, 0.06, abs(a.w + b.w - 2.0 * c.w)); }
    void main() {
      vec4 c = S(0.0, 0.0);
      vec4 l = S(-1.0, 0.0);
      vec4 r = S(1.0, 0.0);
      vec4 u = S(0.0, 1.0);
      vec4 d = S(0.0, -1.0);
      float oc = occ(c);
      float on = occ(l) + occ(r) + occ(u) + occ(d);
      float e = 0.0;
      if (oc > 0.5) {
        if (on < 3.5) e = 1.0;
        else {
          e = max(max(nE(c, l), nE(c, r)), max(nE(c, u), nE(c, d)));
          e = max(e, max(dE(l, c, r), dE(u, c, d)));
        }
      } else if (on > 0.5) {
        e = 1.0;
      }
      vec4 col = texture2D(tColor, vUv);
      gl_FragColor = col * (1.0 - e) + vec4(uLine, 1.0) * e;
    }`;

  /* ---------- Render targets + composite ---------- */
  // The normal buffer is deliberately not multisampled: averaging normals across
  // a crease halves its angle and shallow chamfers would lose their lines.
  const outlines =
    renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  const colorRT = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  const normalRT = outlines ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) : null;
  const postMat = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: colorRT.texture },
      tNormal: { value: normalRT ? normalRT.texture : null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uLine: U.line,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: outlines
      ? POST_FRAG
      : /* glsl */ `uniform sampler2D tColor; varying vec2 vUv;
         void main() { gl_FragColor = texture2D(tColor, vUv); }`,
    depthTest: false,
    depthWrite: false,
  });
  const postScene = new THREE.Scene();
  {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const quad = new THREE.Mesh(tri, postMat);
    quad.frustumCulled = false;
    postScene.add(quad);
  }
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /* ---------- Geometry builders ---------- */
  function cleanLoop(pts) {
    const out = [];
    pts.forEach((p) => {
      const q = out[out.length - 1];
      if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p);
    });
    const a = out[0];
    const b = out[out.length - 1];
    if (out.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) out.pop();
    return out;
  }

  // Lathe with hard creases between profile edges (each edge gets its own flat
  // normal) and optional partial sweep with end caps. Profile: closed loop of
  // [r, y], counter-clockwise with r as the horizontal axis.
  function lathe(profile, opts = {}) {
    const pts = cleanLoop(profile);
    const maxR = Math.max(...pts.map((p) => p[0]));
    const segs = opts.segs || (maxR > 0.6 ? 128 : 64);
    const phi0 = opts.phi0 || 0;
    const phiLen = opts.phiLen || TAU;
    const full = phiLen >= TAU - 1e-6;
    const pos = [];
    const nor = [];
    const idx = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [r0, y0] = pts[i];
      const [r1, y1] = pts[(i + 1) % n];
      if (r0 < 1e-6 && r1 < 1e-6) continue;
      const dx = r1 - r0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      const nr = dy / len;
      const ny = -dx / len;
      const base = pos.length / 3;
      for (let s = 0; s <= segs; s++) {
        const phi = phi0 + (phiLen * s) / segs;
        const sn = Math.sin(phi);
        const cs = Math.cos(phi);
        pos.push(r0 * sn, y0, r0 * cs, r1 * sn, y1, r1 * cs);
        nor.push(nr * sn, ny, nr * cs, nr * sn, ny, nr * cs);
      }
      for (let s = 0; s < segs; s++) {
        const a = base + s * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    if (!full) {
      const tris = THREE.ShapeUtils.triangulateShape(
        pts.map(([r, y]) => new THREE.Vector2(r, y)),
        []
      );
      [
        [phi0, -1],
        [phi0 + phiLen, 1],
      ].forEach(([phi, sgn]) => {
        const sn = Math.sin(phi);
        const cs = Math.cos(phi);
        const base = pos.length / 3;
        pts.forEach(([r, y]) => {
          pos.push(r * sn, y, r * cs);
          nor.push(cs * sgn, 0, -sn * sgn);
        });
        tris.forEach(([a, b, c]) => {
          const A = pts[a];
          const B = pts[b];
          const Cc = pts[c];
          const s2 = (B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0]);
          if (s2 * sgn < 0) idx.push(base + a, base + b, base + c);
          else idx.push(base + a, base + c, base + b);
        });
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }

  // Rectangular ring section r0..r1 × y0..y1; co / ci chamfer the outer / inner corners
  const ringProfile = (r0, r1, y0, y1, co = 0, ci = 0) => [
    [r0 + ci, y0],
    [r1 - co, y0],
    [r1, y0 + co],
    [r1, y1 - co],
    [r1 - co, y1],
    [r0 + ci, y1],
    [r0, y1 - ci],
    [r0, y0 + ci],
  ];
  const ring = (r0, r1, y0, y1, co, ci, opts) => lathe(ringProfile(r0, r1, y0, y1, co, ci), opts);

  // Box with every edge chamfered: x = width (tangential), y = height (axis),
  // z = depth (radial). Flat normals, so each chamfer is its own facet.
  function chamferBox(w, h, d, c) {
    const x = w / 2;
    const y = h / 2;
    const s = new THREE.Shape();
    s.moveTo(-x + c, -y);
    s.lineTo(x - c, -y);
    s.lineTo(x, -y + c);
    s.lineTo(x, y - c);
    s.lineTo(x - c, y);
    s.lineTo(-x + c, y);
    s.lineTo(-x, y - c);
    s.lineTo(-x, -y + c);
    const depth = Math.max(1e-4, d - 2 * c);
    const g = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: c,
      bevelSize: c,
      bevelOffset: -c,
      bevelSegments: 1,
      curveSegments: 1,
    });
    g.translate(0, 0, -depth / 2);
    g.deleteAttribute("uv");
    return g;
  }

  const _o = new THREE.Object3D();
  // Transform placing local +Z radially outward at angle phi
  function radial(r, phi, y, yaw = 0) {
    _o.position.set(r * Math.sin(phi), y, r * Math.cos(phi));
    _o.rotation.set(0, phi + yaw, 0);
    _o.scale.set(1, 1, 1);
    _o.updateMatrix();
    return _o.matrix.clone();
  }
  const lift = (y) => new THREE.Matrix4().makeTranslation(0, y, 0);

  /* ---------- Materials + parts ---------- */
  const passMeshes = []; // swapped between the normal and colour passes

  function withDefaults(m) {
    m.defaultAttributeValues = { ...m.defaultAttributeValues, aGlow: [0], aLift: [0] };
    return m;
  }
  function toonMat(part, tone) {
    const ramp = tone === "deep" ? U.deep : U.body;
    return withDefaults(
      new THREE.ShaderMaterial({
        uniforms: {
          uS: ramp[0],
          uB: ramp[1],
          uL: ramp[2],
          uHi: U.glint,
          uSigS: U.sig[0],
          uSigB: U.sig[1],
          uSigL: U.sig[2],
          uSigHi: U.sigGlint,
          uLight: U.light,
          uHiT: U.hiT,
          uGlow: { value: tone === "signal" ? 1 : 0 },
          uBandY: { value: 0 },
          uBandW: { value: 0 },
          uClipY: part.uClip,
        },
        vertexShader: TOON_VERT,
        fragmentShader: TOON_FRAG,
      })
    );
  }
  function normalMat(part) {
    return withDefaults(
      new THREE.ShaderMaterial({
        uniforms: { uDepthBase: U.depthBase, uClipY: part.uClip },
        vertexShader: TOON_VERT,
        fragmentShader: NORMAL_FRAG,
      })
    );
  }

  const frameEl = canvasEl.parentElement;
  const labelLayer = document.createElement("div");
  labelLayer.className = "tf-labels";
  labelLayer.setAttribute("aria-hidden", "true");
  frameEl.appendChild(labelLayer);
  function makeLabel(text, tag) {
    const el = document.createElement("span");
    el.className = "tf-label";
    el.textContent = text;
    if (tag) {
      const t = document.createElement("span");
      t.className = "tf-label-tag";
      t.textContent = tag;
      el.appendChild(t);
    }
    labelLayer.appendChild(el);
    return el;
  }

  const parts = [];
  function addPart(key, y, revealStart, opts = {}) {
    const anchor = new THREE.Group(); // slides in during assembly
    anchor.position.y = y;
    machine.add(anchor);
    const body = new THREE.Group(); // spins
    const fixed = new THREE.Group(); // covers etc. that don't spin
    anchor.add(body, fixed);
    const part = {
      key,
      y,
      anchor,
      body,
      fixed,
      revealStart,
      revealEnd: revealStart + 0.24,
      uClip: { value: -1e5 },
      mats: {},
      alpha: 1,
      glow: 0,
      actAt: null,
      fired: false,
      top: opts.top ?? 0.5,
      labelR: opts.labelR ?? 1.1,
      spin: opts.spin ?? 0,
      kick: opts.kick ?? 0,
      spinVel: 0,
      angle: opts.angle ?? 0,
      panels: [],
      label: opts.label ? makeLabel(opts.label, opts.tag) : null,
      labelOn: false,
      tick: null,
      onActivate: null,
    };
    part.nMat = normalMat(part);
    part.mat = (tone) => part.mats[tone] || (part.mats[tone] = toonMat(part, tone));
    parts.push(part);
    return part;
  }

  function addMesh(part, parent, geo, tone = "body") {
    const m = new THREE.Mesh(geo, part.mat(tone));
    m.frustumCulled = false;
    parent.add(m);
    passMeshes.push({ mesh: m, cMat: m.material, nMat: part.nMat, colorOnly: false });
    return m;
  }

  function addInstanced(part, parent, geo, tone, matrices, opts = {}) {
    const g = geo.clone();
    const n = matrices.length;
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    glow.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aGlow", glow);
    let lifts = null;
    if (opts.lift) {
      lifts = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      lifts.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("aLift", lifts);
    }
    const mesh = new THREE.InstancedMesh(g, part.mat(tone), n);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    parent.add(mesh);
    passMeshes.push({ mesh, cMat: mesh.material, nMat: part.nMat, colorOnly: false });
    return { mesh, glow, lifts, n };
  }

  // Curved cover pulled off a drum: shell + raised rib + indicator lamp
  function addPanel(part, phiC, span, r0, r1, h, out, y = 0) {
    const g = new THREE.Group();
    const phi0 = phiC - span / 2;
    addMesh(part, g, ring(r0, r1, -h / 2, h / 2, 0.024, 0.012, { segs: 64, phi0, phiLen: span }));
    addMesh(
      part,
      g,
      ring(r1 - 0.004, r1 + 0.024, -0.032, 0.032, 0.01, 0, { segs: 48, phi0: phi0 + 0.16, phiLen: span - 0.32 }),
      "deep"
    );
    addMesh(
      part,
      g,
      ring(r1 - 0.004, r1 + 0.016, h / 2 - 0.13, h / 2 - 0.075, 0.006, 0, {
        segs: 12,
        phi0: phiC - 0.2,
        phiLen: 0.4,
      }),
      "lamp"
    );
    part.fixed.add(g);
    part.panels.push({ g, dir: new THREE.Vector3(Math.sin(phiC), 0, Math.cos(phiC)), out, y });
    return g;
  }

  /* ----- Residual stream: the shaft every stage is threaded on ----- */
  const SHAFT_TOP = 5.2;
  const SHAFT_BOT = -4.75;
  const shaft = addPart("shaft", 0, -1);
  addMesh(shaft, shaft.body, ring(0, 0.055, SHAFT_BOT, SHAFT_TOP, 0.02, 0, { segs: 32 }), "deep");
  addMesh(shaft, shaft.body, ring(0.05, 0.088, SHAFT_TOP - 0.14, SHAFT_TOP - 0.07, 0.014, 0, { segs: 40 }), "body");
  const shaftU = shaft.mats.deep.uniforms;

  /* ----- 0 · Tokens: a carousel of keycaps ----- */
  const GLYPHS = "abcdefghijklmnopqrstuvwxyz ";
  const PHRASE = "attention is all you need ";
  const KEYS = 8;
  let phrasePos = 0;
  const peekChar = () => PHRASE[phrasePos % PHRASE.length];
  const nextChar = () => PHRASE[phrasePos++ % PHRASE.length];

  const tok = addPart("tokens", 4.6, -0.12, { label: "tokens", top: 0.22, labelR: 1.04 });
  addMesh(tok, tok.body, ring(0.13, 1.0, -0.09, 0.05, 0.035, 0.015));
  addMesh(tok, tok.body, ring(0.13, 0.33, 0.05, 0.2, 0.03, 0.012), "deep");
  addMesh(tok, tok.body, ring(0.13, 0.44, -0.17, -0.09, 0.02, 0.01), "deep");
  addInstanced(
    tok,
    tok.body,
    chamferBox(0.03, 0.02, 0.08, 0.008),
    "deep",
    range(24).map((i) => radial(0.92, ((i + 0.5) / 24) * TAU, 0.06))
  );
  const KEY_R = 0.64;
  const KEY_H = 0.17;
  const keys = addInstanced(
    tok,
    tok.body,
    chamferBox(0.34, KEY_H, 0.3, 0.035),
    "body",
    range(KEYS).map((i) => radial(KEY_R, (i / KEYS) * TAU, 0.05 + KEY_H / 2))
  );

  // Letter decals on the keycaps (colour pass only, no outlines)
  const atlasCanvas = document.createElement("canvas");
  atlasCanvas.width = 8 * 128;
  atlasCanvas.height = 4 * 128;
  const atlasTex = new THREE.CanvasTexture(atlasCanvas);
  atlasTex.anisotropy = 4;
  function drawAtlas() {
    const g = atlasCanvas.getContext("2d");
    g.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `500 96px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
    [...GLYPHS].forEach((ch, i) => {
      g.fillText(ch, (i % 8) * 128 + 64, Math.floor(i / 8) * 128 + 66);
    });
    atlasTex.needsUpdate = true;
  }
  drawAtlas();
  if (document.fonts && document.fonts.load) {
    document.fonts.load(`500 64px "IBM Plex Mono"`).then(drawAtlas, () => {});
  }
  const glyphGeo = new THREE.PlaneGeometry(0.27, 0.27).rotateX(-Math.PI / 2);
  const keyGlyphs = range(KEYS).map((i) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { tAtlas: { value: atlasTex }, uCell: { value: new THREE.Vector2() }, uInk: U.glyph },
      vertexShader: GLYPH_VERT,
      fragmentShader: GLYPH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(glyphGeo, m);
    mesh.applyMatrix4(radial(KEY_R, (i / KEYS) * TAU, 0.05 + KEY_H + 0.002));
    mesh.frustumCulled = false;
    tok.body.add(mesh);
    passMeshes.push({ mesh, cMat: m, nMat: null, colorOnly: true });
    return m;
  });
  function setKeyChar(i, ch) {
    const g = Math.max(0, GLYPHS.indexOf(ch));
    keyGlyphs[i].uniforms.uCell.value.set(g % 8, 3 - Math.floor(g / 8));
  }
  let curKey = KEYS - 1;
  for (let j = 0; j < KEYS; j++) setKeyChar((curKey - j + KEYS) % KEYS, PHRASE[KEYS - 1 - j]);
  phrasePos = KEYS;
  let carouselTarget = (-curKey / KEYS) * TAU; // the newest key faces the viewer
  tok.angle = carouselTarget;
  function advanceToken() {
    curKey = (curKey + 1) % KEYS;
    setKeyChar(curKey, nextChar());
    carouselTarget -= TAU / KEYS;
  }
  tok.tick = (dt) => {
    tok.angle += (carouselTarget - tok.angle) * Math.min(1, dt * 6);
    for (let i = 0; i < KEYS; i++) keys.glow.array[i] = i === curKey ? 1 : 0;
    keys.glow.needsUpdate = true;
  };

  /* ----- 1 · Embedding: toothed flange, one tooth per dimension ----- */
  const emb = addPart("embed", 3.42, 0.14, { label: "embed", top: 0.5, labelR: 1.24, spin: 0.05, kick: 0.9 });
  addMesh(
    emb,
    emb.body,
    lathe([
      [0.13, -0.07],
      [1.1, -0.07],
      [1.14, -0.03],
      [1.14, 0.04],
      [1.1, 0.08],
      [0.6, 0.08],
      [0.56, 0.12],
      [0.56, 0.24],
      [0.52, 0.28],
      [0.2, 0.28],
      [0.16, 0.24],
      [0.13, 0.24],
    ])
  );
  addMesh(emb, emb.body, ring(0.7, 0.745, 0.08, 0.096, 0.007, 0.007), "lamp");
  const TEETH = 48;
  const teeth = addInstanced(
    emb,
    emb.body,
    chamferBox(0.078, 0.11, 0.1, 0.016),
    "body",
    range(TEETH).map((i) => radial(1.17, (i / TEETH) * TAU, 0.005))
  );
  const boltAt = (k) => TAU / 8 + (k * TAU) / 4;
  addInstanced(
    emb,
    emb.body,
    ring(0.036, 0.08, 0.08, 0.102, 0.008, 0.006, { segs: 40 }),
    "deep",
    range(4).map((k) => radial(0.86, boltAt(k), 0))
  );
  addInstanced(
    emb,
    emb.body,
    mergeGeometries([
      ring(0, 0.07, 0, 0.062, 0.022, 0, { segs: 40 }),
      ring(0, 0.028, -0.28, 0, 0.01, 0, { segs: 24 }),
    ]),
    "deep",
    range(4).map((k) => radial(0.86, boltAt(k), 0.45))
  );
  const teethOn = new Uint8Array(TEETH);
  let tokenCount = 0;
  emb.onActivate = () => {
    for (let i = 0; i < TEETH; i++) teethOn[i] = hash01(i, tokenCount * 7.13) > 0.6 ? 1 : 0;
  };
  emb.tick = (dt, age) => {
    for (let i = 0; i < TEETH; i++) {
      const t = age === null ? -1 : age - (i / TEETH) * 0.55;
      teeth.glow.array[i] = teethOn[i] && t > 0 && t < 0.42 ? 1 : 0;
    }
    teeth.glow.needsUpdate = true;
  };

  /* ----- 2 · Attention L1: a drum wrapped in the attention matrix ----- */
  const at1 = addPart("attn1", 1.95, 0.27, {
    label: "attention",
    tag: "L1",
    top: 0.46,
    labelR: 1.08,
    spin: -0.045,
    kick: -0.7,
  });
  addMesh(
    at1,
    at1.body,
    lathe([
      [0.13, -0.46],
      [0.84, -0.46],
      [0.87, -0.43],
      [0.87, -0.37],
      [0.84, -0.34],
      [0.74, -0.34],
      [0.74, 0.34],
      [0.84, 0.34],
      [0.87, 0.37],
      [0.87, 0.43],
      [0.84, 0.46],
      [0.52, 0.46],
      [0.49, 0.43],
      [0.3, 0.43],
      [0.27, 0.46],
      [0.16, 0.46],
      [0.13, 0.43],
    ])
  );
  addMesh(at1, at1.body, ring(0.31, 0.48, 0.43, 0.445, 0.006, 0.006, { segs: 96 }), "lamp");
  const ROWS = 5;
  const COLS = 30;
  const tiles = addInstanced(
    at1,
    at1.body,
    chamferBox(0.118, 0.094, 0.036, 0.01),
    "body",
    range(ROWS * COLS).map((i) => radial(0.758, ((i % COLS) / COLS) * TAU, (Math.floor(i / COLS) - 2) * 0.12))
  );
  addMesh(at1, at1.fixed, ring(0.3, 0.62, 0.7, 0.75, 0.014, 0.008), "deep"); // norm washer
  addPanel(at1, 2.35, 1.6, 1.0, 1.07, 0.8, 0.56);
  addPanel(at1, 1.25, 1.75, 1.0, 1.07, 0.8, 0.5);
  const tileOn = new Uint8Array(ROWS * COLS);
  at1.onActivate = () => {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const stripe = (c + r * 4 + tokenCount * 3) % 9 === 0;
        tileOn[r * COLS + c] = stripe || hash01(r * 37 + c, tokenCount * 3.7) > 0.84 ? 1 : 0;
      }
    }
  };
  at1.tick = (dt, age) => {
    for (let i = 0; i < ROWS * COLS; i++) {
      const t = age === null ? -1 : age - ((i % COLS) / COLS) * 0.5 - Math.floor(i / COLS) * 0.03;
      tiles.glow.array[i] = tileOn[i] && t > 0 && t < 0.5 ? 1 : 0;
    }
    tiles.glow.needsUpdate = true;
  };

  /* ----- 3 · MLP L1: a stack of wide fins (the 4x expansion) ----- */
  const ml1 = addPart("mlp1", 0.45, 0.4, { label: "mlp", tag: "L1", top: 0.56, labelR: 1.14, spin: 0.03 });
  addMesh(ml1, ml1.body, ring(0.14, 0.33, -0.46, 0.46, 0, 0), "deep"); // capped by the collars
  addMesh(ml1, ml1.body, ring(0.13, 0.62, 0.46, 0.56, 0.03, 0.01));
  addMesh(ml1, ml1.body, ring(0.13, 0.62, -0.56, -0.46, 0.03, 0.01));
  const FINS = 10;
  const fins = addInstanced(
    ml1,
    ml1.body,
    ring(0.33, 1.04, -0.014, 0.014, 0.011, 0),
    "body",
    range(FINS).map((j) => lift(0.3825 - j * 0.085))
  );
  addInstanced(
    ml1,
    ml1.body,
    ring(0, 0.022, -0.46, 0.46, 0.006, 0, { segs: 20 }),
    "deep",
    range(3).map((k) => radial(0.92, (k * TAU) / 3 + 0.4, 0))
  );
  const finOn = new Uint8Array(FINS);
  ml1.onActivate = () => {
    for (let j = 0; j < FINS; j++) finOn[j] = hash01(j, tokenCount * 1.7) > 0.25 ? 1 : 0;
  };
  ml1.tick = (dt, age) => {
    for (let j = 0; j < FINS; j++) {
      const t = age === null ? -1 : age - j * 0.045;
      fins.glow.array[j] = finOn[j] && t > 0 && t < 0.3 ? 1 : 0;
    }
    fins.glow.needsUpdate = true;
  };

  /* ----- 4 · Attention L2: eight head blocks around a hub ----- */
  const at2 = addPart("attn2", -1.05, 0.53, {
    label: "attention",
    tag: "L2",
    top: 0.35,
    labelR: 1.0,
    spin: 0.07,
    kick: 0.8,
  });
  addMesh(
    at2,
    at2.body,
    lathe([
      [0.13, -0.34],
      [0.4, -0.34],
      [0.43, -0.31],
      [0.43, 0.25],
      [0.5, 0.25],
      [0.53, 0.28],
      [0.53, 0.32],
      [0.5, 0.35],
      [0.16, 0.35],
      [0.13, 0.32],
    ])
  );
  addMesh(at2, at2.body, ring(0.2, 0.42, 0.35, 0.364, 0.006, 0.006, { segs: 96 }), "lamp");
  addMesh(at2, at2.body, ring(0.43, 0.98, -0.37, -0.31, 0.02, 0.01), "deep");
  const HEADS = 8;
  const HEAD_R = 0.77;
  const headY = -0.04;
  const heads = addInstanced(at2, at2.body, chamferBox(0.3, 0.5, 0.3, 0.035), "body", range(HEADS).map(() => lift(0)));
  const headSlots = addInstanced(at2, at2.body, chamferBox(0.07, 0.3, 0.03, 0.008), "deep", range(HEADS).map(() => lift(0)));
  const headPins = addInstanced(at2, at2.body, ring(0, 0.032, 0, 0.07, 0.01, 0, { segs: 24 }), "deep", range(HEADS).map(() => lift(0)));
  const headOn = new Uint8Array(HEADS);
  function placeHeads(pump) {
    for (let i = 0; i < HEADS; i++) {
      const phi = (i / HEADS) * TAU;
      const r = HEAD_R + (headOn[i] ? pump : 0);
      heads.mesh.setMatrixAt(i, radial(r, phi, headY));
      headSlots.mesh.setMatrixAt(i, radial(r + 0.158, phi, headY));
      headPins.mesh.setMatrixAt(i, radial(r, phi, headY + 0.25));
    }
    heads.mesh.instanceMatrix.needsUpdate = true;
    headSlots.mesh.instanceMatrix.needsUpdate = true;
    headPins.mesh.instanceMatrix.needsUpdate = true;
  }
  placeHeads(0);
  at2.onActivate = () => {
    let count = 0;
    for (let i = 0; i < HEADS; i++) {
      headOn[i] = hash01(i, tokenCount * 5.3) > 0.55 ? 1 : 0;
      count += headOn[i];
    }
    if (count < 2) {
      headOn[tokenCount % HEADS] = 1;
      headOn[(tokenCount + 3) % HEADS] = 1;
    }
  };
  at2.tick = (dt, age) => {
    const env = age === null ? 0 : envelope(age);
    placeHeads(env * 0.07);
    for (let i = 0; i < HEADS; i++) heads.glow.array[i] = headOn[i] && age !== null && age > 0.04 && age < 0.75 ? 1 : 0;
    heads.glow.needsUpdate = true;
  };

  /* ----- 5 · MLP L2: a swept-vane impeller ----- */
  const ml2 = addPart("mlp2", -2.52, 0.66, {
    label: "mlp",
    tag: "L2",
    top: 0.47,
    labelR: 1.1,
    spin: 0.22,
    kick: 6,
  });
  addMesh(ml2, ml2.body, ring(0.13, 1.05, -0.5, -0.42, 0.025, 0.01));
  addMesh(ml2, ml2.body, ring(0.13, 0.29, -0.42, 0.47, 0.02, 0.01), "deep");
  addMesh(ml2, ml2.body, ring(0.84, 1.05, 0.4, 0.47, 0.022, 0.012));
  const VANES = 16;
  const vanes = addInstanced(
    ml2,
    ml2.body,
    chamferBox(0.036, 0.8, 0.6, 0.012),
    "body",
    range(VANES).map((i) => radial(0.6, (i / VANES) * TAU, 0, 0.4))
  );
  addPanel(ml2, 1.75, 1.6, 1.2, 1.27, 0.86, 0.42);
  const vaneOn = new Uint8Array(VANES);
  ml2.onActivate = () => {
    for (let i = 0; i < VANES; i++) vaneOn[i] = hash01(i, tokenCount * 2.9) > 0.3 ? 1 : 0;
  };
  ml2.tick = (dt, age) => {
    for (let i = 0; i < VANES; i++) {
      const t = age === null ? -1 : age - (i / VANES) * 0.45;
      vanes.glow.array[i] = vaneOn[i] && t > 0 && t < 0.32 ? 1 : 0;
    }
    vanes.glow.needsUpdate = true;
  };

  /* ----- 6 · Softmax: knurled dial, radial probability bars, needle ----- */
  const VOCAB = GLYPHS.length;
  const GAUGE = 4.4; // the vocabulary spans a ~250° arc that faces the viewer
  const barAngle = (k) => -GAUGE / 2 + (k / (VOCAB - 1)) * GAUGE;
  const out = addPart("softmax", -4.3, 0.78, { label: "softmax", top: 0.24, labelR: 1.28 });
  addMesh(
    out,
    out.body,
    lathe([
      [0.13, -0.26],
      [1.14, -0.26],
      [1.2, -0.2],
      [1.2, 0.11],
      [1.15, 0.16],
      [1.0, 0.16],
      [0.97, 0.13],
      [0.97, 0.06],
      [0.3, 0.06],
      [0.27, 0.09],
      [0.27, 0.13],
      [0.24, 0.16],
      [0.16, 0.16],
      [0.13, 0.13],
    ])
  );
  addInstanced(
    out,
    out.body,
    chamferBox(0.055, 0.25, 0.04, 0.012),
    "body",
    range(60).map((i) => radial(1.218, (i / 60) * TAU, -0.05))
  );
  addInstanced(
    out,
    out.body,
    chamferBox(0.016, 0.014, 0.06, 0.004),
    "deep",
    range(VOCAB).map((k) => radial(1.075, barAngle(k), 0.167))
  );
  const bars = addInstanced(
    out,
    out.body,
    chamferBox(0.074, 0.04, 0.22, 0.012),
    "body",
    range(VOCAB).map((k) => radial(0.69, barAngle(k), 0.08)),
    { lift: true }
  );
  const needle = new THREE.Group();
  needle.position.y = 0.092;
  out.body.add(needle);
  addMesh(out, needle, chamferBox(0.05, 0.03, 0.44, 0.01).translate(0, 0, 0.27), "signal");
  addMesh(out, out.body, ring(0, 0.12, 0.16, 0.25, 0.035, 0, { segs: 48 }), "deep");
  addMesh(out, out.fixed, ring(0.3, 0.7, 0.6, 0.65, 0.014, 0.008), "deep"); // final norm washer
  const barTarget = new Float32Array(VOCAB);
  let winner = 0;
  let winnerLit = false;
  let needleAngle = 0;
  let needleTarget = 0;
  function sampleOutput(win) {
    winner = win;
    const p = softmax(range(VOCAB).map((k) => randn() * 0.8 + (k === win ? 3.4 : 0)));
    for (let k = 0; k < VOCAB; k++) barTarget[k] = 0.015 + Math.pow(p[k], 0.65) * 0.36;
    needleTarget = barAngle(win);
  }
  sampleOutput(Math.max(0, GLYPHS.indexOf(PHRASE[KEYS - 1])));
  needleAngle = needleTarget;
  out.onActivate = () => {
    sampleOutput(Math.max(0, GLYPHS.indexOf(peekChar())));
    winnerLit = true;
  };
  out.tick = (dt, age) => {
    const k = Math.min(1, dt * 7);
    for (let i = 0; i < VOCAB; i++) {
      bars.lifts.array[i] += (barTarget[i] - bars.lifts.array[i]) * k;
      bars.glow.array[i] = winnerLit && i === winner && age !== null && age > 0.2 ? 1 : 0;
    }
    bars.lifts.needsUpdate = true;
    bars.glow.needsUpdate = true;
    needleAngle += (needleTarget - needleAngle) * Math.min(1, dt * 5);
    needle.rotation.y = needleAngle;
  };

  /* ---------- Theme ---------- */
  function applyTheme(dark) {
    const P = dark ? PALETTES.dark : PALETTES.light;
    const set = (u, hex) => u.value.setHex(hex, THREE.LinearSRGBColorSpace); // raw display values
    P.body.forEach((h, i) => set(U.body[i], h));
    P.deep.forEach((h, i) => set(U.deep[i], h));
    P.sig.forEach((h, i) => set(U.sig[i], h));
    set(U.glint, P.glint);
    set(U.sigGlint, P.sigGlint);
    set(U.glyph, P.glyph);
    set(U.line, P.line);
    requestStaticRender();
  }
  themeListeners.push(applyTheme);

  /* ---------- Scroll-driven assembly + compute-then-generate ---------- */
  let targetReveal = prefersReduced ? 1.0 : 0.16;
  let reveal = prefersReduced ? 1.0 : 0.16;
  let assemblyLocked = prefersReduced;

  function setAssembleProgress(nextVal) {
    if (assemblyLocked) return;
    targetReveal = Math.max(0.16, Math.min(1.0, nextVal));
    if (assembleFill) assembleFill.style.width = `${Math.round(targetReveal * 100)}%`;

    if (targetReveal >= 0.995) {
      assemblyLocked = true;
      targetReveal = 1.0;
      if (assembleLabel) assembleLabel.textContent = "Computing output…";
      window.setTimeout(() => {
        if (!generationStarted) {
          reveal = 1.0;
          triggerFinalComputeAndGenerate();
        }
      }, 320);
    }
  }

  // While the Transformer is still assembling, scrolling (wheel / touch / arrows)
  // builds the model top-to-bottom instead of scrolling into empty space.
  window.addEventListener(
    "wheel",
    (e) => {
      if (assemblyLocked) return;
      e.preventDefault();
      const delta = e.deltaMode === 1 ? e.deltaY * 28 : e.deltaY;
      setAssembleProgress(targetReveal + delta / 820);
    },
    { passive: false }
  );

  let touchStartY = null;
  window.addEventListener(
    "touchstart",
    (e) => {
      if (assemblyLocked || !e.touches || !e.touches.length) return;
      touchStartY = e.touches[0].clientY;
    },
    { passive: true }
  );

  window.addEventListener(
    "touchmove",
    (e) => {
      if (assemblyLocked || touchStartY === null || !e.touches || !e.touches.length) return;
      const cy = e.touches[0].clientY;
      const dy = touchStartY - cy;
      touchStartY = cy;
      if (Math.abs(dy) > 1) {
        e.preventDefault();
        setAssembleProgress(targetReveal + dy / 420);
      }
    },
    { passive: false }
  );

  window.addEventListener("keydown", (e) => {
    if (assemblyLocked) return;
    if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") {
      e.preventDefault();
      setAssembleProgress(targetReveal + (e.key === "ArrowDown" ? 0.14 : 0.28));
    } else if (e.key === "ArrowUp" || e.key === "PageUp") {
      e.preventDefault();
      setAssembleProgress(targetReveal - 0.14);
    }
  });

  /* ---------- Generation cycle: pulse -> sample -> advance carousel -> rest ---------- */
  const DUR = { pulse: 2.2, sample: 0.7, advance: 0.8, rest: 0.6 };
  let phase = "idle";
  let phaseT = 0;
  let clock = 0;
  let onPulseDone = null;

  function startPulse() {
    phase = "pulse";
    phaseT = 0;
    tokenCount += 1;
    parts.forEach((p) => (p.fired = false));
  }

  function activate(p) {
    p.actAt = clock;
    p.fired = true;
    p.spinVel += p.kick;
    if (p.onActivate) p.onActivate();
  }

  function triggerFinalComputeAndGenerate() {
    if (generationStarted) return;
    generationStarted = true;
    modelFullyRevealed = true;
    let done = false;
    onPulseDone = () => {
      if (done) return;
      done = true;
      if (assembleCue) assembleCue.classList.add("is-hidden");
      streamAllBlocksSequentially();
    };
    startPulse();
    // Safety net if frames stall (e.g. background tab)
    window.setTimeout(() => onPulseDone && onPulseDone(), Math.round(DUR.pulse * 1000) + 900);
  }

  function stepCycle(dt) {
    if (phase === "idle") return;
    phaseT += dt;
    if (phase === "pulse") {
      const headY = SHAFT_TOP + (SHAFT_BOT - SHAFT_TOP) * easeInOut(phaseT / DUR.pulse);
      shaftU.uBandY.value = headY;
      shaftU.uBandW.value = 0.14;
      parts.forEach((p) => {
        if (p.label && !p.fired && headY <= p.y + p.top) activate(p);
      });
      if (phaseT >= DUR.pulse) {
        phase = "sample";
        phaseT = 0;
        shaftU.uBandW.value = 0;
        if (onPulseDone) {
          const cb = onPulseDone;
          onPulseDone = null;
          cb();
        }
      }
    } else if (phase === "sample") {
      if (phaseT >= DUR.sample) {
        phase = "advance";
        phaseT = 0;
        advanceToken();
      }
    } else if (phase === "advance") {
      if (phaseT >= DUR.advance) {
        phase = "rest";
        phaseT = 0;
        winnerLit = false;
      }
    } else if (phase === "rest") {
      if (phaseT >= DUR.rest) startPulse();
    }
  }

  /* ---------- Pointer parallax & click ---------- */
  let pointerX = 0;
  let pointerY = 0;
  window.addEventListener("pointermove", (e) => {
    pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
  });

  canvasEl.addEventListener("click", () => {
    if (!assemblyLocked) setAssembleProgress(1.0);
    else if (phase === "rest") startPulse();
  });

  if (assembleCue) {
    assembleCue.style.cursor = "pointer";
    assembleCue.addEventListener("click", () => {
      if (!assemblyLocked) setAssembleProgress(1.0);
    });
  }

  /* ---------- Camera fit ---------- */
  let viewW = 1;
  let viewH = 1;
  function handleResize() {
    const rect = canvasEl.getBoundingClientRect();
    viewW = Math.max(260, rect.width);
    viewH = Math.max(320, rect.height);
    const aspect = viewW / viewH;
    camera.aspect = aspect;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const phone = viewW < 420;
    const halfW = phone ? 3.8 : 3.3; // phones need extra room for the label column
    const shiftX = phone ? 0.45 : 0; // ...and the machine nudged right
    const dist = Math.max(4.9 / t, halfW / (t * aspect));
    camera.position.set(-shiftX, 0, dist);
    camera.lookAt(-shiftX, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(); // labels project before the first render
    U.depthBase.value = dist;
    renderer.setSize(viewW, viewH, false);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    colorRT.setSize(size.x, size.y);
    if (normalRT) normalRT.setSize(size.x, size.y);
    postMat.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
    requestStaticRender();
  }

  /* ---------- Frame update ---------- */
  const _c = new THREE.Vector3();
  const _ax = new THREE.Vector3();
  const _rt = new THREE.Vector3();
  const SLIDE = new THREE.Vector3(1, 0, 0); // parts arrive from the right
  function placeLabel(p) {
    const el = p.label;
    p.anchor.getWorldPosition(_c);
    _ax.set(0, 1, 0).transformDirection(machine.matrixWorld);
    _rt.setFromMatrixColumn(camera.matrixWorld, 0);
    _rt.addScaledVector(_ax, -_rt.dot(_ax)).normalize();
    _c.addScaledVector(_rt, -p.labelR).project(camera);
    const x = (_c.x * 0.5 + 0.5) * viewW;
    const y = (-_c.y * 0.5 + 0.5) * viewH;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-100%, -50%)`;
    el.style.opacity = smooth(0.55, 1, p.alpha).toFixed(3);
    const active = p.glow > 0.5;
    if (active !== p.labelOn) {
      p.labelOn = active;
      el.classList.toggle("is-active", active);
    }
  }

  function update(dt, elapsed) {
    reveal += (targetReveal - reveal) * Math.min(1, dt * (assemblyLocked ? 11 : 8));
    if (assemblyLocked && reveal > 0.97) {
      reveal = 1;
      if (!generationStarted && !prefersReduced) triggerFinalComputeAndGenerate();
    }
    clock += dt;
    if (!prefersReduced) stepCycle(dt);

    // Sway + parallax
    const rotY = prefersReduced ? 0 : Math.sin(elapsed * 0.3) * 0.05 + pointerX * 0.08;
    const rotX = prefersReduced ? 0 : pointerY * 0.03;
    rootGroup.rotation.y += (rotY - rootGroup.rotation.y) * Math.min(1, dt * 3);
    rootGroup.rotation.x += (rotX - rootGroup.rotation.x) * Math.min(1, dt * 3);

    // Residual stream draws downward as the model assembles
    shaft.uClip.value = prefersReduced
      ? -1e5
      : SHAFT_TOP + 0.02 - (SHAFT_TOP - SHAFT_BOT + 0.06) * smooth(0.08, 0.95, reveal);

    parts.forEach((p, idx) => {
      const a = prefersReduced || p.revealStart < 0 ? 1 : smooth(p.revealStart, p.revealEnd, reveal);
      p.alpha = a;
      p.anchor.visible = a > 0.001;
      const age = p.actAt === null ? null : clock - p.actAt;
      p.glow = age === null ? 0 : envelope(age);
      if (!p.anchor.visible) return;

      // Slide in from the right while spinning, then open the covers
      const e = easeOut(a / 0.8);
      const bob = prefersReduced || idx === 0 ? 0 : Math.sin(elapsed * 0.9 - idx * 0.7) * 0.014;
      p.anchor.position.copy(SLIDE).multiplyScalar((1 - e) * 5.5);
      p.anchor.position.y = p.y + bob;
      if (!prefersReduced) {
        p.angle += (p.spin + p.spinVel) * dt;
        p.spinVel *= Math.exp(-dt * 1.8);
      }
      p.body.rotation.y = p.angle + (1 - e) * 2.4;
      const open = easeInOut((a - 0.55) / 0.45);
      p.panels.forEach((pn) => {
        pn.g.position.copy(pn.dir).multiplyScalar(pn.out * open);
        pn.g.position.y = pn.y;
      });
      if (p.mats.lamp) p.mats.lamp.uniforms.uGlow.value = p.glow;
      if (p.tick) p.tick(prefersReduced ? 1 : dt, age);
    });

    // Labels project from fresh world matrices
    scene.updateMatrixWorld();
    parts.forEach((p) => p.label && placeLabel(p));
  }

  /* ---------- Render: normal/depth pass -> colour pass -> outline composite ---------- */
  function renderFrame() {
    if (normalRT) {
      for (const r of passMeshes) {
        if (r.colorOnly) r.mesh.visible = false;
        else r.mesh.material = r.nMat;
      }
      renderer.setRenderTarget(normalRT);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
      for (const r of passMeshes) {
        if (r.colorOnly) r.mesh.visible = true;
        else r.mesh.material = r.cMat;
      }
    }
    renderer.setRenderTarget(colorRT);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.clear(true, true, false);
    renderer.render(postScene, postCam);
  }

  /* ---------- Render loop ---------- */
  let onScreen = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries[0].isIntersecting;
    }).observe(canvasEl);
  }

  let staticPending = false;
  function requestStaticRender() {
    if (!prefersReduced || staticPending) return;
    staticPending = true;
    window.requestAnimationFrame(() => {
      staticPending = false;
      update(1, 0);
      renderFrame();
    });
  }

  applyTheme(isDark());
  handleResize();
  window.addEventListener("resize", handleResize);

  if (prefersReduced) {
    requestStaticRender();
    return;
  }

  let lastMs = 0;
  let elapsed = 0;
  function animate(nowMs) {
    window.requestAnimationFrame(animate);
    const dt = lastMs ? Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000)) : 0.016;
    lastMs = nowMs;
    if (!onScreen) return;
    elapsed += dt;
    update(dt, elapsed);
    renderFrame();
  }
  window.requestAnimationFrame(animate);
}
