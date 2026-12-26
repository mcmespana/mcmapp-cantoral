import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Escribir una partitura: con el teclado, en ABC o desde un MusicXML. Se ve y se oye. */
import { Delete, FileUp, Play, Square, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { pedir } from '../almacen';
import { mesa, useMesa } from '../estado';
import { clasificar, dato } from '../motor/cancion';
import { alGuardar, barra, cargarAbcjs, EJEMPLOS, etiquetaDe, hayMusica, INSTRUMENTOS, instrumentoDe, leerPartituras, normalizar, ponerPartitura, quitarPartitura, quitarUltima, revisarTono, SITIOS, suena, tocar, tonoAbc, transportarAbc, } from '../motor/partituras';
import { avisar, avisarFallo, useAjuste } from '../navegar';
import { Dialogo } from './piezas';
const FIGURAS = [[1 / 16, 'Semicorchea'], [1 / 8, 'Corchea'], [1 / 4, 'Negra'], [3 / 8, 'Con puntillo'], [1 / 2, 'Blanca'], [1, 'Redonda']];
const NOMBRES = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
let audio = null;
const contexto = () => {
    audio ??= new AudioContext();
    void audio.resume();
    return audio;
};
function nota(ctx, midi, on, dura, vol = 0.25) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    g.gain.setValueAtTime(0, on);
    g.gain.linearRampToValueAtTime(vol, on + 0.015);
    g.gain.setValueAtTime(vol, on + dura * 0.7);
    g.gain.linearRampToValueAtTime(0, on + dura);
    o.connect(g).connect(ctx.destination);
    o.start(on);
    o.stop(on + dura + 0.02);
    return o;
}
export function Partitura({ cual, linea, cerrar }) {
    const { texto } = useMesa();
    const vieja = cual === null ? null : (leerPartituras(texto)[cual] ?? null);
    const tono = dato(texto, 'key');
    const cejilla = Number.parseInt(dato(texto, 'capo'), 10) || 0;
    const [inst, setInst] = useState(vieja?.instrumento || 'Violín');
    const [sitio, setSitio] = useState(vieja ? 'igual' : linea > 0 && clasificar(texto.split('\n')).slice(0, linea).some((t) => t.tipo === 'letra') ? 'puente' : 'intro');
    const [nombre, setNombre] = useState(vieja && !SITIOS.some(([, n]) => n === vieja.sitio) ? vieja.sitio : '');
    const [verso, setVerso] = useState(linea);
    const [abc, setAbc] = useState(vieja?.abc ?? `X:1\nM:4/4\nL:1/8\nK:${tonoAbc(tono)}\n`);
    const [figura, setFigura] = useState(1 / 4);
    const [octava, setOctava] = useState(0);
    const [sonando, setSonando] = useState(false);
    const [transporte, setTransporte] = useState(0);
    const [lento, setLento] = useAjuste('lento', false);
    const [suenaYa, setSuenaYa] = useState(false);
    const [xml, setXml] = useState(null);
    const [fallo, setFallo] = useState('');
    const papel = useRef(null);
    const nodos = useRef([]);
    const reloj = useRef(0);
    const archivo = useRef(null);
    const versos = useMemo(() => {
        const l = texto.split('\n');
        return clasificar(l).flatMap((t, i) => (t.tipo === 'letra' ? [[i, l[i].replace(/\[[^\]]*\]|<\/?[iub]>/g, '').trim().slice(0, 60)]] : []));
    }, [texto]);
    useEffect(() => {
        let vale = true;
        void cargarAbcjs().then((A) => {
            if (!vale || !papel.current)
                return;
            const w = papel.current.clientWidth;
            A.renderAbc(papel.current, hayMusica(abc) ? normalizar(abc, tono) : 'X:1\nK:C\n', { responsive: 'resize', staffwidth: Math.max(300, w - 40), wrap: { minSpacing: 1.8, maxSpacing: 2.7, preferredMeasuresPerLine: w < 480 ? 2 : w < 800 ? 3 : 4 }, add_classes: true });
        });
        return () => { vale = false; };
    }, [abc, tono]);
    const parar = () => {
        for (const o of nodos.current) {
            try {
                o.stop();
            }
            catch { /* ya había acabado */ }
        }
        nodos.current = [];
        clearTimeout(reloj.current);
        setSuenaYa(false);
    };
    useEffect(() => parar, []);
    const escuchar = async () => {
        if (suenaYa)
            return parar();
        const ctx = contexto();
        const A = await cargarAbcjs();
        const t = normalizar(abc, tono);
        const tune = A.renderAbc(document.createElement('div'), t)[0];
        const a = tune?.setUpAudio(/^Q:/m.test(t) ? {} : { qpm: 90 });
        const redonda = (240 / (a?.tempo || 90)) * (lento ? 1.6 : 1);
        const t0 = ctx.currentTime + 0.08;
        let fin = 0;
        nodos.current = (a?.tracks ?? []).flat().flatMap((e) => {
            if (e.cmd !== 'note' || e.pitch === undefined)
                return [];
            const d = Math.max(0.06, e.duration * redonda * 0.92);
            fin = Math.max(fin, e.start * redonda + d);
            return [nota(ctx, e.pitch, t0 + e.start * redonda, d)];
        });
        if (!nodos.current.length)
            return;
        setSuenaYa(true);
        reloj.current = window.setTimeout(parar, fin * 1000 + 250);
    };
    const importar = async (file, pide) => {
        const fd = new FormData();
        fd.append('file', file);
        if (pide)
            for (const [k, v] of [['part', pide.parte], ['first', String(pide.de)], ['last', String(pide.a)]])
                fd.append(k, v);
        try {
            const r = await pedir('/api/abc/musicxml', fd);
            const p = r.parts.find((x) => x.id === r.part);
            setXml({ file, partes: r.parts, parte: r.part, de: r.first, a: r.last });
            setAbc(r.abc);
            setFallo('');
            if (p && (!pide || pide.parte !== xml?.parte))
                setInst(instrumentoDe(p.name));
            setTransporte(p?.transpose ?? 0);
            setSonando(suena(r.abc, tono, cejilla, p?.transpose ?? 0));
        }
        catch (e) {
            setFallo(e.message);
        }
    };
    const mueve = alGuardar(sonando, cejilla, transporte);
    const rev = hayMusica(abc) && !mueve ? revisarTono(abc, tono, cejilla, texto) : null;
    const mover = (n) => transportarAbc(abc, n).then(setAbc, avisarFallo);
    const guardar = async () => {
        if (!hayMusica(abc))
            return setFallo('Todavía no hay ninguna nota.');
        try {
            const limpio = await transportarAbc(normalizar(abc, tono), mueve);
            const donde = nombre.trim() || (sitio === 'igual' ? (vieja?.sitio ?? '') : (SITIOS.find(([s]) => s === sitio)?.[1] ?? ''));
            mesa.reemplazar(ponerPartitura(mesa.texto, etiquetaDe(inst, donde), limpio.trimEnd(), sitio, verso, vieja));
            cerrar();
        }
        catch (e) {
            avisarFallo(e);
        }
    };
    const blancas = Array.from({ length: 24 }, (_, i) => 60 + 12 * octava + i).filter((m) => ![1, 3, 6, 8, 10].includes(m % 12));
    const tecla = (m) => {
        setAbc((x) => tocar(x, m, figura));
        const ctx = contexto();
        nota(ctx, m, ctx.currentTime, 0.4);
    };
    return (_jsx(Dialogo, { titulo: vieja ? 'Partitura' : 'Partitura nueva', cerrar: cerrar, ancho: 860, clase: "alto", pie: _jsxs(_Fragment, { children: [vieja && _jsxs("button", { type: "button", className: "peligro", onClick: () => { mesa.reemplazar(quitarPartitura(mesa.texto, vieja)); cerrar(); avisar('Partitura quitada.', { titulo: 'Deshacer', hacer: mesa.deshacer }); }, children: [_jsx(Trash2, { size: 17 }), "Quitar"] }), _jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", className: "principal", onClick: guardar, children: vieja ? 'Guardar' : 'Ponerla' })] }), children: _jsxs("div", { className: "partitura-form", children: [_jsxs("div", { className: "fila-campos", children: [_jsxs("label", { children: [_jsx("span", { children: "Instrumento" }), _jsx("input", { list: "instrumentos", value: inst, onChange: (e) => setInst(e.target.value) }), _jsx("datalist", { id: "instrumentos", children: INSTRUMENTOS.map((i) => _jsx("option", { value: i }, i)) })] }), _jsxs("label", { children: [_jsx("span", { children: "D\u00F3nde va" }), _jsxs("select", { value: sitio, onChange: (e) => setSitio(e.target.value), children: [vieja && _jsx("option", { value: "igual", children: "Donde est\u00E1" }), SITIOS.map(([s, n, d]) => _jsxs("option", { value: s, children: [n, ". ", d] }, s))] })] }), _jsxs("label", { children: [_jsx("span", { children: "Nombre" }), _jsx("input", { value: nombre, placeholder: sitio === 'igual' ? vieja?.sitio : SITIOS.find(([s]) => s === sitio)?.[1], onChange: (e) => setNombre(e.target.value) })] }), sitio === 'puente' && _jsxs("label", { className: "entero", children: [_jsx("span", { children: "Antes del verso" }), _jsx("select", { value: versos.find(([i]) => i >= verso)?.[0] ?? versos.at(-1)?.[0], onChange: (e) => setVerso(Number(e.target.value)), children: versos.map(([i, t]) => _jsx("option", { value: i, children: t }, i)) })] })] }), _jsx("div", { className: "papel", ref: papel }), _jsxs("div", { className: "fila-mandos", children: [_jsxs("button", { type: "button", onClick: escuchar, children: [suenaYa ? _jsx(Square, { size: 17 }) : _jsx(Play, { size: 17 }), suenaYa ? 'Parar' : 'Escuchar'] }), _jsx("button", { type: "button", "aria-pressed": lento, onClick: () => { parar(); setLento(!lento); }, children: "Despacio" }), _jsx("button", { type: "button", onClick: () => mover(-1), children: "Bajar medio tono" }), _jsx("button", { type: "button", onClick: () => mover(1), children: "Subir medio tono" }), _jsxs("button", { type: "button", onClick: () => archivo.current?.click(), children: [_jsx(FileUp, { size: 17 }), "Traer un MusicXML"] }), _jsx("input", { ref: archivo, type: "file", hidden: true, accept: ".musicxml,.xml,.mxl", onChange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f)
                                void importar(f); } })] }), xml && (_jsxs("div", { className: "fila-campos", children: [_jsxs("label", { children: [_jsx("span", { children: "Parte" }), _jsx("select", { value: xml.parte, onChange: (e) => { const p = xml.partes.find((x) => x.id === e.target.value); void importar(xml.file, { parte: e.target.value, de: 1, a: p?.measures ?? 1 }); }, children: xml.partes.map((p) => _jsx("option", { value: p.id, children: p.name || p.id }, p.id)) })] }), ['de', 'a'].map((k) => _jsxs("label", { children: [_jsx("span", { children: k === 'de' ? 'Del compás' : 'Al compás' }), _jsx("input", { inputMode: "numeric", defaultValue: xml[k], onBlur: (e) => { const n = Number.parseInt(e.target.value, 10); if (n && n !== xml[k])
                                        void importar(xml.file, { ...xml, [k]: n }); } }, xml[k])] }, k))] })), (cejilla > 0 || transporte !== 0) && (_jsxs("div", { className: "fila-campos", children: [cejilla > 0 && _jsxs("label", { children: [_jsx("span", { children: "Est\u00E1 escrita en" }), _jsxs("select", { value: sonando ? 's' : 'a', onChange: (e) => setSonando(e.target.value === 's'), children: [_jsx("option", { value: "a", children: "El tono de los acordes" }), _jsxs("option", { value: "s", children: ["Lo que suena con cejilla ", cejilla] })] })] }), _jsxs("label", { children: [_jsx("span", { children: "El instrumento" }), _jsx("select", { value: transporte, onChange: (e) => setTransporte(Number(e.target.value)), children: [...new Set([0, -2, -9, transporte])].map((n) => _jsx("option", { value: n, children: n === 0 ? 'Suena como se escribe' : n === -2 ? 'En Si♭ (trompeta, clarinete)' : n === -9 ? 'En Mi♭ (saxo alto)' : `Suena ${Math.abs(n)} semitonos ${n < 0 ? 'más abajo' : 'más arriba'}` }, n)) })] })] })), mueve !== 0 && _jsxs("p", { className: "nota", children: ["Al guardarla se ", mueve > 0 ? 'sube' : 'baja', " ", Math.abs(mueve), " ", Math.abs(mueve) === 1 ? 'semitono' : 'semitonos', ", al tono de los acordes. La app la pone en lo que suena."] }), rev && !rev.bien && _jsxs("p", { className: "aviso-linea", children: [rev.texto, rev.arreglo !== 0 && _jsx("button", { type: "button", onClick: () => mover(rev.arreglo), children: "Arreglarlo" })] }), fallo && _jsx("p", { className: "malo-texto", children: fallo }), _jsxs("div", { className: "fila-mandos figuras", children: [FIGURAS.map(([v, n]) => _jsx("button", { type: "button", "aria-pressed": figura === v, onClick: () => setFigura(v), children: n }, n)), _jsx("button", { type: "button", onClick: () => setAbc((x) => tocar(x, null, figura)), children: "Silencio" }), _jsx("button", { type: "button", onClick: () => setAbc(barra), children: "Barra" }), _jsx("button", { type: "button", className: "icono", "aria-label": "Quitar la \u00FAltima", onClick: () => setAbc(quitarUltima), children: _jsx(Delete, { size: 18 }) }), _jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", disabled: octava < 0, onClick: () => setOctava(octava - 1), children: "M\u00E1s grave" }), _jsx("button", { type: "button", disabled: octava > 0, onClick: () => setOctava(octava + 1), children: "M\u00E1s agudo" })] }), _jsx("div", { className: "piano", children: blancas.map((m) => (_jsxs("span", { children: [_jsx("button", { type: "button", className: "blanca", onClick: () => tecla(m), children: NOMBRES[m % 12] }), ![4, 11].includes(m % 12) && _jsx("button", { type: "button", className: "negra", "aria-label": NOMBRES[(m + 1) % 12], onClick: () => tecla(m + 1) })] }, m))) }), _jsxs("details", { children: [_jsx("summary", { children: "Escribirla en ABC" }), _jsx("textarea", { value: abc, rows: 8, spellCheck: false, "aria-label": "ABC", onChange: (e) => setAbc(e.target.value) }), _jsx("div", { className: "pildoras", children: EJEMPLOS.map(([n, x]) => _jsx("button", { type: "button", className: "pildora", onClick: () => setAbc(x), children: n }, n)) })] })] }) }));
}
