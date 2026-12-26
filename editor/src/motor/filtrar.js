import { tienePartitura } from './cancion';
import { llano } from './titulos';
export const SIN_FILTRO = { busca: '', letra: '', estado: '', medio: '', tag: '', orden: 'numero', baja: false, solo: '' };
/** La primera línea que se canta: ayuda a reconocerla. */
export const empieza = (texto) => texto
    .replace(/\{(?:start_of_|so)(abc|tab|t|grid|g|musicxml|ly)\b[^]*?\{(?:end_of_|eo)\1\}/g, '')
    .split('\n').map((l) => (l.startsWith('#') ? '' : l.replace(/\[[^\]]*\]|<[^>]*>|\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim())).find((l) => /\p{L}{2}/u.test(l)) ?? '';
const memo = new WeakMap();
export function buscable(f) {
    let b = memo.get(f);
    if (!b) {
        b = {
            titulo: llano(f.titulo),
            todo: llano(`${f.titulo} ${f.autor} ${f.texto.replace(/\[[^\]]*\]|<\/?[iub]>|\{[^}]*\}/g, '')}`).replace(/[^a-z0-9ñ]+/g, ' '),
            partitura: tienePartitura(f.texto),
            empieza: empieza(f.texto),
        };
        memo.set(f, b);
    }
    return b;
}
// ── En la dirección ──
const VALE = {
    estado: ['cualquiera', 'lista', 'revisar', 'acordes'], medio: ['sin-video', 'sin-audio', 'sin-nada', 'con-algo', 'partitura'], orden: ['numeros', 'titulo', 'autor'], solo: ['cambios', 'mano'],
};
export function filtroDe(con) {
    const uno = (k, v) => (VALE[k].includes(v ?? '') ? v : SIN_FILTRO[k]);
    return { busca: con.busca ?? '', letra: con.categoria ?? '', estado: uno('estado', con.estado), medio: uno('medio', con.enlaces), tag: con.etiqueta ?? '', orden: uno('orden', con.orden), baja: con.reves === 'si', solo: uno('solo', con.solo) };
}
export const conDe = (f) => ({
    busca: f.busca || undefined, categoria: f.letra || undefined, estado: f.estado || undefined, enlaces: f.medio || undefined, etiqueta: f.tag || undefined, orden: f.orden === 'numero' ? undefined : f.orden, reves: f.baja ? 'si' : undefined, solo: f.solo || undefined,
});
const video = (f) => f.medios.video || f.medios.youtube > 0;
const algo = (f) => video(f) || f.medios.audio + f.medios.spotify + f.medios.drive + f.medios.otro > 0 || buscable(f).partitura;
export const MEDIOS = {
    'sin-video': ['Sin vídeo', (f) => !video(f)],
    'sin-audio': ['Sin audio', (f) => !f.medios.audio],
    'sin-nada': ['Sin ningún enlace', (f) => !algo(f)],
    'con-algo': ['Con algún enlace', algo],
    partitura: ['Con partitura', (f) => buscable(f).partitura],
};
export function filtrar(cat, x, o) {
    const q = llano(x.busca).replace(/[^a-z0-9ñ]+/g, ' ').trim();
    const r = cat.filas.filter((f) => {
        if (x.letra && f.letra !== x.letra)
            return false;
        if (x.estado && !(x.estado === 'cualquiera' ? f.estado : x.estado === 'lista' ? !f.estado : f.estado === x.estado))
            return false;
        if (x.medio && !MEDIOS[x.medio][1](f))
            return false;
        if (x.tag && !(x.tag === 'sin' ? !f.tags.length : x.tag === 'con' ? f.tags.length : f.tags.some((t) => (o.alias.get(t) ?? t) === x.tag)))
            return false;
        if (x.solo && !(x.solo === 'cambios' ? o.cambios.has(f.path) : o.mano(f)))
            return false;
        return !q || buscable(f).todo.includes(q) || q.split(' ').every((p) => buscable(f).titulo.includes(p));
    });
    const es = (a, b) => a.localeCompare(b, 'es', { numeric: true });
    const s = x.baja ? -1 : 1;
    const num = (a, b) => Number(a.numero === null) - Number(b.numero === null) || s * ((a.numero ?? 0) - (b.numero ?? 0));
    if (x.orden === 'titulo')
        r.sort((a, b) => s * es(a.titulo, b.titulo));
    // Las que no tienen autor o número, siempre detrás.
    else if (x.orden === 'autor')
        r.sort((a, b) => Number(!a.autor) - Number(!b.autor) || s * es(a.autor, b.autor) || es(a.titulo, b.titulo));
    else if (x.orden === 'numeros')
        r.sort((a, b) => num(a, b) || a.categoria.orden - b.categoria.orden);
    else if (x.baja)
        r.sort((a, b) => a.categoria.orden - b.categoria.orden || num(a, b));
    return q ? r.sort((a, b) => Number(buscable(b).titulo.includes(q)) - Number(buscable(a).titulo.includes(q))) : r;
}
export const hayFiltro = (x) => !!(x.busca || x.letra || x.estado || x.medio || x.tag || x.solo);
