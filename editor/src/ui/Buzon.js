import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Lo que pide y avisa la gente desde las apps, y lo que el propio cantoral tiene por mirar. */
import { Check, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { pedir, useAlmacen } from '../almacen';
import { useFuentes } from '../fuentes';
import { dato } from '../motor/cancion';
import { sinGrabacion } from '../motor/grabaciones';
import { leerPartituras, revisarTono } from '../motor/partituras';
import { PorTitulo } from '../motor/titulos';
import { abrirCancion, avisar, avisarFallo, enlace, ir, useAjuste } from '../navegar';
import { useCompaneros } from '../companeros';
import { mandaAqui, useSesion } from '../sesion';
import { Correos } from './Correos';
import { Propuestas } from './Propuestas';
import { Cabecera, cuantas, Pestanas, Vacio } from './piezas';
const HECHO = /^(hecho|done|cancelado|cancelled|resuelto)$/i;
const cuando = (t) => (t ? new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export function Buzon({ parte }) {
    const { cat, modo } = useAlmacen();
    const { cotejo } = useFuentes();
    const sesion = useSesion();
    const propone = sesion.yo?.rol === 'colaborador';
    const porMirar = useCompaneros().propuestas;
    const [suya, recuerda] = useAjuste('buzon', 'gente');
    const elegida = ['gente', 'correo', 'propuestas', 'cantoral'].find((x) => x === parte) ?? suya;
    // A quien propone no le llega lo de la gente, y la prueba no tiene propuestas.
    const cual = propone && (elegida === 'gente' || elegida === 'correo') ? 'propuestas' : modo === 'prueba' && elegida === 'propuestas' ? 'gente' : elegida;
    useEffect(() => { if (parte !== cual)
        ir('buzon', cual, true); }, [parte, cual]);
    const setCual = (v) => {
        recuerda(v);
        ir('buzon', v);
    };
    const [bandeja, setBandeja] = useState(null);
    const [falloC, setFalloC] = useState('');
    const mirarCorreo = () => {
        setVa(true);
        pedir('/api/correo').then((r) => { setBandeja(r); setFalloC(''); }, (e) => setFalloC(e.message)).finally(() => setVa(false));
    };
    useEffect(() => {
        if (cual === 'correo' && modo === 'servidor' && !bandeja)
            mirarCorreo();
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [cual, modo]);
    const [b, setB] = useState(null);
    const [fallo, setFallo] = useState('');
    const [va, setVa] = useState(false);
    const [hechas, setHechas] = useState(false);
    const mirar = () => {
        setVa(true);
        pedir('/api/peticiones/refresh', {}).then((r) => {
            setB(r);
            setFallo('');
            const n = r.new_solicitudes + r.new_fallitos;
            if (!n)
                return;
            avisar(`${cuantas(n, 'aviso nuevo', 'avisos nuevos')}.`);
            // Se guardan en el repositorio para no perder lo que se borre en Firebase.
            pedir('/api/peticiones/commit', {}).catch(() => { });
        }, (e) => setFallo(e.message)).finally(() => setVa(false));
    };
    useEffect(() => {
        if (modo !== 'servidor' || propone)
            return;
        pedir('/api/peticiones').then(setB, () => { }).finally(mirar);
    }, [modo, propone]);
    const porTitulo = useMemo(() => new PorTitulo(cat.filas, (f) => f.titulo), [cat]);
    const cancion = (p) => cat.filas.find((f) => f.archivo === p.songFilename) ?? porTitulo.exacto(p.songTitle ?? p.title ?? '');
    const partituras = useMemo(() => cat.filas.flatMap((f) => {
        const mal = leerPartituras(f.texto).map((x) => revisarTono(x.abc, dato(f.texto, 'key'), f.capo, f.texto)).filter((r) => r && !r.bien);
        return mal.length ? [{ f, que: mal[0]?.texto ?? '' }] : [];
    }), [cat]);
    const marca = async (tipo, p, hecho) => {
        try {
            setB(await pedir('/api/peticiones/estado', { tipo, id: p._id, hecho }));
        }
        catch (e) {
            avisarFallo(e);
        }
    };
    const abiertos = (l) => l.filter((p) => hechas || !HECHO.test(p.status ?? ''));
    const una = (tipo) => (p) => {
        const f = cancion(p);
        const hecho = HECHO.test(p.status ?? '');
        const texto = p.description ?? p.comment ?? p.comments;
        const url = p.link ?? p.url;
        const t = p.songTitle ?? p.title ?? 'Sin título';
        return (_jsxs("li", { className: hecho ? 'aviso-gente apagada' : 'aviso-gente', children: [_jsxs("div", { className: "tit", children: [_jsxs("strong", { children: [t, p.artist && `, ${p.artist}`] }), texto && _jsx("p", { children: texto }), url && /^https?:/.test(url) && _jsx("a", { href: url, target: "_blank", rel: "noreferrer", children: url }), _jsx("small", { children: [p.userName, p.userDelegation, cuando(p.timestamp)].filter(Boolean).join(', ') })] }), _jsxs("div", { className: "fila-mandos", children: [f ? _jsx("button", { type: "button", onClick: () => abrirCancion(f.path), children: tipo === 'fallitos' ? 'Arreglarla' : 'Ya está: verla' })
                            : _jsxs("button", { type: "button", onClick: () => ir('traer'), children: [_jsx(Search, { size: 16 }), "A\u00F1adirla"] }), _jsxs("button", { type: "button", onClick: () => marca(tipo, p, !hecho), children: [hecho ? _jsx(RotateCcw, { size: 16 }) : _jsx(Check, { size: 17 }), hecho ? 'Pendiente otra vez' : 'Hecho'] })] })] }, p._id));
    };
    const n = (e) => cat.filas.filter((f) => f.estado === e).length;
    const nada = (f) => cat.filas.filter(f).length;
    const faltan = cotejo ? [...cotejo.word.values()].filter((s) => s.como === 'falta').length : null;
    const latex = cotejo ? [...cotejo.latex.values()].filter((s) => s.como === 'falta').length : null;
    const correos = bandeja?.mensajes.filter((m) => !m.hecho).length;
    return (_jsxs("div", { className: "pagina", children: [_jsxs(Cabecera, { seccion: "buzon", children: [_jsx(Pestanas, { nombre: "Buz\u00F3n", valor: cual, cambiar: setCual, opciones: [
                            ...(propone ? [] : [['gente', 'De la gente'], ['correo', correos ? _jsxs(_Fragment, { children: ["Correo ", _jsx("small", { children: correos })] }) : 'Correo']]),
                            ...(modo === 'prueba' ? [] : [['propuestas', propone ? 'Lo que propones' : porMirar ? `Propuestas (${porMirar})` : 'Propuestas']]),
                            ['cantoral', 'Por mirar'],
                        ] }), _jsx("span", { className: "hueco-flex" }), (cual === 'gente' || cual === 'correo') && modo === 'servidor' && _jsxs("button", { type: "button", className: "refresca", "aria-label": "Mirar otra vez", disabled: va, onClick: cual === 'gente' ? mirar : mirarCorreo, children: [_jsx(RefreshCw, { size: 17 }), _jsx("span", { children: va ? 'Mirando…' : 'Mirar otra vez' })] })] }), cual === 'propuestas' ? _jsx("div", { className: "rollo con-margen", children: _jsx(Propuestas, {}) }) : cual === 'correo' ? (_jsx("div", { className: "rollo con-margen", children: modo === 'prueba' ? _jsx(Vacio, { titulo: "En la prueba no se ve", children: _jsx("p", { children: "Aqu\u00ED sale lo que mandan al correo del cantoral, y se a\u00F1ade con un toque." }) })
                    : _jsx(Correos, { b: bandeja, fallo: falloC, manda: mandaAqui(sesion), cambiar: (m) => setBandeja((x) => x && { ...x, mensajes: x.mensajes.map((y) => (y.uid === m.uid ? m : y)) }) }) })) : cual === 'gente' ? (_jsx("div", { className: "rollo con-margen", children: modo === 'prueba' ? _jsx(Vacio, { titulo: "En la prueba no se ven", children: _jsx("p", { children: "Aqu\u00ED salen las canciones que pide la gente y los fallos que avisan desde las apps." }) })
                    : !b ? _jsx("p", { className: "nota", children: fallo || 'Mirando qué hay…' }) : (_jsxs(_Fragment, { children: [fallo && _jsx("p", { className: "malo-texto aviso-arriba", children: fallo }), _jsxs("div", { className: "de-gente", children: [_jsxs("section", { children: [_jsx("h2", { children: "Fallos en canciones" }), abiertos(b.fallitos).length ? _jsx("ul", { children: abiertos(b.fallitos).map(una('fallitos')) }) : _jsx("p", { className: "nota", children: "Ninguno pendiente." })] }), _jsxs("section", { children: [_jsx("h2", { children: "Canciones que piden" }), abiertos(b.solicitudes).length ? _jsx("ul", { children: abiertos(b.solicitudes).map(una('solicitudes')) }) : _jsx("p", { className: "nota", children: "Ninguna pendiente." })] })] }), [...b.fallitos, ...b.solicitudes].some((p) => HECHO.test(p.status ?? '')) && _jsx("button", { type: "button", onClick: () => setHechas(!hechas), children: hechas ? 'Esconder las hechas' : 'Ver también las hechas' })] })) })) : (_jsxs("div", { className: "rollo con-margen", children: [_jsxs("ul", { className: "por-mirar", children: [_jsx(Linea, { a: enlace('canciones', 'revisar'), n: n('revisar'), t: "Canciones por revisar" }), _jsx(Linea, { a: enlace('canciones', 'acordes'), n: n('acordes'), t: "Con los acordes por revisar" }), _jsx(Linea, { a: enlace('traer', 'word'), n: faltan, t: "Del Word que a\u00FAn no est\u00E1n" }), _jsx(Linea, { a: enlace('traer', 'latex'), n: latex, t: "De LaTeX que a\u00FAn no est\u00E1n" }), _jsx(Linea, { a: enlace('grabaciones'), n: nada(sinGrabacion), t: "Sin ninguna grabaci\u00F3n: escuchar las propuestas" }), _jsx(Linea, { a: enlace('canciones', 'sin-video'), n: nada((f) => !f.medios.video && !f.medios.youtube), t: "Sin v\u00EDdeo" }), _jsx(Linea, { a: enlace('canciones', 'sin-audio'), n: nada((f) => !f.medios.audio && !f.medios.spotify), t: "Sin audio" }), _jsx(Linea, { a: enlace('canciones', 'etiqueta-sin'), n: nada((f) => !f.tags.length), t: "Sin etiquetas" })] }), partituras.length > 0 && _jsxs(_Fragment, { children: [_jsx("h2", { children: "Partituras en otro tono que los acordes" }), _jsx("ul", { children: partituras.map(({ f, que }) => _jsxs("li", { className: "aviso-gente", children: [_jsxs("div", { className: "tit", children: [_jsx("strong", { children: f.titulo }), _jsx("p", { children: que })] }), _jsx("button", { type: "button", onClick: () => abrirCancion(f.path, partituras.map((x) => x.f.path)), children: "Arreglarla" })] }, f.path)) })] })] }))] }));
}
const Linea = ({ a, n, t }) => _jsx("li", { children: _jsxs("a", { href: a, children: [_jsx("strong", { children: n ?? '…' }), _jsx("span", { children: t })] }) });
