'use strict';
// Consultas a internet. Son las únicas de la aplicación, van a direcciones fijas y solo ocurren cuando el usuario las pide.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const REPO = require('../package.json').repository.url.replace(/^https:\/\/github\.com\/|\.git$/g, ''), SITIO = 'https://arges-un.github.io/pages/aplicaciones';
const ENLACES = { repo: `https://github.com/${REPO}`, descargas: `https://github.com/${REPO}/releases`, publicar: `https://github.com/${REPO}/issues/new?template=publicar_pieza.yml`, denunciar: `https://github.com/${REPO}/issues/new?template=retirar_pieza.yml`, comentar: `https://github.com/${REPO}/discussions`, vulnerabilidad: `https://github.com/${REPO}/security/advisories/new`, sitio: SITIO + '/index.html' };
const LOCAL = path.join(__dirname, '..', 'web', 'ejemplos'), ID = /^[a-z0-9-]{1,60}$/, ARCH = /^[A-Za-z0-9_-]{1,80}\.stl$/;
let remoto = null;
const t = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
/** Solo pasan los campos esperados, con tipo y largo controlados. */
const limpiar = (l, origen) => (Array.isArray(l) ? l : []).slice(0, 500).filter(f => f && ID.test(f.id) && ARCH.test(f.archivo) && /^[0-9a-f]{64}$/.test(f.sha256)).map(f => ({ id: f.id, titulo: t(f.titulo, 80), autor: t(f.autor, 80), descripcion: t(f.descripcion, 1500), material: t(f.material, 40), maquina: t(f.maquina, 60), etiquetas: (Array.isArray(f.etiquetas) ? f.etiquetas : []).slice(0, 8).map(x => t(x, 24)), licencia: t(f.licencia, 20), archivo: f.archivo, sha256: f.sha256, tamano: (Array.isArray(f.tamano) ? f.tamano : []).slice(0, 3).map(Number), triangulos: +f.triangulos || 0, origen }));
const local = () => limpiar(JSON.parse(fs.readFileSync(path.join(LOCAL, 'galeria.json'), 'utf8')), 'incluida');
const catalogo = () => { const l = local(), v = new Set(l.map(f => f.id)); return l.concat((remoto || []).filter(f => !v.has(f.id))); };
async function pedir(url, max) {
  let r; try { r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error', headers: { 'User-Agent': 'DT-WAAM' } }); } catch { throw new Error('Sin conexión con el servidor. Lo demás de la aplicación funciona sin internet.'); }
  if (r.status === 404) throw new Error('Todavía no hay nada publicado en esa dirección.'); if (!r.ok) throw new Error(`El servidor respondió ${r.status}`);
  const p = []; let n = 0; for await (const c of r.body) { n += c.length; if (n > max) throw new Error('La respuesta es demasiado grande'); p.push(c); } return Buffer.concat(p);
}
async function actualizar() { remoto = limpiar(JSON.parse((await pedir(`${SITIO}/galeria/catalogo.json`, 2e6)).toString('utf8')), 'en línea'); return catalogo(); }
async function descargar(id) {
  const f = catalogo().find(x => x.id === id); if (!f) throw new Error('Esa pieza ya no está en el catálogo');
  const buf = f.origen === 'incluida' ? fs.readFileSync(path.join(LOCAL, f.archivo)) : await pedir(`${SITIO}/galeria/${f.archivo}`, 100e6);
  if (crypto.createHash('sha256').update(buf).digest('hex') !== f.sha256) throw new Error('El archivo no coincide con la huella del catálogo: se descartó'); return { ficha: f, buf };
}
async function version(actual) {
  const j = JSON.parse((await pedir(`https://api.github.com/repos/${REPO}/releases/latest`, 1e6)).toString('utf8')), v = t(j.tag_name, 20).replace(/^v/, ''); if (!/^\d+\.\d+\.\d+/.test(v)) throw new Error('Respuesta inesperada');
  const n = x => x.split('.').map(y => parseInt(y, 10)), [a, b] = [n(actual), n(v)], i = [0, 1, 2].find(k => a[k] !== b[k]); return { actual, ultima: v, hay: i !== undefined && b[i] > a[i], url: ENLACES.descargas };
}
module.exports = { catalogo, actualizar, descargar, version, ENLACES };
