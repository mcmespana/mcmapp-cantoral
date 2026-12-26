import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Lo que llega al correo del cantoral, listo para añadirlo. */
import { Check, Copy, Download, FilePlus, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { pedir } from '../almacen';
import { dejar } from '../entrega';
import { avisar, avisarFallo, enlace, ir } from '../navegar';
import { cuantas, Vacio } from './piezas';
const SE_LEE = /^image\/|pdf$/;
const ES_TEXTO = /\.(cho|chopro|chordpro|crd|pro|txt)$/i;
const cuando = (t) => (t ? new Date(t).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const adjunto = (m, n) => `/api/correo/${m.uid}/adjunto/${n}`;
const entero = async (m) => (m.entero ? m : { ...(await pedir(`/api/correo/${m.uid}`)), hecho: m.hecho });
export function Correos({ b, fallo, cambiar, manda }) {
    const [hechos, setHechos] = useState(false);
    if (!b)
        return _jsx("p", { className: fallo ? 'malo-texto' : 'nota', children: fallo || 'Abriendo el correo…' });
    if (!b.correo) {
        return _jsxs(Vacio, { titulo: "Una direcci\u00F3n para mandar canciones", children: [_jsx("p", { children: "Todo lo que le manden saldr\u00E1 aqu\u00ED: textos, fotos, PDF y enlaces." }), manda ? _jsx("a", { className: "boton principal", href: enlace('ajustes', 'sistema/correo'), children: "Ponerlo" }) : _jsx("p", { children: "Lo pone quien administra." })] });
    }
    const lista = b.mensajes.filter((m) => hechos || !m.hecho);
    return (_jsxs(_Fragment, { children: [_jsxs("p", { className: "direccion", children: [_jsxs("span", { children: ["Manda lo que sea a ", _jsx("strong", { children: b.correo })] }), _jsxs("button", { type: "button", onClick: () => navigator.clipboard.writeText(b.correo).then(() => avisar('Copiado.'), () => avisar('No he podido copiar.', undefined, true)), children: [_jsx(Copy, { size: 16 }), "Copiar"] })] }), fallo && _jsx("p", { className: "malo-texto", children: fallo }), lista.length ? _jsx("ul", { children: lista.map((m) => _jsx(Uno, { m: m, cambiar: cambiar, manda: manda }, m.uid)) }) : _jsx(Vacio, { titulo: "Nada pendiente", children: _jsx("p", { children: "Lo que llegue saldr\u00E1 aqu\u00ED." }) }), b.mensajes.some((m) => m.hecho) && _jsx("button", { type: "button", onClick: () => setHechos(!hechos), children: hechos ? 'Esconder los hechos' : 'Ver también los hechos' })] }));
}
function Uno({ m, cambiar, manda }) {
    const [va, setVa] = useState(false);
    const largo = m.texto.length > 420 || m.texto.split('\n').length > 7;
    const [abierto, setAbierto] = useState(!largo && m.entero);
    // Uno muy largo llega cortado: se completa al verlo.
    useEffect(() => {
        if (!m.entero && !largo)
            entero(m).then(cambiar, () => { });
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [m.uid]);
    const abrir = () => {
        setAbierto(!abierto);
        if (!abierto && !m.entero)
            entero(m).then(cambiar, avisarFallo);
    };
    const hecho = (v) => pedir(`/api/correo/${m.uid}/hecho`, { id: m.id, hecho: v }).then(() => cambiar({ ...m, hecho: v }), avisarFallo);
    const anadir = async () => {
        setVa(true);
        try {
            const x = await entero(m);
            const utiles = x.caducado ? [] : x.adjuntos.filter((a) => SE_LEE.test(a.tipo) || ES_TEXTO.test(a.nombre));
            const archivos = await Promise.all(utiles.slice(0, 6).map(async (a) => {
                const r = await fetch(adjunto(x, a.n));
                if (!r.ok)
                    throw new Error((await r.json().catch(() => null))?.error ?? 'No he podido bajar un adjunto.');
                // El servidor puede haber encogido una foto muy grande.
                return new File([await r.blob()], a.nombre, { type: SE_LEE.test(a.tipo) ? (r.headers.get('content-type') ?? a.tipo) : 'text/plain' });
            }));
            dejar({ texto: x.texto, archivos, correo: { uid: x.uid, id: x.id } });
            ir('traer');
        }
        catch (e) {
            avisarFallo(e);
            setVa(false);
        }
    };
    return (_jsxs("li", { className: m.hecho ? 'correo apagada' : 'correo', children: [_jsxs("header", { children: [_jsx("strong", { className: "tit", children: m.asunto || 'Sin asunto' }), _jsx("small", { title: m.correo, children: [m.de, cuando(m.cuando)].filter(Boolean).join(', ') })] }), m.texto && _jsx("pre", { className: abierto ? undefined : 'corto', children: m.texto }), largo && _jsx("button", { type: "button", className: "mas-texto", "aria-expanded": abierto, onClick: abrir, children: abierto ? 'Ver menos' : 'Ver entero' }), m.adjuntos.length > 0 && (m.caducado ? _jsxs("p", { className: "nota", children: ["Tra\u00EDa ", cuantas(m.adjuntos.length, 'adjunto', 'adjuntos'), ". Pasado un mes, solo ", m.adjuntos.length === 1 ? 'está' : 'están', " en el correo original."] }) : _jsx("div", { className: "pildoras", role: "group", "aria-label": cuantas(m.adjuntos.length, 'adjunto', 'adjuntos'), children: m.adjuntos.map((a) => _jsxs("a", { className: "pildora", href: adjunto(m, a.n), download: a.nombre, children: [_jsx(Download, { size: 15 }), a.nombre] }, a.n)) })), _jsxs("div", { className: "fila-mandos", children: [m.confirmar && manda ? _jsxs("a", { className: "boton principal", href: m.confirmar, target: "_blank", rel: "noreferrer", children: [_jsx(Check, { size: 17 }), "Confirmar la redirecci\u00F3n"] }) : _jsxs("button", { type: "button", className: "principal", disabled: va, onClick: () => void anadir(), children: [_jsx(FilePlus, { size: 17 }), va ? 'Trayéndola…' : 'Añadirla'] }), _jsxs("button", { type: "button", onClick: () => void hecho(!m.hecho), children: [m.hecho ? _jsx(RotateCcw, { size: 16 }) : _jsx(Check, { size: 17 }), m.hecho ? 'Pendiente otra vez' : 'Hecho'] })] })] }));
}
