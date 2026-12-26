import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Corregir con IA: se aplica entero y se quita lo que no convenza. */
import { useEffect, useRef, useState } from 'react';
import { pedir } from '../almacen';
import { mesa, useMesa } from '../estado';
import { aplicarCorrecciones } from '../motor/ia';
import { Sparkles, X } from 'lucide-react';
export function Corregir({ original, cerrar }) {
    const { apertura } = useMesa();
    const [r, setR] = useState(null);
    const [fallo, setFallo] = useState('');
    /** La segunda vuelta, con el modelo que más sabe. */
    const [aFondo, setAFondo] = useState(false);
    const [fuera, setFuera] = useState(new Set());
    const base = useRef('');
    const puesto = useRef('');
    const abierta = useRef(apertura);
    const pedirla = (fondo = false) => {
        setAFondo(fondo);
        setFallo('');
        setR(null);
        base.current = mesa.texto;
        abierta.current = mesa.apertura;
        pedir('/api/song/ai-correct', { cho: base.current, text: original, fondo }).then((x) => {
            if (mesa.apertura !== abierta.current)
                return;
            if (mesa.texto !== base.current)
                return setFallo('Has cambiado la canción mientras la repasaba.');
            setFuera(new Set());
            setR(x);
            puesto.current = aplicarCorrecciones(base.current, x.edits);
            mesa.reemplazar(puesto.current);
        }, (e) => setFallo(e.message));
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => pedirla(), []);
    const alternar = (i) => {
        if (!r)
            return;
        if (mesa.texto !== puesto.current)
            return setFallo('Has seguido editando: deshaz con Ctrl+Z o cambia la línea a mano.');
        const f = new Set(fuera);
        if (!f.delete(i))
            f.add(i);
        setFuera(f);
        puesto.current = aplicarCorrecciones(base.current, r.edits.filter((_, k) => !f.has(k)));
        mesa.reemplazar(puesto.current);
    };
    return (_jsxs("div", { className: "avisos ia", role: "dialog", "aria-label": "Correcciones de la IA", children: [_jsxs("header", { children: [_jsx("strong", { children: !r ? (fallo ? 'No ha podido ser' : aFondo ? 'Repasándola a fondo…' : 'Repasando la canción…') : r.edits.length ? `${r.edits.length} ${r.edits.length === 1 ? 'cambio puesto' : 'cambios puestos'}` : 'No ha encontrado nada' }), _jsx("button", { type: "button", className: "icono", "aria-label": "Cerrar", onClick: cerrar, children: _jsx(X, { size: 18 }) })] }), fallo && _jsxs("p", { className: "malo-texto", children: [fallo, " ", !r && _jsx("button", { type: "button", onClick: () => pedirla(aFondo), children: "Probar otra vez" })] }), r?.summary && _jsx("p", { children: r.summary }), r && r.edits.length > 0 && _jsx("ul", { children: r.edits.map((e, i) => (_jsx("li", { children: _jsxs("button", { type: "button", "aria-pressed": !fuera.has(i), onClick: () => alternar(i), children: [_jsx("small", { children: e.why }), _jsxs("pre", { className: "dif", children: [_jsx("div", { className: fuera.has(i) ? 'igual' : 'fuera', children: e.find }), !fuera.has(i) && (e.replace ? e.replace.split('\n').map((l, k) => _jsx("div", { className: "dentro", children: l || ' ' }, k)) : null)] })] }) }, i))) }), r && r.edits.length > 0 && _jsx("p", { className: "nota", children: "Toca un cambio para quitarlo o volver a ponerlo." }), r && !aFondo && _jsx("div", { className: "botones", children: _jsxs("button", { type: "button", title: "Con el mejor modelo: tarda m\u00E1s y cuesta el doble", onClick: () => pedirla(true), children: [_jsx(Sparkles, { size: 17 }), "Repasar m\u00E1s a fondo"] }) })] }));
}
