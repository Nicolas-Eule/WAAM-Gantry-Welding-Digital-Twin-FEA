'use strict';
// Simulador de la máquina: cinemática cartesiana con límites por eje, ejecución de G-code y señales de proceso GMAW.
const { EventEmitter } = require('events');
const gcode = require('./gcode'), K = require('../web/shared/efector');
const AX = ['x', 'y', 'z'];
const rnd = s => (Math.random() + Math.random() + Math.random() - 1.5) * s * 1.63;

class Simulator extends EventEmitter {
  constructor(cfg) {
    super(); this.cfg = cfg; const p = cfg.process;
    this.s = { x: 200, y: 200, z: 120, b: 0, c: 0, ...K.GUARDADA, grata: false, status: 'IDLE', arc: false, busy: false, homed: false, V: 0, I: 0, wfs: 0, gas: 0, temp: p.thermal.tAmb, line: 0, layer: 0 };
    this.set = { V: p.setV, wfs: p.setWfs, gas: p.setGas };
    this.queue = []; this.segs = []; this.pc = 0; this.dwell = 0; this.timeScale = 1; this.tTrue = p.thermal.tAmb;
  }
  get state() { return { ...this.s }; }
  clamp(a, v) { const c = this.cfg.machine.axes[a]; return Math.min(c.max, Math.max(c.min, v)); }
  /** Recorta un destino de la punta para que ningún eje pase de su recorrido. */
  acotar(q) { const m = this.cfg.machine.muneca, e = K.ejes(q, m); return { ...q, ...K.punta({ x: this.clamp('x', e.x), y: this.clamp('y', e.y), z: this.clamp('z', e.z) }, q.b, q.c, m) }; }
  /** Lleva los ejes a una posición sin recorrerla (estacionar, cambiar de efector). */
  ubicar(e) { Object.assign(this.s, K.punta(e, 0, 0, this.cfg.machine.muneca), K.GUARDADA); }
  /** Comandos normalizados (mismo contrato que los controladores reales). */
  send(c) {
    const s = this.s;
    switch (c.cmd) {
      case 'jog': if (s.status === 'IDLE') this.queue.push({ ...this.acotar({ x: this.tgt('x'), y: this.tgt('y'), z: this.tgt('z'), b: this.tgt('b'), c: this.tgt('c'), [c.axis]: this.tgt(c.axis) + c.dist }), f: c.f || 600 }); break;
      case 'move': if (s.status === 'IDLE' || c.stream) { if (c.arc != null) s.arc = !!c.arc; this.queue.push({ x: c.x ?? this.tgt('x'), y: c.y ?? this.tgt('y'), z: c.z ?? this.tgt('z'), b: c.b ?? this.tgt('b'), c: c.c ?? this.tgt('c'), f: c.f || 600 }); } break;
      case 'home': if (s.status === 'IDLE') { s.status = 'HOMING'; const m = this.cfg.machine.muneca, e = K.ejes(s, m), z = this.cfg.machine.axes.z.max; this.queue = [{ ...K.punta({ x: e.x, y: e.y, z }, 0, 0, m), ...K.GUARDADA, f: 1500 }, { ...K.punta({ x: 0, y: 0, z }, 0, 0, m), f: 1500 }]; } break;
      case 'program': this.segs = c.segs || gcode.parse(c.gcode, this.cfg.gcode); this.pc = 0; break;
      case 'start': if (s.status === 'IDLE' && this.segs.length) { this.pc = 0; this.dwell = 0; this.queue = []; this.tProg = 0; s.status = 'RUN'; } break;
      case 'pause': if (s.status === 'RUN') { s.status = 'HOLD'; this.arcWas = s.arc; this.grataWas = s.grata; s.arc = s.grata = false; } break;
      case 'resume': if (s.status === 'HOLD') { s.status = 'RUN'; s.arc = !!this.arcWas; s.grata = !!this.grataWas; } break;
      case 'stop': this.queue = []; this.dwell = 0; this.hasta = null; s.arc = s.grata = false; if (s.status !== 'ESTOP') s.status = 'IDLE'; break;
      case 'estop': this.queue = []; s.arc = s.grata = false; s.status = 'ESTOP'; break;
      case 'reset': if (s.status === 'ESTOP' || s.status === 'ALARM') s.status = 'IDLE'; break;
      case 'arc': if (s.status === 'IDLE') s.arc = !!c.on; break;
      case 'set': for (const k of ['V', 'wfs', 'gas']) if (c[k] != null) this.set[k] = +c[k]; break;
    }
  }
  tgt(a) { const q = this.queue[this.queue.length - 1]; return q ? q[a] : this.s[a]; }
  /** Avanza dt segundos el movimiento hacia q; devuelve el tiempo sobrante. */
  step(q, dt) {
    const s = this.s, d = AX.map(a => q[a] - s[a]), L = Math.hypot(...d), db = (q.b ?? s.b) - s.b, dc = (q.c ?? s.c) - s.c, du = (q.u ?? s.u) - s.u, dv = (q.v ?? s.v) - s.v, giro = Math.max(Math.max(Math.abs(db), Math.abs(dc)) / this.cfg.machine.muneca.vmax, Math.max(Math.abs(du), Math.abs(dv)) / this.cfg.machine.grata.vmax);
    if (L < 1e-6 && giro < 1e-9) return dt;
    let v = (q.f || 600) / 60;
    AX.forEach((a, i) => { const c = Math.abs(d[i]) / L; if (c > 1e-9) v = Math.min(v, this.cfg.machine.axes[a].vmax / c); });
    const T = Math.max(L / v, giro), k = Math.min(1, dt / T);
    AX.forEach((a, i) => { s[a] += d[i] * k; }); s.b += db * k; s.c += dc * k; s.u += du * k; s.v += dv * k;
    return k >= 1 ? dt - T : 0;
  }
  tick(dtReal) {
    const s = this.s, p = this.cfg.process; let dt = dtReal * this.timeScale;
    const moving = () => this.queue.length > 0;
    if (s.status === 'RUN') {
      let guard = 0; this.tProg = (this.tProg || 0) + dt;
      while (dt > 0 && s.status === 'RUN' && guard++ < 200) {
        if (this.hasta != null && this.tTrue <= this.hasta) { this.dwell = 0; this.hasta = null; }
        if (this.dwell > 0) { const u = Math.min(dt, this.dwell); this.dwell -= u; dt -= u; continue; }
        if (moving()) { dt = this.step(this.queue[0], dt); if (dt > 0) this.queue.shift(); continue; }
        const g = this.segs[this.pc++];
        if (!g) { s.status = 'IDLE'; s.arc = s.grata = false; this.emit('done'); break; }
        s.line = g.line; s.layer = g.layer || s.layer;
        if (g.t === 'move') this.queue.push({ ...this.acotar({ x: g.x ?? s.x, y: g.y ?? s.y, z: g.z ?? s.z, b: g.b ?? s.b, c: g.c ?? s.c, u: g.u ?? s.u, v: g.v ?? s.v }), f: g.rapid ? (this.cfg.gcode.rapidFeed || 1500) : g.f });
        else if (g.t === 'dwell') { this.dwell = g.hasta ? g.s * 2 + 120 : g.s; this.hasta = g.hasta ?? null; }   // «HASTA T»: termina al llegar a la temperatura
        else if (g.t === 'grata') s.grata = g.on;
        else if (g.t === 'arc') s.arc = g.on;
        else if (g.t === 'set') this.send({ cmd: 'set', V: g.set.V, wfs: g.set.WFS });
      }
    } else if (s.status === 'IDLE' || s.status === 'HOMING') {
      while (dt > 0 && moving()) { dt = this.step(this.queue[0], dt); if (dt > 0) this.queue.shift(); }
      if (s.status === 'HOMING' && !moving()) { s.homed = true; s.status = 'IDLE'; }
    }
    s.busy = moving() || this.dwell > 0 || s.status === 'RUN' || s.status === 'HOMING';
    // Señales de proceso (modelo aproximado GMAW: I ~ lineal con la velocidad de alambre)
    const T = p.thermal, dtp = dtReal * this.timeScale;
    if (s.arc) { s.V = this.set.V + rnd(0.35); s.wfs = this.set.wfs + rnd(0.05); s.I = 30 + 31 * this.set.wfs + rnd(4); s.gas = this.set.gas + rnd(0.2); }
    else { s.V = 0; s.I = 0; s.wfs = 0; s.gas = 0; }
    const q = s.arc ? p.arcEfficiency * s.V * s.I : 0;
    this.tTrue += dtp * (q / (T.mEff * T.cp) - (this.tTrue - T.tAmb) / T.tau);
    if (!isFinite(this.tTrue)) this.tTrue = T.tAmb;
    s.temp = this.tTrue + rnd(1.2);
  }
}
module.exports = { Simulator };
