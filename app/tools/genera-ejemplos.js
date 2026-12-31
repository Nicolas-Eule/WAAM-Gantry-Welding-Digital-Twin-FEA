'use strict';
// Genera los ejemplos de web/ejemplos: STL de prueba, programas paramétricos y el índice de ejemplos.
const fs = require('fs'), path = require('path');
const gcode = require('../backend/gcode');
const D = path.join(__dirname, '..', 'web', 'ejemplos');

/** STL binario de una extrusión con giro: anillos de `n` puntos (contorno exterior y, opcional, agujero concéntrico). */
function extrusion(file, outer, inner, alto, capas, giro) {
  const tris = [], ring = (f, z, a) => f.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]);
  const side = (f, flip) => { for (let k = 0; k < capas; k++) {
    const A = ring(f, alto * k / capas, giro * k / capas), B = ring(f, alto * (k + 1) / capas, giro * (k + 1) / capas);
    for (let i = 0; i < f.length; i++) { const j = (i + 1) % f.length; const q = [A[i], A[j], B[j], B[i]];
      if (flip) tris.push([q[0], q[2], q[1]], [q[0], q[3], q[2]]); else tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); } } };
  side(outer, false); if (inner) side(inner, true);
  for (const [z, a, up] of [[0, 0, false], [alto, giro, true]]) {
    const O = ring(outer, z, a);
    if (!inner) { const c = [0, 0, z]; for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; tris.push(up ? [c, O[i], O[j]] : [c, O[j], O[i]]); } }
    else { const I = ring(inner, z, a); for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; const q = [O[i], O[j], I[j], I[i]];
      if (up) tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); else tris.push([q[0], q[2], q[1]], [q[0], q[3], q[2]]); } }
  }
  const b = Buffer.alloc(84 + tris.length * 50); b.write('DT-WAAM ejemplo', 0); b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => t.flat().forEach((v, j) => b.writeFloatLE(v, 84 + i * 50 + 12 + j * 4)));
  fs.writeFileSync(path.join(D, file), b);
}
const poly = (r, n, a0 = 0) => Array.from({ length: n }, (_, i) => [r * Math.cos(a0 + 2 * Math.PI * i / n), r * Math.sin(a0 + 2 * Math.PI * i / n)]);
extrusion('jarron_hexagonal_girado.stl', poly(40, 6), null, 60, 30, Math.PI / 3);
extrusion('brida_con_agujero.stl', poly(55, 72), poly(22, 72), 16, 1, 0);
// Soporte en L: perfil en L extruido 80 mm (sólido, para relleno)
(() => {
  const L = [[-50, -30], [50, -30], [50, -10], [-30, -10], [-30, 30], [-50, 30]];
  const tris = [], H = 40, v = (p, z) => [p[0], p[1], z];
  for (let i = 0; i < L.length; i++) { const j = (i + 1) % L.length; tris.push([v(L[i], 0), v(L[j], 0), v(L[j], H)], [v(L[i], 0), v(L[j], H), v(L[i], H)]); }
  const caps = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]];        // triangulación del perfil (en abanico desde el vértice 0)
  for (const [a, b2, c] of caps) { tris.push([v(L[a], H), v(L[b2], H), v(L[c], H)], [v(L[a], 0), v(L[c], 0), v(L[b2], 0)]); }
  const b = Buffer.alloc(84 + tris.length * 50); b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => t.flat().forEach((x, j) => b.writeFloatLE(x, 84 + i * 50 + 12 + j * 4)));
  fs.writeFileSync(path.join(D, 'soporte_L.stl'), b);
})();
fs.writeFileSync(path.join(D, 'muro_recto.tap'), gcode.generate({ forma: 'muro', L: 150, capas: 12 }));
fs.writeFileSync(path.join(D, 'cilindro_d80.tap'), gcode.generate({ forma: 'cilindro', D: 80, capas: 15 }));
fs.writeFileSync(path.join(D, 'index.json'), JSON.stringify([
  { tipo: 'gcode', archivo: 'muro_recto.tap', nombre: 'Muro recto 150 mm', desc: '12 capas en zigzag, retroceso de cráter de 1 mm, 45 s entre capas.' },
  { tipo: 'gcode', archivo: 'cilindro_d80.tap', nombre: 'Cilindro Ø80 mm', desc: '15 capas con el inicio repartido por el ángulo áureo.' },
  { tipo: 'python', archivo: 'torre_hexagonal.py', nombre: 'Torre hexagonal (Python)', desc: '20 capas, inicio rotado un vértice por capa.' },
  { tipo: 'python', archivo: 'muro_sinusoidal.py', nombre: 'Muro ondulado (Python)', desc: 'Muro sinusoidal de 160 mm, 15 capas en zigzag.' },
  { tipo: 'python', archivo: 'cilindro_doble_pared.py', nombre: 'Cilindro de doble pared (Python)', desc: 'Dos cordones concéntricos por capa.' },
  { tipo: 'stl', archivo: 'jarron_hexagonal_girado.stl', nombre: 'Jarrón hexagonal girado (STL)', desc: 'Hexágono que gira 60° en 60 mm. Laminado con un perímetro.', params: { perimetros: 1, relleno: false } },
  { tipo: 'stl', archivo: 'brida_con_agujero.stl', nombre: 'Brida con agujero (STL)', desc: 'Disco Ø110 con agujero Ø44. Dos perímetros y relleno alterno 0°/90°.', params: { perimetros: 2, relleno: true } },
  { tipo: 'stl', archivo: 'soporte_L.stl', nombre: 'Soporte en L (STL)', desc: 'Perfil en L de 40 mm de alto, un perímetro y relleno.', params: { perimetros: 1, relleno: true } }
], null, 1));
console.log('ejemplos generados en', D);
