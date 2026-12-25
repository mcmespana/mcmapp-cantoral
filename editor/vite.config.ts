import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Deja `sw.js` con la lista de lo que se guarda para abrir sin conexión, y su
 * versión, que también va en la página. Sale de lo que hay dentro: volver a
 * desplegar lo mismo no es una versión nueva.
 */
function sinConexion(publicos: string[]): Plugin {
  return {
    name: 'sin-conexion',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, lote) {
        const html = lote['index.html'];
        if (html?.type !== 'asset') throw new Error('No encuentro index.html');
        const trozos = Object.keys(lote).filter((f) => f.startsWith('assets/') && !/\.(woff|map)$/.test(f)).sort();
        const plantilla = readFileSync(join(import.meta.dirname, 'sw', 'sw.js'), 'utf8');
        const h = createHash('sha256').update(plantilla).update(String(html.source)).update(trozos.join());
        for (const p of publicos) h.update(readFileSync(join(import.meta.dirname, 'public', p)));
        const version = h.digest('hex').slice(0, 12);
        html.source = String(html.source).replace('%VERSION%', version);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: plantilla.replace("'__VERSION__'", `'${version}'`).replace('= __ARCHIVOS__', `= ${JSON.stringify(['./', ...trozos, ...publicos])}`),
        });
      },
    },
  };
}
const iconos = join(import.meta.dirname, 'public', 'iconos');
const PUBLICOS = ['app.webmanifest', 'icono.svg', ...(existsSync(iconos) ? readdirSync(iconos).filter((f) => f.endsWith('.png')).sort().map((f) => `iconos/${f}`) : [])];

// `npm run build` deja la web en dist/ para la prueba pública; `npm run nas`
// la deja donde la sirve el gestor del NAS, en /nuevo/. Allí la hoja es la del
// gestor, que está fuera de la carpeta: se guarda la primera vez que se usa.
export default defineConfig(({ mode }) => ({
  plugins: [react(), sinConexion(mode === 'nas' ? PUBLICOS : [...PUBLICOS, 'mcm-sheet.js'])],
  base: './',
  build: mode === 'nas' ? { outDir: '../scripts/admin/static/nuevo', emptyOutDir: true } : {},
  server: { proxy: { '/api': 'http://127.0.0.1:8765' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8765' } },
}));
