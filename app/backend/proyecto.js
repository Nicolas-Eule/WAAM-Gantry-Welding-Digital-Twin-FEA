'use strict';
// Proyectos locales (.dtwaam) con cifrado opcional, y paquete de publicación para la galería con metadatos limpios.
const crypto = require('crypto'), { zipSync, unzipSync, strToU8, strFromU8 } = require('fflate'), { escribirSTL } = require('./malla');
const MAGIA = Buffer.from('DTWAAM1\0'), KDF = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const clave = (c, sal) => new Promise((si, no) => crypto.scrypt(String(c).normalize('NFKC'), sal, 32, KDF, (e, k) => e ? no(e) : si(k)));
/** scrypt + AES-256-GCM. Sin la contraseña no hay forma de recuperar el contenido. */
async function cifrar(buf, c) {
  if (String(c).length < 10) throw new Error('Use una contraseña de al menos 10 caracteres');
  const sal = crypto.randomBytes(16), iv = crypto.randomBytes(12), k = crypto.createCipheriv('aes-256-gcm', await clave(c, sal), iv); k.setAAD(MAGIA);
  const d = Buffer.concat([k.update(buf), k.final()]); return Buffer.concat([MAGIA, sal, iv, k.getAuthTag(), d]);
}
async function descifrar(buf, c) {
  const p = MAGIA.length, k = crypto.createDecipheriv('aes-256-gcm', await clave(c, buf.subarray(p, p + 16)), buf.subarray(p + 16, p + 28)); k.setAAD(MAGIA); k.setAuthTag(buf.subarray(p + 28, p + 44));
  try { return Buffer.concat([k.update(buf.subarray(p + 44)), k.final()]); } catch { throw new Error('Contraseña incorrecta o archivo alterado'); }
}
const cifrado = b => b.length > 60 && b.subarray(0, MAGIA.length).equals(MAGIA);
async function guardar(twin, params, contrasena) {
  const p = twin.program, z = { 'proyecto.json': strToU8(JSON.stringify({ formato: 'dtwaam-proyecto/1', fecha: new Date().toISOString(), programa: p.name, origen: p.source, pieza: twin.malla ? twin.malla.name : null, params: params || {}, origenPieza: twin.offset })) };
  if (p.gcode) z['programa.tap'] = strToU8(p.gcode); if (twin.malla) z['pieza.stl'] = escribirSTL(twin.malla.tri);
  if (!p.gcode && !twin.malla) throw new Error('No hay nada que guardar: cargue una pieza o un programa');
  const b = Buffer.from(zipSync(z, { level: 6 })); return contrasena ? cifrar(b, contrasena) : b;
}
async function abrir(buf, contrasena) {
  if (cifrado(buf)) { if (!contrasena) return { pideClave: true }; buf = await descifrar(buf, contrasena); }
  let n = 0; const z = unzipSync(buf, { filter: f => { if (++n > 20 || f.originalSize > 150e6) throw new Error('El proyecto no tiene el formato esperado'); return ['proyecto.json', 'programa.tap', 'pieza.stl'].includes(f.name); } });
  if (!z['proyecto.json']) throw new Error('No es un proyecto de DT-WAAM'); const j = JSON.parse(strFromU8(z['proyecto.json'])); if (j.formato !== 'dtwaam-proyecto/1') throw new Error('Versión de proyecto no admitida');
  return { meta: j, gcode: z['programa.tap'] ? strFromU8(z['programa.tap']) : null, stl: z['pieza.stl'] ? Buffer.from(z['pieza.stl']) : null };
}
const LICENCIAS = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-BY-NC-4.0', 'CERN-OHL-P-2.0'];
/** Paquete para la galería: malla sin metadatos de origen, ficha con licencia obligatoria y declaraciones del autor. */
function publicacion(malla, f) {
  if (!malla) throw new Error('Cargue primero la pieza que quiere publicar');
  const t = (v, n) => String(v || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
  if (!t(f.titulo, 80) || !t(f.autor, 80) || !t(f.descripcion, 1500)) throw new Error('Faltan el título, el autor o la descripción');
  if (!LICENCIAS.includes(f.licencia)) throw new Error('Elija una licencia: es obligatoria para publicar');
  if (!f.derechos || !f.legal || !f.publico) throw new Error('Debe aceptar las tres declaraciones para publicar');
  const stl = escribirSTL(malla.tri), id = t(f.titulo, 80).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'pieza', i = malla.informe;
  const ficha = { id, titulo: t(f.titulo, 80), autor: t(f.autor, 80), descripcion: t(f.descripcion, 1500), material: t(f.material, 40), maquina: t(f.maquina, 60), etiquetas: t(f.etiquetas, 200).split(',').map(x => x.trim().toLowerCase()).filter(Boolean).slice(0, 8), licencia: f.licencia, archivo: id + '.stl', sha256: crypto.createHash('sha256').update(stl).digest('hex'), bytes: stl.length, triangulos: i.triangulos, tamano: i.tamano.map(v => +v.toFixed(1)), fecha: new Date().toISOString().slice(0, 10), declaraciones: { derechosDeAutor: true, sinUsoProhibido: true, aceptaPublicacion: true } };
  return { id, ficha, zip: Buffer.from(zipSync({ [id + '.stl']: stl, 'ficha.json': strToU8(JSON.stringify(ficha, null, 1)) }, { level: 6 })) };
}
module.exports = { guardar, abrir, publicacion, LICENCIAS };
