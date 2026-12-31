'use strict';
// Servidor local del gemelo: interfaz, API HTTP, WebSocket y broker MQTT opcional.
// Solo controla quien tiene la clave de sesión (la ventana de la aplicación) o el token remoto configurado. Los demás equipos, como mucho, observan.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { zipSync } = require('fflate');
const { Twin } = require('./core');
const gcode = require('./gcode'), python = require('./python'), proyecto = require('./proyecto'), traza = require('./trazabilidad'), galeria = require('./galeria');
const { hilo } = require('./malla-hilo');
const { colocar } = require('../web/shared/colocar');
const { netInfo, probe } = require('./connection');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.glb': 'model/gltf-binary', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.zip': 'application/zip', '.py': 'text/plain; charset=utf-8', '.tap': 'text/plain; charset=utf-8', '.stl': 'model/stl', '.csv': 'text/csv; charset=utf-8' };
const WEB = path.join(__dirname, '..', 'web'), PYO = path.dirname(require.resolve('pyodide/package.json')), PY_OK = new Set(['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'pyodide-lock.json', 'python_stdlib.zip']);
const igual = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
const MAX_CUERPO = 150e6;

function startServer(dataDir, portOverride) {
  const twin = new Twin(dataDir), sc = twin.cfg.server, claveSesion = crypto.randomBytes(32).toString('hex'), fallos = new Map();
  const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8'), hashes = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');
  const CSP = `default-src 'none'; script-src 'self' ${hashes}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; worker-src 'self'; font-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`;
  const cab = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cache-Control': 'no-store' };
  const json = (res, code, o) => { res.writeHead(code, { ...cab, 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const archivo = (res, buf, nombre, tipo = 'application/zip', extra = {}) => { res.writeHead(200, { ...cab, 'Content-Type': tipo, 'Content-Disposition': `attachment; filename="${nombre.replace(/[^\w.-]/g, '_')}"`, ...extra }); res.end(buf); };

  // Nombres de host aceptados: frena el «DNS rebinding» (una página web que se hace pasar por el equipo local).
  const hostOk = h => { const n = String(h || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase(); return ['localhost', '127.0.0.1', '::1'].includes(n) || (sc.remote && (n === os.hostname().toLowerCase() || n === os.hostname().toLowerCase() + '.local' || netInfo().some(i => i.address === n))); };
  const origenOk = req => req.headers.origin === `http://${req.headers.host}`;
  /** 'control' | 'vista' | null */
  function rol(req) {
    const c = /(?:^|;\s*)dtwaam=([^;]+)/.exec(req.headers.cookie || ''), k = c && decodeURIComponent(c[1]);
    if (k && igual(k, claveSesion)) return 'control';
    if (sc.remote && sc.token && k && igual(k, sc.token)) return 'control';
    return sc.remote ? 'vista' : null;
  }
  const cuerpo = req => new Promise((si, no) => { const p = []; let n = 0; req.on('data', d => { n += d.length; if (n > MAX_CUERPO) { req.destroy(); no(new Error('El archivo es demasiado grande')); } else p.push(d); }); req.on('end', () => si(Buffer.concat(p))); req.on('error', no); });
  const texto = h => { try { return decodeURIComponent(h || ''); } catch { return ''; } };
  const ponerMalla = async (buf, nombre) => { const r = await hilo('importar', { buf, nombre }); twin.malla = { name: String(nombre).replace(/[^\w .()áéíóúñÁÉÍÓÚÑ-]/g, '_').slice(0, 100), ...r }; twin.log('info', 'PZA', `Pieza importada: ${twin.malla.name} (${r.informe.triangulos} triángulos)`); return { name: twin.malla.name, informe: r.informe, notas: r.notas }; };

  const POST = {                                                   // todas exigen rol de control y origen propio
    malla: async (b, q) => ponerMalla(b, q.get('nombre') || 'pieza.stl'),
    exportar: async (b, q, res) => { const r = traza.exportar(twin); twin.log('info', 'EXP', `Paquete de fabricación exportado - SHA-256 ${r.sha256.slice(0, 16)}…`); archivo(res, r.zip, (twin.program.name || 'programa').replace(/\.\w+$/, '') + '_fabricacion.zip', 'application/zip', { 'X-Sha256': r.sha256 }); },
    verificar: async (b, q) => { const r = traza.verificar(b); if (r.integro && q.get('cargar') === '1') twin.loadProgram(r.gcode, r.nombre, 'gcode'); delete r.gcode; return { ...r, propia: r.huella === traza.identidad(dataDir).huella }; },
    'proyecto/guardar': async (b, q, res) => { const o = JSON.parse(b.toString('utf8')); archivo(res, await proyecto.guardar(twin, o.params, o.clave), String(o.nombre || 'proyecto').slice(0, 60) + '.dtwaam', 'application/octet-stream'); },
    'proyecto/abrir': async (b, q, res, req) => {
      const r = await proyecto.abrir(b, texto(req.headers['x-clave'])); if (r.pideClave) return r; let malla = null;
      if (r.stl) malla = await ponerMalla(r.stl, 'pieza.stl'); if (malla && r.meta.pieza) malla.name = twin.malla.name = String(r.meta.pieza).slice(0, 100);
      if (r.meta.origenPieza) twin.setOffset(r.meta.origenPieza); if (r.gcode) twin.loadProgram(r.gcode, String(r.meta.programa || 'programa.tap').slice(0, 100), 'gcode');
      return { malla, params: r.meta.params, programa: !!r.gcode };
    },
    'galeria/publicar': async (b, q, res) => { const p = proyecto.publicacion(twin.malla, JSON.parse(b.toString('utf8'))); archivo(res, p.zip, `galeria_${p.id}.zip`); },
    'galeria/abrir': async b => { const f = JSON.parse(b.toString('utf8')), r = await galeria.descargar(f.id); return { ...await ponerMalla(r.buf, r.ficha.archivo), ficha: r.ficha }; },
    'galeria/actualizar': async () => galeria.actualizar(),
    actualizacion: async () => galeria.version(traza.VER),
    'datos/exportar': async (b, q, res) => {
      const z = {}, leer = (d, pre = '') => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (e.name === 'historial') leer(f, 'historial/'); } else if (/\.(json|jsonl|csv)$/.test(e.name)) z[pre + e.name] = fs.readFileSync(f); } };
      leer(dataDir); archivo(res, Buffer.from(zipSync(z)), 'mis_datos_dtwaam.zip');
    },
    'datos/eliminar': async () => { twin.borrarDatos(); return { ok: true }; }
  };
  const server = http.createServer(async (req, res) => {
    try {
      if (!hostOk(req.headers.host)) return json(res, 403, { error: 'host no permitido' });
      const u = new URL(req.url, 'http://x'), ip = req.socket.remoteAddress;
      const f = fallos.get(ip); if (f && f.n >= 10 && Date.now() - f.t < 60000) return json(res, 429, { error: 'demasiados intentos; espere un minuto' });
      if (u.pathname === '/' && u.searchParams.has('k')) {          // canje de la clave por una cookie que la página no puede leer
        const k = u.searchParams.get('k');
        if (!(igual(k, claveSesion) || (sc.remote && sc.token && igual(k, sc.token)))) { fallos.set(ip, { n: (f && Date.now() - f.t < 60000 ? f.n : 0) + 1, t: Date.now() }); return json(res, 403, { error: 'clave incorrecta' }); }
        res.writeHead(303, { ...cab, 'Set-Cookie': `dtwaam=${encodeURIComponent(k)}; HttpOnly; SameSite=Strict; Path=/`, Location: '/' }); return res.end();
      }
      const quien = rol(req); if (!quien) return json(res, 401, { error: 'Abra DT-WAAM desde la aplicación' });
      if (req.method === 'POST') {
        const h = POST[u.pathname.replace(/^\/api\//, '')]; if (!u.pathname.startsWith('/api/') || !h) return json(res, 404, { error: 'no encontrado' });
        if (quien !== 'control' || !origenOk(req)) return json(res, 403, { error: 'no autorizado' });
        const r = await h(await cuerpo(req), u.searchParams, res, req); if (!res.headersSent) json(res, 200, r); return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'método no permitido' });
      if (u.pathname === '/api/state') return json(res, 200, twin.snapshot || {});
      if (u.pathname.startsWith('/api/')) {
        if (quien !== 'control') return json(res, 403, { error: 'no autorizado' });
        if (u.pathname === '/api/program') return json(res, 200, twin.pubProgram());
        if (u.pathname === '/api/events') return json(res, 200, twin.events);
        if (u.pathname === '/api/galeria') return json(res, 200, galeria.catalogo());
        if (u.pathname === '/api/acerca') return json(res, 200, { version: traza.VER, huella: traza.identidad(dataDir).huella, datos: dataDir, licencias: proyecto.LICENCIAS, enlaces: galeria.ENLACES });
        if (u.pathname === '/api/malla.bin') { if (!twin.malla) return json(res, 404, { error: 'sin pieza' }); const t = twin.malla.tri; return archivo(res, Buffer.from(t.buffer, t.byteOffset, t.byteLength), 'malla.bin', 'application/octet-stream'); }
        if (u.pathname === '/api/historial.csv') { if (!twin.csvPath) return json(res, 404, { error: 'sin datos' }); return archivo(res, fs.readFileSync(twin.csvPath), path.basename(twin.csvPath), MIME['.csv']); }
        return json(res, 404, { error: 'no encontrado' });
      }
      if (u.pathname.startsWith('/py/')) {                           // intérprete aislado: su propia política no le deja llegar a la API
        const n = u.pathname.slice(4), base = `http://${req.headers.host}/py/`;
        const buf = n === 'hilo.js' ? fs.readFileSync(path.join(WEB, 'py', 'hilo.js')) : n === 'waam.py' ? fs.readFileSync(path.join(__dirname, 'waam.py')) : PY_OK.has(n) ? fs.readFileSync(path.join(PYO, n)) : null;
        if (!buf) return json(res, 404, { error: 'no encontrado' });
        res.writeHead(200, { ...cab, 'Content-Security-Policy': `default-src 'none'; script-src ${base} 'wasm-unsafe-eval'; connect-src ${base}`, 'Content-Type': MIME[path.extname(n)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); return res.end(buf);
      }
      const f2 = path.resolve(WEB, '.' + path.posix.normalize('/' + texto(u.pathname === '/' ? '/index.html' : u.pathname)).replace(/\0/g, ''));
      if (!f2.startsWith(WEB + path.sep)) return json(res, 403, { error: 'prohibido' });
      fs.readFile(f2, (e, buf) => { if (e) return json(res, 404, { error: 'no encontrado' }); res.writeHead(200, { ...cab, 'Content-Type': MIME[path.extname(f2)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(buf); });
    } catch (e) { if (!res.headersSent) json(res, 400, { error: String(e.message || e).slice(0, 300) }); else res.destroy(); }
  });
  server.requestTimeout = 120000; server.headersTimeout = 15000; server.maxConnections = 100;

  const wss = new WebSocketServer({ noServer: true, maxPayload: 32e6 });
  server.on('upgrade', (req, sock, head) => {
    const quien = hostOk(req.headers.host) && origenOk(req) && req.url === '/ws' ? rol(req) : null;
    if (!quien || wss.clients.size >= 20) { sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    wss.handleUpgrade(req, sock, head, ws => { ws.rol = quien; wss.emit('connection', ws); });
  });
  const all = (o, priv) => { const s = JSON.stringify(o); for (const c of wss.clients) if (c.readyState === 1 && (!priv || c.rol === 'control')) c.send(s); };
  const cfgPara = (c, r) => r === 'control' ? c : { ...c, connections: c.connections.map(({ id, name, driver }) => ({ id, name, driver, endpoints: [] })), server: { port: c.server.port, remote: true, token: '' }, perfil: {} };
  const progPara = (p, r) => r === 'control' ? p : { ...p, gcode: '' };
  const cada = f => { for (const c of wss.clients) if (c.readyState === 1) c.send(JSON.stringify(f(c.rol))); };
  let n = 0;
  twin.on('state', s => { if (++n % 2 === 0) all({ t: 'state', s }); });          // 10 Hz hacia la interfaz
  twin.on('event', e => all({ t: 'event', e }));
  twin.on('program', p => cada(r => ({ t: 'program', p: progPara(p, r) })));
  twin.on('bead', b => all({ t: 'bead', b }));
  twin.on('config', c => cada(r => ({ t: 'config', c: cfgPara(c, r) })));
  wss.on('connection', ws => {
    const env = o => ws.readyState === 1 && ws.send(JSON.stringify(o)), ctl = ws.rol === 'control';
    env({ t: 'hello', rol: ws.rol, config: cfgPara(twin.cfg, ws.rol), program: progPara(twin.pubProgram(), ws.rol), beads: twin.beads, events: twin.events.slice(-200), net: ctl ? netInfo() : [], malla: ctl && twin.malla ? { name: twin.malla.name, informe: twin.malla.informe, notas: twin.malla.notas } : null });
    ws.on('error', () => {});
    let ventana = 0, cuenta = 0;
    ws.on('message', async raw => {
      if (!ctl) return env({ t: 'denied' });
      const t = Date.now(); if (t - ventana > 1000) { ventana = t; cuenta = 0; } if (++cuenta > 100) return;
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      try {
        if (m.t === 'cmd') twin.command(m.c);
        else if (m.t === 'connect') twin.connect(m.id);
        else if (m.t === 'loadProgram') twin.loadProgram(String(m.gcode), String(m.name || '').slice(0, 100), ['gcode', 'python'].includes(m.source) ? m.source : 'gcode');
        else if (m.t === 'cam') { if (m.params.forma === 'filete') twin.usarMuneca(true); twin.loadProgram(gcode.generate(gcode.revisar(m.params), twin.cfg.gcode, twin.maq), `waam_${m.params.forma}.tap`, 'cam', { params: m.params }); }
        else if (m.t === 'efector') twin.usarMuneca(!!m.muneca);
        else if (m.t === 'limpieza') twin.setLimpieza(m);
        else if (m.t === 'sustrato') twin.setSustrato(m);
        else if (m.t === 'offset') twin.setOffset(m);
        else if (m.t === 'py') {                                      // solo el Python del equipo, y solo si el usuario lo habilitó
          if (!twin.cfg.python.sistema) return env({ t: 'pyResult', ok: false, engine: 'Python del equipo', ms: 0, stderr: 'El Python del equipo está deshabilitado. Actívelo en Ajustes → Seguridad si confía en el script.', lines: 0, moves: 0 });
          const r = await python.run(String(m.code || ''), 30000), moves = gcode.parse(r.stdout, twin.cfg.gcode).filter(s => s.t === 'move').length;
          env({ t: 'pyResult', ok: r.ok, engine: r.engine, ms: r.ms, stderr: r.stderr.slice(-6000), lines: r.stdout ? r.stdout.split('\n').length : 0, moves });
          if (r.ok && moves) twin.loadProgram(r.stdout, String(m.name || 'programa.py').replace(/\.py$/i, '').slice(0, 90) + '.tap', 'python');
        }
        else if (m.t === 'slice') {
          try {
            if (!twin.malla) throw new Error('cargue primero una pieza');
            const r = await hilo('laminar', { tri: twin.malla.tri, params: { ...m.params, nombre: twin.malla.name, zMax: twin.zUtil }, gc: twin.cfg.gcode, maq: twin.maq });
            env({ t: 'sliceResult', ok: true, info: r.info }); twin.loadProgram(r.gcode, twin.malla.name.replace(/\.\w+$/, '') + '.tap', 'stl', { stl: twin.malla.name, params: m.params, info: r.info });
          } catch (e) { env({ t: 'sliceResult', ok: false, error: e.message }); twin.log('warn', 'PZA', 'No se pudo laminar: ' + e.message); }
        }
        else if (m.t === 'orientar') { if (twin.malla) env({ t: 'orientado', r: await hilo('orientar', { tri: twin.malla.tri, lim: +m.lim || 30, modo: m.modo === 'cara' ? 'cara' : 'auto' }) }); }
        else if (m.t === 'ajustar') {
          if (!twin.malla) return; const a = twin.cfg.machine.axes, o = twin.offset, lado = k => 2 * Math.min(o[k] - a[k].min, a[k].max - o[k]), p = m.params;
          const s = colocar(twin.malla.tri, { ...p, escala: 1 }).size, h = +m.holgura || 0, k = Math.min((lado('x') - 2 * h) / s[0], (lado('y') - 2 * h) / s[1], (twin.zUtil - (p.z0 || 0) - h) / s[2]);
          if (!(k > 0)) throw new Error('la holgura no deja volumen útil'); env({ t: 'ajustado', escala: Math.floor((m.reducir ? Math.min(1, k) : k) * 1e4) / 1e4 });
        }
        else if (m.t === 'saveConfig') { twin.saveConfig(m.config); }
        else if (m.t === 'resetKpi') { twin.kpi = twin.newKpi(); twin.clearBeads(); }
        else if (m.t === 'maintReset') { if (!['kmLub', 'arcoHPunta', 'arcoHBoquilla', 'horas'].includes(m.key)) return; if (m.key === 'kmLub') twin.maint.kmLub = twin.maint.odoY / 1000; else twin.maint[m.key] = 0; twin.saveMaint(); twin.log('info', 'MANT', `Contador de mantenimiento reiniciado: ${m.key}`); }
        else if (m.t === 'timeScale') twin.sim.timeScale = Math.max(1, Math.min(200, +m.k || 1));
        else if (m.t === 'probe') env({ t: 'probe', id: m.id, i: m.i, r: await probe(m.host, m.port) });
        else if (m.t === 'net') env({ t: 'net', net: netInfo() });
      } catch (e) { twin.log('warn', 'SYS', 'Solicitud rechazada: ' + e.message); env({ t: 'config', c: twin.cfg }); }
    });
  });
  if (twin.cfg.broker.enabled) {
    require('aedes').Aedes.createBroker().then(aedes => { const b = require('net').createServer(aedes.handle); b.on('error', e => twin.log('warn', 'MQTT', 'Broker integrado: ' + e.message)); b.listen(twin.cfg.broker.port, sc.remote ? '0.0.0.0' : '127.0.0.1', () => twin.log('info', 'MQTT', `Broker MQTT integrado en el puerto ${twin.cfg.broker.port}${sc.remote ? '' : ' (solo este equipo)'}`)); twin.broker = b; })
      .catch(e => twin.log('warn', 'MQTT', 'No se pudo iniciar el broker integrado: ' + e.message));
  }
  return new Promise((resolve, reject) => {
    const port = portOverride ?? sc.port, host = sc.remote ? '0.0.0.0' : '127.0.0.1';
    server.once('error', () => { server.once('error', reject); server.listen(0, host); });
    server.listen(port, host); server.once('listening', () => { twin.start(); const p = server.address().port; resolve({ twin, server, port: p, host, url: `http://127.0.0.1:${p}/?k=${claveSesion}` }); });
  });
}
module.exports = { startServer };
if (require.main === module) {
  const dir = process.env.DTWAAM_DATA || path.join(os.homedir(), '.dt-waam');
  startServer(dir, process.env.PORT ? +process.env.PORT : undefined).then(({ url }) => console.log(`DT-WAAM: abra ${url}\n(datos en ${dir}; la clave cambia en cada arranque)`));
}
