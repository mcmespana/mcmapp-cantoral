/** Comparar títulos: espejo de `title_keys`/`best_match` (server.py) y de `title_key` (packs.py). */
export const llano = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
/** Sin acentos, sin lo de los paréntesis y sin signos. */
export const claveTitulo = (s) => llano(s).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
export const clavesTitulo = (s) => {
    const base = claveTitulo(s);
    return [...new Set([base, base.replace(/\s+c\s+\d+\s*$/, '').trim()])].filter(Boolean);
};
/** Slug de fichero: «Hoy ha Nacido» → hoy_ha_nacido. */
export const slugArchivo = (s) => llano(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'cancion';
/** Slug de etiqueta, subcategoría o repertorio: con guiones. */
export const slug = (s) => llano(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** Cuánto se parecen dos textos (0 a 1), como `difflib.SequenceMatcher.ratio`. */
export function parecido(a, b) {
    if (!a.length && !b.length)
        return 1;
    let iguales = 0;
    const pila = [[0, a.length, 0, b.length]];
    while (pila.length) {
        const [a0, a1, b0, b1] = pila.pop();
        let mejor = 0;
        let ma = a0;
        let mb = b0;
        let filas = new Map();
        for (let i = a0; i < a1; i++) {
            const sig = new Map();
            for (let j = b0; j < b1; j++) {
                if (a[i] !== b[j])
                    continue;
                const k = (filas.get(j - 1) ?? 0) + 1;
                sig.set(j, k);
                if (k > mejor) {
                    mejor = k;
                    ma = i - k + 1;
                    mb = j - k + 1;
                }
            }
            filas = sig;
        }
        if (!mejor)
            continue;
        iguales += mejor;
        pila.push([a0, ma, b0, mb], [ma + mejor, a1, mb + mejor, b1]);
    }
    return (2 * iguales) / (a.length + b.length);
}
/** Índice por título: exacto y, si no, uno dentro del otro. */
export class PorTitulo {
    m = new Map();
    constructor(filas, titulo) {
        for (const f of filas)
            for (const k of clavesTitulo(titulo(f)))
                if (!this.m.has(k))
                    this.m.set(k, f);
    }
    exacto(t) {
        for (const k of clavesTitulo(t)) {
            const x = this.m.get(k);
            if (x)
                return x;
        }
        return undefined;
    }
    /** `parcial`: también si un título está dentro del otro, por palabras enteras. */
    buscar(t) {
        const e = this.exacto(t);
        if (e)
            return e;
        for (const k of clavesTitulo(t)) {
            for (const [ik, v] of this.m) {
                const [corto, largo] = k.length < ik.length ? [k, ik] : [ik, k];
                if (corto.length >= 5 && ` ${largo} `.includes(` ${corto} `))
                    return v;
            }
        }
        return undefined;
    }
}
