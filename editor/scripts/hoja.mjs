// La hoja de MCM Cantoral la genera su repositorio en `scripts/admin/static`:
// aquí se copia para que la web la sirva.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const editor = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(editor, 'public'), { recursive: true });
copyFileSync(join(editor, '..', 'scripts', 'admin', 'static', 'mcm-sheet.js'), join(editor, 'public', 'mcm-sheet.js'));
