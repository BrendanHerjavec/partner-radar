// Partner Radar, the 3D view (the default): a staff map table with two ways to read it. Press V to switch.
//   map view (default): a real map. Your king and every company stand at their headquarters.
//   fit view: the round radar. Your king is in the middle, and the closer a piece stands, the better it fits.
// The rules live in DESIGN.md. Loads three.js from a CDN (import map in index.html). If anything here fails,
// the page keeps its flat radar, so a live run never depends on this file.
import * as THREE from "three";
import { loadWorld, fitView, holds, project, paintMap, spread, km } from "./worldmap.js";

const C = {
  room: 0x0b0d0f, felt: 0x46627e, thread: 0xece6d6,
  bone: 0xf2ead6,      // your king and the picks
  brass: 0xd6a94f,     // scored companies, the rim, the arm
  stone: 0xa3abb2,     // found, not scored yet
  faded: 0x5c5140,     // left out after the pick
  red: 0xe0452b,       // news: flags and the lines to the picks
  green: 0x1f4d3c, lampWarm: 0xffdfba, fire: 0xffb27a,
};
const MAP_R = 5.75, RIM_R = 6.62, BOARD_H = 0.22, R_NEW = 5.2;
const rOf = (score) => (score == null || isNaN(score) ? R_NEW : 1.55 + Math.max(0, Math.min(1, (95 - score) / 60)) * 3.45);
const onFloor = (r, a, y = 0) => new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a));
const onMat = (x, z) => Math.hypot(x, z) < RIM_R;
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const deg = (d) => (d * Math.PI) / 180;
const clamp01 = (k) => Math.min(1, Math.max(0, k));
const easeOut = (k) => 1 - Math.pow(1 - clamp01(k), 3);
const easeOutBack = (k) => { k = clamp01(k); const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
const bounce = (k) => { k = clamp01(k); const n = 7.5625, d = 2.75;
  if (k < 1 / d) return n * k * k; if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
  if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375; return n * (k -= 2.625 / d) * k + 0.984375; };
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function angleFor(s, cand) {   // sectors are partner categories, starting at the far side of the table
  const n = Math.max(1, s.categories.length), w = (Math.PI * 2) / n, i = s.categories.findIndex((c) => c.name === cand.category);
  if (i < 0) return deg(hash(cand.domain || cand.name) % 360);
  let peers = s.candidates.filter((c) => c.category === cand.category);
  const picks = new Set((s.partners || []).map((p) => p.domain));   // two picks in one category go to opposite ends, so neither hides the other
  if (peers.filter((c) => picks.has(c.domain)).length > 1) { const a = [], z = []; peers.filter((c) => picks.has(c.domain)).forEach((c, i) => (i % 2 ? z.unshift(c) : a.push(c))); peers = [...a, ...peers.filter((c) => !picks.has(c.domain)), ...z]; }
  const j = peers.findIndex((c) => (c.domain || c.name) === (cand.domain || cand.name));
  return -Math.PI / 2 + i * w + ((j + 1) / (peers.length + 1)) * w;
}

// ---------- spare turned pieces, used only if the scanned chess set does not load ----------
function arc(cx, cy, r, a0, a1, n) { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); p.push(new THREE.Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a))); } return p; }
const V = (x, y) => new THREE.Vector2(x, y);
const PAWN = [V(0, 0), V(0.4, 0), V(0.42, 0.03), V(0.42, 0.08), V(0.36, 0.12), V(0.27, 0.16), V(0.2, 0.24), V(0.15, 0.42), V(0.21, 0.47), V(0.22, 0.5), V(0.12, 0.54),
  ...arc(0, 0.72, 0.2, -Math.PI / 2 + 0.55, Math.PI / 2, 10)];
const KING = [V(0, 0), V(0.44, 0), V(0.46, 0.04), V(0.46, 0.1), V(0.38, 0.14), V(0.28, 0.2), V(0.2, 0.32), V(0.16, 0.62), V(0.24, 0.68), V(0.26, 0.72), V(0.18, 0.76),
  V(0.2, 0.86), V(0.28, 0.98), V(0.28, 1.04), V(0, 1.04)];
const CUP = [V(0, 0), V(0.3, 0), V(0.33, 0.04), V(0.38, 0.6), V(0.4, 0.62), V(0.36, 0.62), V(0.34, 0.1), V(0, 0.1)];

export async function start(opts = {}) {
  const doc = opts.document || document, win = opts.window || window;
  const raf = opts.requestAnimationFrame || win.requestAnimationFrame.bind(win);
  const params = new URLSearchParams((win.location && win.location.search) || "");
  const reduce = !!(win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const real = !opts.Renderer;

  // ---------- renderer ----------
  const host = doc.createElement("div"); host.id = "g3host";
  const labels = doc.createElement("div"); labels.id = "g3labels";
  doc.body.prepend(labels); doc.body.prepend(host);
  const renderer = real ? new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }) : new opts.Renderer();
  renderer.setPixelRatio(Math.min(2, win.devicePixelRatio || 1));
  renderer.setClearColor(C.room, 1);
  if ("toneMapping" in renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const ex = parseFloat(params.get("exposure")); renderer.toneMappingExposure = isFinite(ex) ? ex : 1.0;
  }
  if (renderer.shadowMap) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene(), clock = new THREE.Clock();
  scene.background = new THREE.Color(C.room);
  scene.fog = new THREE.Fog(C.room, 36, 88);
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 140);

  // Post: a gentle miniature depth of field, vignette, fine grain, and a trace of bloom on the flames.
  let composer = null, bokeh = null, room = null;
  if (real) {
    try {
      const [{ EffectComposer }, { RenderPass }, { OutputPass }, { ShaderPass }, { FilmPass }, { UnrealBloomPass }, { BokehPass }] = await Promise.all([
        import("three/addons/postprocessing/EffectComposer.js"),
        import("three/addons/postprocessing/RenderPass.js"),
        import("three/addons/postprocessing/OutputPass.js"),
        import("three/addons/postprocessing/ShaderPass.js"),
        import("three/addons/postprocessing/FilmPass.js"),
        import("three/addons/postprocessing/UnrealBloomPass.js"),
        import("three/addons/postprocessing/BokehPass.js"),
      ]);
      composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.addPass(new RenderPass(scene, camera));
      if (params.get("dof") !== "0") { bokeh = new BokehPass(scene, camera, { focus: 15, aperture: 0.00012, maxblur: 0.0022 }); composer.addPass(bokeh); }
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(640, 360), 0.22, 0.5, 1.1));   // the threshold sits above lit surfaces, so mostly flames bloom
      composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 q = (vUv - 0.5) * vec2(1.0, 0.9); c.rgb = max(c.rgb, 0.0) * mix(1.0, 0.35, smoothstep(0.3, 0.75, length(q))); gl_FragColor = c; }" }));
      composer.addPass(new FilmPass(0.05, false));
      composer.addPass(new OutputPass());
    } catch (e) { composer = null; bokeh = null; console.warn("Post effects unavailable, rendering plain", e); }
    try {
      const { RoomEnvironment } = await import("three/addons/environments/RoomEnvironment.js");
      const pm = new THREE.PMREMGenerator(renderer);
      scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.22;   // a stand-in until the hall itself has loaded
    } catch (e) { /* lamp and fill are enough */ }
  }

  // ---------- light: the hall's own fire. A chandelier from above, braziers from behind, nothing cool on the board ----------
  scene.add(new THREE.HemisphereLight(0xc9c4b8, 0x3a3632, 0.95));
  const lamp = new THREE.SpotLight(C.lampWarm, 820, 48, deg(38), 0.85, 2);
  lamp.position.set(-5, 14, 3); lamp.target.position.set(0, 0, 0);
  lamp.castShadow = true; lamp.shadow.mapSize.set(4096, 4096); lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.02; lamp.shadow.radius = 5;
  lamp.shadow.camera.near = 6; lamp.shadow.camera.far = 32;
  scene.add(lamp); scene.add(lamp.target);
  for (const s of [-1, 1]) { const l = new THREE.DirectionalLight(C.fire, 0.5); l.position.set(s * 7, 5, -11); scene.add(l); }

  // ---------- the table and the board ----------
  const world = new THREE.Group(); scene.add(world);
  let roomIn = null;
  if (real) {
    roomIn = import("./room.js").then((m) => m.buildRoom({ scene: world, renderer, tableY: -BOARD_H, reduce })).then((built) => {
      room = built;
      return built.ready.then(() => {
        // Light every piece with the hall itself: photograph the loaded room into the reflection map.
        const hide = world.children.filter((o) => o !== built.group && o.visible); hide.forEach((o) => (o.visible = false));
        built.update(clock.elapsedTime, { position: { x: 0, z: 0 } }); world.position.y = -1.5; world.updateMatrixWorld(true);
        try {
          const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(scene, 0.02, 0.3, 140).texture;
          scene.environment = env; scene.environmentIntensity = 0.8; pm.dispose();
        } finally { world.position.y = 0; hide.forEach((o) => (o.visible = true)); }
      });
    }).catch((e) => console.warn("Room unavailable, showing the board alone", e));
  }

  // A round wool map in a leather collar with brass rims. Wool and leather are the same kind of scans as the room.
  const cloth = (name, rep, extra, keys = ["map", "normalMap", "roughnessMap"]) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, ...extra }); if (!real) return m;
    const L = new THREE.TextureLoader();
    keys.forEach((k) => {
      const t = L.load(`assets/tex/${name}_${{ map: "diff", normalMap: "nor", roughnessMap: "rough" }[k]}.jpg`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; if (k === "map") t.colorSpace = THREE.SRGBColorSpace; m[k] = t;
    });
    return m;
  };
  const brassMat = new THREE.MeshStandardMaterial({ color: C.brass, roughness: 0.34, metalness: 0.9 });
  const flat = (geo, m, y, order = 0) => { const o = new THREE.Mesh(geo, m); o.rotation.x = -Math.PI / 2; o.position.y = y; o.receiveShadow = true; o.renderOrder = order; world.add(o); return o; };
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(RIM_R, RIM_R + 0.06, BOARD_H, 160, 1, true), cloth("dark_wooden_planks", 6, { color: 0x8a6a4c }));
  wall.position.y = -BOARD_H / 2; wall.castShadow = true; wall.receiveShadow = true; world.add(wall);
  flat(new THREE.RingGeometry(MAP_R, RIM_R, 160, 1), cloth("brown_leather", 7, { color: 0x8c6648 }), 0);
  flat(new THREE.CircleGeometry(MAP_R, 160), cloth("caban", 3, { color: C.felt, normalScale: new THREE.Vector2(2.4, 2.4) }, ["normalMap", "roughnessMap"]), -0.001);
  for (const [r, w] of [[MAP_R, 0.045], [RIM_R, 0.07]]) { const o = new THREE.Mesh(new THREE.TorusGeometry(r, w, 14, 200), brassMat); o.rotation.x = -Math.PI / 2; o.position.y = 0.01; o.castShadow = true; o.receiveShadow = true; world.add(o); }

  // what is stitched into the wool: height lines, a river, the fit rings, and the scale-bar border every screen shares
  const ROWS = [90, 75, 60, 45];
  let fitPlane = null, mapPlane = null, redrawMap = null;
  try {
    const S = 4096, cv = doc.createElement("canvas"); cv.width = cv.height = S; let g = cv.getContext && cv.getContext("2d");
    if (g) {
      const U = S / (MAP_R * 2), P = (r, a) => [S / 2 + r * U * Math.cos(a), S / 2 + r * U * Math.sin(a)];
      const poly = (pts, w, alpha, dash = [], close) => { g.globalAlpha = alpha; g.lineWidth = w * U; g.setLineDash(dash.map((d) => d * U)); g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); if (close) g.closePath(); g.stroke(); };
      const ring = (r, w, alpha, dash) => { g.globalAlpha = alpha; g.lineWidth = w * U; g.setLineDash((dash || []).map((d) => d * U)); g.beginPath(); g.arc(S / 2, S / 2, r * U, 0, 7); g.stroke(); };
      const border = () => {   // degree ticks, then the alternating border
        g.strokeStyle = "#ece6d6"; for (let d = 0; d < 360; d += 2) { const a = deg(d), big = d % 10 === 0; poly([P(5.48, a), P(big ? 5.34 : 5.42, a)], big ? 0.026 : 0.014, 0.75); }
        ring(5.48, 0.016, 0.9); ring(5.72, 0.016, 0.9);
        for (let i = 0; i < 72; i++) { g.globalAlpha = 0.92; g.fillStyle = i % 2 ? "#1a2630" : "#ece6d6"; g.beginPath(); g.arc(S / 2, S / 2, 5.69 * U, deg(i * 5), deg(i * 5 + 5)); g.arc(S / 2, S / 2, 5.51 * U, deg(i * 5 + 5), deg(i * 5), true); g.closePath(); g.fill(); }
      };
      const layer = (canvas, y, opacity) => { const tx = new THREE.CanvasTexture(canvas); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
        return flat(new THREE.CircleGeometry(MAP_R, 160), new THREE.MeshStandardMaterial({ map: tx, transparent: true, opacity, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), y, 2); };
      g.strokeStyle = g.fillStyle = "#ece6d6"; g.lineCap = "butt"; g.lineJoin = "round";
      g.save(); g.beginPath(); g.arc(S / 2, S / 2, 5.42 * U, 0, 7); g.clip();
      // three hills in height lines, like a survey sheet
      [[-2.9, -2.6, 2.3, 1], [3.3, 1.9, 2.1, 4], [-2.6, 3.2, 1.7, 7], [2.9, -3.2, 1.6, 9]].forEach(([x, z, R, sd]) => {
        for (let k = 0; k < 6; k++) { const pts = []; for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2, r = (R * (1 - k / 6.4)) * (1 + 0.16 * Math.sin(a * 2 + sd) + 0.09 * Math.sin(a * 3 + sd * 2 + k * 0.3) + 0.05 * Math.sin(a * 5 + sd)); pts.push([S / 2 + (x + k * 0.05 + r * Math.cos(a)) * U, S / 2 + (z + r * Math.sin(a) * 0.85) * U]); } poly(pts, k % 3 ? 0.012 : 0.022, 0.26, [], true); } });
      const river = (o) => { const pts = []; for (let i = 0; i <= 120; i++) { const k = i / 120; pts.push([S / 2 + (-6 + k * 12 + o * 0.3) * U, S / 2 + (1.1 - k * 2.4 + Math.sin(k * 8 + 0.6) * 0.75 + o) * U]); } return pts; };
      g.strokeStyle = "#9cc3dd"; poly(river(0), 0.16, 0.14); poly(river(-0.09), 0.018, 0.5); poly(river(0.09), 0.018, 0.5); g.strokeStyle = "#ece6d6"; g.restore();
      ROWS.forEach((f) => ring(rOf(f), f === 90 ? 0.045 : 0.03, f === 90 ? 0.95 : 0.6, [0.13, 0.09]));
      border(); fitPlane = layer(cv, 0.004, 1);
      const fitG = g, mv = doc.createElement("canvas"); mv.width = mv.height = S; const mg = mv.getContext("2d");
      mapPlane = layer(mv, 0.005, 0);
      redrawMap = (view, world) => { mg.setTransform(1, 0, 0, 1, 0, 0); mg.globalAlpha = 1; mg.setLineDash([]); mg.clearRect(0, 0, S, S); paintMap(mg, S, U, view, world); g = mg; border(); g = fitG; mapPlane.material.map.needsUpdate = true; };
    }
  } catch (e) { /* plain wool is fine */ }

  // Lettering on the board itself: a straight line of type bent along an arc, turned so it reads from the front.
  async function fontsIn() { try { if (doc.fonts && doc.fonts.load) await Promise.race([doc.fonts.load('600 40px "Grenze"'), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* Georgia then */ } }
  function lettering(text, size, color = "#ece6d6") {
    const px = 150, cv = doc.createElement("canvas"); let g = cv.getContext && cv.getContext("2d"); if (!g) return null;
    const font = `600 ${px}px Grenze, Georgia, serif`; g.font = font; const w = Math.ceil(g.measureText(text).width) + 24;
    cv.width = w; cv.height = Math.ceil(px * 1.3); g = cv.getContext("2d"); g.font = font; g.fillStyle = color; g.textBaseline = "middle"; g.fillText(text, 12, cv.height * 0.47);
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    return { map, w: (w / px) * size, h: (cv.height / px) * size };
  }
  function bentText(text, size, r, mid, maxArc) {
    let L = lettering(text, size); if (!L) return null; if (L.w > maxArc * r) L = lettering(text, (size * maxArc * r) / L.w);
    const near = Math.sin(mid) > 0.15, n = 48, pos = [], uv = [], idx = [], half = L.w / r / 2;
    for (let i = 0; i <= n; i++) { const k = i / n, a = mid + (near ? half - k * half * 2 : -half + k * half * 2);
      for (const v of [1, 0]) { const rr = r + (near ? -1 : 1) * (v - 0.5) * L.h; pos.push(Math.cos(a) * rr, 0, Math.sin(a) * rr); uv.push(k, v); } }
    for (let i = 0; i < n; i++) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: L.map, transparent: true, opacity: 0, roughness: 0.6, emissive: 0xece6d6, emissiveMap: L.map, emissiveIntensity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 3; return m;
  }
  await fontsIn();
  const fitMarks = []; ROWS.forEach((f) => { const L = lettering(f === 90 ? "Fit 90" : String(f), 0.27); if (L) { const o = flat(new THREE.PlaneGeometry(L.w, L.h), new THREE.MeshBasicMaterial({ map: L.map, transparent: true, opacity: 0.85, depthWrite: false }), 0.01, 3); fitMarks.push({ o, r: rOf(f) }); } });
  const placeMarks = (a) => fitMarks.forEach((m) => { const p = onFloor(m.r + 0.2, a), q = onFloor(0.36, a + Math.PI / 2); m.o.position.set(p.x + q.x, 0.01, p.z + q.z); }); placeMarks(deg(126));

  // the brass arm: sweeps the map while the run is live, with a soft wedge of light behind it
  const arm = new THREE.Group(); world.add(arm);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, MAP_R - 0.2, 12), brassMat); rod.rotation.z = Math.PI / 2; rod.position.set(MAP_R / 2, 0.05, 0); rod.castShadow = true; arm.add(rod);
  { const n = 40, span = deg(38), pos = [0, 0, 0], col = [1, 1, 1, 0.3], idx = [];
    for (let i = 0; i <= n; i++) { const a = -(i / n) * span; pos.push(Math.cos(a) * 5.45, 0, Math.sin(a) * 5.45); col.push(1, 1, 1, 0.34 * Math.pow(1 - i / n, 1.6)); if (i) idx.push(0, i, i + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: C.lampWarm, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); m.position.y = 0.02; m.renderOrder = 4; arm.add(m); }

  // ---------- the pieces: a scanned chess set (Poly Haven, CC0) ----------
  const SET = 13.4;      // the scan is in metres; this makes a king about 1.3 units tall
  const part = {}; let woodMat = null, darkMat = null;
  if (real) try {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const g = (await new GLTFLoader().loadAsync("assets/models/chess_set/chess_set.gltf")).scene; g.updateMatrixWorld(true);
    const take = (key, name) => { const n = g.getObjectByName(name); let m = null; n.traverse((o) => { if (o.isMesh && !m) m = o; });
      const geo = m.geometry.clone(), M = m.matrixWorld.clone(), p = new THREE.Vector3().setFromMatrixPosition(n.matrixWorld); geo.applyMatrix4(M); geo.translate(-p.x, -p.y, -p.z); geo.scale(SET, SET, SET); part[key] = geo; return m.material; };
    woodMat = take("king", "piece_king_white"); take("queen", "piece_queen_white"); take("rook", "piece_rook_white_01"); take("bishop", "piece_bishop_white_01"); take("knight", "piece_knight_white_01");
    for (let i = 1; i <= 8; i++) take("pawn" + i, "piece_pawn_white_0" + i);
    darkMat = take("xbishop", "piece_bishop_black_01"); take("xrook", "piece_rook_black_01"); take("xknight", "piece_knight_black_01"); take("xpawn", "piece_pawn_black_01");
  } catch (e) { console.warn("Chess set unavailable, using plain pieces", e); for (const k in part) delete part[k]; woodMat = darkMat = null; }
  const spare = { pawn: new THREE.LatheGeometry(PAWN, 32), king: new THREE.LatheGeometry(KING, 36) };
  const geoOf = (k) => part[k] || (k.includes("pawn") ? spare.pawn : spare.king);
  const RANKS = ["queen", "rook", "rook", "bishop", "knight"];           // what a pick is promoted to, by place
  const coat = (src, color, o = {}) => { const m = src ? src.clone() : new THREE.MeshStandardMaterial({ roughness: 0.5 }); m.color = new THREE.Color(color); Object.assign(m, o); return m; };
  const G_POLE = new THREE.CylinderGeometry(0.014, 0.014, 0.7, 8);
  const lacquer = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.46, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  const M_BONE = coat(woodMat, C.bone), M_DARK = coat(darkMat, darkMat ? 0xffffff : 0x2a2622);
  const M_POLE = new THREE.MeshStandardMaterial({ color: C.bone, roughness: 0.5 });
  const M_FLAG = new THREE.MeshStandardMaterial({ color: C.red, roughness: 0.8, side: THREE.DoubleSide, emissive: C.red, emissiveIntensity: 0.25 });
  const M_YARN = new THREE.MeshStandardMaterial({ color: C.red, roughness: 0.9, emissive: C.red, emissiveIntensity: 0.45 });
  const COL_SCORED = new THREE.Color(0xffc25c), COL_NEW = new THREE.Color(C.stone), COL_OUT = new THREE.Color(C.faded);
  const shade = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // ---------- your company: the king, on a brass plinth in the middle ----------
  const seed = new THREE.Group(); world.add(seed);
  const tower = shade(new THREE.Mesh(geoOf("king"), M_BONE)); tower.scale.setScalar(1.22); tower.position.y = 0.12; seed.add(tower);
  const band = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.12, 64), brassMat)); band.position.y = 0.06; seed.add(band);
  const seedPos = new THREE.Vector3(), seedTgt = new THREE.Vector3(), seedFoot = new THREE.Vector3();
  const SEED_TOP = new THREE.Vector3(0, 0.42, 0), SEED_FOOT = new THREE.Vector3(0, 0, 0.95);

  // ---------- a coffee cup on the table, where Juniply started. Its sleeve carries the mark ----------
  const cup = new THREE.Group(); cup.position.set(-8.3, -BOARD_H, -1.7); world.add(cup);
  const cupBody = shade(new THREE.Mesh(new THREE.LatheGeometry(CUP, 32), lacquer(C.bone))); cup.add(cupBody);
  const sleeveMat = new THREE.MeshStandardMaterial({ color: C.green, roughness: 0.85, side: THREE.DoubleSide });
  const sleeve = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.385, 0.36, 0.3, 48, 1, true), sleeveMat)); sleeve.position.y = 0.34; cup.add(sleeve);
  if (real) { const img = new win.Image(); img.onload = () => { const cv = doc.createElement("canvas"); cv.width = 1536; cv.height = 192; const g = cv.getContext("2d"); g.fillStyle = "#1f4d3c"; g.fillRect(0, 0, 1536, 192);
    const m = doc.createElement("canvas"); m.width = m.height = 256; const q = m.getContext("2d"); q.drawImage(img, 0, 0, 256, 256); q.globalCompositeOperation = "source-in"; q.fillStyle = "#ece6d6"; q.fillRect(0, 0, 256, 256);
    for (const x of [192, 576, 960, 1344]) g.drawImage(m, x - 88, 8, 176, 176);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; sleeveMat.color.set(0xffffff); sleeveMat.map = tx; sleeveMat.needsUpdate = true; }; img.src = "assets/juniply.svg"; }
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.35, 24), new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.2 }));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.55; cup.add(coffee);
  const saucer = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.05, 40), lacquer(C.bone))); cup.add(saucer);
  const steam = [], steamCv = document.createElement("canvas"); steamCv.width = steamCv.height = 64;
  { const g = steamCv.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,.9)"); gr.addColorStop(0.5, "rgba(255,255,255,.28)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const steamTex = new THREE.CanvasTexture(steamCv);
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, color: C.bone, transparent: true, opacity: 0, depthWrite: false }));
    s.userData.ph = i / 7; cup.add(s); steam.push(s);
  }
  let steamBoost = 0;

  // ---------- html labels ----------
  const label = (cls, html) => { const d = doc.createElement("div"); d.className = "g3l " + cls; d.innerHTML = html; labels.appendChild(d); return d; };
  const seedLabel = label("g3seed", "");
  const tip = label("g3tip", ""); tip.style.display = "none";
  const help = doc.createElement("div"); help.id = "g3help";
  help.innerHTML = "<span>Drag to look around</span><span>Scroll to zoom</span><span>Click any piece</span><span>0 to recentre</span>"; labels.appendChild(help);
  const say = (text, ms = 3200) => { if (win.PartnerRadar && win.PartnerRadar.say) win.PartnerRadar.say(text, ms); };

  // ---------- state ----------
  const nodes = new Map();      // domain -> piece
  const comps = new Map();      // competitor name -> piece
  const yarns = [];             // seed -> top partner strings
  const dice = [];
  let sectorSig = "", sectorObjs = [];
  let slowUntil = -1, introT = 0;
  let state = null, lockedAt = -1, hadPartners = false, hoverObj = null, highlightKey = null;
  let seedSpin = -9, seedClicks = 0, lastSeedClick = -9;
  let viewDx = 0, viewDy = 0, vdx = null, vdy = 0, W = 1, H = 1, fitDist = 16, area = { l: 0, r: 1, t: 0, b: 1 };

  function clearSectors() { sectorObjs.forEach((o) => { world.remove(o); o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); }); sectorObjs = []; }
  const bornAt = new Map();
  function buildSectors(s) {
    const sig = s.categories.map((c) => c.name).join("|"); if (sig === sectorSig) return; sectorSig = sig; clearSectors();
    const n = s.categories.length; if (!n) { bornAt.clear(); return; } const w = (Math.PI * 2) / n;
    s.categories.forEach((c, i) => {
      if (!bornAt.has(c.name)) bornAt.set(c.name, clock.elapsedTime); const born = bornAt.get(c.name), a0 = -Math.PI / 2 + i * w;
      const tint = flat(new THREE.RingGeometry(0.8, 5.45, 64, 1, -(a0 + w), w), new THREE.MeshBasicMaterial({ color: C.thread, transparent: true, opacity: 0, depthWrite: false }), 0.003, 1); tint.userData = { born, max: i % 2 ? 0 : 0.055 }; sectorObjs.push(tint);
      if (n > 1) { const cord = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.012, 0.026), new THREE.MeshStandardMaterial({ color: C.thread, roughness: 1, transparent: true, opacity: 0 })); cord.position.copy(onFloor(3.12, a0, 0.006)); cord.rotation.y = -a0; cord.userData = { born, max: 0.65 }; world.add(cord); sectorObjs.push(cord); }
      const t = bentText(c.name, 0.43, (MAP_R + RIM_R) / 2 + 0.01, a0 + w / 2, w * 0.92); if (t) { t.position.y = 0.012; t.userData = { born, max: 1 }; world.add(t); sectorObjs.push(t); }
    });
    if (n > 1) { let best = 0, bd = 9; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * w, d = Math.abs(wrapPi(a - deg(126))); if (d < bd) { bd = d; best = a; } } placeMarks(best); }   // fit numbers sit on the front-left line
  }

  // ---------- shields: each company carries its own crest, turned to face you ----------
  const SHIELD_W = 0.5, SHIELD_H = 0.6;
  const bow = (geo) => { const a = geo.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i); a.setZ(i, a.getZ(i) - x * x * 0.55); } geo.computeVertexNormals(); return geo; };
  const G_FACE = (() => {   // a grid cut to the shield outline, so it can curve like a real one
    const n = 14, rows = 16, pos = [], uv = [], idx = [];
    const half = (v) => { if (v <= 0.5) return 1; const k = (v - 0.5) / 0.5; let t = k; for (let i = 0; i < 6; i++) t -= ((0.6 * t * (1 - t) + t * t) - k) / (0.6 - 1.2 * t + 2 * t); return 1 - t * t; };
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) { const v = j / rows, x = (i / n - 0.5) * half(v); pos.push(x * SHIELD_W, (1 - v) * SHIELD_H, 0); uv.push(x + 0.5, 1 - v); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return bow(g);
  })();
  const G_BACK = G_FACE.clone(); G_BACK.translate(0, -SHIELD_H / 2, 0); G_BACK.scale(1.1, 1.09, 1); G_BACK.translate(0, SHIELD_H / 2, -0.022);
  const M_BACK = brassMat.clone(); M_BACK.side = THREE.DoubleSide;
  // ---------- signs: when a run has logos, each company is a framed sign on a brass stand, so the logo is the piece ----------
  const boxShape = (w, r) => { const h = w / 2, s = new THREE.Shape(); s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h); return s; };
  const G_SIGN = new THREE.ShapeGeometry(boxShape(1, 0.14), 8); { const p = G_SIGN.attributes.position, uv = G_SIGN.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 0.5, p.getY(i) + 0.5); G_SIGN.translate(0, 0, 0.004); }
  const G_FRAME = new THREE.ExtrudeGeometry(boxShape(1.1, 0.17), { depth: 0.05, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 8 }); G_FRAME.translate(0, 0, -0.07);
  const G_STAND = new THREE.CylinderGeometry(0.03, 0.04, 1, 14), G_FOOT = new THREE.CylinderGeometry(0.2, 0.23, 0.05, 32);
  function makeShield() {
    const g = new THREE.Group(); g.visible = false;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.16 });
    const face = shade(new THREE.Mesh(G_FACE, mat)), back = shade(new THREE.Mesh(G_BACK, M_BACK)); g.add(back, face); g.userData = { face, back, mat, key: "", cv: null };
    return g;
  }
  function paintShield(u, c) {
    const api = win.PartnerRadar; if (!real || !api || !api.crest) return;
    const cr = api.crest(c), d = u.shield.userData; if (d.cv === cr.canvas) return; d.cv = cr.canvas; u.sign = !!cr.sign; d.face.geometry = u.sign ? G_SIGN : G_FACE; d.back.geometry = u.sign ? G_FRAME : G_BACK;
    if (d.mat.map) d.mat.map.dispose(); const tx = new THREE.CanvasTexture(cr.canvas); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    d.mat.map = d.mat.emissiveMap = tx; d.mat.needsUpdate = true; u.shield.visible = true;
  }

  // ---------- pieces ----------
  function makeFlag() {
    const g = new THREE.Group(); g.visible = false;
    const pole = shade(new THREE.Mesh(G_POLE, M_POLE)); pole.position.y = 0.35; g.add(pole);
    const geo = new THREE.PlaneGeometry(0.4, 0.25, 8, 1); geo.translate(0.2, 0, 0);
    const cloth = new THREE.Mesh(geo, M_FLAG); cloth.castShadow = true; cloth.position.y = 0.57; g.add(cloth);
    g.userData = { cloth, base: Float32Array.from(geo.attributes.position.array), k: 0 };
    return g;
  }
  function makeUnit(key) {
    const g = new THREE.Group();
    const mat = coat(woodMat, C.stone, { metalness: 0.1, roughness: 0.55, map: null, metalnessMap: null, roughnessMap: null });
    const pawn = shade(new THREE.Mesh(geoOf("pawn" + ((hash(key) % 8) + 1)), mat)); pawn.rotation.y = hash(key) % 6; g.add(pawn);
    const king = shade(new THREE.Mesh(geoOf("rook"), M_BONE)); king.visible = false; g.add(king);
    const crown = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.37, 0.06, 48), brassMat)); crown.position.y = 0.03; crown.visible = false; g.add(crown);
    const flag = makeFlag(); g.add(flag);
    const shield = makeShield(); g.add(shield);
    const post = shade(new THREE.Mesh(G_STAND, brassMat)), foot = shade(new THREE.Mesh(G_FOOT, brassMat)); foot.position.y = 0.025; post.visible = foot.visible = false; g.add(post, foot);
    g.scale.setScalar(0.001); world.add(g);
    const tag = label("g3tag", ""); tag.style.display = "none";
    const u = { kind: "unit", key, g, pawn, king, crown, mat, flag, shield, post, foot, sign: false, tag, born: clock.elapsedTime + nodes.size * 0.05,
      pos: null, fitAt: new THREE.Vector3(), vel: new THREE.Vector3(), target: new THREE.Vector3(), top: false, rank: 0, scored: false, sig: false,
      landed: false, tagSig: "", hopT: -9, hopH: 0, scaleK: 0, scaleV: 0, lift: 0, grabbed: false, grabPos: new THREE.Vector3(), lean: new THREE.Vector2(), col: new THREE.Color(C.stone) };
    pawn.userData.owner = u; king.userData.owner = u; crown.userData.owner = u; shield.userData.face.userData.owner = u;
    return u;
  }
  function dropUnit(u) { world.remove(u.g); u.tag.remove(); u.mat.dispose(); u.crown.geometry.dispose(); u.flag.userData.cloth.geometry.dispose(); const d = u.shield.userData; if (d.mat.map) d.mat.map.dispose(); d.mat.dispose(); }

  const DARK = ["xrook", "xbishop", "xknight", "xpawn"];
  function addCompetitor(name, i) {
    // competitors walk on as black pieces, then get knocked off the board and lie beside it like captured men
    const a = deg([168, 8, 190, -14, 208, -32, 148, 28][i % 8]), out = onFloor(1, a).normalize();
    const mesh = shade(new THREE.Mesh(geoOf(DARK[i % 4]), M_DARK)); mesh.rotation.y = -a + Math.PI / 2; const g = new THREE.Group(); g.add(mesh); g.scale.setScalar(0.001); world.add(g);
    const el = label("g3comp", ""); el.style.display = "none";
    const c = { kind: "comp", name, g, mesh, el, pos: onFloor(3.6, a), end: onFloor(RIM_R + 0.45 + (i % 3) * 0.12, a), out, axis: new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), out).normalize(), t0: clock.elapsedTime + i * 0.12, tipped: false, flickT: -1, slide: 0, y: 0 };
    mesh.userData.owner = c; comps.set(name, c);
  }
  function clearCompetitors() { comps.forEach((c) => { world.remove(c.g); c.el.remove(); }); comps.clear(); }

  // ---------- a red line from the king to each pick: the intro ----------
  function yarnGeo(x, z, sx = seedTgt.x, sz = seedTgt.z) {
    const end = new THREE.Vector3(x, 0.3, z), from = new THREE.Vector3(x - sx, 0, z - sz).normalize().multiplyScalar(0.3).add(new THREE.Vector3(sx, SEED_TOP.y, sz));
    const mid = from.clone().lerp(end, 0.5); mid.y -= 0.16;
    return new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, end), 40, 0.018, 8, false);
  }
  // when a piece marches, it leaves a dotted line from where it stood, like a move drawn on a campaign map
  const trails = []; let dotTex = null;
  function makeTrail(a, b, top) {
    const len = a.distanceTo(b); if (len < 0.25 || reduce) return;
    if (!dotTex) { const cv = doc.createElement("canvas"); cv.width = 64; cv.height = 32; const g = cv.getContext && cv.getContext("2d"); if (!g) return; g.fillStyle = "#fff"; g.fillRect(6, 6, 34, 20); dotTex = new THREE.CanvasTexture(cv); dotTex.wrapS = THREE.RepeatWrapping; }
    const map = dotTex.clone(); map.needsUpdate = true; map.repeat.set(len / 0.22, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.07), new THREE.MeshBasicMaterial({ map, color: top ? C.red : C.thread, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.order = "YXZ"; m.rotation.x = -Math.PI / 2; m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); m.position.set((a.x + b.x) / 2, 0.014, (a.z + b.z) / 2); m.renderOrder = 4; world.add(m); trails.push({ m, t0: clock.elapsedTime, top });
  }
  function makeYarn(u, i) {
    const x = u.target.x, z = u.target.z, geo = yarnGeo(x, z); geo.setDrawRange(0, 0);
    const m = new THREE.Mesh(geo, M_YARN); m.castShadow = true; world.add(m);
    yarns.push({ m, u, x, z, sx: seedTgt.x, sz: seedTgt.z, t0: clock.elapsedTime + i * 0.09, key: u.key });
  }
  function clearYarns() { yarns.forEach((y) => { world.remove(y.m); y.m.geometry.dispose(); }); yarns.length = 0; }

  function hopAll(fromCenter, height, spread) {
    const t = clock.elapsedTime;
    nodes.forEach((u) => { const d = u.pos ? Math.hypot(u.pos.x, u.pos.z) : 0; u.hopT = t + (fromCenter ? d * spread : Math.random() * spread); u.hopH = height; });
  }

  function lockOn() {
    lockedAt = clock.elapsedTime;
    if (!reduce) slowUntil = lockedAt + 0.35;
    seedLabel.style.display = "none";           // the title already names the company, and the picks need the space
    hopAll(true, 0.14, 0.05);                  // the table gets a knock
    let i = 0; clearYarns();
    [...nodes.values()].filter((u) => u.top).sort((a, b) => a.rank - b.rank).forEach((u) => {
      u.hopT = lockedAt + 0.05 + i * 0.09; u.hopH = 0.55; u.scaleV += 3.5; makeYarn(u, i++);
    });
  }

  function reset() {
    nodes.forEach(dropUnit); nodes.clear(); clearCompetitors(); clearSectors(); clearYarns(); sectorSig = ""; bornAt.clear(); trails.forEach((x) => world.remove(x.m)); trails.length = 0;
    clearBits(); met = null; view = null; tight = false; mapOn = false; seedTgt.set(0, 0, 0); tagState.clear(); lockedAt = -1; hadPartners = false; state = null; introT = 0; unfocus();
  }

  // ---------- the real map: where everyone stands ----------
  let world3 = null, wantMap = params.get("view") !== "fit", mapOn = false, mapK = 0, mapFade = 1, met = null, view = null, bitSig = "", tight = false;
  const mapBits = [], rimBits = [];
  if (real && mapPlane) loadWorld().then((w) => { world3 = w; if (state) stand(); }).catch((e) => console.warn("Map unavailable, showing the fit view", e));
  if (real) { for (const [txt, mid] of [["Every company stands at its headquarters", -Math.PI / 2], ["Companies from ZoomInfo. Map from Natural Earth and GeoNames", Math.PI / 2]]) { const t = bentText(txt, 0.36, (MAP_R + RIM_R) / 2 + 0.01, mid, 2.4); if (t) { t.position.y = 0.0125; world.add(t); rimBits.push(t); } } }
  const clearBits = () => { mapBits.forEach((o) => { world.remove(o); o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); }); mapBits.length = 0; bitSig = ""; };
  const rimSpot = (i) => { const a = deg(172 - i * 8), r = (MAP_R + RIM_R) / 2; return [Math.cos(a) * r, Math.sin(a) * r]; };   // no known city: wait on the leather rim, off the map
  function stand() {   // give the king and every piece its place in the view that is showing
    const home = state && state.seed && state.seed.geo, us = [...nodes.values()], pts = [home, ...us.map((u) => u.geo)].filter(Boolean);
    const was = mapOn; mapOn = !!(wantMap && world3 && pts.length); let moved = was !== mapOn;
    if (mapOn) {
      const cand = state.stages.find((x) => x.id === "candidates"), settled = !!(cand && cand.status === "done");
      if (!view || !holds(view, pts) || (settled && !tight)) { view = fitView(pts, us.length ? { room: settled ? 1.1 : 1.3 } : { min: 13 }); redrawMap(view, world3); mapFade = was ? 0.25 : 1; moved = true; } tight = settled;
      const at = home ? project(view, ...home) : [0, 0]; seedTgt.set(at[0], 0, at[1]);
      const ps = [{ x: at[0], z: at[1], r: 0.5, fixed: true }]; let lost = 0;
      us.forEach((u) => { const q = u.geo ? project(view, ...u.geo) : rimSpot(lost++); ps.push({ x: q[0], z: q[1], r: u.sign ? (u.top ? 0.62 : 0.36) : u.top ? 0.4 : 0.31, u, fixed: !u.geo }); u.home = u.geo ? q : null; });
      spread(ps).forEach((p) => { if (p.u) { p.u.old = p.u.target.clone(); p.u.target.set(p.x, 0, p.z); } });
      drawBits(us, at, ps);
    } else { seedTgt.set(0, 0, 0); us.forEach((u) => { u.old = u.target.clone(); u.target.copy(u.fitAt); }); }
    us.forEach((u) => { if (!u.pos) u.pos = u.target.clone(); else if (u.old.distanceTo(u.target) > 0.25 && (moved ? u.top && was !== mapOn : u.had && !mapOn)) makeTrail(u.old, u.target, u.top); });
    doc.body.classList.toggle("mapview", mapOn);
    if (win.PartnerRadar && win.PartnerRadar.view) win.PartnerRadar.view(mapOn, !!(world3 && pts.length), us.filter((u) => !u.geo).length);
  }
  const seedUnit = { shield: makeShield(), sign: false }; seedUnit.shield.scale.setScalar(1.15); seed.add(seedUnit.shield);
  const seedPost = shade(new THREE.Mesh(G_STAND, brassMat)); seedPost.scale.set(1.5, 0.4, 1.5); seedPost.position.y = 0.25; seedPost.visible = false; seed.add(seedPost);
  function drawBits(us, at, ps) {   // a pin at each true address, a thread to the piece when it had to step aside, and the city's name
    const sig = [view.lat, view.lon, view.rad, ...us.map((u) => u.key + u.target.x.toFixed(2) + u.target.z.toFixed(2))].join(); if (sig === bitSig) return; clearBits(); bitSig = sig;
    const add = (m, max) => { m.userData = { born: clock.elapsedTime - 0.3, max }; world.add(m); mapBits.push(m); return m; }, born = new Set();
    const ink = () => new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false });
    us.forEach((u) => { if (!u.home) return; const [x, z] = u.home, dx = u.target.x - x, dz = u.target.z - z, len = Math.hypot(dx, dz);
      const k = x.toFixed(1) + "," + z.toFixed(1); if (!born.has(k)) { born.add(k); const d = add(new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), ink()), 1); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.016, z); d.renderOrder = 4; }
      if (len > 0.2) { const l = add(new THREE.Mesh(new THREE.PlaneGeometry(len, 0.026), ink()), 0.75); l.rotation.order = "YXZ"; l.rotation.set(-Math.PI / 2, -Math.atan2(dz, dx), 0); l.position.set(x + dx / 2, 0.015, z + dz / 2); l.renderOrder = 4; } });
    const boxes = ps.map((p) => ({ x: p.x, z: p.z - 0.05, w: p.r * 1.7, h: p.r * 1.8 })), names = new Set();
    [...us].sort((a, b) => (b.top ? 1 : 0) - (a.top ? 1 : 0) || (b.score || 0) - (a.score || 0)).forEach((u) => { const city = String(u.hq || "").split(",")[0].trim(); if (!u.home || !city || names.has(city)) return; names.add(city);
      const L = lettering(city, 0.25); if (!L) return; if (Math.hypot(u.target.x - u.home[0], u.target.z - u.home[1]) > 0.28) { L.map.dispose(); return; } const tx = u.target.x, tz = u.target.z, r = u.top ? 0.44 : 0.36, spots = [[tx, tz + r + 0.1], [tx + r + L.w / 2, tz], [tx - r - L.w / 2, tz], [tx, tz - r - 0.5]];
      const ok = spots.find(([x, z]) => Math.hypot(Math.abs(x) + L.w / 2, z) < 5.3 && !boxes.some((b) => Math.abs(b.x - x) < (b.w + L.w) / 2 && Math.abs(b.z - z) < (b.h + L.h * 0.7) / 2)); if (!ok) { L.map.dispose(); return; }
      boxes.push({ x: ok[0], z: ok[1], w: L.w, h: L.h * 0.7 }); const m = add(new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.h), new THREE.MeshBasicMaterial({ map: L.map, transparent: true, opacity: 0, depthWrite: false })), 0.95); m.rotation.x = -Math.PI / 2; m.position.set(ok[0], 0.018, ok[1]); m.renderOrder = 5; });
  }
  function setView(v) { wantMap = v ? v === "map" : !wantMap; if (!state) return; unfocus(); hideTip(); stand(); if (!reduce) hopAll(false, 0.35, 0.35); }

  function update(s) {
    if (!s) return;
    state = s;
    const sd = s.seed || {};
    seedLabel.innerHTML = esc(sd.name || sd.domain || "");
    seedLabel.style.display = (sd.name || sd.domain) && lockedAt < 0 ? "" : "none";
    buildSectors(s);
    if (sd.name || sd.domain) paintShield(seedUnit, sd);
    tower.visible = !seedUnit.sign; seedUnit.shield.visible = seedPost.visible = seedUnit.sign;

    s.competitors.forEach((c, i) => { if (!comps.has(c.name)) addCompetitor(c.name, i); });
    for (const [name, c] of comps) if (!s.competitors.find((x) => x.name === name)) { world.remove(c.g); c.el.remove(); comps.delete(name); }

    const partnerBy = new Map(s.partners.map((p) => [p.domain, p]));
    const list = s.candidates.slice();
    s.partners.forEach((p) => { if (!list.find((c) => c.domain === p.domain)) list.push({ name: p.name, domain: p.domain, category: p.category, score: p.score, signal: p.signal }); });
    const tmp = Object.assign({}, s, { candidates: list }); const seen = new Set();
    list.forEach((c) => {
      const k = c.domain || c.name; seen.add(k);
      const p = partnerBy.get(k); const score = p && p.score != null ? p.score : c.score;
      let u = nodes.get(k); if (!u) { u = makeUnit(k); nodes.set(k, u); }
      const had = u.scored; u.fitAt.copy(onFloor(rOf(score) + (score == null ? ((hash(k) % 3) - 1) * 0.13 : 0), angleFor(tmp, c)));
      u.had = had; u.geo = c.geo || (p && p.geo) || null; u.hq = c.hq || (p && p.hq) || ""; const knew = u.person; u.person = p && p.contact && win.PartnerRadar && win.PartnerRadar.person ? win.PartnerRadar.person(p.contact) : ""; if (u.person && !knew) met = { u, t: clock.elapsedTime };
      const wasTop = u.top;
      u.top = !!p; u.rank = p ? p.rank : 0; u.scored = score != null; u.sig = !!(c.signal || (p && p.signal));
      u.name = c.name; u.score = score; u.category = c.category; paintShield(u, c);
      if (u.top !== wasTop || (u.top && u.face !== u.rank)) { u.scaleV += 3; if (u.top) { u.king.geometry = geoOf(RANKS[Math.min(4, Math.max(0, u.rank - 1))]); u.king.rotation.y = -0.5; } }
      u.face = u.rank;
    });
    for (const [k, u] of nodes) if (!seen.has(k)) { dropUnit(u); nodes.delete(k); }

    stand();

    if (s.partners.length && !hadPartners) { hadPartners = true; setTimeout(lockOn, 700); }
    if (!s.partners.length) { hadPartners = false; clearYarns(); }
    else if (lockedAt >= 0) {   // the order changed under us: string up whoever is new
      let i = 0; nodes.forEach((u) => { if (u.top && !yarns.some((y) => y.key === u.key)) makeYarn(u, 6 + i++); });
      for (let j = yarns.length - 1; j >= 0; j--) if (!yarns[j].u.top || nodes.get(yarns[j].key) !== yarns[j].u) { world.remove(yarns[j].m); yarns[j].m.geometry.dispose(); yarns.splice(j, 1); }
    }
    arm.visible = s.status === "running" && !!(sd.name || sd.domain);
  }

  function highlight(domain, on) { highlightKey = on ? domain : (highlightKey === domain ? null : highlightKey); }

  // ---------- camera: a cinematic path you can take over at any time ----------
  const cam = { yaw: 0, pitch: 0.9, dist: 20, tgt: new THREE.Vector3(0, 0.2, 0) };       // current
  const user = { yaw: 0, pitch: 0, zoom: 1, yawV: 0, pitchV: 0 };                         // offsets from the auto path
  let focusU = null, lastInput = -99;

  function touch() { lastInput = clock.elapsedTime; }
  function focus(domain) { const u = nodes.get(domain); if (!u) return; focusU = u; touch(); }
  function unfocus() { focusU = null; }

  // ---------- layout ----------
  function layout() {
    W = win.innerWidth || 1280; H = win.innerHeight || 720;
    renderer.setSize(W, H, false);
    if (renderer.domElement && renderer.domElement.style) { renderer.domElement.style.width = W + "px"; renderer.domElement.style.height = H + "px"; }
    if (composer) composer.setSize(W, H);
    camera.aspect = W / H;
    const box = doc.querySelector(".radarwrap");
    const rc = box && box.getBoundingClientRect ? box.getBoundingClientRect() : null;
    if (rc && rc.width > 10) {
      viewDx = W / 2 - (rc.left + rc.width / 2); viewDy = H / 2 - (rc.top + rc.height * 0.5);
      area = { l: Math.max(8, rc.left), r: rc.right, t: rc.top, b: rc.bottom };
      // the whole board fits its space, whichever way is tighter
      const f = 2 * Math.tan(deg(camera.fov / 2)); fitDist = Math.max((16 * H) / (f * rc.width), (14.9 * H) / (f * rc.height));
      help.style.left = (rc.left + rc.width / 2) + "px"; help.style.top = (rc.top + rc.height * 0.5) + "px";
    }
    if (W > 820) { viewDy += H * 0.052; viewDx -= W * 0.018; }   // room for the caption below and the title on the left
    if (vdx == null) { vdx = viewDx; vdy = viewDy; }
    camera.setViewOffset(W, H, vdx, vdy, W, H);
    camera.updateProjectionMatrix();
  }
  win.addEventListener("resize", layout);

  // ---------- picking and play ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const grabPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8), hitP = new THREE.Vector3();
  const UI = ".foot button,.desk,.overlay,.fcard,.wait .box";
  const onUI = (e) => !!(e.target && e.target.closest && e.target.closest(UI));
  function aim(e) { ndc.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1); ray.setFromCamera(ndc, camera); }
  function pick(e) {
    aim(e);
    const targets = [tower, band, cupBody, sleeve, saucer];
    nodes.forEach((u) => targets.push(u.top ? u.king : u.pawn, u.crown, ...(u.shield.visible ? [u.shield.userData.face] : [])));
    comps.forEach((c) => targets.push(c.mesh));
    dice.forEach((d) => targets.push(d.m));
    const hit = ray.intersectObjects(targets.filter((o) => o.visible !== false), false)[0];
    if (!hit) return null;
    const o = hit.object;
    if (o === tower || o === band) return { kind: "seed" };
    if (o === cupBody || o === sleeve || o === saucer) return { kind: "cup" };
    return o.userData.owner || null;
  }

  let down = null;   // the press in progress: where it started, what it hit, whether it became a drag
  doc.addEventListener("pointerdown", (e) => {
    if (onUI(e) || e.button > 0) return;
    const obj = pick(e); down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, obj, moved: false };
    touch();
  });
  doc.addEventListener("pointermove", (e) => {
    if (down) {
      const dx = e.clientX - down.lx, dy = e.clientY - down.ly; down.lx = e.clientX; down.ly = e.clientY;
      if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
        down.moved = true;
        if (down.obj && down.obj.kind === "unit") { down.obj.grabbed = true; doc.body.classList.add("g3grab"); hideTip(); }
      }
      if (down.moved) {
        touch();
        if (down.obj && down.obj.kind === "unit") { aim(e); if (ray.ray.intersectPlane(grabPlane, hitP)) down.obj.grabPos.copy(hitP); }
        else { user.yawV = -dx * 0.0065; user.pitchV = dy * 0.0042; user.yaw += user.yawV; user.pitch = Math.max(-0.25, Math.min(0.75, user.pitch + user.pitchV)); unfocus(); }
      }
      return;
    }
    if (onUI(e)) { setHover(null); return; }
    setHover(pick(e));
  });
  doc.addEventListener("pointerup", (e) => {
    const d = down; down = null; doc.body.classList.remove("g3grab");
    if (!d) return;
    if (d.moved) { if (d.obj && d.obj.kind === "unit") release(d.obj); return; }
    if (onUI(e)) return;
    act(d.obj);
  });
  doc.addEventListener("wheel", (e) => {
    if (onUI(e)) return;
    user.zoom = Math.max(0.5, Math.min(1.45, user.zoom * Math.exp(e.deltaY * 0.0012))); touch();
  }, { passive: true });

  function setHover(obj) {
    if (obj === hoverObj) return;
    const prev = hoverObj; hoverObj = obj;
    if (prev && prev.kind === "unit" && prev.top && win.PartnerRadar) win.PartnerRadar.hl(prev.key, false);
    if (obj && obj.kind === "unit" && obj.top && win.PartnerRadar) win.PartnerRadar.hl(obj.key, true);
    if (obj && obj.kind === "unit" && !obj.top) showTip(obj); else hideTip();
    doc.body.style.cursor = obj ? (obj.kind === "unit" ? "grab" : "pointer") : "";
  }
  function awayFrom(geo) { const h = state && state.seed && state.seed.geo; if (!h) return ""; const d = km(h, geo); return d < 15 ? ", same city" : `, ${Math.round(d / 10) * 10} km away`; }
  function showTip(u) {
    tip.innerHTML = `<b>${esc(u.name)}</b><span class="s">${u.score != null ? "Fit " + esc(u.score) + ". Click to see why" : "Not scored yet"}</span>${u.hq ? `<span class="s">${esc(u.hq)}${u.geo ? awayFrom(u.geo) : ", not on the map"}</span>` : ""}${u.sig ? '<div class="w">Fresh news</div>' : ""}`;
    tip.style.display = ""; tip._u = u;
  }
  function hideTip() { tip.style.display = "none"; tip._u = null; }

  function release(u) {
    u.grabbed = false;
    const off = !onMat(u.grabPos.x, u.grabPos.z);
    u.pos.set(u.grabPos.x, 0, u.grabPos.z); u.vel.set(0, 0, 0); u.hopT = clock.elapsedTime; u.hopH = 0.22;
    if (off) say(mapOn ? "Nice try. It goes back to its headquarters." : "Nice try. The score puts it back.");
    else if (!u.toldBack) { u.toldBack = true; say(mapOn ? "Every company stands at its headquarters. Press V to line them up by fit." : "The fit score decides where a company stands."); }
  }
  function act(obj) {
    const t = clock.elapsedTime;
    if (!obj) { if (focusU) unfocus(); return; }
    if (obj.kind === "unit") {
      if (obj.scored) { focus(obj.key); setTimeout(() => { if (focusU === obj && win.PartnerRadar) win.PartnerRadar.open(obj.key); }, reduce ? 0 : 500); }
      else { obj.hopT = t; obj.hopH = 0.35; showTip(obj); }
    } else if (obj.kind === "seed") {
      hopAll(true, 0.3, 0.07); seedSpin = t;
      seedClicks = (t - lastSeedClick < 1.2) ? seedClicks + 1 : 1; lastSeedClick = t;
      if (seedClicks === 3) say("Every company here sells to the same buyers you do.");
    } else if (obj.kind === "cup") {
      steamBoost = 1; say("Juniply started with coffee for clients. The real gap was connection.", 4200);
    } else if (obj.kind === "comp") {
      if (obj.tipped && obj.flickT < 0) obj.flickT = t;
    } else if (obj.kind === "die") {
      obj.vel.y = 4.2; obj.vel.x += (Math.random() - 0.5) * 3; obj.vel.z += (Math.random() - 0.5) * 3;
      obj.spin.set(Math.random() * 14, Math.random() * 14, Math.random() * 14); obj.settled = false;
    }
  }

  // keyboard: look around, zoom, recenter, and one well-known code
  const KONAMI = ["arrowup", "arrowup", "arrowdown", "arrowdown", "arrowleft", "arrowright", "arrowleft", "arrowright", "b", "a"]; let kIdx = 0;
  doc.addEventListener("keydown", (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName || "")) return;
    const k = e.key, kl = String(k).toLowerCase();
    kIdx = kl === KONAMI[kIdx] ? kIdx + 1 : (kl === KONAMI[0] ? (kIdx === 2 ? 2 : 1) : 0);
    if (kIdx === KONAMI.length) { kIdx = 0; rollDice(); return; }
    if (k === "ArrowLeft") { user.yaw += 0.18; touch(); unfocus(); }
    else if (k === "ArrowRight") { user.yaw -= 0.18; touch(); unfocus(); }
    else if (k === "ArrowUp") { user.pitch = Math.min(0.62, user.pitch + 0.08); touch(); }
    else if (k === "ArrowDown") { user.pitch = Math.max(-0.3, user.pitch - 0.08); touch(); }
    else if (k === "+" || k === "=") { user.zoom = Math.max(0.5, user.zoom * 0.88); touch(); }
    else if (k === "-" || k === "_") { user.zoom = Math.min(1.45, user.zoom / 0.88); touch(); }
    else if (kl === "v" && !e.ctrlKey && !e.metaKey && !e.altKey) setView();
    else if (k === "0") { user.yaw = 0; user.pitch = 0; user.zoom = 1; unfocus(); }
    else if (k === "?" || k === "/") { help.classList.toggle("show"); }
    else if (k === "Escape") unfocus();
  });

  // ---------- dice ----------
  let RBox = null; if (real) { try { RBox = (await import("three/addons/geometries/RoundedBoxGeometry.js")).RoundedBoxGeometry; } catch (e) { RBox = null; } }
  function pipTexture(n) {
    try {
      const cv = doc.createElement("canvas"); cv.width = cv.height = 128; const g = cv.getContext && cv.getContext("2d"); if (!g) return null;
      g.fillStyle = "#ece6d6"; g.fillRect(0, 0, 128, 128); g.fillStyle = n === 1 ? "#d8452f" : "#1b2730";
      const P = { 1: [[64, 64]], 2: [[36, 36], [92, 92]], 3: [[34, 34], [64, 64], [94, 94]], 4: [[36, 36], [92, 36], [36, 92], [92, 92]],
        5: [[34, 34], [94, 34], [64, 64], [34, 94], [94, 94]], 6: [[36, 32], [92, 32], [36, 64], [92, 64], [36, 96], [92, 96]] }[n];
      P.forEach(([x, y]) => { g.beginPath(); g.arc(x, y, n === 1 ? 15 : 11, 0, Math.PI * 2); g.fill(); });
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
    } catch (e) { return null; }
  }
  let dieMats = null;
  function rollDice() {
    dice.forEach((d) => world.remove(d.m)); dice.length = 0;
    if (!dieMats) dieMats = [1, 6, 2, 5, 3, 4].map((n) => { const map = pipTexture(n); return new THREE.MeshPhysicalMaterial({ color: map ? 0xffffff : C.bone, map, roughness: 0.35, clearcoat: 0.7 }); });
    const geo = RBox ? new RBox(0.5, 0.5, 0.5, 4, 0.08) : new THREE.BoxGeometry(0.5, 0.5, 0.5);
    for (let i = 0; i < 2; i++) {
      const m = shade(new THREE.Mesh(geo, dieMats)); m.position.set(-7.4, 2.4 + i * 0.4, 1.2 - i * 1.4); world.add(m);
      const d = { kind: "die", m, vel: new THREE.Vector3(7.5 + Math.random() * 2, 1.5, -0.6 + Math.random() * 1.2), spin: new THREE.Vector3(Math.random() * 16, Math.random() * 16, Math.random() * 16), settled: false };
      m.userData.owner = d; dice.push(d);
    }
    say("Finding partners shouldn't be a roll of the dice.", 3600);
  }
  const FACE_UP = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
  const qTmp = new THREE.Quaternion(), vUp = new THREE.Vector3(0, 1, 0), eTmp = new THREE.Euler(), vTmp = new THREE.Vector3();
  function stepDice(dt, t) {
    dice.forEach((d) => {
      if (d.settled) return;
      d.vel.y -= 18 * dt; d.m.position.addScaledVector(d.vel, dt);
      const onBoard = onMat(d.m.position.x, d.m.position.z), floor = (onBoard ? 0 : -BOARD_H) + 0.25;
      if (d.m.position.y < floor) {
        d.m.position.y = floor; d.vel.y = Math.abs(d.vel.y) * 0.42; d.vel.x *= 0.78; d.vel.z *= 0.78; d.spin.multiplyScalar(0.7);
        if (d.vel.y < 0.6) d.vel.y = 0;                                   // resting: no more micro-bounces
      }
      if (d.m.position.y <= floor + 0.02) { const f = Math.exp(-dt * 2.5); d.vel.x *= f; d.vel.z *= f; }   // felt friction
      eTmp.set(d.spin.x * dt, d.spin.y * dt, d.spin.z * dt); qTmp.setFromEuler(eTmp); d.m.quaternion.premultiply(qTmp);
      d.spin.multiplyScalar(Math.exp(-dt * 0.9));
      // pieces in the way get bumped
      nodes.forEach((u) => { if (u.pos && t - u.hopT > 0.5 && Math.hypot(u.pos.x - d.m.position.x, u.pos.z - d.m.position.z) < 0.55 && d.m.position.y < 0.7) { u.hopT = t; u.hopH = 0.3; } });
      const speed = d.vel.length() + d.spin.length() * 0.05;
      if (speed < 1.2 && d.m.position.y <= floor + 0.02) {
        // settle flat onto whichever face is most nearly up
        let best = FACE_UP[2], bestDot = -2;
        FACE_UP.forEach((f) => { const wy = vTmp.copy(f).applyQuaternion(d.m.quaternion).y; if (wy > bestDot) { bestDot = wy; best = f; } });
        qTmp.setFromUnitVectors(vTmp.copy(best).applyQuaternion(d.m.quaternion).normalize(), vUp).multiply(d.m.quaternion);
        d.m.quaternion.slerp(qTmp, 1 - Math.exp(-dt * 10)); d.vel.multiplyScalar(Math.exp(-dt * 6)); d.spin.multiplyScalar(Math.exp(-dt * 8));
        if (speed < 0.06) { d.settled = true; d.vel.set(0, 0, 0); }
      }
    });
  }

  // ---------- frame ----------
  const tmpV = new THREE.Vector3(), tmpA = new THREE.Vector3(), wTgt = new THREE.Vector3(), tagPos = new THREE.Vector3(), colTmp = new THREE.Color();
  function place(el, pos, dy = 0) {
    tmpV.copy(pos).project(camera);
    if (tmpV.z > 1) { el.style.visibility = "hidden"; return; }
    el.style.visibility = "";
    el.style.transform = `translate(${((tmpV.x + 1) / 2) * W}px,${((1 - tmpV.y) / 2) * H + dy}px) translate(-50%,-50%)`;
  }
  // Labels never cover each other: each wants to sit above its piece, then they are pushed apart and kept inside the board area.
  const svgNS = "http://www.w3.org/2000/svg", leads = doc.createElementNS ? doc.createElementNS(svgNS, "svg") : null;
  if (leads) { leads.id = "g3leads"; labels.prepend(leads); }
  const tagState = new Map();
  function layoutTags(dt) {
    const items = [];
    const want = (key, el, pos, dy, lead) => {
      tmpV.copy(pos).project(camera); if (tmpV.z > 1) { el.style.visibility = "hidden"; return; }
      const w = el.offsetWidth, h = el.offsetHeight; if (!w) return;
      const ax = ((tmpV.x + 1) / 2) * W, ay = ((1 - tmpV.y) / 2) * H;
      items.push({ key, el, w, h, ax, ay, x: ax, y: ay + dy, lead });
    };
    if (seedLabel.style.display !== "none") want("seed", seedLabel, seedFoot.copy(SEED_FOOT).add(seedPos), 0, false);
    nodes.forEach((u) => { if (u.top && u.tagAt) want(u.key, u.tag, u.tagAt, u.sign ? -4 : -24, true); });
    const keepIn = (o) => { o.x = Math.max(area.l + o.w / 2, Math.min(area.r - o.w / 2 - 6, o.x)); o.y = Math.max(area.t + o.h / 2, Math.min(area.b - o.h / 2, o.y)); };
    items.forEach(keepIn);
    const gap = 8;
    for (let n = 0; n < 60; n++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j], oy = (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y), ox = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (ox < oy) { const d = (a.x < b.x ? -1 : 1) * (ox / 2 + 0.5); a.x += d; b.x -= d; }
        else { const d = (a.y <= b.y ? -1 : 1) * (oy / 2 + 0.5); a.y += d; b.y -= d; }
      }
      items.forEach(keepIn);
      if (!moved) break;
    }
    let paths = ""; const k = 1 - Math.exp(-dt * 14);
    items.forEach((o) => {
      let p = tagState.get(o.key); if (!p) { p = { x: o.x, y: o.y }; tagState.set(o.key, p); }
      p.x += (o.x - p.x) * k; p.y += (o.y - p.y) * k;
      o.el.style.visibility = ""; o.el.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`;
      if (o.lead && Math.hypot(o.ax - p.x, o.ay - p.y) > o.h * 1.1) paths += `<path d="M${p.x} ${p.y}L${o.ax} ${o.ay}"/><circle cx="${o.ax}" cy="${o.ay}" r="3"/>`;
    });
    if (leads && leads._p !== paths) { leads._p = paths; leads.innerHTML = paths; }
  }
  function frame() {
    const rawDt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    const dt = t < slowUntil ? rawDt * 0.3 : rawDt;
    const afterLock = lockedAt >= 0;

    // camera: auto path plus whatever the viewer has done, eased back to the path after 9 quiet seconds
    introT = Math.min(1, introT + rawDt / 2.8);
    const ie = introT < 0.5 ? 4 * introT ** 3 : 1 - Math.pow(-2 * introT + 2, 3) / 2;
    const idle = t - lastInput > 9 && !down && !focusU;
    if (!down) { user.yaw += user.yawV; user.pitch = Math.max(-0.25, Math.min(0.75, user.pitch + user.pitchV)); user.yawV *= Math.exp(-rawDt * 5); user.pitchV *= Math.exp(-rawDt * 5); }
    if (idle) { user.yaw = wrapPi(user.yaw); const k = 1 - Math.exp(-rawDt * 0.7); user.yaw -= user.yaw * k; user.pitch -= user.pitch * k; user.zoom += (1 - user.zoom) * k; }
    const autoYaw = (reduce ? 0 : Math.sin(t * 0.08) * 0.07) + (1 - ie) * -0.7;
    const autoPitch = afterLock ? 0.86 : 0.94, autoDist = fitDist;
    let wYaw = autoYaw + user.yaw, wPitch = autoPitch + user.pitch, wDist = autoDist * user.zoom;
    wTgt.set(0, 0, 0.15); let wx = viewDx, wy = viewDy;
    if (focusU && focusU.pos) {
      wTgt.set(focusU.pos.x, 0.5, focusU.pos.z);
      const a = Math.atan2(focusU.pos.x, focusU.pos.z); wYaw = cam.yaw + wrapPi(a * 0.25 - cam.yaw); wPitch = 0.42; wDist = 6.2;
      if (doc.body.classList.contains("sheet-on") && W > 820) { wx = W * 0.33; wy = 0; }   // the dossier covers the right, so the piece moves to the left
    }
    const kc = 1 - Math.exp(-rawDt * (reduce ? 8 : 3.2));
    cam.yaw += (wYaw - cam.yaw) * kc; cam.pitch += (wPitch - cam.pitch) * kc; cam.dist += (wDist - cam.dist) * kc; cam.tgt.lerp(wTgt, kc);
    const d = cam.dist + (1 - ie) * 9, p = cam.pitch + (1 - ie) * 0.35;
    camera.position.set(cam.tgt.x + Math.sin(cam.yaw) * Math.cos(p) * d, cam.tgt.y + Math.sin(p) * d, cam.tgt.z + Math.cos(cam.yaw) * Math.cos(p) * d);
    camera.lookAt(cam.tgt);
    if (Math.abs(wx - vdx) + Math.abs(wy - vdy) > 0.5) { vdx += (wx - vdx) * kc; vdy += (wy - vdy) * kc; camera.setViewOffset(W, H, vdx, vdy, W, H); camera.updateProjectionMatrix(); }
    if (bokeh) bokeh.uniforms.focus.value = camera.position.distanceTo(cam.tgt);

    arm.rotation.y = -t * 0.95;
    seedPos.lerp(seedTgt, 1 - Math.exp(-dt * 4.5)); seed.position.copy(seedPos); seed.scale.setScalar(1 - mapK * 0.26); if (seedUnit.sign) { seedUnit.shield.position.set(0, 0.94, 0); seedUnit.shield.rotation.set(-0.2, Math.atan2(camera.position.x - seedPos.x, camera.position.z - seedPos.z), 0, "YXZ"); }
    mapK += ((mapOn ? 1 : 0) - mapK) * (1 - Math.exp(-rawDt * 3.5)); mapFade = Math.min(1, mapFade + rawDt * 2.2);
    if (mapPlane) { mapPlane.material.opacity = mapK * mapFade; mapPlane.visible = mapK > 0.01; fitPlane.material.opacity = 1 - mapK * mapFade * 0.999; }
    fitMarks.forEach((m) => { m.o.material.opacity = 0.85 * (1 - mapK); });
    mapBits.forEach((o) => { o.material.opacity = o.userData.max * mapK * easeOut((t - o.userData.born) / 0.8); }); rimBits.forEach((o) => { o.material.opacity = 0.95 * mapK; });
    seed.rotation.y = t - seedSpin < 0.9 ? easeOut((t - seedSpin) / 0.9) * Math.PI * 2 : 0;

    // steam from the cup
    steamBoost = Math.max(0, steamBoost - rawDt * 0.35);
    steam.forEach((s) => { const ph = (t * (0.18 + steamBoost * 0.25) + s.userData.ph) % 1;
      s.position.set(Math.sin(ph * 6 + s.userData.ph * 9) * 0.08, 0.6 + ph * (1.1 + steamBoost), Math.cos(ph * 5) * 0.06);
      s.scale.setScalar(0.3 + ph * (0.6 + steamBoost * 0.4)); s.material.opacity = Math.sin(ph * Math.PI) * (0.07 + steamBoost * 0.22); });

    sectorObjs.forEach((o) => { o.material.opacity = o.userData.max * (1 - mapK) * easeOut((t - o.userData.born) / 0.8); });
    for (let i = trails.length - 1; i >= 0; i--) { const x = trails[i], a = t - x.t0; x.m.material.opacity = (x.top ? 0.95 : 0.5) * Math.min(1, a / 0.3) * (1 - clamp01((a - 4.5) / 1.5)); if (a > 6) { world.remove(x.m); x.m.geometry.dispose(); x.m.material.map.dispose(); x.m.material.dispose(); trails.splice(i, 1); } }
    if (room) room.update(t, camera);

    // competitors: set on the rim, then tipped over, out of play. Click a fallen one to flick it off the board.
    comps.forEach((c) => {
      const age = t - c.t0;
      c.g.scale.setScalar(Math.max(0.001, easeOutBack(age / 0.35)));
      const tipK = bounce((age - 1.1) / 0.6), go = easeOut((age - 1.15) / 0.7);
      if (age > 1.5) c.tipped = true;
      if (age > 1.1) { qTmp.setFromAxisAngle(c.axis, tipK * Math.PI / 2); c.g.quaternion.copy(qTmp); }
      c.g.position.lerpVectors(c.pos, c.end, go);
      const over = Math.hypot(c.g.position.x, c.g.position.z) > RIM_R - 0.2;
      c.y += ((over ? -BOARD_H : 0) - c.y) * (1 - Math.exp(-dt * 14)); c.g.position.y = c.y + tipK * 0.2 + Math.sin(go * Math.PI) * 0.35;
      if (c.flickT >= 0) { const fk = t - c.flickT; c.slide = Math.min(1.1, c.slide + dt * Math.max(0, 4 - fk * 6)); c.g.position.addScaledVector(c.out, c.slide); }
    });

    // candidates and partners
    nodes.forEach((u) => {
      const age = t - u.born;
      if (!u.landed && age > 0.45) { u.landed = true; u.hopT = t; u.hopH = 0.08; }
      // spring toward the place the score gives it, with a little overshoot, like a piece slid by hand
      if (!u.grabbed) {
        vTmp.subVectors(u.target, u.pos).multiplyScalar(28).addScaledVector(u.vel, -8.5);
        u.vel.addScaledVector(vTmp, dt); u.pos.addScaledVector(u.vel, dt);
      }
      const isHl = highlightKey === u.key || hoverObj === u;
      const drop = easeOut(age / 0.45);
      const hk = (t - u.hopT) / 0.45, hop = hk >= 0 && hk < 1 ? Math.sin(hk * Math.PI) * u.hopH : 0;
      u.lift += ((isHl ? 0.16 : 0) + (u.grabbed ? 0.6 : 0) - u.lift) * (1 - Math.exp(-dt * 12));
      const px = u.grabbed ? u.grabPos.x : u.pos.x, pz = u.grabbed ? u.grabPos.z : u.pos.z;
      if (u.grabbed) {
        const gx = u._gx == null ? u.grabPos.x : u._gx, gz = u._gz == null ? u.grabPos.z : u._gz;
        u.lean.x += ((u.grabPos.x - gx) * 6 - u.lean.x) * 0.3; u.lean.y += ((u.grabPos.z - gz) * 6 - u.lean.y) * 0.3; u._gx = u.grabPos.x; u._gz = u.grabPos.z;
      } else { u.lean.multiplyScalar(Math.exp(-dt * 8)); u._gx = u._gz = null; }
      u.g.position.set(px, (1 - drop) * 3.5 + hop + u.lift, pz);
      u.g.rotation.set(u.lean.y * 0.6, isHl ? Math.sin(t * 3) * 0.08 : 0, -u.lean.x * 0.6);
      // size: a spring, so promotions pop
      const want = u.top ? 1.08 - mapK * 0.12 : (u.scored ? 0.92 : 0.8) - mapK * (u.scored ? 0.3 - clamp01(((u.score || 0) - 35) / 45) * 0.22 : 0.14), dim = afterLock && !u.top ? 0.9 : 1;
      u.scaleV += ((want * dim) - u.scaleK) * 140 * dt; u.scaleV *= Math.exp(-dt * 11); u.scaleK += u.scaleV * dt;
      u.g.scale.setScalar(Math.max(0.001, u.scaleK * Math.min(1, age / 0.2 + 0.001)));
      u.pawn.visible = !u.top && !u.sign; u.king.visible = u.top && !u.sign; u.crown.visible = u.top; u.post.visible = u.sign; u.foot.visible = u.sign && !u.top; u.king.position.y = 0.06;
      // colour: unscored pewter, scored brass; pieces left out go dark after the pick
      colTmp.copy(u.scored ? COL_SCORED : COL_NEW); if (afterLock && !u.top) colTmp.lerp(COL_OUT, isHl ? 0 : 0.4);
      u.col.lerp(colTmp, 1 - Math.exp(-dt * 4)); u.mat.color.copy(u.col); u.mat.metalness += ((u.scored ? 0.72 : 0.1) - u.mat.metalness) * (1 - Math.exp(-dt * 4)); u.mat.roughness = 0.6 - u.mat.metalness * 0.3;
      // the shield stands on the side nearest you and leans back, so the crest reads from above
      if (u.shield.visible) {
        const a = Math.atan2(camera.position.x - px, camera.position.z - pz) - u.g.rotation.y, d = u.top ? 0.4 : 0.31, k = u.top ? 0.92 : 0.82, left = afterLock && !u.top && !isHl;
        if (u.sign) { const w = u.top ? 0.92 : 0.66, up = u.top ? 0.2 : 0.14; u.post.scale.y = up + 0.1; u.post.position.y = (up + 0.1) / 2; u.shield.position.set(0, up + w * 0.5, 0); u.shield.rotation.set(-0.2, a, 0, "YXZ"); u.shield.scale.setScalar(w); u.signTop = up + w * 1.08; }
        else u.shield.position.set(Math.sin(a) * d, u.top ? 0.05 : 0.02, Math.cos(a) * d), u.shield.rotation.set(-0.3, a, 0, "YXZ"), u.shield.scale.setScalar(k);
        const m = u.shield.userData.mat, w = left ? (u.sign ? 0.82 : 0.6) : 1; m.color.setScalar(m.color.r + (w - m.color.r) * (1 - Math.exp(-dt * 4))); m.emissiveIntensity = 0.16 * m.color.r;
      }
      // why-now flag
      const fd = u.flag.userData; fd.k += ((u.sig ? 1 : 0) - fd.k) * (1 - Math.exp(-dt * 6)); u.flag.visible = fd.k > 0.02;
      if (u.flag.visible) {
        u.flag.scale.set(1, fd.k, 1); u.flag.position.set(u.sign ? (u.top ? 0.5 : 0.36) : u.top ? 0.34 : 0.26, u.sign ? (u.top ? 0.5 : 0.2) : u.top ? 0.35 : 0.1, u.sign ? -0.06 : 0); u.flag.rotation.y = -0.2;
        const pa = fd.cloth.geometry.attributes.position, b = fd.base, ph = hash(u.key) % 7;
        for (let i = 0; i < pa.count; i++) { const x = b[i * 3]; pa.setZ(i, Math.sin(x * 15 - t * 7 + ph) * 0.045 * (x / 0.4)); }
        pa.needsUpdate = true; fd.cloth.geometry.computeVertexNormals();
      }
      // top 5 tags
      if (u.top) {
        const tsig = u.rank + "|" + u.name + "|" + u.score + "|" + u.person;
        if (u.tagSig !== tsig) { u.tagSig = tsig; u.tag.innerHTML = `<span class="token">${esc(u.rank)}</span><span class="n">${esc(u.name)}${u.person ? `<small>${esc(u.person)}</small>` : ""}</span>`; }
        u.tag.style.display = ""; u.tag.classList.toggle("hl", isHl || (!!met && met.u === u && t - met.t < 3));
        (u.tagAt || (u.tagAt = new THREE.Vector3())).set(px, u.g.position.y + (u.sign && u.signTop ? u.signTop : [1.22, 0.92, 0.92, 1.2, 1.06][Math.max(0, Math.min(4, u.rank - 1))]) * u.g.scale.x, pz);
        if (u.sign) { const a = u.shield.rotation.y, o = 0.46 * u.g.scale.x; u.tagAt.x -= Math.cos(a) * o; u.tagAt.z += Math.sin(a) * o; }   // the number sits on the sign's corner, clear of the logo
      } else u.tag.style.display = "none";
      if (tip._u === u) place(tip, tagPos.set(px, u.g.position.y + 0.95 * u.g.scale.x, pz), -22);
    });

    // yarn draws itself out from the seed to each pick, and is restrung if a pick moves
    yarns.forEach((y) => {
      const off = Math.hypot(y.u.target.x - y.x, y.u.target.z - y.z) > 0.05 || Math.hypot(seedTgt.x - y.sx, seedTgt.z - y.sz) > 0.05;
      if (off && y.u.vel.length() < 0.08 && seedPos.distanceTo(seedTgt) < 0.05) {
        y.x = y.u.target.x; y.z = y.u.target.z; y.sx = seedTgt.x; y.sz = seedTgt.z; y.t0 = t; y.m.geometry.dispose(); y.m.geometry = yarnGeo(y.x, y.z);
      } else if (off) { y.m.visible = false; return; }
      const total = y.m.geometry.index ? y.m.geometry.index.count : y.m.geometry.attributes.position.count;
      y.m.geometry.setDrawRange(0, Math.floor((total / 6) * easeOut((t - y.t0) / 0.7)) * 6);
      y.m.visible = y.u.top && nodes.get(y.key) === y.u;
    });

    stepDice(dt, t);
    layoutTags(rawDt);

    if (composer) composer.render(rawDt); else renderer.render(scene, camera);
    if (!host.classList.contains("on")) host.classList.add("on");
    raf(frame);
  }

  layout();
  const api = { update, reset, highlight, lockOn, layout, focus, unfocus, rollDice, setView, scene, nodes, comps, yarns, dice, _act: act, ready: Promise.resolve(roomIn) };
  win.__radar3d = api;
  if (win.__radarState) update(win.__radarState);
  doc.body.classList.add("g3ready");
  setTimeout(layout, 50); setTimeout(layout, 600);
  raf(frame);
  return api;
}
