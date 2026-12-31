'use strict';
// Python instalado en el equipo. Está deshabilitado de fábrica: un script ejecutado así tiene los permisos del usuario.
// El motor predeterminado es Pyodide, aislado en la interfaz (web/py/hilo.js).
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const HELPER = fs.readFileSync(path.join(__dirname, 'waam.py'), 'utf8');
const MAX_OUT = 40 * 1024 * 1024;

let sysPy;
function systemPython() {
  if (sysPy !== undefined) return sysPy;
  const cands = process.platform === 'win32' ? [['py', ['-3']], ['python', []], ['python3', []]] : [['python3', []], ['python', []]];
  for (const [cmd, args] of cands) {
    try {
      const r = spawnSync(cmd, [...args, '-c', 'import sys;print(sys.version.split()[0])'], { timeout: 6000, encoding: 'utf8', windowsHide: true });
      if (r.status === 0 && /^3\./.test((r.stdout || '').trim())) return (sysPy = { cmd, args, version: r.stdout.trim() });
    } catch { /* no disponible */ }
  }
  return (sysPy = null);
}

function runSystem(code, timeoutMs) {
  const py = systemPython(); if (!py) return Promise.reject(new Error('No se encontró Python 3 en este equipo'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtwaam-py-'));
  fs.writeFileSync(path.join(dir, 'waam.py'), HELPER); fs.writeFileSync(path.join(dir, 'programa.py'), code);
  return new Promise(resolve => {
    const t0 = Date.now(), out = [], err = []; let size = 0, killed = null;
    const ch = spawn(py.cmd, [...py.args, '-u', 'programa.py'], { cwd: dir, windowsHide: true, env: { ...Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'LANG'].filter(k => process.env[k]).map(k => [k, process.env[k]])), PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' } });
    const timer = setTimeout(() => { killed = `tiempo límite de ${timeoutMs / 1000} s agotado`; ch.kill(); }, timeoutMs);
    ch.stdout.on('data', d => { size += d.length; if (size > MAX_OUT) { killed = 'salida mayor a 40 MB'; ch.kill(); } else out.push(d); });
    ch.stderr.on('data', d => err.push(d));
    ch.on('error', e => { err.push(Buffer.from(String(e.message))); });
    ch.on('close', status => {
      clearTimeout(timer); fs.rm(dir, { recursive: true, force: true }, () => {});
      const stderr = Buffer.concat(err).toString('utf8') + (killed ? `\nEjecución detenida: ${killed}` : '');
      resolve({ ok: status === 0 && !killed, stdout: Buffer.concat(out).toString('utf8'), stderr, engine: `Python ${py.version} del sistema`, ms: Date.now() - t0 });
    });
  });
}

const run = (code, timeoutMs = 30000) => runSystem(code, timeoutMs);

module.exports = { run, systemPython };
