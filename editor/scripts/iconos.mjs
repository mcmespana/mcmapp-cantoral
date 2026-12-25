// Los dibujos de la app instalada, sacados de la escalerita. Solo hace falta al
// cambiarla: `node scripts/iconos.mjs`, y lo que deja en public/ va en el commit.
// Necesita Playwright instalado aparte; el editor no lo lleva.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const destino = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'iconos');
mkdirSync(destino, { recursive: true });

const LAMINAS = ['#dc2b23', '#f78c1e', '#ffd21f', '#45b649', '#14aeb8', '#5b4bd6', '#e6409a'];
/** El xilófono en un cuadro de 512, centrado. `k` lo encoge; `clavos`, de qué color van. */
const xilofono = (k, clavos, color) => {
  const barras = LAMINAS.map((c, i) => {
    const alto = 376 - 36 * i;
    const x = 68 + i * 55;
    const y = 256 - alto / 2;
    const clavo = (cy) => `<circle cx="${x + 23}" cy="${cy}" r="7.5" fill="${clavos}"/>`;
    return `<rect x="${x}" y="${y}" width="46" height="${alto}" rx="15" fill="${color ?? c}"/>${clavos ? clavo(y + 28) + clavo(y + alto - 28) : ''}`;
  }).join('');
  return `<g transform="translate(256 256) scale(${k}) translate(-256 -256)">${barras}</g>`;
};
const svg = (dentro) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${dentro}</svg>`;
const fondo = (r = 0) => `<rect width="512" height="512" rx="${r}" fill="#ffffff"/>`;
/** Un dibujo de Lucide en su color, para los accesos directos. */
const acceso = (color, trazos) => svg(`<rect width="512" height="512" rx="256" fill="${color}"/><g transform="translate(124 124) scale(11)" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${trazos}</g>`);

const DIBUJOS = [
  ['icono-48.png', 48, svg(fondo(112) + xilofono(1.04))],
  ['icono-192.png', 192, svg(fondo(112) + xilofono(1, '#ffffff'))],
  ['icono-512.png', 512, svg(fondo(112) + xilofono(1, '#ffffff'))],
  // Android recorta el suyo con la forma que quiera: todo dentro del círculo del centro.
  ['recortable-192.png', 192, svg(fondo() + xilofono(0.75, '#ffffff'))],
  ['recortable-512.png', 512, svg(fondo() + xilofono(0.75, '#ffffff'))],
  // Y con los iconos de un solo color solo mira lo que no es transparente.
  ['silueta-512.png', 512, svg(xilofono(0.75, '', '#000000'))],
  ['apple-180.png', 180, svg(fondo() + xilofono(0.92, '#ffffff'))],
  ['anadir-96.png', 96, acceso('#c8175d', '<path d="M5 12h14M12 5v14"/>')],
  ['revisar-96.png', 96, acceso('#b45f00', '<path d="M12 20h9"/><path d="M16.4 3.6a1 1 0 0 1 3 3L7.4 18.6a2 2 0 0 1-.9.5l-2.9.9a.5.5 0 0 1-.6-.6l.9-2.9a2 2 0 0 1 .5-.9z"/>')],
  ['eventos-96.png', 96, acceso('#5b4bd6', '<path d="M8 2v4M16 2v4M3 10h18"/><rect x="3" y="4" width="18" height="18" rx="2"/>')],
];

const navegador = await chromium.launch();
const pagina = await navegador.newPage();
for (const [nombre, lado, dibujo] of DIBUJOS) {
  await pagina.setViewportSize({ width: lado, height: lado });
  await pagina.setContent(`<body style="margin:0;background:transparent"><img width="${lado}" height="${lado}" style="display:block" src="data:image/svg+xml,${encodeURIComponent(dibujo)}">`);
  writeFileSync(join(destino, nombre), await pagina.screenshot({ omitBackground: true }));
}
await navegador.close();
