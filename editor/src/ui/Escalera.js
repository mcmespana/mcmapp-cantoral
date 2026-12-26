import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** La escalerita de siete notas: la marca de la casa. */
import { LAMINAS } from '../colores';
/** Con sus siete colores es el logotipo. Con `color`, la de una categoría. */
export function Laminas({ llenas = 8, clase, color }) {
    return (_jsx("svg", { className: clase, viewBox: "0 0 172 84", "aria-hidden": "true", children: LAMINAS.map((c, i) => _jsx("rect", { x: i * 22, y: i * 4, width: "18", height: 84 - i * 8, rx: "6", fill: i < llenas ? (color ?? c) : 'var(--apagada, var(--raya))' }, i)) }));
}
/** Cuántas canciones están listas: las láminas se van encendiendo, y con todas está todo listo. */
export function Escalera({ hechas, total }) {
    const llenas = hechas >= total ? 8 : Math.min(7, Math.floor((hechas / total) * 8));
    return (_jsxs("span", { className: "escalera", title: `${hechas} de ${total} listas`, children: [_jsx("span", { children: hechas >= total ? 'Todas listas' : `${hechas} ${hechas === 1 ? 'lista' : 'listas'}` }), _jsx(Laminas, { llenas: llenas, color: "var(--c)" })] }));
}
