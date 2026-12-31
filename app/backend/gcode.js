'use strict';
const K = require('../web/shared/efector');
// G-code: analizador (subconjunto Mach3), asignación de capas, diagnóstico de seguridad, estadísticas y generador paramétrico.

const NUM_WORDS = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20 };
const IGNORE = new Set(['G17', 'G21', 'G40', 'G49', 'G54', 'G61', 'G64', 'G80', 'G90.1', 'G91.1', 'G94', 'M6', 'M7', 'M8', 'M9']);

/**
 * Convierte texto G-code en segmentos:
 *  move  {from, x, y, z, f, rapid, arc, line, layer}   (arc = estado del arco durante el movimiento)
 *  dwell {s, arc, line, layer} / arc {on, line} / set {set, line}
 * Devuelve el arreglo de segmentos con la propiedad `notes` (avisos del análisis léxico).
 */
function parse(text, gc = {}) {
  const arcOn = (gc.arcOn || 'M3').toUpperCase(), arcOff = (gc.arcOff || 'M5').toUpperCase();
  const dwellK = gc.dwellUnits === 'ms' ? 0.001 : 1;
  const segs = [], notes = [], unknown = new Map();
  let p = { x: null, y: null, z: null, b: 0, c: 0, ...K.GUARDADA }, grata = false; const solidos = []; let f = null, abs = true, modal = 0, arc = false, k = 1, commentLayers = 0;
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], line = i + 1;
    const comments = [...raw.matchAll(/\(([^)]*)\)/g)].map(m => m[1]);
    const noPar = raw.replace(/\([^)]*\)/g, ''), sc = noPar.indexOf(';');
    if (sc >= 0) comments.push(noPar.slice(sc + 1));
    for (const c0 of comments) {
      const c = c0.trim(); let m;
      if ((m = c.match(/^capa\s+([a-záéíóúñ\d]+)/i))) {
        const w = m[1].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        const n = /^\d+$/.test(w) ? +w : NUM_WORDS[w]; if (n) { commentLayers++; segs.push({ t: 'layerTag', n, line }); }
      } else if (/^SOLIDO\b/i.test(c)) {                                // pieza ya presente en la mesa: X0 Y0 Z0 X1 Y1 Z1
        const v = (c.match(/-?\d+(\.\d+)?/g) || []).map(Number); if (v.length === 6) solidos.push({ min: v.slice(0, 3), max: v.slice(3) });
      } else if (/^SET\b/i.test(c)) {
        const set = {}; for (const kv of c.matchAll(/(\w+)=([-\d.]+)/g)) set[kv[1]] = +kv[2];
        segs.push({ t: 'set', set, line });
      }
    }
    const s = (sc >= 0 ? noPar.slice(0, sc) : noPar).toUpperCase().replace(/%/g, '').trim();
    if (!s) continue;
    const w = {}, codes = [];
    for (const m of s.matchAll(/([A-Z])\s*([-+]?\d*\.?\d+)|([-+]?\d*\.?\d+)/g)) {
      if (m[3] != null) { notes.push({ sev: 'error', line, msg: `Número "${m[3]}" sin letra de eje: la línea «${raw.trim()}» se ejecuta sin esa coordenada` }); continue; }
      if (m[1] === 'G' || m[1] === 'M') codes.push(m[1] + (+m[2])); else w[m[1]] = +m[2];
    }
    let end = false, dwellLine = false;
    for (const c of codes) {
      if (c === 'G90') abs = true; else if (c === 'G91') abs = false;
      else if (c === 'G20') { k = 25.4; notes.push({ sev: 'info', line, msg: 'G20: programa en pulgadas, convertido a milímetros' }); }
      else if (c === 'G21') k = 1;
      else if (['G0', 'G1', 'G2', 'G3'].includes(c)) modal = +c.slice(1);
      else if (c === 'G4') { dwellLine = true; const h = /HASTA\s+(\d+(?:\.\d+)?)\s*C/i.exec(comments.join(' ')); segs.push({ t: 'dwell', s: (w.P ?? 0) * dwellK, line, arc, ...(h ? { hasta: +h[1] } : {}) }); }
      else if ((c === 'M64' || c === 'M65') && !(w.P > 0)) { grata = c === 'M64'; segs.push({ t: 'grata', on: grata, line }); }
      else if (c === arcOn) { segs.push({ t: 'arc', on: true, line, was: arc }); arc = true; }
      else if (c === arcOff) { segs.push({ t: 'arc', on: false, line, was: arc }); arc = false; }
      else if (c === 'M30' || c === 'M2') end = true;
      else if (!IGNORE.has(c) && !unknown.has(c)) unknown.set(c, line);
    }
    if (w.F != null) f = w.F * k;
    if (!dwellLine && ['X', 'Y', 'Z', 'B', 'C', 'U', 'V'].some(a => w[a] != null)) {
      const q = { ...p };
      for (const a of ['x', 'y', 'z']) { const v = w[a.toUpperCase()]; if (v != null) q[a] = (abs || q[a] == null ? 0 : q[a]) + v * k; }
      for (const a of ['b', 'c', 'u', 'v']) { const v = w[a.toUpperCase()]; if (v != null) q[a] = (abs ? 0 : q[a]) + v; }
      const push = (a, b) => segs.push({ t: 'move', from: { ...a }, x: b.x, y: b.y, z: b.z, b: b.b, c: b.c, u: b.u, v: b.v, ...(grata ? { grata } : {}), f: modal === 0 ? null : f, rapid: modal === 0, arc, line });
      if ((modal === 2 || modal === 3) && p.x != null && p.y != null) {
        let cx, cy;
        if (w.R != null) {                                            // arco por radio
          const r = w.R * k, dx = q.x - p.x, dy = q.y - p.y, dd = Math.hypot(dx, dy), h = Math.sqrt(Math.max(0, r * r - dd * dd / 4));
          const sgn = (modal === 2) === (r > 0) ? -1 : 1; cx = p.x + dx / 2 - sgn * h * dy / dd; cy = p.y + dy / 2 + sgn * h * dx / dd;
        } else { cx = p.x + (w.I || 0) * k; cy = p.y + (w.J || 0) * k; }
        const r = Math.hypot(p.x - cx, p.y - cy); let a0 = Math.atan2(p.y - cy, p.x - cx), a1 = Math.atan2(q.y - cy, q.x - cx);
        if (modal === 2) { while (a1 >= a0 - 1e-9) a1 -= 2 * Math.PI; } else { while (a1 <= a0 + 1e-9) a1 += 2 * Math.PI; }
        const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) * r / 1.0)); let prev = { ...p };
        for (let j = 1; j <= n; j++) {
          const a = a0 + (a1 - a0) * j / n, pt = j === n ? { ...q } : { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), z: p.z == null ? q.z : p.z + ((q.z ?? p.z) - p.z) * j / n, b: p.b + (q.b - p.b) * j / n, c: p.c + (q.c - p.c) * j / n, u: q.u, v: q.v };
          push(prev, pt); prev = pt;
        }
      } else push(p, q);
      p = q;
    }
    if (end) break;
  }
  for (const [c, line] of unknown) notes.push({ sev: 'info', line, msg: `Código ${c} no interpretado por el gemelo (se omite en la vista previa)` });
  assignLayers(segs);
  segs.notes = notes; segs.solidos = solidos; segs.commentLayers = commentLayers;
  return segs;
}

/** Capas por nivel de Z de los cordones (robusto ante comentarios mal numerados). */
function assignLayers(segs) {
  const weld = segs.filter(s => s.t === 'move' && s.arc && !s.rapid && s.z != null);
  const r = z => Math.round(z * 20) / 20;
  let levels = [...new Set(weld.map(s => r(s.z)))].sort((a, b) => a - b), key;
  if (levels.length <= 400) { const map = new Map(levels.map((z, i) => [z, i + 1])); key = z => map.get(r(z)); }
  else { const z0 = levels[0]; key = z => Math.floor(z - z0) + 1; }          // trayectorias en espiral: franjas de 1 mm
  let next = weld.length ? key(weld[weld.length - 1].z) : 0;
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    if (s.t === 'move' && s.arc && !s.rapid && s.z != null) next = key(s.z);
    s.layer = next;
  }
  let prev = 0, ult = 0;                                                   // el enfriamiento y la limpieza pertenecen a la capa que se limpia
  segs.forEach((s, i) => { if (s.t === 'move' && s.arc && !s.rapid) { prev = s.layer; ult = i; } else if (prev && (s.grata || s.t === 'grata')) { for (let k = i; k > ult && segs[k].layer !== prev; k--) segs[k].layer = prev; } });
}

/** Velocidad efectiva [mm/min] respetando la velocidad admisible de cada eje. */
function feedLimit(d, f, axes) {
  const L = Math.hypot(d[0], d[1], d[2]); if (L < 1e-9) return f; let v = f / 60;
  ['x', 'y', 'z'].forEach((a, i) => { const c = Math.abs(d[i]) / L; if (c > 1e-9 && axes) v = Math.min(v, axes[a].vmax / c); });
  return v * 60;
}

/** Duración [s] de un movimiento: la mayor entre el recorrido de la punta y el giro de la muñeca. */
function durar(s, cfg) {
  if (s.from.x == null || s.x == null) return 0; const m = cfg.machine && cfg.machine.muneca, rap = (cfg.gcode && cfg.gcode.rapidFeed) || 1500;
  const d = [s.x - s.from.x, s.y - (s.from.y ?? s.y), (s.z ?? 0) - (s.from.z ?? s.z ?? 0)], t = Math.hypot(...d) / (feedLimit(d, s.rapid ? rap : (s.f || 100), cfg.machine && cfg.machine.axes) / 60);
  const g = cfg.machine && cfg.machine.grata, tg = g ? Math.max(Math.abs(s.u - s.from.u), Math.abs(s.v - s.from.v)) / g.vmax : 0;
  return Math.max(t, tg, m && m.activa ? Math.max(Math.abs(s.b - s.from.b), Math.abs(s.c - s.from.c)) / m.vmax : 0);
}

function stats(segs, cfg) {
  let lArc = 0, lTot = 0, tArc = 0, tTot = 0, tDwell = 0, layers = 0, nArc = 0, nLimp = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const s of segs) {
    layers = Math.max(layers, s.layer || 0);
    if (s.t === 'arc' && s.on && !s.was) nArc++;
    if (s.t === 'grata' && s.on) nLimp++;
    if (s.t === 'dwell') { tTot += s.s; tDwell += s.s; if (s.arc) tArc += s.s; }
    if (s.t === 'move' && s.from.x != null && s.x != null) {
      const d = [s.x - s.from.x, s.y - (s.from.y ?? s.y), (s.z ?? 0) - (s.from.z ?? s.z ?? 0)], L = Math.hypot(...d);
      const t = durar(s, cfg);
      lTot += L; tTot += t;
      if (s.arc) { lArc += L; tArc += t; }
      if (s.arc && !s.rapid) { for (const p of [s.from, s]) ['x', 'y', 'z'].forEach((a, i) => { if (p[a] != null) { lo[i] = Math.min(lo[i], p[a]); hi[i] = Math.max(hi[i], p[a]); } }); }
    }
  }
  const pr = cfg.process, area = Math.PI * (pr.wireDiameter / 2) ** 2;
  const masa = pr.setWfs * 1000 / 60 * tArc * area * pr.wireDensity * 1e-9;
  for (const q of segs.solidos || []) for (const v of [q.min, q.max]) [0, 1].forEach(i => { lo[i] = Math.min(lo[i], v[i]); hi[i] = Math.max(hi[i], v[i]); });
  return { layers, nArc, nLimp, lArc: Math.round(lArc), lTot: Math.round(lTot), tArc: Math.round(tArc), tTot: Math.round(tTot), tDwell: Math.round(tDwell),
    masaKg: +masa.toFixed(3), bbox: isFinite(lo[0]) ? { min: lo, max: hi } : null };
}

/** Diagnóstico de seguridad y coherencia. `off` = origen de pieza en coordenadas de máquina. */
function lint(segs, cfg, off = { x: 0, y: 0, z: 0 }) {
  const out = [...(segs.notes || [])], ax = cfg.machine.axes, count = {};
  const add = (kind, sev, line, msg) => { count[kind] = (count[kind] || 0) + 1; if (count[kind] <= 12) out.push({ sev, line, msg }); };
  let arc = false, lastOn = 0, fWarn = false; const outAxis = {}, w = cfg.machine.muneca || {};
  for (const s of segs) {
    if (s.t === 'arc') {
      if (s.on && arc) add('m3', 'error', s.line, `M3 con el arco ya encendido desde la línea ${lastOn}: falta un M5 antes de esta línea`);
      if (s.on) lastOn = s.line; arc = s.on;
    } else if (s.t === 'dwell' && arc && s.s > 2) add('dw', 'error', s.line, `Espera de ${s.s} s con el arco encendido (desde la línea ${lastOn})`);
    else if (s.t === 'move') {
      if (s.rapid && arc) add('g0', 'error', s.line, `G0 con el arco encendido (desde la línea ${lastOn}): depositaría material durante el desplazamiento rápido`);
      if (!s.rapid && arc && s.from.z != null && s.z - s.from.z > 5) add('up', 'warn', s.line, `Subida de ${(s.z - s.from.z).toFixed(1)} mm en Z con el arco encendido`);
      if (!s.rapid && s.f == null && !fWarn) { fWarn = true; add('f', 'warn', s.line, 'G1 sin avance F definido'); }
      if (s.rapid && !s.grata && !s.b && s.z != null && s.z <= 0 && (s.from.z == null || s.from.z > s.z)) add('z0', 'warn', s.line, `G0 baja hasta Z${s.z} (Z0 de pieza): la pistola llega a la superficie; confirme que es intencional`);
      if ((s.b || s.c) && !w.activa) { if (!count.bc) add('bc', 'error', s.line, 'El programa inclina la pistola (B/C): elija la muñeca de 2 ejes en Operación'); }
      else if (Math.abs(s.b) > w.bMax + 1e-6 || Math.abs(s.c) > w.cMax + 1e-6) add('bcl', 'error', s.line, `Muñeca fuera de su giro: B${s.b} C${s.c} (se admite B ±${w.bMax}°, C ±${w.cMax}°)`);
      const g = cfg.machine.grata; if (g && (Math.abs(s.u) > g.uMax + 1e-6 || Math.abs(s.v) > g.vMax + 1e-6)) add('uv', 'error', s.line, `Grata fuera de su giro: U${s.u} V${s.v} (se admite U ±${g.uMax}°, V ±${g.vMax}°)`);
      const e = K.ejes({ x: s.x ?? 0, y: s.y ?? 0, z: s.z ?? 0, b: s.b, c: s.c }, w);
      for (const a of ['x', 'y', 'z']) {
        if (s[a] == null || outAxis[a]) continue; const m = e[a] + off[a];
        if (m < ax[a].min - 1e-6 || m > ax[a].max + 1e-6) { outAxis[a] = true; add('lim' + a, 'error', s.line, `Eje ${a.toUpperCase()} fuera del recorrido: ${m.toFixed(1)} mm en máquina (recorrido ${ax[a].min}–${ax[a].max} mm)${s.grata ? ' porque la grata no alcanza este cordón. Mueva el origen de pieza o desactive la rutina de limpieza.' : '. Mueva el origen de pieza.'}`); }
      }
    }
  }
  if (arc) add('end', 'error', lastOn, `El programa termina con el arco encendido (M3 de la línea ${lastOn} sin M5)`);
  for (const [k, n] of Object.entries(count)) if (n > 12) out.push({ sev: 'info', line: 0, msg: `… y ${n - 12} avisos más del mismo tipo` });
  const rank = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev] || a.line - b.line);
}

/** Copia de los segmentos trasladados al sistema de máquina. */
function offsetSegs(segs, off) {
  const tr = p => ({ ...p, x: p.x == null ? null : p.x + off.x, y: p.y == null ? null : p.y + off.y, z: p.z == null ? null : p.z + off.z });
  const r = segs.map(s => s.t === 'move' ? { ...s, ...tr(s), from: tr(s.from) } : s), v = [off.x, off.y, off.z];
  r.solidos = (segs.solidos || []).map(q => ({ min: q.min.map((n, i) => n + v[i]), max: q.max.map((n, i) => n + v[i]) })); return r;
}

const n3 = v => (+v).toFixed(3).replace(/\.?0+$/, '').replace(/^-0$/, '0');

/** Junta en T: una placa vertical sobre el sustrato y un cordón de filete por cada lado, con la pistola inclinada hacia afuera. */
function filete(P, gc, maq) {
  const on = gc.arcOn || 'M3', off = gc.arcOff || 'M5', e = P.espPlaca, B = P.angFilete, r = Math.PI / 180, s = P.z0, alto = P.altoPlaca + 30, l = P.L / 2, o = ['%', `(DT-WAAM | filete en T | ${P.L} mm por lado | pistola a ${B} grados)`,
    `(SOLIDO ${[P.x0 - l - 10, P.y0 - e / 2, 0, P.x0 + l + 10, P.y0 + e / 2, P.altoPlaca].map(n3).join(' ')})`, `(SET V=${n3(P.V)} WFS=${n3(P.wfs)})`, 'G21 G90', `G0 X${n3(P.x0 - l)} Y${n3(P.y0)} Z${n3(alto)} B0 C90`, `G1 F${n3(P.vSold)}`, '(CAPA 1)'];
  for (const k of [1, -1]) {
    const y = P.y0 + k * (e / 2 + s * Math.sin(B * r)), z = s * Math.cos(B * r), a = P.x0 - k * l, b = P.x0 + k * l;
    o.push(`(LADO ${k > 0 ? 'A' : 'B'})`, `G0 X${n3(a)} Y${n3(y)} Z${n3(alto)} B${n3(k * B)} C90`, `G0 Z${n3(z)}`, on, ...(P.tInicio > 0 ? [`G04 P${n3(P.tInicio)}`] : []), `G1 X${n3(b)}`, ...(P.tCrater > 0 ? [`G04 P${n3(P.tCrater)}`] : []), off, `G0 Z${n3(alto)}`);
    if (k > 0 && P.tEspera > 0) o.push('(ENFRIAMIENTO)', `G04 P${n3(P.tEspera)}`);
  }
  o.push(`G0 X${n3(P.x0)} Y${n3(P.y0)} B0`, 'M30', '%'); return o.join('\n');
}
/** Programa en posición de ejes, para controladores que no compensan la muñeca: divide cada giro en pasos de 2°. */
function sinCompensar(segs, cfg) {
  const m = cfg.machine.muneca, o = ['%', '(DT-WAAM | posicion de EJES X Y Z B C, y de la grata U V, sin compensacion en el control)', 'G21 G90'], on = cfg.gcode.arcOn || 'M3', off = cfg.gcode.arcOff || 'M5'; let f = null;
  for (const s of segs) {
    if (s.t === 'set') o.push(`(SET ${Object.entries(s.set).map(([k, v]) => k + '=' + v).join(' ')})`); else if (s.t === 'arc') o.push(s.on ? on : off); else if (s.t === 'grata') o.push(s.on ? 'M64 P0' : 'M65 P0');
    else if (s.t === 'dwell') o.push(`G04 P${n3(s.s * (cfg.gcode.dwellUnits === 'ms' ? 1000 : 1))}${s.hasta ? ` (HASTA ${s.hasta} C)` : ''}`);
    else if (s.t === 'move' && s.x != null && s.y != null && s.z != null) {
      const a = s.from, n = a.x == null ? 1 : Math.max(1, Math.ceil(Math.max(Math.abs(s.b - a.b), Math.abs(s.c - a.c), Math.abs(s.u - a.u), Math.abs(s.v - a.v)) / 2));
      for (let i = 1; i <= n; i++) { const u = k => n === 1 ? s[k] : a[k] + (s[k] - a[k]) * i / n, e = K.ejes({ x: u('x'), y: u('y'), z: u('z'), b: u('b'), c: u('c') }, m); o.push(`${s.rapid ? 'G0' : 'G1'} X${n3(e.x)} Y${n3(e.y)} Z${n3(e.z)} B${n3(u('b'))} C${n3(u('c'))} U${n3(u('u'))} V${n3(u('v'))}${!s.rapid && s.f !== f ? ` F${n3(f = s.f)}` : ''}`); }
    }
  }
  return o.concat('M30', '%').join('\n');
}

/** Programa paramétrico en coordenadas de pieza. Geometrías centradas en (x0, y0). */
function generate(q, gc = {}, maq = null) {
  const on = gc.arcOn || 'M3', off = gc.arcOff || 'M5';
  const P = Object.assign({ forma: 'muro', L: 150, W: 60, D: 80, orient: 'Y', capas: 10, hCapa: 2, cordones: 1, paso: 5,
    x0: 0, y0: 0, z0: 4, vSold: 240, V: 18, wfs: 4, tInicio: 0.3, tCrater: 0.3, retroceso: 1, tEspera: 45, 
    espPlaca: 6, altoPlaca: 60, angFilete: 45, zSeguro: 15, zigzag: true, rotarInicio: true }, q);
  if (P.forma === 'filete') return filete(P, gc, maq);
  const wr = !!(maq && maq.muneca && maq.muneca.activa);
  const o = ['%', `(DT-WAAM | ${P.forma} | ${P.capas} capas x ${P.hCapa} mm | ${P.cordones} cordon(es))`, `(SET V=${n3(P.V)} WFS=${n3(P.wfs)})`, 'G21 G90', `G0 Z${n3(P.z0 + P.zSeguro)}`, `G1 F${n3(P.vSold)}`];
  const pass = (pts, z) => {
    o.push(`G0 X${n3(pts[0][0])} Y${n3(pts[0][1])}${wr ? ` Z${n3(z + P.zSeguro)} B0 C0` : ''}`, `G0 Z${n3(z)}`, on);
    if (P.tInicio > 0) o.push(`G04 P${n3(P.tInicio)}`);
    pts.slice(1).forEach(p => o.push(`G1 X${n3(p[0])} Y${n3(p[1])}`));
    if (P.retroceso > 0 && pts.length > 1) {                     // retroceso de llenado de cráter, como en los programas del grupo
      const a = pts[pts.length - 1], b = pts[pts.length - 2], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = Math.min(1, P.retroceso / (L || 1));
      o.push(`G1 X${n3(a[0] + (b[0] - a[0]) * u)} Y${n3(a[1] + (b[1] - a[1]) * u)}`);
    }
    if (P.tCrater > 0) o.push(`G04 P${n3(P.tCrater)}`);
    o.push(off, `G0 Z${n3(z + P.zSeguro)}`);
  };
  for (let c = 0; c < P.capas; c++) {
    const z = P.z0 + c * P.hCapa, rev = P.zigzag && c % 2 === 1;
    o.push(`(CAPA ${c + 1})`);
    for (let b = 0; b < P.cordones; b++) {
      const d = (b - (P.cordones - 1) / 2) * P.paso; let pts;
      if (P.forma === 'muro') {
        const a = P.orient === 'X' ? [[P.x0 - P.L / 2, P.y0 + d], [P.x0 + P.L / 2, P.y0 + d]] : [[P.x0 + d, P.y0 - P.L / 2], [P.x0 + d, P.y0 + P.L / 2]];
        pts = rev ? a.reverse() : a;
      } else if (P.forma === 'rectangulo') {
        const l = P.L / 2 + d, w = P.W / 2 + d;
        let k = [[P.x0 - l, P.y0 - w], [P.x0 + l, P.y0 - w], [P.x0 + l, P.y0 + w], [P.x0 - l, P.y0 + w]];
        const s = P.rotarInicio ? c % 4 : 0; k = k.slice(s).concat(k.slice(0, s));
        if (rev) k = [k[0], ...k.slice(1).reverse()];
        pts = [...k, k[0]];
      } else {
        const r = P.D / 2 + d, N = Math.max(24, Math.round(Math.PI * 2 * r / 4));
        const a0 = P.rotarInicio ? c * 2.399963 : 0, dir = rev ? -1 : 1; pts = [];   // ángulo áureo: reparte los inicios de capa
        for (let i = 0; i <= N; i++) { const a = a0 + dir * i * 2 * Math.PI / N; pts.push([P.x0 + r * Math.cos(a), P.y0 + r * Math.sin(a)]); }
      }
      pass(pts, z);
    }
    if (P.tEspera > 0 && c < P.capas - 1) o.push('(ENFRIAMIENTO ENTRE CAPAS)', `G04 P${n3(P.tEspera)}`);
  }
  o.push(`G0 Z${n3(P.z0 + P.capas * P.hCapa + P.zSeguro + 20)}`, 'M30', '%');
  return o.join('\n');
}

/** Rechaza parámetros que generarían un programa absurdo o enorme. */
function revisar(q) {
  for (const [k, lo, hi] of [['capas', 1, 2000], ['hCapa', 0.3, 20], ['cordones', 1, 100], ['L', 5, 5000], ['W', 5, 5000], ['D', 5, 5000], ['vSold', 10, 5000], ['zSeguro', 0, 1000], ['tEspera', 0, 7200], ['tInicio', 0, 30], ['tCrater', 0, 30], ['paso', 0.1, 100], ['espPlaca', 1, 50], ['altoPlaca', 5, 140], ['angFilete', 20, 60]])
    if (q[k] != null && !(q[k] >= lo && q[k] <= hi)) throw new Error(`${k} = ${q[k]} fuera de rango (${lo} a ${hi})`);
  if (!['muro', 'rectangulo', 'cilindro', 'filete'].includes(q.forma)) throw new Error('geometría desconocida'); return q;
}

module.exports = { revisar, sinCompensar, durar, parse, stats, lint, offsetSegs, generate, feedLimit, n3 };
