import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Las canciones que no tienen grabación, con la que se propone para cada una: se escucha y se dice si es. */
import { ArrowLeft, ArrowUpRight, Check, Headphones, KeyRound, Play, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAlmacen } from '../almacen';
import { buscada, buscar, buscarTodas, noEs, pararBusqueda, propuesta, siEra, useGrabaciones } from '../grabaciones';
import { ponerCampo } from '../motor/catalogo';
import { adivinar, escuchable, incrustar, valorEnlace } from '../motor/enlaces';
import { deQuien, direccion, enYoutube, foto, ponerGrabaciones, sinDuda, sinGrabacion, soloLetra } from '../motor/grabaciones';
import { avisar, avisarFallo, enlace, hacer, ponerCon, useAncho, useRuta } from '../navegar';
import { mandaAqui, useSesion } from '../sesion';
import { Proponer } from './escucha/Proponer';
import { abrirVideo } from './escucha/reproductor';
import { Cabecera, Vacio } from './piezas';
export function Grabaciones() {
    const { cat, modo } = useAlmacen();
    const g = useGrabaciones();
    const manda = mandaAqui(useSesion());
    const movil = useAncho() < 760;
    const [seguras, dudosas, nada] = useMemo(() => {
        const todas = cat.filas.filter(sinGrabacion).map((f) => ({ f, h: propuesta(f) }));
        const segura = (x) => sinDuda(x.f, x.h);
        return [todas.filter(segura), todas.filter((x) => x.h.videos.length && !segura(x)), todas.filter((x) => !x.h.videos.length)];
        // `propuesta` sale de `g`.
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [cat, g]);
    const lista = useMemo(() => (g.cargado ? [...seguras, ...dudosas, ...nada] : []), [g.cargado, seguras, dudosas, nada]);
    const { con } = useRuta();
    const path = con.cancion ? `songs/${con.cancion}` : '';
    // En el móvil es otra pantalla, y con atrás se vuelve a la lista.
    const setPath = (p) => ponerCon({ cancion: p.replace(/^songs\//, '') }, movil && p ? 'teclea' : 'calla');
    /** Hasta que no se pide oír una, no se carga YouTube. Luego suenan solas al pasar. */
    const [oir, setOir] = useState(false);
    const donde = useRef(0);
    /** Al quedarse sin propuestas baja al último grupo: las flechas siguen desde donde estaba. */
    const seFue = useRef(null);
    const esta = lista.findIndex((x) => x.f.path === path);
    if (esta >= 0)
        donde.current = esta;
    // La que se acaba de poner sale de la lista: sigue la que ocupa su sitio.
    const una = lista[esta] ?? (path || !movil ? lista[Math.min(donde.current, lista.length - 1)] : undefined);
    const caja = useRef(null);
    const r = useRef(null);
    const elegir = useCallback((x, suena = false) => {
        if (!x)
            return;
        setPath(x.f.path);
        if (suena)
            setOir(true);
    }, []);
    const [otra, setOtra] = useState('');
    useEffect(() => {
        setOtra('');
        if (una)
            setPath(una.f.path);
        caja.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
    }, [una?.f.path]);
    const video = una?.h.videos.find((v) => v.id === otra) ?? una?.h.videos[0];
    const poner = (cuales, v, dura) => {
        hacer(ponerGrabaciones(cat, cuales.map(({ f, h }) => ({ path: f.path, video: v ?? h.videos[0], letras: h.letras, dura }))));
    };
    const esEsta = (v) => una && poner([una], v, r.current?.dura());
    const quitar = (v) => {
        if (!una)
            return;
        if (una.h.videos.length === 1)
            seFue.current = { path: una.f.path, i: donde.current };
        noEs(una.f, v);
        setOtra('');
        avisar('Esa ya no se propone.', { titulo: 'Deshacer', hacer: () => { seFue.current = null; siEra(una.f, v); } });
    };
    const pegar = (t) => {
        const e = adivinar(t);
        if (!una || !e || !incrustar(e))
            return false;
        const y = escuchable(e);
        if (y?.tipo === 'youtube')
            poner([una], { id: y.id, titulo: e.nombre, canal: '' });
        else
            hacer(ponerCampo(cat, una.f.path, e.tipo, [valorEnlace(e)], `«${una.f.titulo}» ya tiene grabación`));
        return true;
    };
    const tecla = useRef(() => { });
    tecla.current = (e) => {
        const t = e.target;
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || t.closest?.('input,textarea,select,dialog,[popover]'))
            return;
        const enBoton = !!t.closest?.('button,a');
        const mueve = (d) => {
            const i = seFue.current?.path === una?.f.path && seFue.current ? seFue.current.i + (d > 0 ? 0 : d) : donde.current + d;
            seFue.current = null;
            elegir(lista[Math.max(0, Math.min(lista.length - 1, i))]);
        };
        const haz = {
            ArrowDown: () => mueve(1), ArrowUp: () => mueve(-1),
            Enter: enBoton || !video ? undefined : () => esEsta(video),
            Delete: video && (() => quitar(video)), Backspace: video && (() => quitar(video)),
            ' ': enBoton || !video ? undefined : () => {
                if (!oir)
                    return setOir(true);
                if (r.current?.suena())
                    r.current.parar();
                else
                    r.current?.tocar();
            },
        };
        const f = haz[e.key];
        if (!f)
            return;
        e.preventDefault();
        f();
    };
    useEffect(() => {
        const f = (e) => tecla.current(e);
        window.addEventListener('keydown', f);
        return () => { window.removeEventListener('keydown', f); pararBusqueda(); };
    }, []);
    // Con clave, la que se abre sin propuesta se busca en el momento.
    const [busca, setBusca] = useState(false);
    const falta = g.clave && !g.agotada && !g.va && una && !una.h.videos.length && !buscada(una.f) ? una.f : null;
    useEffect(() => {
        if (!falta)
            return;
        let vale = true;
        // Al pasar deprisa con las flechas no se gasta una búsqueda en cada una.
        const t = setTimeout(() => {
            setBusca(true);
            buscar(falta).catch(avisarFallo).finally(() => vale && setBusca(false));
        }, 700);
        return () => { vale = false; clearTimeout(t); setBusca(false); };
    }, [falta?.path]);
    const porBuscar = nada.filter((x) => !buscada(x.f));
    const grupo = (id, titulo, de, xs, boton) => xs.length > 0 && (_jsxs("section", { role: "group", "aria-labelledby": id, children: [_jsxs("header", { children: [_jsxs("div", { children: [_jsxs("h2", { id: id, children: [titulo, " ", _jsx("small", { children: xs.length })] }), _jsx("p", { children: de })] }), boton] }), xs.map(({ f, h }) => {
                const [v] = h.videos;
                return (_jsxs("div", { role: "option", id: `g-${f.path}`, "aria-selected": f === una?.f, tabIndex: -1, className: "una-sin", onClick: () => elegir({ f, h }, true), children: [v ? _jsx("img", { src: foto(v), alt: "", loading: "lazy", width: 96, height: 54 }) : _jsx("i", { children: _jsx(Headphones, { size: 19 }) }), _jsxs("span", { children: [_jsx("strong", { children: f.titulo }), _jsx("small", { children: v ? deQuien(v) : f.autor || f.categoria.nombre })] })] }, f.path));
            })] }));
    return (_jsxs("div", { className: "pagina", children: [_jsx(Cabecera, { seccion: "buzon", titulo: "Sin grabaci\u00F3n", antes: _jsx("a", { className: "boton icono", href: enlace('buzon', 'cantoral'), "aria-label": "Volver al buz\u00F3n", children: _jsx(ArrowLeft, { size: 20 }) }) }), !g.cargado ? _jsx("p", { className: "nota con-margen", children: "Mirando cu\u00E1les faltan\u2026" }) : !lista.length ? _jsx(Vacio, { titulo: "Todas tienen grabaci\u00F3n" }) : (_jsxs("div", { className: "sin-grabaciones", children: [_jsxs("div", { className: "rollo", ref: caja, role: "listbox", tabIndex: 0, "aria-label": "Canciones sin grabaci\u00F3n", "aria-activedescendant": una && `g-${una.f.path}`, children: [grupo('g-seguras', 'Seguras', 'De quien la canta y con el mismo título.', seguras, _jsxs("button", { type: "button", onClick: () => poner(seguras), children: [_jsx(Check, { size: 18 }), seguras.length === 1 ? 'Ponerla' : `Poner las ${seguras.length}`] })), grupo('g-dudosas', 'Por escuchar', 'Escúchala y di si es.', dudosas), grupo('g-nada', 'Sin encontrar', g.va ? `Buscando, van ${g.va.hechas} de ${g.va.de}.` : g.agotada ? 'Por hoy no quedan búsquedas en YouTube. Mañana, más.' : g.clave || !manda || modo === 'prueba' ? 'Búscala tú y pega el enlace.' : 'Con una clave gratuita de Google se buscan solas.', nada, g.va ? _jsx("button", { type: "button", onClick: pararBusqueda, children: "Parar" })
                                : g.clave && !g.agotada ? porBuscar.length > 0 && _jsxs("button", { type: "button", onClick: () => buscarTodas(porBuscar.map((x) => x.f)).catch(avisarFallo), children: [_jsx(Search, { size: 17 }), "Buscar ", porBuscar.length === 1 ? 'la que falta' : `las ${porBuscar.length}`] })
                                    : !g.clave && manda && modo !== 'prueba' && _jsxs("a", { className: "boton", href: enlace('ajustes', 'sistema/youtube'), children: [_jsx(KeyRound, { size: 17 }), "Poner la clave"] }))] }), una && (_jsxs("aside", { className: "mirador", "aria-label": una.f.titulo, children: [_jsxs("div", { className: "se-oye", children: [video && (oir ? _jsx(Pantalla, { v: video, mando: r, volver: () => caja.current?.focus({ preventScroll: true }) }, video.id)
                                        : _jsxs("button", { type: "button", className: "video poster", "aria-label": `Escuchar ${video.titulo}`, onClick: () => setOir(true), children: [_jsx("img", { src: foto(video).replace('mqdefault', 'hqdefault'), alt: "" }), _jsx("i", { children: _jsx(Play, { size: 30 }) })] })), _jsxs("header", { children: [_jsx("h2", { children: una.f.titulo }), _jsx("small", { children: [una.f.autor, una.f.categoria.nombre].filter(Boolean).join(', ') }), _jsx("a", { className: "boton icono", href: enlace('cancion', una.f.path.replace(/^songs\//, '')), "aria-label": "Abrir la canci\u00F3n", title: "Abrir la canci\u00F3n", children: _jsx(ArrowUpRight, { size: 20 }) })] }), video ? _jsx(Proponer, { texto: una.f.texto, video: video, hallada: una.h, esEsta: esEsta, noEs: quitar, ver: (v) => { setOtra(v.id); setOir(true); }, teclas: !movil })
                                        : busca && _jsx("p", { className: "nota", children: "Busc\u00E1ndola en YouTube\u2026" }), _jsxs("div", { className: video ? 'a-mano' : 'a-mano sola', children: [_jsx("input", { placeholder: video ? 'Pega otro enlace' : 'Pega el enlace', "aria-label": "Pegar un enlace", inputMode: "url", onPaste: (e) => { if (pegar(e.clipboardData.getData('text/plain')))
                                                    e.preventDefault(); }, onKeyDown: (e) => { if (e.key === 'Enter' && !pegar(e.currentTarget.value))
                                                    avisar('Ese enlace no se puede escuchar aquí.'); } }, una.f.path), _jsxs("a", { className: video ? 'boton' : 'boton principal', href: enYoutube(una.f.texto, una.f.titulo, una.h.letras), target: "_blank", rel: "noreferrer", children: [_jsx(Search, { size: 17 }), "Buscar en YouTube"] })] })] }), _jsx("pre", { className: "su-letra", tabIndex: 0, "aria-label": "La letra", children: soloLetra(una.f.texto) })] }))] }))] }));
}
function Pantalla({ v, mando, volver }) {
    const caja = useRef(null);
    const [fallo, setFallo] = useState('');
    useEffect(() => {
        if (!caja.current)
            return;
        const cierra = abrirVideo(caja.current, v.id, 0, {
            listo: (r) => { mando.current = r; r.tocar(); },
            // Al pulsar en el vídeo se queda él el teclado: se devuelve a la lista.
            cambia: () => { if (document.activeElement?.tagName === 'IFRAME')
                volver(); },
            falla: setFallo,
        });
        return () => { mando.current = null; cierra(); };
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [v.id]);
    return _jsxs(_Fragment, { children: [_jsx("div", { className: "video", ref: caja }), fallo && _jsxs("p", { className: "nota", role: "alert", children: [fallo, " ", _jsx("a", { href: direccion(v).replace('/embed/', '/watch?v='), target: "_blank", rel: "noreferrer", children: "Abrirlo fuera" })] })] });
}
