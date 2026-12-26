/**
 * El cantoral entero: qué canciones hay, y los cambios que tocan ficheros
 * (número, categoría, estado, etiquetas…). Son funciones puras: reciben los
 * archivos y devuelven un `Lote` con lo que cambia. Aplicarlo, deshacerlo y
 * publicarlo es cosa del almacén.
 */
import { leerDatos, ponerDato } from './cancion';
import { slug, slugArchivo } from './titulos';
import { aplicar } from './util';
export const lote = (titulo) => ({ titulo, pon: new Map(), mueve: [] });
export const NAVIDAD = 'navidad';
export const INDICE = 'songs/indice.json';
export const TAGS = 'songs/tags.json';
const CANCION = /^songs\/([^/]+)\/([^/]+\.cho)$/;
const CARPETA = /^\s*([A-Z](?:\+\d+)?)\./;
export const numeroDe = (archivo) => {
    const m = /^(\d+)\s*\./.exec(archivo);
    return m ? Number(m[1]) : null;
};
/** «19.hoy.cho» con el 5 → «05.hoy.cho». Lo demás del nombre no se toca. */
export const conNumero = (archivo, n) => `${String(n).padStart(2, '0')}.${archivo.replace(/^\d+\./, '')}`;
export const slugDe = (archivo) => slugArchivo(archivo.replace(/\.cho$/i, '').replace(/^\d+\s*\.\s*/, ''));
const COLORES = { clasicos: '#16a34a', actuales: '#db2777', versiones: '#7c3aed', otras: '#d97706' };
const RESTO = ['#0891b2', '#ca8a04', '#4f46e5', '#be123c'];
export function leerCategorias(archivos) {
    const indice = JSON.parse(archivos.get(INDICE) ?? '{}');
    const porLetra = new Map();
    for (const [clave, c] of Object.entries(indice)) {
        const m = CARPETA.exec(c?.categoryTitle ?? '');
        if (m)
            porLetra.set(m[1], [clave, c]);
    }
    const carpetas = new Set();
    for (const p of archivos.keys()) {
        const m = CANCION.exec(p);
        if (m)
            carpetas.add(m[1]);
    }
    const out = [];
    for (const carpeta of carpetas) {
        const m = CARPETA.exec(carpeta);
        if (!m)
            continue;
        const [clave, c] = porLetra.get(m[1]) ?? ['', {}];
        const titulo = c.categoryTitle ?? carpeta;
        const subs = Object.entries(c.subcategories ?? {}).map(([s, x], i) => ({
            slug: slug(s), titulo: x.title ?? s, corto: x.short ?? '', emoji: x.emoji ?? '', orden: x.order ?? i + 1,
            color: x.color ?? COLORES[slug(s)] ?? RESTO[i % RESTO.length],
        }));
        subs.sort((a, b) => a.orden - b.orden);
        out.push({
            letra: m[1], carpeta, clave, titulo, orden: c.order ?? 999, subs,
            nombre: titulo.replace(CARPETA, '').replace(/\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}]|\uFE0F|\u200D/gu, '').trim(),
        });
    }
    return out.sort((a, b) => a.orden - b.orden || a.letra.localeCompare(b.letra));
}
const TODO = /\bTO\s+DO\b/i;
const ACORDES = /♩\s*REVISAR\s*ACORDES/i;
export const leerTambien = (v) => {
    const m = new Map();
    for (const t of v.split(',')) {
        const [c, s = ''] = t.split('/');
        if (slug(c))
            m.set(slug(c), { categoria: slug(c), sub: slug(s) });
    }
    return [...m.values()];
};
const escribirTambien = (t) => t.map((x) => x.categoria + (x.sub ? `/${x.sub}` : '')).join(', ');
export const leerTags = (valores) => [...new Set(valores.flatMap((v) => v.split(',')).map(slug).filter(Boolean))];
const visto = new Map();
function leerFila(path, texto, categoria) {
    const antes = visto.get(path);
    if (antes && antes.texto === texto && antes.categoria === categoria)
        return antes;
    const archivo = path.slice(path.lastIndexOf('/') + 1);
    const d = leerDatos(texto);
    const uno = (k) => d[k]?.[0] ?? '';
    const n = (k) => d[k]?.length ?? 0;
    const s = slugDe(archivo);
    const marcas = (d.x_mcm_revisar ?? []).join(' ');
    const f = {
        path, archivo, numero: numeroDe(archivo), slug: s, ref: `${categoria.clave}/${s}`, letra: categoria.letra, categoria,
        titulo: uno('title') || archivo.replace(/\.cho$/, ''), autor: uno('artist') || uno('composer'), tono: uno('key'), capo: Number(uno('capo')) || 0,
        duracion: uno('duration'), estado: TODO.test(marcas) ? 'revisar' : ACORDES.test(marcas) ? 'acordes' : '',
        tags: leerTags([...(d.tag ?? []), ...(d.tags ?? [])]), sub: slug(uno('x_mcm_subcategoria')), tambien: leerTambien((d.x_mcm_tambien_en ?? []).join(',')),
        fuente: uno('fuente'), ritmo: uno('ritmo'), album: uno('album'),
        medios: { video: n('video') > 0, youtube: n('youtube'), audio: n('audio'), spotify: n('spotify'), drive: n('drive'), otro: n('otro') },
        texto,
    };
    visto.set(path, f);
    return f;
}
let catAntes = '';
let categoriasAntes = [];
export function leerCatalogo(archivos) {
    // Las categorías se reutilizan si no han cambiado: así las filas también.
    const nuevas = leerCategorias(archivos);
    const j = JSON.stringify(nuevas);
    if (j !== catAntes) {
        catAntes = j;
        categoriasAntes = nuevas;
    }
    const categorias = categoriasAntes;
    const porCarpeta = new Map(categorias.map((c) => [c.carpeta, c]));
    const filas = [];
    for (const [p, t] of archivos) {
        const m = CANCION.exec(p);
        const c = m && porCarpeta.get(m[1]);
        if (c)
            filas.push(leerFila(p, t, c));
    }
    filas.sort((a, b) => a.categoria.orden - b.categoria.orden || (a.numero ?? 9999) - (b.numero ?? 9999) || a.titulo.localeCompare(b.titulo, 'es'));
    const grupos = new Map();
    for (const f of filas) {
        const g = grupos.get(f.letra);
        if (g)
            g.push(f);
        else
            grupos.set(f.letra, [f]);
    }
    return {
        archivos, categorias, filas,
        porLetra: new Map(categorias.map((c) => [c.letra, c])),
        porClave: new Map(categorias.filter((c) => c.clave).map((c) => [c.clave, c])),
        porPath: new Map(filas.map((f) => [f.path, f])),
        de: (letra) => grupos.get(letra) ?? [],
    };
}
export const SIN_RESERVAS = new Map();
export const usados = (cat, letra) => {
    const m = new Map();
    for (const f of cat.de(letra))
        if (f.numero !== null && !m.has(f.numero))
            m.set(f.numero, f);
    return m;
};
/** El del final: detrás del mayor usado o apalabrado. En Navidad, nunca antes del 19. */
export function numeroFinal(cat, letra, reservas) {
    const nav = cat.porLetra.get(letra)?.clave === NAVIDAD;
    return Math.max(nav ? 18 : 0, ...usados(cat, letra).keys(), ...(reservas.get(letra)?.keys() ?? [])) + 1;
}
/** El que se propone para una canción nueva: el suyo si está libre, o el primer hueco sin dueño. */
export function numeroLibre(cat, letra, reservas, suyo, ademas = new Set()) {
    const u = usados(cat, letra);
    if (suyo && !u.has(suyo) && !ademas.has(suyo))
        return suyo;
    if (cat.porLetra.get(letra)?.clave === NAVIDAD)
        return Math.max(numeroFinal(cat, letra, reservas), ...[...ademas].map((n) => n + 1));
    const r = reservas.get(letra);
    let n = 1;
    while (u.has(n) || r?.has(n) || ademas.has(n))
        n++;
    return n;
}
function mover(l, f, carpeta, archivo) {
    const a = `songs/${carpeta}/${archivo}`;
    if (a === f.path)
        return;
    if (l.pon.get(f.path) === undefined)
        l.pon.set(f.path, null);
    l.pon.set(a, f.texto);
    l.mueve.push([f.path, a]);
}
const nombreFila = (f) => `«${f.titulo}»`;
const cuantas = (n) => (n === 1 ? '1 canción' : `${n} canciones`);
/** Pone número. Si es de otra, se lo intercambian. El 0 (especiales) admite varias. */
export function numerar(cat, path, n) {
    const f = cat.porPath.get(path);
    const l = lote('');
    if (!f || f.numero === n)
        return l;
    const otra = n === 0 ? undefined : cat.de(f.letra).find((x) => x.numero === n);
    mover(l, f, f.categoria.carpeta, conNumero(f.archivo, n));
    if (otra) {
        // Sin número con el que cambiarse, la otra va al final.
        const suyo = f.numero ?? numeroFinal(cat, f.letra, SIN_RESERVAS);
        mover(l, otra, otra.categoria.carpeta, conNumero(otra.archivo, suyo));
        l.titulo = `${nombreFila(f)} y ${nombreFila(otra)} se cambian el número`;
    }
    else
        l.titulo = `${nombreFila(f)} pasa al ${n}`;
    return l;
}
/**
 * Colocar en un sitio entre otras: toma el número `n` y las de en medio corren
 * uno hacia el hueco que deja; si no lo hay, empujan hasta el primer hueco.
 */
export function colocar(cat, path, n) {
    const f = cat.porPath.get(path);
    const l = lote('');
    if (!f || n < 1 || f.numero === n)
        return l;
    const u = usados(cat, f.letra);
    if (f.numero !== null && u.get(f.numero) === f)
        u.delete(f.numero);
    const cambios = [[f, n]];
    const de = f.numero;
    const paso = de !== null && de > 0 && de < n ? -1 : 1;
    let k = n;
    while (u.has(k)) {
        if (k + paso < 1)
            break;
        cambios.push([u.get(k), k + paso]);
        k += paso;
    }
    for (const [x, num] of cambios)
        mover(l, x, x.categoria.carpeta, conNumero(x.archivo, num));
    l.titulo = `${nombreFila(f)} pasa al ${n}${cambios.length > 1 ? ` y corren ${cambios.length - 1}` : ''}`;
    return l;
}
/** Al final de su categoría, una detrás de otra: para las que ocupan el número de otra. */
export function alFinal(cat, paths, reservas) {
    const l = lote('');
    const n = new Map();
    const fs = paths.flatMap((p) => cat.porPath.get(p) ?? []);
    for (const f of fs) {
        const k = n.get(f.letra) ?? numeroFinal(cat, f.letra, reservas);
        n.set(f.letra, k + 1);
        mover(l, f, f.categoria.carpeta, conNumero(f.archivo, k));
    }
    l.titulo = fs.length === 1 ? `${nombreFila(fs[0])} pasa al final` : `${cuantas(fs.length)} al final`;
    return l;
}
/** Abre un hueco en `n`: las de detrás corren hasta el primer hueco. */
export function abrirHueco(cat, letra, n) {
    const l = lote(`Hueco en el ${n}`);
    const u = usados(cat, letra);
    for (let k = n; u.has(k); k++) {
        const f = u.get(k);
        mover(l, f, f.categoria.carpeta, conNumero(f.archivo, k + 1));
    }
    return l;
}
/** Quita el hueco que va de `n` a `hasta`: las de detrás bajan. */
export function cerrarHueco(cat, letra, n, hasta = n) {
    const l = lote(hasta > n ? 'Huecos cerrados' : `Hueco del ${n} cerrado`);
    for (const f of cat.de(letra))
        if (f.numero !== null && f.numero > hasta)
            mover(l, f, f.categoria.carpeta, conNumero(f.archivo, f.numero - (hasta - n + 1)));
    return l;
}
/** Sin huecos ni repetidos, en el orden que tienen. Las especiales (0) no se tocan. */
export function compactar(cat, letra) {
    const l = lote(`${cat.porLetra.get(letra)?.nombre}: sin huecos`);
    let n = 0;
    for (const f of cat.de(letra))
        if (f.numero !== 0)
            mover(l, f, f.categoria.carpeta, conNumero(f.archivo, ++n));
    return l;
}
export function moverACategoria(cat, paths, letra, reservas, numero) {
    const destino = cat.porLetra.get(letra);
    const l = lote('');
    if (!destino)
        return l;
    const cogidos = new Set();
    for (const p of paths) {
        const f = cat.porPath.get(p);
        if (!f || f.letra === letra)
            continue;
        const n = numeroLibre(cat, letra, reservas, paths.length === 1 ? numero : null, cogidos);
        cogidos.add(n);
        // Subcategoría y «también en» de la categoría a la que va ya no pintan nada.
        let texto = f.texto;
        if (f.sub && !destino.subs.some((s) => s.slug === f.sub))
            texto = conDato(texto, 'x_mcm_subcategoria', []);
        const prestada = f.tambien.find((t) => t.categoria === destino.clave);
        if (prestada) {
            const resto = f.tambien.filter((t) => t !== prestada);
            texto = conDato(texto, 'x_mcm_tambien_en', resto.length ? [escribirTambien(resto)] : []);
            if (prestada.sub)
                texto = conDato(texto, 'x_mcm_subcategoria', [prestada.sub]);
        }
        mover(l, { ...f, texto }, destino.carpeta, conNumero(f.archivo, n));
    }
    const n = l.mueve.length;
    l.titulo = `${n === 1 ? nombreFila(cat.porPath.get(l.mueve[0][0])) : cuantas(n)} a ${destino.nombre}`;
    return l;
}
export function borrar(cat, paths) {
    const l = lote(paths.length === 1 ? `${nombreFila(cat.porPath.get(paths[0]))} borrada` : `${cuantas(paths.length)} borradas`);
    for (const p of paths)
        l.pon.set(p, null);
    return l;
}
// ── Datos de varias a la vez ──
export const conDato = (texto, nombre, valores) => aplicar(texto, ponerDato(texto, nombre, valores));
function editar(cat, paths, titulo, f) {
    const l = lote('');
    for (const p of paths) {
        const x = cat.porPath.get(p);
        if (!x)
            continue;
        const t = f(x);
        if (t !== x.texto)
            l.pon.set(p, t);
    }
    l.titulo = titulo(l.pon.size);
    return l;
}
export const MARCA = {
    revisar: 'TO DO: PENDIENTE REVISIÓN ACORDES',
    acordes: '♩ REVISAR ACORDES',
};
export const ESTADOS = { '': 'Lista', revisar: 'Por revisar', acordes: 'Revisar acordes' };
export function conEstado(texto, e) {
    const d = leerDatos(texto).x_mcm_revisar ?? [];
    const otras = d.filter((v) => !TODO.test(v) && !ACORDES.test(v));
    return conDato(texto, 'x_mcm_revisar', e ? [MARCA[e], ...otras] : otras);
}
export const ponerEstado = (cat, paths, e) => editar(cat, paths, (n) => `${cuantas(n)}: ${ESTADOS[e].toLowerCase()}`, (x) => conEstado(x.texto, e));
const conTags = (texto, tags) => conDato(conDato(texto, 'tags', []), 'tag', tags);
export const etiquetar = (cat, paths, pon, quita) => editar(cat, paths, (n) => `Etiquetas en ${cuantas(n)}`, (x) => {
    const t = [...x.tags.filter((s) => !quita.includes(s)), ...pon.filter((s) => !x.tags.includes(s))];
    return t.join() === x.tags.join() ? x.texto : conTags(x.texto, t);
});
export const ponerSub = (cat, paths, sub, clave = NAVIDAD) => editar(cat, paths, (n) => `Tipo de ${cuantas(n)}`, (x) => x.categoria.clave === clave
    ? conDato(x.texto, 'x_mcm_subcategoria', sub ? [sub] : [])
    : conDato(x.texto, 'x_mcm_tambien_en', [escribirTambien([...x.tambien.filter((t) => t.categoria !== clave), { categoria: clave, sub }])]));
/** «También en» otra categoría, sin copiar la canción. `sub` null = quitarla de ahí. */
export const tambienEn = (cat, paths, clave, sub) => editar(cat, paths, (n) => `${cuantas(n)} ${sub === null ? 'ya no están' : 'también'} en ${cat.porClave.get(clave)?.nombre ?? clave}`, (x) => {
    if (x.categoria.clave === clave)
        return x.texto;
    const t = x.tambien.filter((y) => y.categoria !== clave);
    if (sub !== null)
        t.push({ categoria: clave, sub });
    return conDato(x.texto, 'x_mcm_tambien_en', t.length ? [escribirTambien(t)] : []);
});
export const ponerCampo = (cat, path, nombre, valores, titulo) => editar(cat, [path], () => titulo, (x) => conDato(x.texto, nombre, valores));
export const leerTagsJson = (a) => {
    const j = JSON.parse(a.get(TAGS) ?? '{}');
    return j.tags && !j.tags.label ? j.tags : j;
};
export const nombreTag = (s) => {
    const t = s.replace(/-/g, ' ');
    return t.charAt(0).toUpperCase() + t.slice(1);
};
const escribirTags = (t) => {
    const out = {};
    for (const k of Object.keys(t).sort()) {
        out[k] = Object.fromEntries(Object.entries(t[k]).filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false && !(Array.isArray(v) && !v.length)));
    }
    return `${JSON.stringify(out, null, 2)}\n`;
};
/** Declaradas y descubiertas, la más usada primero. Los alias cuentan como la buena. */
export function etiquetas(cat) {
    const crudo = leerTagsJson(cat.archivos);
    const de = new Map();
    for (const [k, v] of Object.entries(crudo))
        for (const a of v.alias ?? [])
            if (!crudo[a])
                de.set(a, k);
    const uso = new Map();
    for (const f of cat.filas) {
        for (const t of new Set(f.tags.map((x) => de.get(x) ?? x)))
            uso.set(t, [...(uso.get(t) ?? []), f]);
    }
    return [...new Set([...Object.keys(crudo), ...uso.keys()])]
        .map((s) => {
        const v = crudo[s] ?? {};
        return {
            slug: s, label: v.label || nombreTag(s), emoji: v.emoji ?? '', destacada: !!v.destacada, orden: v.orden ?? null, alias: v.alias ?? [],
            declarada: !!crudo[s], canciones: uso.get(s) ?? [],
        };
    })
        .sort((a, b) => b.canciones.length - a.canciones.length || a.label.localeCompare(b.label, 'es'));
}
export function cambiarEtiqueta(cat, s, v) {
    const crudo = structuredClone(leerTagsJson(cat.archivos));
    crudo[s] = { ...crudo[s], ...v };
    crudo[s].label ||= nombreTag(s);
    const l = lote(`Etiqueta «${crudo[s].label}»`);
    l.pon.set(TAGS, escribirTags(crudo));
    return l;
}
/** Quita una etiqueta del catálogo y, si se pide, de todas las canciones. */
export function borrarEtiqueta(cat, s, deLasCanciones) {
    const crudo = structuredClone(leerTagsJson(cat.archivos));
    const e = etiquetas(cat).find((x) => x.slug === s);
    const l = deLasCanciones && e ? etiquetar(cat, e.canciones.map((f) => f.path), [], [s, ...e.alias]) : lote('');
    if (crudo[s]) {
        delete crudo[s];
        l.pon.set(TAGS, escribirTags(crudo));
    }
    l.titulo = `Etiqueta «${e?.label ?? s}» borrada`;
    return l;
}
/**
 * Junta varias en una. Cambia las canciones y deja los nombres viejos como
 * alias, para que quien los escriba caiga en la buena.
 */
export function fundirEtiquetas(cat, de, en, soloAlias = false) {
    const crudo = structuredClone(leerTagsJson(cat.archivos));
    const fuera = de.filter((s) => s !== en);
    const l = soloAlias ? lote('') : editar(cat, cat.filas.map((f) => f.path), () => '', (x) => {
        if (!x.tags.some((t) => fuera.includes(t)))
            return x.texto;
        return conTags(x.texto, [...new Set(x.tags.map((t) => (fuera.includes(t) ? en : t)))]);
    });
    const alias = new Set([...(crudo[en]?.alias ?? []), ...fuera, ...fuera.flatMap((s) => crudo[s]?.alias ?? [])]);
    alias.delete(en);
    crudo[en] = { ...crudo[en], label: crudo[en]?.label || nombreTag(en), alias: [...alias].sort() };
    for (const s of fuera)
        delete crudo[s];
    l.pon.set(TAGS, escribirTags(crudo));
    l.titulo = `${fuera.length === 1 ? `«${nombreTag(fuera[0])}»` : `${fuera.length} etiquetas`} dentro de «${crudo[en].label}»`;
    return l;
}
/** Cambia el identificador: reescribe las canciones y el catálogo. */
export function renombrarEtiqueta(cat, s, nuevo) {
    const n = slug(nuevo);
    const crudo = structuredClone(leerTagsJson(cat.archivos));
    if (!n || n === s)
        return lote('');
    const l = editar(cat, cat.filas.map((f) => f.path), () => '', (x) => (x.tags.includes(s) ? conTags(x.texto, [...new Set(x.tags.map((t) => (t === s ? n : t)))]) : x.texto));
    if (crudo[s]) {
        crudo[n] = { ...crudo[n], ...crudo[s] };
        delete crudo[s];
        l.pon.set(TAGS, escribirTags(crudo));
    }
    l.titulo = `La etiqueta ${s} pasa a ser ${n}`;
    return l;
}
const VACIAS = new Set('de del la el los las un una y o a al en con por para que es mi tu su se no senor dios canto cancion'.split(' '));
const palabras = (s) => new Set(slug(s).split('-').filter((w) => w.length > 2 && !VACIAS.has(w)));
/**
 * Etiquetas que ya existen y pegan con esta canción: por el título, la letra o,
 * si no es `soloTexto`, porque casi todas las suyas son de esta categoría.
 */
export function sugerirTags(todas, titulo, letra, texto, max = 6, soloTexto = false) {
    const pt = palabras(titulo);
    const pl = palabras(texto.replace(/\[[^\]]*\]|\{[^}]*\}/g, ''));
    return todas
        .filter((e) => e.canciones.length)
        .map((e) => {
        const pe = [...palabras([e.slug, e.label, ...e.alias].join(' '))];
        let puntos = 0;
        if (pe.some((w) => pt.has(w)))
            puntos += 10;
        const en = e.canciones.filter((f) => f.letra === letra).length;
        // En la letra, el nombre entero: «justo» suelto no es «M. Teresa González Justo».
        if ([e.slug, e.label, ...e.alias].some((n) => { const p = [...palabras(n)]; return p.length > 0 && p.every((w) => pl.has(w)); }))
            puntos += 2;
        const deAqui = en >= 2 && en * 2 >= e.canciones.length;
        if (soloTexto ? puntos : deAqui || puntos)
            puntos += (4 * en) / e.canciones.length + Math.min(en, 5) * 0.4;
        return { e, puntos };
    })
        .filter((x) => x.puntos > 0)
        .sort((a, b) => b.puntos - a.puntos || b.e.canciones.length - a.e.canciones.length)
        .slice(0, max)
        .map((x) => x.e);
}
export function crear(cat, nuevas) {
    const l = lote('');
    l.paths = [];
    let titulo = '';
    for (const n of nuevas) {
        const c = cat.porLetra.get(n.letra);
        if (!c)
            continue;
        let t = `${n.texto.replace(/\r\n?/g, '\n').trimEnd()}\n`;
        titulo = leerDatos(t).title?.[0] || 'Sin título';
        if (!leerDatos(t).title)
            t = `{title: ${titulo}}\n${t}`;
        if (n.sub !== undefined)
            t = conDato(t, 'x_mcm_subcategoria', n.sub ? [n.sub] : []);
        if (n.tags?.length)
            t = conTags(t, leerTags([...(leerDatos(t).tag ?? []), ...n.tags]));
        if (n.estado !== undefined)
            t = conEstado(t, n.estado);
        const s = slugArchivo(titulo);
        let p = `songs/${c.carpeta}/${conNumero(`${s}.cho`, n.numero)}`;
        for (let k = 2; cat.archivos.has(p) || l.pon.has(p); k++)
            p = `songs/${c.carpeta}/${conNumero(`${s}_${k}.cho`, n.numero)}`;
        l.pon.set(p, t);
        l.paths.push(p);
    }
    l.titulo = l.paths.length === 1 ? `«${titulo}» añadida` : `${cuantas(l.paths.length)} añadidas`;
    return l;
}
