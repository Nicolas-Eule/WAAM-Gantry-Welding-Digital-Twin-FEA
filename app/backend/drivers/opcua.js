'use strict';
// OPC UA directo al PLC/PAC (p. ej. servidor OPC UA del S7-1500). Suscripción a variables y escritura de comandos.
const { EventEmitter } = require('events');
const { OPCUAClient, AttributeIds, TimestampsToReturn, DataType, UserTokenType, MessageSecurityMode, SecurityPolicy } = require('node-opcua-client');
const { STATUS, encode } = require('./plc-common');
const READ = ['x', 'y', 'z', 'status', 'arc', 'busy', 'homed', 'V', 'I', 'wfs', 'gas', 'temp', 'line'];
exports.create = (profile, ep) => {
  const o = profile.opts || {}, d = new EventEmitter(), last = {}, types = {}; let client, session, sub, seq = 0;
  const nid = k => o.nodes[k] ? (o.prefix || '') + (o.quote ? `"${o.nodes[k]}"` : o.nodes[k]) : null;
  d.caps = { program: false };
  d.connect = async () => {
    client = OPCUAClient.create({ endpointMustExist: false, securityMode: MessageSecurityMode.None, securityPolicy: SecurityPolicy.None,
      connectionStrategy: { maxRetry: 0, initialDelay: 300, maxDelay: 1000 }, requestedSessionTimeout: 30000, keepSessionAlive: true });
    client.on('connection_lost', () => d.emit('close', new Error('conexión OPC UA perdida')));
    client.on('backoff', () => {});
    await client.connect(`opc.tcp://${ep.host}:${ep.port}`);
    session = await client.createSession(o.username ? { type: UserTokenType.UserName, userName: o.username, password: o.password || '' } : undefined);
    session.on('session_closed', () => d.emit('close', new Error('sesión OPC UA cerrada')));
    sub = await session.createSubscription2({ requestedPublishingInterval: o.interval || 100, requestedMaxKeepAliveCount: 20, requestedLifetimeCount: 600, maxNotificationsPerPublish: 200, publishingEnabled: true, priority: 5 });
    const items = READ.filter(k => nid(k)).map(k => ({ nodeId: nid(k), attributeId: AttributeIds.Value }));
    const keys = READ.filter(k => nid(k));
    const group = await sub.monitorItems(items, { samplingInterval: o.interval || 100, discardOldest: true, queueSize: 1 }, TimestampsToReturn.Neither);
    group.on('changed', (mi, dv, i) => {
      const k = keys[i]; let v = dv.value ? dv.value.value : null; if (v == null) return;
      if (k === 'status') v = typeof v === 'number' ? (STATUS[v] || 'IDLE') : String(v); else if (['arc', 'busy', 'homed'].includes(k)) v = !!v; else v = Number(v);
      last[k] = v; d.emit('state', { [k]: v });
    });
    for (const k of ['cmdCode', 'cmdSeq', 'tx', 'ty', 'tz', 'feed', 'arcReq', 'setV', 'setWfs']) {   // aprende el tipo de dato de cada variable de comando
      if (!nid(k)) continue; const dv = await session.read({ nodeId: nid(k), attributeId: AttributeIds.Value });
      types[k] = dv.value && dv.value.dataType ? dv.value.dataType : (k === 'arcReq' ? DataType.Boolean : DataType.Float);
      if (k === 'cmdSeq' && dv.value) seq = Number(dv.value.value) || 0;
    }
  };
  const w = (k, v) => nid(k) && v != null ? { nodeId: nid(k), attributeId: AttributeIds.Value, value: { value: { dataType: types[k], value: types[k] === DataType.Boolean ? !!v : (types[k] === DataType.Float || types[k] === DataType.Double ? Number(v) : Math.round(Number(v))) } } } : null;
  let chain = Promise.resolve();
  d.send = c => {
    const e = encode(c, last); if (!e || !session) return;
    chain = chain.then(async () => {
      if (e.code == null) { const ws = [w('setV', e.setV), w('setWfs', e.setWfs)].filter(Boolean); if (ws.length) await session.write(ws); return; }
      const args = [w('tx', e.tx), w('ty', e.ty), w('tz', e.tz), w('feed', e.feed), w('arcReq', e.arc)].filter(Boolean);
      if (args.length) await session.write(args);
      seq = (seq + 1) % 30000; await session.write([w('cmdCode', e.code), w('cmdSeq', seq)]);
    }).catch(err => d.emit('close', err));
  };
  d.close = async () => { try { if (session) await session.close(); } catch { /* ya cerrada */ } try { if (client) await client.disconnect(); } catch { /* ya cerrado */ } };
  return d;
};
