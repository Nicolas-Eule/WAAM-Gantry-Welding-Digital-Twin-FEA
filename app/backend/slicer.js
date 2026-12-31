'use strict';
// Laminador para WAAM: corte por capas, perímetros por desplazamiento (Clipper), relleno lineal alterno,
// encendido/apagado de la pistola por trayectoria y espera de enfriamiento entre capas.
const ClipperLib = require('clipper-lib');
const { n3 } = require('./gcode');
const { colocar } = require('../web/shared/colocar');
const { voladizo } = require('./malla');
const S = 1000;                                   // Clipper trabaja en enteros: 1 unidad = 1 µm

/** Sección del sólido en el plano z: lazos cerrados (Clipper, relleno par-impar). */
function section(tri, z) {
  const seg = [];
  for (let i = 0; i < tri.length; i += 9) {
    const z0 = tri[i + 2] - z, z1 = tri[i + 5] - z, z2 = tri[i + 8] - z; if ((z0 > 0 && z1 > 0 && z2 > 0) || (z0 < 0 && z1 < 0 && z2 < 0)) continue;
    const P = [0, 3, 6].map(o => [tri[i + o], tri[i + o + 1], tri[i + o + 2]]), pts = [];
    for (let e = 0; e < 3; e++) {
      const a = P[e], b = P[(e + 1) % 3];
      if ((a[2] - z) * (b[2] - z) < 0) { const u = (z - a[2]) / (b[2] - a[2]); pts.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
    }
    if (pts.length === 2) seg.push(pts);
  }
  const key = p => Math.round(p[0] * 1e3) + ',' + Math.round(p[1] * 1e3), ends = new Map(), used = new Uint8Array(seg.length);
  seg.forEach((s, i) => s.forEach(p => { const k = key(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); }));
  const loops = [];
  for (let i = 0; i < seg.length; i++) {
    if (used[i]) continue; used[i] = 1; const loop = [seg[i][0], seg[i][1]];
    for (let guard = 0; guard < seg.length; guard++) {
      const k = key(loop[loop.length - 1]), nx = (ends.get(k) || []).find(j => !used[j]); if (nx == null) break;
      used[nx] = 1; const s = seg[nx]; loop.push(key(s[0]) === k ? s[1] : s[0]);
    }
    if (loop.length > 2) loops.push(loop.map(p => ({ X: Math.round(p[0] * S), Y: Math.round(p[1] * S) })));
  }
  const polys = ClipperLib.Clipper.SimplifyPolygons(loops, ClipperLib.PolyFillType.pftEvenOdd);
  return ClipperLib.Clipper.CleanPolygons(polys, 0.02 * S).filter(p => p.length > 2 && Math.abs(ClipperLib.Clipper.Area(p)) > (0.5 * S) ** 2);
}

function offset(polys, d) {
  const co = new ClipperLib.ClipperOffset(2, 0.05 * S), out = new ClipperLib.Paths();
  co.AddPaths(polys, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon); co.Execute(out, d * S);
  return ClipperLib.Clipper.CleanPolygons(out, 0.02 * S).filter(p => p.length > 2);
}
const inside = (polys, pt) => polys.reduce((n, p) => n + (ClipperLib.Clipper.PointInPolygon(pt, p) !== 0 ? 1 : 0), 0) % 2 === 1;

/** Relleno lineal: líneas a `ang` grados con separación `paso`, unidas en zigzag cuando el enlace queda dentro de la región. */
function infill(region, paso, ang) {
  if (!region.length) return [];
  const c = Math.cos(-ang), s = Math.sin(-ang), rot = (p, cc, ss) => ({ X: Math.round(p.X * cc - p.Y * ss), Y: Math.round(p.X * ss + p.Y * cc) });
  const R = region.map(p => p.map(q => rot(q, c, s)));
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const p of R) for (const q of p) { y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); }
  const st = paso * S, lines = [];
  for (let y = y0 + st / 2; y < y1; y += st) lines.push([{ X: x0 - S, Y: Math.round(y) }, { X: x1 + S, Y: Math.round(y) }]);
  const cl = new ClipperLib.Clipper(); cl.AddPaths(lines, ClipperLib.PolyType.ptSubject, false); cl.AddPaths(R, ClipperLib.PolyType.ptClip, true);
  const tree = new ClipperLib.PolyTree(); cl.Execute(ClipperLib.ClipType.ctIntersection, tree, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftEvenOdd);
  const segs = ClipperLib.Clipper.OpenPathsFromPolyTree(tree).filter(p => p.length === 2 && Math.abs(p[0].X - p[1].X) > 0.5 * S)
    .map(p => (p[0].X < p[1].X ? p : [p[1], p[0]])).sort((a, b) => a[0].Y - b[0].Y || a[0].X - b[0].X);
  // Zigzag por regiones: cada fila se engancha a la cadena que terminó en la fila anterior si el enlace queda dentro.
  const rows = []; for (const sg of segs) { if (!rows.length || rows[rows.length - 1][0][0].Y !== sg[0].Y) rows.push([]); rows[rows.length - 1].push(sg); }
  const Rx = offset(R, 0.5 * paso);         // el enlace puede ir medio paso fuera: sigue sobre material depositado
  const chains = [], ok = (a, b) => [0.25, 0.5, 0.75].every(u => inside(Rx, { X: a.X + (b.X - a.X) * u, Y: a.Y + (b.Y - a.Y) * u }));
  rows.forEach((row, r) => {
    const taken = new Set();
    for (const sg of row) {
      let best = null, bd = Infinity;
      for (const c of chains) {
        if (c.row !== r - 1 || taken.has(c)) continue;
        const end = c.pts[c.pts.length - 1], near = c.dir > 0 ? sg[1] : sg[0], d = Math.hypot(end.X - near.X, end.Y - near.Y);
        if (d < bd && d <= 3 * st && ok(end, near)) { bd = d; best = c; }
      }
      if (best) { best.pts.push(...(best.dir > 0 ? [sg[1], sg[0]] : [sg[0], sg[1]])); best.dir = -best.dir; best.row = r; taken.add(best); }
      else { const c = { pts: [sg[0], sg[1]], dir: 1, row: r }; chains.push(c); taken.add(c); }
    }
  });
  return chains.map(c => c.pts.map(p => rot(p, Math.cos(ang), Math.sin(ang))));
}
/** Punto de `polys` más cercano a p. */
function cercano(polys, p) {
  let best = null, bd = Infinity;
  for (const q of polys) for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], dx = b.X - a.X, dy = b.Y - a.Y, L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((p.X - a.X) * dx + (p.Y - a.Y) * dy) / L)) : 0, x = a.X + dx * u, y = a.Y + dy * u, d = (x - p.X) ** 2 + (y - p.Y) ** 2;
    if (d < bd) { bd = d; best = [x, y]; }
  }
  return best;
}
/**
 * Orienta la pistola con la pared: compara el contorno con el de la capa anterior e inclina en la dirección en que crece.
 * C solo gira ±90°: el otro medio círculo se alcanza con B negativo. Donde la muñeca debe darse vuelta, el punto lleva `corte`.
 */
function inclinar(pts, prev, h, bMax, c0) {
  const N = pts.length, D = pts.map(p => { const q = cercano(prev, p); return q ? [(p.X - q[0]) / S, (p.Y - q[1]) / S] : [0, 0]; }); let c = c0;
  return pts.map((p, i) => {
    let dx = 0, dy = 0; for (let k = -2; k <= 2; k++) { const d = D[(i + k + N) % N]; dx += d[0] / 5; dy += d[1] / 5; }
    let b = Math.min(bMax, Math.atan2(Math.hypot(dx, dy), h) * 180 / Math.PI); if (b < 4) return { ...p, b: 0, c };
    let th = Math.atan2(dy, dx) * 180 / Math.PI; const op = [[th, b], [th - 180, -b], [th + 180, -b]].filter(o => Math.abs(o[0]) <= 90.001).sort((u, v) => Math.abs(u[0] - c) - Math.abs(v[0] - c))[0], corte = Math.abs(op[0] - c) > 60;
    c = op[0]; return { ...p, b: op[1], c, corte };
  });
}
const partir = (pts, paso) => pts.flatMap((a, i) => { const b = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(b.X - a.X, b.Y - a.Y) / (paso * S))); return Array.from({ length: n }, (_, k) => ({ X: a.X + (b.X - a.X) * k / n, Y: a.Y + (b.Y - a.Y) * k / n })); });

/** Lamina la pieza y genera el G-code (coordenadas de pieza, Z0 = superficie del sustrato). */
function slice(raw, q = {}, gc = {}, maq = null) {
  const P = Object.assign({ hCapa: 2, z0: 4, ancho: 6, perimetros: 1, relleno: false, solape: 0.3, compensacion: 'interior',
    anguloRelleno: 0, vSold: 240, V: 18, wfs: 4, tInicio: 0.3, retroceso: 1, tEspera: 45, esperaIsla: 0, zSalto: 10, zEspera: 90,
    zigzag: true, rotarInicio: true, escala: 1, rotX: 0, rotY: 0, rotZ: 0, voladizoMax: 30, zMax: 200, inclinar: true, nombre: 'pieza' }, q);
  const wr = !!(maq && maq.muneca && maq.muneca.activa), incl = wr && P.inclinar;
  const on = gc.arcOn || 'M3', off = gc.arcOff || 'M5';
  for (const [k, lo, hi] of [['hCapa', 0.3, 20], ['ancho', 1, 40], ['vSold', 10, 5000], ['escala', 1e-4, 1e4], ['solape', 0, 0.6], ['perimetros', 0, 50], ['tEspera', 0, 7200]])
    if (!(P[k] >= lo && P[k] <= hi)) throw new Error(`Parámetro fuera de rango: ${k} = ${P[k]} (se admite de ${lo} a ${hi})`);
  if (!(P.perimetros > 0) && !P.relleno) throw new Error('Active al menos un perímetro o el relleno');
  const { tri, size } = colocar(raw, P), H = size[2], nombre = String(P.nombre).replace(/[^\w .áéíóúñÁÉÍÓÚÑ-]/g, '_').slice(0, 80);
  if (!(H > 0)) throw new Error('La pieza no tiene altura');
  if (H / P.hCapa > 5000) throw new Error('Demasiadas capas: aumente la altura de capa o reduzca la escala');
  const nCapas = Math.max(1, Math.round(H / P.hCapa)), paso = P.ancho * (1 - P.solape), comp = P.compensacion === 'centrado' ? 0 : P.ancho / 2;
  const o = ['%', `(DT-WAAM laminador | ${nombre} | ${nCapas} capas x ${P.hCapa} mm | cordon ${P.ancho} mm | ${P.perimetros} perimetro(s)${P.relleno ? ' + relleno' : ''})`,
    `(SET V=${n3(P.V)} WFS=${n3(P.wfs)})`, 'G21 G90', `G0 Z${n3(Math.min(P.zMax, P.z0 + P.zEspera))}`, `G1 F${n3(P.vSold)}`];
  let pos = { X: 0, Y: 0 }, previa = null, cMun = 0, bVista = 0, vacias = 0, nTray = 0, finas = 0, peor = 0;
  const areaDe = ps => Math.abs(ps.reduce((a, p) => a + ClipperLib.Clipper.Area(p), 0));
  const pass = (pts, closed, zc, layer) => {
    if (incl && closed && previa && previa.length) pts = partir(pts, 5);
    if (closed) {                                                    // inicio rotado por capa para no acumular cráteres
      let k = 0;
      if (P.rotarInicio) {
        const cx = pts.reduce((a, p) => a + p.X, 0) / pts.length, cy = pts.reduce((a, p) => a + p.Y, 0) / pts.length, th = layer * 2.399963;
        let best = -Infinity; pts.forEach((p, i) => { const v = Math.cos(Math.atan2(p.Y - cy, p.X - cx) - th); if (v > best) { best = v; k = i; } });
      } else { let best = Infinity; pts.forEach((p, i) => { const d = Math.hypot(p.X - pos.X, p.Y - pos.Y); if (d < best) { best = d; k = i; } }); }
      pts = pts.slice(k).concat(pts.slice(0, k)); if (P.zigzag && layer % 2) pts = [pts[0], ...pts.slice(1).reverse()];
      pts = [...pts, pts[0]];
    }
    const mm = p => [p.X / S, p.Y / S], bc = p => wr ? ` B${n3(p.b || 0)} C${n3(p.c || 0)}` : '';
    if (wr) { pts = incl && closed && previa && previa.length ? inclinar(pts, previa, P.hCapa, Math.min(45, maq.muneca.bMax), cMun) : pts.map(p => ({ ...p, b: 0, c: cMun })); pts[0].corte = false; cMun = pts[pts.length - 1].c; for (const p of pts) bVista = Math.max(bVista, Math.abs(p.b)); }
    const empezar = p => { const [x, y] = mm(p); o.push(`G0 X${n3(x)} Y${n3(y)}${wr ? ` Z${n3(Math.min(P.zMax, zc + P.zSalto))}` : ''}${bc(p)}`, `G0 Z${n3(zc)}`, on); if (P.tInicio > 0) o.push(`G04 P${n3(P.tInicio)}`); };
    empezar(pts[0]);
    for (const p of pts.slice(1)) {
      const [x, y] = mm(p);
      if (p.corte) { o.push(`G1 X${n3(x)} Y${n3(y)}`, off, `G0 Z${n3(Math.min(P.zMax, zc + P.zSalto))}`); empezar(p); }      // la muñeca se da vuelta con el arco apagado
      else o.push(`G1 X${n3(x)} Y${n3(y)}${bc(p)}`);
    }
    if (P.retroceso > 0 && pts.length > 1) {
      const a = mm(pts[pts.length - 1]), b = mm(pts[pts.length - 2]), L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = Math.min(1, P.retroceso / (L || 1));
      o.push(`G1 X${n3(a[0] + (b[0] - a[0]) * u)} Y${n3(a[1] + (b[1] - a[1]) * u)}`);
    }
    o.push(off, `G0 Z${n3(Math.min(P.zMax, zc + P.zSalto))}`);
    pos = pts[pts.length - 1]; nTray++;
  };
  for (let i = 0; i < nCapas; i++) {
    const zc = P.z0 + i * P.hCapa, zs = Math.min(H - 1e-3, (i + 0.5) * P.hCapa) + 1e-5;
    const sec = section(tri, zs);
    o.push(`(CAPA ${i + 1})`);
    if (!sec.length) { vacias++; continue; }
    // Paredes más delgadas que el cordón: desaparecen al hacer una apertura con medio ancho de cordón.
    const A0 = areaDe(sec), perdida = A0 > 0 ? 1 - areaDe(offset(offset(sec, -P.ancho / 2), P.ancho / 2)) / A0 : 0;
    if (perdida > 0.1) { finas++; peor = Math.max(peor, perdida); }
    const items = [];
    for (let k = 0; k < Math.max(1, P.perimetros); k++) {
      if (k >= P.perimetros) break;
      offset(sec, -(comp + k * paso)).forEach(p => items.push({ pts: p, closed: true, k }));
    }
    if (P.relleno) {
      const region = offset(sec, -(comp + (P.perimetros > 0 ? P.perimetros * paso : 0)));
      const ang = (P.anguloRelleno + (i % 2 ? 90 : 0)) * Math.PI / 180;
      infill(region, paso, ang).forEach(p => items.push({ pts: p, closed: false, k: 1e3 }));
    }
    // Orden: perímetros de afuera hacia adentro y después relleno; dentro de cada grupo, el más cercano primero.
    const groups = [...new Set(items.map(t => t.k))].sort((a, b) => a - b);
    let first = true;
    for (const g of groups) {
      const rest = items.filter(t => t.k === g);
      while (rest.length) {
        let bi = 0, bd = Infinity;
        rest.forEach((t, j) => { const d = Math.min(...(t.closed ? t.pts : [t.pts[0], t.pts[t.pts.length - 1]]).map(p => Math.hypot(p.X - pos.X, p.Y - pos.Y))); if (d < bd) { bd = d; bi = j; } });
        const t = rest.splice(bi, 1)[0]; let pts = t.pts;
        if (!t.closed && Math.hypot(pts[pts.length - 1].X - pos.X, pts[pts.length - 1].Y - pos.Y) < Math.hypot(pts[0].X - pos.X, pts[0].Y - pos.Y)) pts = [...pts].reverse();
        if (!first && P.esperaIsla > 0) o.push(`G04 P${n3(P.esperaIsla)}`);
        pass(pts, t.closed, zc, i); first = false;
      }
    }
    previa = items.filter(t => t.closed).map(t => t.pts);
    if (P.tEspera > 0 && i < nCapas - 1) o.push(`G0 Z${n3(Math.min(P.zMax, Math.max(P.zEspera, zc + 20)))}`, '(ENFRIAMIENTO ENTRE CAPAS)', `G04 P${n3(P.tEspera)}`);
  }
  o.push(`G0 Z${n3(Math.min(P.zMax, Math.max(P.zEspera, P.z0 + nCapas * P.hCapa + 20)))}`, `G0 X0 Y0${wr ? ' B0 C0' : ''}`, 'M30', '%');
  if (!nTray) throw new Error('Ninguna pared admite el ancho de cordón elegido: aumente la escala, reduzca el cordón o use «centrado»');
  const vo = voladizo(tri, P.voladizoMax), avisos = [];
  if (vo.fraccion > 0.005) avisos.push(`Voladizo de más de ${P.voladizoMax}° en ${vo.areaCm2.toFixed(1)} cm² (${(vo.fraccion * 100).toFixed(0)} % de la superficie): ${incl ? 'la muñeca inclina la pistola, pero el cordón puede descolgarse. Pruebe antes en una probeta.' : 'en WAAM de tres ejes el cordón puede descolgarse. Reoriente la pieza o use la muñeca.'}`);
  if (finas) avisos.push(`${finas} de ${nCapas} capas tienen paredes más delgadas que el cordón de ${P.ancho} mm; se pierde hasta ${(peor * 100).toFixed(0)} % de la sección.`);
  if (vacias) avisos.push(`${vacias} capas quedaron sin sección.`);
  return { gcode: o.join('\n'), info: { triangulos: raw.length / 9, tamano: size.map(v => +v.toFixed(2)), capas: nCapas, vacias, trayectorias: nTray, inclinacion: +bVista.toFixed(1), avisos } };
}

module.exports = { slice };
