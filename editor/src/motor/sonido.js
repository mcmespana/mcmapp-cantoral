/** Un acorde escrito → las notas que suenan, para compararlo con la grabación. */
import { dePaso } from './acordes';
const NATURAL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const altura = (s) => ((NATURAL[s[0] ?? ''] ?? 0) + (s[1] === '#' ? 1 : s[1] === 'b' ? 11 : 0)) % 12;
/** Los intervalos de lo que va detrás de la raíz: «m7», «sus4», «maj7», «dim»… */
function intervalos(resto) {
    const r = resto.replace(/[()\s]/g, '').replace(/maj|Maj|Δ/g, 'M').replace(/min/g, 'm');
    const menor = r.startsWith('m') || r.startsWith('-');
    let tercera = menor ? 3 : 4;
    let quinta = 7;
    if (/dim|°|º/.test(r)) {
        tercera = 3;
        quinta = 6;
    }
    else if (/aug|\+(?!\d)|#5|\+5/.test(r))
        quinta = 8;
    else if (/b5|-5|ø/.test(r))
        quinta = 6;
    if (/ø/.test(r))
        tercera = 3;
    const otras = [];
    if (/sus2/.test(r)) {
        tercera = null;
        otras.push(2);
    }
    else if (/sus/.test(r)) {
        tercera = null;
        otras.push(5);
    }
    if (/^5$/.test(r))
        tercera = null;
    if (/(dim|°|º)7/.test(r))
        otras.push(9);
    else if (/M(7|9|11|13)/.test(r))
        otras.push(11);
    else if (/ø/.test(r) || (/7|(?<!add)(9|11|13)/.test(r) && !/6\/?9/.test(r)))
        otras.push(10);
    if (/6/.test(r))
        otras.push(9);
    if (/9|add2/.test(r))
        otras.push(/b9/.test(r) ? 13 : /#9/.test(r) ? 15 : 14);
    if (/11|add4/.test(r))
        otras.push(17);
    if (/13/.test(r))
        otras.push(21);
    return [0, ...(tercera === null ? [] : [tercera]), quinta, ...otras].sort((a, b) => a - b);
}
/** Notas MIDI: el bajo abajo y el acorde en el centro. Con cejilla, como suena de verdad. */
export function notasDe(acorde, cejilla = 0) {
    const [arriba = '', bajo] = (dePaso(acorde) ?? acorde.trim()).split('/');
    const m = /^([A-G][#b]?)(.*)$/.exec(arriba);
    if (!m)
        return [];
    const raiz = altura(m[1]) + cejilla;
    const b = bajo && /^[A-G]/.test(bajo) ? altura(bajo) + cejilla : raiz;
    const base = 52 + ((raiz - 52) % 12 + 12) % 12;
    return [40 + ((b - 40) % 12 + 12) % 12, ...intervalos(m[2]).map((i) => base + i)];
}
