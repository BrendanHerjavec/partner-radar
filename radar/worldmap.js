// The real map under the pieces. Outlines: Natural Earth (public domain). City positions: GeoNames (CC BY 4.0), added by places.py.
// The map is a Lambert equal-area view centred on the companies in the run, so a run in Ontario and a run across Europe both fill the table.
const D = Math.PI / 180;
const vec = ([la, lo]) => [Math.cos(la * D) * Math.cos(lo * D), Math.cos(la * D) * Math.sin(lo * D), Math.sin(la * D)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const n = Math.hypot(...a) || 1; return a.map((x) => x / n); };
const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));

export const loadWorld = (url = "assets/geo/map.json") => fetch(url).then((r) => { if (!r.ok) throw new Error("no map"); return r.json(); });
export const km = (a, b) => ang(vec(a), vec(b)) * 6371;

// the smallest circle on the globe that holds every point, with a little room around it
export function fitView(points, { min = 4, room = 1.1, reach = 4.75 } = {}) {
  const vs = points.map(vec); if (!vs.length) return null;
  let c = vs[0]; for (let i = 1; i < 400; i++) { let far = vs[0], fd = -1; vs.forEach((v) => { const d = ang(c, v); if (d > fd) { fd = d; far = v; } }); c = unit(c.map((x, k) => x + (far[k] - x) / (i + 1))); }
  const rad = Math.min(105 * D, Math.max(min * D, Math.max(...vs.map((v) => ang(c, v))) * room));
  return { c, lat: Math.asin(c[2]), lon: Math.atan2(c[1], c[0]), rad, k: reach / (2 * Math.sin(rad / 2)) };
}
export const holds = (view, points) => points.every((p) => ang(view.c, vec(p)) <= view.rad * 1.001);

// [lat, lon] -> [x, z] on the table. North is the far side.
export function project(view, la, lo) {
  const p = la * D, dl = lo * D - view.lon, sp = Math.sin(p), cp = Math.cos(p), s0 = Math.sin(view.lat), c0 = Math.cos(view.lat);
  const cc = s0 * sp + c0 * cp * Math.cos(dl); let x = cp * Math.sin(dl), y = c0 * sp - s0 * cp * Math.cos(dl);
  const h = Math.hypot(x, y) || 1e-9, r = 2 * Math.sin(Math.min(Math.acos(Math.max(-1, Math.min(1, cc))), 150 * D) / 2) * view.k;
  return [(x / h) * r, (-y / h) * r];
}

export function paintMap(g, S, U, view, world, R = 5.42) {
  const trace = (list, close) => { g.beginPath(); list.forEach((q) => { for (let i = 0; i < q.length; i += 2) { const [x, z] = project(view, q[i + 1] / 100, q[i] / 100); i ? g.lineTo(S / 2 + x * U, S / 2 + z * U) : g.moveTo(S / 2 + x * U, S / 2 + z * U); } if (close) g.closePath(); }); };
  g.save(); g.beginPath(); g.arc(S / 2, S / 2, R * U, 0, 7); g.clip(); g.lineJoin = "round";
  g.globalAlpha = 1; g.fillStyle = "#16293a"; g.fillRect(0, 0, S, S);
  trace(world.land, true);
  g.strokeStyle = "#9cc3dd"; for (const [w, a] of [[0.34, 0.07], [0.2, 0.1], [0.09, 0.16]]) { g.globalAlpha = a; g.lineWidth = w * U; g.stroke(); }   // shallow water
  g.globalAlpha = 1; g.fillStyle = "#4f5a49"; g.fill("evenodd");
  trace(world.lakes, true); g.fillStyle = "#16293a"; g.fill("evenodd"); g.strokeStyle = "#ece6d6"; g.globalAlpha = 0.5; g.lineWidth = 0.014 * U; g.stroke();
  if (view.rad < 50 * D) { trace(world.states); g.globalAlpha = 0.34; g.lineWidth = 0.014 * U; g.setLineDash([0.07 * U, 0.05 * U]); g.stroke(); }
  trace(world.borders); g.globalAlpha = 0.85; g.lineWidth = 0.026 * U; g.setLineDash([0.16 * U, 0.07 * U]); g.stroke(); g.setLineDash([]);
  trace(world.land, true); g.globalAlpha = 0.9; g.lineWidth = 0.024 * U; g.stroke();
  g.restore();
}

// Offices share cities, so pieces are nudged apart until none overlap. pieces: [{x, z, r, fixed}], changed in place.
export function spread(pieces, R = 5.0) {
  pieces.forEach((p, i) => { p.hx = p.x; p.hz = p.z; if (!p.fixed) { p.x += Math.cos(i * 2.4) * 0.02; p.z += Math.sin(i * 2.4) * 0.02; } });
  for (let n = 0; n < 400; n++) {
    let hit = false;
    for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
      const a = pieces[i], b = pieces[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-6, o = a.r + b.r - d; if (o <= 0.004) continue;
      hit = true; const wa = a.fixed ? 0 : b.fixed ? 1 : 0.5, wb = b.fixed ? 0 : 1 - wa;
      a.x -= (dx / d) * o * wa; a.z -= (dz / d) * o * wa; b.x += (dx / d) * o * wb; b.z += (dz / d) * o * wb;
    }
    pieces.forEach((p) => { if (p.fixed) return; if (n < 200) { p.x += (p.hx - p.x) * 0.02; p.z += (p.hz - p.z) * 0.02; } const h = Math.hypot(p.x, p.z); if (h > R) { p.x *= R / h; p.z *= R / h; } });
    if (!hit && n > 200) break;
  }
  return pieces;
}
