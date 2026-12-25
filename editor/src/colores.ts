/**
 * Los colores de la casa: la escalerita de siete notas.
 *
 * Cada color dice dónde estás: uno por sección, uno por categoría (todas juntas
 * hacen el arcoíris, de la primera a la última) y uno por evento. Lo que se toca,
 * y los acordes, siguen siendo siempre frambuesa (`--acento`).
 */
import type { CSSProperties } from 'react';
import type { Archivos, Catalogo } from './motor/catalogo';
import { eventos } from './motor/repertorios';

/** De la nota grave a la aguda. La octava repite la primera. */
export const LAMINAS = ['#dc2b23', '#f78c1e', '#ffd21f', '#45b649', '#14aeb8', '#5b4bd6', '#e6409a', '#dc2b23'];
const TINTA = '#100d17';

const partes = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const hexDe = (p: number[]) => `#${p.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;

const luz = (hex: string) => {
  const [r, g, b] = partes(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contraste = (a: string, b: string) => {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** Con qué se escribe encima: tinta o blanco, lo que mejor se lea. */
export const encima = (hex: string) => (contraste(hex, TINTA) >= contraste(hex, '#ffffff') ? TINTA : '#ffffff');

/** El color del puesto `i` de `n` a lo largo del arcoíris, del rojo al rosa. */
export function arco(i: number, n: number): string {
  const x = n > 1 ? (i / (n - 1)) * 6 : 0;
  const k = Math.min(5, Math.floor(x));
  const [a, b] = [partes(LAMINAS[k]), partes(LAMINAS[k + 1])];
  let c = a.map((v, j) => v + (b[j] - v) * (x - k));
  // Entre el rojo y el naranja hay un trozo donde no se lee ni el blanco ni la tinta: ahí, algo más claro.
  while (contraste(hexDe(c), encima(hexDe(c))) < 4.5) c = c.map((v) => v + (255 - v) * 0.03);
  return hexDe(c);
}

/** Para una pieza con la clase `tinte`: de aquí salen el fondo, el suave y la letra. */
const hechos = new Map<string, CSSProperties>();
export function tinte(hex: string): CSSProperties {
  let e = hechos.get(hex);
  if (!e) hechos.set(hex, (e = { '--c': hex, '--c-tinta': encima(hex) } as CSSProperties));
  return e;
}

export function colorCategoria(cat: Catalogo, letra: string): string {
  const i = cat.categorias.findIndex((c) => c.letra === letra);
  return i < 0 ? '#8a879a' : arco(i, cat.categorias.length);
}
export const tinteCategoria = (cat: Catalogo, letra: string) => tinte(colorCategoria(cat, letra));

/** Los que se ofrecen para un evento, y por orden los que se dan solos. */
export const DE_EVENTO: [string, string][] = [
  ['#dc2b23', 'Rojo'], ['#14aeb8', 'Turquesa'], ['#f78c1e', 'Naranja'], ['#5b4bd6', 'Violeta'],
  ['#45b649', 'Verde'], ['#e6409a', 'Rosa'], ['#ffd21f', 'Amarillo'], ['#2f7de1', 'Azul'],
];
/** El color de un evento: el que se le puso o, por orden, el que le toca. */
export function colorEvento(a: Archivos, id: string | undefined): string {
  if (!id) return '#8a879a';
  const evs = eventos(a);
  return evs[id]?.color ?? DE_EVENTO[Math.max(0, Object.keys(evs).indexOf(id)) % DE_EVENTO.length][0];
}
