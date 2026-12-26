import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * La entrada: un xilófono enorme y tres cosas que tocar. Al entrar no se quita: toca una melodía mientras
 * el editor se abre debajo, y cuando está, el xilófono se encoge hasta la cabecera.
 */
import { useEffect, useRef, useState } from 'react';
import { useAjuste } from '../../navegar';
import { Bienvenida } from './Bienvenida';
import { espera, irse, melodia } from './baile';
import { Formulario } from './Formulario';
import './portada.css';
import { Xilofono } from './Xilofono';
export function Portada({ sesion, pide, listo, cerrar }) {
    const caja = useRef(null);
    const papel = useRef(null);
    const [suena] = useAjuste('melodia', true);
    const [tocada, setTocada] = useState(false);
    const [tarda, setTarda] = useState(false);
    // Al irse se sigue viendo el último formulario, hasta que se apaga.
    const ultima = useRef(pide);
    if (pide)
        ultima.current = pide;
    useEffect(() => {
        if (pide || !caja.current)
            return setTocada(false);
        const t = setTimeout(() => setTocada(true), melodia(caja.current, suena));
        return () => clearTimeout(t);
    }, [pide]);
    useEffect(() => {
        if (!tocada || listo || !caja.current)
            return;
        const para = espera(caja.current);
        const t = setTimeout(() => setTarda(true), 2500);
        return () => { para(); clearTimeout(t); setTarda(false); };
    }, [tocada, listo]);
    useEffect(() => {
        if (!tocada || !listo)
            return;
        let vale = true;
        // Dos fotogramas, para que el editor esté pintado antes de empezar a moverse.
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (vale && caja.current && papel.current)
                void irse(caja.current, papel.current).then(() => vale && cerrar());
        }));
        return () => { vale = false; };
    }, [tocada, listo]);
    return (_jsxs("main", { className: pide ? 'portada' : 'portada sale', inert: !pide, children: [_jsx("i", { className: "papel", ref: papel }), _jsx(Xilofono, { ref: caja }), ultima.current === 'mio' ? _jsx(Bienvenida, { sesion: sesion }) : _jsx(Formulario, { sesion: sesion }), tarda && _jsx("p", { className: "pf-tarda", role: "status", children: "Abriendo el cantoral\u2026" })] }));
}
