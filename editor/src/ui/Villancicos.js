import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Lo propio de Navidad: qué villancicos se cantan en una edición, y el Word y el cantoral de 2008 de donde salen. */
import { ArrowDownToLine, Eye, EyeOff, Plus, RefreshCw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { cargarFuentes, reservas, useFuentes } from '../fuentes';
import { claveLectura, leerUna, seLee, useLecturas } from '../lecturas';
import { mostrar } from '../motor/acordes';
import { alFinal, NAVIDAD, numerar, tambienEn } from '../motor/catalogo';
import { buscarDoce, FUENTE_2008, numeroAjeno } from '../motor/fuentes';
import { apagadas, apagar, Buscador, seCanta, temaDe, veces } from '../motor/repertorios';
import { llano } from '../motor/titulos';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ponerCon, useAjuste, useAncho, useRuta } from '../navegar';
import { MenuEstado, MenuNavidad } from './Acciones';
import { ListaCandidatas } from './Importar';
import { cuantas, Dialogo, Numero, Pestanas, Vacio } from './piezas';
import { versionDoce } from './Traer';
// ── Los villancicos ──
export function Villancicos({ ed }) {
    const { cat } = useAlmacen();
    const { cotejo } = useFuentes();
    const estrecho = useAncho() < 900;
    const [notacion] = useAjuste('notacion', 'ES');
    const [q, setQ] = useState('');
    const [solo, setSolo] = useState('');
    const [trae, setTrae] = useState(false);
    const b = useMemo(() => new Buscador(cat), [cat]);
    const nav = cat.porClave.get(NAVIDAD);
    const cuenta = useMemo(() => veces(b, (ed?.packs ?? []).filter(seCanta)), [b, ed]);
    const off = useMemo(() => apagadas(b, ed?.listado ?? null), [b, ed]);
    if (!nav)
        return _jsx(Vacio, { titulo: "No hay categor\u00EDa de Navidad" });
    const todas = [...cat.de(nav.letra), ...cat.filas.filter((f) => f.categoria !== nav && f.tambien.some((t) => t.categoria === NAVIDAD))];
    const sub = (f) => (f.categoria === nav ? f.sub : (f.tambien.find((t) => t.categoria === NAVIDAD)?.sub ?? ''));
    const ajeno = (f) => (cotejo ? numeroAjeno(f, cotejo.duenos) : '');
    const k = llano(q.trim());
    const filtros = {
        nunca: (f) => f.numero !== 0 && !off.has(f.path) && !cuenta.has(f.path), ajenos: (f) => !!ajeno(f), apagadas: (f) => off.has(f.path), prestadas: (f) => f.categoria !== nav,
    };
    const salen = todas.filter((f) => (!k || llano(`${f.titulo} ${f.autor}`).includes(k)) && (!solo || filtros[solo](f)));
    const grupos = [
        { t: 'En todos los repertorios', c: '', filas: salen.filter((f) => f.numero === 0 && f.categoria === nav) },
        ...nav.subs.map((s) => ({ t: s.titulo, c: s.color, filas: salen.filter((f) => sub(f) === s.slug && !(f.numero === 0 && f.categoria === nav)) })),
        { t: 'Sin tipo', c: '', filas: salen.filter((f) => !nav.subs.some((s) => s.slug === sub(f)) && !(f.numero === 0 && f.categoria === nav)) },
    ].filter((g) => g.filas.length);
    const cola = grupos.flatMap((g) => g.filas.map((f) => f.path));
    const NOMBRES = { nunca: 'Sin cantar', ajenos: 'Con el número de otra', apagadas: 'No se cantan', prestadas: 'De otra categoría' };
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "filtros", children: [_jsxs("label", { className: "buscar", children: [_jsx(Search, { size: 18, "aria-hidden": true }), _jsx("input", { type: "search", value: q, placeholder: "Buscar villancico", "aria-label": "Buscar villancico", onChange: (e) => setQ(e.target.value) })] }), Object.keys(NOMBRES).map((s) => {
                        const n = todas.filter(filtros[s]).length;
                        return n > 0 || solo === s ? _jsxs("button", { type: "button", className: "pildora", "aria-pressed": solo === s, onClick: () => setSolo(solo === s ? '' : s), children: [NOMBRES[s], " ", n] }, s) : null;
                    }), solo === 'ajenos' && salen.length > 1 && _jsxs("button", { type: "button", className: "pildora", onClick: () => hacer(alFinal(almacen.cat, salen.map((f) => f.path), reservas())), children: [_jsx(ArrowDownToLine, { size: 15 }), "Todas al final"] }), _jsxs("button", { type: "button", className: "pildora", onClick: () => setTrae(true), children: [_jsx(Plus, { size: 15 }), "Traer del cantoral"] }), _jsx("span", { className: "cuenta", children: cuantas(salen.length) })] }), _jsxs("div", { className: "rollo de-navidad", children: [!salen.length && _jsx(Vacio, { titulo: "No hay ninguno as\u00ED" }), grupos.map((g) => (_jsxs("section", { className: "grupo-cat", children: [_jsxs("header", { children: [_jsxs("h2", { children: [g.c && _jsx("i", { className: "punto-tipo", style: { background: g.c } }), g.t] }), _jsx("span", { className: "tenue", children: g.filas.length })] }), _jsx("ul", { children: g.filas.map((f) => {
                                    const v = cuenta.get(f.path);
                                    const no = off.has(f.path);
                                    return (_jsxs("li", { className: no ? 'cancion apagada' : 'cancion', children: [f.categoria === nav ? _jsx(Numero, { valor: f.numero, etiqueta: `Número de ${f.titulo}`, poner: (n) => hacer(numerar(almacen.cat, f.path, n)) }) : _jsxs("span", { className: "numero", title: f.categoria.nombre, children: [f.letra, f.numero] }), _jsx("a", { className: "abre", href: enlace('cancion', f.path.replace(/^songs\//, '')), onClick: (e) => { if (e.metaKey || e.ctrlKey)
                                                    return; e.preventDefault(); abrirCancion(f.path, cola); }, children: _jsxs("span", { className: "tit", children: [f.titulo, _jsx("small", { children: ajeno(f) || (f.categoria !== nav ? `Vive en ${f.categoria.nombre}` : f.autor) })] }) }), ajeno(f) && f.categoria === nav && _jsx("button", { type: "button", className: "icono", "aria-label": `${f.titulo}, al final`, title: "Dejarle su n\u00FAmero a la otra y pasar esta al final", onClick: () => hacer(alFinal(almacen.cat, [f.path], reservas())), children: _jsx(ArrowDownToLine, { size: 18 }) }), _jsx("span", { className: "veces", title: v ? v.en.join(', ') : undefined, children: v ? `${v.n} ${v.n === 1 ? 'vez' : 'veces'}` : '' }), !estrecho && _jsxs("span", { className: "tono-fila", children: [f.tono && mostrar(f.tono, notacion), f.capo > 0 && _jsxs("small", { children: ["C", f.capo] })] }), _jsx(MenuEstado, { filas: [f], clase: "icono", boton: _jsx("i", { className: `punto-estado e-${f.estado || 'lista'}` }) }), _jsx(MenuNavidad, { filas: [f], clase: nav.subs.some((s) => s.slug === sub(f)) ? 'tipo-boton' : 'tipo-boton falta', boton: _jsxs(_Fragment, { children: [_jsx("i", { className: "punto-tipo", style: { background: nav.subs.find((s) => s.slug === sub(f))?.color } }), !estrecho && (nav.subs.find((s) => s.slug === sub(f))?.corto || nav.subs.find((s) => s.slug === sub(f))?.titulo || 'Sin tipo')] }) }), ed?.eventId && ed.year && _jsx("button", { type: "button", className: "icono", "aria-pressed": no, "aria-label": no ? `Que se cante en ${ed.year}` : `No cantarla en ${ed.year}`, title: no ? `No se canta en ${ed.year}` : `Se canta en ${ed.year}`, onClick: () => hacer(apagar(b, ed.eventId, ed.year, temaDe(f), !no)), children: no ? _jsx(EyeOff, { size: 18 }) : _jsx(Eye, { size: 18 }) })] }, f.path));
                                }) })] }, g.t)))] }), trae && _jsx(TraerDelCantoral, { cerrar: () => setTrae(false) })] }));
}
/** Una de cualquier categoría que se canta también en Navidad: vive donde está y sale en las dos. */
function TraerDelCantoral({ cerrar }) {
    const { cat } = useAlmacen();
    const [q, setQ] = useState('');
    const [sub, setSub] = useState('');
    const nav = cat.porClave.get(NAVIDAD);
    const k = llano(q.trim());
    const salen = cat.filas.filter((f) => f.categoria !== nav && !f.tambien.some((t) => t.categoria === NAVIDAD) && (!k || llano(`${f.titulo} ${f.autor}`).includes(k)));
    return (_jsxs(Dialogo, { titulo: "Traer del cantoral", cerrar: cerrar, children: [_jsxs("div", { className: "campos-dialogo", children: [_jsxs("label", { children: [_jsx("span", { children: "Canci\u00F3n" }), _jsx("input", { type: "search", "data-foco": true, value: q, placeholder: "T\u00EDtulo o autor", onChange: (e) => setQ(e.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "Qu\u00E9 es en Navidad" }), _jsxs("select", { value: sub, onChange: (e) => setSub(e.target.value), children: [_jsx("option", { value: "", children: "Sin tipo" }), nav?.subs.map((s) => _jsx("option", { value: s.slug, children: s.titulo }, s.slug))] })] })] }), _jsx("p", { className: "nota", children: "Se queda en su categor\u00EDa y sale tambi\u00E9n aqu\u00ED." }), _jsxs("div", { className: "lista-traer", children: [!salen.length && _jsx(Vacio, { titulo: "No hay ninguna as\u00ED" }), salen.slice(0, 60).map((f) => _jsxs("button", { type: "button", className: "opcion", onClick: () => hacer(tambienEn(almacen.cat, [f.path], NAVIDAD, sub)), children: [_jsx(Plus, { size: 17 }), _jsxs("span", { children: [f.titulo, f.autor && _jsx("small", { children: f.autor })] }), _jsx("small", { children: f.categoria.nombre })] }, f.path)), salen.length > 60 && _jsxs("p", { className: "nota", children: ["Y ", salen.length - 60, " m\u00E1s. Escribe para encontrarla."] })] })] }));
}
// ── El Word de villancicos y el cantoral de 2008 ──
export function FuentesNavidad() {
    const { cat } = useAlmacen();
    const { fuentes, cotejo, fallo } = useFuentes();
    const [ultima, setUltima] = useAjuste('fuenteNavidad', 'word');
    const { con } = useRuta();
    const cual = con.fuente === '2008' || con.fuente === 'word' ? con.fuente : ultima;
    // En la dirección siempre, que quien la reciba puede tener la otra.
    useEffect(() => { ponerCon({ fuente: cual }, 'calla'); }, [cual, con.fuente]);
    const setCual = (v) => { setUltima(v); ponerCon({ fuente: v, ver: '', abierta: '', busca: '' }); };
    const [pide, setPide] = useState(false);
    const lecturas = useLecturas();
    const letra = cat.porClave.get(NAVIDAD)?.letra ?? '';
    const word = useMemo(() => {
        if (!fuentes || !cotejo)
            return [];
        return fuentes.villancicos.map((v) => ({
            id: `v${v.id}`, titulo: v.titulo, autor: v.autor, sitio: v.numero === null ? '' : `nº ${v.numero}`, grupo: '', letra, numero: v.numero, estado: 'revisar', avisos: v.avisos, situacion: cotejo.villancicos.get(v.id) ?? { como: 'falta' },
            versiones: [{ nombre: 'Word', texto: v.cho, original: { texto: v.original } }, ...(cotejo.villancicos.get(v.id)?.como === 'falta' ? buscarDoce(fuentes.doce, v.titulo, v.autor, 2).map((d) => versionDoce(d)) : [])],
        }));
    }, [fuentes, cotejo, letra]);
    const c2008 = useMemo(() => {
        if (!fuentes || !cotejo)
            return [];
        return fuentes.c2008.pages.flatMap((p) => p.songs.filter((s) => !s.repeat).map((s) => {
            const original = { fotos: [`/api/villancicos/pdf/page/${p.page}`] };
            const pon = (t) => `{title: ${s.title}}\n{meta: fuente ${FUENTE_2008(p.page)}}\n${t}`;
            const ia = {
                nombre: 'Leída con IA', original, repetir: 'Leerla otra vez',
                pedir: async (otraVez) => {
                    const l = await leerUna(p.page, s.title, otraVez);
                    return { texto: pon((l.cho ?? '').replace(/^\{title:[^\n]*\n/m, '')), original, avisos: l.dudas };
                },
            };
            return {
                id: `p${claveLectura(p.page, s.title)}`, titulo: s.title, autor: '', sitio: s.n ? `nº ${s.n}` : '', grupo: `Página ${p.page}`, letra, numero: s.n ?? null, sub: s.sub, estado: 'revisar', avisos: [],
                situacion: cotejo.c2008.get(`${p.page}|${s.title}`) ?? { como: 'falta' }, ver: 'original', bulto: almacen.ia ? 1 : 0,
                versiones: [{ nombre: 'En blanco, con el papel al lado', texto: pon(''), original }, ...(almacen.ia ? [ia] : []), ...buscarDoce(fuentes.doce, s.title, '', 2).map((d) => versionDoce(d))],
            };
        }));
    }, [fuentes, cotejo, letra]);
    const leidas = useMemo(() => {
        const de = (c) => lecturas[c.id.slice(1)];
        return { listas: c2008.filter((c) => c.situacion.como === 'falta' && de(c)?.estado === 'lista'), leyendo: c2008.filter((c) => seLee(de(c))).length };
    }, [c2008, lecturas]);
    if (fallo && !fuentes)
        return _jsx(Vacio, { titulo: "No he podido abrirlos", children: _jsx("p", { children: fallo }) });
    if (!fuentes)
        return _jsx("p", { className: "cargando", children: "Leyendo el Word y el cantoral de 2008\u2026" });
    const extra = (_jsxs(_Fragment, { children: [_jsx(Pestanas, { nombre: "Fuente", valor: cual, cambiar: setCual, opciones: [['word', 'Word'], ['2008', 'Cantoral de 2008']] }), cual === 'word' && almacen.modo === 'servidor' && _jsxs("button", { type: "button", className: "pildora", onClick: () => setPide(true), children: [_jsx(RefreshCw, { size: 15 }), "Actualizar el Word"] })] }));
    return (_jsxs(_Fragment, { children: [_jsx(ListaCandidatas, { todas: cual === 'word' ? word : c2008, nombre: cual === 'word' ? 'el Word' : 'el de 2008', extra: extra, ...(cual === '2008' && { leidas, aLaVez: 200 }) }, cual), pide && _jsx(ActualizarWord, { cerrar: () => setPide(false) })] }));
}
function ActualizarWord({ cerrar }) {
    const [url, setUrl] = useAjuste('wordVillancicos', '');
    const [va, setVa] = useState(false);
    useEffect(() => { if (url && !/docs\.google\.com/.test(url))
        setUrl(''); }, [url, setUrl]);
    return (_jsx(Dialogo, { titulo: "Actualizar el Word de villancicos", cerrar: cerrar, pie: _jsxs(_Fragment, { children: [_jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", className: "principal", disabled: !url || va, onClick: () => {
                        setVa(true);
                        pedir(almacen.nube ? '/api/editor/word' : '/api/villancicos/word/refresh', { url }).then(async (r) => {
                            if (!r.unchanged)
                                await cargarFuentes(true);
                            avisar(r.unchanged ? 'Ya tenías la última versión.' : 'Word actualizado.');
                            cerrar();
                        }, avisarFallo).finally(() => setVa(false));
                    }, children: va ? 'Bajándolo…' : 'Bajar el último' })] }), children: _jsx("div", { className: "campos-dialogo", children: _jsxs("label", { className: "entero", children: [_jsx("span", { children: "Enlace del Google Doc, compartido con cualquiera que tenga el enlace" }), _jsx("input", { value: url, inputMode: "url", onChange: (e) => setUrl(e.target.value) })] }) }) }));
}
