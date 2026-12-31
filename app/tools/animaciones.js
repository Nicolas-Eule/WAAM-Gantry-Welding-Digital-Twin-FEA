'use strict';
// Graba el deposito de cada pieza de ejemplo con la rutina de limpieza activa.  Uso: node tools/animaciones.js [pieza]   Deja cuadros PNG en la carpeta temporal indicada en SALIDA.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process'), pp = require('puppeteer-core'), { startServer } = require('../backend/server'), { slice } = require('../backend/slicer'), M = require('../backend/malla');
const EJ = path.join(__dirname, '..', 'web', 'ejemplos'), SAL = process.env.SALIDA || fs.mkdtempSync(path.join(os.tmpdir(), 'anim-')), w = t => new Promise(r => setTimeout(r, t));
(async () => {
  const s = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'an-')), 0), T = s.twin, S = T.sim; T.cfg.aceptado = { version: 2 };
  const b = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(); await p.setViewport({ width: 1180, height: 760 });
  await p.setRequestInterception(true); p.on('request', q => q.url().endsWith('/app.js') ? q.respond({ contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8') + '\nwindow.VV=()=>viewer;' }) : q.continue());
  await p.goto(s.url); await p.waitForFunction(() => document.querySelector('#loading').hidden, { timeout: 180000 }); await p.addStyleTag({ content: 'aside,header,#viewOpts,#cube,.cube,#viewcube,#homeBtn,#vhelp,#legend,#dro,#repro,#banner{visibility:hidden!important}' }); T.setLimpieza({ activa: true });
  for (const e of JSON.parse(fs.readFileSync(path.join(EJ, 'index.json'), 'utf8'))) {
    const nom = e.archivo.replace(/\.\w+$/, ''), f = path.join(EJ, e.archivo); if (process.argv[2] && process.argv[2] !== nom) continue; let g;
    if (e.tipo === 'gcode') g = fs.readFileSync(f, 'utf8'); else if (e.tipo === 'python') g = execFileSync(process.env.PYTHON || 'python3', [f], { env: { ...process.env, PYTHONPATH: path.join(__dirname, '..', 'backend') }, encoding: 'utf8' }); else g = slice(M.reparar((await M.leer(fs.readFileSync(f), e.archivo)).tri).tri, { ...(e.params || {}), zMax: T.zUtil }, T.cfg.gcode, T.maq).gcode;
    T.loadProgram(g, e.nombre, 'gcode'); await w(1500); const o = T.offset, bb = T.program.stats.bbox, dir = path.join(SAL, nom); fs.mkdirSync(dir, { recursive: true });
    await p.evaluate((x, y, z, d) => { const v = VV(), c = v.m2w(x, y, z); v.anim = null; v.T.copy(c); v.q.copy(v.viewQuat([-0.75, 0.62, 0.95])); v.d = d; v.dirty = true; }, o.x, o.y, o.z + bb.max[2] / 2 + 14, 0.52);
    // cuadros por capa: mitad y final del cordon, y dos momentos de la limpieza
    const L = T.program.stats.layers, usa = [...new Set(Array.from({ length: Math.min(L, 11) }, (_, i) => Math.round(1 + i * (L - 1) / (Math.min(L, 11) - 1))))], metas = [];
    for (const n of usa) for (const [fl, us] of [[q => q.arc && !q.rapid && !q.grata, [0.45, 0.97]], [q => q.grata && !q.rapid, [0.25, 0.8]]]) { const l = T.program.msegs.filter(q => q.t === 'move' && q.layer === n && fl(q)); if (l.length) for (const u of us) metas.push([l[Math.floor(u * (l.length - 1))].line, n]); }
    T.command({ cmd: 'start' }); let k = 0; const cap = [];
    for (const [m, n] of metas) { S.timeScale = 100; while (S.s.status !== 'IDLE' && (S.s.line || 0) < m) { if (m - (S.s.line || 0) < 12) S.timeScale = 15; await w(8); } S.timeScale = 1e-6; await w(380); await p.screenshot({ path: path.join(dir, String(k++).padStart(3, '0') + '.png'), clip: { x: 0, y: 48, width: 760, height: 620 } }); cap.push([n, L, S.s.grata ? 'limpieza' : 'deposito', Math.round(S.tTrue)]); }
    fs.writeFileSync(path.join(dir, 'cuadros.json'), JSON.stringify({ titulo: e.nombre, cap }));
    S.timeScale = 1; S.send({ cmd: 'stop' }); await w(300); console.log(nom, 'listo');
  }
  await b.close(); process.exit();
})();
