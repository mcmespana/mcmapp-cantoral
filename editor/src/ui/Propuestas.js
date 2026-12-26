import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Las propuestas: quien publica las mira y las acepta; quien propone ve en qué han quedado. */
import { Check, Pencil, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { latir } from '../companeros';
import { avisar, avisarFallo, deshacer, publicarSe } from '../navegar';
import { aceptar, resolver, verPropuestas } from '../propuestas';
import { useAlmacen } from '../almacen';
import { useSesion } from '../sesion';
import { LineaCambio } from './Cambios';
import { Dialogo, Vacio } from './piezas';
const cuando = (s) => new Date(s * 1000).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const QUEDO = { abierta: 'La están mirando', publicada: 'Publicada', rechazada: 'No ha entrado', retirada: 'Retirada' };
export function Propuestas() {
    const a = useAlmacen();
    const propone = useSesion().yo?.rol === 'colaborador';
    const [ps, setPs] = useState(null);
    const [fallo, setFallo] = useState('');
    const [no, setNo] = useState(null);
    const [nota, setNota] = useState('');
    const mira = () => verPropuestas().then(setPs, (e) => setFallo(e.message));
    useEffect(() => { void mira(); }, []);
    if (fallo)
        return _jsx("p", { className: "malo-texto", children: fallo });
    if (!ps)
        return _jsx("p", { className: "nota", children: "Mirando qu\u00E9 hay\u2026" });
    const abiertas = ps.filter((p) => p.estado === 'abierta');
    const cerradas = ps.filter((p) => p.estado !== 'abierta');
    const acepta = (p) => {
        const n = aceptar(p);
        if (n === null)
            avisar('Eso ya está así en el cantoral. Puedes decirle que no hace falta.');
        else
            avisar(n ? 'La has puesto con tus cambios, pero hay algo que decidir.' : 'Puesta con tus cambios. Falta publicar.', n ? { titulo: 'Ver', hacer: publicarSe } : { titulo: 'Deshacer', hacer: deshacer }, false);
    };
    const cierra = (p, estado, dicho, n = '') => resolver(p.id, estado, n).then(() => { avisar(dicho); void mira(); void latir(); return true; }, (e) => { avisarFallo(e); void mira(); return false; });
    const una = (p) => {
        const puesta = a.propuestas.has(p.id);
        return (_jsxs("li", { className: "propuesta", children: [_jsxs("header", { children: [_jsxs("div", { className: "tit", children: [_jsx("strong", { children: p.mensaje }), _jsx("small", { children: [!propone && p.de.nombre, cuando(p.cuando), (propone || p.estado !== 'abierta') && QUEDO[p.estado], p.por && p.estado !== 'retirada' && p.por].filter(Boolean).join(', ') })] }), p.estado === 'abierta' && (propone ? (_jsxs("button", { type: "button", onClick: () => void cierra(p, 'retirada', 'Retirada. La tienes otra vez a medias, para seguir.').then((bien) => bien && a.incorporar('', 'Mi propuesta', p.cambios)), children: [_jsx(Pencil, { size: 16 }), "Seguir con ella"] })) : puesta ? _jsx("button", { type: "button", className: "principal", onClick: publicarSe, children: "Publicar" }) : (_jsxs("span", { className: "botones", children: [_jsxs("button", { type: "button", onClick: () => { setNota(''); setNo(p); }, children: [_jsx(X, { size: 17 }), "No"] }), _jsxs("button", { type: "button", className: "principal", onClick: () => acepta(p), children: [_jsx(Check, { size: 17 }), "Aceptar"] })] })))] }), p.nota && _jsxs("p", { className: "nota", children: ["\u00AB", p.nota, "\u00BB"] }), _jsx("ul", { className: "cambios", children: p.cambios.map((c) => _jsx(LineaCambio, { p: c, abierto: p.estado === 'abierta' && p.cambios.length < 4 }, `${c.path}${c.de ?? ''}`)) })] }, p.id));
    };
    return (_jsxs(_Fragment, { children: [!ps.length ? (_jsx(Vacio, { titulo: propone ? 'Todavía no has propuesto nada' : 'No hay propuestas', children: _jsx("p", { children: propone ? 'Cambia lo que quieras en las canciones y pulsa Proponer. Aquí verás en qué queda.' : 'Aquí llega lo que cambian los colaboradores, para que lo mires antes de publicarlo. Se les da acceso en Ajustes, con «Propone».' }) })) : abiertas.length ? _jsx("ul", { className: "propuestas", children: abiertas.map(una) }) : _jsx("p", { className: "nota", children: "Ninguna por mirar." }), cerradas.length > 0 && _jsxs("details", { children: [_jsxs("summary", { children: ["Las de antes (", cerradas.length, ")"] }), _jsx("ul", { className: "propuestas", children: cerradas.map(una) })] }), no && (_jsx(Dialogo, { titulo: "Decirle que no", cerrar: () => setNo(null), ancho: 460, pie: _jsx("button", { type: "button", className: "principal", onClick: () => void cierra(no, 'rechazada', `Hecho. ${no.de.nombre} lo verá en su Buzón.`, nota).then(() => setNo(null)), children: "Decirle que no" }), children: _jsx("div", { className: "campos-dialogo una", children: _jsxs("label", { children: [_jsxs("span", { children: ["Por qu\u00E9, si quieres cont\u00E1rselo a ", no.de.nombre] }), _jsx("input", { value: nota, maxLength: 400, onChange: (e) => setNota(e.target.value) })] }) }) }))] }));
}
