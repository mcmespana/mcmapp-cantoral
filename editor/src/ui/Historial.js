import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Todas las versiones publicadas de una canción, y volver a cualquiera. */
import { useEffect, useMemo, useState } from 'react';
import { almacen, pedir } from '../almacen';
import { mesa } from '../estado';
import { diferencias } from '../motor/diferencias';
import { avisar } from '../navegar';
import { Dialogo } from './piezas';
export const fecha = (s) => new Date(s).toLocaleString('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export function Historial({ path, cerrar }) {
    const [vs, setVs] = useState(null);
    const [fallo, setFallo] = useState('');
    const [cual, setCual] = useState(null);
    const [texto, setTexto] = useState(null);
    const publicado = almacen.origen(path);
    useEffect(() => {
        if (publicado === null)
            return setVs([]);
        pedir(`/api/editor/historial?path=${encodeURIComponent(publicado)}`).then((r) => {
            setVs(r.versiones);
            setCual(r.versiones[0] ?? null);
        }, (e) => setFallo(e.message));
    }, [publicado]);
    useEffect(() => {
        if (!cual || publicado === null)
            return;
        let vale = true;
        setTexto(null);
        pedir(`/api/editor/historial?path=${encodeURIComponent(publicado)}&version=${cual.version}&en=${encodeURIComponent(cual.en)}`).then((r) => vale && setTexto(r.texto), (e) => vale && setFallo(e.message));
        return () => { vale = false; };
    }, [cual, publicado]);
    const dif = useMemo(() => (texto === null ? [] : diferencias(mesa.texto, texto)), [texto]);
    return (_jsx(Dialogo, { titulo: "Versiones anteriores", cerrar: cerrar, ancho: 900, clase: "alto", pie: texto !== null && dif.length > 0 && _jsxs(_Fragment, { children: [_jsx("span", { className: "nota", children: "Lo verde es lo que recuperas." }), _jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", className: "principal", onClick: () => {
                        mesa.reemplazar(texto);
                        cerrar();
                        avisar('Versión recuperada.', { titulo: 'Deshacer', hacer: mesa.deshacer });
                    }, children: "Volver a esta" })] }), children: fallo ? _jsx("p", { children: fallo }) : !vs ? _jsx("p", { children: "Buscando\u2026" }) : !vs.length ? _jsx("p", { children: "Es nueva: todav\u00EDa no se ha publicado ninguna versi\u00F3n." }) : (_jsxs("div", { className: "historial", children: [_jsx("ul", { children: vs.map((v) => _jsx("li", { children: _jsx("button", { type: "button", "aria-current": v === cual || undefined, onClick: () => setCual(v), children: _jsxs("span", { className: "tit", children: [fecha(v.fecha), _jsx("small", { children: v.asunto })] }) }) }, v.version)) }), _jsx("pre", { className: "dif", children: texto === null ? 'Abriendo…' : dif.length ? dif.map((l, i) => _jsx("div", { className: l.tipo, children: l.tipo === 'corte' ? '…' : l.texto || ' ' }, i)) : 'Es igual que la de ahora.' })] })) }));
}
