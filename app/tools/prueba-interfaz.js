'use strict';
// Prueba de la interfaz en un navegador real: autoprueba completa y ausencia de errores de consola. Uso: node tools/prueba-interfaz.js [carpeta-de-capturas]
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), os = require('os'), { startServer } = require('../backend/server');
const RUTAS = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
(async () => {
  const chrome = RUTAS.find(r => r && fs.existsSync(r)); if (!chrome) { console.log('OMITIDA: no hay Chrome en este equipo'); process.exit(0); }
  const dir = process.argv[2], srv = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'dtwaam-ui-')), 0), errores = [];
  const b = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(); await p.setViewport({ width: 1600, height: 950 });
  p.on('console', m => { if (m.type() === 'error' && !/api\/state|\/py\/|status of 404/.test(m.text())) errores.push(m.text()); }); p.on('pageerror', e => errores.push('página: ' + e.message));
  await p.goto(srv.url); await p.waitForFunction(() => document.querySelector('#loading').hidden && document.querySelector('#dlg').open, { timeout: 90000 });
  const espera = ms => new Promise(r => setTimeout(r, ms)), foto = async n => { if (dir) { fs.mkdirSync(dir, { recursive: true }); await p.screenshot({ path: path.join(dir, n + '.png') }); } }, clic = s => p.evaluate(s => document.querySelector(s).click(), s), tab = t => clic(`nav button[data-tab="${t}"]`), src = t => clic(`#srcSeg button[data-s="${t}"]`);
  await foto('00_condiciones'); await clic('#dlg input'); await clic('#dlgF button'); await espera(500); if (!srv.twin.cfg.aceptado) errores.push('no se guardó la aceptación de condiciones');
  const r = await p.evaluate(() => window.autoprueba()); console.log(r); if (!r.ok) errores.push('autoprueba');
  // Reproducción: acelerar en marcha, pausar, y ninguna marca ajena en la interfaz
  await clic('#rPlay'); await espera(1500); const v1 = srv.twin.sim.tProg; for (let i = 0; i < 4; i++) await clic('#rMas'); await espera(1500); const v2 = srv.twin.sim.tProg - v1;
  if (srv.twin.sim.timeScale !== 20 || srv.twin.sim.s.status !== 'RUN' || !(v2 > 5 * v1)) errores.push(`velocidad en marcha: ×${srv.twin.sim.timeScale}, ${v1} s, ${v2} s`);
  await clic('#rPlay'); await espera(400); if (srv.twin.sim.s.status !== 'HOLD') errores.push('la barra no pausó'); await clic('#rStop'); await espera(300);
  const ajenas = await p.evaluate(() => /inventor|solidworks/i.test(document.documentElement.outerHTML)); if (ajenas) errores.push('marcas de terceros en la interfaz');
  if (dir) {
    await espera(1500); await tab('Preparar'); await clic('#fitPiece'); await espera(1500); await foto('01_pieza3d');
    await p.evaluate(() => document.querySelector('#termo').scrollIntoView()); await foto('02_diagnostico');
    await p.evaluate(() => { document.querySelector('#panels').scrollTop = 0; }); await src('Ejemplos'); await espera(300);
    await p.evaluate(() => [...document.querySelectorAll('.ex')].find(e => e.textContent.includes('Jarrón hexagonal girado (')).querySelector('button').click()); await p.waitForFunction(() => document.querySelector('#prog').textContent.includes('jarron') && document.querySelector('#stlSlice').textContent.startsWith('Laminar'), { timeout: 60000 }); await espera(4000); await foto('03_jarron');
    await tab('Operación'); await clic('#rPlay'); await p.evaluate(() => { const v = document.querySelector('#rVel'); v.value = v.max; v.oninput(); }); await espera(9000); await foto('04_simulacion');
    await tab('Proceso'); await espera(600); await foto('05_proceso'); await clic('#stop');
    await tab('Galería'); await espera(300); await foto('06_galeria'); await p.evaluate(() => document.querySelector('#pubform').scrollIntoView()); await foto('07_publicar');
    await tab('Ajustes'); await clic('#zAdd'); await espera(200); await p.evaluate(() => { document.querySelector('#panels').scrollTop = 0; }); await foto('08_ajustes'); await p.evaluate(() => { document.querySelector('#panels').scrollTop = 1e5; }); await foto('09_ajustes2');
    await tab('Conexiones'); await foto('10_conexiones'); await tab('Registro'); await foto('11_registro'); await clic('#pjSave'); await espera(200); await foto('12_guardar'); await clic('#dlgF button');
    await clic('#themeBtn'); await tab('Operación'); await clic('#homeBtn'); await espera(1500); await foto('13_oscuro');
  }
  await b.close(); srv.twin.stop(); if (errores.length) { console.log('ERRORES', errores); process.exit(1); } console.log('Interfaz correcta'); process.exit(0);
})().catch(e => { console.error('FALLA', e); process.exit(1); });
