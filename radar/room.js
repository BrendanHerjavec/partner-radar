// The map room: a stone hall with an oak staff table, lit by braziers, candles and moonlight.
// Stone, wood and props are CC0 scans from Poly Haven, stored in assets/. If one fails to load, the rest still shows.
import * as THREE from "three";

const A = 23, SIDES = 8, SIDE_W = 2 * A * Math.tan(Math.PI / SIDES), FLOOR_Y = -5.2, WALL_H = 19;
const TABLE_W = 23, TABLE_D = 16.4;

export async function buildRoom({ scene, renderer, tableY, reduce }) {
  const room = new THREE.Group(); scene.add(room);
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const texL = new THREE.TextureLoader(), gltfL = new GLTFLoader();
  const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

  const mat = (name, rx, ry, extra = {}) => {
    const t = (k, srgb) => {
      const x = texL.load(`assets/tex/${name}_${k}.jpg`);
      x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(rx, ry); x.anisotropy = aniso;
      if (srgb) x.colorSpace = THREE.SRGBColorSpace;
      return x;
    };
    return new THREE.MeshStandardMaterial({ map: t("diff", true), normalMap: t("nor"), roughnessMap: t("rough"), ...extra });
  };
  const M_WALL = mat("castle_wall_slates", SIDE_W / 8, WALL_H / 8, { color: 0xb9b3a8 });
  const M_TRIM = mat("medieval_blocks_02", 0.2, 0.2, { color: 0xc9c1b2 });
  const M_SHAFT = mat("castle_wall_slates", 1, 3, { color: 0xbdb5a6 });
  const M_THIN = mat("monastery_stone_floor", 0.4, 4, { color: 0xbdb5a6 });
  const M_FLOOR = mat("monastery_stone_floor", 9, 9, { color: 0x9a9388 });
  const M_TABLE = mat("wood_table_worn", 2.9, 2, { color: 0x9fb0a0 });
  const M_EDGE = mat("dark_wooden_planks", 3, 0.2, { color: 0x9a7a5c });
  const M_IRON = new THREE.MeshStandardMaterial({ color: 0x2b2a29, roughness: 0.45, metalness: 0.85 });
  const add = (parent, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; parent.add(o); return o; };

  // ---------- floor and the war table ----------
  const floor = add(room, new THREE.CircleGeometry(A * 1.1, 48), M_FLOOR, 0, FLOOR_Y, 0); floor.rotation.x = -Math.PI / 2;
  const top = add(room, new THREE.PlaneGeometry(TABLE_W, TABLE_D), M_TABLE, 0, tableY, 0); top.rotation.x = -Math.PI / 2;
  add(room, new THREE.BoxGeometry(TABLE_W, 0.75, TABLE_D), M_EDGE, 0, tableY - 0.376, 0);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      add(room, new THREE.BoxGeometry(1.2, -FLOOR_Y - 0.7, 1.2), M_EDGE, x * (TABLE_W / 2 - 1.6), FLOOR_Y / 2 - 0.4, z * (TABLE_D / 2 - 1.5));
      add(room, new THREE.BoxGeometry(1.5, 0.82, 0.08), M_IRON, x * (TABLE_W / 2 - 0.72), tableY - 0.39, z * (TABLE_D / 2 + 0.01));   // iron corner straps
      add(room, new THREE.BoxGeometry(0.08, 0.82, 1.5), M_IRON, x * (TABLE_W / 2 + 0.01), tableY - 0.39, z * (TABLE_D / 2 - 0.72));
    }
  }

  // ---------- flames ----------
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
  const toTex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };
  const flameTex = (() => {
    const [c, g] = canvas(64, 128);
    const gr = g.createRadialGradient(32, 92, 2, 32, 78, 50);
    gr.addColorStop(0, "#fff6d8"); gr.addColorStop(0.25, "#ffc766"); gr.addColorStop(0.6, "rgba(240,104,24,.75)"); gr.addColorStop(1, "rgba(160,40,0,0)");
    g.fillStyle = gr; g.filter = "blur(2px)"; g.beginPath(); g.moveTo(32, 6);
    g.bezierCurveTo(38, 44, 58, 62, 54, 94); g.bezierCurveTo(50, 122, 14, 122, 10, 94); g.bezierCurveTo(6, 62, 26, 44, 32, 6); g.fill();
    return toTex(c);
  })();
  const flames = [], lights = [];
  function flame(parent, x, y, z, h, gain = 2.2) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: new THREE.Color(gain, gain * 0.86, gain * 0.7), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.center.set(0.5, 0.06); s.position.set(x, y, z); parent.add(s); flames.push({ s, h, p: rand() * 50 });
  }
  function fireLight(parent, x, y, z, power, dist, color = 0xffa866) {
    const l = new THREE.PointLight(color, power, dist, 2); l.position.set(x, y, z); parent.add(l); lights.push({ l, power, p: rand() * 50 });
  }

  // ---------- gothic stonework ----------
  const arch = (w, h, shape = new THREE.Shape()) => {       // a pointed arch, feet at y = 0
    const spring = h - Math.sin(Math.PI / 3) * w, hw = w / 2;
    shape.moveTo(-hw, 0); shape.lineTo(-hw, spring); shape.absarc(hw, spring, w, Math.PI, (Math.PI * 2) / 3, true);
    shape.absarc(-hw, spring, w, Math.PI / 3, 0, true); shape.lineTo(hw, 0); shape.closePath(); return shape;
  };
  const archRing = (w, h, t, depth) => {
    const s = arch(w + t * 2, h + t); s.holes.push(arch(w, h - 0.01, new THREE.Path()));
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 2, curveSegments: 20 });
  };
  const G_BIG = archRing(13.4, 17, 0.7, 0.9), G_BIG2 = archRing(12.2, 16, 0.4, 0.5), G_WIN = archRing(3, 10, 0.4, 0.5);
  const G_PANE = new THREE.ShapeGeometry(arch(3, 10), 20);
  const glassTex = (() => {
    const [c, g] = canvas(256, 768);
    const tones = ["#9fc4cf", "#86b0bd", "#b7d2d4", "#7aa69f", "#93bba8", "#c8d8cf"];
    g.strokeStyle = "#11181a"; g.lineWidth = 4;
    for (let y = -1; y < 25; y++) for (let x = -1; x < 9; x++) {
      const cx = x * 32 + (y % 2 ? 16 : 0), cy = y * 32; g.fillStyle = rand() < 0.05 ? "#cf8a5e" : tones[Math.floor(rand() * tones.length)];
      g.beginPath(); g.moveTo(cx, cy - 32); g.lineTo(cx + 16, cy); g.lineTo(cx, cy + 32); g.lineTo(cx - 16, cy); g.closePath(); g.fill(); g.stroke();
    }
    g.fillStyle = "#11181a"; g.fillRect(122, 0, 12, 768); [190, 400, 610].forEach((y) => g.fillRect(0, y, 256, 9));
    const t = toTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 3, 1 / 10); t.offset.set(0.5, 0); return t;
  })();
  const M_GLASS = new THREE.MeshBasicMaterial({ map: glassTex, color: new THREE.Color(0.62, 0.74, 0.82) });

  const bannerTex = (bg, fg) => {
    const [c, g] = canvas(256, 640);
    g.fillStyle = bg; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 0); g.lineTo(256, 540); g.lineTo(128, 640); g.lineTo(0, 540); g.fill();
    g.strokeStyle = fg; g.lineWidth = 7; g.beginPath(); g.moveTo(16, 0); g.lineTo(16, 530); g.lineTo(128, 616); g.lineTo(240, 530); g.lineTo(240, 0); g.stroke();
    g.lineWidth = 9; [74, 46].forEach((r) => { g.beginPath(); g.arc(128, 250, r, 0, 7); g.stroke(); });
    g.fillStyle = fg; g.beginPath(); g.arc(128, 250, 17, 0, 7); g.fill();
    for (let i = 0; i < 8; i++) { g.save(); g.translate(128, 250); g.rotate((i * Math.PI) / 4); g.beginPath(); g.moveTo(-9, -80); g.lineTo(0, -108); g.lineTo(9, -80); g.fill(); g.restore(); }
    g.globalCompositeOperation = "source-atop";
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(0,0,0,${rand() * 0.16})`; g.fillRect(rand() * 256, rand() * 640, 2, 5); }
    return toTex(c);
  };
  const B_BLUE = bannerTex("#2f4763", "#d8c79a"), B_RUST = bannerTex("#8f4526", "#e6d5ab");
  function banner(g, x, y, w, h, map) {
    const geo = new THREE.PlaneGeometry(w, h, 16, 12), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 4.2) * 0.13 * (1 - p.getY(i) / h));
    geo.computeVertexNormals();
    add(g, geo, new THREE.MeshStandardMaterial({ map, roughness: 0.95, alphaTest: 0.5, side: THREE.DoubleSide }), x, y, 1.15);
    const rod = add(g, new THREE.CylinderGeometry(0.07, 0.07, w + 0.6, 10), M_IRON, x, y + h / 2, 1.15); rod.rotation.z = Math.PI / 2;
  }

  // ---------- props ----------
  const cache = new Map(), jobs = [];
  const load = (name) => { if (!cache.has(name)) cache.set(name, gltfL.loadAsync(`assets/models/${name}/${name}.gltf`).then((g) => g.scene)); return cache.get(name); };
  // size is the prop's longest side, in board units. It stands on y, centred on x and z.
  function prop(parent, name, size, x, y, z, o = {}) {
    jobs.push(load(name).then((src) => {
      let m = src.clone(true);
      if (o.only) { const n = m.getObjectByName(o.only); if (!n) throw new Error("no part " + o.only); m = new THREE.Group(); m.add(n); }
      const tilt = new THREE.Group(); tilt.add(m); tilt.rotation.set(o.rx || 0, 0, o.rz || 0);
      const g = new THREE.Group(); g.add(tilt); g.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(g, true), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      tilt.position.set(-c.x, -b.min.y, -c.z); g.scale.setScalar(size / Math.max(s.x, s.y, s.z)); g.position.set(x, y, z); g.rotation.y = o.ry || 0;
      g.traverse((n) => { if (n.isMesh) { n.castShadow = !!o.shadow; n.receiveShadow = true; if (n.material.map) n.material.map.anisotropy = aniso; } });
      parent.add(g); if (o.done) o.done(g);
    }).catch((e) => console.warn("Prop skipped:", name, e.message)));
  }

  // ---------- the eight walls ----------
  const walls = [], G_WALL = new THREE.PlaneGeometry(SIDE_W + 0.4, WALL_H);
  const windows = (g) => [-3.9, 0, 3.9].forEach((x) => { add(g, G_WIN, M_TRIM, x, 2.6, 0.05); add(g, G_PANE, M_GLASS, x, 2.6, 0.12); });
  const brazier = (g, x, z, lit) => {
    add(g, new THREE.CylinderGeometry(0.35, 0.75, 3.4, 8), M_SHAFT, x, 1.7, z);
    prop(g, "stone_fire_pit", 2.5, x, 3.3, z);
    for (let i = 0; i < 6; i++) flame(g, x + (i - 2.5) * 0.27, 4.0, z + (rand() - 0.5) * 0.7, 1.2 + rand() * 0.6 + (1 - Math.abs(i - 2.5) / 2.5) * 1.1, 0.62);
    if (lit) fireLight(g, x, 6.2, z + 1.4, 190, 26, 0xffb47c);
  };
  function bookcase(g, x) {
    prop(g, "wooden_bookshelf_worn", 8.6, x, 0, 1.5, { done: (o) => {
      // find the shelf boards: big upward-facing areas at one height
      const inv = new THREE.Matrix4().copy(o.matrix).invert(), bins = new Map(), box = new THREE.Box3(), A3 = new THREE.Vector3(), B3 = new THREE.Vector3(), C3 = new THREE.Vector3();
      o.updateMatrixWorld(true); inv.copy(o.matrixWorld).invert();
      o.traverse((m) => {
        if (!m.isMesh) return; const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count, M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
        for (let i = 0; i < n; i += 3) {
          [A3, B3, C3].forEach((v, k) => { v.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(M).multiplyScalar(o.scale.x); box.expandByPoint(v); });
          const y = (A3.y + B3.y + C3.y) / 3, nrm = B3.sub(A3).cross(C3.sub(A3)), area = nrm.length() / 2;
          if (nrm.y > area * 1.9) { const k = Math.round(y / 0.12); bins.set(k, (bins.get(k) || 0) + area); }
        }
      });
      const w = box.max.x - box.min.x, d = box.max.z - box.min.z, ys = [...bins].filter(([, a]) => a > w * d * 0.3).map(([k]) => k * 0.12).sort((a, b) => a - b).filter((y, i, l) => !i || y - l[i - 1] > 0.6);
      ys.slice(0, -1).forEach((y, i) => { const room4 = ys[i + 1] - y; prop(g, "book_encyclopedia_set_01", Math.min(w * 0.72, room4 * 2), x + (i % 2 ? 0.35 : -0.35), y + 0.04, 1.6); });
    } });
  }
  const dress = [
    (g) => { prop(g, "large_castle_door", 11.5, 0, 0, 0.5); prop(g, "kite_shield", 2.9, -5.2, 6.2, 0.7); prop(g, "kite_shield", 2.9, 5.2, 6.2, 0.7); brazier(g, -6, 3.6, true); brazier(g, 6, 3.6, true); },
    (g) => { bookcase(g, -3.6); bookcase(g, 3.6); banner(g, 0, 10, 2.6, 7, B_BLUE); prop(g, "wooden_barrels_01", 5, -7.4, 0, 4.2, { ry: 0.5 }); },
    (g) => { windows(g); prop(g, "gothic_statue", 7.5, 6.7, 0, 2.6, { ry: -0.3 }); prop(g, "treasure_chest", 3.6, -2, 0, 3, { ry: 0.2 }); },
    (g) => { prop(g, "wine_barrel_01", 4.2, -3.4, 0, 2.6); prop(g, "wine_barrel_01", 4.2, 0.6, 0, 2.6, { ry: 1 }); prop(g, "wooden_barrels_01", 5, 5.4, 0, 3); banner(g, 0, 10, 3, 7.6, B_RUST); },
    (g) => { windows(g); brazier(g, -7, 3, true); brazier(g, 7, 3, false); },
    (g) => { banner(g, -4, 9, 2.8, 7.4, B_BLUE); banner(g, 4, 9, 2.8, 7.4, B_BLUE); prop(g, "bull_head", 4, 0, 8, 1); prop(g, "treasure_chest", 4, 0, 0, 2.6); },
    (g) => { windows(g); prop(g, "gothic_statue", 7.5, -6.7, 0, 2.6, { ry: 0.3 }); },
    (g) => { bookcase(g, 3.8); banner(g, -3.4, 8.6, 3, 7.8, B_RUST); add(g, new THREE.CylinderGeometry(1, 1.2, 3.2, 8), M_SHAFT, -3.4, 1.6, 2.4); prop(g, "marble_bust_01", 2.6, -3.4, 3.2, 2.4); },
  ];
  for (let i = 0; i < SIDES; i++) {
    const g = new THREE.Group(), ry = (i * Math.PI * 2) / SIDES;
    g.rotation.y = ry; g.position.set(-Math.sin(ry) * A, FLOOR_Y, -Math.cos(ry) * A); room.add(g);
    add(g, G_WALL, M_WALL, 0, WALL_H / 2, 0);
    add(g, G_BIG, M_TRIM, 0, 0, 0.1); add(g, G_BIG2, M_TRIM, 0, 0, 0.05);
    add(g, new THREE.BoxGeometry(SIDE_W, 0.9, 0.7), M_TRIM, 0, 0.45, 0.3);
    // a clustered column on this wall's right-hand corner
    const cx = SIDE_W / 2; add(g, new THREE.CylinderGeometry(0.95, 0.95, WALL_H, 20), M_SHAFT, cx, WALL_H / 2, 0.9);
    for (let k = 0; k < 4; k++) { const a = Math.PI * (0.1 + k * 0.27); add(g, new THREE.CylinderGeometry(0.28, 0.28, WALL_H, 12), M_THIN, cx + Math.cos(a) * 1.15, WALL_H / 2, 0.9 + Math.sin(a) * 1.15); }
    [[1.95, 0.5, 0.25], [1.65, 0.5, 0.75], [1.6, 0.35, 12.5]].forEach(([r, h, y]) => add(g, new THREE.CylinderGeometry(r, r * 1.06, h, 8), M_TRIM, cx, y, 0.9));
    dress[i](g); walls.push({ g, x: g.position.x / A, z: g.position.z / A });
  }
  // moonlight through the windows on both sides
  for (const s of [-1, 1]) { const m = new THREE.SpotLight(0x9fc3da, 900, 48, 0.5, 0.9, 2); m.position.set(s * (A - 1), 13, 0); m.target.position.set(-s * 4, FLOOR_Y, 0); room.add(m, m.target); }

  // ---------- on the table: what a game night leaves around the board ----------
  const T = tableY;   // x to the right, z toward the viewer; the battle map covers about 13.6 by 9.6 in the middle
  const put = (name, size, x, z, o = {}) => { prop(room, name, size, x, T, z, { shadow: true, ...o }); };
  function candles(x, z, ry, lit) {
    put("brass_candleholders", 2.9, x, z, { ry, done: (g) => {
      g.updateMatrixWorld(true);
      ["01", "02", "03"].forEach((n) => {
        const o = g.getObjectByName("brass_candleholder_" + n); if (!o) return;
        const b = new THREE.Box3().setFromObject(o, true), minY = b.min.y + (b.max.y - b.min.y) * 0.68, pts = [], tips = [];
        o.traverse((m) => { if (!m.isMesh) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (v.y > minY) pts.push(v); } });
        pts.sort((p, q) => q.y - p.y);
        for (const v of pts) { if (tips.length < 7 && !tips.some((q) => Math.hypot(q.x - v.x, q.z - v.z) < 0.3)) tips.push(v); }
        tips.forEach((v) => flame(room, v.x, v.y - 0.03, v.z, 0.34, 2.4));
      });
    } });
    if (lit) fireLight(room, x, T + 3.6, z, 26, 11, 0xffa050);
  }
  // a commander's things, pushed to the edges so the map stays clear
  candles(-8.9, -6.6, 0.4, true); candles(7.1, -5.7, -0.5, true);
  put("horse_statue_01", 2.7, 4.4, -7.1, { ry: -0.5 });
  put("book_encyclopedia_set_01", 2.6, -9.9, 1.2, { ry: 1.1 });
  put("seadogs_compass", 1.25, 6.5, 4.9, { ry: -0.5 });
  put("vintage_binocular", 1.9, -8.2, 4.4, { ry: 0.7 });
  put("antique_estoc", 5.6, -0.6, -7.5, { rx: Math.PI / 2, ry: Math.PI / 2 + 0.1 });
  put("brass_goblets", 1.4, 8.3, 1.6, { only: "brass_goblet_01" });

  // an old map on the left of the table
  {
    const [c, g] = canvas(768, 512); g.fillStyle = "#c9ad78"; g.fillRect(0, 0, 768, 512);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(90,55,20,${rand() * 0.05})`; g.beginPath(); g.arc(rand() * 768, rand() * 512, rand() * 46, 0, 7); g.fill(); }
    g.strokeStyle = "#4a3018"; g.lineWidth = 3; g.strokeRect(22, 22, 724, 468); g.strokeRect(30, 30, 708, 452);
    for (let k = 0; k < 4; k++) {
      g.lineWidth = 3 - k * 0.6; g.beginPath();
      for (let a = 0; a <= 64; a++) { const t = (a / 64) * Math.PI * 2, r = 165 - k * 30 + Math.sin(t * 5) * 20 + Math.cos(t * 3) * 24; g.lineTo(340 + Math.cos(t) * r * 1.4, 260 + Math.sin(t) * r * 0.95); }
      g.stroke();
    }
    g.setLineDash([10, 9]); g.strokeStyle = "#8f3d1c"; g.lineWidth = 5; g.beginPath(); g.moveTo(170, 350); g.bezierCurveTo(260, 180, 400, 380, 520, 190); g.stroke();
    g.font = "700 54px Georgia"; g.fillStyle = "#8f3d1c"; g.fillText("X", 515, 195);
    const geo = new THREE.PlaneGeometry(3.6, 2.4, 20, 8), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.02 + Math.pow(Math.abs(p.getX(i)) / 1.8, 6) * 0.22);
    geo.computeVertexNormals();
    const x = -9.4, z = -0.4, m = add(room, geo, new THREE.MeshStandardMaterial({ map: toTex(c), roughness: 0.95, side: THREE.DoubleSide }), x, T, z);
    m.rotation.set(-Math.PI / 2, 0, 0.5); m.castShadow = true;
  }

  const k = reduce ? 0 : 1;
  return {
    group: room,
    ready: Promise.all(jobs),
    update(t, camera) {
      // walls between the camera and the board step out of the way
      for (const w of walls) w.g.visible = camera.position.x * w.x + camera.position.z * w.z < A - 5;
      for (const f of flames) {
        const n = Math.sin(t * 9 + f.p) * 0.5 + Math.sin(t * 15.7 + f.p * 2) * 0.5;
        f.s.scale.set(f.h * (0.5 - n * 0.03 * k), f.h * (1 + n * 0.13 * k), 1); f.s.material.rotation = Math.sin(t * 3.1 + f.p) * 0.06 * k;
      }
      for (const l of lights) l.l.intensity = l.power * (1 + k * (Math.sin(t * 7.3 + l.p) * 0.05 + Math.sin(t * 12.9 + l.p * 3) * 0.05));
    },
  };
}
