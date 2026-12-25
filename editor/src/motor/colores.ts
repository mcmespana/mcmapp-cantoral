/**
 * El color de cada categoría: el cantoral entero es una vidriera, del azul de la
 * entrada al morado del final. Devuelve lo que piden las variables de `estilos.css`.
 */
import type { CSSProperties } from 'react';
import type { Catalogo } from './catalogo';

/** Tono de OKLCH y luminosidad del vidrio, para que ni el amarillo sea barro ni el azul, tiza. */
const PARADAS: [number, number][] = [[268, 0.44], [252, 0.55], [232, 0.64], [208, 0.68], [178, 0.67], [152, 0.68], [122, 0.75], [94, 0.83], [74, 0.79], [54, 0.71], [36, 0.65], [22, 0.6], [6, 0.57], [-14, 0.52], [-32, 0.47]];

export function vidrio(i: number, de: number): { tono: number; claro: number } {
  const x = de < 2 ? 0 : (Math.max(0, Math.min(i, de - 1)) / (de - 1)) * (PARADAS.length - 1);
  const a = PARADAS[Math.floor(x)]!;
  const b = PARADAS[Math.ceil(x)]!;
  const k = x - Math.floor(x);
  return { tono: Math.round((a[0] + (b[0] - a[0]) * k + 360) % 360), claro: Math.round((a[1] + (b[1] - a[1]) * k) * 100) / 100 };
}

/** Para el atributo `style` de lo que lleva `data-luz`. */
export function luzDe(cat: Catalogo, letra: string): CSSProperties | undefined {
  const i = cat.categorias.findIndex((c) => c.letra === letra);
  if (i < 0) return undefined;
  const v = vidrio(i, cat.categorias.length);
  return { '--tono': v.tono, '--vidrio-l': v.claro, '--sobre-vidrio': v.claro >= 0.6 ? '#171c42' : '#fff' } as CSSProperties;
}
