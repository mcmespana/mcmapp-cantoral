import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Ctrl+K: cualquier canción, repertorio o cosa que se pueda hacer. */
import { CornerDownLeft, ListMusic, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useAlmacen } from '../almacen';
import { colorEvento, tinte } from '../colores';
import { llano } from '../motor/titulos';
import { repertorios } from '../motor/repertorios';
import { abrirCancion, ir } from '../navegar';
import { LetraColor } from './Categorias';
export function Paleta({ acciones, cerrar }) {
    const a = useAlmacen();
    const [q, setQ] = useState('');
    const [i, setI] = useState(0);
    const k = useDeferredValue(llano(q.trim()));
    const d = useRef(null);
    const lista = useRef(null);
    useEffect(() => { d.current?.showModal(); }, []);
    const indice = useMemo(() => a.cat.filas.map((f) => ({ f, t: llano(f.titulo), au: llano(f.autor), letra: llano(f.texto.replace(/\[[^\]]*\]|\{[^}]*\}|<\/?[iub]>/g, '')).replace(/\s+/g, ' ') })), [a.cat]);
    const salen = useMemo(() => {
        const partes = k.split(/\s+/).filter(Boolean);
        const casa = (s) => partes.every((p) => s.includes(p));
        const acc = acciones.filter((x) => casa(llano(`${x.titulo} ${x.mas ?? ''}`)));
        if (!k)
            return acc.map((x) => ({ clave: x.titulo, titulo: x.titulo, nota: '', icono: x.icono, hacer: x.hacer }));
        const canciones = indice
            .map((x) => ({ x, n: x.t === k ? 5 : x.t.startsWith(k) ? 4 : casa(x.t) ? 3 : casa(`${x.t} ${x.au}`) ? 2 : k.length > 3 && x.letra.includes(k) ? 1 : 0 }))
            .filter((y) => y.n).sort((p, r) => r.n - p.n).slice(0, 30)
            .map(({ x: { f, letra }, n }) => {
            const at = n === 1 ? letra.indexOf(k) : -1;
            return { clave: f.path, titulo: f.titulo, nota: at >= 0 ? `…${letra.slice(Math.max(0, at - 18), at + k.length + 30)}…` : [`${f.categoria.nombre} ${f.numero ?? ''}`.trim(), f.autor].filter(Boolean).join(', '), icono: _jsx(LetraColor, { letra: f.letra, titulo: f.categoria.nombre }), hacer: () => abrirCancion(f.path) };
        });
        const packs = repertorios(a.actual).filter((p) => casa(llano(`${p.title} ${p.event ?? ''}`))).slice(0, 6)
            .map((p) => ({ clave: `p:${p.slug}`, titulo: p.title, nota: `Repertorio${p.event ? ` de ${p.event}` : ''}`, icono: _jsx("span", { className: "letra-color tinte", style: tinte(colorEvento(a.actual, p.eventId)), children: _jsx(ListMusic, { size: 15 }) }), hacer: () => ir('repertorio', p.slug) }));
        const accs = acc.slice(0, 6).map((x) => ({ clave: x.titulo, titulo: x.titulo, nota: '', icono: x.icono, hacer: x.hacer }));
        return [...canciones.slice(0, 8), ...accs, ...packs, ...canciones.slice(8)];
    }, [k, indice, acciones, a.actual]);
    const ya = Math.min(i, salen.length - 1);
    useEffect(() => { lista.current?.children[ya]?.scrollIntoView({ block: 'nearest' }); }, [ya]);
    const elegir = (n) => {
        const x = salen[n];
        if (!x)
            return;
        cerrar();
        x.hacer();
    };
    return (_jsxs("dialog", { ref: d, className: "paleta-todo", "aria-label": "Ir a cualquier sitio", onCancel: (e) => { e.preventDefault(); cerrar(); }, onPointerDown: (e) => { if (e.target === d.current)
            cerrar(); }, children: [_jsxs("label", { className: "buscar", children: [_jsx(Search, { size: 19, "aria-hidden": true }), _jsx("input", { autoFocus: true, value: q, onChange: (e) => { setQ(e.target.value); setI(0); }, placeholder: "Canci\u00F3n, repertorio o qu\u00E9 quieres hacer", "aria-label": "Buscar", role: "combobox", "aria-expanded": true, "aria-controls": "paleta-lista", onKeyDown: (e) => {
                            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                                e.preventDefault();
                                setI((ya + (e.key === 'ArrowDown' ? 1 : -1) + salen.length) % Math.max(1, salen.length));
                            }
                            else if (e.key === 'Enter')
                                elegir(ya);
                        } })] }), _jsx("ul", { id: "paleta-lista", ref: lista, role: "listbox", children: salen.map((x, n) => (_jsx("li", { children: _jsxs("button", { type: "button", role: "option", "aria-selected": n === ya, tabIndex: -1, onPointerMove: () => n !== ya && setI(n), onClick: () => elegir(n), children: [_jsx("span", { className: "dibujo", children: x.icono }), _jsxs("span", { className: "tit", children: [x.titulo, x.nota && _jsx("small", { children: x.nota })] }), n === ya && _jsx(CornerDownLeft, { size: 16, className: "tenue" })] }) }, x.clave))) }), !salen.length && _jsx("p", { className: "vacio", children: "No hay nada as\u00ED." })] }));
}
