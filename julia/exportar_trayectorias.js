'use strict';
// Convierte los ocho ejemplos de la aplicacion en trayectorias con tiempo para el analisis en Julia.
// Uso, desde la carpeta analisis:  node exportar_trayectorias.js   (requiere "npm ci" en ../app y Python 3)
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const APP = path.join(__dirname, '..', 'app'), R = f => require(path.join(APP, 'backend', f)), { Twin } = R('core.js'), { slice } = R('slicer.js'), M = R('malla.js'), gc = R('gcode.js');
const EJ = path.join(APP, 'web', 'ejemplos'), SAL = path.join(__dirname, 'trayectorias');
(async () => {
  const t = new Twin(fs.mkdtempSync(path.join(os.tmpdir(), 'tray-'))); t.log = () => {};
  for (const e of JSON.parse(fs.readFileSync(path.join(EJ, 'index.json'), 'utf8'))) {
    const f = path.join(EJ, e.archivo), nombre = e.archivo.replace(/\.\w+$/, ''); let g;
    if (e.tipo === 'gcode') g = fs.readFileSync(f, 'utf8');
    else if (e.tipo === 'python') g = execFileSync(process.env.PYTHON || 'python3', [f], { env: { ...process.env, PYTHONPATH: path.join(APP, 'backend') }, encoding: 'utf8' });
    else g = slice(M.reparar((await M.leer(fs.readFileSync(f), e.archivo)).tri).tri, { ...(e.params || {}), zMax: t.zUtil }, t.cfg.gcode, t.maq).gcode;
    for (const limpia of [false, true]) {
      t.cfg.limpieza.activa = limpia; t.loadProgram(g, e.archivo, 'gcode');
      const o = ['tipo,x_mm,y_mm,z_mm,duracion_s,hasta_C,capa'], n = v => (+(+v || 0).toFixed(3)); let arco = 0;
      for (const s of t.program.segs) {
        if (s.t === 'move' && s.x != null) { const d = gc.durar(s, t.cfg), c = s.arc && !s.rapid ? 'arco' : s.grata ? 'grata' : 'viaje'; if (c === 'arco') { arco += d; if (o[o.length - 1][0] !== 'a') o.push(['inicio', n(s.from.x), n(s.from.y), n(s.z), 0, 0, s.layer].join(',')); } o.push([c, n(s.x), n(s.y), n(s.z), n(d), 0, s.layer].join(',')); }
        else if (s.t === 'dwell') o.push([s.arc ? 'crater' : 'espera', 0, 0, 0, n(s.s), s.hasta || 0, s.layer].join(','));
      }
      const sal = `${nombre}_${limpia ? 'con' : 'sin'}_limpieza.csv`; fs.writeFileSync(path.join(SAL, sal), o.join('\n') + '\n');
      console.log(sal, 'capas', t.program.stats.layers, 'arco', Math.round(arco) + ' s', 'total', Math.round(t.program.stats.tTot) + ' s', 'limpiezas', t.program.stats.nLimp, t.program.lint.filter(l => l.sev === 'error').length ? 'ERROR' : '');
    }
  }
  process.exit();
})();
