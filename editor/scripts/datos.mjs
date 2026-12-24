// Prepara lo que la prueba necesita: las canciones de `songs/` tal cual (el
// texto entero, sin tocar) y la hoja de MCM Cantoral que ya usa el admin.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const editor = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(editor, '..');
const songs = join(repo, 'songs');

const indice = JSON.parse(readFileSync(join(songs, 'indice.json'), 'utf8'));
const titulos = new Map(
  Object.values(indice)
    .filter((c) => typeof c?.categoryTitle === 'string')
    .map((c) => [c.categoryTitle.slice(0, 2), c.categoryTitle]),
);

const canciones = [];
for (const dir of readdirSync(songs, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  for (const file of readdirSync(join(songs, dir.name))) {
    if (!file.endsWith('.cho')) continue;
    canciones.push({
      path: `${dir.name}/${file}`,
      categoria: titulos.get(dir.name.slice(0, 2)) ?? dir.name,
      numero: Number.parseInt(file, 10) || 0,
      texto: readFileSync(join(songs, dir.name, file), 'utf8'),
    });
  }
}
canciones.sort((a, b) => a.path.localeCompare(b.path, 'es', { numeric: true }));

mkdirSync(join(editor, 'public'), { recursive: true });
writeFileSync(join(editor, 'public', 'canciones.json'), JSON.stringify(canciones));
copyFileSync(
  join(repo, 'scripts', 'admin', 'static', 'mcm-sheet.js'),
  join(editor, 'public', 'mcm-sheet.js'),
);
console.log(`${canciones.length} canciones listas`);
