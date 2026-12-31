'use strict';
const K = require('../web/shared/efector');
// Revisión geométrica del programa: zonas de exclusión y choque de la pistola (boquilla y cuerpo) o del alambre con lo ya depositado.
// Trabaja en coordenadas de máquina sobre un mapa de alturas. Es una comprobación aproximada: no sustituye la prueba en vacío.
function colisiones(segs, cfg, off = { z: 0 }) {
  const m = cfg.machine, a = m.antorcha, zonas = m.zonas || [], out = [], P = cfg.process, so = P.standoff || 0, wr = 2.5;
  const mv = segs.filter(s => s.t === 'move' && s.from.x != null && s.from.y != null && s.from.z != null && s.x != null && s.z != null); if (!mv.length) return out;
  let L = 0; for (const s of mv) L += Math.hypot(s.x - s.from.x, s.y - s.from.y, s.z - s.from.z);
  const paso = Math.max(2, L / 150000), ax = m.axes, c = Math.max(2, (ax.x.max - ax.x.min) / 400), nx = Math.ceil((ax.x.max - ax.x.min) / c) + 1, ny = Math.ceil((ax.y.max - ax.y.min) / c) + 1;
  const H = new Float32Array(nx * ny).fill(-Infinity), rep = {}, z0 = off.z || 0; let maxH = -Infinity; const w = m.muneca || {}, g = m.grata, su = cfg.sustrato, rG = a.radioBoquilla;
  const llenar = (q, h) => { for (let j = Math.max(0, Math.ceil((q.min[1] - ax.y.min) / c)); j <= Math.min(ny - 1, (q.max[1] - ax.y.min) / c); j++) for (let i = Math.max(0, Math.ceil((q.min[0] - ax.x.min) / c)); i <= Math.min(nx - 1, (q.max[0] - ax.x.min) / c); i++) if (H[j * nx + i] < h) H[j * nx + i] = h; if (h > maxH) maxH = h; };
  if (su && su.activo) llenar({ min: [su.x - su.L / 2, su.y - su.W / 2], max: [su.x + su.L / 2, su.y + su.W / 2] }, su.espesor - 0.01);
  for (const q of segs.solidos || []) llenar(q, q.max[2]);
  const aviso = (k, sev, line, msg) => { rep[k] = (rep[k] || 0) + 1; if (rep[k] === 1) out.push({ sev, line, msg }); };
  const disco = r => { const d = [], n = Math.ceil(r / c); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (Math.hypot(i, j) * c <= r) d.push([i, j]); return d; };
  const dB = disco(a.radioBoquilla), dC = disco(a.radioCuerpo), dW = disco(wr), dG = g ? disco(g.radio - 2) : [], DG = g ? [[0, g.radio - 2], [25, 31], [45, 12], [80, 24], [g.L, 45], [g.L + 25, 20]].map(([h, r]) => [h, r, disco(r)]) : [], dI = [[13, rG], [30, rG], [50, 14], [75, 14], [100, 14]];
  const alto = (D, i, j) => { let h = -Infinity; for (const [u, v] of D) { const x = i + u, y = j + v; if (x >= 0 && y >= 0 && x < nx && y < ny && H[y * nx + x] > h) h = H[y * nx + x]; } return h; };
  for (const s of mv) {
    const d = [s.x - s.from.x, s.y - s.from.y, s.z - s.from.z], l = Math.hypot(...d), n = Math.max(1, Math.ceil(l / paso), Math.ceil(Math.max(Math.abs(s.u - s.from.u), Math.abs(s.v - s.from.v)) / 6));
    for (let k = 1; k <= n; k++) {
      const x = s.from.x + d[0] * k / n, y = s.from.y + d[1] * k / n, z = s.from.z + d[2] * k / n, i = Math.round((x - ax.x.min) / c), j = Math.round((y - ax.y.min) / c);
      const b = s.from.b + (s.b - s.from.b) * k / n || 0, cc = s.from.c + (s.c - s.from.c) * k / n || 0;
      if (g) {
        const u = s.from.u + (s.u - s.from.u) * k / n, v = s.from.v + (s.v - s.from.v) * k / n, p = K.grata({ x, y, z, b, c: cc, u, v }, w, g), A = p.a, sn = Math.sqrt(Math.max(0, 1 - A[2] * A[2])), tol = s.grata && (!s.rapid || Math.hypot(d[0], d[1]) < 1) ? 3 + 5 * sn : 0, ic = q => Math.round((q - ax.x.min) / c), jc = q => Math.round((q - ax.y.min) / c);
        if (maxH > p.z - g.radio) {
          let mal = false; const i0 = ic(p.x), j0 = jc(p.y);
          if (A[2] > 0.3) for (const [q, t] of dG) { const i = i0 + q, j = j0 + t; if (i >= 0 && j >= 0 && i < nx && j < ny && H[j * nx + i] > p.z - (A[0] * q * c + A[1] * t * c) / A[2] + tol) { mal = true; break; } }
          for (const [h, r, D] of DG) if (!mal && (h || A[2] <= 0.3)) { const pz = p.z + A[2] * h - r * sn; if (maxH > pz && alto(D, ic(p.x + A[0] * h), jc(p.y + A[1] * h)) > pz + tol) mal = true; }
          if (mal) aviso('g', 'error', s.line, s.grata ? 'La grata o su motor chocan con la pieza durante la limpieza' : 'La grata guardada choca con la pieza');
        }
        for (const q of zonas) if (p.z - g.radio * Math.sqrt(1 - Math.min(1, A[2] * A[2])) < q.max[2] && Math.hypot(Math.max(q.min[0] - p.x, 0, p.x - q.max[0]), Math.max(q.min[1] - p.y, 0, p.y - q.max[1])) < g.radio) aviso('gz' + q.nombre, 'error', s.line, `La grata entra en la zona de exclusión «${q.nombre}»`);
        const X = K.ejes({ x, y, z, b, c: cc }, w).x; if (Math.abs(v) < 70 && (X < ax.x.min + 45 || X > ax.x.max - 45)) aviso('gc', 'error', s.line, 'La grata girada queda demasiado cerca de las columnas del pórtico');
      }
      for (const q of zonas) {
        const dx = Math.max(q.min[0] - x, 0, x - q.max[0]), dy = Math.max(q.min[1] - y, 0, y - q.max[1]), r = Math.hypot(dx, dy);
        if (z < q.max[2] && (r < 1e-9 || (r < a.radioBoquilla && z + a.alturaBoquilla < q.max[2]) || (r < a.radioCuerpo && z + a.alturaCuerpo < q.max[2]))) aviso('z' + q.nombre, 'error', s.line, `La pistola entra en la zona de exclusión «${q.nombre}»`);
      }
      if (maxH > z + 0.3 || maxH > z + a.alturaBoquilla) {
        if (i >= 0 && j >= 0 && i < nx && j < ny && H[j * nx + i] > z + 0.3) aviso(s.arc ? 'wa' : 'wt', s.arc ? 'warn' : 'error', s.line, s.arc ? 'Se deposita por debajo de material ya colocado: el alambre toca un cordón anterior' : 'Un desplazamiento atraviesa material ya depositado: suba la Z de salto');
        if (Math.abs(b) > 5) {                                            // pistola inclinada: se revisa por tramos a lo largo de su eje
          const u = K.eje(b, cc), sb = Math.abs(Math.sin(b * Math.PI / 180)), cb = Math.cos(b * Math.PI / 180);
          for (const [h, r] of dI) { const pz = z + u[2] * h - r * sb; if (maxH > pz && alto(disco(r * cb), Math.round((x + u[0] * h - ax.x.min) / c), Math.round((y + u[1] * h - ax.y.min) / c)) > pz) { aviso('b', 'error', s.line, 'La pistola inclinada choca con la pieza o el sustrato'); break; } }
        } else if (alto(dB, i, j) > z + a.alturaBoquilla) aviso('b', 'error', s.line, 'La boquilla choca con material ya depositado');
        else if (maxH > z + a.alturaCuerpo && alto(dC, i, j) > z + a.alturaCuerpo) aviso('c', 'error', s.line, 'El cuerpo de la pistola choca con material ya depositado');
      }
      if (s.arc && !s.rapid && su && su.activo && (Math.abs(x - su.x) > su.L / 2 || Math.abs(y - su.y) > su.W / 2)) aviso('su', 'warn', s.line, 'Se deposita fuera del sustrato: agrande la placa o muévala');
      if (s.arc && !s.rapid) { const top = Math.max(z0, z - so); for (const [u, v] of dW) { const p = i + u, q = j + v; if (p >= 0 && q >= 0 && p < nx && q < ny && H[q * nx + p] < top) H[q * nx + p] = top; } if (top > maxH) maxH = top; }
    }
  }
  return out;
}
/** Consignas del programa contra los límites duros del proceso. */
function consignas(segs, cfg) {
  const l = cfg.process.limits, out = [], visto = new Set(), e = (k, line, msg) => { if (!visto.has(k)) { visto.add(k); out.push({ sev: 'error', line, msg }); } };
  for (const s of segs) {
    if (s.t === 'set') {
      if (s.set.V != null && !(s.set.V >= l.vMin && s.set.V <= l.vMax)) e('V', s.line, `Voltaje de ${s.set.V} V fuera de los límites del equipo (${l.vMin}–${l.vMax} V)`);
      if (s.set.WFS != null && !(s.set.WFS >= l.wfsMin && s.set.WFS <= l.wfsMax)) e('W', s.line, `Alambre a ${s.set.WFS} m/min fuera de los límites del equipo (${l.wfsMin}–${l.wfsMax} m/min)`);
    } else if (s.t === 'move' && s.arc && !s.rapid && s.f != null && !(s.f > 0 && s.f <= l.avanceMax)) e('F', s.line, `Avance de soldadura de ${s.f} mm/min fuera del límite (${l.avanceMax} mm/min)`);
  }
  return out;
}
/** Acumulación térmica por capa con el modelo concentrado del gemelo (misma ecuación que la simulación en vivo). */
function termica(segs, cfg, esperas) {
  const p = cfg.process, T = p.thermal, gc = require('./gcode'), capas = []; let V = p.setV, W = p.setWfs, t = T.tAmb, tt = 0, E = 0, alambre = 0, tArc = 0, act = 0, pico = t;
  const av = (dt, arc) => { if (!(dt > 0)) return; const q = arc ? p.arcEfficiency * V * (30 + 31 * W) : 0, inf = T.tAmb + q * T.tau / (T.mEff * T.cp); t = inf + (t - inf) * Math.exp(-dt / T.tau); tt += dt; if (arc) { E += V * (30 + 31 * W) * dt; alambre += W * dt / 60; tArc += dt; } if (t > pico) pico = t; };
  for (const s of segs) {
    if (s.t === 'set') { if (s.set.V > 0) V = s.set.V; if (s.set.WFS > 0) W = s.set.WFS; }
    else if (s.t === 'dwell') { let d = s.s; if (esperas && s.hasta) { d = t > s.hasta && s.hasta > T.tAmb ? Math.ceil(T.tau * Math.log((t - T.tAmb) / (s.hasta - T.tAmb))) : 0; esperas.push([s.line, d]); } av(d, s.arc); }
    else if (s.t === 'move' && s.from.x != null && s.x != null) {
      if (s.arc && !s.rapid && s.layer > act) { act = s.layer; capas.push({ capa: act, inicio: +t.toFixed(1), t: +tt.toFixed(0) }); }
      av(gc.durar(s, cfg), s.arc);
    }
  }
  const area = Math.PI * (p.wireDiameter / 2) ** 2, max = capas.reduce((a, c) => Math.max(a, c.inicio), T.tAmb);
  return { capas, maxInicio: max, pico: +pico.toFixed(0), energiaMJ: +(E / 1e6).toFixed(3), alambreM: +alambre.toFixed(2), masaKg: +(alambre * 1000 * area * p.wireDensity * 1e-9).toFixed(3), gasL: +(tArc / 60 * p.setGas).toFixed(0) };
}
/** Escribe en el programa el tiempo que el modelo calcula para cada «G04 P0 (HASTA T C)». */
function resolverEsperas(text, cfg) {
  const gc = require('./gcode'), E = []; termica(gc.parse(text, cfg.gcode), cfg, E); if (!E.length) return text;
  const L = text.split('\n'), k = cfg.gcode.dwellUnits === 'ms' ? 1000 : 1; for (const [n, s] of E) L[n - 1] = L[n - 1].replace(/P\s*[\d.]+/, 'P' + s * k); return L.join('\n');
}
module.exports = { resolverEsperas, colisiones, consignas, termica };
