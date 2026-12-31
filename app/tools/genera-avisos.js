'use strict';
// Reúne las licencias de los componentes que se distribuyen y falla si aparece una no revisada.
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), lock = require('../package-lock.json');
const OK = /^(MIT|MIT-0|ISC|0BSD|BSD-2-Clause|BSD-3-Clause|Apache-2\.0|MPL-2\.0|LGPL-2\.1|BSL-1\.0|BlueOak-1\.0\.0|Unlicense|CC0-1\.0|Python-2\.0)$/, out = [], mal = [];
for (const [p, i] of Object.entries(lock.packages)) {
  if (!p || i.dev || i.devOptional) continue; const d = path.join(R, p); if (!fs.existsSync(d)) continue;                       // opcional de otra plataforma
  const j = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')), f = fs.readdirSync(d).find(x => /^(licen[cs]e|copying)/i.test(x)); let l = typeof j.license === 'object' ? j.license.type : j.license;
  if (j.name === 'clipper-lib') l = 'BSL-1.0'; if (j.name === 'precond') l = 'MIT';                                             // declaradas en el README, no en package.json if (!l && f && /MIT|Permission is hereby granted, free of charge/.test(fs.readFileSync(path.join(d, f), 'utf8'))) l = 'MIT';
  if (!String(l).replace(/[()]/g, '').split(/ OR /).some(x => OK.test(x.trim()))) mal.push(`${j.name}: ${l}`);
  out.push({ n: j.name, v: j.version, l, t: f ? fs.readFileSync(path.join(d, f), 'utf8').trim() : 'Texto de licencia no incluido por su autor en el paquete.' });
}
const three = path.join(R, 'node_modules', 'three'); out.push({ n: 'three', v: JSON.parse(fs.readFileSync(path.join(three, 'package.json'))).version, l: 'MIT', t: fs.readFileSync(path.join(three, 'LICENSE'), 'utf8').trim() });
const oc = path.join(R, 'node_modules', 'occt-import-js', 'dist'); for (const x of ['license.occt-import-js.txt', 'license.occt.txt']) out.push({ n: 'occt-import-js / ' + x, v: '', l: 'LGPL-2.1', t: fs.readFileSync(path.join(oc, x), 'utf8').trim() });
if (mal.length) { console.error('Licencias sin revisar:\n' + mal.join('\n')); process.exit(1); }
out.sort((a, b) => a.n.localeCompare(b.n)); const cuenta = {}; for (const o of out) cuenta[o.l] = (cuenta[o.l] || 0) + 1;
fs.writeFileSync(path.join(R, '..', 'AVISOS_TERCEROS.md'), `# Componentes de terceros\n\nGenerado con \`npm run avisos\`. DT-WAAM incluye estos componentes, cada uno con su propia licencia.\n\n**occt-import-js y Open CASCADE (LGPL-2.1).** Se distribuyen sin cambios como archivos aparte (\`occt-import-js.js\` y \`occt-import-js.wasm\`). Puede reemplazarlos por su propia compilación si ejecuta la aplicación desde el código. Fuente: https://github.com/kovacsv/occt-import-js\n\n**Pyodide (MPL-2.0).** Se distribuye sin cambios. Fuente: https://github.com/pyodide/pyodide\n\n**Electron y Chromium.** Sus avisos están en \`LICENSE.electron.txt\` y \`LICENSES.chromium.html\`, junto al ejecutable.\n\n| Componente | Versión | Licencia |\n|---|---|---|\n` + out.map(o => `| ${o.n} | ${o.v} | ${o.l} |`).join('\n') + '\n\n## Textos\n\n' + out.map(o => `### ${o.n} ${o.v}\n\n\`\`\`text\n${o.t.replace(/```/g, "'''")}\n\`\`\``).join('\n\n') + '\n');
console.log(`${out.length} componentes`, cuenta);
