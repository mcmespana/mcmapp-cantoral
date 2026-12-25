import { expect, test } from 'vitest';
import { leerCatalogo, SIN_RESERVAS } from './catalogo';
import { anadir, conCabecera } from './traer';

const cat = leerCatalogo(new Map([
  ['songs/indice.json', JSON.stringify({ entrada: { categoryTitle: 'A. Entrada', order: 1 }, navidad: { categoryTitle: 'N. Navidad', order: 2 } })],
  ['songs/A. Entrada/01.uno.cho', '{title: Uno}\nla\n'], ['songs/A. Entrada/02.dos.cho', '{title: Dos}\nla\n'], ['songs/A. Entrada/04.cuatro.cho', '{title: Cuatro}\nla\n'],
  ['songs/N. Navidad/19.belen.cho', '{title: Belén}\nla\n'],
]));
const e = (titulo: string, letra: string, numero: number | null, mas = {}) => ({ texto: `{title: ${titulo}}\nla`, letra, numero, estado: 'revisar' as const, ...mas });

test('varias a la vez no se pisan el número', () => {
  const l = anadir(cat, [e('Tres', 'A', null), e('Cinco', 'A', null), e('Seis', 'A', 3), e('Pesebre', 'N', null, { sub: 'clasicos' })], SIN_RESERVAS);
  expect(l.paths).toEqual(['songs/A. Entrada/03.tres.cho', 'songs/A. Entrada/05.cinco.cho', 'songs/A. Entrada/06.seis.cho', 'songs/N. Navidad/20.pesebre.cho']);
  expect(l.pon.get(l.paths[3])).toContain('{x_mcm_subcategoria: clasicos}');
  expect(l.pon.get(l.paths[0])).toContain('TO DO');
});
test('en un número ocupado, las de detrás corren hasta el hueco', () => {
  const l = anadir(cat, [e('Nueva', 'A', 1, { empuja: true })], SIN_RESERVAS);
  expect(l.paths).toEqual(['songs/A. Entrada/01.nueva.cho']);
  expect([...l.pon].filter(([, t]) => t !== null).map(([p]) => p).sort()).toEqual(['songs/A. Entrada/01.nueva.cho', 'songs/A. Entrada/02.uno.cho', 'songs/A. Entrada/03.dos.cho']);
  expect(l.pon.get('songs/A. Entrada/01.uno.cho')).toBeNull();
});
test('la cabecera se corrige sin tocar lo demás', () => {
  expect(conCabecera('{title: Uno}\n{artist: X}\nla', { title: 'Dos', artist: '' })).toBe('{title: Dos}\nla');
});
