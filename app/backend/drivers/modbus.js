'use strict';
// Modbus TCP directo al PLC/PAC. Mapa de registros (holding, base 0) documentado en docs/INTERFAZ.md.
//  Lectura : 0 X | 2 Y | 4 Z | 6 V | 8 I | 10 alambre | 12 temp | 14 gas (float32) | 16 estado | 17 banderas (b0 arco, b1 ocupado, b2 ref.) | 18 línea
//  Escritura: 100 código | 101 secuencia | 102 objX | 104 objY | 106 objZ | 108 avance | 110 arco | 112 setV | 114 setAlambre (float32)
const { EventEmitter } = require('events');
const net = require('net');
const Modbus = require('jsmodbus');
const { STATUS, encode } = require('./plc-common');
exports.create = (profile, ep) => {
  const o = profile.opts || {}, d = new EventEmitter(), last = {}; let sock, cl, timer, seq = 0, busy = false;
  const swap = !!o.wordSwap;
  const rf = (b, r) => swap ? Buffer.from([b[r * 2 + 2], b[r * 2 + 3], b[r * 2], b[r * 2 + 1]]).readFloatBE(0) : b.readFloatBE(r * 2);
  const wf = v => { const b = Buffer.alloc(4); b.writeFloatBE(Number(v) || 0); const hi = b.readUInt16BE(0), lo = b.readUInt16BE(2); return swap ? [lo, hi] : [hi, lo]; };
  d.caps = { program: false };
  d.connect = () => new Promise((res, rej) => {
    sock = new net.Socket(); cl = new Modbus.client.TCP(sock, o.unitId || 1, 3000);
    sock.setTimeout(6000, () => sock.destroy(new Error('tiempo agotado')));
    sock.once('connect', () => {
      sock.setTimeout(0); res();
      timer = setInterval(async () => {
        if (busy) return; busy = true;
        try {
          const r = await cl.readHoldingRegisters(0, 20); const b = r.response.body.valuesAsBuffer; const fl = b.readUInt16BE(34);
          Object.assign(last, { x: rf(b, 0), y: rf(b, 2), z: rf(b, 4), V: rf(b, 6), I: rf(b, 8), wfs: rf(b, 10), temp: rf(b, 12), gas: rf(b, 14),
            status: STATUS[b.readUInt16BE(32)] || 'IDLE', arc: !!(fl & 1), busy: !!(fl & 2), homed: !!(fl & 4), line: b.readUInt16BE(36) });
          d.emit('state', { ...last });
        } catch (e) { d.emit('close', e); } finally { busy = false; }
      }, o.interval || 100);
    });
    sock.once('error', e => { rej(e); d.emit('close', e); }); sock.once('close', () => d.emit('close'));
    sock.connect({ host: ep.host, port: ep.port });
  });
  let chain = Promise.resolve();
  d.send = c => {
    const e = encode(c, last); if (!e) return;
    chain = chain.then(async () => {
      if (e.code == null) { if (e.setV != null) await cl.writeMultipleRegisters(112, wf(e.setV)); if (e.setWfs != null) await cl.writeMultipleRegisters(114, wf(e.setWfs)); return; }
      if (e.code === 1) await cl.writeMultipleRegisters(102, [...wf(e.tx), ...wf(e.ty), ...wf(e.tz), ...wf(e.feed), e.arc ? 1 : 0]);
      else if (e.code === 9) await cl.writeMultipleRegisters(110, [e.arc ? 1 : 0]);
      seq = (seq + 1) % 30000; await cl.writeMultipleRegisters(100, [e.code, seq]);
    }).catch(err => d.emit('close', err));
  };
  d.close = () => { clearInterval(timer); if (sock) sock.destroy(); };
  return d;
};
