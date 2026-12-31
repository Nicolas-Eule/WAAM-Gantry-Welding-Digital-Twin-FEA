'use strict';
// Núcleo del gemelo digital: estado unificado, KPIs, alarmas, modelo térmico, historial y enrutamiento de comandos.
const { EventEmitter } = require('events');
const fs = require('fs'), path = require('path');
const gcode = require('./gcode');
const { Simulator } = require('./simulator');
const { Link } = require('./connection');
const conf = require('./config');
const { colisiones, consignas, termica } = require('./colisiones');
const { sha256 } = require('./trazabilidad');
const K = require('../web/shared/efector'), limpieza = require('./limpieza');
const AX = ['x', 'y', 'z'], CMDS = new Set(['jog', 'move', 'home', 'start', 'pause', 'resume', 'stop', 'estop', 'reset', 'arc', 'set']);

class Twin extends EventEmitter {
  constructor(dataDir) {
    super(); this.dataDir = dataDir; fs.mkdirSync(path.join(dataDir, 'historial'), { recursive: true });
    this.cfg = conf.cargar(dataDir); this.malla = null; this.purgar();
    this.sim = new Simulator(this.cfg);
    this.tel = this.sim.state; this.telTs = Date.now();
    this.link = null; this.linkStatus = { state: 'sim' }; this.source = 'sim';
    this.program = { name: '', gcode: '', segs: [], msegs: [], stats: null, lint: [], source: '' };
    this.stream = null; this.beads = []; this.events = []; this.alarms = new Map();
    this.kpi = this.newKpi(); this.iWin = []; this.tModel = this.cfg.process.thermal.tAmb;
    this.maint = { odoX: 0, odoY: 0, odoZ: 0, arcoH: 0, arcoHPunta: 0, arcoHBoquilla: 0, horas: 0, kmLub: 0 };
    try { Object.assign(this.maint, JSON.parse(fs.readFileSync(path.join(dataDir, 'mantenimiento.json'), 'utf8'))); } catch { /* nuevo */ }
    this.prev = null; this.derived = { v: 0, vAx: { x: 0, y: 0, z: 0 }, desv: 0, hi: 0, tasa: 0, espera: 0, sigmaI: 0 };
    this.csv = null; this.lastCsv = 0; this.lastSave = Date.now(); this.lastPub = 0;
  }
  newKpi() { return { t0: Date.now(), tCon: 0, tRun: 0, tArc: 0, alambreM: 0, masaKg: 0, energiaKWh: 0, piezas: 0 }; }

  start() { this.t = Date.now(); this.timer = setInterval(() => this.tick(), 50); this.connect(this.cfg.activeConnection || 'sim'); }
  stop() { clearInterval(this.timer); if (this.link) this.link.stop(); this.saveMaint(); if (this.csv) this.csv.end(); }

  saveConfig(cfg) {
    cfg = conf.validar(conf.mezcla(conf.DEF(), cfg)); const e = K.ejes(this.sim.s, this.cfg.machine.muneca), cambia = cfg.machine.muneca.activa !== this.cfg.machine.muneca.activa;
    if (cambia && this.tel && ['RUN', 'HOLD'].includes(this.tel.status)) throw new Error('detenga el programa antes de cambiar el efector');
    const prev = JSON.stringify([this.cfg.machine.muneca, this.cfg.machine.grata, this.cfg.limpieza]); this.cfg = cfg; this.sim.cfg = cfg; const llave = q => JSON.stringify([q.machine.muneca, q.machine.grata, q.limpieza]), rehacer = prev !== llave(cfg); if (cambia) { this.sim.queue = []; this.sim.ubicar(e); } conf.guardar(this.dataDir, cfg);
    if (rehacer && this.program.base) this.loadProgram(this.program.base, this.program.name, this.program.source, this.program.extra);
    else if (this.program.segs.length) { this.applyOffset(); this.emit('program', this.pubProgram()); }
    this.emit('config', this.cfg);
  }
  /** Borra el historial más antiguo que el plazo elegido por el usuario. */
  purgar() {
    const d = path.join(this.dataDir, 'historial'), lim = Date.now() - this.cfg.privacidad.diasHistorial * 864e5;
    for (const f of fs.readdirSync(d)) { try { const q = path.join(d, f); if (/^sesion-.*\.csv$/.test(f) && fs.statSync(q).mtimeMs < lim) fs.unlinkSync(q); } catch { /* en uso */ } }
  }
  /** Derecho de supresión: borra historial, eventos, contadores, configuración y clave de firma de este equipo. */
  borrarDatos() {
    if (this.csv) { this.csv.end(); this.csv = null; this.csvPath = null; } this.connect('sim');
    for (const f of ['config.json', 'config.json.tmp', 'eventos.jsonl', 'mantenimiento.json', 'firma.pem']) fs.rmSync(path.join(this.dataDir, f), { force: true });
    const h = path.join(this.dataDir, 'historial'); for (const f of fs.readdirSync(h)) if (/^sesion-.*\.csv$/.test(f)) fs.rmSync(path.join(h, f), { force: true });
    this.events = []; this.malla = null; this.program = { name: '', gcode: '', segs: [], msegs: [], stats: null, lint: [], source: '' }; for (const k of Object.keys(this.maint)) this.maint[k] = 0; this.kpi = this.newKpi(); this.clearBeads();
    this.cfg = conf.DEF(); this.sim.cfg = this.cfg; this.emit('config', this.cfg); this.emit('program', this.pubProgram());
  }
  saveMaint() { try { fs.writeFileSync(path.join(this.dataDir, 'mantenimiento.json'), JSON.stringify(this.maint)); } catch { /* sin disco */ } }

  log(sev, code, msg) {
    const e = { ts: Date.now(), sev, code, msg }; this.events.push(e); if (this.events.length > 500) this.events.shift();
    if (this.cfg.privacidad.historial) fs.appendFile(path.join(this.dataDir, 'eventos.jsonl'), JSON.stringify(e) + '\n', () => {});
    this.emit('event', e);
  }

  // ---------- Conexión ----------
  connect(id) {
    const prof = this.cfg.connections.find(c => c.id === id) || this.cfg.connections[0];
    if (this.link) { this.link.stop(); this.link = null; }
    this.stream = null; this.cfg.activeConnection = prof.id;
    if (prof.driver === 'sim') { this.source = 'sim'; this.linkStatus = { state: 'sim', name: prof.name }; this.log('info', 'CON', 'Fuente: simulación interna'); return; }
    this.source = 'real'; this.linkStatus = { state: 'connecting', name: prof.name };
    this.link = new Link(prof);
    this.link.on('status', st => {
      const was = this.linkStatus.state; this.linkStatus = { ...st, name: prof.name };
      if (st.state === 'connected' && was !== 'connected') this.log('info', 'CON', `Conectado a ${prof.name} por ${st.endpoint.name} (${st.endpoint.host}:${st.endpoint.port})${st.local && st.local.iface ? ', interfaz local ' + st.local.iface : ''}`);
      if (st.state !== 'connected' && was === 'connected') this.log('warn', 'CON', `Conexión perdida con ${prof.name}: ${st.error || 'cierre remoto'}. Reintentando por el siguiente enlace.`);
    });
    this.link.on('state', part => { Object.assign(this.tel, part); this.telTs = Date.now(); });
    this.link.start();
    this.log('info', 'CON', `Conectando a ${prof.name}…`);
  }

  // ---------- Programa ----------
  loadProgram(text, name, source, extra) {
    // Un programa en marcha no se cambia por debajo: en simulación se detiene; en la máquina real se rechaza la carga.
    const est = this.tel && this.tel.status;
    if (est === 'RUN' || est === 'HOLD') { if (this.source === 'real') { this.log('warn', 'PRG', 'Hay un programa en marcha en la máquina. Deténgalo antes de cargar otro.'); return; } this.sim.send({ cmd: 'stop' }); }
    const base = limpieza.quitar(text);
    if (limpieza.tiene(text)) { if (!this.cfg.limpieza.activa) { this.cfg.limpieza.activa = true; conf.guardar(this.dataDir, this.cfg); this.emit('config', this.cfg); } }   // ya trae la rutina (un paquete, o el editor): se respeta tal cual
    else if (this.cfg.limpieza.activa) try { text = limpieza.insertar(base, this.cfg, this.offset); } catch (e) { this.log('warn', 'LMP', 'Sin limpieza: ' + e.message + '.'); }
    const segs = gcode.parse(text, this.cfg.gcode);
    this.program = { name: name || 'programa.tap', gcode: text, base, segs, source: source || 'gcode', extra: extra || null, sha256: sha256(text) };
    this.applyOffset();
    const st = this.program.stats, ne = this.program.lint.filter(l => l.sev === 'error').length;
    this.log(ne ? 'warn' : 'info', 'PRG', `Programa cargado: ${this.program.name} (${st.layers} capas, ${st.lArc} mm de cordón, ${st.nArc} encendidos de arco)${ne ? `. ${ne} error(es) en el diagnóstico` : ''}`);
    // En simulación la máquina se estaciona arriba y atrás, para que la pieza y sus trayectorias se vean sin estorbo.
    if (this.source === 'sim' && this.sim.s.status === 'IDLE') { this.clearBeads(); const a = this.cfg.machine.axes; this.sim.queue = []; this.sim.ubicar({ x: K.ejes(this.sim.s, this.cfg.machine.muneca).x, y: a.y.max, z: a.z.max - 30 }); }
    this.emit('program', this.pubProgram());
  }
  /** Lo que el generador necesita saber de los efectores. */
  get maq() { return { muneca: this.cfg.machine.muneca, grata: this.cfg.machine.grata, so: this.cfg.process.standoff }; }
  /** Altura de punta disponible sobre la superficie de la pieza. */
  get zUtil() { const m = this.cfg.machine.muneca; return this.cfg.machine.axes.z.max - this.offset.z - (m.activa ? m.dz : 0); }
  /** Activa o desactiva la rutina de limpieza. saveConfig reescribe el programa cargado. */
  setLimpieza(o) { const c = JSON.parse(JSON.stringify(this.cfg)), l = c.limpieza; if (o.activa != null) l.activa = !!o.activa; for (const k of ['temp', 'avance', 'penetracion']) if (o[k] != null) l[k] = +o[k]; this.saveConfig(c); if (o.activa != null) this.log('info', 'LMP', l.activa ? `Rutina de limpieza activada: la grata limpia en cada espera, al bajar a ${l.temp} °C` : 'Rutina de limpieza desactivada'); }
  usarMuneca(on) { if (this.cfg.machine.muneca.activa === on) return; const c = JSON.parse(JSON.stringify(this.cfg)); c.machine.muneca.activa = on; this.saveConfig(c); this.log('info', 'EFE', on ? 'Efector: muñeca de 2 ejes (B y C)' : 'Efector: soporte fijo'); }
  /** Placa base. El origen de pieza en Z queda sobre su cara superior. */
  setSustrato(o) {
    const c = JSON.parse(JSON.stringify(this.cfg)), s = c.sustrato; for (const k of ['L', 'W', 'x', 'y', 'espesor', 'margen']) if (o[k] != null) s[k] = +o[k]; for (const k of ['activo', 'auto']) if (o[k] != null) s[k] = !!o[k];
    c.workOffset = { ...this.offset, z: s.activo ? s.espesor : 0 }; this.saveConfig(c);
  }
  /** Ajusta la placa a la huella de lo que se va a depositar, más el margen, en pasos de 5 mm. */
  ajustarSustrato() {
    const s = this.cfg.sustrato, b = this.program.stats && this.program.stats.bbox, o = this.offset; if (!s.activo || !s.auto || !b) return false;
    const m5 = v => Math.ceil(v / 5) * 5, n = { L: m5(b.max[0] - b.min[0] + 2 * s.margen), W: m5(b.max[1] - b.min[1] + 2 * s.margen), x: +((b.min[0] + b.max[0]) / 2 + o.x).toFixed(1), y: +((b.min[1] + b.max[1]) / 2 + o.y).toFixed(1) };
    const cambia = Object.keys(n).some(k => n[k] !== s[k]); Object.assign(s, n); return cambia;
  }
  /** Origen de pieza (G54) en coordenadas de máquina: el gemelo traslada el programa antes de simularlo o enviarlo punto a punto. */
  get offset() { return this.cfg.workOffset || { x: 0, y: 0, z: 0 }; }
  applyOffset() {
    const p = this.program; p.msegs = gcode.offsetSegs(p.segs, this.offset); p.termica = termica(p.segs, this.cfg); p.stats = gcode.stats(p.segs, this.cfg); p.stats.masaKg = p.termica.masaKg;
    p.multieje = p.segs.some(s => s.t === 'move' && (s.b || s.c)); if (this.ajustarSustrato()) { conf.guardar(this.dataDir, this.cfg); this.emit('config', this.cfg); }
    const L = [...gcode.lint(p.segs, this.cfg, this.offset), ...consignas(p.segs, this.cfg), ...colisiones(p.msegs, this.cfg, this.offset)], lim = this.cfg.process.limits.tempInterpass;
    if (p.termica.maxInicio > lim) { const c = p.termica.capas.find(q => q.inicio > lim); L.push({ sev: 'warn', line: 0, msg: `Acumulación térmica: según el modelo, desde la capa ${c.capa} se empieza sobre ${lim} °C (máximo ${p.termica.maxInicio.toFixed(0)} °C). Aumente la espera entre capas.` }); }
    for (const a of (p.extra && p.extra.info && p.extra.info.avisos) || []) L.push({ sev: 'warn', line: 0, msg: a });
    const r = { error: 0, warn: 1, info: 2 }; p.lint = L.sort((a, b) => r[a.sev] - r[b.sev] || a.line - b.line);
  }
  setOffset(o) {
    this.cfg.workOffset = { x: +o.x || 0, y: +o.y || 0, z: +o.z || 0 }; this.saveConfig(this.cfg);
    if (this.program.segs.length) { this.applyOffset(); this.emit('program', this.pubProgram()); }
    this.log('info', 'PRG', `Origen de pieza en máquina: X${this.offset.x} Y${this.offset.y} Z${this.offset.z}`);
  }
  pubProgram() {
    const p = this.program;
    return { name: p.name, gcode: p.gcode, sha256: p.sha256, termica: p.termica, stats: p.stats, lint: p.lint, source: p.source, extra: p.extra, offset: this.offset, solidos: (p.msegs || []).solidos || [], multieje: !!p.multieje,
      path: (p.msegs || []).filter(s => s.t === 'move').map(s => { const v = [s.x, s.y, s.z, s.arc ? 1 : 0, s.line, s.layer, s.rapid ? 1 : 0]; if (s.grata && s.x != null) { const g = K.grata(s, this.cfg.machine.muneca, this.cfg.machine.grata); v.push(g.x, g.y, g.z); } return v; }) };
  }

  // ---------- Comandos ----------
  command(c) {
    const num = v => v == null || (typeof v === 'number' && isFinite(v));
    if (!c || !CMDS.has(c.cmd) || !['dist', 'f', 'x', 'y', 'z', 'b', 'c', 'V', 'wfs', 'gas'].every(k => num(c[k])) || (c.cmd === 'jog' && (![...AX, 'b', 'c'].includes(c.axis) || c.dist == null))) { this.log('warn', 'CMD', 'Comando inválido descartado.'); return; }
    const real = this.source === 'real';
    if (real && (!this.link || this.linkStatus.state !== 'connected') && c.cmd !== 'estop') { this.log('warn', 'CMD', 'Sin conexión con el controlador: comando descartado.'); return; }
    const out = x => real ? this.link.send(x) : this.sim.send(x);
    if (real && (c.axis === 'b' || c.axis === 'c')) { this.log('warn', 'CMD', 'La muñeca todavía no se controla en una máquina real desde el gemelo: use el programa exportado.'); return; }
    const canProgram = !real || this.link.caps.program;
    if (c.cmd === 'jog' || c.cmd === 'move') {           // límites de software en el gemelo antes de enviar
      const ax = this.cfg.machine.axes, w = this.cfg.machine.muneca;
      const to = { x: this.tel.x, y: this.tel.y, z: this.tel.z, b: this.tel.b || 0, c: this.tel.c || 0 }; if (c.cmd === 'jog') to[c.axis] += c.dist; else for (const a of AX) if (c[a] != null) to[a] = c[a];
      const e = K.ejes(to, w), mal = AX.find(a => e[a] < ax[a].min - 1e-6 || e[a] > ax[a].max + 1e-6);
      if (mal) { this.log('warn', 'LIM', `Movimiento rechazado: eje ${mal.toUpperCase()} fuera de límites (${e[mal].toFixed(1)} mm).`); return; }
      if (Math.abs(to.b) > w.bMax + 1e-6 || Math.abs(to.c) > w.cMax + 1e-6 || (!w.activa && (to.b || to.c))) { this.log('warn', 'LIM', `Giro rechazado: la muñeca admite B ±${w.bMax}° y C ±${w.cMax}°.`); return; }
      c.f = this.safeFeed(this.tel, to, c.f || 600);
    }
    if (c.cmd === 'arc' && real && c.on) { this.log('warn', 'CMD', 'El arco solo se enciende desde un programa verificado.'); return; }
    if (c.cmd === 'set') {
      const l = this.cfg.process.limits;
      if ((c.V != null && !(c.V >= l.vMin && c.V <= l.vMax)) || (c.wfs != null && !(c.wfs >= l.wfsMin && c.wfs <= l.wfsMax))) { this.log('warn', 'LIM', `Consigna rechazada: se admiten ${l.vMin}–${l.vMax} V y ${l.wfsMin}–${l.wfsMax} m/min.`); return; }
    }
    if (c.cmd === 'start') {
      if (!this.program.segs.length) { this.log('warn', 'PRG', 'No hay programa cargado.'); return; }
      const ne = this.program.lint.filter(l => l.sev === 'error').length;
      if (real && ne) { this.log('warn', 'PRG', `Inicio bloqueado: el programa tiene ${ne} error(es) en el diagnóstico.`); return; }
      if (real && c.sha256 !== this.program.sha256) { this.log('warn', 'PRG', 'Inicio bloqueado: falta confirmar la lista de verificación de este programa.'); return; }
      if (real && (this.program.multieje || this.program.stats.nLimp)) { this.log('warn', 'PRG', 'Inicio bloqueado: la muñeca y la grata aún no se controlan en una máquina real desde el gemelo. Exporte el programa.'); return; }
      this.clearBeads(); this.kpi.piezas++;
      if (canProgram) {
        if (real) this.log('info', 'PRG', `El controlador recibe el programa en coordenadas de pieza: configure en él el mismo origen (X${this.offset.x} Y${this.offset.y} Z${this.offset.z}).`);
        out(real ? { cmd: 'program', gcode: this.program.gcode, name: this.program.name } : { cmd: 'program', segs: this.program.msegs }); out({ cmd: 'start' });
      }
      else this.stream = { pc: 0, wait: null, hold: false, line: 0, layer: 0 };
      this.log('info', 'PRG', `Inicio de programa: ${this.program.name}`); return;
    }
    if (this.stream) {
      if (c.cmd === 'pause') { this.stream.hold = true; out({ cmd: 'arc', on: false }); return; }
      if (c.cmd === 'resume') { this.stream.hold = false; return; }
      if (c.cmd === 'stop' || c.cmd === 'estop') this.stream = null;
    }
    if (c.cmd === 'estop') this.log('alarm', 'ESTOP', 'Paro solicitado desde el gemelo (no sustituye el paro de emergencia cableado).');
    out(c);
  }

  /** Ejecución punto a punto para controladores sin intérprete de G-code (PLC). */
  runStream(now) {
    const st = this.stream, tel = this.tel; if (!st || st.hold) return;
    if (st.wait) {
      const w = st.wait;
      if (w.until) { if (now < w.until) return; }
      else { const far = AX.some(a => Math.abs(tel[a] - w[a]) > 0.3); if (now - w.t0 < 150 || far || tel.busy) { if (now - w.t0 > 120000) { this.log('alarm', 'PRG', 'Tiempo de espera agotado en movimiento punto a punto.'); this.stream = null; } return; } }
      st.wait = null;
    }
    const g = this.program.msegs[st.pc++];
    if (!g) { this.link.send({ cmd: 'arc', on: false }); this.stream = null; this.log('info', 'PRG', 'Programa terminado.'); return; }
    st.line = g.line; st.layer = g.layer || st.layer;
    if (g.t === 'move') { const m = { cmd: 'move', stream: true, x: g.x ?? tel.x, y: g.y ?? tel.y, z: g.z ?? tel.z, arc: g.arc }; m.f = this.safeFeed(tel, m, g.rapid ? (this.cfg.gcode.rapidFeed || 1500) : g.f); this.link.send(m); st.wait = { x: m.x, y: m.y, z: m.z, t0: now }; }
    else if (g.t === 'dwell') st.wait = { until: now + g.s * 1000 };
    else if (g.t === 'arc') this.link.send({ cmd: 'arc', on: g.on, stream: true });
    else if (g.t === 'set') this.link.send({ cmd: 'set', V: g.set.V, wfs: g.set.WFS });
  }

  /** Limita el avance [mm/min] para que ningún eje supere su velocidad admisible en el tramo from -> to. */
  safeFeed(from, to, f) {
    const d = AX.map(a => (to[a] ?? 0) - (from[a] ?? 0)), L = Math.hypot(...d); let v = f / 60; if (L < 1e-9) return f;
    AX.forEach((a, i) => { const c = Math.abs(d[i]) / L; if (c > 1e-9) v = Math.min(v, this.cfg.machine.axes[a].vmax / c); });
    return v * 60;
  }
  clearBeads() { this.beads = []; this.emit('bead', { clear: true }); }

  // ---------- Ciclo ----------
  tick() {
    const now = Date.now(), dtWall = Math.min(0.5, (now - this.t) / 1000); this.t = now;
    if (this.source === 'sim') {                                   // a velocidad alta se subdivide el paso para que el cordón siga las esquinas
      const n = Math.max(1, Math.ceil(this.sim.timeScale / 5)); for (let i = 0; i < n; i++) { this.sim.tick(dtWall / n); this.depositar(this.sim.state); }
      this.tel = this.sim.state; this.telTs = now;
    }
    else this.runStream(now);
    const dt = dtWall * (this.source === 'sim' ? this.sim.timeScale : 1);   // tiempo de proceso (la simulación puede acelerarse)
    const tel = this.tel, pr = this.cfg.process, lim = pr.limits, d = this.derived, k = this.kpi, m = this.maint;
    const online = this.source === 'sim' || this.linkStatus.state === 'connected';
    const status = this.stream ? (this.stream.hold ? 'HOLD' : 'RUN') : (tel.status || 'IDLE');
    // Derivados cinemáticos
    // La velocidad se estima entre muestras de telemetría (no entre ciclos) para no amplificar el muestreo de la red
    const fresh = this.source === 'sim' || this.telTs !== this.velTs, dtv = this.source === 'sim' ? dt : (this.telTs - (this.velTs || this.telTs)) / 1000;
    if (this.prev && fresh && dtv > 0.005) {
      const dd = AX.map(a => (tel[a] ?? 0) - this.prev[a]); const dist = Math.hypot(...dd);
      const a = 0.3; AX.forEach((ax, i) => { d.vAx[ax] = d.vAx[ax] * (1 - a) + Math.abs(dd[i]) / dtv * a; });
      d.v = d.v * (1 - a) + dist / dtv * a;
      if (dist < 50) { m.odoX += Math.abs(dd[0]) / 1000; m.odoY += Math.abs(dd[1]) / 1000; m.odoZ += Math.abs(dd[2]) / 1000; }
    }
    if (fresh) { this.prev = { x: tel.x ?? 0, y: tel.y ?? 0, z: tel.z ?? 0 }; this.velTs = this.telTs; }
    else if (now - this.telTs > 400) { d.v *= 0.8; for (const a of AX) d.vAx[a] *= 0.8; }
    // KPIs e integrales de proceso
    if (online) k.tCon += dt; if (status === 'RUN') k.tRun += dt;
    const P = tel.arc ? (tel.V || 0) * (tel.I || 0) : 0;
    if (tel.arc) {
      k.tArc += dt; m.arcoH += dt / 3600; m.arcoHPunta += dt / 3600; m.arcoHBoquilla += dt / 3600;
      const lw = (tel.wfs || 0) / 60 * dt; k.alambreM += lw;
      k.masaKg += lw * 1000 * Math.PI * (pr.wireDiameter / 2) ** 2 * pr.wireDensity * 1e-9;
      k.energiaKWh += P * dt / 3.6e6;
      this.iWin.push(tel.I || 0); if (this.iWin.length > 40) this.iWin.shift();
    } else this.iWin = [];
    if (online) m.horas += dt / 3600;
    d.hi = tel.arc && d.v > 0.2 ? pr.arcEfficiency * P / d.v / 1000 : 0;                                   // kJ/mm
    d.tasa = tel.arc ? (tel.wfs || 0) * 60 * 1000 * Math.PI * (pr.wireDiameter / 2) ** 2 * pr.wireDensity * 1e-9 : 0; // kg/h
    if (this.iWin.length >= 20) { const mu = this.iWin.reduce((a, b) => a + b, 0) / this.iWin.length; d.sigmaI = Math.sqrt(this.iWin.reduce((a, b) => a + (b - mu) ** 2, 0) / this.iWin.length); } else d.sigmaI = 0;
    // Modelo térmico concentrado (estimación del gemelo) y espera recomendada entre capas
    const T = pr.thermal; this.tModel += dt * (pr.arcEfficiency * P / (T.mEff * T.cp) - (this.tModel - T.tAmb) / T.tau);
    const tRef = tel.temp != null ? tel.temp : this.tModel;
    d.espera = tRef > lim.tempInterpass ? T.tau * Math.log((tRef - T.tAmb) / (lim.tempInterpass - T.tAmb)) : 0;
    // Desviación respecto a la trayectoria programada
    d.desv = 0;
    if (status === 'RUN' && tel.arc && this.program.segs.length) {
      const line = this.stream ? this.stream.line : tel.line; let best = Infinity;
      for (const s of this.program.msegs) {
        if (s.t !== 'move' || s.from.x == null || (line && Math.abs(s.line - line) > 3)) continue;
        const a = [s.from.x, s.from.y, s.from.z ?? s.z], b = [s.x, s.y, s.z], p = [tel.x, tel.y, tel.z];
        const ab = b.map((v, i) => v - a[i]), ap = p.map((v, i) => v - a[i]); const L2 = ab.reduce((q, v) => q + v * v, 0);
        const u = L2 > 0 ? Math.max(0, Math.min(1, ap.reduce((q, v, i) => q + v * ab[i], 0) / L2)) : 0;
        best = Math.min(best, Math.hypot(...p.map((v, i) => v - (a[i] + u * ab[i]))));
      }
      if (isFinite(best)) d.desv = best;
    }
    if (this.source === 'real') this.depositar(tel);
    if (this.statusPrev === 'RUN' && status === 'IDLE' && !this.stream) this.log('info', 'PRG', 'Programa terminado.');
    this.statusPrev = status;
    // Alarmas
    const ax = this.cfg.machine.axes, mt = this.cfg.maintenance, A = [];
    if (this.source === 'real' && !online) A.push(['COM', 'alarm', 'Sin comunicación con el controlador']);
    if (this.source === 'real' && online && now - this.telTs > 3000) A.push(['TEL', 'warn', 'Conectado, pero sin telemetría desde hace más de 3 s']);
    if (status === 'ESTOP') A.push(['ESTOP', 'alarm', 'Paro de emergencia activo']);
    if (status === 'ALARM') A.push(['CTRL', 'alarm', 'El controlador reporta alarma']);
    for (const a of AX) {
      if (tel[a] < ax[a].min - 0.5 || tel[a] > ax[a].max + 0.5) A.push(['LIM-' + a, 'alarm', `Eje ${a.toUpperCase()} fuera del límite de software`]);
      this.velOver = this.velOver || {}; this.velOver[a] = d.vAx[a] > ax[a].vmax * 1.15 ? (this.velOver[a] || 0) + dtWall : 0;
      if (this.velOver[a] > 1.5) A.push(['VEL-' + a, 'warn', `Eje ${a.toUpperCase()} supera su velocidad admisible (${ax[a].vmax} mm/s)`]);
    }
    if (tRef > lim.tempMax) A.push(['TEMP', 'alarm', `Temperatura sobre el máximo (${lim.tempMax} °C)`]);
    if (tel.arc && k.tArc > 1) {
      if (tel.V < lim.vMin || tel.V > lim.vMax) A.push(['VOLT', 'warn', 'Voltaje de arco fuera de la ventana de proceso']);
      if (tel.I > lim.iMax) A.push(['CORR', 'warn', 'Corriente sobre el máximo configurado']);
      if (tel.gas != null && tel.gas < lim.gasMin) A.push(['GAS', 'alarm', 'Caudal de gas de protección insuficiente']);
      if (d.sigmaI > lim.sigmaI) A.push(['ARCO', 'warn', 'Arco inestable (dispersión de corriente alta)']);
      if (d.desv > lim.desvMax) A.push(['DESV', 'warn', `Desviación de trayectoria mayor a ${lim.desvMax} mm`]);
    }
    if (m.odoY - m.kmLub * 1000 > mt.lubricacionHusillosKm * 1000) A.push(['M-LUB', 'info', 'Mantenimiento: lubricar husillos y guías']);
    if (m.arcoHPunta > mt.puntaContactoHorasArco) A.push(['M-PUNTA', 'info', 'Mantenimiento: cambiar punta de contacto']);
    if (m.arcoHBoquilla > mt.boquillaHorasArco) A.push(['M-BOQ', 'info', 'Mantenimiento: limpiar boquilla de la pistola MIG']);
    const act = new Map(A.map(a => [a[0], { code: a[0], sev: a[1], msg: a[2] }]));
    for (const [c, a] of act) if (!this.alarms.has(c)) this.log(a.sev, c, a.msg);
    this.alarms = act;
    // Persistencia e historial
    if (this.cfg.privacidad.historial && now - this.lastCsv >= 500) { this.lastCsv = now; this.writeCsv(now, status); }
    if (now - this.lastSave > 30000) { this.lastSave = now; this.saveMaint(); }
    if (this.link && this.link.publishTwin && now - this.lastPub > 2000) { this.lastPub = now; this.link.publishTwin({ kpi: this.pubKpi(), derived: d, alarms: [...act.keys()] }); }
    this.snapshot = {
      ts: now, source: this.source, link: this.linkStatus, status, stream: !!this.stream,
      pos: { x: tel.x, y: tel.y, z: tel.z, b: tel.b || 0, c: tel.c || 0, u: tel.u ?? 90, v: tel.v ?? -90 }, grata: !!tel.grata, hasta: this.source === 'sim' && this.sim.dwell > 0 ? this.sim.hasta : null, homed: !!tel.homed, busy: !!tel.busy, arc: !!tel.arc,
      V: tel.V || 0, I: tel.I || 0, wfs: tel.wfs || 0, gas: tel.gas || 0, temp: tel.temp ?? null, tModel: this.tModel,
      line: this.stream ? this.stream.line : (tel.line || 0), layer: this.stream ? this.stream.layer : (tel.layer || 0),
      set: this.source === 'sim' ? this.sim.set : null, timeScale: this.sim.timeScale, tProg: this.source === 'sim' ? this.sim.tProg || 0 : null,
      d: { v: d.v, desv: d.desv, hi: d.hi, tasa: d.tasa, espera: d.espera, sigmaI: d.sigmaI, P: P },
      kpi: this.pubKpi(), maint: m, alarms: [...act.values()]
    };
    this.emit('state', this.snapshot);
  }
  /** Cordón depositado, para el gemelo 3D. */
  depositar(tel) {
    if (tel.arc) {
      const p = [+tel.x.toFixed(2), +tel.y.toFixed(2), +tel.z.toFixed(2)]; if (tel.b) p.push(+tel.b.toFixed(1), +(tel.c || 0).toFixed(1));
      if (!this.arcPrev) { this.beads.push([p]); this.emit('bead', { start: p }); }
      else { const b = this.beads[this.beads.length - 1], q = b[b.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) >= 1 && b.length < 50000) { b.push(p); this.emit('bead', { p }); } }
    }
    this.arcPrev = !!tel.arc;
    if (tel.grata && this.sim.queue[0] !== undefined) {                    // paso de la grata, cada 2 mm: el visor quita el óxido sin depender de la velocidad de reproducción
      const q = this.gPrev; if (!q || Math.hypot(tel.x - q[0], tel.y - q[1], tel.z - q[2]) >= 2) { this.gPrev = [tel.x, tel.y, tel.z, tel.b, tel.c, tel.u, tel.v].map(n => +(n || 0).toFixed(2)); this.emit('bead', { g: this.gPrev }); }
    } else this.gPrev = null;
  }
  pubKpi() {
    const k = this.kpi; return { ...k, disponibilidad: k.tCon > 0 ? k.tRun / k.tCon : 0, factorArco: k.tRun > 0 ? Math.min(1, k.tArc / k.tRun) : 0, capas: this.program.stats ? this.program.stats.layers : 0 };
  }
  writeCsv(now, status) {
    if (!this.csv) {
      this.csvPath = path.join(this.dataDir, 'historial', `sesion-${new Date(now).toISOString().replace(/[:.]/g, '-').slice(0, 19)}.csv`);
      this.csv = fs.createWriteStream(this.csvPath); this.csv.on('error', () => {});
      this.csv.write('tiempo_iso,fuente,estado,x_mm,y_mm,z_mm,vel_mm_s,arco,voltaje_V,corriente_A,alambre_m_min,gas_L_min,temp_C,temp_modelo_C,aporte_kJ_mm,desviacion_mm,linea,capa\n');
    }
    const t = this.tel, d = this.derived, f = (v, n = 2) => v == null ? '' : (+v).toFixed(n);
    this.csv.write([new Date(now).toISOString(), this.source, status, f(t.x), f(t.y), f(t.z), f(d.v), t.arc ? 1 : 0, f(t.V), f(t.I, 1), f(t.wfs), f(t.gas, 1), f(t.temp, 1), f(this.tModel, 1), f(d.hi, 3), f(d.desv), t.line || 0, t.layer || 0].join(',') + '\n');
  }
}
module.exports = { Twin };
