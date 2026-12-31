'use strict';
// Gestor de enlace: prueba los extremos configurados en orden (p. ej. Ethernet y luego Wi-Fi), reconecta y mide latencia.
const { EventEmitter } = require('events');
const net = require('net'), os = require('os');
const DRIVERS = { mqtt: './drivers/mqtt', rosbridge: './drivers/rosbridge', opcua: './drivers/opcua', modbus: './drivers/modbus' };

function ifaceOf(addr) {
  if (!addr) return null; const a = addr.replace(/^::ffff:/, '');
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const i of list) if (i.address === a) {
    const kind = /wi-?fi|wlan|wireless|^wl/i.test(name) ? 'Wi-Fi' : /eth|^en|lan|ethernet/i.test(name) ? 'Ethernet' : i.internal ? 'Local' : 'Otra';
    return { address: a, iface: name, kind };
  }
  return { address: a, iface: null, kind: null };
}
/** Sonda TCP: latencia de conexión e interfaz local por la que sale el tráfico. */
function probe(host, port, timeout = 2500) {
  return new Promise(res => {
    const t0 = process.hrtime.bigint(); const s = net.connect({ host, port, timeout });
    const end = (ok, err) => { const local = ok ? ifaceOf(s.localAddress) : null; s.destroy(); res({ ok, ms: Number(process.hrtime.bigint() - t0) / 1e6, local, error: err }); };
    s.once('connect', () => end(true)); s.once('timeout', () => end(false, 'tiempo agotado')); s.once('error', e => end(false, e.code || e.message));
  });
}
function netInfo() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const i of list) if (!i.internal && i.family === 'IPv4')
    out.push({ iface: name, address: i.address, netmask: i.netmask, mac: i.mac, kind: /wi-?fi|wlan|wireless|^wl/i.test(name) ? 'Wi-Fi' : /eth|^en|lan|ethernet/i.test(name) ? 'Ethernet' : 'Otra' });
  return out;
}

class Link extends EventEmitter {
  constructor(profile) { super(); this.p = profile; this.i = 0; this.alive = false; this.drv = null; this.caps = { program: false }; this.failovers = 0; }
  start() { this.alive = true; this.loop(); }
  stop() { this.alive = false; clearTimeout(this.timer); clearInterval(this.pinger); if (this.drv) { try { this.drv.close(); } catch { /* ya cerrado */ } } this.drv = null; }
  send(c) { if (this.drv && this.connected) { try { this.drv.send(c); } catch (e) { this.emit('status', { state: 'down', error: e.message }); } } }
  get publishTwin() { return this.drv && this.connected && this.drv.publishTwin ? o => this.drv.publishTwin(o) : null; }
  async loop() {
    if (!this.alive) return;
    const eps = this.p.endpoints || []; if (!eps.length) { this.emit('status', { state: 'down', error: 'sin extremos configurados' }); return; }
    const ep = eps[this.i % eps.length];
    this.emit('status', { state: 'connecting', endpoint: ep, failovers: this.failovers });
    const drv = require(DRIVERS[this.p.driver]).create(this.p, ep); this.drv = drv; this.caps = drv.caps;
    drv.on('state', s => this.emit('state', s));
    let closed = false;
    const onClose = err => {
      if (closed) return; closed = true; this.connected = false; clearInterval(this.pinger);
      try { drv.close(); } catch { /* ya cerrado */ }
      if (!this.alive) return;
      this.i++; this.failovers++;
      this.emit('status', { state: 'down', endpoint: ep, error: err ? String(err.message || err) : null, failovers: this.failovers });
      this.timer = setTimeout(() => this.loop(), 1500);
    };
    drv.on('close', onClose);
    try {
      await drv.connect(); if (!this.alive || closed) return;
      this.connected = true; const pr = await probe(ep.host, ep.port);
      const st = () => ({ state: 'connected', endpoint: ep, local: this.local, latency: this.latency, failovers: this.failovers });
      this.local = pr.local; this.latency = pr.ok ? pr.ms : null; this.emit('status', st());
      this.pinger = setInterval(async () => { const r = await probe(ep.host, ep.port); if (!this.connected) return; this.latency = r.ok ? r.ms : null; if (r.local) this.local = r.local; this.emit('status', st()); }, 5000);
    } catch (e) { onClose(e); }
  }
}
module.exports = { Link, probe, netInfo };
