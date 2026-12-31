// Colocación de la pieza: escala, rotación (X, luego Y, luego Z) y apoyo en Z=0 centrada en X/Y.
// Lo usan el servidor (require) y la interfaz (<script>), para que la vista previa y el laminado coincidan siempre.
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.Colocar = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function matriz(p) {
    var r = Math.PI / 180, a = (p.rotX || 0) * r, b = (p.rotY || 0) * r, c = (p.rotZ || 0) * r, k = p.escala > 0 ? +p.escala : 1;
    var ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca].map(function (v) { return v * k; });
  }
  function colocar(tri, p) {
    var m = matriz(p || {}), t = new Float32Array(tri.length), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], i, k;
    for (i = 0; i < tri.length; i += 3) {
      var x = tri[i], y = tri[i + 1], z = tri[i + 2];
      for (k = 0; k < 3; k++) { var v = m[3 * k] * x + m[3 * k + 1] * y + m[3 * k + 2] * z; t[i + k] = v; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    }
    var cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2;
    for (i = 0; i < t.length; i += 3) { t[i] -= cx; t[i + 1] -= cy; t[i + 2] -= lo[2]; }
    return { tri: t, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
  }
  return { colocar: colocar, matriz: matriz };
});
