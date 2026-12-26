import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Todas las canciones: buscarlas, ordenarlas arrastrando y cambiarlas de muchas en muchas. */
import { useCompaneros } from '../companeros';
import { BetweenHorizontalStart, CircleDot, FoldVertical, GripVertical, Link2, ListPlus, MoreHorizontal, Music, Pencil, Plus, Search, SlidersHorizontal, Tag, X } from 'lucide-react';
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { almacen, useAlmacen } from '../almacen';
import { tinteCategoria } from '../colores';
import { reservas, useFuentes } from '../fuentes';
import { mostrar } from '../motor/acordes';
import { abrirHueco, cerrarHueco, colocar, compactar, ESTADOS, etiquetas, moverACategoria, NAVIDAD, numerar, usados, ponerCampo, } from '../motor/catalogo';
import { leerDatos } from '../motor/cancion';
import { TIPOS } from '../motor/enlaces';
import { buscable, conDe, filtrar, filtroDe, hayFiltro, MEDIOS, SIN_FILTRO } from '../motor/filtrar';
import { abrirCancion, avisar, dejarCatalogo, enlace, hacer, ir, ponerCola, ponerCon, useAjuste, useAncho, useRuta } from '../navegar';
import { BotonBorrar, MenuEstado, MenuMover, MenuNavidad, MenuRepertorio, PanelEtiquetas } from './Acciones';
import { Categorias, LetraColor } from './Categorias';
import { Escalera } from './Escalera';
import { Enlaces } from './Ficha';
import { Hoja } from './Hoja';
import { Caras } from './Gente';
import { Cabecera, cuantas, Menu, Numero, Opcion, Vacio } from './piezas';
/** Al volver, cada filtro sigue por donde iba. */
const alturas = new Map();
const deFiltro = (f) => enlace('canciones', '', conDe(f));
let miradaViva = '';
const DIRECTOS = { revisar: { estado: 'revisar' }, acordes: { estado: 'acordes' }, cambios: { solo: 'cambios' }, 'sin-video': { medio: 'sin-video' }, 'sin-audio': { medio: 'sin-audio' } };
/** Los vídeos y audios, sin abrir la canción. */
function EnlaceRapido({ f, boton }) {
    return (_jsx(Menu, { clase: "boton-medios", etiqueta: `Vídeos y audios de ${f.titulo}`, ancho: 440, boton: boton, children: () => (_jsxs("div", { className: "menu-campos", children: [_jsx(Enlaces, { datos: leerDatos(f.texto), poner: (n, v) => hacer(ponerCampo(almacen.cat, f.path, n, v, `${TIPOS[n]} en «${f.titulo}»`)) }), _jsx("a", { href: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${f.titulo} ${f.autor}`)}`, target: "_blank", rel: "noreferrer", children: "Buscarla en YouTube" })] })) }));
}
const FilaCancion = memo(function FilaCancion({ f, suelta, tags, notacion, marcada, tocada, ordenable, linea, llevada, estrecho, caben, principio, mirada, con, mirar, marcar, abrir, coger }) {
    const sub = f.categoria.subs.find((s) => s.slug === f.sub);
    const n = f.medios;
    const enlaces = (n.video ? 1 : 0) + n.youtube + n.audio + n.spotify + n.drive + n.otro;
    return (_jsxs("li", { className: ['cancion', marcada && 'marcada-c', llevada && 'llevada', mirada && 'mirada', linea && `cae-${linea}`].filter(Boolean).join(' '), "data-path": f.path, onPointerEnter: (e) => { if (e.pointerType === 'mouse')
            mirar(f.path); }, children: [_jsx("label", { className: "marca", children: _jsx("input", { type: "checkbox", checked: marcada, "aria-label": `Elegir ${f.titulo}`, onChange: (e) => marcar(f.path, e.nativeEvent.shiftKey) }) }), _jsx("span", { className: "agarre", onPointerDown: ordenable ? (e) => coger(e, f) : undefined, "aria-hidden": true, style: ordenable ? undefined : { visibility: 'hidden' }, children: _jsx(GripVertical, { size: 16 }) }), suelta && _jsx(LetraColor, { letra: f.letra, titulo: f.categoria.nombre }), _jsx(Numero, { valor: f.numero, etiqueta: `Número de ${f.titulo}`, poner: (k) => hacer(numerar(almacen.cat, f.path, k)) }), _jsx("a", { className: "abre", href: enlace('cancion', f.path.replace(/^songs\//, '')), onClick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey)
                    return; e.preventDefault(); abrir(f.path); }, children: _jsxs("span", { className: "tit", children: [_jsxs("span", { className: "nombre", children: [_jsx("span", { children: f.titulo }), _jsx(Caras, { gente: con })] }), f.autor && _jsx("small", { children: f.autor }), principio && _jsx("small", { className: "principio", children: buscable(f).empieza })] }) }), !estrecho && (_jsxs("span", { className: "cosas", children: [sub && _jsxs("span", { className: "tipo", children: [_jsx("i", { className: "punto-tipo", style: { background: sub.color } }), sub.corto || sub.titulo] }), f.categoria.clave !== NAVIDAD && f.tambien.some((t) => t.categoria === NAVIDAD) && _jsx("span", { className: "tipo", children: "Tambi\u00E9n en Navidad" }), f.tags.slice(0, caben).map((t) => _jsx("span", { className: "tag", children: tags.get(t)?.label ?? t }, t)), caben > 0 && f.tags.length > caben && _jsxs("span", { className: "tag", title: f.tags.slice(caben).map((t) => tags.get(t)?.label ?? t).join(', '), children: ["+", f.tags.length - caben] })] })), !estrecho && _jsx(EnlaceRapido, { f: f, boton: _jsxs("span", { className: "medios", children: [buscable(f).partitura && _jsx(Music, { size: 15, "aria-label": "Con partitura" }), enlaces > 0 && _jsxs("span", { title: cuantas(enlaces, 'enlace', 'enlaces'), children: [_jsx(Link2, { size: 15 }), enlaces > 1 && enlaces] }), !enlaces && _jsx(Plus, { size: 15, className: "mas" })] }) }), _jsxs("span", { className: "tono-fila", children: [f.tono && mostrar(f.tono, notacion), f.capo > 0 && _jsxs("small", { children: ["C", f.capo] })] }), _jsx(MenuEstado, { filas: [f], clase: `estado-fila${f.estado ? '' : ' lista'}`, boton: _jsxs(_Fragment, { children: [_jsx("i", { className: `punto-estado e-${f.estado || 'lista'}` }), !estrecho && _jsx("span", { children: ESTADOS[f.estado] })] }) }), tocada && _jsx("span", { className: "tocada", title: "Con cambios sin publicar" })] }));
});
function Hueco({ letra, n, hasta }) {
    const de = reservas().get(letra)?.get(n);
    return (_jsxs("li", { className: "hueco-num", "data-hueco": n, "data-letra": letra, children: [_jsx("span", { className: "numero", children: hasta > n ? `${n}–${hasta}` : n }), _jsx("span", { className: "tit", children: de ? `Guardado para «${de}»` : hasta > n ? 'Libres' : 'Libre' }), de ? _jsx("a", { className: "boton", href: enlace('traer', letra === almacen.cat.porClave.get(NAVIDAD)?.letra ? 'navidad' : 'word'), children: "Traerla" })
                : _jsx("button", { type: "button", onClick: () => hacer(cerrarHueco(almacen.cat, letra, n, hasta)), children: "Cerrar" })] }));
}
const NADIE = [];
export function Catalogo({ filtro: pedido }) {
    const a = useAlmacen();
    const { cat } = a;
    const { fuentes, cotejo } = useFuentes();
    const { gente } = useCompaneros();
    const acompanadas = useMemo(() => {
        const m = new Map();
        for (const g of gente)
            for (const p of new Set([g.sitio, ...g.toca]))
                if (p)
                    m.set(p, [...(m.get(p) ?? []), g]);
        return m;
    }, [gente]);
    const ancho = useAncho();
    const estrecho = ancho < 900;
    const conColumna = ancho >= 1080;
    const conHoja = ancho >= 1240;
    const [notacion] = useAjuste('notacion', 'ES');
    const { con } = useRuta();
    const f = useMemo(() => filtroDe(con), [con]);
    const [marcadas, setMarcadas] = useState(new Set());
    const ultimaMarca = useRef('');
    const [soltar, setSoltar] = useState(null);
    const caja = useRef(null);
    const columna = useRef(null);
    const [mirada, setMirada] = useState(miradaViva);
    const cambia = (x) => {
        const y = { ...f, ...x };
        alturas.delete(deFiltro(y));
        ponerCon(conDe(y), 'busca' in x && x !== SIN_FILTRO ? 'teclea' : 'paso');
    };
    // Los atajos de otras pantallas, y los enlaces de antes: `#/canciones/revisar`, `#/canciones/A`.
    useLayoutEffect(() => {
        if (!pedido)
            return;
        const d = DIRECTOS[pedido] ?? (cat.porLetra.has(pedido) ? { letra: pedido } : pedido.startsWith('etiqueta-') ? { tag: pedido.slice(9) } : {});
        ir('canciones', '', true, conDe({ ...SIN_FILTRO, ...d }));
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [pedido]);
    const todas = useMemo(() => etiquetas(cat), [cat]);
    const tags = useMemo(() => new Map(todas.flatMap((e) => [e.slug, ...e.alias].map((s) => [s, e]))), [todas]);
    const cambios = useMemo(() => new Set(a.pendientes().map((p) => p.path)), [a, cat]);
    const enWord = useMemo(() => new Set(cotejo ? [...cotejo.word.values()].flatMap((s) => ('fila' in s && s.fila ? [s.fila.path] : [])) : []), [cotejo]);
    const x = useDeferredValue(f);
    const salen = useMemo(() => filtrar(cat, x, { alias: new Map(todas.flatMap((e) => e.alias.map((s) => [s, e.slug]))), cambios, mano: (y) => !enWord.has(y.path) }), [cat, x, todas, cambios, enWord]);
    useEffect(() => {
        dejarCatalogo(deFiltro(x));
        caja.current?.scrollTo(0, alturas.get(deFiltro(x)) ?? 0);
    }, [x]);
    const agrupa = x.orden === 'numero' && !x.busca;
    // Con filtros que se saltan canciones, arrastrar entre dos no diría dónde.
    const ordenable = agrupa && !x.baja && !x.estado && !x.medio && !x.tag && !x.solo;
    const grupos = useMemo(() => {
        if (!agrupa)
            return [{ c: null, filas: salen }];
        return cat.categorias.map((c) => ({ c, filas: salen.filter((y) => y.categoria === c) })).filter((g) => g.filas.length || (ordenable && (!x.letra || x.letra === g.c.letra)));
    }, [agrupa, ordenable, salen, cat, x.letra]);
    useEffect(() => {
        // Lo que ya no existe deja de estar elegido.
        setMarcadas((m) => ([...m].every((p) => cat.porPath.has(p)) ? m : new Set([...m].filter((p) => cat.porPath.has(p)))));
    }, [cat]);
    const refSalen = useRef(salen);
    refSalen.current = salen;
    const marcar = useCallback((p, rango) => {
        const desde = ultimaMarca.current;
        ultimaMarca.current = p;
        setMarcadas((m) => {
            const s = new Set(m);
            const orden = refSalen.current.map((y) => y.path);
            const [i, j] = [orden.indexOf(desde), orden.indexOf(p)];
            if (rango && i >= 0)
                for (const q of orden.slice(Math.min(i, j), Math.max(i, j) + 1))
                    s.add(q);
            else if (!s.delete(p))
                s.add(p);
            return s;
        });
    }, []);
    const abrir = useCallback((p) => {
        miradaViva = p;
        abrirCancion(p, refSalen.current.map((y) => y.path));
    }, []);
    // ── Mirar sin abrir: al pasar el ratón por encima, o con las flechas ──
    const espera = useRef(0);
    const quietoDesde = useRef(0);
    const mirar = useCallback((p) => {
        clearTimeout(espera.current);
        // Al moverse con las flechas la lista corre por debajo del ratón, y eso no es mirar.
        if (performance.now() - quietoDesde.current < 400)
            return;
        espera.current = window.setTimeout(() => setMirada((miradaViva = p)), 130);
    }, []);
    const enMira = salen.find((y) => y.path === mirada) ?? salen[0];
    const mueveMirada = (d) => {
        const i = enMira ? salen.indexOf(enMira) : -1;
        const y = salen[Math.max(0, Math.min(salen.length - 1, i + d))];
        if (!y)
            return;
        clearTimeout(espera.current);
        quietoDesde.current = performance.now();
        setMirada((miradaViva = y.path));
        caja.current?.querySelector(`[data-path="${CSS.escape(y.path)}"]`)?.scrollIntoView({ block: 'nearest' });
    };
    const tecla = useRef(() => { });
    tecla.current = (e) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !conHoja)
            return;
        const t = e.target;
        const enBusca = t.matches?.('.barra input[type=search]');
        if (!enBusca && t.closest?.('input:not([type=checkbox]),textarea,select,dialog,[popover]'))
            return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            mueveMirada(e.key === 'ArrowDown' ? 1 : -1);
        }
        else if (e.key === 'Enter' && enMira && (enBusca || t === document.body)) {
            e.preventDefault();
            abrir(enMira.path);
        }
        else if (e.key === 'x' && !enBusca && enMira)
            marcar(enMira.path, false);
    };
    useEffect(() => {
        const f2 = (e) => tecla.current(e);
        window.addEventListener('keydown', f2);
        return () => { window.removeEventListener('keydown', f2); clearTimeout(espera.current); };
    }, []);
    // ── Arrastrar para ordenar ──
    const refSoltar = useRef(null);
    const coger = useCallback((e, fila) => {
        if (e.button !== 0)
            return;
        e.preventDefault();
        const c = caja.current;
        if (!c)
            return;
        let y = e.clientY;
        let px = e.clientX;
        let cuadro = 0;
        const mira = () => {
            const m = c.getBoundingClientRect();
            const v = y < m.top + 60 ? -(m.top + 60 - y) / 4 : y > m.bottom - 60 ? (y - m.bottom + 60) / 4 : 0;
            if (v)
                c.scrollTop += Math.max(-22, Math.min(22, v));
            const el = document.elementFromPoint(m.left + Math.min(m.width / 2, 300), Math.max(m.top + 2, Math.min(y, m.bottom - 2)));
            const li = el?.closest('li[data-path]');
            const cab = el?.closest('[data-letra]');
            let s = { path: fila.path, y, fila: null, lado: 'antes', letra: cab?.dataset.letra ?? null };
            if (li) {
                const r = li.getBoundingClientRect();
                s = { ...s, fila: li.dataset.path ?? null, lado: y < r.top + r.height / 2 ? 'antes' : 'despues' };
            }
            else if (cab?.dataset.hueco)
                s.fila = `hueco:${cab.dataset.letra}:${cab.dataset.hueco}`;
            // Encima de una categoría de la columna, va a esa.
            const vidrio = columna.current?.contains(document.elementFromPoint(px, y)) ? document.elementFromPoint(px, y)?.closest('[data-letra]') : null;
            if (vidrio)
                s = { path: fila.path, y, fila: null, lado: 'antes', letra: vidrio.dataset.letra ?? null };
            const antes = refSoltar.current;
            if (antes?.fila !== s.fila || antes?.lado !== s.lado || antes?.letra !== s.letra || antes?.y !== s.y)
                setSoltar((refSoltar.current = s));
            cuadro = requestAnimationFrame(mira);
        };
        cuadro = requestAnimationFrame(mira);
        const mover = (ev) => { y = ev.clientY; px = ev.clientX; };
        const fin = (ev) => {
            cancelAnimationFrame(cuadro);
            for (const [t, h] of [['pointermove', mover], ['pointerup', fin], ['pointercancel', fin], ['keydown', escape]])
                window.removeEventListener(t, h);
            const s = refSoltar.current;
            setSoltar((refSoltar.current = null));
            if (ev.type !== 'pointerup' || !s)
                return;
            const hueco = /^hueco:(.+):(\d+)$/.exec(s.fila ?? '');
            const dest = s.fila && !hueco ? almacen.cat.porPath.get(s.fila) : undefined;
            const letra = hueco?.[1] ?? dest?.letra ?? s.letra;
            if (!letra)
                return;
            if (letra !== fila.letra) {
                if (!hacer(moverACategoria(almacen.cat, [fila.path], letra, reservas())))
                    return;
                const nuevo = almacen.cat.de(letra).find((q) => q.texto && q.slug === fila.slug);
                const n = hueco ? Number(hueco[2]) : dest?.numero ? dest.numero + (s.lado === 'despues' ? 1 : 0) : 0;
                if (nuevo && n && n !== nuevo.numero) {
                    almacen.aplicar(colocar(almacen.cat, nuevo.path, n));
                    avisar(`«${fila.titulo}» es la ${n} de ${almacen.cat.porLetra.get(letra)?.nombre}`, { titulo: 'Deshacer', hacer: () => { almacen.deshacer(); almacen.deshacer(); } });
                }
                return;
            }
            if (hueco)
                hacer(numerar(almacen.cat, fila.path, Number(hueco[2])));
            else if (dest?.numero != null && dest.path !== fila.path) {
                const baja = (fila.numero ?? 1e9) < dest.numero;
                const n = dest.numero + (s.lado === 'despues' ? 1 : 0) - (baja ? 1 : 0);
                // Soltarla donde está no es moverla.
                if (n !== fila.numero && n > 0)
                    hacer(colocar(almacen.cat, fila.path, n));
            }
        };
        const escape = (ev) => { if (ev.key === 'Escape')
            fin(ev); };
        window.addEventListener('pointermove', mover);
        window.addEventListener('pointerup', fin);
        window.addEventListener('pointercancel', fin);
        window.addEventListener('keydown', escape);
    }, []);
    const elegidas = [...marcadas].flatMap((p) => cat.porPath.get(p) ?? []);
    const nEstado = useMemo(() => ({ revisar: cat.filas.filter((y) => y.estado === 'revisar').length, acordes: cat.filas.filter((y) => y.estado === 'acordes').length }), [cat]);
    // Lo que hay en cada categoría con lo demás que esté filtrado.
    const porCategoria = useMemo(() => {
        const m = new Map();
        const sin = x.letra ? filtrar(cat, { ...x, letra: '' }, { alias: new Map(todas.flatMap((e) => e.alias.map((s) => [s, e.slug]))), cambios, mano: (y) => !enWord.has(y.path) }) : salen;
        for (const y of sin)
            m.set(y.letra, (m.get(y.letra) ?? 0) + 1);
        return m;
    }, [cat, x, todas, cambios, enWord, salen]);
    const elegirLetra = useCallback((letra) => {
        ponerCon({ categoria: letra || undefined });
    }, []);
    const pildora = (n, puesta, x2, quita) => _jsx("button", { type: "button", className: "pildora", "aria-pressed": puesta, onClick: () => cambia(puesta ? quita : x2), children: n });
    const masFiltros = [f.medio, f.tag, f.solo === 'mano', f.orden !== 'numero' || f.baja].filter(Boolean).length;
    return (_jsxs("div", { className: "pagina", onKeyDown: (e) => { if (e.key === 'Escape' && marcadas.size)
            setMarcadas(new Set()); }, children: [_jsxs(Cabecera, { seccion: "canciones", children: [_jsxs("label", { className: "buscar", children: [_jsx(Search, { size: 18, "aria-hidden": true }), _jsx("input", { type: "search", value: f.busca, onChange: (e) => cambia({ busca: e.target.value }), placeholder: "T\u00EDtulo, autor o un trozo de letra", "aria-label": "Buscar canci\u00F3n", onKeyDown: (e) => { if (e.key === 'Enter' && salen[0] && !conHoja)
                                    abrir(salen[0].path); } })] }), !conColumna && _jsxs("select", { "aria-label": "Categor\u00EDa", value: f.letra, onChange: (e) => cambia({ letra: e.target.value }), children: [_jsx("option", { value: "", children: "Todas" }), cat.categorias.map((c) => _jsxs("option", { value: c.letra, children: [c.letra, ". ", c.nombre, " (", cat.de(c.letra).length, ")"] }, c.letra))] }), _jsxs("a", { className: "boton principal", "aria-label": "A\u00F1adir canciones", href: enlace('traer'), onClick: (e) => { if (f.letra) {
                            e.preventDefault();
                            ir('traer', `en-${f.letra}`);
                        } }, children: [_jsx(Plus, { size: 18 }), _jsx("span", { children: "A\u00F1adir" })] })] }), _jsxs("div", { className: "filtros", children: [nEstado.revisar > 0 && pildora(`Por revisar ${nEstado.revisar}`, f.estado === 'revisar', { estado: 'revisar' }, { estado: '' }), nEstado.acordes > 0 && pildora(`Revisar acordes ${nEstado.acordes}`, f.estado === 'acordes', { estado: 'acordes' }, { estado: '' }), (cambios.size > 0 || f.solo === 'cambios') && pildora('Con cambios', f.solo === 'cambios', { solo: 'cambios' }, { solo: '' }), _jsx(Menu, { clase: "pildora", boton: _jsxs(_Fragment, { children: [_jsx(SlidersHorizontal, { size: 15 }), "Filtrar", masFiltros > 0 && ` (${masFiltros})`] }), ancho: 300, children: () => (_jsxs("div", { className: "menu-campos", children: [_jsxs("label", { children: [_jsx("span", { children: "Etiqueta" }), _jsxs("select", { value: f.tag, onChange: (e) => cambia({ tag: e.target.value }), children: [_jsx("option", { value: "", children: "Cualquiera" }), _jsx("option", { value: "sin", children: "Sin etiquetas" }), _jsx("option", { value: "con", children: "Con alguna" }), todas.filter((e) => e.canciones.length).map((e) => _jsxs("option", { value: e.slug, children: [e.label, " (", e.canciones.length, ")"] }, e.slug))] })] }), _jsxs("label", { children: [_jsx("span", { children: "Enlaces" }), _jsxs("select", { value: f.medio, onChange: (e) => cambia({ medio: e.target.value }), children: [_jsx("option", { value: "", children: "Da igual" }), Object.entries(MEDIOS).map(([k, [n]]) => _jsx("option", { value: k, children: n }, k))] })] }), _jsxs("label", { children: [_jsx("span", { children: "Estado" }), _jsxs("select", { value: f.estado, onChange: (e) => cambia({ estado: e.target.value }), children: [_jsx("option", { value: "", children: "Cualquiera" }), _jsx("option", { value: "cualquiera", children: "Con algo por revisar" }), _jsx("option", { value: "lista", children: "Listas" }), _jsx("option", { value: "revisar", children: "Por revisar" }), _jsx("option", { value: "acordes", children: "Revisar acordes" })] })] }), _jsxs("label", { children: [_jsx("span", { children: "Orden" }), _jsxs("select", { value: f.orden, onChange: (e) => cambia({ orden: e.target.value }), children: [_jsx("option", { value: "numero", children: "Por categor\u00EDa y n\u00FAmero" }), _jsx("option", { value: "numeros", children: "Por n\u00FAmero, todas seguidas" }), _jsx("option", { value: "titulo", children: "Por t\u00EDtulo" }), _jsx("option", { value: "autor", children: "Por autor" })] })] }), _jsxs("label", { className: "linea", children: [_jsx("input", { type: "checkbox", checked: f.baja, onChange: (e) => cambia({ baja: e.target.checked }) }), _jsx("span", { children: "Del rev\u00E9s" })] }), fuentes && _jsxs("label", { className: "linea", children: [_jsx("input", { type: "checkbox", checked: f.solo === 'mano', onChange: (e) => cambia({ solo: e.target.checked ? 'mano' : '' }) }), _jsx("span", { children: "Solo las que no est\u00E1n en el Word" })] })] })) }), (hayFiltro(f) || f.orden !== 'numero' || f.baja) && _jsxs("button", { type: "button", className: "pildora", onClick: () => cambia(SIN_FILTRO), children: [_jsx(X, { size: 15 }), "Quitar filtros"] }), _jsx("span", { className: "cuenta", children: cuantas(salen.length) })] }), _jsxs("div", { className: "tres", children: [conColumna && _jsx("div", { className: "tres-cat", ref: columna, children: _jsx(Categorias, { cat: cat, elegida: f.letra, cuantas: porCategoria, recibe: soltar && !soltar.fila && columna.current ? soltar.letra : null, elegir: elegirLetra }) }), _jsxs("div", { className: marcadas.size ? 'rollo eligiendo' : 'rollo', ref: caja, onScroll: (e) => { if (x === f)
                            alturas.set(deFiltro(f), e.currentTarget.scrollTop); }, children: [!salen.length && hayFiltro(f) && _jsx(Vacio, { titulo: "No hay ninguna as\u00ED", children: f.busca && _jsx("a", { className: "boton principal", href: enlace('traer'), children: "A\u00F1adirla" }) }), grupos.map(({ c, filas }) => {
                                let espera = 1;
                                const nums = c && usados(cat, c.letra);
                                return (_jsxs("section", { className: c ? 'grupo-cat tinte' : 'grupo-cat', style: c ? tinteCategoria(cat, c.letra) : undefined, children: [c && (_jsxs("header", { "data-letra": c.letra, className: soltar && soltar.letra === c.letra && !soltar.fila ? 'recibe' : '', children: [_jsx(LetraColor, { letra: c.letra, grande: true }), _jsx("h2", { children: c.nombre }), _jsx("span", { className: "tenue", children: filas.length }), _jsx("span", { className: "hueco-flex" }), !hayFiltro({ ...f, letra: '' }) && _jsx(Escalera, { hechas: filas.filter((y) => !y.estado).length, total: filas.length }), _jsx(Menu, { clase: "icono", etiqueta: `Más de ${c.nombre}`, boton: _jsx(MoreHorizontal, { size: 20 }), children: (cerrar) => (_jsxs(_Fragment, { children: [_jsx(Opcion, { icono: _jsx(Plus, { size: 17 }), onClick: () => { cerrar(); ir('traer', `en-${c.letra}`); }, children: "A\u00F1adir aqu\u00ED" }), _jsx(Opcion, { icono: _jsx(ListPlus, { size: 17 }), onClick: () => { cerrar(); setMarcadas(new Set([...marcadas, ...filas.map((y) => y.path)])); }, children: "Elegir todas" }), _jsx(Opcion, { icono: _jsx(FoldVertical, { size: 17 }), nota: "Renumera sin saltos", onClick: () => { cerrar(); if (!hacer(compactar(cat, c.letra)))
                                                                    avisar('No hay huecos que quitar.'); }, children: "Quitar todos los huecos" })] })) })] })), _jsx("ul", { children: filas.map((y) => {
                                                const huecos = [];
                                                if (ordenable && c && y.numero !== null && y.numero > 0) {
                                                    const r = reservas().get(c.letra);
                                                    for (let n = espera; n < y.numero; n++) {
                                                        if (nums?.has(n))
                                                            continue;
                                                        let hasta = n;
                                                        if (!r?.has(n))
                                                            while (hasta + 1 < y.numero && !r?.has(hasta + 1))
                                                                hasta++;
                                                        huecos.push(_jsx(Hueco, { letra: c.letra, n: n, hasta: hasta }, `h${n}`));
                                                        n = hasta;
                                                    }
                                                    espera = y.numero + 1;
                                                }
                                                const cae = soltar?.fila === y.path && soltar.path !== y.path ? soltar.lado : null;
                                                return [...huecos, _jsx(FilaCancion, { f: y, suelta: !c, tags: tags, notacion: notacion, marcada: marcadas.has(y.path), tocada: cambios.has(y.path), ordenable: ordenable, linea: cae, llevada: soltar?.path === y.path, estrecho: estrecho, caben: !conHoja || ancho >= 1700 ? 3 : ancho < 1400 ? 0 : 1, principio: ancho >= 2100, mirada: conHoja && y === enMira, con: acompanadas.get(almacen.movidas.get(y.path) ?? y.path) ?? NADIE, mirar: mirar, marcar: marcar, abrir: abrir, coger: coger }, y.path)];
                                            }) })] }, c?.letra ?? 'todas'));
                            })] }), conHoja && enMira && (_jsxs("aside", { className: "mirar", "aria-label": `Hoja de ${enMira.titulo}`, onPointerEnter: () => clearTimeout(espera.current), children: [_jsx(Hoja, { texto: enMira.texto }), _jsxs("footer", { children: [_jsx(LetraColor, { letra: enMira.letra }), _jsxs("span", { className: "tit", children: [enMira.titulo, _jsxs("small", { children: [enMira.categoria.nombre, enMira.numero !== null && `, ${enMira.numero}`] })] }), _jsxs("button", { type: "button", className: "principal", title: "Tambi\u00E9n con Intro, o con un clic en la canci\u00F3n", onClick: () => abrir(enMira.path), children: [_jsx(Pencil, { size: 17 }), "Editar"] })] })] }))] }), soltar && _jsx("div", { className: "fantasma-fila", style: { top: soltar.y }, children: cat.porPath.get(soltar.path)?.titulo }), elegidas.length > 0 && (_jsxs("div", { className: "seleccion", role: "toolbar", "aria-label": "Con las elegidas", children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Soltarlas", onClick: () => setMarcadas(new Set()), children: _jsx(X, { size: 19 }) }), _jsx("strong", { children: cuantas(elegidas.length) }), elegidas.length < salen.length && _jsxs("button", { type: "button", onClick: () => setMarcadas(new Set(salen.map((y) => y.path))), children: ["Todas (", salen.length, ")"] }), _jsx("span", { className: "corte" }), _jsxs("button", { type: "button", onClick: () => { const ps = elegidas.map((y) => y.path); ponerCola(ps); abrirCancion(ps[0], ps); }, children: [_jsx(Pencil, { size: 17 }), _jsx("span", { children: "Editar en fila" })] }), _jsx(MenuEstado, { filas: elegidas, boton: _jsxs(_Fragment, { children: [_jsx(CircleDot, { size: 17 }), _jsx("span", { children: "Estado" })] }) }), _jsx(Menu, { etiqueta: "Etiquetas", ancho: 300, boton: _jsxs(_Fragment, { children: [_jsx(Tag, { size: 17 }), _jsx("span", { children: "Etiquetas" })] }), children: () => _jsx(PanelEtiquetas, { paths: [...marcadas] }) }), _jsx(MenuMover, { filas: elegidas }), elegidas.length === 1 && !!elegidas[0].numero && _jsxs("button", { type: "button", title: `Deja libre el ${elegidas[0].numero}: esta y las siguientes corren uno`, onClick: () => hacer(abrirHueco(almacen.cat, elegidas[0].letra, elegidas[0].numero)), children: [_jsx(BetweenHorizontalStart, { size: 17 }), _jsx("span", { children: "Hueco antes" })] }), _jsx(MenuNavidad, { filas: elegidas }), _jsx(MenuRepertorio, { filas: elegidas }), _jsx(BotonBorrar, { filas: elegidas })] }))] }));
}
