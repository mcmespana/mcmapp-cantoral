import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** La hoja de verdad: el mismo código que MCM Cantoral, en el tamaño de cada aparato. */
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apuntar, recordar } from '../almacen';
import { mesa, useMesa } from '../estado';
import { cargarHoja, estilosEstribillo, pintarHoja } from './Hoja';
import { Menu, Opcion } from './piezas';
const APARATOS = {
    movil: { nombre: 'Móvil', w: 390, h: 844 },
    ipadv: { nombre: 'iPad vertical', w: 820, h: 1180 },
    ipad: { nombre: 'iPad horizontal', w: 1180, h: 820 },
};
/** Lo que cada cual puede cambiar en la app: aquí, para ver cómo queda. */
const NORMAL = { acordes: true, compacta: false, estribillo: 'negrita' };
export function VistaHoja({ notacion, oscuro }) {
    const { texto, linea, quien, apertura } = useMesa();
    const [aparato, setAparato] = useState(() => recordar('aparato', 'movil'));
    const [app, setApp] = useState(() => recordar('app', 'cantoral'));
    const [modo, setModo] = useState(() => ({ ...NORMAL, ...recordar('modoHoja', {}) }));
    const cambia = (x) => setModo((m) => { const n = { ...m, ...x }; apuntar('modoHoja', n); return n; });
    const distinta = modo.acordes !== NORMAL.acordes || modo.compacta !== NORMAL.compacta || modo.estribillo !== NORMAL.estribillo;
    const [listo, setListo] = useState(false);
    const [fallo, setFallo] = useState('');
    const [cabe, setCabe] = useState({ escala: 1, alto: 0 });
    const hueco = useRef(null);
    const marcos = useRef([null, null]);
    const [delante, setDelante] = useState(0);
    const cual = useRef(0);
    const origen = useRef([]);
    const pintada = useRef(0);
    const { w, h } = APARATOS[aparato];
    const { escala } = cabe;
    const alto = cabe.alto || h;
    useEffect(() => {
        cargarHoja().then(() => setListo(true), (e) => setFallo(e.message));
    }, []);
    // Antes de pintar: si no, la primera vez se ve de otro tamaño.
    useLayoutEffect(() => {
        const el = hueco.current;
        if (!el)
            return;
        // El aparato se ve siempre entero y llena el sitio. Si para eso hubiera que encoger la
        // letra más de la cuenta, se acorta él: lo que manda en los cortes de línea es el ancho.
        const medir = () => {
            const ancho = (el.clientWidth - 24) / w;
            const sitio = Math.max(200, el.clientHeight - 46);
            const escala = Math.min(1.4, Math.max(Math.min(ancho, sitio / h), Math.min(0.9, ancho)));
            setCabe({ escala, alto: Math.min(h, sitio / escala) });
        };
        medir();
        const o = new ResizeObserver(medir);
        o.observe(el);
        return () => o.disconnect();
    }, [w, h]);
    // Se pinta en el marco de atrás y se cambia al estar listo: no parpadea.
    useEffect(() => {
        if (!listo)
            return;
        let vale = true;
        const id = setTimeout(() => {
            let html = '';
            let o = [];
            try {
                ({ html, origen: o } = pintarHoja(texto, app, { notation: notacion, dark: oscuro, lineNumbers: true, chordsVisible: modo.acordes, compact: modo.compacta, chorusStyle: modo.estribillo, flow: aparato !== 'movil' && app === 'cantoral' }));
                setFallo('');
            }
            catch {
                setFallo('La hoja no entiende algo del texto. Mira los avisos.');
                return;
            }
            const atras = 1 - cual.current;
            const marco = marcos.current[atras];
            const viejo = marcos.current[cual.current];
            if (!marco)
                return;
            const misma = pintada.current === apertura;
            const y = misma ? (viejo?.contentWindow?.scrollY ?? 0) : 0;
            marco.onload = () => {
                if (!vale)
                    return;
                const d = marco.contentDocument;
                if (!d)
                    return;
                origen.current = o;
                pintada.current = apertura;
                const st = d.createElement('style');
                st.textContent = '[data-line]{cursor:pointer}.mcm-aqui{outline:2px solid rgba(43,63,174,.55);outline-offset:3px;border-radius:4px}';
                d.head.append(st);
                d.addEventListener('click', (e) => {
                    const el = e.target.closest?.('[data-line]');
                    const n = Number(el?.getAttribute('data-line'));
                    if (el && origen.current[n] !== undefined)
                        mesa.irA(origen.current[n], 'hoja');
                });
                marco.contentWindow?.scrollTo(0, y);
                cual.current = atras;
                setDelante(atras);
            };
            marco.srcdoc = html;
        }, 160);
        return () => {
            vale = false;
            clearTimeout(id);
        };
    }, [listo, texto, app, notacion, oscuro, aparato, apertura, modo]);
    useEffect(() => {
        const d = marcos.current[delante]?.contentDocument;
        if (!d)
            return;
        for (const x of d.querySelectorAll('.mcm-aqui'))
            x.classList.remove('mcm-aqui');
        if (!quien)
            return;
        const n = origen.current.indexOf(linea);
        const els = n < 0 ? [] : [...d.querySelectorAll(`[data-line="${n}"]`)];
        for (const el of els)
            el.classList.add('mcm-aqui');
        const v = marcos.current[delante]?.contentWindow;
        if (els[0] && v && quien !== 'hoja') {
            const r = els[0].getBoundingClientRect();
            if (r.top < 40 || r.bottom > v.innerHeight - 40)
                v.scrollBy({ top: r.top - v.innerHeight / 3, behavior: 'smooth' });
        }
    }, [linea, quien, delante]);
    return (_jsxs("div", { className: "hoja", children: [_jsxs("div", { className: "barra-panel", children: [_jsx("select", { "aria-label": "Aparato", value: aparato, onChange: (e) => { setAparato(e.target.value); apuntar('aparato', e.target.value); }, children: Object.entries(APARATOS).map(([k, a]) => _jsx("option", { value: k, children: a.nombre }, k)) }), _jsxs("select", { "aria-label": "Aplicaci\u00F3n", value: app, onChange: (e) => { setApp(e.target.value); apuntar('app', e.target.value); }, children: [_jsx("option", { value: "cantoral", children: "Texto de MCM Cantoral" }), _jsx("option", { value: "mcmapp", children: "Texto de MCM App" })] }), _jsx(Menu, { clase: distinta ? 'puesto' : undefined, etiqueta: "C\u00F3mo se ve la hoja", ancho: 290, boton: _jsxs(_Fragment, { children: [_jsx(SlidersHorizontal, { size: 16 }), _jsx("span", { children: "C\u00F3mo se ve" })] }), children: () => (_jsxs(_Fragment, { children: [_jsxs("button", { type: "button", className: "opcion", role: "menuitemcheckbox", "aria-checked": modo.acordes, onClick: () => cambia({ acordes: !modo.acordes }), children: [_jsx("span", { className: "casilla" }), _jsx("span", { children: "Con acordes" })] }), _jsxs("button", { type: "button", className: "opcion", role: "menuitemcheckbox", "aria-checked": modo.compacta, onClick: () => cambia({ compacta: !modo.compacta }), children: [_jsx("span", { className: "casilla" }), _jsxs("span", { children: ["Compacta", _jsx("small", { children: "Las repeticiones, plegadas" })] })] }), _jsx("hr", {}), _jsx("p", { className: "nota", children: "Estribillo" }), estilosEstribillo().map((e) => _jsx(Opcion, { elegida: modo.estribillo === e.id, onClick: () => cambia({ estribillo: e.id }), children: e.nombre }, e.id)), distinta && _jsxs(_Fragment, { children: [_jsx("hr", {}), _jsx(Opcion, { onClick: () => cambia(NORMAL), children: "Como sale de entrada" })] })] })) })] }), fallo && _jsx("p", { className: "aviso-hoja", role: "alert", children: fallo }), _jsx("div", { className: "hueco", ref: hueco, children: _jsx("div", { className: "aparato", style: { width: w * escala, height: alto * escala }, children: [0, 1].map((i) => (_jsx("iframe", { title: i === delante ? 'Hoja de la canción' : '', "aria-hidden": i !== delante, tabIndex: i === delante ? 0 : -1, ref: (el) => { marcos.current[i] = el; }, style: { width: w, height: alto, transform: `scale(${escala})`, visibility: i === delante ? 'visible' : 'hidden' } }, i))) }) })] }));
}
