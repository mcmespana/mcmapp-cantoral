import { expect, test } from 'vitest';
import { leerCatalogo, SIN_RESERVAS } from './catalogo';
import { leerDatos } from './cancion';
import { anadir, conCabecera, conTags, entreTonos, enTono, reemplazar } from './traer';
const cat = leerCatalogo(new Map([
    ['songs/indice.json', JSON.stringify({ entrada: { categoryTitle: 'A. Entrada', order: 1 }, navidad: { categoryTitle: 'N. Navidad', order: 2 } })],
    ['songs/A. Entrada/01.uno.cho', '{title: Uno}\nla\n'], ['songs/A. Entrada/02.dos.cho', '{title: Dos}\nla\n'], ['songs/A. Entrada/04.cuatro.cho', '{title: Cuatro}\nla\n'],
    ['songs/N. Navidad/19.belen.cho', '{title: Belén}\nla\n'],
]));
const e = (titulo, letra, numero, mas = {}) => ({ texto: `{title: ${titulo}}\nla`, letra, numero, estado: 'revisar', ...mas });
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
test('una versión en otro tono se pasa al de la fuente', () => {
    expect(entreTonos('A', 'G')).toBe(-2);
    expect(entreTonos('Am', 'Dm')).toBe(5);
    expect(entreTonos('Bb', 'A#')).toBe(0);
    expect(entreTonos('', 'G')).toBe(0);
    expect(enTono('{key: A}\n[A]Hola [F#m]tú', 'G')).toBe('{key: G}\n[G]Hola [Em]tú');
    expect(conTags('{title: Uno}\n{tag: maria}\nHola', ['maria', 'taize']).match(/\{tag: \w+\}/g)).toEqual(['{tag: maria}', '{tag: taize}']);
});
test('cambiar una que ya está: la letra es la nueva y lo suyo se queda', () => {
    const path = 'songs/A. Entrada/07.ven.cho';
    const cat = leerCatalogo(new Map([[path, '{title: Ven a celebrar}\n{artist: Ana}\n{key: G}\n{capo: 2}\n{tag: fiesta}\n{tag: niños}\n{meta: youtube https://youtu.be/aaaaaaaaaaa}\n{x_mcm_revisar: acordes}\n\n[G]Vieja\n']]));
    const l = reemplazar(cat, path, '{title: VEN A CELEBRAR (Word)}\r\n{key: A}\r\n{tag: otra}\r\n\r\n[A]Nueva\r\n', 'revisar');
    expect([...l.pon.keys()]).toEqual([path]);
    expect(l.mueve).toEqual([]);
    const t = l.pon.get(path);
    expect(leerDatos(t)).toMatchObject({ title: ['Ven a celebrar'], artist: ['Ana'], key: ['A'], tag: ['fiesta', 'niños'], youtube: ['https://youtu.be/aaaaaaaaaaa'] });
    expect(leerCatalogo(new Map([[path, t]])).filas[0].estado).toBe('revisar');
    expect(leerDatos(t).capo).toBeUndefined();
    expect(t).toContain('[A]Nueva');
    expect(t).not.toMatch(/Vieja|\r/);
    // La que está en blanco no borra la que hay.
    expect(reemplazar(cat, path, '{title: Ven}\n{meta: fuente X}\n', 'revisar').pon.size).toBe(0);
    // Con la misma otra vez, no hay nada que cambiar.
    expect(reemplazar(leerCatalogo(new Map([[path, t]])), path, t, 'revisar').pon.size).toBe(0);
});
