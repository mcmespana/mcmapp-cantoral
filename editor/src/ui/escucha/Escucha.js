import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Corregir los acordes con la grabación sonando: más despacio, repitiendo un trozo y sin soltar el teclado. */
import { CheckCheck, ChevronRight, FolderOpen, Pause, Play, Repeat, RotateCcw, RotateCw, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { almacen } from '../../almacen';
import { mesa, useMesa } from '../../estado';
import { leerDatos, ponerDato } from '../../motor/cancion';
import { ponerEstado } from '../../motor/catalogo';
import { adivinar, escuchable, incrustar, leerEnlaces, TIPOS, valorEnlace } from '../../motor/enlaces';
import { buscada, buscar, noEs, propuesta, siEra, useGrabaciones } from '../../grabaciones';
import { conGrabacion, direccion, enYoutube } from '../../motor/grabaciones';
import { avisar, hacer, useAjuste, useAncho } from '../../navegar';
import { Proponer } from './Proponer';
import { abrirVideo, deAudio } from './reproductor';
import { dejarTurno, grabacion, tomarTurno } from './turno';
const RITMOS = [[0.5, 'Mitad'], [0.75, 'Lento'], [1, 'Normal']];
const reloj = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Quien pulsa llega siempre un poco tarde. */
const REFLEJOS = 0.35;
export default function Escucha({ fila, cerrar, siguiente }) {
    const { texto } = useMesa();
    const movil = useAncho() < 760;
    const enlaces = useMemo(() => leerEnlaces(leerDatos(texto)).filter((e) => incrustar(e)), [texto]);
    const [suelto, setSuelto] = useState(null);
    // Si no tiene ninguna, suenan las que se proponen hasta que se diga cuál es.
    const g = useGrabaciones();
    const hallada = propuesta(fila);
    const sinNada = !suelto && !enlaces.length;
    const [busca, setBusca] = useState(false);
    const fuentes = suelto ? [suelto, ...enlaces] : enlaces.length ? enlaces
        : hallada.videos.map((v) => ({ tipo: 'video', nombre: v.titulo, url: direccion(v), propuesta: v }));
    const [url, setUrl] = useState('');
    // De entrada, la primera que se puede frenar y repetir.
    const puesta = fuentes.find((e) => e.url === url) ?? fuentes.find((e) => e.suelto || escuchable(e)) ?? fuentes[0];
    const que = !puesta ? null : puesta.suelto ? { tipo: 'audio', url: puesta.url } : escuchable(puesta);
    const clave = que ? (que.tipo === 'youtube' ? `${que.id}@${que.desde}` : que.url) : '';
    const caja = useRef(null);
    const audio = useRef(null);
    const r = useRef(null);
    const archivo = useRef(null);
    const [listo, setListo] = useState(false);
    const [suena, setSuena] = useState(false);
    const [fallo, setFallo] = useState('');
    const [ritmo, setRitmo] = useAjuste('escucha-ritmo', 1);
    const [oir, setOir] = useAjuste('oir-acordes', true);
    const [trozo, setTrozo] = useState(null);
    useEffect(() => {
        r.current = null;
        setListo(false);
        setSuena(false);
        setFallo('');
        setTrozo(null);
        const pon = (x) => {
            r.current = x;
            setListo(true);
        };
        if (que?.tipo === 'audio' && audio.current)
            pon(deAudio(audio.current));
        if (que?.tipo !== 'youtube' || !caja.current)
            return;
        return abrirVideo(caja.current, que.id, que.desde, {
            listo: pon,
            cambia: (s) => {
                setSuena(s);
                // Al pulsar en el vídeo se queda él el teclado: se devuelve a la letra.
                if (document.activeElement?.tagName === 'IFRAME')
                    document.querySelector('.acordes .letra')?.focus({ preventScroll: true });
            },
            falla: setFallo,
        });
        // `clave` dice todo lo que importa de `que`.
    }, [clave]);
    useEffect(() => { if (listo)
        r.current?.ritmo(ritmo); }, [ritmo, listo, suena]);
    useEffect(() => {
        grabacion.lista = listo;
        return () => { grabacion.lista = false; };
    }, [listo]);
    // Si empieza la guitarra, calla la grabación; y al revés.
    useEffect(() => {
        if (!suena)
            return;
        const parar = () => r.current?.parar();
        tomarTurno(parar);
        return () => dejarTurno(parar);
    }, [suena]);
    // El archivo de otra canción no vale para esta.
    useEffect(() => () => { if (suelto)
        URL.revokeObjectURL(suelto.url); }, [suelto]);
    useEffect(() => { setSuelto(null); setUrl(''); }, [fila.slug]);
    const porBuscar = g.cargado && sinNada && !hallada.videos.length && !buscada(fila) && !g.halladas[fila.slug];
    useEffect(() => {
        if (!porBuscar || almacen.modo === 'prueba')
            return;
        let vale = true;
        setBusca(true);
        buscar(fila).catch(() => { }).finally(() => vale && setBusca(false));
        return () => { vale = false; setBusca(false); };
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [fila.slug, porBuscar]);
    useEffect(() => {
        if (!trozo?.b)
            return;
        const { a, b } = trozo;
        const t = setInterval(() => {
            const x = r.current;
            if (x?.suena() && (x.ahora() >= b || x.ahora() < a - 1.5))
                x.ir(a);
        }, 80);
        return () => clearInterval(t);
    }, [trozo]);
    const alternar = () => {
        const x = r.current;
        if (!x)
            return;
        if (x.suena())
            x.parar();
        else
            x.tocar();
    };
    const saltar = (s) => r.current?.ir(r.current.ahora() + s);
    const repetir = () => {
        const x = r.current;
        if (!x)
            return;
        const t = Math.max(0, x.ahora() - REFLEJOS);
        if (!trozo)
            setTrozo({ a: t, b: null });
        else if (trozo.b === null && t > trozo.a + 0.5) {
            setTrozo({ a: trozo.a, b: t });
            x.ir(trozo.a);
            x.tocar();
        }
        else
            setTrozo(null);
    };
    const masLento = (d) => {
        const i = RITMOS.findIndex(([n]) => n === ritmo);
        const n = RITMOS[Math.max(0, Math.min(RITMOS.length - 1, i + d))];
        if (n)
            setRitmo(n[0]);
    };
    const tecla = useRef(() => { });
    tecla.current = (e) => {
        const t = e.target;
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || t.closest?.('input,textarea,select,[contenteditable=true],dialog,[popover]'))
            return;
        const haz = { ' ': alternar, ',': () => saltar(-3), '.': () => saltar(3), t: repetir, T: repetir, '-': () => masLento(-1), '+': () => masLento(1) };
        const f = haz[e.key];
        // En un botón, el espacio es del botón.
        if (!f || !r.current || (e.key === ' ' && t.closest?.('button,a,audio')))
            return;
        e.preventDefault();
        f();
    };
    useEffect(() => {
        const f = (e) => tecla.current(e);
        window.addEventListener('keydown', f);
        return () => window.removeEventListener('keydown', f);
    }, []);
    const pegar = (t) => {
        const e = adivinar(t);
        if (!e || !incrustar(e))
            return false;
        if (!enlaces.some((x) => x.url === e.url))
            mesa.cambiar(ponerDato(mesa.texto, e.tipo, [...(leerDatos(mesa.texto)[e.tipo] ?? []), valorEnlace(e)]));
        setUrl(e.url);
        return true;
    };
    const esEsta = (v) => {
        // La dirección es la misma: sigue sonando.
        setUrl(direccion(v));
        mesa.reemplazar(conGrabacion(mesa.texto, v, hallada.letras, r.current?.dura()));
        avisar('Ya tiene grabación.', { titulo: 'Deshacer', hacer: () => mesa.deshacer() });
    };
    const noEra = (v) => {
        noEs(fila, v);
        setUrl('');
        avisar('Esa ya no se propone.', { titulo: 'Deshacer', hacer: () => { siEra(fila, v); setUrl(direccion(v)); } });
    };
    const abrirArchivo = (f) => {
        if (!f)
            return;
        const s = { tipo: 'audio', nombre: f.name, url: URL.createObjectURL(f), suelto: true };
        setSuelto(s);
        setUrl(s.url);
    };
    const nombreRitmo = RITMOS.find(([n]) => n === ritmo)?.[1] ?? 'Normal';
    const queRepite = !trozo ? 'Repetir desde aquí' : trozo.b === null ? `Desde ${reloj(trozo.a)}, hasta aquí` : `Repitiendo de ${reloj(trozo.a)} a ${reloj(trozo.b)}. Quitar`;
    const marco = puesta && !que ? incrustar(puesta) : null;
    const elegirFuente = (_jsx("select", { "aria-label": "Qu\u00E9 suena", value: puesta?.url, onChange: (e) => setUrl(e.target.value), children: fuentes.map((e, i) => _jsxs("option", { value: e.url, children: [e.nombre || TIPOS[e.tipo], !e.nombre && i > 0 && fuentes.slice(0, i).some((y) => y.tipo === e.tipo && !y.nombre) ? ` ${i + 1}` : ''] }, e.url)) }));
    return (_jsxs("aside", { className: "escucha", "aria-label": "Escuchar y corregir", onDragOver: (e) => e.preventDefault(), onDrop: (e) => { e.preventDefault(); abrirArchivo([...e.dataTransfer.files].find((f) => /^(audio|video)\//.test(f.type))); }, children: [_jsxs("header", { children: [_jsx("h2", { children: "Escuchar" }), _jsx("button", { type: "button", className: "icono", "aria-label": "Cerrar", onClick: cerrar, children: _jsx(X, { size: 20 }) })] }), _jsxs("div", { className: "escucha-dentro", children: [que?.tipo === 'youtube' && _jsx("div", { className: "video", ref: caja }), que?.tipo === 'audio' && _jsx("audio", { ref: audio, src: que.url, controls: true, onPlay: () => setSuena(true), onPause: () => setSuena(false), onError: () => setFallo('No se ha podido abrir este audio.') }), marco && _jsx("iframe", { className: puesta?.tipo === 'spotify' ? 'video de-spotify' : 'video', src: marco.url, title: puesta?.nombre || (puesta && TIPOS[puesta.tipo]), allow: "autoplay; encrypted-media" }), fallo && _jsxs("p", { className: "nota", role: "alert", children: [fallo, puesta && !puesta.suelto && _jsxs(_Fragment, { children: [" ", _jsx("a", { href: puesta.url.replace('/embed/', '/watch?v='), target: "_blank", rel: "noreferrer", children: "Abrirlo fuera" })] })] }), puesta?.propuesta && _jsx(Proponer, { texto: texto, video: puesta.propuesta, hallada: hallada, esEsta: esEsta, noEs: noEra, ver: (v) => setUrl(direccion(v)) }), sinNada && !fuentes.length && g.cargado && (_jsxs("p", { className: "sin-grabacion", children: [_jsx("strong", { children: busca ? 'Buscándola…' : 'No tiene grabación' }), _jsxs("a", { className: "boton", href: enYoutube(texto, fila.titulo, hallada.letras), target: "_blank", rel: "noreferrer", children: [_jsx(Search, { size: 17 }), "Buscarla en YouTube"] })] })), que && !fallo && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mandos-escucha", children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Tres segundos atr\u00E1s", title: "Tres segundos atr\u00E1s (coma)", disabled: !listo, onClick: () => saltar(-3), children: _jsx(RotateCcw, { size: 19 }) }), _jsx("button", { type: "button", className: "principal tocar", "aria-label": suena ? 'Parar' : 'Tocar', title: "Espacio", disabled: !listo, onClick: alternar, children: suena ? _jsx(Pause, { size: 22 }) : _jsx(Play, { size: 22 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Tres segundos adelante", title: "Tres segundos adelante (punto)", disabled: !listo, onClick: () => saltar(3), children: _jsx(RotateCw, { size: 19 }) }), movil ? (_jsxs(_Fragment, { children: [_jsxs("button", { type: "button", className: trozo ? 'repetir puesto' : 'repetir', "aria-label": queRepite, disabled: !listo, onClick: repetir, children: [_jsx(Repeat, { size: 17 }), !trozo ? 'Repetir' : trozo.b === null ? 'Hasta aquí' : 'Quitar'] }), _jsx("button", { type: "button", "aria-label": `Velocidad: ${nombreRitmo}. Cambiar`, onClick: () => setRitmo(ritmo === 1 ? 0.75 : ritmo === 0.75 ? 0.5 : 1), children: nombreRitmo })] })) : (_jsx("div", { className: "vistas", role: "group", "aria-label": "Velocidad", children: RITMOS.map(([n, t]) => _jsx("button", { type: "button", "aria-pressed": ritmo === n, onClick: () => setRitmo(n), children: t }, n)) }))] }), !movil && _jsxs("button", { type: "button", className: trozo ? 'repetir puesto' : 'repetir', "aria-pressed": !!trozo, disabled: !listo, title: "Tecla T", onClick: repetir, children: [_jsx(Repeat, { size: 17 }), queRepite] })] })), fuentes.length > 1 && !puesta?.propuesta && elegirFuente, marco && _jsxs("p", { className: "nota", children: [puesta?.tipo === 'spotify' ? 'Spotify' : 'Drive', " no deja frenarlo ni repetir un trozo. Con un v\u00EDdeo de YouTube, o el audio descargado, s\u00ED."] }), _jsxs("label", { className: "ajuste", children: [_jsx("span", { children: "O\u00EDr cada acorde al ponerlo" }), _jsx("input", { type: "checkbox", checked: oir, onChange: (e) => setOir(e.target.checked) })] }), _jsxs("div", { className: "mas-fuentes", children: [_jsx("input", { placeholder: fuentes.length ? 'Pega otro enlace' : 'Pega el enlace', "aria-label": "A\u00F1adir una grabaci\u00F3n", inputMode: "url", onPaste: (e) => { if (pegar(e.clipboardData.getData('text/plain')))
                                    e.preventDefault(); }, onKeyDown: (e) => { if (e.key !== 'Enter')
                                    return; if (pegar(e.currentTarget.value))
                                    e.currentTarget.value = '';
                                else
                                    avisar('Ese enlace no se puede escuchar aquí.'); } }), _jsxs("button", { type: "button", onClick: () => archivo.current?.click(), children: [_jsx(FolderOpen, { size: 17 }), "Un audio de este aparato"] }), _jsx("input", { ref: archivo, type: "file", accept: "audio/*,video/mp4", hidden: true, onChange: (e) => { abrirArchivo(e.target.files?.[0]); e.target.value = ''; } })] }), que && _jsx("dl", { className: "atajos solo-teclado", children: [['Espacio', 'Tocar y parar'], [', y .', 'Tres segundos atrás o adelante'], ['T', 'Repetir un trozo'], ['− y +', 'Más lento, más rápido'], ['← → ↑ ↓', 'Ir de sílaba en sílaba'], ['1 a 9', 'Poner ese acorde de los de abajo']].map(([k, q]) => _jsxs("div", { children: [_jsx("dt", { children: k }), _jsx("dd", { children: q })] }, k)) })] }), _jsxs("footer", { children: [fila.estado ? _jsxs("button", { type: "button", className: "principal", onClick: () => hacer(ponerEstado(almacen.cat, [fila.path], '')), children: [_jsx(CheckCheck, { size: 18 }), "Ya est\u00E1 bien"] }) : _jsx("span", { className: "tenue", children: "Est\u00E1 lista" }), _jsx("span", { className: "hueco-flex" }), siguiente && _jsxs("button", { type: "button", onClick: siguiente, children: ["Siguiente", _jsx(ChevronRight, { size: 18 })] })] })] }));
}
