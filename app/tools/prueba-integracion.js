'use strict';
// Prueba de integración: el gemelo se conecta a la planta virtual por cada protocolo, con un primer extremo caído
// para verificar la conmutación (failover), mueve un eje y ejecuta un programa WAAM corto.
const fs = require('fs'), os = require('os'), path = require('path');
const { startPlant } = require('./planta-virtual');
const { Twin } = require('../backend/core');
const gcode = require('../backend/gcode');
const wait = (cond, ms, what) => new Promise((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (cond()) { clearInterval(i); res(); } else if (Date.now() - t0 > ms) { clearInterval(i); rej(new Error('tiempo agotado: ' + what)); } }, 25); });
const TOL = 8; const ports = { mqtt: 18830, ros: 19090, opcua: 14840, modbus: 15020 };
const cases = [
  { name: 'Raspberry Pi por MQTT (programa completo)', driver: 'mqtt', port: ports.mqtt, opts: { base: 'waam', program: true } },
  { name: 'Node-RED/PLC por MQTT (punto a punto)', driver: 'mqtt', port: ports.mqtt, opts: { base: 'waam', program: false } },
  { name: 'Raspberry Pi por ROS 2 (rosbridge)', driver: 'rosbridge', port: ports.ros, opts: { program: true, stateTopic: '/waam/state', cmdTopic: '/waam/cmd', jointTopic: '/joint_states', joints: { x: 'eje_x', y: 'eje_y', z: 'eje_z' } } },
  { name: 'PLC por OPC UA', driver: 'opcua', port: ports.opcua, opts: null },
  { name: 'PLC por Modbus TCP', driver: 'modbus', port: ports.modbus, opts: { unitId: 1, interval: 50 } }
];
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dtwaam-'));
  const plant = await startPlant({ ...ports, timeScale: 8, quiet: true, pki: path.join(tmp, 'pki') });
  let fail = 0;
  for (const c of cases) {
    const dir = fs.mkdtempSync(path.join(tmp, 'd-')); const twin = new Twin(dir); const t0 = Date.now();
    try {
      const base = twin.cfg.connections.find(x => x.driver === c.driver);
      const opts = c.opts || { ...base.opts, prefix: 'ns=1;s="DB_WAAM".', interval: 50 };
      twin.cfg.connections = [{ id: 't', name: c.name, driver: c.driver, endpoints: [{ name: 'Ethernet (caído)', host: '127.0.0.1', port: 9 }, { name: 'Wi-Fi', host: '127.0.0.1', port: c.port }], opts }];
      twin.cfg.activeConnection = 't'; plant.sim.send({ cmd: 'stop' }); plant.sim.queue = []; Object.assign(plant.sim.s, { x: 100, y: 100, z: 60, arc: false, status: 'IDLE' });
      twin.start();
      await wait(() => twin.linkStatus.state === 'connected', 15000, 'conexión');
      if (twin.linkStatus.endpoint.name !== 'Wi-Fi' || twin.linkStatus.failovers < 1) throw new Error('no conmutó al segundo extremo');
      await wait(() => Math.abs(twin.tel.x - 100) < 0.01, 4000, 'telemetría');
      twin.command({ cmd: 'jog', axis: 'x', dist: 10, f: 1200 });
      await wait(() => Math.abs(twin.tel.x - 110) < 0.05, 8000, 'jog X +10');
      twin.loadProgram(gcode.generate({ forma: 'muro', L: 30, capas: 2, x0: 120, y0: 120, z0: 40, tEspera: 2, tInicio: 0.2, tCrater: 0.2 }, twin.cfg.gcode), 'prueba.tap');
      twin.command({ cmd: 'start', sha256: twin.program.sha256 });
      await wait(() => twin.snapshot.status === 'RUN' || twin.beads.length > 0, 8000, 'inicio de programa');
      await wait(() => twin.snapshot.status === 'IDLE' && !twin.stream && twin.beads.length >= 2 && !twin.tel.arc, 60000, 'fin de programa');
      const len = twin.beads.reduce((a, b) => a + Math.hypot(b[b.length - 1][0] - b[0][0], b[b.length - 1][1] - b[0][1]), 0);
      if (Math.abs(len - 60) > TOL) throw new Error(`longitud de cordón ${len.toFixed(1)} mm, esperada 60`);
      if (!(twin.kpi.tArc > 0 && twin.kpi.masaKg > 0)) throw new Error('KPIs sin integrar');
      console.log(`OK    ${c.name}: conmutación ${twin.linkStatus.failovers}x, cordón ${len.toFixed(1)} mm, ${twin.beads.length} pasadas, latencia ${twin.linkStatus.latency ? twin.linkStatus.latency.toFixed(1) : '?'} ms, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) { fail++; console.log(`FALLA ${c.name}: ${e.message}`); }
    twin.stop(); await new Promise(r => setTimeout(r, 300));
  }
  await plant.close(); console.log(fail ? `\n${fail} prueba(s) con falla` : '\nTodas las pruebas pasaron'); process.exit(fail ? 1 : 0);
})();
