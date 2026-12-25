import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `npm run build` deja la web en dist/ para la prueba pública; `npm run nas`
// la deja donde la sirve el gestor del NAS, en /nuevo/.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  build: mode === 'nas' ? { outDir: '../scripts/admin/static/nuevo', emptyOutDir: true } : {},
  server: { proxy: { '/api': 'http://127.0.0.1:8765' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8765' } },
}));
