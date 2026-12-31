'use strict';
// Contrato de comandos para PLC (OPC UA y Modbus): un código + argumentos + contador de secuencia (handshake por flanco).
const CODES = { move: 1, home: 2, start: 3, pause: 4, resume: 5, stop: 6, reset: 7, estop: 8, arc: 9 };
const STATUS = ['IDLE', 'RUN', 'HOLD', 'ALARM', 'ESTOP', 'HOMING'];
/** Traduce un comando normalizado a {code, tx, ty, tz, feed, arc} o {setV, setWfs}. `last` = última posición conocida. */
function encode(c, last) {
  if (c.cmd === 'set') return { setV: c.V, setWfs: c.wfs };
  if (c.cmd === 'jog') { const t = { x: last.x ?? 0, y: last.y ?? 0, z: last.z ?? 0 }; t[c.axis] += c.dist; return { code: 1, tx: t.x, ty: t.y, tz: t.z, feed: c.f || 600, arc: false }; }
  if (c.cmd === 'move') return { code: 1, tx: c.x ?? last.x ?? 0, ty: c.y ?? last.y ?? 0, tz: c.z ?? last.z ?? 0, feed: c.f || 600, arc: !!c.arc };
  if (c.cmd === 'arc') return { code: 9, arc: !!c.on };
  return CODES[c.cmd] ? { code: CODES[c.cmd] } : null;
}
module.exports = { CODES, STATUS, encode };
