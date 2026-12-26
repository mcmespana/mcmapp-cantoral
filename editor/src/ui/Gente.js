import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Quién más está, con sus iniciales. */
import { memo } from 'react';
import { useSesion } from '../sesion';
const iniciales = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('') || '?';
export const useNombre = () => {
    const { yo } = useSesion();
    return (p) => (yo && p.usuario === yo.id ? 'Tú, en otro sitio' : p.nombre || 'Alguien');
};
export const Caras = memo(function Caras({ gente, que }) {
    const nombre = useNombre();
    if (!gente.length)
        return null;
    // Quien tiene dos pestañas abiertas es una sola cara.
    const caras = [...new Map(gente.map((p) => [p.usuario || p.id, p])).values()];
    const dice = gente.map((p) => (que ? que(p) : nombre(p))).join('. ');
    return _jsxs("span", { className: "caras", role: "img", "aria-label": dice, title: dice, children: [caras.slice(0, 3).map((p) => _jsx("i", { children: iniciales(p.nombre) }, p.id)), caras.length > 3 && _jsxs("i", { children: ["+", caras.length - 3] })] });
});
