'use strict';
// Configuración: carga con mezcla profunda, validación de lo que envía la interfaz y cifrado de secretos en disco.
const fs = require('fs'), path = require('path');
const obj = v => v && typeof v === 'object' && !Array.isArray(v);
const PROH = new Set(['__proto__', 'constructor', 'prototype']);
const mezcla = (d, u) => { const o = { ...d }; for (const k of Object.keys(u || {})) if (!PROH.has(k)) o[k] = obj(o[k]) && obj(u[k]) ? mezcla(o[k], u[k]) : u[k]; return o; };
const DEF = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'config.default.json'), 'utf8'));
// En la aplicación de escritorio, main.js inyecta el almacén del sistema (DPAPI, llavero de macOS o libsecret).
const secretos = { cifrar: null, descifrar: null };
const recorrer = (c, f) => { if (c.server && c.server.token) c.server.token = f(c.server.token); for (const p of c.connections || []) if (p.opts && p.opts.password) p.opts.password = f(p.opts.password); return c; };
const aDisco = c => recorrer(JSON.parse(JSON.stringify(c)), s => secretos.cifrar ? 'enc:' + secretos.cifrar(s) : s);
const deDisco = c => recorrer(c, s => { if (!String(s).startsWith('enc:')) return s; try { return secretos.descifrar(s.slice(4)); } catch { return ''; } });

function cargar(dir) {
  const def = DEF();
  try {
    const u = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    if ((u.configVersion || 1) < def.configVersion) { for (const k of ['machine', 'gcode', 'process', 'configVersion', 'workOffset']) delete u[k]; }   // cambió la calibración: se conservan conexiones y servicios
    const c = mezcla(def, u), signos = [8212, 183].map(n => String.fromCharCode(n)); for (const k of c.connections || []) if (typeof k.name === 'string') for (const x of signos) k.name = k.name.split(x).join('-');
    return validar(deDisco(c));
  } catch { return def; }
}
function guardar(dir, c) {
  const f = path.join(dir, 'config.json'), t = f + '.tmp';
  fs.writeFileSync(t, JSON.stringify(aDisco(c), null, 2), { mode: 0o600 }); fs.renameSync(t, f);          // escritura atómica: un corte de energía no daña la configuración
}
const HOST = /^[A-Za-z0-9]([A-Za-z0-9.-]{0,252}[A-Za-z0-9])?$|^[0-9a-fA-F:]{2,45}$/;
/** Lanza un error si un valor pondría a la máquina o al equipo en un estado inválido. */
function validar(c) {
  const no = m => { throw new Error('Configuración rechazada: ' + m); }, num = (v, lo, hi, n) => (typeof v === 'number' && v >= lo && v <= hi) || no(`${n} fuera de rango`);
  for (const a of ['x', 'y', 'z']) { const e = c.machine.axes[a]; num(e.min, -1e4, 1e4, 'mínimo ' + a); num(e.max, -1e4, 1e4, 'máximo ' + a); if (e.max <= e.min) no('recorrido del eje ' + a); num(e.vmax, 0.1, 2000, 'velocidad del eje ' + a); }
  const l = c.process.limits; num(l.vMin, 0, 60, 'voltaje mínimo'); num(l.vMax, l.vMin, 60, 'voltaje máximo'); num(l.wfsMin, 0, 30, 'alambre mínimo'); num(l.wfsMax, l.wfsMin, 30, 'alambre máximo'); num(l.avanceMax, 1, 10000, 'avance máximo');
  num(c.process.wireDiameter, 0.4, 5, 'diámetro de alambre'); num(c.process.thermal.tau, 1, 1e5, 'constante de tiempo'); num(c.process.thermal.mEff, 0.01, 1e4, 'masa efectiva');
  const t = c.machine.antorcha; for (const k of ['radioBoquilla', 'alturaBoquilla', 'radioCuerpo', 'alturaCuerpo']) num(t[k], 0, 500, k);
  const w = c.machine.muneca, g = c.machine.grata, s = c.sustrato; num(w.L, 40, 500, 'largo de la muñeca'); num(w.dz, -200, 200, 'altura de la muñeca'); num(w.bMax, 0, 90, 'inclinación máxima'); num(w.cMax, 0, 180, 'giro máximo'); num(w.vmax, 1, 720, 'velocidad de la muñeca');
  for (const k of ['dx', 'dy', 'dz']) num(g[k], -500, 500, 'posición de la grata'); num(g.radio, 1, 200, 'radio de la grata'); num(g.L, 40, 500, 'largo de la grata'); num(g.uMax, 90, 180, 'inclinación de la grata'); num(g.vMax, 90, 180, 'giro de la grata'); num(g.vmax, 1, 720, 'velocidad de giro de la grata');
  num(c.limpieza.temp, 40, 500, 'temperatura de limpieza'); num(c.limpieza.avance, 50, 3000, 'avance de limpieza'); num(c.limpieza.penetracion, 0, 5, 'penetración de las cerdas');
  for (const k of ['L', 'W']) num(s[k], 10, 3000, 'tamaño del sustrato'); num(s.x, -1e4, 1e4, 'posición del sustrato'); num(s.y, -1e4, 1e4, 'posición del sustrato'); num(s.espesor, 0.5, 100, 'espesor del sustrato'); num(s.margen, 0, 500, 'margen del sustrato');
  if (!Array.isArray(c.machine.zonas) || c.machine.zonas.length > 30) no('zonas de exclusión'); for (const z of c.machine.zonas) for (const i of [0, 1, 2]) { num(z.min[i], -1e4, 1e4, 'zona'); num(z.max[i], z.min[i], 1e4, 'zona'); }
  num(c.server.port, 1, 65535, 'puerto'); num(c.broker.port, 1, 65535, 'puerto del broker'); if (c.server.remote && c.server.token && c.server.token.length < 16) no('el token de control debe tener al menos 16 caracteres');
  if (!Array.isArray(c.connections) || !c.connections.length) no('sin conexiones');
  for (const p of c.connections) for (const e of p.endpoints || []) { if (!HOST.test(e.host || '')) no(`dirección «${e.host}» no válida`); num(e.port, 1, 65535, 'puerto de conexión'); }
  num(c.privacidad.diasHistorial, 1, 3650, 'días de historial'); return c;
}
module.exports = { cargar, guardar, validar, mezcla, secretos, DEF };
