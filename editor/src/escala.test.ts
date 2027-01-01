/** Una sola escala de tamaños, esquinas y espacios (README, «Cómo funciona»). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const LETRA_TAMANOS = [13, 14, 16, 18, 22, 25, 30, 44];
// 1 a 3 son barritas; 19, lo de dentro de una pieza de 22 con 3 de margen.
const ESQUINAS = [0, 1, 2, 3, 6, 10, 14, 19, 22];
// A partir de 32 no es ritmo: es el sitio que deja un icono o una barra, y mide lo que mida.
const ESPACIOS = [0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 32];
/** La letra de la canción, su margen y el móvil tienen sus medidas: dependen de que los acordes caigan en su sílaba. */
const APARTE = /\.(verso|pastilla|arriba|abajo|trozo|palabra|campo-letra|campo-libre|aparato|destino|parte|cursor|n-estrofa|fantasma|fila|asa|blanco|hoja-fija|tirador|rotulo|arreglo|al-pasar|marca-casa|escalera|caras)\b(?!-)/;

const medidas = (v: string) => [...v.replace(/(calc|env|clamp|min|max)\((?:[^()]|\([^()]*\))*\)/g, '').matchAll(/(?<![\w.-])-?(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));

test.each(['estilos.css', 'ui/acordes.css', 'ui/escucha/grabaciones.css'])('%s no se sale de la escala', (f) => {
  const css = readFileSync(join(import.meta.dirname, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const fuera: string[] = [];
  for (const [, selector, cuerpo] of css.matchAll(/([^{};]*)\{([^{}]*)\}/g)) {
    if (APARTE.test(selector) || selector.trim().startsWith('@font')) continue;
    for (const d of cuerpo.split(';')) {
      const [p, ...resto] = d.split(':');
      const prop = p.trim();
      const v = resto.join(':');
      const vale = prop === 'font-size' ? LETRA_TAMANOS : /^border.*radius$/.test(prop) ? ESQUINAS : /^(padding|margin|(row-|column-)?gap)/.test(prop) ? ESPACIOS : null;
      const n = prop === 'font' ? medidas(v).slice(0, 1).filter((x) => !LETRA_TAMANOS.includes(x)) : vale ? medidas(v).filter((x) => !vale.includes(x) && !(vale === ESPACIOS && x > 32)) : [];
      if (n.length) fuera.push(`${selector.trim().slice(-60)} { ${d.trim()} }`);
    }
  }
  expect(fuera).toEqual([]);
});
