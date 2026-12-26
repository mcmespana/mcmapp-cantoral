/** Canciones que aún no están en el cantoral, vengan de donde vengan, y cómo entran. */
import { abrirHueco, conDato, conEstado, crear, leerCatalogo, NAVIDAD, lote, numeroLibre, usados } from './catalogo';
import { transportar } from './acordes';
import { dato, leerDatos, transportarCancion } from './cancion';
import { aplicar } from './util';
/** Título, autor… corregidos antes de entrar. */
export function conCabecera(texto, c) {
    let t = texto;
    for (const k of ['title', 'artist'])
        if (c[k] !== undefined && c[k] !== dato(t, k))
            t = conDato(t, k, c[k] ? [c[k]] : []);
    return t;
}
export const conTags = (texto, tags) => conDato(texto, 'tag', [...new Set([...(leerDatos(texto).tag ?? []), ...tags])]);
/** Cuántos semitonos hay de un tono al otro (−5…6), o 0 si falta alguno. */
export function entreTonos(de, a) {
    if (!de || !a)
        return 0;
    for (let n = -5; n <= 6; n++)
        if (n && [false, true].some((b) => transportar(de.replace(/m.*$/, ''), n, b) === a.replace(/m.*$/, '')))
            return n;
    return 0;
}
/** La misma canción en el tono que ya tenía en otra parte. */
export const enTono = (texto, a) => {
    const n = entreTonos(dato(texto, 'key'), a);
    return n ? aplicar(texto, transportarCancion(texto, n)) : texto;
};
const junta = (a, b) => ({ titulo: b.titulo, pon: new Map([...a.pon, ...b.pon]), mueve: [...a.mueve, ...b.mueve] });
function con(cat, l) {
    const m = new Map(cat.archivos);
    for (const [p, t] of l.pon)
        if (t === null)
            m.delete(p);
    for (const [p, t] of l.pon)
        if (t !== null)
            m.set(p, t);
    return leerCatalogo(m);
}
/** Entran todas en un solo cambio, cada una con su número. */
export function anadir(cat, entradas, reservas) {
    let l = { titulo: '', pon: new Map(), mueve: [] };
    let c = cat;
    const e0 = entradas[0];
    if (entradas.length === 1 && e0.empuja && e0.numero && usados(cat, e0.letra).has(e0.numero)) {
        l = abrirHueco(cat, e0.letra, e0.numero);
        c = con(cat, l);
    }
    const cogidos = new Map();
    const nuevas = entradas.map((e) => {
        const s = cogidos.get(e.letra) ?? new Set();
        cogidos.set(e.letra, s);
        const numero = numeroLibre(c, e.letra, reservas, e.numero, s);
        s.add(numero);
        return { letra: e.letra, numero, texto: e.texto, estado: e.estado, ...(cat.porLetra.get(e.letra)?.clave === NAVIDAD ? { sub: e.sub ?? '' } : {}) };
    });
    const n = crear(c, nuevas);
    return { ...junta(l, n), paths: n.paths };
}
/**
 * La letra y los acordes nuevos en la canción que ya está. Conserva su número,
 * su nombre (los repertorios la buscan por él) y todo lo que ya tuviera puesto:
 * etiquetas, enlaces, tipo… Del texto nuevo solo mandan el tono y la cejilla, que van
 * juntos: una cejilla vieja con los acordes nuevos sonaría en otro tono.
 */
export function reemplazar(cat, path, texto, estado) {
    const f = cat.porPath.get(path);
    const l = lote(f ? `«${f.titulo}» con la letra y los acordes nuevos` : '');
    // En blanco no se cambia por nada: se perdería la que hay.
    if (!f || sinLetra(texto))
        return l;
    let t = `${texto.replace(/\r\n?/g, '\n').trimEnd()}\n`;
    const nuevos = leerDatos(t);
    for (const [k, v] of Object.entries(leerDatos(f.texto))) {
        if (k === 'x_mcm_revisar' || ((k === 'key' || k === 'capo') && (nuevos.key || nuevos.capo)))
            continue;
        t = conDato(t, k, v);
    }
    t = conEstado(t, estado);
    if (t !== f.texto)
        l.pon.set(path, t);
    return l;
}
/** Solo tiene datos: ni una línea de letra o acordes. */
export const sinLetra = (texto) => !texto.replace(/\{[^}]*\}/g, '').trim();
export const yaHay = (cat, titulo, clave) => {
    const k = clave(titulo);
    return k ? cat.filas.find((f) => clave(f.titulo) === k) : undefined;
};
