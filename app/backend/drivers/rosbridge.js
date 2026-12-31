'use strict';
// ROS 2 mediante rosbridge_server (WebSocket, protocolo rosbridge v2). No requiere ROS instalado en el PC.
const { EventEmitter } = require('events');
const WebSocket = require('ws');
exports.create = (profile, ep) => {
  const o = profile.opts || {}, d = new EventEmitter(); let ws;
  const stateT = o.stateTopic || '/waam/state', cmdT = o.cmdTopic || '/waam/cmd', jointT = o.jointTopic, joints = o.joints || {};
  d.caps = { program: o.program === true };
  d.connect = () => new Promise((res, rej) => {
    ws = new WebSocket(`ws://${ep.host}:${ep.port}`, { handshakeTimeout: 4000 });
    ws.once('open', () => {
      ws.send(JSON.stringify({ op: 'subscribe', topic: stateT, type: 'std_msgs/msg/String' }));
      if (jointT) ws.send(JSON.stringify({ op: 'subscribe', topic: jointT, type: 'sensor_msgs/msg/JointState', throttle_rate: 50 }));
      ws.send(JSON.stringify({ op: 'advertise', topic: cmdT, type: 'std_msgs/msg/String' }));
      res();
    });
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.op !== 'publish' || !m.msg) return;
      if (m.topic === stateT) { try { d.emit('state', JSON.parse(m.msg.data)); } catch { /* formato inesperado */ } }
      else if (m.topic === jointT && Array.isArray(m.msg.name)) {     // JointState en metros -> mm
        const s = {}; for (const a of ['x', 'y', 'z']) { const i = m.msg.name.indexOf(joints[a]); if (i >= 0) s[a] = m.msg.position[i] * 1000; }
        d.emit('state', s);
      }
    });
    ws.once('error', e => { rej(e); d.emit('close', e); }); ws.once('close', () => d.emit('close'));
  });
  d.send = c => ws.send(JSON.stringify({ op: 'publish', topic: cmdT, msg: { data: JSON.stringify(c) } }));
  d.close = () => ws && ws.terminate();
  return d;
};
