import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Una canción: letra con acordes, ChordPro, hoja de verdad y todo lo suyo. */
import { AlertTriangle, ArrowLeft, CaseSensitive, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, FileText, FoldVertical, Headphones, History, Link2, MoreHorizontal, PanelLeft, Redo2, Sparkles, Trash2, Undo, Undo2, } from 'lucide-react';
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { almacen, recordar, useAlmacen } from '../almacen';
import { tinteCategoria } from '../colores';
import { mesa, useMesa } from '../estado';
import { mostrar, transportarTono } from '../motor/acordes';
import { dato, tienePartitura, transportarCancion } from '../motor/cancion';
import { ESTADOS, moverACategoria, numerar } from '../motor/catalogo';
import { leerPartituras, transportarPartituras } from '../motor/partituras';
import { revisar } from '../motor/revisar';
import { reservas } from '../fuentes';
import { abrirCancion, alCatalogo, avisar, avisarFallo, copiarEnlace, dondeEsta, enlace, hacer, ir, irA, leerCola, ponerCola, useAjuste, useAncho, useOscuro } from '../navegar';
import { borrarCanciones, MapaNumeros, MenuEstado, MenuRepertorio } from './Acciones';
import { enCancion, useCompaneros } from '../companeros';
import { LetraColor } from './Categorias';
import { Ficha } from './Ficha';
import { Caras, useNombre } from './Gente';
import { Menu, Opcion, Vacio } from './piezas';
import { VistaAcordes } from './VistaAcordes';
import { VistaHoja } from './VistaHoja';
import { VistaTexto } from './VistaTexto';
const Historial = lazy(() => import('./Historial').then((m) => ({ default: m.Historial })));
const Corregir = lazy(() => import('./Corregir').then((m) => ({ default: m.Corregir })));
const Escucha = lazy(() => import('./escucha/Escucha'));
const Originales = lazy(() => import('./Originales').then((m) => ({ default: m.Originales })));
const NOMBRES = { acordes: 'Acordes', texto: 'ChordPro', hoja: 'Hoja', original: 'Original' };
const ORDEN = Object.keys(NOMBRES);
/** Las demás de la lista, al lado: en una pantalla grande se pasa de una a otra sin volver. */
const Cola = memo(function Cola({ cat, cola, path }) {
    const caja = useRef(null);
    useEffect(() => { caja.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [path, cola]);
    const varias = new Set(cola.map((p) => cat.porPath.get(p)?.letra)).size > 1;
    return (_jsx("nav", { className: "las-de-al-lado", "aria-label": "Las de la lista", ref: caja, children: cola.map((p) => {
            const o = cat.porPath.get(p);
            return o && (_jsxs("a", { href: enlace('cancion', p.replace(/^songs\//, '')), "aria-current": p === path ? 'page' : undefined, onClick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey)
                    return; e.preventDefault(); abrirCancion(p); }, children: [varias && _jsx(LetraColor, { letra: o.letra }), _jsx("span", { className: "num", children: o.numero }), _jsx("span", { className: "tit", children: o.titulo }), o.estado && _jsx("i", { className: `punto-estado e-${o.estado}`, title: ESTADOS[o.estado] })] }, p));
        }) }));
});
export function Cancion({ path }) {
    const { cat } = useAlmacen();
    const m = useMesa();
    const ancho = useAncho();
    const [vistas, setVistas] = useAjuste('vistas', ['hoja', 'acordes']);
    const [notacion, setNotacion] = useAjuste('notacion', 'ES');
    const [oscuro] = useOscuro();
    const [junta, setJunta] = useAjuste('junta', false);
    const [ficha, setFicha] = useAjuste('ficha', ancho >= 2100);
    const [conCola, setConCola] = useAjuste('cola', true);
    // Se queda puesto al pasar de una canción a otra: así se revisan seguidas.
    const [escucha, setEscucha] = useAjuste('escucha', false);
    const [oir] = useAjuste('oir-acordes', true);
    const [panel, setPanel] = useState('');
    const caben = ancho < 760 ? 1 : ancho < 1560 ? 2 : ancho < 2100 ? 3 : 4;
    const f = cat.porPath.get(path);
    useEffect(() => { if (almacen.leer(path) !== null)
        mesa.abrir(path); }, [path]);
    useEffect(() => { setPanel(''); }, [m.apertura]);
    const gente = enCancion(useCompaneros().gente, path);
    const nombre = useNombre();
    const publicada = almacen.movidas.get(path) ?? path;
    const cerrarFicha = useCallback(() => setFicha(false), [setFicha]);
    const original = recordar(`original:${f?.slug}`, null);
    const visibles = ORDEN.filter((v) => vistas.filter((x) => x !== 'original' || original).slice(-caben).includes(v));
    if (!visibles.length)
        visibles.push('acordes');
    const fila = cat.porPath.get(path);
    const cola = useMemo(() => {
        const c = leerCola().filter((p) => cat.porPath.has(p));
        if (c.includes(path))
            return c;
        return fila ? cat.de(fila.letra).map((x) => x.path) : [];
    }, [cat, path, fila]);
    const en = cola.indexOf(path);
    const salto = (d) => {
        const p = cola[en + d];
        if (p)
            abrirCancion(p);
    };
    useEffect(() => {
        const t = (e) => {
            if (!e.altKey || (e.key !== 'PageUp' && e.key !== 'PageDown'))
                return;
            e.preventDefault();
            const p = cola[en + (e.key === 'PageDown' ? 1 : -1)];
            if (p)
                abrirCancion(p);
        };
        window.addEventListener('keydown', t);
        return () => window.removeEventListener('keydown', t);
    }, [cola, en]);
    const texto = m.texto;
    const avisos = useMemo(() => revisar(texto), [texto]);
    const suSitio = f ? null : dondeEsta(path);
    useEffect(() => { if (suSitio)
        ir('cancion', suSitio.replace(/^songs\//, ''), true); }, [suSitio]);
    if (suSitio)
        return _jsx("div", { className: "cargando" });
    if (!f)
        return _jsxs(Vacio, { titulo: "Esta canci\u00F3n no est\u00E1", children: [_jsx("p", { children: "Puede que la hayan borrado, o que quien te ha pasado el enlace todav\u00EDa no la haya publicado." }), _jsx("a", { className: "boton", href: alCatalogo(), children: "Ver las canciones" })] });
    if (m.path !== path)
        return _jsx("div", { className: "cargando" });
    const graves = avisos.filter((a) => a.grave).length;
    const tono = dato(texto, 'key');
    const flota = ancho < 1200;
    const ancha = ancho >= 1240;
    const cabeCola = ancho >= 1700 && cola.length > 1;
    const alternar = (v) => setVistas(caben === 1 ? [...vistas.filter((y) => y !== v), v] : visibles.includes(v) ? (visibles.length > 1 ? visibles.filter((y) => y !== v) : vistas) : [...visibles, v]);
    const transportar = async (n) => {
        if (!n)
            return;
        const cambios = transportarCancion(texto, n);
        if (!tienePartitura(texto))
            return mesa.cambiar(cambios);
        // La partitura sube con los acordes: van en el mismo tono.
        try {
            const pa = await transportarPartituras(texto, n);
            if (mesa.texto === texto)
                mesa.cambiar([...cambios, ...pa].sort((a, b) => a.from - b.from));
        }
        catch (e) {
            avisarFallo(e);
        }
    };
    const descargar = () => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain' }));
        a.download = f.archivo;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const copiar = () => navigator.clipboard.writeText(texto).then(() => avisar('ChordPro copiado.'), () => avisar('El navegador no ha dejado copiar.', undefined, true));
    const vistasBotones = (_jsx("div", { className: "vistas", role: "group", "aria-label": "Vistas", children: ORDEN.filter((v) => v !== 'original' || original).map((v) => _jsx("button", { type: "button", "aria-pressed": visibles.includes(v), onClick: () => alternar(v), children: NOMBRES[v] }, v)) }));
    const aRepertorio = _jsx(MenuRepertorio, { filas: [f], clase: "con-texto" });
    return (_jsxs("div", { className: junta ? 'editor junta' : 'editor', children: [_jsxs("header", { className: "cabecera tinte", style: tinteCategoria(cat, f.letra), children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Volver a las canciones", onClick: () => irA(alCatalogo()), children: _jsx(ArrowLeft, { size: 20 }) }), cabeCola && _jsx("button", { type: "button", className: "icono", "aria-pressed": conCola, "aria-label": "Ver las de la lista", title: "Ver las de la lista", onClick: () => setConCola(!conCola), children: _jsx(PanelLeft, { size: 20 }) }), _jsxs("div", { className: "titulo", children: [_jsx("h1", { title: f.titulo, children: f.titulo }), _jsxs("div", { className: "donde-esta", children: [_jsx(Menu, { clase: "sitio", ancho: 370, etiqueta: "Cambiar de sitio", boton: _jsxs(_Fragment, { children: [_jsx(LetraColor, { letra: f.letra }), _jsxs("span", { children: [f.categoria.nombre, f.numero !== null && `, ${f.numero}`] }), _jsx(ChevronDown, { size: 14 })] }), children: (cerrar) => (_jsxs("div", { className: "menu-campos", children: [_jsxs("label", { children: [_jsx("span", { children: "Categor\u00EDa" }), _jsx("select", { value: f.letra, onChange: (e) => hacer(moverACategoria(almacen.cat, [path], e.target.value, reservas())), children: cat.categorias.map((c) => _jsxs("option", { value: c.letra, children: [c.letra, ". ", c.nombre] }, c.letra)) })] }), _jsx(MapaNumeros, { letra: f.letra, actual: f.numero, elegir: (n) => { cerrar(); hacer(numerar(almacen.cat, path, n)); } })] })) }), _jsx(Caras, { gente: gente, que: (p) => `${nombre(p)}: ${p.toca.includes(publicada) ? 'tiene cambios sin publicar en esta canción' : 'está mirando esta canción'}` })] })] }), cola.length > 1 && (_jsxs("div", { className: "grupo pasar", children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Anterior", title: "Anterior (Alt+ReP\u00E1g)", disabled: en <= 0, onClick: () => salto(-1), children: _jsx(ChevronLeft, { size: 20 }) }), _jsx(Menu, { clase: "cuantas", ancho: 320, etiqueta: "Ir a otra de la lista", boton: _jsxs(_Fragment, { children: [en + 1, " de ", cola.length] }), children: (cerrar) => cola.map((p) => { const o = cat.porPath.get(p); return o && _jsxs(Opcion, { elegida: p === path, nota: o.autor, onClick: () => { cerrar(); abrirCancion(p); }, children: [o.numero !== null && `${o.numero}. `, o.titulo] }, p); }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Siguiente", title: "Siguiente (Alt+AvP\u00E1g)", disabled: en >= cola.length - 1, onClick: () => salto(1), children: _jsx(ChevronRight, { size: 20 }) })] })), ancha && vistasBotones, _jsxs("div", { className: "grupo historia", children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Deshacer", disabled: !m.puedeDeshacer, onClick: mesa.deshacer, children: _jsx(Undo2, { size: 19 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Rehacer", disabled: !m.puedeRehacer, onClick: mesa.rehacer, children: _jsx(Redo2, { size: 19 }) })] }), _jsxs("div", { className: "grupo tono", role: "group", "aria-label": "Transportar", children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Bajar medio tono", onClick: () => transportar(-1), children: "\u2212" }), _jsx(Menu, { boton: _jsx("output", { children: tono ? mostrar(tono, notacion) : 'Tono' }), etiqueta: "Pasar a otro tono", disabled: !tono, children: (cerrar) => _jsx("div", { className: "tonos", children: Array.from({ length: 12 }, (_, i) => (i < 6 ? i : i - 12)).map((n) => ({ n, t: transportarTono(tono, n).tono })).sort((a, b) => 'CDEFGAB'.indexOf(a.t[0]) - 'CDEFGAB'.indexOf(b.t[0]) || a.t.localeCompare(b.t)).map(({ n, t }) => (_jsx("button", { type: "button", "aria-pressed": n === 0, onClick: () => { cerrar(); void transportar(n); }, children: mostrar(t, notacion) }, n))) }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Subir medio tono", onClick: () => transportar(1), children: "+" })] }), _jsx(MenuEstado, { filas: [f], clase: "estado", boton: _jsxs(_Fragment, { children: [_jsx("i", { className: `punto-estado e-${f.estado || 'lista'}` }), _jsx("span", { children: ESTADOS[f.estado] })] }) }), avisos.some((a) => !a.texto.startsWith('Pendiente:')) && (_jsxs("button", { type: "button", className: graves ? 'con-avisos grave' : 'con-avisos', "aria-expanded": panel === 'avisos', "aria-label": `${avisos.length} avisos`, onClick: () => setPanel(panel === 'avisos' ? '' : 'avisos'), children: [_jsx(AlertTriangle, { size: 17 }), avisos.length] })), _jsxs("button", { type: "button", className: "con-texto", "aria-pressed": escucha, "aria-label": "Escuchar", title: "Corregir los acordes con la grabaci\u00F3n", onClick: () => { setEscucha(!escucha); if (!escucha) {
                            setFicha(false);
                            if (!visibles.includes('acordes'))
                                alternar('acordes');
                        } }, children: [_jsx(Headphones, { size: 17 }), _jsx("span", { children: "Escuchar" })] }), _jsxs("button", { type: "button", className: "con-texto", "aria-pressed": ficha, "aria-label": "Datos", title: "Datos", onClick: () => { setFicha(!ficha); if (!ficha)
                            setEscucha(false); }, children: [_jsx(FileText, { size: 17 }), _jsx("span", { children: "Datos" })] }), ancha && aRepertorio, _jsx(Menu, { clase: "icono", etiqueta: "M\u00E1s", boton: _jsx(MoreHorizontal, { size: 20 }), children: (cerrar) => {
                            const y = (g) => () => { cerrar(); g(); };
                            return (_jsxs(_Fragment, { children: [almacen.ia && _jsx(Opcion, { icono: _jsx(Sparkles, { size: 17 }), nota: "Repasa acordes, estribillos y erratas", onClick: y(() => setPanel('ia')), children: "Corregir con IA" }), _jsx(Opcion, { icono: _jsx(History, { size: 17 }), onClick: y(() => setPanel('historial')), children: "Versiones anteriores" }), _jsx(Opcion, { icono: _jsx(Undo, { size: 17 }), disabled: !m.cambiada || m.publicada === null, onClick: y(() => { mesa.descartar(); avisar('Como está publicada.', { titulo: 'Deshacer', hacer: mesa.deshacer }); }), children: "Volver a la publicada" }), _jsx("hr", {}), _jsx(Opcion, { icono: _jsx(Link2, { size: 17 }), nota: "Para otro editor", onClick: y(() => void copiarEnlace()), children: "Copiar el enlace" }), _jsx(Opcion, { icono: _jsx(Copy, { size: 17 }), onClick: y(copiar), children: "Copiar el ChordPro" }), _jsx(Opcion, { icono: _jsx(Download, { size: 17 }), onClick: y(descargar), children: "Descargar el archivo" }), _jsx(Opcion, { icono: _jsx(FoldVertical, { size: 17 }), elegida: junta, onClick: y(() => setJunta(!junta)), children: "L\u00EDneas m\u00E1s juntas" }), _jsxs(Opcion, { icono: _jsx(CaseSensitive, { size: 17 }), onClick: y(() => setNotacion(notacion === 'ES' ? 'EN' : 'ES')), children: ["Acordes en ", notacion === 'ES' ? 'C D E' : 'Do Re Mi'] }), _jsx("hr", {}), _jsx(Opcion, { icono: _jsx(Trash2, { size: 17 }), peligro: true, onClick: y(() => {
                                            const sig = cola[en + 1] ?? cola[en - 1];
                                            ponerCola(cola.filter((p) => p !== path));
                                            borrarCanciones([f]);
                                            if (sig)
                                                abrirCancion(sig);
                                            else
                                                irA(alCatalogo());
                                        }), children: "Borrar la canci\u00F3n" })] }));
                        } })] }), _jsxs("div", { className: escucha ? 'cuerpo con-escucha' : 'cuerpo', children: [cabeCola && conCola && _jsx(Cola, { cat: cat, cola: cola, path: path }), _jsx("div", { className: "paneles", children: visibles.map((v) => (_jsx("section", { className: `panel p-${v}`, "aria-label": NOMBRES[v], children: v === 'acordes' ? _jsx(VistaAcordes, { notacion: notacion, suenan: escucha && oir }) : v === 'texto' ? _jsx(VistaTexto, {}) : v === 'hoja' ? _jsx(VistaHoja, { notacion: notacion, oscuro: oscuro }) : _jsx(Suspense, { children: _jsx(Originales, { slug: f.slug }) }) }, v))) }), escucha && _jsx(Suspense, { children: _jsx(Escucha, { fila: f, cerrar: () => setEscucha(false), siguiente: en >= 0 && en < cola.length - 1 ? () => salto(1) : null }) }), ficha && _jsx(Ficha, { fila: f, cerrar: cerrarFicha, flota: flota }), panel === 'historial' && _jsx(Suspense, { children: _jsx(Historial, { path: path, cerrar: () => setPanel('') }) }), panel === 'ia' && _jsx(Suspense, { children: _jsx(Corregir, { original: original?.texto ?? '', cerrar: () => setPanel('') }) }), panel === 'avisos' && (_jsxs("div", { className: "avisos", role: "dialog", "aria-label": "Avisos", children: [avisos.length === 0 && _jsxs("p", { children: [_jsx(Check, { size: 17 }), " Lista para cantar."] }), _jsx("ul", { children: avisos.map((a, i) => (_jsxs("li", { children: [_jsxs("button", { type: "button", className: a.grave ? 'grave' : '', onClick: () => { mesa.irA(a.linea, 'avisos'); if (flota)
                                                setPanel(''); }, children: [_jsxs("small", { children: ["L\u00EDnea ", a.linea + 1] }), a.texto] }), a.arreglo && _jsx("button", { type: "button", className: "arregla", onClick: () => a.arreglo && mesa.cambiar(a.arreglo.cambios), children: a.arreglo.titulo })] }, `${a.from}${a.texto}${i}`))) })] }))] }), !ancha && _jsxs("footer", { className: "pie", children: [vistasBotones, _jsx("span", { className: "hueco-flex" }), leerPartituras(texto).length > 0 && ancho >= 760 && _jsx("span", { className: "nota", children: leerPartituras(texto).length === 1 ? 'Lleva una partitura' : `Lleva ${leerPartituras(texto).length} partituras` }), aRepertorio] })] }));
}
