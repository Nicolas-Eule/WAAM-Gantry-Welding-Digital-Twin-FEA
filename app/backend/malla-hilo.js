'use strict';
// Los archivos 3D se leen y laminan en un hilo aparte, sin variables de entorno, con memoria y tiempo limitados:
// un archivo dañino puede tumbar el hilo, pero no la aplicación.
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
if (!isMainThread && workerData && workerData.malla) {
  const M = require('./malla');
  parentPort.once('message', async ({ op, a }) => {
    try {
      let r;
      if (op === 'importar') { const { tri, notas } = await M.leer(a.buf, a.nombre), x = M.reparar(tri); r = { ...x, notas }; }
      else if (op === 'laminar') r = require('./slicer').slice(a.tri, a.params, a.gc, a.maq);
      else if (op === 'orientar') r = M.orientar(a.tri, a.lim, a.modo);
      parentPort.postMessage({ ok: true, r });
    } catch (e) { parentPort.postMessage({ ok: false, error: String(e.message || e).slice(0, 300) }); }
  });
}
function hilo(op, a, ms = 120000) {
  return new Promise((si, no) => {
    const w = new Worker(__filename, { workerData: { malla: true }, env: {}, resourceLimits: { maxOldGenerationSizeMb: 2048 } });
    const t = setTimeout(() => { w.terminate(); no(new Error(`La operación superó ${ms / 1000} s y se canceló`)); }, ms);
    const fin = f => x => { clearTimeout(t); w.terminate(); f(x); };
    w.once('message', fin(m => m.ok ? si(m.r) : no(new Error(m.error)))); w.once('error', fin(e => no(new Error('No se pudo procesar el archivo: ' + e.message)))); w.postMessage({ op, a });
  });
}
module.exports = { hilo };
