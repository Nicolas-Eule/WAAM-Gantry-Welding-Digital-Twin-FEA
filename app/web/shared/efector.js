// Geometría de los dos efectores del carro. Adelante, la pistola: fija o en una muñeca de dos ejes (C gira en Z, B inclina).
// Atrás, la grata, siempre en su propia muñeca: V gira en Z y U inclina. Guardada: U90 V-90, a 90° de la superficie y apuntando hacia atrás.
// Los programas dan la posición de la PUNTA del alambre. Estas funciones la convierten en posición de los EJES X, Y, Z y al revés.
// Lo usan el servidor (require) y la interfaz (<script>), para que ambos coincidan siempre.
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.Efector = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var G = Math.PI / 180, GUARDADA = { u: 90, v: -90 };
  /** Vector unitario de la punta (o de las cerdas) hacia el cuerpo de la herramienta. */
  function eje(b, c) { b = (b || 0) * G; c = (c || 0) * G; return [Math.sin(b) * Math.cos(c), Math.sin(b) * Math.sin(c), Math.cos(b)]; }
  function brazo(b, c, m) { if (!m || !m.activa) return [0, 0, 0]; var u = eje(b, c); return [m.L * u[0], m.L * u[1], m.L * (u[2] - 1) + m.dz]; }
  function ejes(p, m) { var d = brazo(p.b, p.c, m); return { x: p.x + d[0], y: p.y + d[1], z: p.z + d[2] }; }
  function punta(e, b, c, m) { var d = brazo(b, c, m); return { x: e.x - d[0], y: e.y - d[1], z: e.z - d[2], b: b || 0, c: c || 0 }; }
  /** Centro de la cara de cerdas y eje de la grata. */
  function grata(p, m, g) {
    var e = ejes(p, m), a = eje(p.u == null ? GUARDADA.u : p.u, p.v == null ? GUARDADA.v : p.v);
    return { x: e.x + g.dx - g.L * a[0], y: e.y + g.dy - g.L * a[1], z: e.z + g.dz + g.L * (1 - a[2]), a: a };
  }
  /** Punta de la pistola (inclinada b, c) que deja el centro de las cerdas en F con la grata en u, v. */
  function puntaPara(F, u, v, b, c, m, g) {
    var a = eje(u, v); return punta({ x: F[0] - g.dx + g.L * a[0], y: F[1] - g.dy + g.L * a[1], z: F[2] - g.dz - g.L * (1 - a[2]) }, b, c, m);
  }
  return { eje: eje, ejes: ejes, punta: punta, grata: grata, puntaPara: puntaPara, GUARDADA: GUARDADA };
});
