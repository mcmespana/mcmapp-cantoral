import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Las piezas de «Añadir»: ver una canción que aún no está, decidir dónde va y meterla. */
import { Archive, ArchiveRestore, ArrowLeft, Check, ChevronDown, ExternalLink, Pencil, Plus, RefreshCw, Replace, Search, Tag } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { almacen, apuntar, useAlmacen } from '../almacen';
import { reservas, useFuentes } from '../fuentes';
import { mostrar } from '../motor/acordes';
import { dato, leerDatos } from '../motor/cancion';
import { ESTADOS, etiquetas, lote, NAVIDAD, numeroLibre, slugDe, sugerirTags, tambienEn, usados } from '../motor/catalogo';
import { IGNORADAS } from '../motor/fuentes';
import { llano } from '../motor/titulos';
import { anadir, conTags, entreTonos, enTono, reemplazar, sinLetra } from '../motor/traer';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ponerCon, useAjuste, useAncho, useEnRuta, useRuta } from '../navegar';
import { MapaNumeros } from './Acciones';
import { Hoja } from './Hoja';
import { VerOriginal } from './Originales';
import { cuantas, Dialogo, ElegirEtiquetas, Menu, Opcion, Pestanas, Vacio } from './piezas';
const guardaOriginal = (path, o) => {
    if (o?.texto || o?.fotos?.length)
        apuntar(`original:${slugDe(path.slice(path.lastIndexOf('/') + 1))}`, o);
};
/** Mete canciones en el cantoral y guarda su original para compararlo luego. */
export function meter(entradas, abrir = false) {
    const l = anadir(almacen.cat, entradas, reservas());
    if (!l.paths.length || !hacer(l))
        return [];
    l.paths.forEach((p, i) => guardaOriginal(p, entradas[i].original));
    if (abrir)
        abrirCancion(l.paths[0], l.paths);
    return l.paths;
}
/** Cambia la que ya está por esta, sin mover su número ni sus datos. */
export function cambiar(fila, texto, estado, original) {
    if (!hacer(reemplazar(almacen.cat, fila.path, texto, estado))) {
        avisar(`«${fila.titulo}» ya está así.`);
        return false;
    }
    guardaOriginal(fila.path, original);
    return true;
}
/** Baja lo que haga falta de una versión, una sola vez. */
const bajadas = new Map();
export function textoDe(c, k = 0, otraVez = false) {
    const v = c.versiones[k];
    if (v.texto !== undefined)
        return Promise.resolve({ texto: v.texto, original: v.original });
    const clave = `${c.id}|${v.nombre}`;
    let p = bajadas.get(clave);
    if ((!p || otraVez) && v.pedir) {
        p = v.pedir(otraVez);
        bajadas.set(clave, p);
        p.catch(() => bajadas.delete(clave));
    }
    return p ?? Promise.reject(new Error('Sin texto'));
}
export function archivar(claves, fuera) {
    const j = JSON.parse(almacen.leer(IGNORADAS) ?? '{}');
    for (const { clave, titulo } of claves) {
        if (fuera)
            j[clave] = { title: titulo, section: '', section_letter: '', archived_at: new Date().toISOString().slice(0, 19) };
        else
            delete j[clave];
    }
    const l = lote(`${claves.length === 1 ? `«${claves[0].titulo}»` : cuantas(claves.length)} ${fuera ? 'fuera de las que faltan' : 'otra vez entre las que faltan'}`);
    l.pon.set(IGNORADAS, `${JSON.stringify(j, null, 2)}\n`);
    hacer(l);
}
/** Categoría, número y estado, en una línea. */
export function ElegirDonde({ v, cambiar }) {
    const { cat } = useAlmacen();
    const c = cat.porLetra.get(v.letra);
    const ocupa = v.numero ? usados(cat, v.letra).get(v.numero) : undefined;
    const n = c ? (v.numero ?? numeroLibre(cat, v.letra, reservas())) : null;
    return (_jsxs("div", { className: "donde", children: [_jsxs("select", { "aria-label": "Categor\u00EDa", value: v.letra, onChange: (e) => cambiar({ letra: e.target.value, numero: null }), children: [_jsx("option", { value: "", disabled: true, children: "Elige categor\u00EDa" }), cat.categorias.map((x) => _jsxs("option", { value: x.letra, children: [x.letra, ". ", x.nombre] }, x.letra))] }), c && (_jsx(Menu, { clase: "como-campo", etiqueta: "Cambiar el n\u00FAmero", ancho: 370, boton: _jsxs(_Fragment, { children: ["N\u00BA ", n, _jsx(ChevronDown, { size: 14 })] }), children: (cerrar) => _jsx(MapaNumeros, { letra: v.letra, actual: n, nueva: true, elegir: (k) => { cerrar(); cambiar({ numero: k }); } }) })), c?.clave === NAVIDAD && (_jsxs("select", { "aria-label": "Tipo de villancico", value: v.sub, onChange: (e) => cambiar({ sub: e.target.value }), children: [_jsx("option", { value: "", children: "Sin tipo" }), c.subs.map((s) => _jsx("option", { value: s.slug, children: s.titulo }, s.slug))] })), _jsx("select", { "aria-label": "Estado", value: v.estado, onChange: (e) => cambiar({ estado: e.target.value }), children: Object.keys(ESTADOS).map((e) => _jsx("option", { value: e, children: ESTADOS[e] }, e)) }), ocupa && _jsxs("p", { className: "nota", children: ["El ", v.numero, " es de \u00AB", ocupa.titulo, "\u00BB: esa y las siguientes corren uno."] })] }));
}
/** Una que no está: se ve, se elige versión y sitio, y entra. */
export function PanelCandidata({ c, volver, hecho, mas }) {
    const { cat } = useAlmacen();
    const [k, setK] = useState(0);
    const [t, setT] = useState(null);
    const [fallo, setFallo] = useState('');
    const [ver, setVer] = useState(c.ver ?? 'hoja');
    const [aparte, setAparte] = useState(false);
    const [d, setD] = useState({ letra: c.letra, numero: c.numero, sub: c.sub ?? '', estado: c.estado });
    const [tags, setTags] = useState(new Set());
    const [notacion] = useAjuste('notacion', 'ES');
    const version = c.versiones[k] ?? c.versiones[0];
    const sugeridas = useMemo(() => {
        if (!t || !d.letra)
            return [];
        const ya = new Set(leerDatos(t.texto).tag ?? []);
        return sugerirTags(etiquetas(cat), c.titulo, d.letra, t.texto, 5).filter((e) => !ya.has(e.slug));
    }, [t, d.letra, cat, c.titulo]);
    // Otra versión puede venir en otro tono: el bueno es el de la fuente de la que salió.
    const suTono = dato(c.versiones[0].texto ?? '', 'key');
    const otroTono = t ? dato(t.texto, 'key') : '';
    const cambiaTono = k > 0 && entreTonos(otroTono, suTono) !== 0;
    // La lista se rehace con cada cambio del cantoral, y no por eso hay que volver a traerla.
    const vez = useRef(0);
    const trae = (otraVez = false) => {
        const esta = ++vez.current;
        setT(null);
        setFallo('');
        textoDe(c, k, otraVez).then((x) => esta === vez.current && setT(x), (e) => esta === vez.current && setFallo(e.message));
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => { trae(); return () => { vez.current++; }; }, [c.id, k]);
    const falta = c.situacion.como === 'falta' || c.situacion.como === 'archivada';
    const fila = 'fila' in c.situacion ? c.situacion.fila : undefined;
    const pon = (abrir) => {
        if (!t)
            return;
        // Lo de su Word o PDF se guarda aunque se elija otra versión, para comparar.
        const original = t.original ?? c.versiones[0].original;
        const paths = meter([{ ...d, texto: tags.size ? conTags(t.texto, tags) : t.texto, empuja: d.numero !== null, original }], abrir);
        if (paths.length && !abrir)
            hecho(paths);
    };
    const cambia = () => {
        if (t && fila && cambiar(fila, t.texto, d.estado, t.original ?? c.versiones[0].original))
            hecho([fila.path]);
    };
    const nav = cat.porClave.get(NAVIDAD);
    const vistas = [['hoja', 'Hoja'], ['texto', 'ChordPro']];
    if (t?.original?.texto || t?.original?.fotos?.length)
        vistas.push(['original', 'Original']);
    if (fila)
        vistas.push(['hay', 'La que hay']);
    const avisos = [...(k === 0 ? c.avisos : []), ...(t?.avisos ?? [])];
    return (_jsxs("article", { className: "candidata", "aria-label": c.titulo, children: [_jsxs("header", { children: [volver && _jsx("button", { type: "button", className: "icono", "aria-label": "Volver a la lista", onClick: volver, children: _jsx(ArrowLeft, { size: 20 }) }), _jsxs("div", { className: "tit", children: [_jsx("h2", { children: c.titulo }), _jsx("small", { children: [c.autor, c.sitio].filter(Boolean).join(', ') })] }), _jsx(Pestanas, { nombre: "Ver", valor: vistas.some(([v]) => v === ver) ? ver : 'hoja', cambiar: setVer, opciones: vistas })] }), c.versiones.length > 1 && (_jsx("div", { className: "pildoras", role: "group", "aria-label": "Versi\u00F3n", children: c.versiones.map((v, i) => _jsx("button", { type: "button", className: "pildora", "aria-pressed": i === k, onClick: () => setK(i), children: v.nombre }, v.nombre)) })), (version.url || version.repetir) && (_jsxs("div", { className: "fila-mandos de-version", children: [version.url && _jsxs("a", { className: "boton", href: version.url, target: "_blank", rel: "noreferrer", children: [_jsx(ExternalLink, { size: 16 }), "Verla en la web"] }), version.repetir && (t || fallo) && _jsxs("button", { type: "button", onClick: () => trae(true), children: [_jsx(RefreshCw, { size: 16 }), version.repetir] })] })), avisos.length > 0 && _jsx("ul", { className: "nota avisos-lista", children: avisos.map((a) => _jsx("li", { children: a }, a)) }), cambiaTono && t && _jsxs("p", { className: "aviso-linea", children: ["En ", c.versiones[0].nombre, " est\u00E1 en ", mostrar(suTono, notacion), " y aqu\u00ED en ", mostrar(otroTono, notacion), ".", _jsxs("button", { type: "button", onClick: () => setT({ ...t, texto: enTono(t.texto, suTono) }), children: ["Pasarla a ", mostrar(suTono, notacion)] })] }), _jsx("div", { className: "candidata-ver", children: ver === 'hay' && fila ? _jsx(Hoja, { texto: fila.texto }) : fallo ? _jsxs(Vacio, { titulo: "No la he podido traer", children: [_jsx("p", { children: fallo }), _jsx("button", { type: "button", onClick: () => trae(!!version.repetir), children: "Probar otra vez" })] })
                    : !t ? _jsxs("p", { className: "nota", children: ["Trayendo ", version.nombre, "\u2026"] })
                        : ver === 'texto' ? _jsx("pre", { children: t.texto }) : ver === 'original' && t.original ? _jsx(VerOriginal, { o: t.original }) : _jsx(Hoja, { texto: t.texto }) }), _jsxs("footer", { children: [fila && _jsxs("p", { className: "nota", children: [c.situacion.como === 'fuera' ? 'Está en' : 'Ya está en', " ", _jsxs("a", { href: enlace('cancion', fila.path.replace(/^songs\//, '')), children: [fila.categoria.nombre, ", ", fila.numero] }), c.situacion.como === 'fuera' && ', pero no sale en Navidad.'] }), fila && !falta && !aparte ? (_jsxs("div", { className: "fila-mandos", children: [c.situacion.como === 'fuera' && nav && _jsx(Menu, { clase: "principal", boton: _jsxs(_Fragment, { children: ["Que salga tambi\u00E9n en Navidad", _jsx(ChevronDown, { size: 14 })] }), children: (cerrar) => [...nav.subs.map((s) => ({ s: s.slug, t: s.titulo })), { s: '', t: 'Sin tipo' }].map((s) => _jsx(Opcion, { elegida: c.sub === s.s, onClick: () => { cerrar(); if (hacer(tambienEn(almacen.cat, [fila.path], NAVIDAD, s.s)))
                                        hecho([fila.path]); }, children: s.t }, s.s)) }), _jsxs("button", { type: "button", className: c.situacion.como === 'esta' ? 'principal' : '', disabled: !t || sinLetra(t.texto), title: "Conserva su n\u00FAmero, sus etiquetas, sus enlaces y sus repertorios", onClick: cambia, children: [_jsx(Replace, { size: 17 }), "Cambiar la que hay por esta"] }), _jsxs("button", { type: "button", onClick: () => setAparte(true), children: [_jsx(Plus, { size: 17 }), "A\u00F1adirla aparte"] }), mas] })) : (_jsxs(_Fragment, { children: [sugeridas.length > 0 && _jsx("div", { className: "pildoras", role: "group", "aria-label": "Etiquetas que le pueden ir bien", children: sugeridas.map((e) => _jsx("button", { type: "button", className: "pildora", "aria-pressed": tags.has(e.slug), onClick: () => { const s = new Set(tags); if (!s.delete(e.slug))
                                        s.add(e.slug); setTags(s); }, children: e.label }, e.slug)) }), _jsx(ElegirDonde, { v: d, cambiar: (x) => setD({ ...d, ...x }) }), _jsxs("div", { className: "fila-mandos", children: [_jsxs("button", { type: "button", className: "principal", disabled: !t || !d.letra, onClick: () => pon(false), children: [_jsx(Check, { size: 18 }), "A\u00F1adir"] }), _jsxs("button", { type: "button", disabled: !t || !d.letra, onClick: () => pon(true), children: [_jsx(Pencil, { size: 17 }), "A\u00F1adir y editar"] }), aparte ? _jsx("button", { type: "button", onClick: () => setAparte(false), children: "Volver" }) : mas, c.archivar && c.situacion.como === 'falta' && _jsxs("button", { type: "button", onClick: () => { archivar([{ clave: c.archivar, titulo: c.titulo }], true); hecho([]); }, children: [_jsx(Archive, { size: 17 }), "No la quiero"] }), c.archivar && c.situacion.como === 'archivada' && _jsxs("button", { type: "button", onClick: () => archivar([{ clave: c.archivar, titulo: c.titulo }], false), children: [_jsx(ArchiveRestore, { size: 17 }), "Volver a ponerla"] })] })] }))] })] }));
}
const SITUACION = { falta: 'Faltan', esta: 'Ya están', fuera: 'Fuera de Navidad', archivada: 'Archivadas' };
/** Una fuente entera: buscar, ver, y traer una o muchas. */
export function ListaCandidatas({ todas, nombre, siempre = false, alVer, vacio, extra, sinEleccion, aLaVez = 4, leidas }) {
    useFuentes();
    const estrecho = useAncho() < 900;
    const [q, setQ] = useEnRuta('busca', '', 'teclea');
    const { con } = useRuta();
    const cual = con.ver && con.ver in SITUACION ? con.ver : 'falta';
    const abierta = con.abierta ?? '';
    const [marcadas, setMarcadas] = useState(new Set());
    const [hechas, setHechas] = useState([]);
    const [va, setVa] = useState('');
    const [bulto, setBulto] = useState('');
    const [tags, setTags] = useState(new Set());
    const [suyas, setSuyas] = useState(new Map());
    const [etiqueta, setEtiqueta] = useState(false);
    const ultima = useRef('');
    const caja = useRef(null);
    const cuentas = useMemo(() => {
        const m = new Map();
        for (const c of todas)
            m.set(c.situacion.como, (m.get(c.situacion.como) ?? 0) + 1);
        return m;
    }, [todas]);
    const k = llano(q.trim());
    const salen = useMemo(() => todas.filter((c) => c.situacion.como === cual && (!k || llano(`${c.titulo} ${c.autor} ${c.sitio}`).includes(k))), [todas, cual, k]);
    const c = todas.find((x) => x.id === abierta) ?? (estrecho ? undefined : salen[0]);
    const elegidas = salen.filter((x) => marcadas.has(x.id));
    const ver = useRef(alVer);
    ver.current = alVer;
    useEffect(() => { const t = setTimeout(() => ver.current?.(salen.slice(0, 20)), 400); return () => clearTimeout(t); }, [salen]);
    const siguiente = (paths) => {
        if (paths.length)
            setHechas((h) => [...h, ...paths]);
        const i = salen.findIndex((x) => x.id === c?.id);
        ponerCon({ abierta: estrecho ? '' : (salen[i + 1] ?? salen[i - 1])?.id }, 'calla');
    };
    const marcar = (id, rango) => {
        const s = new Set(marcadas);
        const ids = salen.map((x) => x.id);
        const [i, j] = [ids.indexOf(ultima.current), ids.indexOf(id)];
        if (rango && i >= 0)
            for (const x of ids.slice(Math.min(i, j), Math.max(i, j) + 1))
                s.add(x);
        else if (!s.delete(id))
            s.add(id);
        ultima.current = id;
        setMarcadas(s);
    };
    const traer = async (van) => {
        const sin = van.filter((x) => !x.letra).length;
        if (sin && !bulto)
            return avisar(`${cuantas(sin)} no ${sin === 1 ? 'tiene' : 'tienen'} categoría: elígela al lado.`, undefined, true);
        const entradas = [];
        const mal = [];
        let n = 0;
        const cola = [...van];
        const textos = new Map();
        setVa(`0 de ${van.length}`);
        await Promise.all(Array.from({ length: aLaVez }, async () => {
            for (let x = cola.shift(); x; x = cola.shift()) {
                try {
                    textos.set(x.id, await textoDe(x, x.bulto));
                }
                catch {
                    mal.push(x.titulo);
                }
                setVa(`${++n} de ${van.length}`);
            }
        }));
        for (const x of van) {
            const t = textos.get(x.id);
            const con = [...tags, ...(suyas.get(x.id) ?? [])];
            if (t)
                entradas.push({ letra: x.letra || bulto, numero: x.numero, sub: x.sub, estado: x.estado, texto: con.length ? conTags(t.texto, con) : t.texto, original: t.original });
        }
        setVa('');
        const paths = meter(entradas);
        setHechas((h) => [...h, ...paths]);
        setMarcadas(new Set());
        setTags(new Set());
        setSuyas(new Map());
        if (mal.length)
            avisar(`No he podido traer ${mal.length === 1 ? `«${mal[0]}»` : cuantas(mal.length)}.`, undefined, true);
    };
    const vivas = hechas.filter((p) => almacen.leer(p) !== null);
    const grupos = [...new Set(salen.map((x) => x.grupo))];
    const seEligen = !sinEleccion && (cual === 'falta' || cual === 'fuera');
    const nav = almacen.cat.porClave.get(NAVIDAD);
    const conEtiquetas = tags.size + [...suyas.values()].filter((s) => s.size).length;
    return (_jsxs("div", { className: "traer-dos", children: [(!estrecho || !c) && (_jsxs("div", { className: "traer-lista", children: [_jsxs("div", { className: "filtros", children: [_jsxs("label", { className: "buscar", children: [_jsx(Search, { size: 18, "aria-hidden": true }), _jsx("input", { type: "search", value: q, placeholder: `Buscar en ${nombre}`, "aria-label": `Buscar en ${nombre}`, onChange: (e) => { setQ(e.target.value); caja.current?.scrollTo(0, 0); } })] }), Object.keys(SITUACION).filter((s) => cuentas.get(s) || s === cual).map((s) => _jsxs("button", { type: "button", className: "pildora", "aria-pressed": cual === s, onClick: () => { ponerCon({ ver: s === 'falta' ? '' : s, abierta: '' }); setMarcadas(new Set()); }, children: [SITUACION[s], " ", cuentas.get(s) ?? 0] }, s)), extra] }), vivas.length > 0 && _jsxs("div", { className: "hechas", children: [_jsx("span", { children: cuantas(vivas.length, 'puesta', 'puestas') }), _jsxs("button", { type: "button", onClick: () => abrirCancion(vivas[0], vivas), children: [_jsx(Pencil, { size: 16 }), "Repasarlas una a una"] })] }), leidas && !va && (leidas.listas.length > 0 || leidas.leyendo > 0) && (_jsxs("div", { className: "hechas", children: [_jsx("span", { children: leidas.leyendo > 0 ? `La IA está leyendo ${cuantas(leidas.leyendo)}` : `${cuantas(leidas.listas.length, 'leída', 'leídas')} con IA, sin añadir` }), !leidas.leyendo && _jsxs("button", { type: "button", onClick: () => traer(leidas.listas).catch(avisarFallo), children: [_jsx(Check, { size: 16 }), "A\u00F1adirlas"] })] })), _jsxs("div", { className: "rollo", ref: caja, children: [!salen.length && _jsx(Vacio, { titulo: k ? 'No hay ninguna así' : cual === 'falta' ? 'No falta ninguna' : 'Ninguna', children: !k && vacio }), grupos.map((g) => (_jsxs("section", { className: "grupo-cat", children: [g && _jsxs("header", { children: [_jsx("h2", { children: g }), _jsx("span", { className: "tenue", children: salen.filter((x) => x.grupo === g).length }), _jsx("span", { className: "hueco-flex" }), seEligen && _jsx("button", { type: "button", onClick: () => {
                                                    const ids = salen.filter((x) => x.grupo === g).map((x) => x.id);
                                                    const todasYa = ids.every((x) => marcadas.has(x));
                                                    const s = new Set(marcadas);
                                                    for (const x of ids)
                                                        if (todasYa)
                                                            s.delete(x);
                                                        else
                                                            s.add(x);
                                                    setMarcadas(s);
                                                }, children: salen.filter((x) => x.grupo === g).every((x) => marcadas.has(x.id)) ? 'Ninguna' : 'Todas' })] }), _jsx("ul", { children: salen.filter((x) => x.grupo === g).slice(0, siempre && !k ? 300 : 1000).map((x) => (_jsxs("li", { className: `cancion${marcadas.has(x.id) ? ' marcada-c' : ''}`, "aria-current": x === c || undefined, children: [seEligen && _jsx("label", { className: "marca", children: _jsx("input", { type: "checkbox", checked: marcadas.has(x.id), "aria-label": `Elegir ${x.titulo}`, onChange: (e) => marcar(x.id, e.nativeEvent.shiftKey) }) }), _jsx("button", { type: "button", className: "abre", onClick: () => ponerCon({ abierta: x.id }), children: _jsxs("span", { className: "tit", children: [x.titulo, x.autor && _jsx("small", { children: x.autor })] }) }), _jsx("span", { className: "tenue sitio-c", children: x.sitio })] }, x.id))) })] }, g)))] }), elegidas.length > 0 && (_jsxs("div", { className: "seleccion", role: "toolbar", "aria-label": "Con las elegidas", children: [_jsx("strong", { children: cuantas(elegidas.length) }), elegidas.some((x) => !x.letra) && _jsxs("select", { "aria-label": "Categor\u00EDa de las que no tienen", value: bulto, onChange: (e) => setBulto(e.target.value), children: [_jsx("option", { value: "", children: "\u00BFEn qu\u00E9 categor\u00EDa?" }), almacen.cat.categorias.map((y) => _jsxs("option", { value: y.letra, children: [y.letra, ". ", y.nombre] }, y.letra))] }), cual === 'fuera' && nav && _jsx(Menu, { clase: "principal", boton: _jsxs(_Fragment, { children: ["Tambi\u00E9n en Navidad", _jsx(ChevronDown, { size: 14 })] }), children: (cerrar) => [...nav.subs.map((s) => ({ s: s.slug, t: s.titulo })), { s: '', t: 'Sin tipo' }].map((s) => _jsx(Opcion, { onClick: () => {
                                        cerrar();
                                        if (hacer(tambienEn(almacen.cat, elegidas.flatMap((x) => ('fila' in x.situacion && x.situacion.fila ? [x.situacion.fila.path] : [])), NAVIDAD, s.s)))
                                            setMarcadas(new Set());
                                    }, children: s.t }, s.s)) }), _jsx("button", { type: "button", className: cual === 'falta' ? 'principal' : '', disabled: !!va, onClick: () => traer(elegidas).catch(avisarFallo), children: va ? `Trayendo ${va}` : cual === 'falta' ? 'Añadirlas' : 'Añadirlas aparte' }), _jsxs("button", { type: "button", onClick: () => setEtiqueta(true), children: [_jsx(Tag, { size: 17 }), "Etiquetas", conEtiquetas > 0 && ` (${conEtiquetas})`] }), cual === 'falta' && elegidas.every((x) => x.archivar) && _jsxs("button", { type: "button", onClick: () => { archivar(elegidas.map((x) => ({ clave: x.archivar, titulo: x.titulo })), true); setMarcadas(new Set()); }, children: [_jsx(Archive, { size: 17 }), "No las quiero"] }), _jsx("button", { type: "button", onClick: () => setMarcadas(new Set()), children: "Soltarlas" })] }))] })), c ? _jsx(PanelCandidata, { c: c, volver: estrecho ? () => ponerCon({ abierta: '' }) : undefined, hecho: siguiente }, c.id) : !estrecho && _jsx("div", { className: "candidata" }), etiqueta && _jsx(EtiquetasDelLote, { canciones: elegidas, bulto: bulto, tags: tags, suyas: suyas, setTags: setTags, setSuyas: setSuyas, cerrar: () => setEtiqueta(false) })] }));
}
const alterna = (s, x, pon = !s?.has(x)) => {
    const n = new Set(s);
    if (pon)
        n.add(x);
    else
        n.delete(x);
    return n;
};
/** Antes de añadir varias: las etiquetas de todas, y las que le van a cada una. */
function EtiquetasDelLote({ canciones, bulto, tags, suyas, setTags, setSuyas, cerrar }) {
    const { cat } = useAlmacen();
    const todas = useMemo(() => etiquetas(cat), [cat]);
    const [textos, setTextos] = useState(new Map());
    // Con la letra delante se acierta más. La IA no: leer cuesta, y ya se leerán al añadirlas.
    useEffect(() => {
        let vale = true;
        for (const c of canciones)
            if (!c.versiones[c.bulto ?? 0].repetir?.startsWith('Leer'))
                void textoDe(c, c.bulto).then((t) => vale && setTextos((m) => new Map(m).set(c.id, t.texto)), () => { });
        return () => { vale = false; };
        // Las elegidas no cambian con el diálogo abierto.
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const filas = canciones.map((c) => {
        const t = textos.get(c.id) ?? '';
        const ya = new Set([...(leerDatos(t).tag ?? []), ...tags]);
        return { c, van: sugerirTags(todas, c.titulo, c.letra || bulto, t, 6, true).filter((e) => !ya.has(e.slug)) };
    });
    const con = filas.filter((f) => f.van.length);
    const pone = (c, e) => setSuyas(new Map(suyas).set(c.id, alterna(suyas.get(c.id), e.slug)));
    return (_jsx(Dialogo, { titulo: `Etiquetas para ${cuantas(canciones.length)}`, cerrar: cerrar, ancho: 860, pie: _jsxs(_Fragment, { children: [con.length > 0 && _jsx("button", { type: "button", onClick: () => setSuyas(new Map([...suyas, ...con.map(({ c, van }) => [c.id, new Set([...(suyas.get(c.id) ?? []), ...van.map((e) => e.slug)])])])), children: "Poner todas las que propone" }), _jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", className: "principal", onClick: cerrar, children: "Listo" })] }), children: _jsxs("div", { className: "etiquetas-lote", children: [_jsxs("section", { children: [_jsx("h3", { children: "En todas" }), _jsx(ElegirEtiquetas, { todas: todas, puestas: new Map([...tags].map((s) => [s, 1])), total: 1, cambiar: (s, pon) => setTags(alterna(tags, s, pon)) })] }), _jsxs("section", { children: [_jsx("h3", { children: "En cada una" }), !con.length && _jsx("p", { className: "nota", children: "No se me ocurre ninguna por el t\u00EDtulo ni la letra." }), _jsx("ul", { children: con.map(({ c, van }) => (_jsxs("li", { children: [_jsx("span", { children: c.titulo }), _jsx("div", { className: "pildoras", children: van.map((e) => _jsx("button", { type: "button", className: "pildora", "aria-pressed": !!suyas.get(c.id)?.has(e.slug), onClick: () => pone(c, e), children: e.label }, e.slug)) })] }, c.id))) })] })] }) }));
}
