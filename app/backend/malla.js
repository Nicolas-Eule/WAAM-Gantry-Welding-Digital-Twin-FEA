'use strict';
// Geometría: lectura segura de STL, OBJ, 3MF, AMF y STEP, reparación de mallas, orientación y ajuste al volumen.
// Todo archivo se trata como no confiable: tamaño máximo, sin DTD ni entidades XML, y descompresión con tope.
const { unzipSync, strFromU8 } = require('fflate');
const { SaxesParser } = require('saxes');
const earcut = require('earcut');
const { colocar } = require('../web/shared/colocar');

const LIM = { bytes: 150e6, tri: 2e6, zip: 400e6, entradas: 2000, coord: 1e5 };
const MM = { micron: 0.001, millimeter: 1, millimetre: 1, centimeter: 10, inch: 25.4, foot: 304.8, feet: 304.8, meter: 1000 };
const falla = m => { throw new Error(m); };

class Tris {                                        // acumulador con tope de triángulos
  constructor() { this.a = new Float32Array(9 * 4096); this.n = 0; }
  add(p, q, r) {
    if (this.n / 9 >= LIM.tri) falla(`La malla supera ${LIM.tri / 1e6} millones de triángulos`);
    if (this.n + 9 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a.set([p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]], this.n); this.n += 9;
  }
  get out() { return this.a.slice(0, this.n); }
}

function leerSTL(b) {
  if (b.length >= 84) {
    const n = b.readUInt32LE(80);
    if (84 + n * 50 === b.length) {
      if (n > LIM.tri) falla(`La malla supera ${LIM.tri / 1e6} millones de triángulos`);
      const t = new Float32Array(n * 9); for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) t[i * 9 + j] = b.readFloatLE(84 + i * 50 + 12 + j * 4);
      return t;
    }
  }
  const T = new Tris(), re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g, s = b.toString('latin1'); let m, v = [];
  while ((m = re.exec(s))) { v.push([+m[1], +m[2], +m[3]]); if (v.length === 3) { T.add(...v); v = []; } }
  if (v.length) falla('STL incompleto: faltan vértices en el último triángulo');
  return T.out;
}
function leerOBJ(b) {
  const T = new Tris(), V = [];
  for (const l of b.toString('utf8').split('\n')) {
    if (l.charCodeAt(0) === 118 && l.charCodeAt(1) === 32) { const p = l.trim().split(/\s+/); V.push([+p[1], +p[2], +p[3]]); }
    else if (l.charCodeAt(0) === 102 && l.charCodeAt(1) === 32) {
      const f = l.trim().split(/\s+/).slice(1).map(x => { const i = parseInt(x, 10); return V[i < 0 ? V.length + i : i - 1]; });
      if (f.length < 3 || f.some(x => !x)) falla('OBJ con una cara que apunta a un vértice inexistente');
      for (let i = 1; i < f.length - 1; i++) T.add(f[0], f[i], f[i + 1]);
    }
  }
  return T.out;
}
/** Recorre un XML por eventos. Rechaza DOCTYPE: así no hay entidades externas (XXE) ni expansión de entidades. */
function xml(txt, abrir, cerrar, texto) {
  const p = new SaxesParser(); let hondo = 0;
  p.on('error', e => { throw new Error('XML inválido: ' + e.message.slice(0, 120)); });
  p.on('doctype', () => falla('El archivo trae una definición DOCTYPE, no permitida por seguridad'));
  p.on('opentag', t => { if (++hondo > 64) falla('XML con demasiados niveles'); abrir(t.name.replace(/^.*:/, ''), t.attributes); });
  p.on('closetag', t => { hondo--; cerrar && cerrar(t.name.replace(/^.*:/, '')); });
  if (texto) p.on('text', texto);
  p.write(txt).close();
}
function abrirZip(b, quiero) {
  let total = 0, n = 0;
  return unzipSync(b, { filter: f => {
    if (++n > LIM.entradas) falla('El archivo comprimido tiene demasiadas entradas');
    if (!quiero(f.name)) return false;
    total += f.originalSize;
    if (total > LIM.zip || (f.originalSize > 5e6 && f.originalSize > 400 * Math.max(1, f.size))) falla('Archivo comprimido sospechoso: se expande demasiado');
    return true;
  } });
}
const mul = (m, p) => [m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9], m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10], m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11]];
const mat = s => { if (!s) return null; const m = s.trim().split(/\s+/).map(Number); return m.length === 12 && m.every(isFinite) ? m : falla('3MF con una transformación inválida'); };
function leer3MF(b, notas) {
  const z = abrirZip(b, n => /\.model$/i.test(n)), obj = new Map(), items = []; let k = 1;
  const rutas = Object.keys(z); if (!rutas.length) falla('El 3MF no contiene ningún modelo');
  for (const r of rutas) {
    const base = '/' + r.replace(/^\//, ''); let o = null;
    xml(strFromU8(z[r]), (t, a) => {
      if (t === 'model') { const u = MM[a.unit || 'millimeter']; if (!u) falla('Unidad desconocida en el 3MF'); if (/3dmodel\.model$/i.test(r) || rutas.length === 1) k = u; }
      else if (t === 'object') { o = { v: [], t: [], c: [] }; obj.set(base + '#' + a.id, o); }
      else if (t === 'vertex' && o) o.v.push([+a.x, +a.y, +a.z]);
      else if (t === 'triangle' && o) { if (o.t.length >= LIM.tri) falla('Demasiados triángulos'); o.t.push([+a.v1, +a.v2, +a.v3]); }
      else if (t === 'component' && o) o.c.push([(a['p:path'] || base) + '#' + a.objectid, mat(a.transform)]);
      else if (t === 'item') items.push([(a['p:path'] || base) + '#' + a.objectid, mat(a.transform)]);
    }, t => { if (t === 'object') o = null; });
  }
  const T = new Tris();
  const poner = (id, ms, nivel) => {
    if (nivel > 8) falla('3MF con componentes anidados sin fin');
    const o = obj.get(id); if (!o) falla('3MF con una referencia a un objeto inexistente');
    const f = p => { let q = p; for (const m of ms) if (m) q = mul(m, q); return q.map(v => v * k); };
    for (const t of o.t) { const p = t.map(i => o.v[i]); if (p.some(x => !x)) falla('3MF con un índice de vértice inválido'); T.add(...p.map(f)); }
    for (const [c, m] of o.c) poner(c, [m, ...ms], nivel + 1);
  };
  if (items.length) items.forEach(([id, m]) => poner(id, [m], 0)); else for (const id of obj.keys()) poner(id, [], 0);
  if (items.length > 1) notas.push(`El 3MF trae ${items.length} piezas; se cargaron como un solo conjunto.`);
  return T.out;
}
function leerAMF(b, notas) {
  let txt; if (b[0] === 0x50 && b[1] === 0x4b) { const z = abrirZip(b, n => /\.(amf|xml)$/i.test(n)); txt = strFromU8(Object.values(z)[0] || falla('AMF comprimido sin contenido')); } else txt = b.toString('utf8');
  const T = new Tris(); let k = 1, V = [], p = [0, 0, 0], t = [0, 0, 0], campo = '', acc = '', cons = false;
  xml(txt, (n, a) => { campo = n; acc = ''; if (n === 'amf') k = MM[a.unit || 'millimeter'] || falla('Unidad desconocida en el AMF'); if (n === 'object') V = []; if (n === 'constellation') cons = true; }, n => {
    const v = +acc;
    if (n === 'x') p[0] = v; else if (n === 'y') p[1] = v; else if (n === 'z') p[2] = v; else if (n === 'coordinates') { V.push(p.map(c => c * k)); p = [0, 0, 0]; }
    else if (n === 'v1') t[0] = v; else if (n === 'v2') t[1] = v; else if (n === 'v3') t[2] = v;
    else if (n === 'triangle') { const q = t.map(i => V[i]); if (q.some(x => !x)) falla('AMF con un índice de vértice inválido'); T.add(...q); }
    acc = '';
  }, s => { if (campo) acc += s; });
  if (cons) notas.push('El AMF trae una constelación (varias copias); se cargó una de cada objeto.');
  return T.out;
}
async function leerSTEP(b) {
  const occt = await require('occt-import-js')();
  const r = occt.ReadStepFile(new Uint8Array(b), { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.0005, angularDeflection: 0.3 });
  if (!r || !r.success || !r.meshes.length) falla('No se encontró geometría sólida en el archivo STEP');
  const T = new Tris();
  for (const m of r.meshes) { const P = m.attributes.position.array, I = m.index.array, v = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; for (let i = 0; i < I.length; i += 3) T.add(v(I[i]), v(I[i + 1]), v(I[i + 2])); }
  return T.out;
}

const FORMATOS = { stl: leerSTL, obj: leerOBJ, '3mf': leer3MF, amf: leerAMF, step: leerSTEP, stp: leerSTEP };
async function leer(buf, nombre) {
  const ext = String(nombre).split('.').pop().toLowerCase(), f = FORMATOS[ext], notas = [];
  if (!f) falla('Formato no admitido. Use STL, 3MF, OBJ, AMF o STEP.');
  if (buf.length > LIM.bytes) falla(`El archivo supera ${LIM.bytes / 1e6} MB`);
  const tri = await f(Buffer.from(buf.buffer, buf.byteOffset, buf.length), notas);
  if (!tri.length) falla('El archivo no contiene triángulos');
  for (let i = 0; i < tri.length; i++) if (!(Math.abs(tri[i]) <= LIM.coord)) falla('El archivo tiene coordenadas inválidas o fuera de rango');
  if (ext === 'stl' || ext === 'obj') notas.push('Este formato no guarda unidades: se interpretó en milímetros.');
  return { tri, notas };
}

/** Une vértices, quita caras degeneradas y repetidas, unifica normales y cierra huecos. */
function reparar(tri) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tri.length; i++) { const k = i % 3; if (tri[i] < lo[k]) lo[k] = tri[i]; if (tri[i] > hi[k]) hi[k] = tri[i]; }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), tol = Math.max(1e-5, diag * 2e-6), R = { triangulosOriginales: tri.length / 9, degenerados: 0, repetidos: 0, invertidos: 0, huecosCerrados: 0 };
  const ids = new Map(), P = [], F = [], vistos = new Set();
  const id = i => { const a = Math.round(tri[i] / tol), b = Math.round(tri[i + 1] / tol), c = Math.round(tri[i + 2] / tol), k = a + '_' + b + '_' + c; let v = ids.get(k); if (v === undefined) { v = P.length; ids.set(k, v); P.push([tri[i], tri[i + 1], tri[i + 2]]); } return v; };
  for (let i = 0; i < tri.length; i += 9) {
    const a = id(i), b = id(i + 3), c = id(i + 6); if (a === b || b === c || a === c) { R.degenerados++; continue; }
    const k = [a, b, c].sort((x, y) => x - y).join('_'); if (vistos.has(k)) { R.repetidos++; continue; } vistos.add(k); F.push([a, b, c]);
  }
  if (!F.length) falla('La malla no tiene caras válidas');
  const N = P.length, key = (a, b) => a < b ? a * N + b : b * N + a;
  const aristas = () => { const E = new Map(); F.forEach((f, i) => { for (let e = 0; e < 3; e++) { const k = key(f[e], f[(e + 1) % 3]), l = E.get(k); if (l) l.push(i); else E.set(k, [i]); } }); return E; };
  let E = aristas(); const cuenta = E2 => { let ab = 0, nm = 0; for (const l of E2.values()) { if (l.length === 1) ab++; else if (l.length > 2) nm++; } return [ab, nm]; };
  [R.abiertasAntes, R.noMultiplesAntes] = cuenta(E);
  // Normales: recorrido por vecindad; en una malla coherente cada arista se recorre en los dos sentidos.
  const cuerpo = new Int32Array(F.length).fill(-1), dir = (f, a, b) => (f[0] === a && f[1] === b) || (f[1] === a && f[2] === b) || (f[2] === a && f[0] === b), B = [];
  for (let s = 0; s < F.length; s++) {
    if (cuerpo[s] >= 0) continue; const c = B.length, cola = [s]; cuerpo[s] = c; let flips = 0;
    for (let q = 0; q < cola.length; q++) { const f = F[cola[q]]; for (let e = 0; e < 3; e++) { const a = f[e], b = f[(e + 1) % 3], l = E.get(key(a, b)); if (l.length !== 2) continue; const j = l[0] === cola[q] ? l[1] : l[0]; if (cuerpo[j] >= 0) continue; if (dir(F[j], a, b)) { F[j].reverse(); flips++; } cuerpo[j] = c; cola.push(j); } }
    B.push({ caras: cola, flips });
  }
  // Huecos: lazos de aristas de una sola cara, triangulados en su plano medio.
  const sig = new Map(); F.forEach(f => { for (let e = 0; e < 3; e++) { const a = f[e], b = f[(e + 1) % 3]; if (E.get(key(a, b)).length === 1) { if (!sig.has(b)) sig.set(b, []); sig.get(b).push(a); } } });
  for (const ini of [...sig.keys()]) {
    while (sig.get(ini) && sig.get(ini).length) {
      const L = [ini]; let v = sig.get(ini).pop(), ok = false;
      for (let g = 0; g < 20000; g++) { if (v === ini) { ok = true; break; } L.push(v); const s = sig.get(v); if (!s || !s.length) break; v = s.pop(); }
      if (!ok || L.length < 3) continue;
      const n = [0, 0, 0]; L.forEach((a, i) => { const p = P[a], q = P[L[(i + 1) % L.length]]; n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]); });
      const m = Math.hypot(...n) || 1, u = n.map(x => x / m), h = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const ax = [u[1] * h[2] - u[2] * h[1], u[2] * h[0] - u[0] * h[2], u[0] * h[1] - u[1] * h[0]], la = Math.hypot(...ax), A = ax.map(x => x / la), C = [u[1] * A[2] - u[2] * A[1], u[2] * A[0] - u[0] * A[2], u[0] * A[1] - u[1] * A[0]];
      const plano = L.flatMap(a => [P[a][0] * A[0] + P[a][1] * A[1] + P[a][2] * A[2], P[a][0] * C[0] + P[a][1] * C[1] + P[a][2] * C[2]]), T = earcut(plano), antes = F.length;
      for (let i = 0; i < T.length; i += 3) { const f = [L[T[i]], L[T[i + 1]], L[T[i + 2]]]; const [x, y, z] = [0, 1, 2].map(j => [plano[2 * T[i + j]], plano[2 * T[i + j] + 1]]); F.push((y[0] - x[0]) * (z[1] - x[1]) - (y[1] - x[1]) * (z[0] - x[0]) < 0 ? f.reverse() : f); }
      if (F.length > antes) R.huecosCerrados++;
    }
  }
  E = aristas(); [R.abiertas, R.noMultiples] = cuenta(E); R.cerrada = R.abiertas === 0;
  const vol = fs => { let v = 0; for (const f of fs) { const [a, b, c] = f.map(i => P[i]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
  // Con un solo cuerpo la normal debe apuntar hacia afuera; con varios, un cuerpo negativo ya coherente puede ser una cavidad.
  B.forEach(b => { const fs = b.caras.map(i => F[i]); if (vol(fs) < 0 && (B.length === 1 || b.flips)) { fs.forEach(f => f.reverse()); b.flips = b.caras.length - b.flips; } R.invertidos += b.flips; });
  if (B.length === 1 && vol(F) < 0) F.forEach(f => f.reverse());
  const out = new Float32Array(F.length * 9); let area = 0;
  F.forEach((f, i) => { const [a, b, c] = f.map(j => P[j]); out.set([...a, ...b, ...c], i * 9); const p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; area += Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]) / 2; });
  Object.assign(R, { triangulos: F.length, cuerpos: B.length, volumenCm3: Math.abs(vol(F)) / 1000, areaCm2: area / 100, tamano: [0, 1, 2].map(k => hi[k] - lo[k]) });
  return { tri: out, informe: R };
}

/** Área en voladizo: caras que miran hacia abajo más de `lim` grados desde la vertical, sin contar el apoyo en la mesa. */
function voladizo(t, lim = 30) {
  const c = -Math.sin(lim * Math.PI / 180); let mal = 0, tot = 0, apoyo = 0;
  for (let i = 0; i < t.length; i += 9) {
    const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2], vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz); if (!L) continue;
    tot += L; if (nz / L < c) { if (Math.max(t[i + 2], t[i + 5], t[i + 8]) < 0.05) apoyo += L; else mal += L; }
  }
  return { fraccion: tot ? mal / tot : 0, areaCm2: mal / 200, apoyoCm2: apoyo / 200 };
}
/** Prueba apoyar la pieza sobre sus caras más grandes y elige la de menor voladizo; a igualdad, más apoyo y menos altura. */
function orientar(tri, lim = 30, modo = 'auto') {
  const G = new Map();
  for (let i = 0; i < tri.length; i += 9) {
    const u = [tri[i + 3] - tri[i], tri[i + 4] - tri[i + 1], tri[i + 5] - tri[i + 2]], v = [tri[i + 6] - tri[i], tri[i + 7] - tri[i + 1], tri[i + 8] - tri[i + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...n); if (!L) continue;
    const k = n.map(x => Math.round(x / L * 50)).join(), g = G.get(k) || [0, 0, 0, 0]; g[0] += L; for (let j = 0; j < 3; j++) g[j + 1] += n[j]; G.set(k, g);
  }
  const top = [...G.values()].sort((a, b) => b[0] - a[0]).slice(0, modo === 'cara' ? 1 : 14).map(g => { const L = Math.hypot(g[1], g[2], g[3]) || 1; return [g[1] / L, g[2] / L, g[3] / L]; });
  if (modo !== 'cara') top.push([0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]);
  let mejor = null;
  for (const n of top) {                                                         // rotX y rotY que llevan n a (0, 0, -1)
    const rx = Math.atan2(-n[1], -n[2]), nz = n[1] * Math.sin(rx) + n[2] * Math.cos(rx), ry = Math.atan2(n[0], -nz) , g = 180 / Math.PI;
    const q = { rotX: +(rx * g).toFixed(4), rotY: +(ry * g).toFixed(4), rotZ: 0, escala: 1 }, pl = colocar(tri, q), v = voladizo(pl.tri, lim), s = v.fraccion * 100 - Math.min(5, v.apoyoCm2 / 50) + pl.size[2] / 1e4;
    if (!mejor || s < mejor.s - 1e-9) mejor = { s, ...q, voladizo: v, tamano: pl.size };
  }
  delete mejor.s; delete mejor.escala; return mejor;
}
/** Escala que lleva la pieza al volumen útil menos la holgura. */
function ajustar(tri, p, util, holgura = 10, soloReducir = false) {
  const s = colocar(tri, { ...p, escala: 1 }).size, k = Math.min((util[0] - 2 * holgura) / s[0], (util[1] - 2 * holgura) / s[1], (util[2] - holgura) / s[2]);
  if (!(k > 0)) falla('La holgura no deja volumen útil');
  return Math.floor((soloReducir ? Math.min(1, k) : k) * 1e4) / 1e4;
}
/** STL binario limpio: encabezado neutro, sin nombres, rutas ni metadatos del CAD de origen. */
function escribirSTL(tri) {
  const n = tri.length / 9, b = Buffer.alloc(84 + n * 50); b.write('DT-WAAM', 0); b.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) b.writeFloatLE(tri[i * 9 + j], 84 + i * 50 + 12 + j * 4);
  return b;
}
module.exports = { leer, reparar, voladizo, orientar, ajustar, escribirSTL, LIM, FORMATOS: Object.keys(FORMATOS) };
