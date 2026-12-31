// Interfaz del gemelo: HMI, laminador (G-code / Python / STL / paramétrico), tendencias, conexiones, eventos y mantenimiento.
import { Viewer } from './viewer.js';
const $ = s => document.querySelector(s), el = (t, a = {}, h = '') => { const e = document.createElement(t); Object.assign(e, a); if (h) e.innerHTML = h; return e; };
const f = (v, n = 1) => v == null || !isFinite(v) ? '--' : (+v).toFixed(n);
const hms = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ' h ' : '') + (h || m ? m + ' min ' : '') + (s % 60) + ' s'; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
let wantFit = false, ws, cfg, S = null, program = null, viewer, events = [], selConn = null, step = 10, hist = [], lastHist = 0, net = [], probes = {}, stl = null, layerZ = {}, control = true, info = null;
const send = o => { if (['loadProgram', 'cam', 'py', 'slice'].includes(o.t)) wantFit = true; return ws && ws.readyState === 1 && ws.send(JSON.stringify(o)); };
const cmd = c => send({ t: 'cmd', c });
const toast = (m, ms = 2800) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); };
/** Petición a la API local. Devuelve JSON, o la respuesta completa si es un archivo. */
async function api(ruta, cuerpo, cab = {}) {
  const r = await fetch('/api/' + ruta, cuerpo === undefined ? {} : { method: 'POST', body: cuerpo, headers: cab }), js = (r.headers.get('content-type') || '').includes('json');
  if (js) { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Error'); return j; } if (!r.ok) throw new Error('Error ' + r.status); return r;
}
async function bajar(r) { const n = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || ''), a = el('a', { href: URL.createObjectURL(await r.blob()), download: n ? n[1] : 'archivo' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const intento = f => async (...a) => { try { await f(...a); } catch (e) { toast(e.message, 5000); } };
/** Diálogo modal. botones: [[texto, valor, clase]]. Resuelve con el valor elegido, o null si se cierra. */
function dialogo(titulo, html, botones, { fijo = false } = {}) {
  const d = $('#dlg'); $('#dlgT').textContent = titulo; $('#dlgB').innerHTML = html; $('#dlgF').innerHTML = '';
  return new Promise(si => {
    const fin = v => { d.oncancel = null; d.close(); si(v); };
    for (const [t, v, c] of botones) { const b = el('button', { type: 'button', textContent: t, className: c || '' }); b.onclick = () => { if (v) { const falta = [...d.querySelectorAll('input[required]')].find(i => i.type === 'checkbox' ? !i.checked : !i.value); if (falta) { falta.focus(); falta.closest('label')?.classList.add('falta'); return; } } fin(v); }; $('#dlgF').append(b); }
    d.oncancel = e => { e.preventDefault(); if (!fijo) fin(null); }; d.showModal();
  });
}
const ST = { IDLE: 'En espera', RUN: 'En ejecución', HOLD: 'En pausa', ALARM: 'Alarma', ESTOP: 'Paro activo', HOMING: 'Referenciando' };
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem('dtwaam-' + k); localStorage.setItem('dtwaam-' + k, v); } catch { return null; } };

// ---------- Pestañas ----------
const TABS = ['Operación', 'Preparar', 'Proceso', 'Galería', 'Conexiones', 'Registro', 'Ajustes'];
const showTab = t => { document.querySelectorAll('nav button').forEach(x => x.classList.toggle('sel', x.dataset.tab === t)); document.querySelectorAll('.panel').forEach(p => p.hidden = p.dataset.tab !== t); if (t === 'Conexiones') send({ t: 'net' }); if (t === 'Proceso') drawTrend(); };
TABS.forEach((t, i) => { const b = el('button', { textContent: t, className: i ? '' : 'sel' }); b.dataset.tab = t; b.onclick = () => showTab(t); $('#tabs').append(b); });
const SRC = ['Ejemplos', 'Pieza 3D', 'G-code', 'Python', 'Paramétrico'];
const showSrc = s => { document.querySelectorAll('#srcSeg button').forEach(b => b.classList.toggle('sel', b.dataset.s === s)); document.querySelectorAll('.panel .sub').forEach(p => p.hidden = p.dataset.src !== s); };
SRC.forEach((s, i) => { const b = el('button', { textContent: s, className: i ? '' : 'sel' }); b.dataset.s = s; b.onclick = () => showSrc(s); $('#srcSeg').append(b); });

// ---------- Tema ----------
const setTheme = t => { document.documentElement.dataset.theme = t; store('tema', t); viewer && viewer.setTheme(t); $('#themeBtn').textContent = t === 'light' ? '◐ Modo oscuro' : '◑ Modo claro'; drawTrend(); };
$('#themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');

// ---------- Barra de vistas ----------
const opt = (txt, title, fn) => { const b = el('button', { textContent: txt, title }); b.onclick = () => fn(b); $('#viewOpts').append(b); return b; };
opt('Ajustar', 'Ajustar toda la máquina (F - doble clic con el botón central)', () => viewer.fit());
opt('Anterior', 'Vista anterior (F5)', () => viewer.previous());
const orthoBtn = opt('Ortográfica', 'Proyección ortográfica o en perspectiva', b => { viewer.setOrtho(!viewer.ortho); b.classList.toggle('sel', viewer.ortho); store('orto', viewer.ortho ? 1 : 0); });
const followBtn = opt('Seguir', 'La cámara sigue la punta de la pistola', b => { viewer.setFollow(!viewer.follow); b.classList.toggle('sel', viewer.follow); });
const xrayBtn = opt('Translúcida', 'Ver la pieza y las trayectorias a través del pórtico', b => { viewer.setXray(!viewer.xray); b.classList.toggle('sel', viewer.xray); });
const cadBtn = opt('Mecanismo', 'Un color por conjunto móvil: base, pórtico, viga y carro', b => { viewer.setByGroup(!viewer.byGroup); b.classList.toggle('sel', viewer.byGroup); });
const wheelBtn = opt('Rueda ⇅', 'Invierte el sentido del zoom con la rueda', b => { viewer.invertWheel = !viewer.invertWheel; b.classList.toggle('sel', viewer.invertWheel); store('rueda', viewer.invertWheel ? 1 : 0); });
$('#navhelp').textContent = 'Rueda: zoom al cursor - Izquierdo o central: rotar - Derecho: desplazar - Doble clic central: ajustar';
viewerFollowSync();
function viewerFollowSync() { if (viewer) viewer.onViewChange = () => followBtn.classList.toggle('sel', !!viewer.follow); }
$('#homeBtn').onclick = () => { if (viewer) { viewer.focus = 'machine'; viewer.setView('iso'); } };
$('#legend').innerHTML = '<span><i class="grad"></i>Cordón (color por capa)</span><span><i style="background:repeating-linear-gradient(90deg,var(--m) 0 4px,transparent 4px 7px)"></i>Desplazamiento</span><span><i style="background:#12a594"></i>Grata</span><span><i style="background:var(--al)"></i>Rápido con arco</span><span><i style="background:var(--ok);width:7px;height:7px;border-radius:50%"></i>Encendido de arco</span>';

// ---------- Operación ----------
const TILES = [['V', 'Voltaje', 'V', 1], ['I', 'Corriente', 'A', 0], ['wfs', 'Alambre', 'm/min', 2], ['gas', 'Gas', 'L/min', 1], ['temp', 'Temperatura', '°C', 0], ['hi', 'Aporte térmico', 'kJ/mm', 2], ['v', 'Velocidad', 'mm/min', 0], ['desv', 'Desviación', 'mm', 2]];
TILES.forEach(([k, n, u]) => $('#tiles').append(el('div', { className: 'tile', id: 't_' + k }, `<label>${n}</label><span>--</span><small>${u}</small>`)));
$('#dro').innerHTML = ['x', 'y', 'z'].map(a => `<div><b class="ax-${a}">${a.toUpperCase()}</b><span id="d_${a}">--</span><small>mm</small></div>`).join('') + ['b', 'c'].map(a => `<div class="mun" hidden><b>${a.toUpperCase()}</b><span id="d_${a}">--</span><small>°</small></div>`).join('') + '<small class="sub" id="d_sub"></small>';
[0.1, 1, 10, 50].forEach(s => { const b = el('button', { textContent: s + ' mm', className: s === step ? 'sel' : '' }); b.onclick = () => { step = s; document.querySelectorAll('#steps button').forEach(x => x.classList.toggle('sel', x === b)); }; $('#steps').append(b); });
[[null], ['y', 1, 'Y+'], [null], [null], ['z', 1, 'Z+'], ['x', -1, 'X−'], [null], ['x', 1, 'X+'], [null], [null], [null], ['y', -1, 'Y−'], [null], [null], ['z', -1, 'Z−']]
  .forEach(([a, s, n]) => { if (!a) return $('#jog').append(el('i')); const b = el('button', { textContent: n, className: a }); b.onclick = () => cmd({ cmd: 'jog', axis: a, dist: s * step, f: +$('#jogF').value }); $('#jog').append(b); });
new ResizeObserver(() => { const d = $('#dro'); $('#legend').style.top = d.offsetTop + d.offsetHeight + 12 + 'px'; }).observe($('#dro'));
// Efector: pistola fija o muñeca de dos ejes. La grata va atrás, en su propia muñeca.
['Soporte fijo', 'Muñeca de 2 ejes'].forEach((t, i) => { const b = el('button', { textContent: t }); b.dataset.m = i; b.onclick = () => send({ t: 'efector', muneca: !!i }); $('#efSeg').append(b); });
$('#goBC').onclick = () => { const c = { cmd: 'move', f: +$('#jogF').value }; for (const a of ['b', 'c']) { const v = $('#g' + a).value; if (v !== '') c[a] = +v; } cmd(c); };
$('#liBtn').onclick = () => send({ t: 'limpieza', activa: !cfg.limpieza.activa });
$('#liT').onchange = () => send({ t: 'limpieza', temp: +$('#liT').value });
const SUF = [['L', 'Largo en X [mm]'], ['W', 'Ancho en Y [mm]'], ['x', 'Centro X en máquina [mm]'], ['y', 'Centro Y en máquina [mm]'], ['espesor', 'Espesor [mm]'], ['margen', 'Margen alrededor [mm]']];
SUF.forEach(([k, t]) => { const l = el('label'), i = el('input', { type: 'number', step: 'any', id: 'u_' + k + '_s' }); l.append(t, i); $('#suform').append(l); i.onchange = () => send({ t: 'sustrato', [k]: +i.value, ...(['L', 'W', 'x', 'y'].includes(k) ? { auto: false } : {}) }); });
$('#suOn').onchange = () => send({ t: 'sustrato', activo: $('#suOn').checked }); $('#suAuto').onchange = () => send({ t: 'sustrato', auto: $('#suAuto').checked });
function renderEfector() {
  const w = cfg.machine.muneca, s = cfg.sustrato; document.querySelectorAll('#efSeg button').forEach(b => b.classList.toggle('sel', !!+b.dataset.m === w.activa)); $('#munRow').hidden = !w.activa; document.querySelectorAll('#dro .mun').forEach(d => { d.hidden = !w.activa; });
  $('#efNota').textContent = w.activa ? `B inclina hasta ±${w.bMax}° y C gira ±${w.cMax}°. Las posiciones se dan en la punta del alambre: al girar, X, Y y Z se compensan. Al cambiar de efector, vuelva a laminar.` : 'Pistola vertical, tres ejes.';
  const l = cfg.limpieza, n = program && program.stats ? program.stats.nLimp : 0; $('#liBtn').textContent = l.activa ? 'Desactivar rutina de limpieza' : 'Activar rutina de limpieza'; $('#liBtn').className = l.activa ? 'sel' : 'pri'; if (document.activeElement !== $('#liT')) $('#liT').value = l.temp;
  $('#liNota').textContent = l.activa ? `${n ? `El programa incluye ${n} limpiezas. ` : ''}En cada espera de la pistola, la grata gira 90° hacia el cordón, lo recorre cuando baja a ${l.temp} °C y vuelve a guardarse.` : 'Agrega al código el recorrido de la grata en cada espera de la pistola. Funciona con cualquier programa.';
  $('#suOn').checked = s.activo; $('#suAuto').checked = s.auto; for (const [k] of SUF) { const i = $('#u_' + k + '_s'); if (document.activeElement !== i) i.value = s[k]; i.disabled = !s.activo; }
}
$('#home').onclick = () => cmd({ cmd: 'home' });
$('#goto').onclick = () => { const c = { cmd: 'move', f: +$('#jogF').value }; for (const a of ['x', 'y', 'z']) { const v = $('#g' + a).value; if (v !== '') c[a] = +v; } cmd(c); };
for (const k of ['pause', 'resume', 'stop', 'reset']) $('#' + k).onclick = () => cmd({ cmd: k });
$('#start').onclick = async () => {
  if (!S || S.source === 'sim') return cmd({ cmd: 'start' });
  if (!program || !program.stats) return toast('No hay programa cargado');
  const ne = program.lint.filter(l => l.sev === 'error').length; if (ne) { showTab('Preparar'); return toast(`Inicio bloqueado: ${ne} error(es) en el diagnóstico`); }
  const lista = ['El programa se corrió completo en vacío, con el arco deshabilitado', 'El paro de emergencia cableado se probó hoy y está al alcance', 'La extracción de humos funciona y el área tiene protección contra la radiación del arco', `El origen de pieza en el controlador es X${offset().x} Y${offset().y} Z${offset().z}`, 'Una persona calificada acompaña el proceso todo el tiempo'];
  const ok = await dialogo('Antes de encender el arco', `<p>${esc(program.name)} - huella <code>${program.sha256.slice(0, 16)}</code></p>` + lista.map(t => `<label class="chk"><input type="checkbox" required> ${esc(t)}</label>`).join(''), [['Cancelar', null], ['Iniciar en la máquina', 1, 'halt']]);
  if (ok) cmd({ cmd: 'start', sha256: program.sha256 });
};
// ---------- Reproducción de la simulación ----------
const VEL = [1, 2, 5, 10, 20, 50, 100]; let velPend = 0, vel = 0;
/** Cambia la velocidad en cualquier momento, también con el programa en marcha. */
function ponerVel(k) { velPend = Date.now(); vel = VEL.indexOf(k); send({ t: 'timeScale', k }); pintarVel(k); store('vel', k); }
const pintarVel = k => { const i = vel = VEL.reduce((m, v, j) => Math.abs(v - k) < Math.abs(VEL[m] - k) ? j : m, 0); $('#rVel').value = i; $('#rVelT').textContent = '×' + VEL[i]; $('#rMenos').disabled = i === 0; $('#rMas').disabled = i === VEL.length - 1; };
$('#rVel').max = VEL.length - 1; $('#rVel').oninput = () => ponerVel(VEL[+$('#rVel').value]);
const pasoVel = d => ponerVel(VEL[Math.min(VEL.length - 1, Math.max(0, vel + d))]); $('#rMenos').onclick = () => pasoVel(-1); $('#rMas').onclick = () => pasoVel(1);
$('#rPlay').onclick = () => { const st = S && S.status; if (st === 'RUN') cmd({ cmd: 'pause' }); else if (st === 'HOLD') cmd({ cmd: 'resume' }); else { if (st === 'ESTOP' || st === 'ALARM') return toast('Restablezca el paro antes de iniciar'); cmd({ cmd: 'start' }); viewer && viewer.viewPrint(); } };
$('#rStop').onclick = () => cmd({ cmd: 'stop' });
window.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement && document.activeElement.tagName) && document.activeElement.id !== 'rVel' || $('#repro').hidden || $('#dlg').open || e.ctrlKey || e.metaKey) return;
  if (e.key === ' ') { e.preventDefault(); $('#rPlay').click(); } else if (e.key === '+') pasoVel(1); else if (e.key === '-') pasoVel(-1);
});
function pintarRepro(s, sim) {
  const hay = sim && control && program && program.stats; $('#repro').hidden = !hay; if (!hay) return;
  const act = s.status === 'RUN' || s.status === 'HOLD', tot = program.stats.tTot, t = act ? Math.min(tot, s.tProg || 0) : 0, k = s.timeScale || 1, run = s.status === 'RUN';
  if (Date.now() - velPend > 3000) pintarVel(k);
  $('#rPlay').innerHTML = run ? '<i class="ic pausa"></i>' : '<i class="ic play"></i>'; $('#rPlay').title = run ? 'Pausar (espacio)' : s.status === 'HOLD' ? 'Continuar (espacio)' : 'Imprimir en simulación (espacio)'; $('#rStop').disabled = !act;
  $('#rBar').style.width = (tot ? 100 * t / tot : 0) + '%'; $('#rCapa').textContent = act ? `Capa ${s.layer || 0} de ${program.stats.layers}` : `${program.stats.layers} capas`;
  $('#rT').textContent = act ? `${hms(t)} de ${hms(tot)} - faltan ${hms((tot - t) / k)}` : `Proceso: ${hms(tot)}` + (k > 1 ? ` - a ×${k}: ${hms(tot / k)}` : '');
}
$('#estop').onclick = () => cmd({ cmd: 'estop' });
$('#setp').onclick = () => { cmd({ cmd: 'set', V: +$('#sv').value, wfs: +$('#sw').value }); toast('Consignas enviadas'); };
$('#kreset').onclick = () => send({ t: 'resetKpi' });

// ---------- Formularios ----------
function buildForm(fields, box, pre, onChange) {
  fields.forEach(([k, n, d]) => {
    const l = el('label'); l.append(n); let i;
    if (Array.isArray(d)) { i = el('select'); d.forEach(o => i.append(el('option', { textContent: o }))); }
    else if (typeof d === 'boolean') i = el('input', { type: 'checkbox', checked: d });
    else i = el('input', { type: 'number', value: d, step: 'any' });
    i.id = pre + k; if (onChange) i.onchange = onChange; l.append(i); box.append(l);
  });
}
const readForm = (fields, pre) => Object.fromEntries(fields.map(([k, , d]) => { const i = $('#' + pre + k); return [k, typeof d === 'boolean' ? i.checked : Array.isArray(d) ? i.value : +i.value]; }));
const CAM = [['forma', 'Geometría', ['muro', 'rectangulo', 'cilindro', 'filete']], ['orient', 'Dirección del muro', ['Y', 'X']], ['L', 'Largo [mm]', 150], ['W', 'Ancho [mm]', 60], ['D', 'Diámetro [mm]', 80],
  ['capas', 'Capas', 10], ['hCapa', 'Altura de capa [mm]', 2], ['z0', 'Z 1.ª capa [mm]', 4], ['cordones', 'Cordones por capa', 1], ['paso', 'Paso lateral [mm]', 5],
  ['x0', 'Centro X [mm]', 0], ['y0', 'Centro Y [mm]', 0], ['vSold', 'Avance soldadura [mm/min]', 240], ['zSeguro', 'Retiro en Z [mm]', 15], ['V', 'Voltaje [V]', 18], ['wfs', 'Alambre [m/min]', 4],
  ['tInicio', 'Espera al encender [s]', 0.3], ['tCrater', 'Llenado de cráter [s]', 0.3], ['retroceso', 'Retroceso final [mm]', 1], ['tEspera', 'Espera entre capas [s]', 45],
  ['espPlaca', 'Filete: espesor de la placa [mm]', 6], ['altoPlaca', 'Filete: alto de la placa [mm]', 60], ['angFilete', 'Filete: inclinación [°]', 45], ['zigzag', 'Alternar sentido por capa', true], ['rotarInicio', 'Rotar el punto de inicio', true]];
buildForm(CAM, $('#camform'), 'c_');
const camVer = () => { const v = $('#c_forma').value, s = (k, on) => { $('#c_' + k).parentElement.hidden = !on; }, fi = v === 'filete'; s('orient', v === 'muro'); s('L', v !== 'cilindro'); s('W', v === 'rectangulo'); s('D', v === 'cilindro'); for (const k of ['espPlaca', 'altoPlaca', 'angFilete']) s(k, fi); for (const k of ['capas', 'hCapa', 'cordones', 'paso', 'retroceso', 'zigzag', 'rotarInicio', 'zSeguro']) s(k, !fi); };
$('#c_forma').onchange = camVer; camVer();
$('#camgen').onclick = () => send({ t: 'cam', params: readForm(CAM, 'c_') });
const STLF = [['hCapa', 'Altura de capa [mm]', 2], ['z0', 'Z 1.ª capa [mm]', 4], ['ancho', 'Ancho de cordón [mm]', 6], ['perimetros', 'Perímetros', 1],
  ['relleno', 'Relleno lineal', false], ['solape', 'Solape (0–0,6)', 0.3], ['anguloRelleno', 'Ángulo de relleno [°]', 0], ['compensacion', 'Cordón respecto al borde', ['interior', 'centrado']],
  ['vSold', 'Avance soldadura [mm/min]', 240], ['V', 'Voltaje [V]', 18], ['wfs', 'Alambre [m/min]', 4], ['tInicio', 'Espera al encender [s]', 0.3],
  ['retroceso', 'Retroceso final [mm]', 1], ['tEspera', 'Espera entre capas [s]', 45], ['esperaIsla', 'Espera entre trayectorias [s]', 0], ['zEspera', 'Z de espera [mm]', 90],
  ['zSalto', 'Salto entre trayectorias [mm]', 10], ['inclinar', 'Inclinar la pistola con la pared (muñeca)', true], ['voladizoMax', 'Voladizo admisible [°]', 30], ['zigzag', 'Alternar sentido por capa', true], ['rotarInicio', 'Rotar el punto de inicio', true]];
buildForm(STLF, $('#stlform'), 's_', () => stl && showStlGhost());
const POSF = [['pct', 'Escala [%]', 100], ['mm', 'Lado mayor [mm]', 0], ['rotX', 'Giro en X [°]', 0], ['rotY', 'Giro en Y [°]', 0], ['rotZ', 'Giro en Z [°]', 0]];
buildForm(POSF, $('#posform'), 'p_', () => stl && showStlGhost());
$('#p_mm').onchange = () => { if (!stl) return; const v = +$('#p_mm').value; if (v > 0) $('#p_pct').value = +(100 * v / Math.max(...stl.base)).toFixed(3); showStlGhost(); };
const leerPieza = () => { const p = readForm(POSF, 'p_'); return { ...readForm(STLF, 's_'), escala: p.pct / 100, rotX: p.rotX, rotY: p.rotY, rotZ: p.rotZ }; };
function ponerPieza(q) {
  for (const [k, v] of Object.entries(q || {})) { const i = $('#s_' + k) || $('#p_' + k); if (i) i.type === 'checkbox' ? (i.checked = !!v) : (i.value = v); }
  if (q && q.escala) $('#p_pct').value = +(q.escala * 100).toFixed(4);
}

// ---------- Archivos ----------
const pick = (accept, fn) => { const i = $('#fileAny'); i.accept = accept; i.onchange = () => { const fl = i.files[0]; i.value = ''; if (fl) fn(fl); }; i.click(); };
const MALLAS = ['stl', '3mf', 'obj', 'amf', 'step', 'stp'];
const routeFile = intento(async fl => {
  const ext = fl.name.split('.').pop().toLowerCase();
  if (ext === 'dtwaam') return abrirProyecto(fl); if (ext === 'zip') return verificarPaquete(fl);
  showTab('Preparar');
  if (MALLAS.includes(ext)) await subirPieza(fl.name, fl);
  else if (ext === 'py') { $('#pyedit').value = await fl.text(); $('#pyedit').dataset.name = fl.name; showSrc('Python'); }
  else if (['tap', 'nc', 'gcode', 'ngc', 'txt'].includes(ext)) { $('#gedit').value = await fl.text(); $('#gedit').dataset.name = fl.name; showSrc('G-code'); send({ t: 'loadProgram', gcode: $('#gedit').value, name: fl.name }); }
  else toast('Formato no admitido');
});
const download = (text, name) => { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name }); a.click(); };
$('#gOpen').onclick = () => pick('.tap,.nc,.gcode,.ngc,.txt', routeFile);
$('#gShow').onclick = () => send({ t: 'loadProgram', gcode: $('#gedit').value, name: $('#gedit').dataset.name || 'programa.tap' });
$('#gSave').onclick = () => download($('#gedit').value, (program && program.name) || 'programa.tap');
$('#pyOpen').onclick = () => pick('.py,.txt', routeFile);
$('#pySave').onclick = () => download($('#pyedit').value, $('#pyedit').dataset.name || 'programa.py');
const pyFin = m => {
  $('#pyRun').disabled = false; $('#pyRun').textContent = 'Ejecutar y visualizar'; const o = $('#pyout'); o.hidden = false; o.className = m.ok && m.moves !== 0 ? '' : 'err';
  o.textContent = `${m.engine} - ${(m.ms / 1000).toFixed(2)} s - ${m.lines} líneas impresas${m.stderr ? '\n\n' + m.stderr.trim() : ''}${m.ok && m.moves === 0 ? '\n\nEl script no imprimió movimientos G0/G1.' : ''}`;
};
let hiloPy = null;
/** Ejecuta el script en el intérprete aislado. El tiempo límite corre desde que el intérprete está listo. */
const correrPy = code => new Promise(si => {
  const t0 = performance.now(), nuevo = !hiloPy; hiloPy = hiloPy || new Worker('/py/hilo.js', { type: 'module' }); const w = hiloPy; let tm;
  const fin = r => { clearTimeout(tm); w.onmessage = w.onerror = null; si({ engine: `Python integrado${r.version ? ' ' + r.version : ''}`, ms: performance.now() - t0, stdout: '', stderr: '', ...r }); };
  const corte = (ms, msg) => { clearTimeout(tm); tm = setTimeout(() => { w.terminate(); hiloPy = null; fin({ ok: false, stderr: msg }); }, ms); };
  corte(nuevo ? 60000 : 5000, 'El intérprete no respondió');
  w.onmessage = e => { if (e.data.listo) return corte(30000, 'Ejecución detenida: tiempo límite de 30 s agotado'); fin(e.data); };
  w.onerror = e => { hiloPy = null; fin({ ok: false, stderr: 'No se pudo iniciar el intérprete: ' + (e.message || '') }); };
  w.postMessage({ code });
});
$('#pyRun').onclick = async () => {
  const code = $('#pyedit').value, name = $('#pyedit').dataset.name || 'programa.py'; $('#pyRun').disabled = true; $('#pyRun').textContent = 'Ejecutando…'; const o = $('#pyout'); o.hidden = false; o.className = ''; o.textContent = 'Ejecutando el script…';
  if ($('#pyEngine').value === 'system') return send({ t: 'py', code, name });
  const r = await correrPy(code), mov = (r.stdout.match(/^\s*G0?[01]\b/gm) || []).length; pyFin({ ...r, lines: r.stdout ? r.stdout.split('\n').length : 0, moves: r.ok ? mov : null });
  if (r.ok && mov) send({ t: 'loadProgram', gcode: r.stdout, name: name.replace(/\.py$/i, '') + '.tap', source: 'python' });
};

$('#pyedit').value = `# Escriba aquí su programa. Todo lo que se imprime es G-code (coordenadas de pieza, mm).
from waam import *

inicio(avance=240, voltaje=18, alambre=4)
for n in range(8):
    capa(n + 1)
    trayectoria([(-60, 0), (60, 0)] if n % 2 == 0 else [(60, 0), (-60, 0)], z=4 + 2 * n)
    rapido(z=4 + 2 * n + 40)
    esperar(45)
fin()
`;
for (const t of ['#gedit', '#pyedit']) $(t).addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const a = e.target, s = a.selectionStart; a.setRangeText('    ', s, a.selectionEnd, 'end'); } });

// ---------- Pieza 3D ----------
async function recibirPieza(m, params) {
  const tri = new Float32Array(await (await api('malla.bin')).arrayBuffer()), i = m.informe; stl = { name: m.name, tri, base: Colocar.colocar(tri, {}).size, informe: i };
  ponerPieza({ pct: 100, rotX: 0, rotY: 0, rotZ: 0, ...params }); showSrc('Pieza 3D');
  $('#stlName').textContent = m.name; for (const b of ['#stlSlice', '#oriAuto', '#oriCara', '#ajVol']) $(b).disabled = false;
  const arreglos = [[i.huecosCerrados, 'hueco cerrado', 'huecos cerrados'], [i.invertidos, 'cara con la normal corregida', 'caras con la normal corregida'], [i.degenerados, 'cara degenerada quitada', 'caras degeneradas quitadas'], [i.repetidos, 'cara repetida quitada', 'caras repetidas quitadas']].filter(a => a[0]).map(([n, u, p]) => `${n} ${n === 1 ? u : p}`);
  $('#malla').innerHTML = [['Triángulos', i.triangulos], ['Cuerpos', i.cuerpos], ['Volumen', f(i.volumenCm3, 1) + ' cm³'], ['Superficie', f(i.areaCm2, 0) + ' cm²'], ['Malla', i.cerrada && !i.noMultiples ? 'cerrada' : 'con defectos'], ['Reparación', arreglos.join(', ') || 'no hizo falta']].map(([a, b]) => `<span>${a}</span><b>${esc(b)}</b>`).join('');
  const N = (m.notas || []).map(t => ['info', t]); if (i.abiertas) N.unshift(['warn', `Quedan ${i.abiertas} aristas abiertas: revise el laminado capa por capa.`]); if (i.noMultiples) N.unshift(['warn', `${i.noMultiples} aristas compartidas por más de dos caras (geometría no múltiple). Corríjala en el CAD si el laminado se ve mal.`]);
  $('#mallaNotas').innerHTML = N.map(([s, t]) => `<div class="nota ${s}">${esc(t)}</div>`).join('');
  showStlGhost();
}
async function subirPieza(nombre, blob, params) { $('#stlName').textContent = `Leyendo ${nombre}…`; showSrc('Pieza 3D'); try { await recibirPieza(await api('malla?nombre=' + encodeURIComponent(nombre), blob), params); } catch (e) { $('#stlName').textContent = 'No se pudo abrir: ' + e.message; throw e; } }
function showStlGhost() {
  if (!stl) return; const p = leerPieza(), pl = Colocar.colocar(stl.tri, p); stl.placed = pl; $('#p_mm').value = f(Math.max(...stl.base) * p.escala, 1);
  $('#stlInfo').textContent = `Tamaño: ${pl.size.map(v => f(v, 1)).join(' × ')} mm - ≈ ${Math.max(1, Math.round(pl.size[2] / p.hCapa))} capas de ${p.hCapa} mm`;
  stl.sinLaminar = true; renderPiece();
}
$('#stlOpen').onclick = () => pick(MALLAS.map(e => '.' + e).join(), routeFile);
$('#stlShow').onchange = renderPiece;
$('#oriAuto').onclick = () => send({ t: 'orientar', lim: +$('#s_voladizoMax').value }); $('#oriCara').onclick = () => send({ t: 'orientar', modo: 'cara', lim: +$('#s_voladizoMax').value });
$('#ajVol').onclick = () => send({ t: 'ajustar', params: leerPieza(), holgura: +$('#holgura').value, reducir: $('#ajRed').checked });
$('#stlSlice').onclick = () => { if (!stl) return; stl.sinLaminar = false; $('#stlSlice').disabled = true; $('#stlSlice').textContent = 'Laminando…'; send({ t: 'slice', params: leerPieza() }); };

// ---------- Proyectos y paquetes ----------
$('#pjSave').onclick = intento(async () => {
  if (!stl && !(program && program.stats)) throw new Error('No hay nada que guardar: cargue una pieza o un programa');
  const r = await dialogo('Guardar proyecto', '<label class="cam">Nombre <input id="pjN" type="text" required maxlength="60"></label><label class="cam">Contraseña (opcional, mínimo 10 caracteres) <input id="pjC" type="password" autocomplete="new-password"></label><p class="note">Con contraseña el archivo queda cifrado (AES-256). Si la olvida, no se puede recuperar.</p>', [['Cancelar', null], ['Guardar', 1, 'pri']]);
  if (r) await bajar(await api('proyecto/guardar', JSON.stringify({ nombre: $('#pjN').value, clave: $('#pjC').value, params: stl ? leerPieza() : null })));
});
$('#pjOpen').onclick = () => pick('.dtwaam', routeFile);
async function abrirProyecto(fl, clave = '') {
  const r = await api('proyecto/abrir', fl, { 'X-Clave': encodeURIComponent(clave) });
  if (r.pideClave) { const ok = await dialogo('Proyecto cifrado', '<label class="cam">Contraseña <input id="pjC" type="password" required autocomplete="off"></label>', [['Cancelar', null], ['Abrir', 1, 'pri']]); return ok ? abrirProyecto(fl, $('#pjC').value) : null; }
  showTab('Preparar'); if (r.malla) await recibirPieza(r.malla, r.params); else showSrc('G-code'); wantFit = true; toast('Proyecto abierto');
}
$('#exp').onclick = intento(async () => { const r = await api('exportar', ''); await bajar(r); toast('Paquete exportado - SHA-256 ' + r.headers.get('x-sha256').slice(0, 16) + '…', 4000); });
$('#ver').onclick = () => pick('.zip', fl => intento(verificarPaquete)(fl));
async function verificarPaquete(fl) {
  const r = await api('verificar', fl), bien = r.integro && r.firma;
  const h = `<div class="lint ${bien ? 'okk' : 'error'}"><i></i><b>${!r.integro ? 'El programa fue modificado después de exportarse. No lo use.' : !r.firma ? 'El manifiesto fue modificado: la firma no corresponde. No lo use.' : 'El programa y sus parámetros están tal como se exportaron.'}</b></div><div class="kv">${[['Programa', r.nombre], ['Fecha', r.fecha], ['Aplicación', r.aplicacion], ['Firmado por', r.propia ? 'este equipo' : 'otro equipo - ' + r.huella], ['SHA-256', r.sha256.slice(0, 32) + '…']].map(([a, b]) => `<span>${a}</span><b>${esc(b)}</b>`).join('')}</div>${bien && !r.propia ? '<p class="note">La firma prueba que nadie lo alteró, no quién lo hizo: confirme la huella con su autor.</p>' : ''}`;
  if (await dialogo('Verificación del paquete', h, bien ? [['Cerrar', null], ['Cargar programa', 1, 'pri']] : [['Cerrar', null, 'pri']])) { await api('verificar?cargar=1', fl); showTab('Preparar'); showSrc('G-code'); }
}

// ---------- Ejemplos ----------
fetch('ejemplos/index.json').then(r => r.json()).then(list => list.forEach(ex => {
  const d = el('div', { className: 'ex' }, `<b><span class="tag ${ex.tipo}">${ex.tipo === 'gcode' ? 'G-code' : ex.tipo === 'python' ? 'Python' : 'Pieza 3D'}</span>${esc(ex.nombre)}</b><small>${esc(ex.desc)}</small>`);
  const b = el('button', { textContent: 'Cargar', className: 'pri' }); d.append(b);
  b.onclick = async () => {
    showTab('Preparar'); const r = await fetch('ejemplos/' + ex.archivo);
    if (ex.tipo === 'stl') { await subirPieza(ex.archivo, await r.blob(), ex.params); $('#stlSlice').click(); }
    else if (ex.tipo === 'python') { $('#pyedit').value = await r.text(); $('#pyedit').dataset.name = ex.archivo; showSrc('Python'); $('#pyRun').click(); }
    else { $('#gedit').value = await r.text(); $('#gedit').dataset.name = ex.archivo; send({ t: 'loadProgram', gcode: $('#gedit').value, name: ex.archivo }); }
  };
  $('#exlist').append(d);
}));

// ---------- Pieza, capas y diagnóstico ----------
const offset = () => (cfg && cfg.workOffset) || { x: 0, y: 0, z: 0 };
const showOffset = () => { const o = offset(); $('#ox').value = o.x; $('#oy').value = o.y; $('#oz').value = o.z; };
$('#oApply').onclick = () => send({ t: 'offset', x: +$('#ox').value, y: +$('#oy').value, z: +$('#oz').value });
$('#oCenter').onclick = () => { const a = cfg.machine.axes; send({ t: 'offset', x: (a.x.min + a.x.max) / 2, y: (a.y.min + a.y.max) / 2, z: +$('#oz').value }); };
function renderPiece() {
  if (!viewer || !cfg) return; const fromStl = program && program.source === 'stl';
  const nueva = stl && stl.placed && stl.sinLaminar && $('#srcSeg .sel').dataset.s === 'Pieza 3D';
  const bbox = !nueva && program && program.stats && program.stats.bbox ? program.stats.bbox : (stl && stl.placed ? { min: [-stl.placed.size[0] / 2, -stl.placed.size[1] / 2, 0], max: [stl.placed.size[0] / 2, stl.placed.size[1] / 2, stl.placed.size[2]] } : null);
  const showStl = stl && stl.placed && $('#stlShow').checked && (fromStl || !program || !program.path || !program.path.length || $('#srcSeg .sel').dataset.s === 'Pieza 3D');
  viewer.setPiece({ offset: offset(), bbox, stl: showStl ? stl.placed.tri : null });
  const o = offset(), a = cfg.machine.axes, rows = [];
  if (bbox) {
    const m = [0, 1, 2].map(i => [bbox.min[i] + o['xyz'[i]], bbox.max[i] + o['xyz'[i]]]), okAx = m.map((r, i) => r[0] >= a['xyz'[i]].min - 1e-6 && r[1] <= a['xyz'[i]].max + 1e-6);
    rows.push(['Tamaño de la pieza', bbox.max.map((v, i) => f(v - bbox.min[i], 1)).join(' × ') + ' mm']);
    'XYZ'.split('').forEach((A, i) => rows.push([`${A} en máquina`, `${f(m[i][0], 1)} … ${f(m[i][1], 1)} mm ${okAx[i] ? '' : '⚠ fuera'}`]));
    rows.push(['Dentro del volumen útil', okAx.every(Boolean) ? 'sí' : 'no']);
  }
  rows.push(['Volumen útil', `${a.x.max - a.x.min} × ${a.y.max - a.y.min} × ${a.z.max - a.z.min} mm`]);
  $('#pieceInfo').innerHTML = rows.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
}
const layerView = () => { const n = +$('#layer').value; viewer && viewer.setLayerView({ upTo: n, only: $('#onlyLayer').checked, travel: $('#showTravel').checked }); $('#layerLbl').textContent = program && program.stats ? `${n} / ${program.stats.layers}${layerZ[n] != null ? ' - Z' + f(layerZ[n], 1) : ''}` : '--'; };
for (const i of ['#layer', '#onlyLayer', '#showTravel']) $(i).oninput = layerView;
$('#fitPiece').onclick = () => viewer && viewer.fitPiece();
function gotoLine(n) {
  if (!n || !program) return; showSrc('G-code'); const t = $('#gedit'); if (t.value !== program.gcode) t.value = program.gcode;
  const lines = t.value.split('\n'), a = lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0); t.focus(); t.setSelectionRange(a, a + (lines[n - 1] || '').length);
  t.scrollTop = Math.max(0, (n - 6) * parseFloat(getComputedStyle(t).lineHeight));
}
function setProgram(p) {
  program = p; $('#prog').textContent = p && p.name ? p.name : 'Sin programa';
  if (!p || !p.stats) { $('#lstats').innerHTML = ''; $('#lint').innerHTML = ''; $('#legend').hidden = true; $('#sha').textContent = '--'; drawTermo(); renderPiece(); return; }
  if (p.gcode != null && document.activeElement !== $('#gedit')) { $('#gedit').value = p.gcode; $('#gedit').dataset.name = p.name; }
  const st = p.stats, o = p.offset || offset(); layerZ = {};
  for (const s of p.path) if (s[3] && !s[6] && s[2] != null) layerZ[s[5]] = Math.min(layerZ[s[5]] ?? Infinity, s[2] - o.z);
  $('#layer').max = Math.max(1, st.layers); $('#layer').value = Math.max(1, st.layers);
  $('#lstats').innerHTML = [['Origen', { gcode: 'G-code', python: 'Python', stl: 'Pieza 3D laminada', cam: 'Paramétrico' }[p.source] || p.source], ['Capas', st.layers], ['Encendidos de arco', st.nArc], ['Longitud de cordón', st.lArc + ' mm'],
    ['Recorrido total', st.lTot + ' mm'], ['Limpiezas con grata', st.nLimp || 0], ['Tiempo de arco', hms(st.tArc)], ['Esperas programadas', hms(st.tDwell)], ['Tiempo total estimado', hms(st.tTot)], ['Alambre', f(p.termica && p.termica.alambreM, 1) + ' m'], ['Material depositado (estimado)', f(st.masaKg, 3) + ' kg'], ['Energía de arco', f(p.termica && p.termica.energiaMJ, 2) + ' MJ'], ['Gas', f(p.termica && p.termica.gasL, 0) + ' L']]
    .concat(p.extra && p.extra.info ? [['Trayectorias', p.extra.info.trayectorias]] : []).map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
  $('#sha').textContent = p.sha256 || '--'; drawTermo();
  const L = $('#lint'); L.innerHTML = '';
  if (!p.lint.length) L.append(el('div', { className: 'lint okk' }, '<i>OK</i><b>Sin errores ni advertencias: arco apagado en los desplazamientos y esperas, sin choques y dentro del recorrido.</b>'));
  for (const l of p.lint) { const d = el('div', { className: 'lint ' + l.sev, title: l.line ? 'Ir a la línea en el editor' : '' }, `<i>${l.line ? 'línea ' + l.line : ''}</i><b>${esc(l.msg)}</b>`); d.onclick = () => gotoLine(l.line); L.append(d); }
  const ne = p.lint.filter(l => l.sev === 'error').length; document.querySelector('nav button[data-tab=Preparar]').innerHTML = 'Preparar' + (ne ? ` <span style="color:var(--al)">●</span>` : '');
  $('#legend').hidden = false;
  if (viewer) { viewer.setProgram(p); layerView(); }
  renderPiece();
  if (wantFit && viewer) { wantFit = false; viewer.viewPrint(); }
  renderEfector();
}

// ---------- Conexiones ----------
function renderConns() {
  if (!cfg) return; const act = cfg.activeConnection; selConn = selConn || act; const L = S && S.link || {};
  $('#conns').innerHTML = ''; cfg.connections.forEach(c => {
    const on = c.id === act, st = on ? (c.driver === 'sim' ? 'ok' : L.state === 'connected' ? 'ok' : 'try') : '';
    const d = el('div', { className: 'conn' + (c.id === selConn ? ' sel' : '') }, `<i class="s ${st}"></i><span>${esc(c.name)}</span><small>${on ? (c.driver === 'sim' ? 'activa' : L.state === 'connected' ? `${esc(L.endpoint.name)} - ${f(L.latency, 1)} ms` : 'conectando…') : c.driver}</small>`);
    d.onclick = () => { selConn = c.id; renderConns(); renderDet(); }; $('#conns').append(d);
  });
}
function renderDet() {
  const c = cfg.connections.find(x => x.id === selConn), D = $('#conndet'); if (!c) return; D.innerHTML = '';
  const act = el('button', { className: 'pri', textContent: cfg.activeConnection === c.id ? 'Reconectar' : 'Usar esta conexión' });
  act.onclick = () => { if (save()) send({ t: 'connect', id: c.id }); };
  if (c.driver === 'sim') { D.append(el('p', { className: 'note', textContent: 'El gemelo ejecuta su propio modelo de la máquina. Útil para preparar programas y capacitar sin ocupar el equipo.' }), act); return; }
  const tb = el('table', {}, '<tr><th>Enlace (por prioridad)</th><th>Dirección</th><th>Puerto</th><th></th></tr>');
  c.endpoints.forEach((e, i) => { const r = el('tr', {}, `<td><input data-k="name" value="${esc(e.name)}"></td><td><input data-k="host" value="${esc(e.host)}"></td><td><input data-k="port" type="number" value="${e.port}" style="width:70px"></td><td><button>Probar</button> <small class="muted">${probes[c.id + i] || ''}</small></td>`); r.dataset.i = i; r.querySelector('button').onclick = () => { const v = read(); send({ t: 'probe', id: c.id, i, host: v.endpoints[i].host, port: v.endpoints[i].port }); }; tb.append(r); });
  const ta = el('textarea', { value: JSON.stringify(c.opts || {}, null, 1), spellcheck: false }); ta.style.height = '150px';
  const read = () => ({ endpoints: [...tb.querySelectorAll('tr[data-i]')].map(r => ({ name: r.querySelector('[data-k=name]').value, host: r.querySelector('[data-k=host]').value.trim(), port: +r.querySelector('[data-k=port]').value })), opts: ta.value });
  const save = () => { const v = read(); try { c.opts = JSON.parse(v.opts); } catch { toast('Las opciones no son JSON válido'); return false; } c.endpoints = v.endpoints; send({ t: 'saveConfig', config: cfg }); return true; };
  const sv = el('button', { textContent: 'Guardar' }); sv.onclick = () => save() && toast('Configuración guardada');
  const row = el('div', { className: 'row' }); row.append(act, sv);
  D.append(el('p', { className: 'note', textContent: 'Si el primer enlace no responde, el gemelo pasa automáticamente al siguiente (por ejemplo, de cable de red a Wi-Fi) y lo registra en Eventos.' }), tb, el('p', { className: 'note', textContent: 'Opciones del protocolo (temas, nodos, registros):' }), ta, row);
}
function renderNets() { $('#nets').innerHTML = net.length ? net.map(n => `<span>${esc(n.iface)} <small>(${n.kind})</small></span><b>${n.address}</b>`).join('') : '<span>Sin interfaces de red activas</span><b></b>'; }
function renderSvc() {
  const s = cfg.server, b = cfg.broker; $('#svc').innerHTML = '';
  const add = (lbl, inp, wide) => { const l = el('label', { className: wide ? 'wide' : '' }); l.append(lbl, inp); $('#svc').append(l); return inp; };
  const r = add('Monitoreo remoto por la red local', el('input', { type: 'checkbox', checked: !!s.remote }), true), tk = add('Token para control remoto', el('input', { type: 'text', value: s.token || '', placeholder: 'vacío: los demás equipos solo observan' }), true);
  const gen = el('button', { type: 'button', textContent: 'Generar token' }); gen.onclick = () => { tk.value = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); tk.onchange(); }; $('#svc').append(gen);
  const be = add('Broker MQTT integrado', el('input', { type: 'checkbox', checked: !!b.enabled })), bp = add('Puerto', el('input', { type: 'number', value: b.port }));
  [r, tk, be, bp].forEach(i => i.onchange = () => { s.remote = r.checked; s.token = tk.value.trim(); b.enabled = be.checked; b.port = +bp.value; send({ t: 'saveConfig', config: cfg }); toast('Guardado. Se aplica al reiniciar.'); });
  $('#apiurl').textContent = s.remote ? `http://${(net[0] || {}).address || 'equipo'}:${s.port}` + (s.token ? '/?k=TOKEN' : '') : location.origin;
}

// ---------- Eventos y mantenimiento ----------
function renderEvents() { $('#events').innerHTML = events.slice(-120).reverse().map(e => `<div class="ev ${e.sev}"><time>${new Date(e.ts).toLocaleTimeString('es-CO', { hour12: false })}</time><i>${esc(e.code)}</i><b>${esc(e.msg)}</b></div>`).join(''); }
function renderMaint(m) {
  const mt = cfg.maintenance, rows = [['Husillos y guías: lubricación', (m.odoY / 1000 - m.kmLub), mt.lubricacionHusillosKm, 'km eje Y', 'kmLub'], ['Punta de contacto', m.arcoHPunta, mt.puntaContactoHorasArco, 'h de arco', 'arcoHPunta'], ['Boquilla de la pistola MIG', m.arcoHBoquilla, mt.boquillaHorasArco, 'h de arco', 'arcoHBoquilla'], ['Revisión general', m.horas, mt.revisionGeneralHoras, 'h en línea', 'horas']];
  const key = rows.map(r => Math.floor(100 * r[1] / r[2])).join() + Math.floor(m.odoX) + Math.floor(m.odoY) + Math.floor(m.odoZ) + Math.floor(m.arcoH * 60);
  if (renderMaint.k === key) return; renderMaint.k = key; const M = $('#maint'); M.innerHTML = '';
  rows.forEach(([n, v, lim, u, k]) => { const p = Math.min(1, v / lim), d = el('div', { className: 'mt' }, `<div class="row"><span>${n}</span><b>${f(v, 2)} / ${lim} ${u}</b></div><div class="bar ${p >= 1 ? 'warn' : ''}"><i style="width:${p * 100}%"></i></div>`); const b = el('button', { textContent: 'Registrar mantenimiento' }); b.onclick = () => send({ t: 'maintReset', key: k }); d.append(b); M.append(d); });
  M.append(el('div', { className: 'kv' }, [['Recorrido eje X', f(m.odoX, 1) + ' m'], ['Recorrido eje Y', f(m.odoY, 1) + ' m'], ['Recorrido eje Z', f(m.odoZ, 1) + ' m'], ['Horas de arco acumuladas', f(m.arcoH, 2) + ' h']].map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('')));
}

// ---------- Tendencias ----------
function drawTrend() {
  const c = $('#trend'); if (!c || c.offsetParent === null) return; const g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H);
  const rows = [['V', 'Voltaje [V]', 1], ['I', 'Corriente [A]', 0], ['temp', 'Temperatura [°C]  (línea tenue: modelo del gemelo)', 0, 'tModel'], ['v', 'Velocidad [mm/min]', 0]], rh = H / rows.length;
  const cAcc = css('--acc'), cM = css('--m'), cB = css('--b'), cHi = css('--hi'), cArc = css('--arc');
  g.font = '20px ui-monospace, Consolas, monospace';
  rows.forEach(([k, name, dec, k2], r) => {
    const y0 = r * rh, vals = hist.map(h => h[k]).concat(k2 ? hist.map(h => h[k2]) : []).filter(v => v != null && isFinite(v)); let lo = Math.min(...vals, 0), hi = Math.max(...vals, 1); hi += (hi - lo) * 0.12;
    g.strokeStyle = cB; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y0 + rh - 0.5); g.lineTo(W, y0 + rh - 0.5); g.stroke();
    const line = (key, color, lw) => { g.strokeStyle = color; g.lineWidth = lw; g.beginPath(); let pen = false; hist.forEach((h, i) => { const v = h[key]; if (v == null) { pen = false; return; } const x = W - (hist.length - 1 - i) * (W / 600), y = y0 + rh - 8 - (v - lo) / (hi - lo) * (rh - 44); pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; }); g.stroke(); };
    if (k2) line(k2, cM, 1.5); line(k, k === 'temp' ? cArc : cAcc, 2);
    g.fillStyle = cM; g.fillText(name, 10, y0 + 26); const cur = hist.length ? hist[hist.length - 1][k] : null; g.fillStyle = cHi; g.textAlign = 'right'; g.fillText(f(cur, dec), W - 10, y0 + 26); g.textAlign = 'left';
  });
}

// ---------- Estado en vivo ----------
function onState(s) {
  S = s; const L = s.link || {}, sim = s.source === 'sim';
  for (const a of ['x', 'y', 'z']) $('#d_' + a).textContent = f(s.pos[a], 2); for (const a of ['b', 'c']) $('#d_' + a).textContent = f(s.pos[a], 1);
  const o = offset(); $('#d_sub').textContent = `${s.homed ? 'Referenciado' : 'Sin referenciar'} - línea ${s.line || 0} - capa ${s.layer || 0}\npieza X${f(s.pos.x - o.x, 1)} Y${f(s.pos.y - o.y, 1)} Z${f(s.pos.z - o.z, 1)}\ngrata ${s.pos.u > 89 ? 'guardada a 90°' : `U${f(s.pos.u, 0)}° V${f(s.pos.v, 0)}°`}`;
  const src = $('#src'); src.className = 'pill ' + (sim ? 'sim' : L.state === 'connected' ? 'on' : 'warn');
  src.textContent = sim ? 'SIMULACIÓN' : L.state === 'connected' ? `EN LÍNEA - ${L.endpoint.name}${L.local && ['Wi-Fi', 'Ethernet'].includes(L.local.kind) && L.local.kind !== L.endpoint.name ? ' - interfaz ' + L.local.kind : ''} - ${f(L.latency, 1)} ms` : `CONECTANDO - ${L.endpoint ? L.endpoint.name : ''}`;
  const st = $('#status'); st.textContent = (ST[s.status] || String(s.status).slice(0, 20)) + (s.arc ? ' - ARCO' : s.grata ? ' - LIMPIANDO' : ''); st.className = 'pill ' + (s.status === 'RUN' ? 'run' : s.status === 'ESTOP' || s.status === 'ALARM' ? 'alarm' : s.status === 'HOLD' ? 'warn' : '');
  const vals = { V: s.V, I: s.I, wfs: s.wfs, gas: s.gas, temp: s.temp ?? s.tModel, hi: s.d.hi, v: s.d.v * 60, desv: s.d.desv }, lim = cfg.process.limits;
  TILES.forEach(([k, , , n]) => { const t = $('#t_' + k); t.querySelector('span').textContent = f(vals[k], n); t.classList.toggle('hot', s.arc && ['V', 'I', 'wfs', 'hi'].includes(k)); });
  $('#t_temp').classList.toggle('bad', vals.temp > lim.tempMax); $('#t_desv').classList.toggle('bad', vals.desv > lim.desvMax);
  const hard = s.alarms.filter(a => a.sev !== 'info'), ac = $('#alarmCount'); ac.hidden = !s.alarms.length; ac.textContent = s.alarms.length + (s.alarms.length === 1 ? ' aviso activo' : ' avisos activos'); ac.className = 'pill ' + (hard.some(a => a.sev === 'alarm') ? 'alarm' : hard.length ? 'warn' : 'ghost');
  const ak = s.alarms.map(a => a.code).join(); if (onState.ak !== ak) { onState.ak = ak; $('#alarms').innerHTML = s.alarms.length ? s.alarms.map(a => `<div class="ev ${a.sev}"><time></time><i>${a.code}</i><b>${esc(a.msg)}</b></div>`).join('') : '<p class="note">Sin alarmas activas.</p>'; }
  const bn = $('#banner'); bn.hidden = !(s.hasta != null || (s.d.espera > 1 && !s.arc && !s.grata)); if (!bn.hidden) bn.textContent = s.hasta != null ? `Enfriando hasta ${f(s.hasta, 0)} °C para limpiar con la grata: ahora ${f(s.temp ?? s.tModel, 0)} °C` : `Temperatura sobre la de entre pasadas (${lim.tempInterpass} °C): espera estimada ${hms(s.d.espera)}`;
  if (program && program.stats) {
    const tot = program.gcode ? program.gcode.split('\n').length : 1, p = s.status === 'RUN' || s.status === 'HOLD' ? Math.min(1, (s.line || 0) / tot) : 0; $('#pbar').style.width = p * 100 + '%';
    $('#pinfo').innerHTML = [['Archivo', esc(program.name)], ['Capa', `${s.layer || 0} / ${program.stats.layers}`], ['Línea', `${s.line || 0} / ${tot}`], ['Tiempo total estimado', hms(program.stats.tTot)], ['Modo de envío', sim ? 'simulación' : s.stream ? 'punto a punto (PLC)' : 'según controlador']].map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
  } else $('#pinfo').innerHTML = '<span>Sin programa cargado. Use la pestaña Preparar.</span><b></b>';
  $('#opnote').textContent = sim ? '' : 'Los movimientos se validan contra los límites de software del gemelo antes de enviarse al controlador.';
  if (document.activeElement !== $('#sv') && document.activeElement !== $('#sw') && s.set && !onState.setInit) { $('#sv').value = s.set.V; $('#sw').value = s.set.wfs; onState.setInit = true; }
  const k = s.kpi; $('#kpis').innerHTML = [['Tiempo en línea', hms(k.tCon)], ['Tiempo en ejecución', hms(k.tRun)], ['Tiempo de arco', hms(k.tArc)], ['Disponibilidad (ejecución / en línea)', f(k.disponibilidad * 100, 0) + ' %'], ['Factor de arco (arco / ejecución)', f(k.factorArco * 100, 0) + ' %'], ['Alambre consumido', f(k.alambreM, 2) + ' m'], ['Material depositado', f(k.masaKg * 1000, 0) + ' g'], ['Tasa de deposición', f(s.d.tasa, 2) + ' kg/h'], ['Energía de arco', f(k.energiaKWh, 3) + ' kWh'], ['Potencia de arco', f(s.d.P / 1000, 2) + ' kW'], ['Dispersión de corriente (σ)', f(s.d.sigmaI, 1) + ' A'], ['Temperatura estimada por el modelo', f(s.tModel, 0) + ' °C'], ['Programas ejecutados', k.piezas]].map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
  renderMaint(s.maint);
  const lk = (L.state || '') + (L.endpoint ? L.endpoint.name : '') + Math.round(L.latency || 0) + cfg.activeConnection; if (onState.lk !== lk) { onState.lk = lk; renderConns(); }
  if (viewer) { viewer.goTo(s.pos); viewer.setArc(s.arc); viewer.setGrata(s.grata); viewer.setStatus(s.status); if (s.status === 'RUN') viewer.setPrinting(true); }
  pintarRepro(s, sim);
  if (s.ts - lastHist >= 200) { lastHist = s.ts; hist.push({ V: s.arc ? s.V : 0, I: s.arc ? s.I : 0, temp: s.temp, tModel: s.tModel, v: s.d.v * 60 }); if (hist.length > 600) hist.shift(); drawTrend(); }
}

// ---------- Arrastrar y soltar ----------
const view = $('#view'); let dragN = 0;
view.addEventListener('dragenter', e => { e.preventDefault(); dragN++; $('#drop').hidden = false; });
view.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#drop').hidden = true; } });
view.addEventListener('dragover', e => e.preventDefault());
view.addEventListener('drop', e => { e.preventDefault(); dragN = 0; $('#drop').hidden = true; const fl = e.dataTransfer.files[0]; if (fl) routeFile(fl); });

function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.t === 'hello') {
      cfg = m.config; events = m.events; net = m.net; control = m.rol === 'control'; document.body.classList.toggle('vista', !control); if (control) { iniciarAjustes(); if (m.malla && !stl) intento(recibirPieza)(m.malla); } $('#mname').textContent = cfg.machine.name; renderEvents(); renderConns(); renderDet(); renderNets(); renderSvc(); showOffset(); renderEfector();
      if (!viewer) {
        try { viewer = new Viewer($('#view'), $('#cube'), cfg, err => { $('#loading').hidden = !err; if (err) $('#loading').textContent = 'No se pudo cargar el modelo 3D.'; viewer.setBeads(m.beads); if (program) setProgram(program); }); }
        catch (e) { $('#loading').textContent = 'No se pudo iniciar la vista 3D. Actualice el controlador de video y active la aceleración por hardware (WebGL 2).'; throw e; }
        viewerFollowSync(); viewer.setTheme(document.documentElement.dataset.theme);
        if (store('orto') === '1') { viewer.setOrtho(true); orthoBtn.classList.add('sel'); } if (store('rueda') === '1') { viewer.invertWheel = true; wheelBtn.classList.add('sel'); }
        setTheme(document.documentElement.dataset.theme);
      } else { viewer.setConfig(cfg); viewer.setBeads(m.beads); }
      setProgram(m.program && m.program.stats ? m.program : null);
    } else if (m.t === 'state') onState(m.s);
    else if (m.t === 'event') { events.push(m.e); renderEvents(); if (m.e.sev !== 'info') toast(m.e.msg); }
    else if (m.t === 'program') { setProgram(m.p); if (cfg && m.p.offset) { cfg.workOffset = m.p.offset; showOffset(); } }
    else if (m.t === 'bead') { if (!viewer) return; if (m.b.clear) viewer.beadClear(); else if (m.b.g) viewer.cepillar(m.b.g); else if (m.b.start) viewer.beadStart(m.b.start); else viewer.beadAdd(m.b.p); }
    else if (m.t === 'config') { cfg = m.c; viewer && viewer.setConfig(cfg); renderConns(); showOffset(); renderEfector(); renderPiece(); if (control) renderAjustes(); }
    else if (m.t === 'net') { net = m.net; renderNets(); }
    else if (m.t === 'pyResult') {
      pyFin(m);
    } else if (m.t === 'sliceResult') {
      $('#stlSlice').disabled = false; $('#stlSlice').textContent = 'Laminar y visualizar';
      if (m.ok) $('#stlInfo').textContent = `Laminado: ${m.info.capas} capas, ${m.info.trayectorias} trayectorias${m.info.vacias ? `, ${m.info.vacias} capas sin sección` : ''}${m.info.inclinacion ? `, pistola inclinada hasta ${m.info.inclinacion}°` : ''} - pieza ${m.info.tamano.join(' × ')} mm`; else toast('No se pudo laminar: ' + m.error);
    }
    else if (m.t === 'orientado') { ponerPieza({ rotX: m.r.rotX, rotY: m.r.rotY, rotZ: 0 }); showStlGhost(); toast(`Voladizo: ${f(m.r.voladizo.fraccion * 100, 0)} % de la superficie - altura ${f(m.r.tamano[2], 0)} mm`, 4000); }
    else if (m.t === 'ajustado') { ponerPieza({ escala: m.escala }); showStlGhost(); toast(`Escala: ${f(m.escala * 100, 1)} %`); }
    else if (m.t === 'probe') { probes[m.id + m.i] = m.r.ok ? `${f(m.r.ms, 1)} ms${m.r.local && m.r.local.kind ? ' - interfaz ' + m.r.local.kind : ''}` : 'sin respuesta'; renderDet(); }
    else if (m.t === 'denied') toast('Este equipo solo observa. Para controlar, abra la dirección con el token.');
  };
  ws.onclose = () => { $('#src').textContent = 'SIN SERVIDOR'; $('#src').className = 'pill alarm'; setTimeout(connect, 1500); };
}

// ---------- Curva térmica por capa ----------
function drawTermo() {
  const c = $('#termo'), T = program && program.termica; c.hidden = $('#termoNota').hidden = !(T && T.capas.length > 1); if (c.hidden) return;
  const g = c.getContext('2d'), W = c.width, H = c.height, lim = cfg.process.limits.tempInterpass, q = T.capas, L = 64, B = 40, hi = Math.max(lim * 1.15, T.maxInicio * 1.1), x = i => L + (W - L - 16) * i / (q.length - 1), y = v => H - B - (H - B - 14) * v / hi;
  g.clearRect(0, 0, W, H); g.font = '19px ui-monospace, Consolas, monospace'; g.fillStyle = css('--m'); g.strokeStyle = css('--b'); g.lineWidth = 1;
  g.textAlign = 'right'; for (const v of [0, Math.round(hi / 200) * 100 || 50]) { g.beginPath(); g.moveTo(L, y(v)); g.lineTo(W - 16, y(v)); g.stroke(); g.fillText(v + '°', L - 8, y(v) + 6); }
  g.textAlign = 'left'; g.fillText('capa 1', L, H - 10); g.textAlign = 'right'; g.fillText(String(q[q.length - 1].capa), W - 16, H - 10);
  g.strokeStyle = css('--al'); g.setLineDash([8, 6]); g.beginPath(); g.moveTo(L, y(lim)); g.lineTo(W - 16, y(lim)); g.stroke(); g.setLineDash([]); g.fillText(`límite ${lim} °C`, W - 20, y(lim) - 8);
  g.strokeStyle = css('--arc'); g.lineWidth = 3; g.beginPath(); q.forEach((k, i) => i ? g.lineTo(x(i), y(k.inicio)) : g.moveTo(x(i), y(k.inicio))); g.stroke();
  $('#termoNota').textContent = `Máximo ${f(T.maxInicio, 0)} °C al iniciar una capa. Es un modelo de una sola masa, sin calibrar: sirve para comparar esperas, no para predecir la temperatura real.`;
}

// ---------- Galería ----------
let catalogo = [];
const PUBF = [['titulo', 'Título'], ['autor', 'Autor'], ['material', 'Material'], ['maquina', 'Máquina'], ['etiquetas', 'Etiquetas (separadas por coma)'], ['descripcion', 'Descripción']];
const DEC = [['derechos', 'La pieza es mía o tengo permiso para publicarla. No copia un diseño ajeno.'], ['legal', 'No es un arma ni parte de una, ni un componente sujeto a control de exportación.'], ['publico', 'Acepto que la malla y la ficha queden públicas con la licencia elegida.']];
function pintarGaleria() {
  const n = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), q = n($('#gq').value).split(/\s+/).filter(Boolean), G = $('#gal'); G.innerHTML = '';
  const l = catalogo.filter(p => { const t = n([p.titulo, p.autor, p.descripcion, p.material, p.maquina, ...p.etiquetas].join(' ')); return q.every(x => t.includes(x)); });
  if (!l.length) G.append(el('p', { className: 'note', textContent: 'Ninguna pieza coincide con la búsqueda.' }));
  for (const p of l) {
    const d = el('div', { className: 'ex pz' }, `<b>${esc(p.titulo)}</b><small>${esc(p.descripcion)}</small><small>${esc(p.autor)} - ${esc(p.material)} - ${p.tamano.map(v => f(v, 0)).join(' × ')} mm - licencia ${esc(p.licencia)}</small><small>${p.etiquetas.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</small>`), r = el('div', { className: 'row' });
    const a = el('button', { className: 'pri', textContent: 'Ver en 3D' }); a.onclick = intento(async () => { const m = await api('galeria/abrir', JSON.stringify({ id: p.id })); showTab('Preparar'); await recibirPieza(m); viewer.fitPiece(); });
    r.append(a); for (const [t, k] of [['Comentar', 'comentar'], ['Denunciar', 'denunciar']]) { const b = el('button', { textContent: t }); b.onclick = () => abrirWeb(k); r.append(b); } d.append(r); G.append(d);
  }
}
const abrirWeb = k => info && window.open(info.enlaces[k], '_blank', 'noopener');
$('#gq').oninput = pintarGaleria; $('#pubWeb').onclick = () => abrirWeb('publicar');
$('#gnet').onclick = intento(async () => { const n = catalogo.length; catalogo = await api('galeria/actualizar', ''); pintarGaleria(); toast(catalogo.length > n ? `${catalogo.length - n} piezas nuevas` : 'No hay piezas nuevas'); });
$('#pubGo').onclick = intento(async () => {
  if (!stl) throw new Error('Cargue primero la pieza en Preparar → Pieza 3D'); const o = { licencia: $('#g_licencia').value }; for (const [k] of PUBF) o[k] = $('#g_' + k).value; for (const [k] of DEC) o[k] = $('#g_' + k).checked;
  await bajar(await api('galeria/publicar', JSON.stringify(o))); toast('Archivo listo. Adjúntelo en el formulario del grupo.', 5000);
});

// ---------- Ajustes ----------
const LIMF = [['vMin', 'Voltaje mínimo [V]'], ['vMax', 'Voltaje máximo [V]'], ['wfsMin', 'Alambre mínimo [m/min]'], ['wfsMax', 'Alambre máximo [m/min]'], ['avanceMax', 'Avance máximo con arco [mm/min]'], ['iMax', 'Corriente máxima [A]'], ['tempInterpass', 'Temperatura entre pasadas [°C]'], ['tempMax', 'Temperatura máxima [°C]']];
const MUNF = [['L', 'Del eje B a la punta [mm]'], ['dz', 'Punta bajo la del soporte fijo [mm]'], ['bMax', 'Inclinación máxima B [°]'], ['cMax', 'Giro máximo C [°]'], ['vmax', 'Velocidad de giro [°/s]']], GRAF = [['dx', 'Desfase en X [mm]'], ['dy', 'Desfase en Y [mm]'], ['dz', 'Altura sobre la punta [mm]'], ['radio', 'Radio [mm]'], ['L', 'Del eje U a las cerdas [mm]'], ['vmax', 'Velocidad de giro [°/s]']];
const PISF = [['radioBoquilla', 'Radio de boquilla [mm]'], ['alturaBoquilla', 'Boquilla sobre la punta [mm]'], ['radioCuerpo', 'Radio del cuerpo [mm]'], ['alturaCuerpo', 'Cuerpo sobre la punta [mm]']];
const campo = (caja, id, txt, tipo = 'number', ancho) => { const l = el('label', { className: ancho ? 'wide' : '' }), i = el('input', { type: tipo, id, step: 'any' }); l.append(txt, i); caja.append(l); return i; };
function filaZona(z) {
  const d = el('div', { className: 'zona' }), n = el('input', { type: 'text', value: z.nombre, maxLength: 40, title: 'Nombre' }); n.dataset.k = 'n'; d.append(n);
  'XYZ'.split('').forEach((a, i) => { const l = el('label', { textContent: a }); for (const k of ['min', 'max']) { const v = el('input', { type: 'number', value: z[k][i], step: 'any', title: `${a} ${k === 'min' ? 'mínimo' : 'máximo'}` }); v.dataset.k = k + i; l.append(v); } d.append(l); });
  const b = el('button', { textContent: 'Quitar' }); b.onclick = () => d.remove(); d.append(b); $('#zonas').append(d);
}
$('#zAdd').onclick = () => filaZona({ nombre: `Zona ${document.querySelectorAll('.zona').length + 1}`, min: [0, 0, 0], max: [50, 50, 30] });
function renderAjustes() {
  for (const [k] of LIMF) $('#l_' + k).value = cfg.process.limits[k]; for (const [k] of PISF) $('#a_' + k).value = cfg.machine.antorcha[k]; for (const [k] of MUNF) $('#w_' + k).value = cfg.machine.muneca[k]; for (const [k] of GRAF) $('#r_' + k).value = cfg.machine.grata[k];
  $('#zonas').innerHTML = ''; cfg.machine.zonas.forEach(filaZona); $('#u_nombre').value = cfg.perfil.nombre; $('#u_institucion').value = cfg.perfil.institucion;
  $('#pySis').checked = cfg.python.sistema; $('#prHist').checked = cfg.privacidad.historial; $('#prDias').value = cfg.privacidad.diasHistorial;
}
function guardarAjustes() {
  for (const [k] of LIMF) cfg.process.limits[k] = +$('#l_' + k).value; for (const [k] of PISF) cfg.machine.antorcha[k] = +$('#a_' + k).value; for (const [k] of MUNF) cfg.machine.muneca[k] = +$('#w_' + k).value; for (const [k] of GRAF) cfg.machine.grata[k] = +$('#r_' + k).value;
  cfg.machine.zonas = [...document.querySelectorAll('.zona')].map(d => { const v = k => +d.querySelector(`[data-k=${k}]`).value; return { nombre: d.querySelector('[data-k=n]').value || 'Zona', min: [0, 1, 2].map(i => v('min' + i)), max: [0, 1, 2].map(i => v('max' + i)) }; });
  cfg.perfil = { nombre: $('#u_nombre').value.slice(0, 80), institucion: $('#u_institucion').value.slice(0, 80) }; cfg.python.sistema = $('#pySis').checked; cfg.privacidad = { historial: $('#prHist').checked, diasHistorial: +$('#prDias').value }; send({ t: 'saveConfig', config: cfg });
}
$('#cfgSave').onclick = () => { guardarAjustes(); toast('Ajustes guardados'); };
$('#prHist').onchange = $('#prDias').onchange = guardarAjustes;
$('#pySis').onchange = async () => { if ($('#pySis').checked && !await dialogo('Permitir el Python del equipo', '<p>Los scripts que ejecute podrán leer, cambiar y borrar sus archivos, y usar la red. El motor integrado no tiene ese riesgo.</p>', [['Cancelar', null], ['Permitir', 1, 'halt']])) $('#pySis').checked = false; guardarAjustes(); };
$('#datExp').onclick = intento(async () => bajar(await api('datos/exportar', '')));
$('#datDel').onclick = intento(async () => { if (await dialogo('Eliminar mis datos', '<p>Se borran de este equipo el historial, los eventos, los contadores de mantenimiento, los ajustes, las conexiones y la clave de firma. No se puede deshacer. Los archivos que usted guardó en otras carpetas no se tocan.</p>', [['Cancelar', null], ['Eliminar', 1, 'halt']])) { await api('datos/eliminar', ''); try { localStorage.clear(); } catch { /* sin almacenamiento */ } location.reload(); } });
$('#updBtn').onclick = async () => { const M = $('#updMsg'); M.textContent = 'Consultando…'; try { const r = await api('actualizacion', ''); M.textContent = r.hay ? `Hay una versión nueva: ${r.ultima} (usted tiene ${r.actual}). ` : `Tiene la última versión (${r.actual}).`; if (r.hay) { const b = el('button', { textContent: 'Ver descargas' }); b.onclick = () => abrirWeb('descargas'); M.append(b); } } catch (e) { M.textContent = e.message; } };
const TERMINOS = `<p>DT-WAAM prepara, simula y supervisa programas de deposición de metal por arco. Es una herramienta de investigación.</p><p><b>Copyright (c) 2026 Jorge Nicolás Garzón Acevedo. Todos los derechos reservados.</b></p><ul><li><b>Solo para uso académico.</b> El uso industrial o comercial requiere autorización escrita del autor: jngarzona@unal.edu.co.</li><li>El modelado de la máquina hace parte de la autoría del equipo PAI, Universidad Nacional de Colombia. Quien quiera replicar el mecanismo o basarse en él debe contactar al autor o al Grupo ARGES y citar la obra.</li><li>No está certificada como sistema de seguridad. El botón PARO no reemplaza el paro de emergencia cableado.</li><li>Las estimaciones de temperatura, material y choques son aproximadas y no califican el procedimiento ni la pieza.</li><li>Los parámetros incluidos son de demostración.</li><li>El arco eléctrico causa quemaduras, daño ocular, incendio, choque eléctrico y humos tóxicos. Úselo solo con personal calificado, protección y extracción.</li><li>Se entrega sin garantía. Los textos completos están en LICENSE.md, CREDITOS.md y TERMINOS.md.</li></ul>`;
$('#termBtn').onclick = () => dialogo('Condiciones de uso', TERMINOS, [['Cerrar', null, 'pri']]);
async function iniciarAjustes() {
  if (!info) {
    info = await api('acerca');
    campo($('#perfil'), 'u_nombre', 'Nombre', 'text'); campo($('#perfil'), 'u_institucion', 'Institución', 'text'); for (const [k, t] of LIMF) campo($('#limites'), 'l_' + k, t); for (const [k, t] of PISF) campo($('#pistola'), 'a_' + k, t); for (const [k, t] of MUNF) campo($('#muneca'), 'w_' + k, t); for (const [k, t] of GRAF) campo($('#grata'), 'r_' + k, t);
    for (const [k, t] of PUBF) campo($('#pubform'), 'g_' + k, t, 'text', k === 'descripcion' || k === 'etiquetas'); const l = el('label', { textContent: 'Licencia' }), s = el('select', { id: 'g_licencia' }, '<option value="">Elegir…</option>' + info.licencias.map(x => `<option>${x}</option>`).join('')); l.append(s); $('#pubform').append(l);
    $('#pubdec').innerHTML = DEC.map(([k, t]) => `<label class="chk"><input type="checkbox" id="g_${k}"> ${t}</label>`).join('');
    $('#acerca').innerHTML = [['Versión', info.version], ['Autor y titular', 'Jorge Nicolás Garzón Acevedo'], ['Licencia', 'Uso académico. Uso industrial con autorización escrita'], ['Contacto', 'jngarzona@unal.edu.co'], ['Modelo de la máquina', 'Equipo PAI WAAM 2026-2S y Grupo ARGES, Universidad Nacional de Colombia'], ['Grupo ARGES', 'jhreyesp@unal.edu.co / daruizre@unal.edu.co'], ['Huella de firma de este equipo', info.huella], ['Carpeta de datos', info.datos]].map(([a, b]) => `<span>${a}</span><b>${esc(b)}</b>`).join('');
    catalogo = await api('galeria'); pintarGaleria();
    if (!cfg.aceptado || cfg.aceptado.version !== 2) dialogo('Antes de empezar', TERMINOS + '<label class="chk"><input type="checkbox" required> Leí y acepto estas condiciones. Usaré la aplicación solo con fines académicos</label>', [['Continuar', 1, 'pri']], { fijo: true }).then(() => { cfg.aceptado = { version: 2, fecha: new Date().toISOString() }; send({ t: 'saveConfig', config: cfg }); });
  }
  renderAjustes();
}
/** Autoprueba del paquete compilado (la llama main.js con DTWAAM_SELFTEST). */
window.autoprueba = async () => {
  const out = {}, espera = async (c, paso, ms = 90000) => { const t = Date.now(); while (!c()) { if (Date.now() - t > ms) throw new Error('tiempo agotado: ' + (paso.call ? paso() : paso)); await new Promise(r => setTimeout(r, 100)); } };
  await espera(() => cfg && info && viewer && $('#loading').hidden, () => `carga (cfg ${!!cfg}, info ${!!info}, visor ${!!viewer}, aviso ${$('#loading').textContent.trim()})`); if ($('#dlg').open) $('#dlg').close(); out.modelo3D = true;
  const p = await correrPy('from waam import *\ninicio()\ntrayectoria([(0,0),(50,0)], z=4)\nfin()'); out.python = p.ok && p.stdout.includes('G1 X50');
  const fuga = await correrPy("import js\nr = await js.fetch('/api/state')\nprint('FUGA', r.status)"); out.pythonAislado = !fuga.ok && !fuga.stdout.includes('FUGA');
  await subirPieza('soporte_L.stl', await (await fetch('ejemplos/soporte_L.stl')).blob()); program = null; $('#stlSlice').click(); await espera(() => program && program.source === 'stl', 'laminado'); out.laminado = program.stats.layers > 5 && !program.lint.some(l => l.sev === 'error');
  const z = await (await api('exportar', '')).blob(), v = await api('verificar', z); out.paquete = v.integro && v.firma && v.propia;
  return { ...out, ok: Object.values(out).every(Boolean) };
};
connect();
