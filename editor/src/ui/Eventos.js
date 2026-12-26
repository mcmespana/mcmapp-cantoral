import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Los eventos, cada uno con su color: sus ediciones, sus repertorios y lo que se canta en ellos. */
import { ArrowLeft, CalendarPlus, Check, ChevronDown, Copy, ListChecks, Pencil, Plus, Smartphone, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { almacen, apuntar, pedir, useAlmacen } from '../almacen';
import { colorEvento, DE_EVENTO, tinte } from '../colores';
import { mostrar } from '../motor/acordes';
import { NAVIDAD } from '../motor/catalogo';
import { borrarEdicion, borrarEvento, Buscador, cambiarEvento, deLaEdicion, desdePlaylist, ediciones, enlazar, esDeNavidad, esEnsayo, eventos, guardarPack, nuevoEvento, ponerEdicion, reloj, repertorios, seCanta, slugLibre, temaDe, tiempos, veces, } from '../motor/repertorios';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ir, useAjuste } from '../navegar';
import { LetraColor } from './Categorias';
import { Cabecera, cuantas, Dialogo, Menu, Numero, Opcion, Pestanas, Vacio } from './piezas';
import { Villancicos } from './Villancicos';
export const rutaEdicion = (id, year) => (id && year ? `${id}/${year}` : 'sueltos');
const dia = (f = '') => { const [y, m, d] = f.split('-').map(Number); return d ? new Date(y, m - 1, d).toLocaleDateString('es', { day: 'numeric', month: 'long' }) : ''; };
const nCanciones = (p) => p.items.filter((i) => i.tipo === 'cancion').length;
export function Eventos({ parte }) {
    const [id, anio, cual] = parte.split('/');
    if (id === 'sueltos')
        return _jsx(Sueltos, {});
    if (id && anio)
        return _jsx(UnaEdicion, { id: id, year: Number(anio), canciones: cual === 'canciones' }, `${id}/${anio}`);
    return _jsx(Todos, {});
}
// ── Todos los eventos ──
function Todos() {
    const { cat } = useAlmacen();
    const evs = useMemo(() => eventos(cat.archivos), [cat]);
    const eds = useMemo(() => ediciones(cat.archivos), [cat]);
    const b = useMemo(() => new Buscador(cat), [cat]);
    const [dialogo, setDialogo] = useState(null);
    const sueltos = eds.filter((e) => !e.eventId);
    const ultima = (id) => Math.max(0, ...eds.filter((e) => e.eventId === id).map((e) => e.year ?? 0));
    const ids = Object.keys(evs).sort((x, y) => ultima(y) - ultima(x) || evs[x].title.localeCompare(evs[y].title, 'es'));
    return (_jsxs("div", { className: "pagina", children: [_jsxs(Cabecera, { seccion: "eventos", children: [_jsx("span", { className: "hueco-flex" }), _jsxs("button", { type: "button", className: "principal", onClick: () => setDialogo({}), children: [_jsx(CalendarPlus, { size: 18 }), "Evento nuevo"] })] }), _jsxs("div", { className: "rollo con-margen", children: [!ids.length && _jsx(Vacio, { titulo: "Todav\u00EDa no hay ning\u00FAn evento", children: _jsx("p", { children: "Un concierto, una Pascua, un encuentro: cada uno con su color, sus a\u00F1os y sus repertorios." }) }), _jsx("ul", { className: "eventos", children: ids.map((id) => {
                            const suyas = eds.filter((e) => e.eventId === id).sort((x, y) => (y.year ?? 0) - (x.year ?? 0));
                            const [e, ...antes] = suyas;
                            const datos = evs[id].editions[String(e?.year)];
                            return (_jsxs("li", { className: "evento tinte", style: tinte(colorEvento(cat.archivos, id)), children: [_jsxs("header", { children: [_jsx("h2", { children: evs[id].title }), _jsx("button", { type: "button", className: "icono", "aria-label": `Editar ${evs[id].title}`, title: "Nombre, color y coro", onClick: () => setDialogo({ de: id }), children: _jsx(Pencil, { size: 18 }) }), evs[id].choir && _jsx("p", { children: evs[id].choir?.name })] }), e ? (_jsxs(_Fragment, { children: [_jsxs("a", { className: "edicion", href: enlace('eventos', rutaEdicion(id, e.year)), children: [_jsx("strong", { children: e.year }), _jsx("span", { children: [dia(datos?.date), datos?.place].filter(Boolean).join(', ') || cuantas(e.packs.length, 'repertorio', 'repertorios') })] }), e.packs.length > 0 ? _jsx("div", { className: "pildoras", children: e.packs.map((p) => _jsxs("a", { className: "pildora", href: enlace('repertorio', p.slug), children: [_jsx("span", { children: p.title }), _jsxs("small", { children: [cuantas(nCanciones(p)), nCanciones(p) > 0 && `, ${reloj(tiempos(b, p).total)}`] })] }, p.slug)) }) : _jsx("p", { className: "nota", children: "Sin repertorios todav\u00EDa." })] })) : _jsx("p", { className: "nota", children: "Todav\u00EDa no tiene ninguna edici\u00F3n." }), _jsxs("footer", { children: [antes.map((x) => _jsx("a", { className: "boton", href: enlace('eventos', rutaEdicion(id, x.year)), children: x.year }, x.clave)), _jsxs("button", { type: "button", onClick: () => setDialogo({ edicion: id }), children: [_jsx(Plus, { size: 17 }), "Otro a\u00F1o"] })] })] }, id));
                        }) }), sueltos.length > 0 && _jsx("p", { className: "con-aire", children: _jsxs("a", { href: enlace('eventos', 'sueltos'), children: [cuantas(sueltos.reduce((n, e) => n + e.packs.length + (e.listado ? 1 : 0), 0), 'repertorio', 'repertorios'), " sin evento"] }) })] }), dialogo && (dialogo.edicion ? _jsx(DialogoEdicion, { id: dialogo.edicion, cerrar: () => setDialogo(null) }) : _jsx(DialogoEvento, { id: dialogo.de, cerrar: () => setDialogo(null) }))] }));
}
function DialogoEvento({ id, cerrar }) {
    const a = almacen.actual;
    const evs = eventos(a);
    const ev = id ? evs[id] : undefined;
    const usados = Object.keys(evs).map((k) => colorEvento(a, k));
    const [f, setF] = useState({
        titulo: ev?.title ?? '', coro: ev?.choir?.name ?? '', categoria: ev ? (esDeNavidad(ev) ? NAVIDAD : '') : '',
        color: ev ? colorEvento(a, id) : (DE_EVENTO.find(([c]) => !usados.includes(c)) ?? DE_EVENTO[0])[0],
        anio: String(new Date().getFullYear()), sitio: '', fecha: '',
    });
    const pon = (x) => setF({ ...f, ...x });
    const anio = Number(f.fecha.slice(0, 4) || f.anio);
    const vale = f.titulo.trim() && (ev || (anio >= 2000 && anio <= 2100));
    const conPacks = !!id && repertorios(a).some((p) => p.eventId === id);
    const guardar = () => {
        if (!vale)
            return;
        if (id) {
            hacer(cambiarEvento(a, id, f));
            return cerrar();
        }
        const l = nuevoEvento(a, f);
        // De una vez, para que se deshaga de una vez.
        for (const [k, v] of ponerEdicion(new Map([...a, ...l.pon]), l.id, anio, f.sitio, f.fecha).pon)
            l.pon.set(k, v);
        hacer(l);
        cerrar();
        ir('eventos', rutaEdicion(l.id, anio));
    };
    return (_jsx(Dialogo, { titulo: ev ? 'Editar el evento' : 'Evento nuevo', cerrar: cerrar, pie: _jsxs(_Fragment, { children: [id && _jsxs("button", { type: "button", className: "peligro", disabled: conPacks, title: conPacks ? 'Primero hay que borrar sus repertorios' : undefined, onClick: () => { hacer(borrarEvento(a, id)); cerrar(); ir('eventos'); }, children: [_jsx(Trash2, { size: 17 }), "Borrar"] }), _jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", className: "principal", disabled: !vale, onClick: guardar, children: ev ? 'Guardar' : 'Crear' })] }), children: _jsxs("form", { className: "campos-dialogo", onSubmit: (e) => { e.preventDefault(); guardar(); }, children: [_jsxs("label", { className: "entero", children: [_jsx("span", { children: "C\u00F3mo se llama" }), _jsx("input", { value: f.titulo, "data-foco": true, placeholder: "Vigilia Pascual, Concierto de fin de curso\u2026", onChange: (e) => pon({ titulo: e.target.value }) })] }), _jsxs("div", { className: "entero campo-suelto", role: "radiogroup", "aria-label": "Color", children: [_jsx("span", { children: "Color" }), _jsx("div", { className: "muestras", children: DE_EVENTO.map(([c, n]) => _jsx("button", { type: "button", role: "radio", "aria-checked": f.color === c, "aria-label": n, title: n, className: "tinte", style: tinte(c), onClick: () => pon({ color: c }), children: f.color === c && _jsx(Check, { size: 20 }) }, c)) })] }), !ev && _jsxs(_Fragment, { children: [_jsxs("label", { children: [_jsx("span", { children: "Fecha" }), _jsx("input", { type: "date", value: f.fecha, onChange: (e) => pon({ fecha: e.target.value }) })] }), !f.fecha && _jsxs("label", { children: [_jsx("span", { children: "O solo el a\u00F1o" }), _jsx("input", { value: f.anio, inputMode: "numeric", onChange: (e) => pon({ anio: e.target.value }) })] }), _jsxs("label", { children: [_jsx("span", { children: "Lugar" }), _jsx("input", { value: f.sitio, onChange: (e) => pon({ sitio: e.target.value }) })] })] }), _jsxs("label", { children: [_jsx("span", { children: "Coro" }), _jsx("input", { value: f.coro, onChange: (e) => pon({ coro: e.target.value }) })] }), _jsxs("label", { children: [_jsx("span", { children: "Qu\u00E9 canciones se ofrecen al montarlo" }), _jsxs("select", { value: f.categoria, onChange: (e) => pon({ categoria: e.target.value }), children: [_jsx("option", { value: "", children: "Todo el cantoral" }), _jsx("option", { value: NAVIDAD, children: "Las de Navidad" })] })] }), _jsx("button", { type: "submit", hidden: true })] }) }));
}
function DialogoEdicion({ id, year, cerrar }) {
    const a = almacen.actual;
    const ev = eventos(a)[id];
    const ed = year ? ev.editions[String(year)] : undefined;
    const siguiente = Math.max(new Date().getFullYear() - 1, ...Object.keys(ev.editions).map(Number)) + 1;
    const [f, setF] = useState({ anio: String(year ?? siguiente), sitio: ed?.place ?? '', fecha: ed?.date ?? '' });
    const anio = year ?? Number(f.anio);
    const repe = !year && !!ev.editions[String(anio)];
    const vale = anio >= 2000 && anio <= 2100 && !repe;
    const conPacks = !!year && repertorios(a).some((p) => p.eventId === id && p.year === year);
    const guardar = () => {
        if (!vale)
            return;
        hacer(ponerEdicion(a, id, anio, f.sitio, f.fecha));
        cerrar();
        ir('eventos', rutaEdicion(id, anio));
    };
    return (_jsx(Dialogo, { titulo: year ? `${ev.title} ${year}` : `Otro año de ${ev.title}`, cerrar: cerrar, pie: _jsxs(_Fragment, { children: [year && _jsxs("button", { type: "button", className: "peligro", disabled: conPacks, title: conPacks ? 'Primero hay que borrar sus repertorios' : undefined, onClick: () => { hacer(borrarEdicion(a, id, year)); cerrar(); ir('eventos'); }, children: [_jsx(Trash2, { size: 17 }), "Borrar este a\u00F1o"] }), _jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", className: "principal", disabled: !vale, onClick: guardar, children: year ? 'Guardar' : 'Crear' })] }), children: _jsxs("form", { className: "campos-dialogo", onSubmit: (e) => { e.preventDefault(); guardar(); }, children: [!year && _jsxs("label", { children: [_jsx("span", { children: repe ? 'Ese año ya está' : 'Año' }), _jsx("input", { value: f.anio, inputMode: "numeric", "data-foco": true, "aria-invalid": repe, onChange: (e) => setF({ ...f, anio: e.target.value }) })] }), _jsxs("label", { children: [_jsx("span", { children: "Fecha" }), _jsx("input", { type: "date", value: f.fecha, onChange: (e) => setF({ ...f, fecha: e.target.value, ...(year || !e.target.value ? {} : { anio: e.target.value.slice(0, 4) }) }) })] }), _jsxs("label", { className: year ? undefined : 'entero', children: [_jsx("span", { children: "Lugar" }), _jsx("input", { value: f.sitio, onChange: (e) => setF({ ...f, sitio: e.target.value }) })] }), _jsx("button", { type: "submit", hidden: true })] }) }));
}
// ── Una edición ──
function UnaEdicion({ id, year, canciones }) {
    const { cat } = useAlmacen();
    const [dialogo, setDialogo] = useState('');
    const ev = eventos(cat.archivos)[id];
    const eds = useMemo(() => ediciones(cat.archivos), [cat]);
    const ed = eds.find((e) => e.eventId === id && e.year === year);
    // Al añadir una canción a un repertorio, se ofrece primero la última edición abierta.
    useEffect(() => { apuntar('edicion', `${id}|${year}`); }, [id, year]);
    if (!ed)
        return _jsx(Vacio, { titulo: "Este evento ya no est\u00E1", children: _jsx("a", { className: "boton", href: enlace('eventos'), children: "Ver todos" }) });
    const datos = ev?.editions[String(year)];
    const deEl = eds.filter((e) => e.eventId === id).sort((x, y) => (y.year ?? 0) - (x.year ?? 0));
    const color = colorEvento(cat.archivos, id);
    const nav = esDeNavidad(ev);
    return (_jsxs("div", { className: "pagina", children: [_jsxs(Cabecera, { seccion: "eventos", titulo: ev?.title ?? ed.titulo, color: color, antes: _jsx("a", { className: "boton icono", href: enlace('eventos'), "aria-label": "Todos los eventos", title: "Todos los eventos", children: _jsx(ArrowLeft, { size: 20 }) }), children: [_jsx(Menu, { clase: "como-campo anio", etiqueta: "A\u00F1o", boton: _jsxs(_Fragment, { children: [year, _jsx(ChevronDown, { size: 15 })] }), children: (cerrar) => (_jsxs(_Fragment, { children: [deEl.map((e) => _jsx(Opcion, { elegida: e === ed, nota: cuantas(e.packs.length, 'repertorio', 'repertorios'), onClick: () => { cerrar(); ir('eventos', rutaEdicion(id, e.year) + (canciones ? '/canciones' : '')); }, children: e.year }, e.clave)), _jsx("hr", {}), _jsx(Opcion, { icono: _jsx(CalendarPlus, { size: 17 }), onClick: () => { cerrar(); setDialogo('otra'); }, children: "Otro a\u00F1o" })] })) }), _jsx(Pestanas, { nombre: ev?.title ?? 'Evento', valor: canciones ? 'canciones' : 'repertorios', cambiar: (v) => ir('eventos', rutaEdicion(id, year) + (v === 'canciones' ? '/canciones' : '')), opciones: [['repertorios', 'Repertorios'], ['canciones', nav ? 'Villancicos' : 'Canciones']] }), _jsx("span", { className: "hueco-flex" }), ev && _jsxs("button", { type: "button", "aria-label": "Editar el evento", onClick: () => setDialogo('evento'), children: [_jsx(Pencil, { size: 17 }), _jsx("span", { children: "Editar" })] })] }), _jsxs("p", { className: "cuando", children: [_jsxs("button", { type: "button", onClick: () => setDialogo('edicion'), children: [[dia(datos?.date), datos?.place].filter(Boolean).join(', ') || 'Poner la fecha y el lugar', _jsx(Pencil, { size: 14 })] }), ev?.choir && _jsx("span", { children: ev.choir.name })] }), !canciones ? _jsx(Repertorios, { ed: ed, eds: eds, nav: nav, playlist: () => setDialogo('playlist') }) : nav ? _jsx(Villancicos, { ed: ed }) : _jsx(LasQueSeCantan, { ed: ed }), dialogo === 'evento' && _jsx(DialogoEvento, { id: id, cerrar: () => setDialogo('') }), (dialogo === 'edicion' || dialogo === 'otra') && _jsx(DialogoEdicion, { id: id, year: dialogo === 'edicion' ? year : undefined, cerrar: () => setDialogo('') }), dialogo === 'playlist' && _jsx(DePlaylist, { ed: ed, cerrar: () => setDialogo('') })] }));
}
/** Los que no son de ningún evento. */
function Sueltos() {
    const { cat } = useAlmacen();
    const eds = useMemo(() => ediciones(cat.archivos), [cat]);
    const ed = { clave: '', titulo: 'Sin evento', packs: eds.filter((e) => !e.eventId).flatMap((e) => [...e.packs, ...(e.listado ? [e.listado] : [])]), listado: null };
    return (_jsxs("div", { className: "pagina", children: [_jsx(Cabecera, { seccion: "eventos", titulo: "Sin evento", color: "#8a879a", antes: _jsx("a", { className: "boton icono", href: enlace('eventos'), "aria-label": "Todos los eventos", children: _jsx(ArrowLeft, { size: 20 }) }) }), _jsx(Repertorios, { ed: ed, eds: eds, nav: false })] }));
}
/** Un repertorio nuevo en esta edición, y a montarlo. */
function crearRepertorio(ed, titulo, items = [], mas = {}) {
    const a = almacen.actual;
    const p = { slug: slugLibre(a, [titulo, ed?.year].filter(Boolean).join(' ')), targetMinutes: 60, ...(ed?.eventId && ed.year ? deLaEdicion(a, ed.eventId, ed.year) : {}), ...mas, title: titulo, items };
    if (hacer(guardarPack(enlazar(new Buscador(almacen.cat), p), `Repertorio «${titulo}»`)))
        ir('repertorio', p.slug);
}
function Repertorios({ ed, eds, nav, playlist }) {
    const { cat } = useAlmacen();
    const b = useMemo(() => new Buscador(cat), [cat]);
    const nombre = `Repertorio ${ed.packs.filter(seCanta).length + 1}`;
    return (_jsxs("div", { className: "rollo con-margen", children: [!ed.packs.length && _jsx(Vacio, { titulo: "Todav\u00EDa no tiene repertorios", children: _jsx("p", { children: "Empieza uno en blanco, o copia el de otro a\u00F1o y c\u00E1mbialo." }) }), _jsxs("div", { className: "fila-mandos mandos-evento", children: [_jsxs("button", { type: "button", className: "principal", onClick: () => crearRepertorio(ed, nombre), children: [_jsx(Plus, { size: 18 }), "Repertorio nuevo"] }), _jsx(Menu, { boton: _jsxs(_Fragment, { children: [_jsx(Copy, { size: 17 }), "Copiar uno"] }), ancho: 330, children: (cerrar) => eds.filter((e) => e.packs.length).map((e) => (_jsxs("section", { children: [_jsxs("p", { className: "nota", children: [_jsx("i", { className: "punto-tipo", style: { background: colorEvento(cat.archivos, e.eventId) } }), " ", e.titulo] }), e.packs.map((p) => _jsx(Opcion, { nota: cuantas(nCanciones(p)), onClick: () => {
                                        cerrar();
                                        crearRepertorio(ed, e === ed ? `${p.title} (copia)` : p.title, p.items, { targetMinutes: p.targetMinutes, notes: p.notes, defaultDuration: p.defaultDuration, start: p.start, ...(e === ed ? {} : { order: p.order }) });
                                    }, children: p.title }, p.slug))] }, e.clave))) }), playlist && _jsxs("button", { type: "button", onClick: playlist, children: [_jsx(Smartphone, { size: 17 }), "Desde una playlist de la app"] }), ed.listado ? _jsxs("a", { className: "boton", href: enlace('repertorio', ed.listado.slug), children: [_jsx(ListChecks, { size: 17 }), "Listado general"] })
                        : nav && ed.eventId && ed.year && _jsxs("button", { type: "button", onClick: () => {
                                const suyas = cat.filas.filter((f) => f.categoria.clave === NAVIDAD);
                                crearRepertorio(ed, 'Listado general', suyas.map((f) => ({ ...temaDe(f), ...(f.numero === null ? {} : { n: f.numero }) })), { listado: true, notes: 'Todas las canciones de la edición. Las grises no se cantan este año.' });
                            }, children: [_jsx(ListChecks, { size: 17 }), "Hacer el listado general"] })] }), _jsx("ul", { className: "repertorios", children: ed.packs.map((p) => {
                    const t = tiempos(b, p);
                    const sin = p.items.filter((i) => i.tipo === 'cancion' && !b.fila(i)).length;
                    const obj = p.targetMinutes * 60;
                    const canta = p.items.flatMap((i) => (i.tipo === 'cancion' ? [b.fila(i)?.titulo ?? ''] : [])).filter(Boolean);
                    return (_jsxs("li", { className: esEnsayo(p) ? 'repertorio ensayo' : 'repertorio', children: [_jsx(Numero, { valor: p.order ?? null, etiqueta: `Orden de ${p.title}`, poner: (k) => hacer(guardarPack({ ...p, order: k }, `«${p.title}» es el ${k}`)) }), _jsxs("a", { href: enlace('repertorio', p.slug), className: "abre", children: [_jsxs("span", { className: "tit", children: [p.title, _jsxs("small", { children: [cuantas(nCanciones(p)), esEnsayo(p) && ', ensayo', !ed.eventId && p.event && `, ${p.event}`, p.date && `, ${dia(p.date)}`, p.start && ` a las ${p.start}`, sin > 0 && `, ${sin} sin encontrar`] })] }), canta.length > 1 && _jsxs("span", { className: "de-que-va", children: ["Empieza con ", canta[0], " y acaba con ", canta.at(-1)] }), _jsx("span", { className: "barra-tiempo", title: `Objetivo: ${p.targetMinutes} min`, children: _jsx("i", { style: { width: `${Math.min(100, (100 * t.total) / obj)}%` }, className: t.total > obj ? 'pasa' : '' }) }), _jsxs("span", { className: "tiempo", children: [t.aprox && 'sobre ', reloj(t.total)] })] })] }, p.slug));
                }) })] }));
}
/** Todo lo que suena en una edición, y cuántas veces. */
function LasQueSeCantan({ ed }) {
    const { cat } = useAlmacen();
    const [notacion] = useAjuste('notacion', 'ES');
    const b = useMemo(() => new Buscador(cat), [cat]);
    const todas = useMemo(() => [...veces(b, ed.packs)].map(([k, v]) => ({ k, v, f: cat.porPath.get(k) })).sort((x, y) => y.v.n - x.v.n || x.v.titulo.localeCompare(y.v.titulo, 'es')), [b, cat, ed]);
    const cola = todas.flatMap((x) => (x.f ? [x.k] : []));
    return (_jsxs("div", { className: "rollo", children: [!todas.length && _jsx(Vacio, { titulo: "A\u00FAn no hay canciones", children: _jsx("p", { children: "Aqu\u00ED saldr\u00E1n todas las que pongas en sus repertorios." }) }), _jsx("ul", { className: "lista-suelta", children: todas.map(({ k, v, f }) => (_jsxs("li", { className: "cancion", children: [f ? _jsx(LetraColor, { letra: f.letra, titulo: f.categoria.nombre }) : _jsx("span", { className: "numero" }), f ? _jsx("a", { className: "abre", href: enlace('cancion', k.replace(/^songs\//, '')), onClick: (e) => { if (e.metaKey || e.ctrlKey)
                                return; e.preventDefault(); abrirCancion(k, cola); }, children: _jsxs("span", { className: "tit", children: [f.titulo, _jsx("small", { children: v.en.join(', ') })] }) })
                            : _jsx("span", { className: "abre", children: _jsxs("span", { className: "tit", children: [v.titulo, _jsx("small", { className: "malo-texto", children: "No est\u00E1 en el cantoral" })] }) }), _jsxs("span", { className: "veces", children: [v.n, " ", v.n === 1 ? 'vez' : 'veces'] }), _jsx("span", { className: "tono-fila", children: f?.tono && mostrar(f.tono, notacion) })] }, k))) })] }));
}
function DePlaylist({ ed, cerrar }) {
    const [codigo, setCodigo] = useState('');
    const [va, setVa] = useState(false);
    const traer = async () => {
        const c = /(\d{4})(?!\d)/.exec(codigo.replace(/\s/g, ''))?.[1] ?? codigo.trim();
        setVa(true);
        try {
            const r = await pedir(`/api/editor/playlist/${encodeURIComponent(c)}`);
            const { items, faltan } = desdePlaylist(new Buscador(almacen.cat), r.playlist);
            cerrar();
            crearRepertorio(ed, String(r.playlist.name ?? '').trim() || `Playlist ${c}`, items);
            if (faltan.length)
                avisar(`${faltan.length === 1 ? `No he encontrado «${faltan[0]}»` : `No he encontrado ${faltan.length}`}: te lo marco en la lista.`);
        }
        catch (e) {
            avisarFallo(e);
        }
        finally {
            setVa(false);
        }
    };
    return (_jsx(Dialogo, { titulo: "Desde una playlist de la app", cerrar: cerrar, ancho: 420, pie: _jsxs(_Fragment, { children: [_jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", className: "principal", disabled: !codigo.trim() || va, onClick: traer, children: va ? 'Buscándola…' : 'Traerla' })] }), children: _jsx("div", { className: "campos-dialogo", children: _jsxs("label", { className: "entero", children: [_jsx("span", { children: "El c\u00F3digo de cuatro cifras, o el enlace" }), _jsx("input", { value: codigo, inputMode: "text", "data-foco": true, onChange: (e) => setCodigo(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && codigo.trim())
                            void traer(); } })] }) }) }));
}
