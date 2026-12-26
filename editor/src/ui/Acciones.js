import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Lo que se hace con una o varias canciones: lo usan el catálogo y el editor. */
import { ArrowRightLeft, CalendarHeart, ListMusic, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { almacen, recordar, useAlmacen } from '../almacen';
import { colorEvento } from '../colores';
import { reservas } from '../fuentes';
import { borrar, ESTADOS, etiquetar, etiquetas, moverACategoria, NAVIDAD, numeroLibre, ponerEstado, ponerSub, sugerirTags, tambienEn, usados, } from '../motor/catalogo';
import { Buscador, claveItem, ediciones, guardarPack, temaDe } from '../motor/repertorios';
import { avisar, hacer, ir } from '../navegar';
import { LetraColor } from './Categorias';
import { cuantas, ElegirEtiquetas, Menu, Opcion } from './piezas';
export function MenuEstado({ filas, clase, boton }) {
    const todas = filas.every((f) => f.estado === filas[0]?.estado) ? filas[0]?.estado : null;
    return (_jsx(Menu, { boton: boton, clase: clase, etiqueta: "Estado", children: (cerrar) => Object.keys(ESTADOS).map((e) => (_jsx(Opcion, { elegida: todas === e, icono: _jsx("i", { className: `punto-estado e-${e || 'lista'}` }), onClick: () => { cerrar(); hacer(ponerEstado(almacen.cat, filas.map((f) => f.path), e)); }, nota: { '': 'Se canta tal cual', revisar: 'Falta repasarla entera', acordes: 'La letra está bien' }[e], children: ESTADOS[e] }, e))) }));
}
export function PanelEtiquetas({ paths }) {
    const { cat } = useAlmacen();
    const todas = useMemo(() => etiquetas(cat), [cat]);
    const filas = paths.flatMap((p) => cat.porPath.get(p) ?? []);
    const alias = useMemo(() => new Map(todas.flatMap((e) => e.alias.map((a) => [a, e.slug]))), [todas]);
    const puestas = new Map();
    for (const f of filas)
        for (const t of new Set(f.tags.map((x) => alias.get(x) ?? x)))
            puestas.set(t, (puestas.get(t) ?? 0) + 1);
    const una = filas.length === 1 ? filas[0] : null;
    return (_jsx(ElegirEtiquetas, { todas: todas, puestas: puestas, total: filas.length, sugeridas: una ? sugerirTags(todas, una.titulo, una.letra, una.texto).filter((e) => !puestas.has(e.slug)) : [], cambiar: (s, pon) => {
            const e = todas.find((x) => x.slug === s);
            almacen.aplicar(etiquetar(almacen.cat, paths, pon ? [s] : [], pon ? [] : [s, ...(e?.alias ?? [])]));
        } }));
}
/** Elegir categoría. Para una sola, también el número. */
export function MenuMover({ filas, clase, boton }) {
    const { cat } = useAlmacen();
    const una = filas.length === 1 ? filas[0] : null;
    return (_jsx(Menu, { boton: boton ?? _jsxs(_Fragment, { children: [_jsx(ArrowRightLeft, { size: 17 }), _jsx("span", { children: "Mover" })] }), etiqueta: "Mover a otra categor\u00EDa", clase: clase, ancho: 330, children: (cerrar) => cat.categorias.map((c) => (_jsx(Opcion, { elegida: una ? una.letra === c.letra : undefined, disabled: filas.every((f) => f.letra === c.letra) && !una, icono: _jsx(LetraColor, { letra: c.letra }), nota: una && una.letra !== c.letra ? `Sería la ${numeroLibre(cat, c.letra, reservas())}` : undefined, onClick: () => { cerrar(); if (una?.letra !== c.letra)
                hacer(moverACategoria(almacen.cat, filas.map((f) => f.path), c.letra, reservas())); }, children: c.nombre }, c.letra))) }));
}
/** Todos los números de su categoría: libres, con dueño y ocupados. */
export function MapaNumeros({ letra, actual, elegir, nueva }) {
    const { cat } = useAlmacen();
    const u = usados(cat, letra);
    const r = reservas().get(letra);
    const max = Math.max(...u.keys(), ...(r?.keys() ?? []), 0) + 3;
    const [sobre, setSobre] = useState('');
    return (_jsxs("div", { className: "mapa", children: [_jsx("div", { className: "mapa-num", onPointerLeave: () => setSobre(''), children: Array.from({ length: max }, (_, i) => i + 1).map((n) => {
                    const f = u.get(n);
                    const de = r?.get(n);
                    const que = n === actual && !f ? 'Es el suyo' : f && nueva ? `${n} es de «${f.titulo}»: correría una` : n === actual ? 'Es el suyo' : f ? `${n} es de «${f.titulo}»: se cambiarían` : de ? `${n} está guardado para «${de}»` : `${n} está libre`;
                    return _jsx("button", { type: "button", className: n === actual ? 'este' : f ? 'usado' : de ? 'guardado' : 'libre', "aria-label": que, onPointerEnter: () => setSobre(que), onFocus: () => setSobre(que), onClick: () => elegir(n), children: n }, n);
                }) }), _jsx("p", { children: sobre || 'Los claros están libres.' })] }));
}
/** Añadir a un repertorio, sin salir de donde estás. */
export function MenuRepertorio({ filas, clase, boton }) {
    const a = useAlmacen();
    return (_jsx(Menu, { clase: clase, etiqueta: "A\u00F1adir a un repertorio", ancho: 320, boton: boton ?? _jsxs(_Fragment, { children: [_jsx(ListMusic, { size: 17 }), _jsx("span", { children: "A un repertorio" })] }), children: (cerrar) => {
            const b = new Buscador(a.cat);
            // Primero la edición en la que se está trabajando, y detrás lo último de los demás eventos.
            const con = ediciones(a.actual).filter((e) => e.packs.length);
            const eds = [...new Map(con.map((e) => [e.eventId ?? e.clave, con.find((x) => (x.eventId ?? x.clave) === (e.eventId ?? e.clave))])).values()].flatMap((e) => e ?? []).sort((x, y) => Number(y.clave === recordar('edicion', '')) - Number(x.clave === recordar('edicion', '')));
            if (!eds.length)
                return _jsx("p", { className: "nota", children: "Todav\u00EDa no hay repertorios." });
            return eds.map((e) => (_jsxs("section", { children: [_jsxs("p", { className: "nota", children: [_jsx("i", { className: "punto-tipo", style: { background: colorEvento(a.actual, e.eventId) } }), " ", e.titulo] }), e.packs.map((p) => {
                        const hay = new Set(p.items.flatMap((i) => (i.tipo === 'cancion' ? [claveItem(b, i)] : [])));
                        const nuevas = filas.filter((f) => !hay.has(f.path));
                        return (_jsx(Opcion, { elegida: !nuevas.length, onClick: () => {
                                cerrar();
                                if (!nuevas.length)
                                    return ir('repertorio', p.slug);
                                hacer(guardarPack({ ...p, items: [...p.items, ...nuevas.map(temaDe)] }, `${nuevas.length === 1 ? `«${nuevas[0].titulo}»` : cuantas(nuevas.length)} en «${p.title}»`));
                            }, children: p.title }, p.slug));
                    })] }, e.clave)));
        } }));
}
/** Navidad: el tipo si vive allí, o que salga también allí. */
export function MenuNavidad({ filas, clase, boton }) {
    const { cat } = useAlmacen();
    const nav = cat.porClave.get(NAVIDAD);
    if (!nav)
        return null;
    const paths = filas.map((f) => f.path);
    const dentro = filas.every((f) => f.categoria === nav);
    const subs = new Set(filas.map((f) => (f.categoria === nav ? f.sub : f.tambien.find((t) => t.categoria === NAVIDAD)?.sub ?? null)));
    const sub = subs.size === 1 ? [...subs][0] : undefined;
    return (_jsx(Menu, { clase: clase, etiqueta: dentro ? 'Tipo de villancico' : 'También en Navidad', boton: boton ?? _jsxs(_Fragment, { children: [_jsx(CalendarHeart, { size: 17 }), _jsx("span", { children: dentro ? 'Tipo' : 'Navidad' })] }), children: (cerrar) => (_jsxs(_Fragment, { children: [nav.subs.map((s) => _jsx(Opcion, { elegida: sub === s.slug, icono: _jsx("i", { className: "punto-tipo", style: { background: s.color } }), onClick: () => { cerrar(); hacer(ponerSub(almacen.cat, paths, s.slug)); }, children: s.titulo }, s.slug)), _jsx(Opcion, { elegida: sub === '', icono: _jsx("i", { className: "punto-tipo" }), onClick: () => { cerrar(); hacer(dentro ? ponerSub(almacen.cat, paths, '') : tambienEn(almacen.cat, paths, NAVIDAD, '')); }, children: "Sin tipo" }), !dentro && sub !== null && _jsxs(_Fragment, { children: [_jsx("hr", {}), _jsx(Opcion, { onClick: () => { cerrar(); hacer(tambienEn(almacen.cat, paths, NAVIDAD, null)); }, children: "Quitar de Navidad" })] })] })) }));
}
/** Borra, y quita la canción de los repertorios donde esté dejando su título. */
export function borrarCanciones(filas) {
    const l = borrar(almacen.cat, filas.map((f) => f.path));
    if (!hacer(l))
        return;
    const refs = new Set(filas.map((f) => f.ref));
    const en = ediciones(almacen.actual).flatMap((e) => [...e.packs, ...(e.listado ? [e.listado] : [])]).filter((p) => p.items.some((i) => i.tipo === 'cancion' && i.song && refs.has(i.song)));
    if (en.length)
        avisar(`${l.titulo}. Sigue apuntada en ${en.length === 1 ? `«${en[0].title}»` : `${en.length} repertorios`}.`, { titulo: 'Deshacer', hacer: () => { const t = almacen.deshacer(); if (t)
                avisar(t); } });
}
export const BotonBorrar = ({ filas, tras }) => (_jsxs("button", { type: "button", className: "peligro", onClick: () => { borrarCanciones(filas); tras?.(); }, children: [_jsx(Trash2, { size: 17 }), _jsx("span", { children: "Borrar" })] }));
