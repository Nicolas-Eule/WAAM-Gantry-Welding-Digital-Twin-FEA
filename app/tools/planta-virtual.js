'use strict';
// Planta virtual: una máquina WAAM simulada expuesta como Raspberry Pi (MQTT y rosbridge) y como PLC (OPC UA y Modbus TCP).
// Sirve para probar el gemelo sin hardware:  npm run planta   [mqtt] [ros] [opcua] [modbus]
const net = require('net'), path = require('path');
const { Simulator } = require('../backend/simulator');
const { STATUS } = require('../backend/drivers/plc-common');

async function startPlant(opt = {}) {
  const cfg = require('../backend/config.default.json');
  const P = Object.assign({ mqtt: 1883, ros: 9090, opcua: 4840, modbus: 5020, timeScale: 1, which: ['mqtt', 'ros', 'opcua', 'modbus'], quiet: false }, opt);
  const sim = new Simulator(cfg); sim.timeScale = P.timeScale; sim.s.homed = true;
  const log = (...a) => P.quiet || console.log('[planta]', ...a), closers = [];
  const arg = { tx: 0, ty: 0, tz: 0, feed: 600, arc: false };
  const plcExec = code => {
    if (code === 1) sim.send({ cmd: 'move', stream: true, x: arg.tx, y: arg.ty, z: arg.tz, f: arg.feed, arc: arg.arc });
    else if (code === 9) { sim.s.arc = !!arg.arc; }
    else { const c = { 2: 'home', 3: 'start', 4: 'pause', 5: 'resume', 6: 'stop', 7: 'reset', 8: 'estop' }[code]; if (c) sim.send({ cmd: c }); }
  };
  const tick = setInterval(() => sim.tick(0.02), 20); closers.push(() => clearInterval(tick));

  if (P.which.includes('mqtt')) {
    const aedes = await require('aedes').Aedes.createBroker(), srv = net.createServer(aedes.handle);
    aedes.on('publish', (pk, client) => { if (client && pk.topic === 'waam/cmd') { try { sim.send(JSON.parse(pk.payload.toString())); } catch { /* ignora */ } } });
    const t = setInterval(() => aedes.publish({ topic: 'waam/state', payload: JSON.stringify(sim.state), qos: 0, retain: false }, () => {}), 100);
    await new Promise(r => srv.listen(P.mqtt, r)); log(`MQTT (agente Raspberry Pi) en mqtt://localhost:${P.mqtt}  temas waam/state, waam/cmd`);
    closers.push(() => { clearInterval(t); aedes.close(); srv.close(); });
  }
  if (P.which.includes('ros')) {
    const { WebSocketServer } = require('ws'); const wss = new WebSocketServer({ port: P.ros });
    wss.on('connection', ws => {
      ws.subs = new Set();
      ws.on('message', raw => { let m; try { m = JSON.parse(raw.toString()); } catch { return; }
        if (m.op === 'subscribe') ws.subs.add(m.topic);
        else if (m.op === 'publish' && m.topic === '/waam/cmd') { try { sim.send(JSON.parse(m.msg.data)); } catch { /* ignora */ } } });
    });
    const t = setInterval(() => { const s = sim.state; for (const ws of wss.clients) { if (ws.readyState !== 1) continue;
      if (ws.subs.has('/waam/state')) ws.send(JSON.stringify({ op: 'publish', topic: '/waam/state', msg: { data: JSON.stringify(s) } }));
      if (ws.subs.has('/joint_states')) ws.send(JSON.stringify({ op: 'publish', topic: '/joint_states', msg: { name: ['eje_x', 'eje_y', 'eje_z'], position: [s.x / 1000, s.y / 1000, s.z / 1000] } })); } }, 100);
    log(`rosbridge simulado (ROS 2) en ws://localhost:${P.ros}  temas /waam/state, /waam/cmd, /joint_states`);
    closers.push(() => { clearInterval(t); wss.close(); for (const c of wss.clients) c.terminate(); });
  }
  if (P.which.includes('opcua')) {
    const { OPCUAServer, Variant, DataType, StatusCodes } = require('node-opcua');
    const server = new OPCUAServer({ port: P.opcua, resourcePath: '', buildInfo: { productName: 'PLC virtual WAAM' }, pkiRootFolder: opt.pki });
    await server.initialize();
    const as = server.engine.addressSpace, ns = as.getOwnNamespace();
    const db = ns.addObject({ organizedBy: as.rootFolder.objects, browseName: 'DB_WAAM' });
    const rd = (name, type, get) => ns.addVariable({ componentOf: db, nodeId: `s="DB_WAAM"."${name}"`, browseName: name, dataType: type, minimumSamplingInterval: 50, value: { get: () => new Variant({ dataType: DataType[type], value: get() }) } });
    rd('PosX', 'Float', () => sim.s.x); rd('PosY', 'Float', () => sim.s.y); rd('PosZ', 'Float', () => sim.s.z);
    rd('Estado', 'Int16', () => Math.max(0, STATUS.indexOf(sim.s.status))); rd('ArcoOn', 'Boolean', () => !!sim.s.arc); rd('Ocupado', 'Boolean', () => !!sim.s.busy); rd('Referenciado', 'Boolean', () => !!sim.s.homed);
    rd('Voltaje', 'Float', () => sim.s.V); rd('Corriente', 'Float', () => sim.s.I); rd('VelAlambre', 'Float', () => sim.s.wfs); rd('Gas', 'Float', () => sim.s.gas); rd('Temperatura', 'Float', () => sim.s.temp); rd('Linea', 'Int16', () => sim.s.line);
    const st = { CmdCodigo: 0, CmdSeq: 0, ObjX: 0, ObjY: 0, ObjZ: 0, Avance: 600, ArcoReq: false, SetVoltaje: sim.set.V, SetVelAlambre: sim.set.wfs };
    const wr = (name, type) => ns.addVariable({ componentOf: db, nodeId: `s="DB_WAAM"."${name}"`, browseName: name, dataType: type, minimumSamplingInterval: 50, value: { get: () => new Variant({ dataType: DataType[type], value: st[name] }),
      set: v => { st[name] = v.value; if (name === 'CmdSeq') { Object.assign(arg, { tx: st.ObjX, ty: st.ObjY, tz: st.ObjZ, feed: st.Avance, arc: st.ArcoReq }); plcExec(st.CmdCodigo); }
        if (name === 'SetVoltaje') sim.set.V = v.value; if (name === 'SetVelAlambre') sim.set.wfs = v.value; return StatusCodes.Good; } } });
    wr('CmdCodigo', 'Int16'); wr('CmdSeq', 'Int16'); wr('ObjX', 'Float'); wr('ObjY', 'Float'); wr('ObjZ', 'Float'); wr('Avance', 'Float'); wr('ArcoReq', 'Boolean'); wr('SetVoltaje', 'Float'); wr('SetVelAlambre', 'Float');
    await server.start(); log(`PLC virtual OPC UA en opc.tcp://localhost:${P.opcua}  prefijo de nodos: ns=1;s="DB_WAAM".`);
    closers.push(() => server.shutdown(0));
  }
  if (P.which.includes('modbus')) {
    const Modbus = require('jsmodbus'), srv = new net.Server(), holding = Buffer.alloc(400);
    new Modbus.server.TCP(srv, { holding }); let seq = 0;
    const t = setInterval(() => {
      const s = sim.s; [s.x, s.y, s.z, s.V, s.I, s.wfs, s.temp, s.gas].forEach((v, i) => holding.writeFloatBE(v || 0, i * 4));
      holding.writeUInt16BE(Math.max(0, STATUS.indexOf(s.status)), 32); holding.writeUInt16BE((s.arc ? 1 : 0) | (s.busy ? 2 : 0) | (s.homed ? 4 : 0), 34); holding.writeUInt16BE(s.line & 0xffff, 36);
      const q = holding.readUInt16BE(202);
      if (q !== seq) { seq = q; Object.assign(arg, { tx: holding.readFloatBE(204), ty: holding.readFloatBE(208), tz: holding.readFloatBE(212), feed: holding.readFloatBE(216), arc: !!holding.readUInt16BE(220) }); plcExec(holding.readUInt16BE(200)); }
      const sv = holding.readFloatBE(224), sw = holding.readFloatBE(228); if (sv > 0) sim.set.V = sv; if (sw > 0) sim.set.wfs = sw;
    }, 20);
    await new Promise(r => srv.listen(P.modbus, r)); log(`PLC virtual Modbus TCP en localhost:${P.modbus} (unidad 1)`);
    closers.push(() => { clearInterval(t); srv.close(); });
  }
  return { sim, close: () => Promise.all(closers.map(c => c())) };
}
module.exports = { startPlant };
if (require.main === module) {
  const which = process.argv.slice(2).filter(a => ['mqtt', 'ros', 'opcua', 'modbus'].includes(a));
  startPlant(which.length ? { which } : {}).catch(e => { console.error(e); process.exit(1); });
}
