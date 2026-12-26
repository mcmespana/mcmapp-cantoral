/** Escribir como en un procesador de textos: partir y juntar versos, pegar, y mover los acordes en bloque. */
import { aIngles, esAcorde, esNota, mostrar } from './acordes';
import { clasificar, inicios } from './cancion';
import { cambiarLetra, leerLinea, ponerAcorde, silabas } from './linea';
import { aplicar } from './util';
/** Solo lo que es un acorde de verdad: «[silencio]» no se convierte en Si. */
const SEGURO = /^\(?[A-G](?:[#b]|maj|min|dim|aug|sus|add|m|M|[\d°ºø+\-(),])*(?:\/[A-G][#b]?)?\)?$/;
/** «em», «am7/g», «Lam» → «Em», «Am7/G», «Am». Lo que no se entiende se queda como está. */
export function ponerBien(acorde) {
    if (esNota(acorde) || (esAcorde(acorde) && SEGURO.test(acorde)))
        return acorde;
    const a = aIngles(acorde);
    return esAcorde(a) && SEGURO.test(a) ? a : acorde;
}
/** Los acordes mal escritos de una línea, cada uno con su cambio. */
export function acordesPorPonerBien(raw) {
    return [...raw.matchAll(/\[([^\][]+)\]/g)].flatMap((m) => {
        const insert = ponerBien(m[1]);
        return insert === m[1] ? [] : [{ from: m.index + 1, to: m.index + 1 + m[1].length, insert }];
    });
}
/** Un texto con varias líneas: solo se miran las de letra, nunca las partituras. */
export function ponerBienTexto(texto) {
    const lineas = texto.split('\n');
    return clasificar(lineas).map((t, i) => (t.tipo === 'letra' ? aplicar(lineas[i], acordesPorPonerBien(lineas[i])) : lineas[i])).join('\n');
}
// ── Escribir unas líneas con los acordes entre corchetes ──
/** Las líneas como se escriben: `[Sol]Ven a cele[Re]brar`, en la notación de cada cual. */
export function aEscrito(lineas, notacion) {
    const tipos = clasificar(lineas);
    return lineas.map((l, i) => (tipos[i].tipo === 'letra' ? l.replace(/\[([^\]]*)\]/g, (todo, a) => (esNota(a) ? todo : `[${mostrar(a, notacion)}]`)) : l)).join('\n');
}
/** Y de vuelta. Un acorde que no se ha tocado vuelve exactamente como estaba. */
export function deEscrito(escrito, antes, notacion) {
    const eran = new Map(antes.flatMap((l) => [...l.matchAll(/\[([^\]]*)\]/g)].map((m) => [mostrar(m[1], notacion), m[1]])));
    const lineas = escrito.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd());
    const tipos = clasificar(lineas);
    return lineas.map((l, i) => (tipos[i].tipo === 'letra' ? l.replace(/\[([^\]]*)\]/g, (_, a) => `[${esNota(a) ? a : (eran.get(a) ?? ponerBien(a))}]`) : l)).join('\n');
}
// ── Partir y juntar ──
/** El sitio de la línea escrita donde se corta delante de esa letra: sus acordes se van con ella. */
function corte(l, raw, pos) {
    const suyo = l.acordes.find((a) => a.pos === pos);
    if (suyo)
        return suyo.from;
    return pos < l.letras.length ? l.letras[pos].at : raw.length;
}
/** Mete algo (un salto, lo pegado) delante de una letra, sin dejar abierta la segunda voz. */
function meterEn(raw, pos, que) {
    const l = leerLinea(raw);
    const at = corte(l, raw, pos);
    const abiertos = new Set();
    for (const m of raw.slice(0, at).matchAll(/<(\/?)([iub])>/gi)) {
        if (m[1])
            abiertos.delete(m[2].toLowerCase());
        else
            abiertos.add(m[2].toLowerCase());
    }
    const abre = [...abiertos].map((x) => `<${x}>`).join('');
    const cierra = [...abiertos].reverse().map((x) => `</${x}>`).join('');
    return `${raw.slice(0, at)}${cierra}${que}${abre}${raw.slice(at)}`.replace(/<([iub])>(\s*)<\/\1>/gi, '$2');
}
/** El verso en dos, cortado delante de esa letra. */
export function partirVerso(raw, pos) {
    const [a, b] = meterEn(raw, pos, '\n').split('\n');
    return [a.trimEnd(), b.trimStart()];
}
export const juntarVersos = (a, b) => `${a.trimEnd()} ${b.trimStart()}`;
const SALTO = '\u2028';
/** Lo pegado en medio de un verso que se está escribiendo. Vuelve la línea, o las líneas, que quedan. */
export function pegarEnVerso(raw, valor, desde, hasta, pegado) {
    const antes = valor.slice(0, desde);
    const despues = valor.slice(hasta);
    const t = ponerBienTexto(pegado.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, ''));
    if (!/\[[^\]]*\]/.test(t))
        return aplicar(raw, cambiarLetra(raw, antes + t.replaceAll('\n', SALTO) + despues)).split(SALTO).map((l) => l.trimEnd());
    // Si trae sus acordes y sustituye al verso entero, los de antes ya no pintan nada.
    if (!antes.trim() && !despues.trim())
        return t.split('\n').map((l) => l.trimEnd());
    return meterEn(aplicar(raw, cambiarLetra(raw, antes + despues)), [...antes].length, t).split('\n').map((l) => l.trimEnd());
}
// ── Muchos acordes a la vez ──
/** Todos los acordes del verso, una sílaba antes o después. El que no tiene más sitio se queda. */
export function correrAcordes(raw, dir) {
    const l = leerLinea(raw);
    const sitios = [...new Set([...silabas(l), l.letras.length])];
    // Los que van juntos se mueven juntos. Se empieza por el que va delante: si se queda, el de detrás no lo adelanta.
    const ocupados = [...new Set(l.acordes.map((a) => a.pos))].sort((a, b) => (b - a) * dir);
    const nuevas = new Map();
    let tope = Infinity * dir;
    for (const p of ocupados) {
        const q = (dir > 0 ? sitios.find((s) => s > p) : sitios.findLast((s) => s < p)) ?? p;
        tope = (tope - q) * dir > 0 ? q : p;
        nuevas.set(p, tope);
    }
    const limpia = raw.replace(/\[[^\]]*\]/g, '');
    return aplicar(limpia, l.acordes.flatMap((a) => ponerAcorde(limpia, nuevas.get(a.pos) ?? a.pos, a.nombre)));
}
/** El verso sin acordes. Las notas (`[*palmas]`) se quedan. */
export const sinAcordes = (raw) => raw.replace(/\[(?!\*)[^\]]*\]/g, '');
/** Los acordes de unas líneas, en el orden en que se tocan. */
export const acordesDe = (lineas) => lineas.flatMap((l) => leerLinea(l).acordes.map((a) => a.nombre).filter((a) => !esNota(a)));
/** Un cambio por cada verso del rango que quede distinto. */
export function cambiarVersos(texto, desde, hasta, f) {
    const lineas = texto.split('\n');
    const tipos = clasificar(lineas);
    const at = inicios(lineas);
    return lineas.flatMap((raw, i) => {
        if (i < desde || i > hasta || tipos[i].tipo !== 'letra')
            return [];
        const insert = f(raw);
        return insert === raw ? [] : [{ from: at[i], to: at[i] + raw.length, insert }];
    });
}
