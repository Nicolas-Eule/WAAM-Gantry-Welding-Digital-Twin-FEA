// Python (Pyodide) en un hilo del navegador. La política de contenido con que se sirve este archivo solo le permite leer /py/:
// el script no puede llegar a la API del gemelo, a la máquina, al disco ni a internet.
let py;
self.onmessage = async ({ data }) => {
  const out = [], err = []; let n = 0; const base = new URL('.', self.location).href;
  try {
    if (!py) {
      const { loadPyodide } = await import(base + 'pyodide.mjs'); py = await loadPyodide({ indexURL: base });
      py.FS.mkdirTree('/dtwaam'); py.FS.writeFile('/dtwaam/waam.py', await (await fetch(base + 'waam.py')).text()); py.runPython("import sys\nsys.path.insert(0, '/dtwaam')");
    }
    self.postMessage({ listo: true });
    py.setStdout({ batched: s => { n += s.length; if (n > 40e6) throw new Error('salida mayor a 40 MB'); out.push(s); } }); py.setStderr({ batched: s => err.length < 500 && err.push(s) });
    py.runPython("import sys\nsys.modules.pop('waam', None)"); const ns = py.globals.get('dict')();
    try { await py.runPythonAsync(data.code, { globals: ns }); } finally { ns.destroy(); }
    self.postMessage({ ok: true, stdout: out.join('\n'), stderr: err.join('\n'), version: py.version });
  } catch (e) { self.postMessage({ ok: false, stdout: '', stderr: err.join('\n') + '\n' + String(e.message || e), version: py && py.version }); }
};
