'use strict';
// Rutina de limpieza: reescribe un programa para que, en cada espera de la pistola, la grata limpie los cordones recién depositados.
// Sirve para cualquier origen (pieza 3D, paramétrico, Python o G-code). Cada bloque queda entre marcas, así que se puede quitar sin perder el original.
const K = require('../web/shared/efector'), { parse, n3 } = require('./gcode'), { resolverEsperas } = require('./colisiones');
const G = Math.PI / 180, MARCA = /\(LIMPIEZA CON GRATA \| ESPERA ([\d.]+)\)[\s\S]*?\(FIN LIMPIEZA\)\n?/g;
const tiene = t => t.includes('(LIMPIEZA CON GRATA | ESPERA');
const quitar = t => t.replace(MARCA, (_, p) => +p > 0 ? `G04 P${p}\n` : '');

/** Ángulos U y V que ponen el eje de la grata en la dirección a, lo más cerca posible de vPrev. */
function angulos(a, vPrev) {
  const t = Math.acos(Math.min(1, a[2])) / G; if (t < 1) return { u: 0, v: vPrev }; const th = Math.atan2(a[1], a[0]) / G;
  const [v, u] = [[th, t], [th - 180, -t], [th + 180, -t]].filter(o => Math.abs(o[0]) <= 90.001).sort((p, q) => Math.abs(p[0] - vPrev) - Math.abs(q[0] - vPrev))[0]; return { u, v };
}
/** Postura de la grata para limpiar el cordón depositado con la punta en p: centro de las cerdas y dirección del eje. */
function postura(p, solidos, cfg, k0 = 1) {
  const g = cfg.machine.grata, so = cfg.process.standoff, pen = cfg.limpieza.penetracion;
  for (const q of solidos) {                                          // junto a una pared: vertical, con el borde de las cerdas en el rincón e inclinada al lado contrario de la pistola
    const cx = Math.min(q.max[0], Math.max(q.min[0], p.x)), cy = Math.min(q.max[1], Math.max(q.min[1], p.y)), d = Math.hypot(p.x - cx, p.y - cy);
    if (d < 1e-6 || d > g.radio || q.max[2] < p.z + 5 || p.z - q.min[2] > 12) continue;
    const n = [(p.x - cx) / d, (p.y - cy) / d], t = q.max[2] - q.min[2] > 75 ? 0 : 12 * G, R = g.radio;
    return { a: [-n[0] * Math.sin(t), -n[1] * Math.sin(t), Math.cos(t)], F: [cx + n[0] * (R * Math.cos(t) + 1), cy + n[1] * (R * Math.cos(t) + 1), q.min[2] + 0.8 + R * Math.sin(t)] };
  }
  const w = K.eje(p.b, p.c), k = so + pen, F = [p.x - w[0] * k, p.y - w[1] * k, p.z - w[2] * k];
  // Misma inclinación que llevó la pistola, limitada para que el borde bajo de la copa no toque el sustrato
  const t = k0 * Math.min(Math.abs(p.b), Math.asin(Math.max(0, Math.min(1, (F[2] - 1) / g.radio))) / G); return { a: t < 4 ? [0, 0, 1] : K.eje(Math.sign(p.b) * t, p.c), F };
}

/** Mayor fracción de la inclinación con la que el borde bajo de la copa no se clava en otro cordón de la misma capa. */
function fraccion(t, todos, sol, cfg) {
  const R = cfg.machine.grata.radio, inc = t.filter(s => Math.abs(s.b) > 3); if (!inc.length) return 1;
  for (const k of [1, 0.75, 0.5, 0.25]) if (inc.every(s => { const { a, F } = postura(s, sol, cfg, k); return todos.every(q => { const x = q.x - F[0], y = q.y - F[1]; return x * x + y * y > R * R || q.z - cfg.process.standoff - (F[2] - (a[0] * x + a[1] * y) / a[2]) < 3; }); })) return k;
  return 0;
}

function insertar(text, cfg, off = { z: 0 }) {
  const c = cfg.limpieza, m = cfg.machine.muneca, g = cfg.machine.grata; text = quitar(text);
  if (/\bG\s*(20|91)(?![\d.])/i.test(text.replace(/\([^)]*\)|;.*/g, ''))) throw new Error('la rutina de limpieza necesita un programa en milímetros y coordenadas absolutas (G21 G90)');
  const segs = parse(text, cfg.gcode), lines = text.split('\n'), sol = segs.solidos, solTop = Math.max(0, ...sol.map(q => q.max[2])), zMax = cfg.machine.axes.z.max - (off.z || 0), zUtil = zMax - (m.activa ? m.dz : 0);
  const antes = new Map(), rep = new Map(); let pend = [], cur = null, p = null, f = null, rap = false, fin = null, capa = 0;
  const B = m.activa ? Math.min(60, m.bMax) : 0, siguiente = i => segs.slice(i + 1).find(s => s.t === 'move');

  const bloque = (est, raw, i) => {
    const o = [`(LIMPIEZA CON GRATA | ESPERA ${raw})`], q = est.p, tope = Math.max(...pend.flat().map(s => s.z)), zh = Math.min(zUtil, Math.max(q.z, solTop, tope) + 40);
    o.push(`G0 Z${n3(zh)}`, `G04 P0 (HASTA ${n3(c.temp)} C)`, 'M64 P0');
    let v = K.GUARDADA.v, ult = null; const tramos = [];
    for (const t of pend) {
      let T = null, ant = null; const k0 = fraccion(t, pend.flat().filter(s => s.z >= tope - 1), sol, cfg);
      for (const s of t) {
        if (s.z < tope - 1) { T = null; continue; }                   // solo la superficie recién depositada
        if (ant && T && Math.hypot(s.x - ant.x, s.y - ant.y) < 0.3) continue; ant = s;
        const { a, F } = postura(s, sol, cfg, k0), A = angulos(a, v); if (!T || Math.abs(A.v - v) > 60) { if (T) T.push({ F, u: T[T.length - 1].u, v: T[T.length - 1].v }); T = []; tramos.push(T); } v = A.v; T.push({ F, ...A });
      }
    }
    const pos = (s, dz) => { const e = K.puntaPara([s.F[0], s.F[1], Math.min(s.F[2] + dz, zMax + g.dz)], s.u, s.v, B, 0, m, g); return `X${n3(e.x)} Y${n3(e.y)} Z${n3(e.z)} U${n3(s.u)} V${n3(s.v)}`; };
    for (const T of tramos.filter(t => t.length > 1)) {
      const alto = Math.max(25, solTop - T[0].F[2] + 12);
      o.push(`G0 ${pos(T[0], alto)}${B && !ult ? ` B${n3(B)} C0` : ''}`, `G1 ${pos(T[0], 0)} F1200`); T.slice(1).forEach((s, k) => o.push(`G1 ${pos(s, 0)}${k ? '' : ` F${n3(c.avance)}`}`)); ult = T[T.length - 1]; o.push(`G0 ${pos(ult, alto)}`);
    }
    o.push('M65 P0', `G0 U${K.GUARDADA.u} V${K.GUARDADA.v}`, `G0 X${n3(q.x)} Y${n3(q.y)} Z${n3(zh)}${B ? ` B${n3(q.b)} C${n3(q.c)}` : ''}`);
    const s = siguiente(i); if (s && s.z === q.z && !/Z/i.test(lines[s.line - 1].replace(/\(.*?\)/g, ''))) o.push(`G0 Z${n3(q.z)}`);
    if (est.f != null) o.push(`G1 F${n3(est.f)}`); if (est.rap) o.push('G0');
    o.push('(FIN LIMPIEZA)'); pend = []; return ult ? o : null;
  };
  segs.forEach((s, i) => {
    if (s.t === 'move') {
      if (s.arc && !s.rapid && s.from.x != null) { if (!cur) pend.push(cur = [{ ...s.from }]); cur.push({ x: s.x, y: s.y, z: s.z, b: s.b, c: s.c }); capa = s.layer; } else cur = null;
      p = { x: s.x, y: s.y, z: s.z, b: s.b, c: s.c }; if (!s.rapid) f = s.f; rap = s.rapid;
    } else if (s.t === 'arc') {
      if (!s.on) { cur = null; fin = { p, f, rap, line: s.line, i }; }
      else if (pend.length && fin && s.layer > capa) { const o = bloque(fin, 0, fin.i); if (o) antes.set(fin.line + 1, o); }     // cambio de capa sin espera
    } else if (s.t === 'dwell' && !s.arc && s.s >= 2 && pend.length) {
      const raw = (lines[s.line - 1].match(/P\s*([\d.]+)/i) || [0, 0])[1], o = bloque({ p, f, rap }, raw, i); if (o) rep.set(s.line, o);
    }
  });
  if (pend.length && fin) { const o = bloque(fin, 0, fin.i); if (o) antes.set(fin.line + 1, o); }                                      // la última capa también se limpia
  const out = []; lines.forEach((l, k) => { if (antes.has(k + 1)) out.push(...antes.get(k + 1)); if (rep.has(k + 1)) out.push(...rep.get(k + 1)); else out.push(l); }); if (antes.has(lines.length + 1)) out.push(...antes.get(lines.length + 1));
  return resolverEsperas(out.join('\n'), cfg);
}
module.exports = { insertar, quitar, tiene };
