'use strict';
// Escribe el usuario u organizacion de GitHub en los enlaces del repositorio.  Uso: npm run repositorio -- miusuario
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..', '..'), u = process.argv[2];
if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(u || '')) { console.error('Uso: npm run repositorio -- miusuario'); process.exit(1); }
const actual = require('../package.json').repository.url.split('/')[3];
for (const f of ['CITATION.cff', 'SECURITY.md', 'TERMINOS.md', 'README.md', '.github/ISSUE_TEMPLATE/config.yml', 'app/package.json']) {
  const p = path.join(R, f), s = fs.readFileSync(p, 'utf8'), n = s.split(`${actual}/dt-waam`).join(`${u}/dt-waam`); if (n !== s) { fs.writeFileSync(p, n); console.log('actualizado', f); }
}
