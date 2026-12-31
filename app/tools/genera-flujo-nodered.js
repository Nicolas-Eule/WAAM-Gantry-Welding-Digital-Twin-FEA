'use strict';
// Genera integraciones/node-red/flujo_dtwaam.json y prueba la lógica de sus nodos función con un contexto simulado.
const fs = require('fs'), path = require('path');
const F = {
cmd2plc: `// Comando JSON del gemelo -> objeto {variable: valor} para el PLC (mismo contrato que OPC UA/Modbus directo)
const c = msg.payload, plc = flow.get('plc') || { PosX: 0, PosY: 0, PosZ: 0 };
const COD = { home: 2, start: 3, pause: 4, resume: 5, stop: 6, reset: 7, estop: 8 };
let o = null;
if (c.cmd === 'move') o = { CmdCodigo: 1, ObjX: c.x ?? plc.PosX, ObjY: c.y ?? plc.PosY, ObjZ: c.z ?? plc.PosZ, Avance: c.f || 600, ArcoReq: !!c.arc };
else if (c.cmd === 'jog') { o = { CmdCodigo: 1, ObjX: plc.PosX, ObjY: plc.PosY, ObjZ: plc.PosZ, Avance: c.f || 600, ArcoReq: false }; o['Obj' + c.axis.toUpperCase()] += c.dist; }
else if (c.cmd === 'arc') o = { CmdCodigo: 9, ArcoReq: !!c.on };
else if (c.cmd === 'set') o = { SetVoltaje: c.V, SetVelAlambre: c.wfs };
else if (COD[c.cmd]) o = { CmdCodigo: COD[c.cmd] };
if (!o) return null;
if (o.CmdCodigo) { const s = ((flow.get('seq') || 0) + 1) % 30000; flow.set('seq', s); o.CmdSeq = s; }   // el PLC ejecuta en el cambio de CmdSeq
msg.payload = o; return msg;`,
simWrite: `// PLC SIMULADO (escritura). Reemplace este nodo por el de escritura de su PLC (S7 / OPC UA / Modbus).
const p = flow.get('plc') || { PosX: 0, PosY: 0, PosZ: 0, Estado: 0, ArcoOn: false, Ocupado: false, Referenciado: true, Voltaje: 0, Corriente: 0, VelAlambre: 0, Gas: 0, Linea: 0, obj: null, setV: 20, setW: 4.5 };
const w = msg.payload;
if (w.SetVoltaje) p.setV = w.SetVoltaje; if (w.SetVelAlambre) p.setW = w.SetVelAlambre;
if (w.CmdCodigo === 1) { p.obj = { x: w.ObjX, y: w.ObjY, z: w.ObjZ, f: w.Avance }; p.ArcoOn = !!w.ArcoReq; }
else if (w.CmdCodigo === 9) p.ArcoOn = !!w.ArcoReq;
else if (w.CmdCodigo === 2) p.obj = { x: 0, y: 0, z: p.PosZ, f: 1500 };
else if (w.CmdCodigo === 6 || w.CmdCodigo === 4) { p.obj = null; p.ArcoOn = false; }
else if (w.CmdCodigo === 8) { p.obj = null; p.ArcoOn = false; p.Estado = 4; }
else if (w.CmdCodigo === 7) p.Estado = 0;
flow.set('plc', p); return null;`,
simRead: `// PLC SIMULADO (lectura, cada 100 ms). Reemplace este nodo por el de lectura cíclica de su PLC.
const p = flow.get('plc'); if (!p) return null; const dt = 0.1;
if (p.obj && p.Estado !== 4) {
  const d = [p.obj.x - p.PosX, p.obj.y - p.PosY, p.obj.z - p.PosZ], L = Math.hypot(...d), s = p.obj.f / 60 * dt;
  if (L <= s) { p.PosX = p.obj.x; p.PosY = p.obj.y; p.PosZ = p.obj.z; p.obj = null; } else { p.PosX += d[0] / L * s; p.PosY += d[1] / L * s; p.PosZ += d[2] / L * s; }
}
p.Ocupado = !!p.obj; p.Voltaje = p.ArcoOn ? p.setV : 0; p.VelAlambre = p.ArcoOn ? p.setW : 0; p.Corriente = p.ArcoOn ? 30 + 31 * p.setW : 0; p.Gas = p.ArcoOn ? 15 : 0;
flow.set('plc', p); msg.payload = p; return msg;`,
plc2state: `// Variables del PLC -> telemetría JSON para el gemelo (tema waam/state)
const p = msg.payload, EST = ['IDLE', 'RUN', 'HOLD', 'ALARM', 'ESTOP', 'HOMING'];
flow.set('plc', Object.assign(flow.get('plc') || {}, p));
msg.payload = { x: p.PosX, y: p.PosY, z: p.PosZ, status: EST[p.Estado] || 'IDLE', arc: !!p.ArcoOn, busy: !!p.Ocupado, homed: !!p.Referenciado,
  V: p.Voltaje, I: p.Corriente, wfs: p.VelAlambre, gas: p.Gas, line: p.Linea || 0 };
if (p.Temperatura != null) msg.payload.temp = p.Temperatura;
return msg;`
};
// --- prueba de la lógica ---
const ctx = {}, flow = { get: k => ctx[k], set: (k, v) => { ctx[k] = v; } };
const run = (name, payload) => new Function('msg', 'flow', F[name])({ payload }, flow);
run('simWrite', {}); let m = run('cmd2plc', { cmd: 'move', x: 30, y: 10, z: 5, f: 3000, arc: true }); run('simWrite', m.payload);
let st; for (let i = 0; i < 30; i++) st = run('plc2state', run('simRead', null).payload).payload;
if (!(Math.abs(st.x - 30) < 1e-6 && st.arc && !st.busy && st.V > 0 && m.payload.CmdSeq === 1)) { console.error('FALLA lógica del flujo', st); process.exit(1); }
m = run('cmd2plc', { cmd: 'jog', axis: 'y', dist: -4, f: 3000 }); run('simWrite', m.payload); for (let i = 0; i < 10; i++) st = run('plc2state', run('simRead', null).payload).payload;
if (Math.abs(st.y - 6) > 1e-6 || st.arc) { console.error('FALLA jog', st); process.exit(1); }
// --- flujo ---
const fn = (id, name, key, x, y, wires) => ({ id, type: 'function', z: 'dtw_tab', name, func: F[key], outputs: 1, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [], x, y, wires: [wires] });
const flowJson = [
  { id: 'dtw_tab', type: 'tab', label: 'DT-WAAM ↔ PLC', disabled: false, info: 'Puente entre el gemelo digital DT-WAAM (MQTT) y el PLC. Incluye un PLC simulado para probar; sustitúyalo por los nodos de su PLC.' },
  { id: 'dtw_broker', type: 'mqtt-broker', name: 'Broker DT-WAAM', broker: 'localhost', port: '1883', clientid: '', autoConnect: true, usetls: false, protocolVersion: '4', keepalive: '60', cleansession: true, autoUnsubscribe: true },
  { id: 'dtw_c1', type: 'comment', z: 'dtw_tab', name: 'Comandos: gemelo → PLC', info: '', x: 150, y: 60, wires: [] },
  { id: 'dtw_in', type: 'mqtt in', z: 'dtw_tab', name: 'waam/cmd', topic: 'waam/cmd', qos: '1', datatype: 'json', broker: 'dtw_broker', nl: false, rap: true, rh: 0, inputs: 0, x: 130, y: 120, wires: [['dtw_f1']] },
  fn('dtw_f1', 'Comando → variables PLC', 'cmd2plc', 370, 120, ['dtw_f2', 'dtw_dbg']),
  fn('dtw_f2', 'PLC simulado: escritura (reemplazar)', 'simWrite', 690, 120, []),
  { id: 'dtw_dbg', type: 'debug', z: 'dtw_tab', name: 'variables a escribir', active: false, tosidebar: true, console: false, tostatus: false, complete: 'payload', targetType: 'msg', x: 660, y: 180, wires: [] },
  { id: 'dtw_c2', type: 'comment', z: 'dtw_tab', name: 'Telemetría: PLC → gemelo (10 Hz)', info: '', x: 180, y: 260, wires: [] },
  { id: 'dtw_tick', type: 'inject', z: 'dtw_tab', name: 'cada 100 ms', props: [{ p: 'payload' }], repeat: '0.1', crontab: '', once: true, onceDelay: 0.5, topic: '', payload: '', payloadType: 'date', x: 140, y: 320, wires: [['dtw_f3']] },
  fn('dtw_f3', 'PLC simulado: lectura (reemplazar)', 'simRead', 400, 320, ['dtw_f4']),
  fn('dtw_f4', 'Variables PLC → estado JSON', 'plc2state', 700, 320, ['dtw_out']),
  { id: 'dtw_out', type: 'mqtt out', z: 'dtw_tab', name: 'waam/state', topic: 'waam/state', qos: '0', retain: 'false', respTopic: '', contentType: '', userProps: '', correl: '', expiry: '', broker: 'dtw_broker', x: 950, y: 320, wires: [] }
];
const out = path.join(__dirname, '..', '..', 'integraciones', 'node-red', 'flujo_dtwaam.json');
fs.writeFileSync(out, JSON.stringify(flowJson, null, 1)); console.log('OK lógica del flujo; escrito', path.relative(process.cwd(), out));
