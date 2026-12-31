'use strict';
// Trazabilidad del programa exportado: huella SHA-256, firma Ed25519 de este equipo e informe con los parámetros congelados.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { zipSync, unzipSync, strToU8, strFromU8 } = require('fflate');
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const VER = require('../package.json').version;
const canon = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Par de claves propio de la instalación. La privada nunca sale de la carpeta de datos. */
function identidad(dir) {
  const f = path.join(dir, 'firma.pem'); let k;
  try { k = crypto.createPrivateKey(fs.readFileSync(f)); } catch { k = crypto.generateKeyPairSync('ed25519').privateKey; fs.writeFileSync(f, k.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 }); }
  const pub = crypto.createPublicKey(k).export({ type: 'spki', format: 'der' }); return { k, pub: pub.toString('base64'), huella: sha256(pub).slice(0, 16) };
}
function manifiesto(twin) {
  const p = twin.program, c = twin.cfg, cfgProc = { ...c.process }; delete cfgProc._nota;
  return { formato: 'dtwaam-fabricacion/1', aplicacion: 'DT-WAAM ' + VER, fecha: new Date().toISOString(), programa: { nombre: p.name, sha256: sha256(p.gcode), lineas: p.gcode.split('\n').length, origen: p.source, unidades: 'mm', coordenadas: 'pieza (G54)' },
    origenPieza: twin.offset, resumen: { ...p.stats, termica: p.termica && { ...p.termica, capas: undefined } }, parametrosLaminado: p.extra && p.extra.params || null, pieza: p.extra && p.extra.info || null,
    maquina: { nombre: c.machine.name, recorridos: Object.fromEntries(Object.entries(c.machine.axes).map(([a, v]) => [a, [v.min, v.max, v.vmax]])), antorcha: c.machine.antorcha, zonas: c.machine.zonas, efector: c.machine.muneca.activa ? { tipo: 'muñeca de 2 ejes', ...c.machine.muneca } : { tipo: 'soporte fijo' }, grata: c.machine.grata }, sustrato: c.sustrato.activo ? c.sustrato : null, limpieza: c.limpieza.activa ? c.limpieza : null, proceso: cfgProc,
    diagnostico: p.lint, responsable: c.perfil && c.perfil.nombre ? c.perfil : null };
}
function informe(m, firma) {
  const kv = r => '<table>' + r.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('') + '</table>', r = m.resumen, t = r.termica || {}, min = s => (s / 60).toFixed(1) + ' min';
  const plano = (o, pre = '') => Object.entries(o || {}).flatMap(([k, v]) => k[0] === '_' ? [] : v && typeof v === 'object' ? plano(v, pre + k + '.') : [[pre + k, v]]);
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Informe de fabricación</title><style>body{font:14px/1.5 system-ui,sans-serif;max-width:820px;margin:32px auto;padding:0 20px;color:#1c2733}h1{font-size:22px}h2{font-size:16px;margin-top:28px;border-bottom:1px solid #ccd5de}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #e4e9ee;vertical-align:top}th{width:42%;font-weight:500;color:#51616f}code{word-break:break-all}.e{color:#b02a2a}.w{color:#8a5a00}@media print{body{margin:0}}</style>
<h1>Informe de fabricación</h1><p>${esc(m.programa.nombre)} - ${esc(m.fecha)} - ${esc(m.aplicacion)}${m.responsable ? ' - ' + esc([m.responsable.nombre, m.responsable.institucion].filter(Boolean).join(', ')) : ''}</p>
<h2>Integridad</h2>${kv([['SHA-256 del programa', m.programa.sha256], ['Líneas', m.programa.lineas], ['Clave que firma (huella)', firma]])}
<h2>Resumen</h2>${kv([['Capas', r.layers], ['Encendidos de arco', r.nArc], ['Longitud de cordón', r.lArc + ' mm'], ['Tiempo de arco', min(r.tArc)], ['Tiempo total estimado', min(r.tTot)], ['Alambre', (t.alambreM ?? '--') + ' m'], ['Material depositado', (t.masaKg ?? '--') + ' kg'], ['Energía de arco', (t.energiaMJ ?? '--') + ' MJ'], ['Gas', (t.gasL ?? '--') + ' L'], ['Temperatura máxima al iniciar una capa (modelo)', (t.maxInicio ?? '--') + ' °C']])}
<h2>Origen de pieza en máquina</h2>${kv(Object.entries(m.origenPieza).map(([a, v]) => [a.toUpperCase(), v + ' mm']))}
<h2>Parámetros congelados al exportar</h2>${kv([...plano(m.parametrosLaminado), ...plano(m.proceso, 'proceso.')])}
<h2>Máquina</h2>${kv(plano(m.maquina))}
<h2>Diagnóstico</h2>${m.diagnostico.length ? '<ul>' + m.diagnostico.map(l => `<li class="${l.sev === 'error' ? 'e' : l.sev === 'warn' ? 'w' : ''}">${l.line ? 'Línea ' + l.line + ': ' : ''}${esc(l.msg)}</li>`).join('') + '</ul>' : '<p>Sin errores ni advertencias.</p>'}
<h2>Condiciones de uso</h2><p>Estimaciones de un modelo simplificado. Este informe no califica el procedimiento ni la pieza. Antes de encender el arco: prueba en vacío, paro de emergencia cableado, extracción de humos, protección ocular y persona calificada presente.</p></html>`;
}
/** Paquete de fabricación. Se niega a exportar si el diagnóstico tiene errores. */
function exportar(twin) {
  const p = twin.program; if (!p.segs.length) throw new Error('No hay programa cargado');
  const ne = p.lint.filter(l => l.sev === 'error').length; if (ne) throw new Error(`Exportación bloqueada: ${ne} error(es) en el diagnóstico. Corríjalos y vuelva a intentar.`);
  const ejes = p.multieje ? require('./gcode').sinCompensar(p.segs, twin.cfg) : null;
  const id = identidad(twin.dataDir), m = manifiesto(twin); if (ejes) m.programa.sha256Ejes = sha256(ejes);
  const txt = canon(m), firma = { algoritmo: 'Ed25519', clavePublica: id.pub, huella: id.huella, firma: crypto.sign(null, Buffer.from(txt), id.k).toString('base64') };
  const z = zipSync({ 'programa.tap': strToU8(p.gcode), ...(ejes ? { 'programa_ejes.tap': strToU8(ejes) } : {}), 'manifiesto.json': strToU8(txt), 'firma.json': strToU8(JSON.stringify(firma, null, 1)), 'informe.html': strToU8(informe(m, id.huella)), 'LEAME.txt': strToU8('Paquete de fabricación de DT-WAAM.\nCompruebe la huella de programa.tap antes de usarlo:\n  Windows:      certutil -hashfile programa.tap SHA256\n  Linux/macOS:  sha256sum programa.tap\nDebe ser ' + m.programa.sha256 + '\n' + (ejes ? 'programa.tap da la posición de la punta: úselo si el control compensa la muñeca (RTCP).\nprograma_ejes.tap da la posición de los ejes: úselo si no la compensa. SHA-256: ' + m.programa.sha256Ejes + '\n' : '') + (p.stats.nLimp ? 'U y V orientan la grata (U90 V-90 = guardada). M64 P0 y M65 P0 encienden y apagan la grata. Las pausas «HASTA T C» llevan un tiempo calculado por modelo: confirme la temperatura con pirómetro.\n' : '') + 'La opción «Verificar paquete» de DT-WAAM comprueba también la firma.\n') }, { level: 6 });
  return { zip: Buffer.from(z), sha256: m.programa.sha256, huella: id.huella };
}
function verificar(buf) {
  let n = 0; const z = unzipSync(buf, { filter: f => { if (++n > 20 || f.originalSize > 100e6) throw new Error('El paquete no tiene el formato esperado'); return /^(programa\.tap|manifiesto\.json|firma\.json)$/.test(f.name); } });
  if (!z['programa.tap'] || !z['manifiesto.json'] || !z['firma.json']) throw new Error('No es un paquete de fabricación de DT-WAAM');
  const txt = strFromU8(z['manifiesto.json']), m = JSON.parse(txt), f = JSON.parse(strFromU8(z['firma.json'])), der = Buffer.from(f.clavePublica, 'base64');
  let firma = false; try { firma = crypto.verify(null, Buffer.from(txt), crypto.createPublicKey({ key: der, format: 'der', type: 'spki' }), Buffer.from(f.firma, 'base64')); } catch { /* firma ilegible */ }
  return { integro: sha256(z['programa.tap']) === m.programa.sha256, firma, huella: sha256(der).slice(0, 16), sha256: m.programa.sha256, nombre: m.programa.nombre, fecha: m.fecha, aplicacion: m.aplicacion, responsable: m.responsable, gcode: strFromU8(z['programa.tap']) };
}
module.exports = { exportar, verificar, identidad, sha256, VER };
