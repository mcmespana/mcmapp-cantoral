import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Las categorías: su letra en su color, y todas juntas el arcoíris del cantoral. */
import { memo } from 'react';
import { useAlmacen } from '../almacen';
import { tinteCategoria } from '../colores';
/** La letra de una categoría, en su lámina de color. */
export function LetraColor({ letra, titulo, grande }) {
    const { cat } = useAlmacen();
    return _jsx("i", { className: grande ? 'letra-color grande tinte' : 'letra-color tinte', style: tinteCategoria(cat, letra), title: titulo, "aria-hidden": "true", children: letra });
}
/** Siempre a la vista en el escritorio. Se puede soltar una canción encima. */
export const Categorias = memo(function Categorias({ cat, elegida, cuantas, recibe, elegir }) {
    const total = [...cuantas.values()].reduce((a, b) => a + b, 0);
    return (_jsxs("nav", { className: "categorias", "aria-label": "Categor\u00EDas", children: [_jsxs("button", { type: "button", "aria-pressed": !elegida, onClick: () => elegir(''), children: [_jsx("span", { children: "Todas" }), _jsx("small", { children: total })] }), cat.categorias.map((c) => {
                const n = cuantas.get(c.letra) ?? 0;
                return (_jsxs("button", { type: "button", "data-letra": c.letra, "aria-pressed": elegida === c.letra, style: tinteCategoria(cat, c.letra), className: ['tinte', !n && 'nada', recibe === c.letra && 'recibe'].filter(Boolean).join(' '), onClick: () => elegir(elegida === c.letra ? '' : c.letra), children: [_jsx("i", { className: "letra-color", "aria-hidden": "true", children: c.letra }), _jsx("span", { children: c.nombre }), _jsx("small", { children: n })] }, c.letra));
            })] }));
});
