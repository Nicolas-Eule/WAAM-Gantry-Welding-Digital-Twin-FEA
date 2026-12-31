'use strict';
// MQTT: <base>/state (telemetría JSON), <base>/cmd (comandos JSON), <base>/twin (KPIs que publica el gemelo).
const { EventEmitter } = require('events');
const mqtt = require('mqtt');
exports.create = (profile, ep) => {
  const o = profile.opts || {}, base = o.base || 'waam', d = new EventEmitter(); let cl;
  d.caps = { program: o.program !== false };
  d.connect = () => new Promise((res, rej) => {
    cl = mqtt.connect(`mqtt://${ep.host}:${ep.port}`, { username: o.username || undefined, password: o.password || undefined, reconnectPeriod: 0, connectTimeout: 4000, clientId: 'dtwaam-' + Math.random().toString(16).slice(2, 8) });
    cl.once('connect', () => cl.subscribe([`${base}/state`], { qos: 0 }, e => e ? rej(e) : res()));
    cl.on('message', (t, m) => { try { d.emit('state', JSON.parse(m.toString())); } catch { /* carga no JSON */ } });
    cl.once('error', e => { rej(e); d.emit('close', e); }); cl.once('close', () => d.emit('close'));
  });
  d.send = c => cl.publish(`${base}/cmd`, JSON.stringify(c), { qos: 1 });
  d.publishTwin = obj => cl.publish(`${base}/twin`, JSON.stringify(obj), { qos: 0 });
  d.close = () => cl && cl.end(true);
  return d;
};
