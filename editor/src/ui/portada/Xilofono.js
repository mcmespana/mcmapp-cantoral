import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Las láminas de la entrada. Suenan al tocarlas, y arrastrando suenan seguidas. */
import { useRef } from 'react';
import { LAMINAS } from '../../colores';
import { toca } from './baile';
const NOTAS = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si', 'Do'];
/** Donde el blanco se lee mejor que la tinta. */
const BLANCO = [0, 5, 7];
export function Xilofono({ ref }) {
    const ultima = useRef(-1);
    const pasa = (e) => {
        const caja = e.currentTarget;
        const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('.xilofono b');
        const i = b ? [...caja.querySelectorAll('b')].indexOf(b) : -1;
        if (b && i !== ultima.current) {
            // De la pantalla a dentro de la lámina, que está inclinada con las demás.
            const m = new DOMMatrix(getComputedStyle(caja).transform);
            const r = b.getBoundingClientRect();
            const p = new DOMMatrix([m.a, m.b, m.c, m.d, 0, 0]).inverse().transformPoint({ x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 });
            toca(caja, i, b.offsetWidth / 2 + p.x, b.offsetHeight / 2 + p.y);
        }
        ultima.current = i;
    };
    return (_jsxs("div", { className: "xilofono", "aria-hidden": "true", ref: ref, onPointerDown: (e) => {
            if (e.button)
                return;
            const el = e.target;
            if (el.hasPointerCapture(e.pointerId))
                el.releasePointerCapture(e.pointerId);
            ultima.current = -1;
            pasa(e);
        }, onPointerMove: (e) => { if (e.buttons & 1)
            pasa(e); }, children: [_jsx("i", { className: "liston l1" }), _jsx("i", { className: "liston l2" }), LAMINAS.map((c, i) => _jsxs("b", { style: { '--k': i, '--c': c, '--ct': BLANCO.includes(i) ? '#fff' : '#1f1c2b' }, children: [_jsx("u", {}), _jsx("span", { children: NOTAS[i] }), _jsx("u", {})] }, i)), [0, 1].map((k) => _jsx("i", { className: "baqueta", children: _jsxs("svg", { viewBox: "0 0 150 240", children: [_jsx("path", { d: "M30 30 132 228", stroke: "#c99357", strokeWidth: "11", strokeLinecap: "round" }), _jsx("path", { d: "M28 30 129 227", stroke: "#f0cf9d", strokeWidth: "4", strokeLinecap: "round" }), _jsx("circle", { cx: "28", cy: "28", r: "26", fill: "#1f1c2b" }), _jsx("circle", { cx: "20", cy: "19", r: "7", fill: "#fff", opacity: ".3" })] }) }, k))] }));
}
