import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Piezas que se usan en todas las pantallas. */
import { Check, Plus, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { tinte } from '../colores';
import { llano, slug } from '../motor/titulos';
import { SECCIONES } from '../secciones';
/** Un botón que abre un panel pegado a él. Se cierra al tocar fuera o con Esc. */
export function Menu({ boton, etiqueta, children, clase, disabled, ancho }) {
    const [abierto, setAbierto] = useState(false);
    const b = useRef(null);
    const p = useRef(null);
    const cerrar = () => {
        setAbierto(false);
        b.current?.focus({ preventScroll: true });
    };
    useLayoutEffect(() => {
        const el = p.current;
        if (!abierto || !el || !b.current)
            return;
        el.showPopover();
        const colocar = () => {
            if (!b.current)
                return;
            const r = b.current.getBoundingClientRect();
            const w = el.offsetWidth;
            const cabeAbajo = innerHeight - r.bottom - 12;
            const arriba = cabeAbajo < Math.min(el.scrollHeight, 280) && r.top > cabeAbajo;
            el.style.maxHeight = `${Math.max(140, arriba ? r.top - 14 : cabeAbajo)}px`;
            el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
            el.style.top = arriba ? 'auto' : `${r.bottom + 5}px`;
            el.style.bottom = arriba ? `${innerHeight - r.top + 5}px` : 'auto';
            // Sale del botón, no de la nada.
            el.style.transformOrigin = `${r.left + r.width / 2 - el.offsetLeft}px ${arriba ? '100%' : '0'}`;
        };
        colocar();
        (el.querySelector('[data-foco]') ?? el.querySelector('input:not([type=checkbox]),[aria-checked=true]') ?? el.querySelector('button'))?.focus({ preventScroll: true });
        const o = new ResizeObserver(colocar);
        o.observe(el);
        return () => o.disconnect();
    }, [abierto]);
    return (_jsxs(_Fragment, { children: [_jsx("button", { ref: b, type: "button", className: clase, title: etiqueta, "aria-haspopup": "true", "aria-expanded": abierto, disabled: disabled, onClick: (e) => { e.stopPropagation(); setAbierto(!abierto); }, children: boton }), abierto && (_jsx("div", { ref: p, popover: "auto", className: "menu", style: ancho ? { width: `min(${ancho}px, calc(100vw - 16px))` } : undefined, onToggle: (e) => { if (e.newState === 'closed')
                    setAbierto(false); }, onClick: (e) => e.stopPropagation(), onPointerDown: (e) => e.stopPropagation(), onKeyDown: (e) => {
                    e.stopPropagation();
                    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.target.matches('select'))
                        return;
                    const bs = [...(p.current?.querySelectorAll('button:not(:disabled),input') ?? [])];
                    const i = bs.indexOf(document.activeElement);
                    e.preventDefault();
                    bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus();
                }, children: children(cerrar) }))] }));
}
export function Opcion({ children, icono, elegida, peligro, disabled, onClick, nota }) {
    return (_jsxs("button", { type: "button", className: peligro ? 'opcion peligro' : 'opcion', disabled: disabled, "aria-checked": elegida, role: elegida === undefined ? undefined : 'menuitemradio', onClick: onClick, children: [icono, _jsxs("span", { children: [children, nota && _jsx("small", { children: nota })] }), elegida && _jsx(Check, { size: 17 })] }));
}
export function Dialogo({ titulo, cerrar, children, pie, ancho = 560, clase = '' }) {
    const d = useRef(null);
    const id = useId();
    const ref = useRef(cerrar);
    ref.current = cerrar;
    useEffect(() => {
        const el = d.current;
        el?.showModal();
        // El navegador se va al primer botón, que es el de cerrar: mejor a donde se escribe.
        el?.querySelector('[data-foco]')?.focus();
        return () => el?.close();
    }, []);
    return (_jsxs("dialog", { ref: d, className: `dialogo ${clase}`, "aria-labelledby": id, style: { width: `min(${ancho}px, 100vw)` }, onCancel: (e) => { e.preventDefault(); ref.current(); }, onPointerDown: (e) => { if (e.target === d.current)
            ref.current(); }, children: [_jsxs("header", { children: [_jsx("h2", { id: id, children: titulo }), _jsx("button", { type: "button", className: "icono", "aria-label": "Cerrar", onClick: cerrar, children: _jsx(X, { size: 20 }) })] }), _jsx("div", { className: "dentro", children: children }), pie && _jsx("footer", { children: pie })] }));
}
export function Pestanas({ valor, opciones, cambiar, nombre }) {
    return (_jsx("div", { className: "vistas", role: "group", "aria-label": nombre, children: opciones.map(([v, n]) => _jsx("button", { type: "button", "aria-pressed": v === valor, onClick: () => cambiar(v), children: n }, v)) }));
}
/** Un número que se cambia tocándolo. Enter lo pone. */
export function Numero({ valor, poner, etiqueta, min = 0, max = 999 }) {
    const [edita, setEdita] = useState(false);
    const ref = useRef(null);
    useEffect(() => { if (edita)
        ref.current?.select(); }, [edita]);
    if (!edita)
        return _jsx("button", { type: "button", className: "numero", "aria-label": `${etiqueta}: ${valor ?? 'sin número'}. Cambiar`, title: "Cambiar el n\u00FAmero", onClick: (e) => { e.stopPropagation(); setEdita(true); }, children: valor ?? '?' });
    const fin = (v) => {
        const n = Number.parseInt(v, 10);
        setEdita(false);
        if (Number.isFinite(n) && n >= min && n <= max && n !== valor)
            poner(n);
    };
    return (_jsx("input", { ref: ref, className: "numero", inputMode: "numeric", defaultValue: valor ?? '', "aria-label": etiqueta, onClick: (e) => e.stopPropagation(), onBlur: (e) => fin(e.target.value), onKeyDown: (e) => {
            e.stopPropagation();
            if (e.key === 'Enter')
                fin(e.currentTarget.value);
            if (e.key === 'Escape')
                setEdita(false);
        } }));
}
/**
 * Elegir etiquetas para una o varias canciones. `puestas` dice en cuántas está
 * cada una; las que solo están en algunas salen a medias.
 */
export function ElegirEtiquetas({ todas, puestas, total, sugeridas = [], cambiar }) {
    const [q, setQ] = useState('');
    const k = llano(q.trim());
    const lista = useMemo(() => {
        const orden = (e) => (puestas.get(e.slug) ? 0 : 1);
        return todas.filter((e) => !k || llano([e.label, e.slug, ...e.alias].join(' ')).includes(k)).sort((a, b) => orden(a) - orden(b)).slice(0, 80);
        // El orden no salta mientras se marcan: solo al buscar.
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [todas, k]);
    const nueva = slug(q);
    const existe = todas.some((e) => e.slug === nueva || e.alias.includes(nueva));
    const pone = (s) => cambiar(s, (puestas.get(s) ?? 0) < total);
    const boton = (e) => {
        const n = puestas.get(e.slug) ?? 0;
        return (_jsxs("button", { type: "button", className: "opcion", role: "menuitemcheckbox", "aria-checked": n === total ? true : n ? 'mixed' : false, onClick: () => pone(e.slug), children: [_jsx("span", { className: "casilla" }), _jsxs("span", { children: [e.emoji, " ", e.label] }), _jsx("small", { children: e.canciones.length })] }, e.slug));
    };
    return (_jsxs("div", { className: "elige-tags", children: [_jsx("input", { value: q, onChange: (e) => setQ(e.target.value), placeholder: "Buscar o crear", "aria-label": "Buscar o crear una etiqueta", onKeyDown: (e) => {
                    if (e.key !== 'Enter')
                        return;
                    e.preventDefault();
                    const s = lista[0] && (existe || !nueva || k.length < 3) ? lista[0].slug : nueva;
                    if (s)
                        pone(s);
                    setQ('');
                } }), !k && sugeridas.length > 0 && (_jsx("div", { className: "sugeridas", role: "group", "aria-label": "Le pueden ir bien", children: sugeridas.map((e) => _jsxs("button", { type: "button", className: "pildora", onClick: () => pone(e.slug), children: [_jsx(Plus, { size: 14 }), e.label] }, e.slug)) })), _jsxs("div", { className: "lista-tags", children: [lista.map(boton), nueva && !existe && _jsxs("button", { type: "button", className: "opcion", onClick: () => { pone(nueva); setQ(''); }, children: [_jsx(Plus, { size: 17 }), _jsxs("span", { children: ["Crear \u00AB", q.trim(), "\u00BB"] })] })] })] }));
}
/** La banda de arriba de cada sección: su dibujo, su nombre y su color, y dentro lo que se hace en ella. */
export function Cabecera({ seccion, titulo, color, antes, children }) {
    const { nombre, Icono, color: suyo } = SECCIONES[seccion];
    return (_jsxs("header", { className: "barra tinte", style: tinte(color ?? suyo), children: [antes, _jsxs("h1", { children: [_jsx(Icono, { "aria-hidden": true }), titulo ?? nombre] }), children] }));
}
export const cuantas = (n, uno = 'canción', varias = 'canciones') => `${n} ${n === 1 ? uno : varias}`;
export function Vacio({ titulo, children }) {
    return _jsxs("div", { className: "vacio-grande", children: [_jsx("h2", { children: titulo }), children] });
}
