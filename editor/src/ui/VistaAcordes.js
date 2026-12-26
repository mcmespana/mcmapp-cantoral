import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Los acordes sobre la letra. Se arrastran, se tocan o se llevan con el
 * teclado; todo acaba siendo un cambio mínimo en el ChordPro.
 */
import { AlignLeft, ArrowDown, ArrowUp, Brackets, Captions, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardPaste, Combine, Copy, CopyPlus, ListMusic, Music, Parentheses, Pencil, Play, Plus, Repeat, Shuffle, Split, Square, StretchHorizontal, Trash2, WandSparkles, X } from 'lucide-react';
import { lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { mesa, useMesa } from '../estado';
import { acordesDelTono, aIngles, alternarPaso, dePaso, esAcorde, esNota, mostrar } from '../motor/acordes';
import { acordesUsados, armonizar, bloqueDe, bloques, borrarBloque, borrarLineas, cambiarValor, clasificar, dato, duplicar, esBloqueEntero, estribillos, inicios, insertarTras, marcarSeccion, modeloDe, moverBloque, pegarTras, seccionDe, } from '../motor/cancion';
import { acordesDe, aEscrito, cambiarVersos, correrAcordes, deEscrito, juntarVersos, partirVerso, pegarEnVerso, ponerBien, ponerBienTexto, sinAcordes as quitarTodos } from '../motor/escribir';
import { avanzar, leerFila, saltarA, sonVarios, tocaAhora } from '../motor/fila';
import { leerPapel, MUSICOS, PAPELES, ponerMusico, ponerPapel } from '../motor/arreglos';
import { cambiarAcorde, cambiarLetra, leerLinea, moverAcorde, paradas, ponerAcorde, quitarAcorde, textoDe } from '../motor/linea';
import { desdeAqui, guion } from '../motor/guitarra';
import { aplicar } from '../motor/util';
import { avisar, useAjuste } from '../navegar';
import { sonarAcorde, tocarGuion } from './escucha/guitarra';
import { grabacion } from './escucha/turno';
import { Menu, Opcion, Pestanas } from './piezas';
import './acordes.css';
const Partitura = lazy(() => import('./Partitura').then((m) => ({ default: m.Partitura })));
/** Palabras enteras (no se parten) y, dentro, un trozo por acorde. */
function palabras(l) {
    const out = [];
    const enPos = new Map();
    l.acordes.forEach((a, i) => enPos.set(a.pos, [...(enPos.get(a.pos) ?? []), i]));
    let palabra = [];
    l.letras.forEach((x, p) => {
        const antes = l.letras[p - 1]?.ch;
        if (p > 0 && /\s/.test(antes) && !/\s/.test(x.ch)) {
            out.push(palabra);
            palabra = [];
        }
        const ac = enPos.get(p);
        if (ac || !palabra.length)
            palabra.push({ acordes: ac ?? [], letras: [] });
        palabra.at(-1)?.letras.push({ l: x, p });
    });
    if (palabra.length)
        out.push(palabra);
    return out;
}
const Verso = memo(function Verso({ raw, n, notacion, elegido, cursor, destino, levantado, asoma, escribe }) {
    const l = useMemo(() => leerLinea(raw), [raw]);
    const fin = l.letras.length;
    // Si el siguiente acorde queda lejos, este puede asomar sobre la letra sin separarla.
    const libre = (t) => {
        if (t.acordes.length !== 1)
            return false;
        const a = l.acordes[t.acordes[0]];
        const sig = l.acordes[t.acordes[0] + 1];
        return (sig?.pos ?? fin) - a.pos >= mostrar(a.nombre, notacion).length + 2;
    };
    const pastilla = (i) => {
        const a = l.acordes[i];
        const clase = ['pastilla', esNota(a.nombre) && 'es-nota', !esNota(a.nombre) && !esAcorde(a.nombre) && 'raro', elegido === i && 'elegida', levantado === i && 'levantada'];
        return _jsx("span", { className: clase.filter(Boolean).join(' '), "data-acorde": i, "data-linea": n, children: (elegido === i && escribe) || mostrar(a.nombre, notacion) || '?' }, i);
    };
    return (_jsxs("span", { className: "verso", children: [palabras(l).map((w, k) => (_jsx("span", { className: "palabra", children: w.map((t, j) => (_jsxs("span", { className: libre(t) ? 'trozo libre' : 'trozo', children: [_jsx("span", { className: "arriba", children: t.acordes.map(pastilla) }), _jsx("span", { className: "abajo", children: t.letras.map(({ l: x, p }) => (_jsx("span", { "data-p": p, "data-linea": n, "data-asoma": destino === p ? asoma : undefined, className: [x.estilo && `m-${x.estilo}`, cursor === p && 'cursor', destino === p && 'destino'].filter(Boolean).join(' ') || undefined, children: x.ch }, p))) })] }, j))) }, k))), _jsxs("span", { className: "trozo final", children: [_jsx("span", { className: "arriba", children: l.acordes.map((a, i) => (a.pos === fin ? pastilla(i) : null)) }), _jsx("span", { className: "abajo", children: _jsx("span", { "data-p": fin, "data-linea": n, "data-asoma": destino === fin ? asoma : undefined, className: cursor === fin ? 'cursor' : destino === fin ? 'destino' : undefined, children: '\u00a0' }) })] })] }));
});
/** Un campo en el sitio de la línea. Enter o salir guarda; Esc lo deja como estaba. */
function CampoSuelto({ valor, clase, alSalir }) {
    const hecho = useRef(false);
    const ref = useRef(null);
    const salir = (v, sigue = 0) => {
        if (hecho.current)
            return;
        hecho.current = true;
        alSalir(v, sigue);
    };
    useEffect(() => ref.current?.focus(), []);
    return (_jsx("input", { ref: ref, className: clase, defaultValue: valor, "aria-label": "Texto de la l\u00EDnea", enterKeyHint: "done", onBlur: (e) => salir(e.target.value), onKeyDown: (e) => {
            e.stopPropagation();
            if (e.key === 'Escape')
                salir(null);
            else if (e.key === 'Enter')
                salir(e.currentTarget.value);
            else if (e.key === 'Tab') {
                e.preventDefault();
                salir(e.currentTarget.value, e.shiftKey ? -1 : 1);
            }
        } }));
}
/** La letra de un verso. Partirlo, juntarlo con otro y pegar varios, sin salir de él. */
function CampoLetra({ valor, cursor, manejo, alSalir, ordenar, alPegar }) {
    const hecho = useRef(false);
    const ref = useRef(null);
    const salir = (v, sigue = 0, donde) => {
        if (hecho.current)
            return;
        hecho.current = true;
        alSalir(v, sigue, donde);
    };
    const leer = () => {
        const e = ref.current;
        return { valor: e?.value ?? valor, desde: e?.selectionStart ?? 0, hasta: e?.selectionEnd ?? 0 };
    };
    useLayoutEffect(() => {
        const mio = { leer, soltar: () => { hecho.current = true; } };
        manejo.current = mio;
        return () => { if (manejo.current === mio)
            manejo.current = null; };
    });
    useEffect(() => {
        const e = ref.current;
        e?.focus();
        if (cursor === 'todo')
            e?.select();
        else if (cursor !== null)
            e?.setSelectionRange(cursor, cursor);
    }, []);
    return (_jsx("input", { ref: ref, className: "campo-letra", defaultValue: valor, "aria-label": "Letra del verso", enterKeyHint: "done", onBlur: (e) => salir(e.target.value), onPaste: (e) => {
            const t = e.clipboardData.getData('text/plain');
            if (!/\n|\[[^\]]*\]/.test(t.trim()))
                return;
            e.preventDefault();
            alPegar(leer(), t);
        }, onKeyDown: (e) => {
            e.stopPropagation();
            const v = e.currentTarget.value;
            const { desde, hasta } = leer();
            const hace = (f) => { e.preventDefault(); f(); };
            if (e.nativeEvent.isComposing)
                return;
            if (e.key === 'Escape')
                salir(null);
            else if (e.key === 'Enter' && e.shiftKey)
                hace(() => ordenar('partir'));
            else if (e.key === 'Enter')
                hace(() => salir(v));
            else if (e.key === 'Tab')
                hace(() => salir(v, e.shiftKey ? -1 : 1));
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
                hace(() => salir(v, e.key === 'ArrowUp' ? -1 : 1, desde));
            else if (e.key === 'Backspace' && desde === 0 && hasta === 0)
                hace(() => ordenar('antes'));
            else if (e.key === 'Delete' && desde === v.length)
                hace(() => ordenar('despues'));
        } }));
}
/** Unas líneas como texto, con los acordes entre corchetes. Para lo que no se arregla moviendo de uno en uno. */
function CampoLibre({ rango, notacion, manejo, cerrar }) {
    const [antes] = useState(() => mesa.texto.split('\n').slice(rango.desde, rango.hasta + 1));
    const [v, setV] = useState(() => aEscrito(antes, notacion));
    const ref = useRef(null);
    const hecho = useRef(false);
    const dejar = () => {
        hecho.current = true;
        cerrar();
    };
    const guardar = () => {
        if (hecho.current)
            return;
        const nuevo = deEscrito(v, antes, notacion);
        if (nuevo !== antes.join('\n')) {
            // Mientras tanto otra persona puede haber cambiado algo: se busca dónde están ahora.
            const lineas = mesa.texto.split('\n');
            const esta = (k) => antes.every((l, j) => lineas[k + j] === l);
            const desde = esta(rango.desde) ? rango.desde : lineas.findIndex((_, k) => esta(k));
            if (desde < 0)
                return avisar('Otra persona acaba de cambiar estas líneas. Copia lo tuyo y pulsa Esc para ver lo suyo.', undefined, true);
            const r = { desde, hasta: desde + antes.length - 1 };
            if (nuevo.trim()) {
                const from = inicios(lineas)[r.desde];
                mesa.cambiar([{ from, to: from + antes.join('\n').length, insert: nuevo }]);
            }
            else
                mesa.cambiar(borrarBloque(mesa.texto, r));
        }
        dejar();
    };
    useLayoutEffect(() => { manejo.current = { guardar, dejar }; });
    useEffect(() => {
        const e = ref.current;
        e?.focus({ preventScroll: true });
        e?.setSelectionRange(0, 0);
        e?.scrollIntoView({ block: 'nearest' });
    }, []);
    return (_jsx("textarea", { ref: ref, className: "campo-libre", value: v, rows: v.split('\n').length, "aria-label": "Letra con los acordes entre corchetes", autoCapitalize: "off", autoCorrect: "off", spellCheck: false, onChange: (e) => setV(e.target.value), onBlur: guardar, onCopy: (e) => e.stopPropagation(), onCut: (e) => e.stopPropagation(), onKeyDown: (e) => {
            e.stopPropagation();
            if (e.key === 'Escape')
                dejar();
            else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                guardar();
            }
        } }));
}
/** Un arreglo, con atajos para decir quién empieza, tiene un solo o cierra. */
function CampoArreglo({ valor, alSalir }) {
    const [v, setV] = useState(valor);
    const ref = useRef(null);
    const hecho = useRef(false);
    const salir = (x) => {
        if (hecho.current)
            return;
        hecho.current = true;
        alSalir(x, 0);
    };
    useEffect(() => ref.current?.focus(), []);
    const { papel, musicos } = leerPapel(v);
    return (_jsxs("div", { className: "campo-arreglo", onKeyDown: (e) => e.stopPropagation(), children: [_jsx("input", { ref: ref, value: v, "aria-label": "Arreglo", placeholder: "Entra el coro, solo guitarra\u2026", enterKeyHint: "done", onChange: (e) => setV(e.target.value), onBlur: () => salir(v), onKeyDown: (e) => { if (e.key === 'Escape')
                    salir(null);
                else if (e.key === 'Enter')
                    salir(v); } }), _jsxs("div", { className: "pildoras", onPointerDown: (e) => e.preventDefault(), onMouseDown: (e) => e.preventDefault(), children: [PAPELES.map(([p, n]) => _jsx("button", { type: "button", className: "pildora", tabIndex: -1, "aria-pressed": papel === p, onClick: () => setV(ponerPapel(v, p)), children: n }, p)), _jsx("span", { className: "corte" }), MUSICOS.map((m) => _jsx("button", { type: "button", className: "pildora", tabIndex: -1, "aria-pressed": musicos.includes(m), onClick: () => setV(ponerMusico(v, m)), children: m }, m))] })] }));
}
/** Los acordes copiados: valen también al pasar a otra canción. */
let guardados = null;
/** Lo último copiado que era una estrofa o una sección entera: se pega aparte, no en medio de otra. */
let entero = '';
const NUEVO = 'Verso nuevo';
const VELOCIDADES = [['0.75', 'Lento'], ['1', 'Normal'], ['1.3', 'Rápido']];
const ROTULO = { estribillo: 'Estribillo', estrofa: 'Estrofa', puente: 'Puente' };
export function VistaAcordes({ notacion, suenan = false }) {
    const { texto, linea: activa, quien, apertura } = useMesa();
    const lineas = useMemo(() => texto.split('\n'), [texto]);
    const tipos = useMemo(() => clasificar(lineas), [lineas]);
    const [sitio, setSitio] = useState(null);
    const [rango, setRango] = useState(null);
    const [editando, setEditando] = useState(null);
    const [cursorCampo, setCursorCampo] = useState(null);
    /** Para que el campo empiece de nuevo aunque siga en la misma línea. */
    const [vueltaCampo, setVueltaCampo] = useState(0);
    const campo = useRef(null);
    const [libre, setLibre] = useState(null);
    const campoLibre = useRef(null);
    const [arrastre, setArrastre] = useState(null);
    const [copiado, setCopiado] = useState(guardados);
    /** La partitura que se está escribiendo: su número, o nueva. */
    const [partitura, setPartitura] = useState(null);
    const [dudosas, setDudosas] = useState(new Set());
    const [otro, setOtro] = useState('');
    /** «Sol Re Mim Do»: cada clic pone el siguiente. */
    const [fila, setFila] = useState(null);
    const [pideFila, setPideFila] = useState(false);
    /** Recolocando: cuántos pasos de deshacer había antes de quitar los acordes. */
    const [vez, setVez] = useState(null);
    const [apunta, setApunta] = useState(null);
    /** Por qué acorde se iba con cada texto: así deshacer también vuelve atrás en la fila. */
    const huellas = useRef(new Map());
    const tira = useRef(null);
    const caja = useRef(null);
    /** La guitarra, si está tocando lo escrito. */
    const [toca, setToca] = useState(null);
    const [velocidad, setVelocidad] = useAjuste('guitarra-ritmo', '1');
    const cejilla = Number(dato(texto, 'capo')) || 0;
    const campoOtro = useRef(null);
    const pulsado = useRef(null);
    const movido = useRef(false);
    /** Marcar líneas: dónde se empezó, y si se está arrastrando por el margen. */
    const ancla = useRef(0);
    const barrido = useRef(null);
    useEffect(() => {
        setSitio(null);
        setRango(null);
        setEditando(null);
        setLibre(null);
        setDudosas(new Set());
        setFila(null);
        setVez(null);
        setOtro('');
    }, [apertura]);
    useEffect(() => {
        const i = huellas.current.get(texto);
        if (i !== undefined)
            setFila((f) => (f && f.i !== i ? saltarA(f, i) : f));
        // Deshaciendo se ha vuelto a antes de quitarlos: ya están todos puestos.
        if (vez !== null && mesa.pasos <= vez) {
            setFila(null);
            setVez(null);
        }
    }, [texto]);
    useEffect(() => {
        if (!fila)
            return setApunta(null);
        huellas.current.set(mesa.texto, fila.i);
        tira.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }, [fila]);
    // El texto puede haber cambiado por otro lado: lo elegido se ajusta o se suelta.
    const elegido = useMemo(() => {
        if (!sitio || tipos[sitio.linea]?.tipo !== 'letra')
            return null;
        const l = leerLinea(lineas[sitio.linea]);
        const acorde = sitio.acorde !== null && l.acordes[sitio.acorde] ? sitio.acorde : null;
        return { linea: sitio.linea, acorde, pos: acorde !== null ? l.acordes[acorde].pos : Math.min(sitio.pos, l.letras.length) };
    }, [sitio, lineas, tipos]);
    const bloque = rango && rango.hasta < lineas.length ? rango : null;
    const nombreElegido = elegido?.acorde != null ? leerLinea(lineas[elegido.linea]).acordes[elegido.acorde].nombre : '';
    /** Lo que se teclea se ve ya en su sílaba, sin tener que mirar al campo. */
    const escribe = otro && elegido && !fila && !pideFila && esAcorde(aIngles(otro)) ? mostrar(aIngles(otro), notacion) : undefined;
    // Los blancos entre los datos y la primera línea no se enseñan.
    const primera = tipos.findIndex((t) => t.tipo !== 'dato' && t.tipo !== 'blanco');
    const ultima = tipos.findLastIndex((t) => t.tipo !== 'blanco');
    const elegir = (s) => {
        setSitio(s);
        setRango(null);
        if (s)
            mesa.irA(s.linea, 'acordes');
    };
    useEffect(() => {
        if (quien === 'acordes' || quien === '')
            return;
        caja.current?.querySelector(`[data-fila="${activa}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [activa, quien]);
    // ── La guitarra ──
    const callar = () => tocaRef.current?.parar();
    const tocaRef = useRef(toca);
    tocaRef.current = toca;
    // Si cambia la canción, lo que sonaba ya no es lo que hay escrito.
    useEffect(() => () => tocaRef.current?.parar(), [texto, apertura]);
    const oir = () => {
        if (toca)
            return callar();
        const g = guion(texto, bloque);
        if (!g)
            return avisar(bloque ? 'Ahí todavía no hay acordes.' : 'Todavía no hay acordes que tocar.');
        const alCambiar = (k) => {
            const { linea, i } = g.golpes[k];
            setSitio({ linea, pos: 0, acorde: i });
            mesa.irA(linea, 'acordes');
            const c = caja.current;
            const f = c?.querySelector(`[data-fila="${linea}"]`);
            if (!c || !f)
                return;
            const [a, b] = [f.getBoundingClientRect(), c.getBoundingClientRect()];
            if (a.top < b.top + 20 || a.bottom > b.bottom - 70)
                f.scrollIntoView({ block: 'center', behavior: 'smooth' });
        };
        const enSu = elegido && !bloque ? leerLinea(lineas[elegido.linea]).acordes.findIndex((a) => a.pos >= elegido.pos) : 0;
        setToca(tocarGuion(g, {
            desde: elegido && !bloque ? desdeAqui(g, elegido.linea, enSu < 0 ? Infinity : enSu) : 0,
            ritmo: Number(velocidad), cejilla, alCambiar, alAcabar: () => setToca(null),
        }));
        caja.current?.focus({ preventScroll: true });
    };
    // ── Acordes ──
    const poner = (nombre, donde = elegido) => {
        if (!nombre || !donde)
            return;
        if (suenan)
            sonarAcorde(nombre, cejilla);
        const raw = lineas[donde.linea];
        if (donde.acorde !== null) {
            mesa.cambiarLinea(donde.linea, cambiarAcorde(raw, donde.acorde, nombre));
            return;
        }
        const cambios = ponerAcorde(raw, donde.pos, nombre);
        mesa.cambiarLinea(donde.linea, cambios);
        const l = leerLinea(raw.slice(0, cambios[0].from) + cambios[0].insert + raw.slice(cambios[0].from));
        elegir({ ...donde, acorde: l.acordes.findIndex((a) => a.from === cambios[0].from) });
    };
    const empezarFila = (acordes) => {
        huellas.current.clear();
        setFila({ acordes, i: 0 });
        setPideFila(false);
        setOtro('');
        caja.current?.focus({ preventScroll: true });
    };
    /** Pone en ese sitio el que toca de la fila, y pasa al siguiente. */
    const ponerDeFila = (donde, i = fila?.i ?? 0) => {
        if (!fila)
            return;
        const f = saltarA(fila, i);
        const sigue = avanzar(f);
        // Al final del verso pueden ir varios seguidos.
        setApunta(null);
        const alFinal = vez !== null && donde.pos === leerLinea(lineas[donde.linea]).letras.length;
        poner(tocaAhora(f), alFinal ? { ...donde, acorde: null } : donde);
        if (vez !== null && i === fila.acordes.length - 1) {
            setFila(null);
            setVez(null);
            avisar('Todos los acordes recolocados.');
            return;
        }
        huellas.current.set(mesa.texto, sigue.i);
        setFila(sigue);
    };
    const soltarFila = () => {
        const quedan = fila && vez !== null ? fila.acordes.length - fila.i : 0;
        if (quedan) {
            const [n, abierta] = [vez ?? 0, mesa.apertura];
            avisar(quedan === 1 ? 'Quedaba un acorde por poner.' : `Quedaban ${quedan} acordes por poner.`, { titulo: 'Dejarlos como estaban', hacer: () => { if (mesa.apertura === abierta)
                    mesa.volverA(n); } });
        }
        setFila(null);
        setVez(null);
        caja.current?.focus({ preventScroll: true });
    };
    /** Con mucho lío es más rápido quitarlos y volver a ponerlos, clic a clic y en su orden. */
    const recolocar = () => {
        if (!bloque)
            return;
        const versos = lineas.slice(bloque.desde, bloque.hasta + 1).filter((_, k) => tipos[bloque.desde + k].tipo === 'letra');
        const suyos = acordesDe(versos);
        if (!suyos.length)
            return avisar('Ahí no hay acordes.');
        const pasos = mesa.pasos;
        mesa.cambiar(cambiarVersos(texto, bloque.desde, bloque.hasta, quitarTodos));
        setSitio({ linea: tipos.findIndex((t, i) => i >= bloque.desde && t.tipo === 'letra'), pos: 0, acorde: null });
        setRango(null);
        empezarFila(suyos);
        setVez(pasos);
    };
    const correr = (dir) => bloque && mesa.cambiar(cambiarVersos(texto, bloque.desde, bloque.hasta, (l) => correrAcordes(l, dir)));
    const quitar = () => {
        if (elegido?.acorde == null)
            return;
        mesa.cambiarLinea(elegido.linea, quitarAcorde(lineas[elegido.linea], elegido.acorde));
        elegir({ ...elegido, acorde: null });
    };
    /** Entre paréntesis o sin ellos: un acorde de paso. */
    const paso = () => {
        if (nombreElegido && !esNota(nombreElegido))
            poner(alternarPaso(nombreElegido));
    };
    const llevar = (de, a) => {
        const raw = lineas[de.linea];
        const l = leerLinea(raw);
        const nombre = l.acordes[de.i].nombre;
        if (de.linea === a.linea) {
            const cambios = moverAcorde(raw, de.i, a.pos);
            if (!cambios.length)
                return;
            mesa.cambiarLinea(de.linea, cambios);
            const mio = cambios.find((c) => c.insert);
            const at = (mio?.from ?? 0) - (l.acordes[de.i].from < (mio?.from ?? 0) ? nombre.length + 2 : 0);
            const i = leerLinea(mesa.state.doc.line(a.linea + 1).text).acordes.findIndex((x) => x.from === at);
            elegir({ linea: a.linea, pos: a.pos, acorde: i < 0 ? null : i });
            return;
        }
        const at = inicios(lineas);
        const quita = quitarAcorde(raw, de.i).map((c) => ({ ...c, from: c.from + at[de.linea], to: c.to + at[de.linea] }));
        const pon = ponerAcorde(lineas[a.linea], a.pos, nombre);
        mesa.cambiar([...quita, ...pon.map((c) => ({ ...c, from: c.from + at[a.linea], to: c.to + at[a.linea] }))]);
        const i = leerLinea(mesa.state.doc.line(a.linea + 1).text).acordes.findIndex((x) => x.from === pon[0].from);
        elegir({ linea: a.linea, pos: a.pos, acorde: i < 0 ? null : i });
    };
    const empujar = (dir, letraALetra) => {
        if (!elegido)
            return;
        const l = leerLinea(lineas[elegido.linea]);
        const sitios = letraALetra ? Array.from({ length: l.letras.length + 1 }, (_, i) => i) : paradas(l);
        const pos = dir > 0 ? sitios.find((p) => p > elegido.pos) : sitios.findLast((p) => p < elegido.pos);
        if (pos === undefined)
            return;
        if (elegido.acorde !== null)
            llevar({ linea: elegido.linea, i: elegido.acorde }, { linea: elegido.linea, pos });
        else
            elegir({ linea: elegido.linea, pos, acorde: null });
    };
    // ── Arrastrar ──
    const buscarDestino = (x, y, tactil, exacto) => {
        const c = caja.current;
        if (!c)
            return null;
        // La pastilla va encima del dedo; con ratón, la letra queda debajo.
        const py = tactil ? y - 34 : y + 16;
        const marco = c.getBoundingClientRect();
        if (py < marco.top - 30 || py > marco.bottom + 30)
            return null;
        let mejor = null;
        let d = Infinity;
        for (const fila of c.querySelectorAll('[data-verso]')) {
            const f = fila.getBoundingClientRect();
            if (py < f.top - 24 || py > f.bottom + 24)
                continue;
            const n = Number(fila.dataset.verso);
            const vale = exacto ? null : new Set(paradas(leerLinea(lineas[n])));
            for (const s of fila.querySelectorAll('[data-p]')) {
                const p = Number(s.dataset.p);
                if (vale && !vale.has(p))
                    continue;
                const r = s.getBoundingClientRect();
                const dist = Math.abs(r.left - x) + Math.abs((r.top + r.bottom) / 2 - py) * 3;
                if (dist < d) {
                    d = dist;
                    mejor = { linea: n, pos: p };
                }
            }
        }
        return d < 220 ? mejor : null;
    };
    const bajar = (e) => {
        if (e.button !== 0)
            return;
        const p = e.target.closest('[data-acorde],[data-paleta]');
        movido.current = false;
        const asa = e.pointerType === 'mouse' ? e.target.closest('.asa')?.closest('[data-fila]') : null;
        if (asa && !e.shiftKey)
            barrido.current = Number(asa.dataset.fila);
        if (!p)
            return;
        const de = p.dataset.acorde === undefined ? null : { linea: Number(p.dataset.linea), i: Number(p.dataset.acorde) };
        const nombre = de ? leerLinea(lineas[de.linea]).acordes[de.i].nombre : (p.dataset.paleta ?? '');
        pulsado.current = { x: e.clientX, y: e.clientY, nombre, de, id: e.pointerId };
    };
    const refArr = useRef(null);
    refArr.current = arrastre;
    const llevarRef = useRef(llevar);
    llevarRef.current = llevar;
    const ponerRef = useRef(poner);
    ponerRef.current = poner;
    const buscarRef = useRef(buscarDestino);
    buscarRef.current = buscarDestino;
    useEffect(() => {
        let correr = 0;
        let ultimo = null;
        const sigue = (e) => {
            const p = pulsado.current;
            if (!p)
                return;
            const tactil = e.pointerType !== 'mouse';
            setArrastre({ nombre: p.nombre, de: p.de, x: e.clientX, y: e.clientY, tactil, destino: buscarRef.current(e.clientX, e.clientY, tactil, e.altKey) });
        };
        const borde = () => {
            const c = caja.current;
            if (c && ultimo && refArr.current) {
                const r = c.getBoundingClientRect();
                const v = ultimo.clientY < r.top + 50 ? -9 : ultimo.clientY > r.bottom - 50 ? 9 : 0;
                if (v) {
                    c.scrollTop += v;
                    sigue(ultimo);
                }
            }
            correr = requestAnimationFrame(borde);
        };
        const mover = (e) => {
            if (barrido.current !== null) {
                const c = caja.current?.getBoundingClientRect();
                const f = c && document.elementFromPoint(c.left + 40, Math.max(c.top + 2, Math.min(c.bottom - 2, e.clientY)))?.closest('[data-fila]');
                const n = f ? Number(f.dataset.fila) : barrido.current;
                if (n === barrido.current && !movido.current)
                    return;
                movido.current = true;
                ancla.current = barrido.current;
                setSitio(null);
                setRango({ desde: Math.min(n, ancla.current), hasta: Math.max(n, ancla.current) });
                f?.scrollIntoView({ block: 'nearest' });
                return;
            }
            const p = pulsado.current;
            if (!p || p.id !== e.pointerId)
                return;
            if (!movido.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6)
                return;
            if (!movido.current) {
                movido.current = true;
                correr = requestAnimationFrame(borde);
            }
            e.preventDefault();
            ultimo = e;
            sigue(e);
        };
        const fin = (soltar) => {
            cancelAnimationFrame(correr);
            ultimo = null;
            const a = refArr.current;
            pulsado.current = null;
            setArrastre(null);
            if (!soltar || !a?.destino)
                return;
            if (a.de)
                llevarRef.current(a.de, a.destino);
            else
                ponerRef.current(a.nombre, { ...a.destino, acorde: null });
        };
        const arriba = (e) => {
            if (barrido.current !== null && movido.current)
                caja.current?.focus({ preventScroll: true });
            barrido.current = null;
            if (pulsado.current?.id === e.pointerId)
                fin(true);
        };
        const nada = () => pulsado.current && fin(false);
        const tecla = (e) => e.key === 'Escape' && refArr.current && fin(false);
        window.addEventListener('pointermove', mover, { passive: false });
        window.addEventListener('pointerup', arriba);
        window.addEventListener('pointercancel', nada);
        window.addEventListener('keydown', tecla);
        return () => {
            cancelAnimationFrame(correr);
            window.removeEventListener('pointermove', mover);
            window.removeEventListener('pointerup', arriba);
            window.removeEventListener('pointercancel', nada);
            window.removeEventListener('keydown', tecla);
        };
    }, []);
    // ── Tocar ──
    /** La sílaba que hay bajo el ratón. Con Alt, la letra justa. */
    const sitioDe = (e) => {
        const t = e.target;
        const verso = t.closest('[data-verso]');
        if (!verso)
            return null;
        const linea = Number(verso.dataset.verso);
        const l = leerLinea(mesa.state.doc.line(linea + 1).text);
        const letra = t.closest('[data-p]');
        let pos = l.letras.length;
        if (letra)
            pos = Number(letra.dataset.p);
        else {
            // Encima de la letra, donde van los acordes, también vale.
            const cerca = buscarDestino(e.clientX, e.clientY, false, true);
            if (cerca?.linea === linea)
                pos = cerca.pos;
        }
        if (!e.altKey)
            pos = paradas(l).findLast((p) => p <= pos) ?? 0;
        const i = l.acordes.findIndex((a) => a.pos === pos);
        return { linea, pos, acorde: i < 0 ? null : i };
    };
    const tocar = (e) => {
        if (movido.current)
            return;
        callar();
        const t = e.target;
        const verso = t.closest('[data-verso]');
        if (e.shiftKey && verso && (bloque || elegido)) {
            if (!bloque)
                ancla.current = elegido?.linea ?? 0;
            return marcarHasta(Number(verso.dataset.verso));
        }
        // Lo que se estaba tecleando se pone antes de irse a otro sitio.
        if (escribe && elegido) {
            poner(aIngles(otro));
            setOtro('');
        }
        const pas = t.closest('[data-acorde]');
        if (pas) {
            const n = Number(pas.dataset.linea);
            const a = leerLinea(lineas[n]).acordes[Number(pas.dataset.acorde)];
            // Si se acaba de poner uno delante, su número ha cambiado.
            const ahora = leerLinea(mesa.state.doc.line(n + 1).text).acordes;
            const i = ahora[Number(pas.dataset.acorde)]?.pos === a.pos ? Number(pas.dataset.acorde) : ahora.findIndex((x) => x.pos === a.pos);
            if (suenan)
                sonarAcorde(a.nombre, cejilla);
            elegir({ linea: n, pos: a.pos, acorde: i });
            if (e.detail === 2)
                reescribir(a.nombre);
            return;
        }
        // Si la sílaba ya tiene acorde, se elige: ponerle otro es cambiarlo.
        const s = sitioDe(e);
        if (!s)
            return;
        if (fila) {
            if (e.detail < 2)
                ponerDeFila(s);
            return;
        }
        elegir(s);
        if (e.detail === 2 && t.closest('[data-p]'))
            editarLetra(s.linea, s.pos);
    };
    /** El acorde elegido, al campo, para cambiarlo entero o solo un trozo. */
    const reescribir = (nombre) => {
        flushSync(() => setOtro(mostrar(nombre, notacion)));
        campoOtro.current?.select();
    };
    /** Con la fila puesta, el acorde que viene se asoma donde caería. */
    const apuntar = (e) => {
        if (!fila || arrastre || e.pointerType !== 'mouse')
            return;
        const en = e.target.closest('[data-acorde]') ? null : sitioDe(e);
        // Encima del que se acaba de poner no se asoma el siguiente: lo taparía.
        const s = en && en.linea === elegido?.linea && en.pos === elegido.pos && elegido.acorde !== null ? null : en;
        if (s?.linea !== apunta?.linea || s?.pos !== apunta?.pos)
            setApunta(s && { linea: s.linea, pos: s.pos });
    };
    // ── Teclado ──
    const teclas = (e) => {
        if (editando !== null || libre || e.target.closest('input,button,select'))
            return;
        const letras = tipos.flatMap((t, i) => (t.tipo === 'letra' ? [i] : []));
        if (!letras.length)
            return;
        const s = elegido ?? { linea: letras[0], pos: 0, acorde: null };
        const mod = e.metaKey || e.ctrlKey;
        const hecho = () => e.preventDefault();
        // Con la grabación abierta al lado, el espacio es suyo.
        if (e.key === ' ' && !mod && (toca || !grabacion.lista)) {
            hecho();
            oir();
            return;
        }
        if (toca && e.key.length > 0 && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
            callar();
            if (e.key === 'Escape')
                return;
        }
        const r = bloque ?? (elegido ? { desde: elegido.linea, hasta: elegido.linea } : null);
        if (mod) {
            if (r && e.key.toLowerCase() === 'd') {
                hecho();
                mesa.cambiar(duplicar(texto, r));
            }
            else if (e.key.toLowerCase() === 'a') {
                hecho();
                ancla.current = primera;
                setSitio(null);
                setRango({ desde: primera, hasta: ultima });
            }
            else if (r && e.key === 'Enter') {
                hecho();
                anadir('blanco');
            }
            return;
        }
        if (e.altKey && r && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            hecho();
            mover(r, e.key === 'ArrowUp' ? -1 : 1);
            return;
        }
        if (bloque && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            hecho();
            correr(e.key === 'ArrowRight' ? 1 : -1);
            return;
        }
        if (e.shiftKey && r && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            hecho();
            if (!bloque)
                ancla.current = r.desde;
            const dir = e.key === 'ArrowDown' ? 1 : -1;
            let n = (bloque ? (ancla.current === r.desde ? r.hasta : r.desde) : r.desde) + dir;
            while (tipos[n]?.tipo === 'cierra' && n < ultima)
                n += dir;
            if (n >= primera && n <= ultima)
                marcarHasta(n);
            return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            hecho();
            const dir = e.key === 'ArrowRight' ? 1 : -1;
            if (e.altKey) {
                empujar(dir, e.shiftKey);
                return;
            }
            const l = leerLinea(lineas[s.linea]);
            const sitios = paradas(l);
            const pos = !elegido ? 0 : dir > 0 ? sitios.find((p) => p > s.pos) : sitios.findLast((p) => p < s.pos);
            if (pos === undefined) {
                const otra = letras[letras.indexOf(s.linea) + dir];
                if (otra === undefined)
                    return;
                const lo = leerLinea(lineas[otra]);
                const p = dir > 0 ? 0 : lo.letras.length;
                const i = lo.acordes.findIndex((a) => a.pos === p);
                elegir({ linea: otra, pos: p, acorde: i < 0 ? null : i });
            }
            else {
                const i = l.acordes.findIndex((a) => a.pos === pos);
                elegir({ linea: s.linea, pos, acorde: i < 0 ? null : i });
            }
        }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            hecho();
            const otra = letras[letras.indexOf(s.linea) + (e.key === 'ArrowDown' ? 1 : -1)];
            if (otra === undefined)
                return;
            const l = leerLinea(lineas[otra]);
            const pos = paradas(l).findLast((p) => p <= s.pos) ?? 0;
            const i = l.acordes.findIndex((a) => a.pos === pos);
            elegir({ linea: otra, pos, acorde: i < 0 ? null : i });
            caja.current?.querySelector(`[data-fila="${otra}"]`)?.scrollIntoView({ block: 'nearest' });
        }
        else if (e.key === 'Delete' || e.key === 'Backspace') {
            hecho();
            if (bloque)
                borrarMarcado();
            else
                quitar();
        }
        else if ((e.key === '(' || e.key === ')') && elegido?.acorde != null) {
            hecho();
            paso();
        }
        else if (e.key === 'Escape') {
            if (fila)
                soltarFila();
            else
                elegir(null);
        }
        else if (e.key === 'Enter' && elegido) {
            hecho();
            if (fila)
                ponerDeFila(elegido);
            else if (elegido.acorde !== null) {
                reescribir(leerLinea(lineas[elegido.linea]).acordes[elegido.acorde].nombre);
            }
            else
                editarLetra(elegido.linea, elegido.pos);
        }
        else if (/^[1-9]$/.test(e.key) && elegido) {
            const k = Number(e.key) - 1;
            if (!(fila?.acordes ?? paleta)[k])
                return;
            hecho();
            if (fila)
                ponerDeFila(elegido, k);
            else
                poner(paleta[k]);
        }
        else if (/^[a-gA-GlmrsLMRS]$/.test(e.key) && elegido) {
            // Empezar a escribir un acorde: C, G7… o Do, Sol7…
            hecho();
            // Al momento, sin esperar al siguiente dibujo: quien escribe rápido no pierde letras.
            flushSync(() => setOtro(e.key.toUpperCase()));
            campoOtro.current?.focus();
            campoOtro.current?.setSelectionRange(1, 1);
        }
    };
    // ── Líneas ──
    const marcarLinea = (i) => {
        callar();
        setSitio(null);
        mesa.irA(i, 'acordes');
        if (!bloque)
            ancla.current = i;
        caja.current?.focus({ preventScroll: true });
        setRango((r) => {
            if (!r)
                return { desde: i, hasta: i };
            if (r.desde === i && r.hasta === i)
                return null;
            return i < r.desde ? { desde: i, hasta: r.hasta } : { desde: r.desde, hasta: i };
        });
    };
    const marcarHasta = (i) => {
        setSitio(null);
        setRango({ desde: Math.min(i, ancla.current), hasta: Math.max(i, ancla.current) });
        mesa.irA(i, 'acordes');
        caja.current?.focus({ preventScroll: true });
        caja.current?.querySelector(`[data-fila="${i}"]`)?.scrollIntoView({ block: 'nearest' });
    };
    const marcarBloque = (i) => {
        const r = bloqueDe(tipos, i);
        ancla.current = r.desde;
        setSitio(null);
        setRango(r);
        mesa.irA(r.desde, 'acordes');
        caja.current?.focus({ preventScroll: true });
    };
    const borrarMarcado = () => {
        if (!bloque)
            return;
        mesa.cambiar(borrarBloque(texto, bloque));
        setRango(null);
    };
    const mover = (r, dir) => {
        const m = moverBloque(texto, r, dir);
        if (!m)
            return;
        mesa.cambiar(m.cambios);
        setSitio(null);
        setRango(m.rango);
        requestAnimationFrame(() => caja.current?.querySelector(`[data-fila="${dir < 0 ? m.rango.desde : m.rango.hasta}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    };
    /** Lo que se copia: lo marcado, el acorde elegido o el verso en el que se está. */
    const paraCopiar = () => {
        if (bloque) {
            const t = lineas.slice(bloque.desde, bloque.hasta + 1).join('\n');
            entero = esBloqueEntero(tipos, bloque) ? t : '';
            return { texto: t, dice: 'Líneas copiadas, con sus acordes.' };
        }
        if (!elegido)
            return null;
        if (nombreElegido)
            return { texto: `[${nombreElegido}]`, dice: `${mostrar(nombreElegido, notacion)} copiado. Elige otra sílaba y pega.` };
        return { texto: lineas[elegido.linea], dice: 'Verso copiado, con sus acordes.' };
    };
    const seccion = bloque ? (seccionDe(tipos, bloque.desde) ?? seccionDe(tipos, bloque.hasta)) : null;
    const queSeccion = seccion && tipos[seccion.desde].tipo === 'abre' ? tipos[seccion.desde].seccion : null;
    const seccionar = (que) => {
        if (!bloque)
            return;
        mesa.cambiar(marcarSeccion(texto, bloque, queSeccion === que ? null : que));
        setRango(null);
    };
    const pegarArmonia = (de = copiado?.lineas, a = bloque) => {
        if (!a || !de)
            return;
        // El origen puede haberse movido: se compara contra lo que se copió.
        const junto = `${texto}\n${de.join('\n')}`;
        const r = armonizar(junto, { desde: lineas.length, hasta: lineas.length + de.length - 1 }, a);
        mesa.cambiar(r.cambios);
        const nuevas = mesa.texto.split('\n');
        setDudosas(new Set(r.dudosas.map((i) => nuevas[i])));
        avisar(r.dudosas.length ? `Acordes puestos. ${r.dudosas.length === 1 ? 'Un verso no cuadra' : `${r.dudosas.length} versos no cuadran`} en sílabas: míralo donde está marcado.` : 'Acordes puestos.');
        setRango(null);
    };
    /** Estrofas sin ningún acorde a las que otra de arriba les puede dejar los suyos. */
    const sinAcordes = useMemo(() => {
        const out = new Map();
        if (!/\[[^\]*]/.test(texto))
            return out;
        for (const b of bloques(tipos)) {
            const suyas = lineas.slice(b.desde, b.hasta + 1);
            if (suyas.some((l, k) => tipos[b.desde + k].tipo === 'letra' && l.includes('[')))
                continue;
            const m = modeloDe(texto, b);
            const primera = tipos.findIndex((t, i) => i >= b.desde && t.tipo === 'letra');
            if (m)
                out.set(primera, lineas.slice(m.desde, m.hasta + 1).filter((_, k) => tipos[m.desde + k].tipo === 'letra'));
        }
        return out;
    }, [texto, tipos, lineas]);
    const modelo = useMemo(() => (bloque ? modeloDe(texto, bloque) : null), [bloque, texto]);
    /** Debajo de lo marcado o de donde se está; nunca dentro de una partitura ni en medio de la cabecera. */
    const sitioNuevo = () => {
        let tras = Math.min(bloque?.hasta ?? elegido?.linea ?? activa, tipos.length - 1);
        // Sin haber tocado la letra se está en la cabecera: va al final de la canción.
        if (tipos.slice(0, tras + 1).every((t) => t.tipo === 'dato' || t.tipo === 'blanco')) {
            tras = tipos.length - 1;
            while (tras > 0 && tipos[tras].tipo === 'blanco')
                tras--;
        }
        while (tras < tipos.length - 1 && ['verbatim', 'partitura', 'dato'].includes(tipos[tras].tipo) && ['verbatim', 'dato'].includes(tipos[tras + 1].tipo))
            tras++;
        return tras;
    };
    const meter = (nuevas, marca = false) => {
        const tras = sitioNuevo();
        mesa.cambiar(insertarTras(texto, tras, nuevas));
        setSitio(null);
        setRango(marca ? { desde: tras + 1, hasta: tras + nuevas.length } : null);
        mesa.irA(tras + nuevas.length, 'acordes');
        requestAnimationFrame(() => caja.current?.querySelector(`[data-fila="${tras + 1}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
        return tras + 1;
    };
    const anadir = (que) => {
        const nuevas = { verso: [NUEVO], blanco: [''], arreglo: ['{arr: }'], rotulo: ['{c: }'], repetir: ['', '{chorus}'] }[que];
        const i = meter(nuevas);
        if (que === 'verso')
            editarLetra(i, 'todo');
        else if (que === 'arreglo' || que === 'rotulo')
            setEditando(i);
    };
    const pegar = (pegado) => {
        const t = pegado.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
        if (!t)
            return;
        // Un acorde suelto va a la sílaba elegida.
        const uno = /^\[([^\]\n]+)\]$/.exec(t);
        if (uno && elegido)
            return poner(ponerBien(uno[1]));
        const { cambios, rango: r } = pegarTras(texto, sitioNuevo(), ponerBienTexto(t).split('\n').map((l) => l.trimEnd()), t === entero.trim());
        if (r.hasta < r.desde)
            return;
        mesa.cambiar(cambios);
        ancla.current = r.desde;
        setSitio(null);
        setRango(r);
        mesa.irA(r.hasta, 'acordes');
        caja.current?.focus({ preventScroll: true });
        requestAnimationFrame(() => caja.current?.querySelector(`[data-fila="${r.desde}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
        const n = r.hasta - r.desde + 1;
        avisar(n === 1 ? 'Un verso pegado.' : `${n} líneas pegadas y marcadas.`);
    };
    const leerPortapapeles = () => navigator.clipboard.readText().then(pegar, () => avisar('El navegador no deja leer lo copiado. Toca la letra y pega con el teclado.', undefined, true));
    const editarLetra = (i, donde = null) => {
        // Un emoji ocupa dos: el cursor del campo va por unidades, no por letras.
        const pos = typeof donde === 'number' ? leerLinea(mesa.state.doc.line(i + 1).text).letras.slice(0, donde).reduce((n, x) => n + x.ch.length, 0) : donde;
        setCursorCampo(pos);
        setVueltaCampo((n) => n + 1);
        setEditando(i);
        mesa.irA(i, 'acordes');
    };
    const cambiarEntera = (i, cuantas, nuevas) => {
        const from = inicios(lineas)[i];
        mesa.cambiar([{ from, to: from + lineas.slice(i, i + cuantas).join('\n').length, insert: nuevas.join('\n') }]);
    };
    /** Partir el verso, juntarlo con el de al lado o pasarlo a texto, con lo que lleve escrito. */
    const ordenarCampo = (que) => {
        const c = campo.current;
        const i = editando;
        if (!c || i === null)
            return false;
        const { valor, desde } = c.leer();
        const raw = aplicar(lineas[i], cambiarLetra(lineas[i], valor));
        const pos = Array.from(valor.slice(0, desde)).length;
        if (que === 'partir') {
            if (!valor.slice(0, desde).trim() || !valor.slice(desde).trim()) {
                avisar('Pon antes el cursor donde quieres partir el verso.');
                return false;
            }
            c.soltar();
            cambiarEntera(i, 1, partirVerso(raw, pos));
            editarLetra(i + 1, 0);
            return true;
        }
        if (que === 'acordes') {
            c.soltar();
            if (raw !== lineas[i])
                cambiarEntera(i, 1, [raw]);
            setEditando(null);
            setLibre({ desde: i, hasta: i });
            return true;
        }
        const a = que === 'antes' ? i - 1 : i;
        if (tipos[a]?.tipo !== 'letra' || tipos[a + 1]?.tipo !== 'letra')
            return false;
        const [x, y] = que === 'antes' ? [lineas[a], raw] : [raw, lineas[a + 1]];
        c.soltar();
        cambiarEntera(a, 2, [juntarVersos(x, y)]);
        editarLetra(a, leerLinea(x.trimEnd()).letras.length);
        return true;
    };
    const pegarEnCampo = (i, { valor, desde, hasta }, t) => {
        campo.current?.soltar();
        const nuevas = pegarEnVerso(lineas[i], valor, desde, hasta, t);
        cambiarEntera(i, 1, nuevas);
        setEditando(null);
        ancla.current = i;
        if (nuevas.length > 1)
            setRango({ desde: i, hasta: i + nuevas.length - 1 });
        else
            setSitio({ linea: i, pos: 0, acorde: null });
        caja.current?.focus({ preventScroll: true });
    };
    const guardarCampo = (i, v, sigue, donde) => {
        setEditando(null);
        const t = tipos[i];
        if (t.tipo === 'letra' && lineas[i] === NUEVO && (v === null || !v.trim())) {
            mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i }));
            caja.current?.focus({ preventScroll: true });
            return;
        }
        if (v !== null) {
            // Sin letra: si tenía acordes se quedan ellos solos, y si no, se va el verso.
            if (t.tipo === 'letra' && (v.trim() || lineas[i].includes('[')))
                mesa.cambiarLinea(i, cambiarLetra(lineas[i], v.trim() ? v : ''));
            else if (!v.trim())
                mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i }));
            else
                mesa.cambiarLinea(i, cambiarValor(lineas[i], v));
        }
        else if ((t.tipo === 'arreglo' || t.tipo === 'rotulo') && !t.texto)
            mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i }));
        if (sigue) {
            const letras = tipos.flatMap((x, k) => (x.tipo === 'letra' ? [k] : []));
            const otra = letras[letras.indexOf(i) + sigue];
            if (otra !== undefined) {
                editarLetra(otra, donde === undefined ? null : Math.min(donde, leerLinea(mesa.state.doc.line(otra + 1).text).letras.length));
            }
        }
        else
            caja.current?.focus({ preventScroll: true });
    };
    const pintar = (t, i) => {
        const enEdicion = editando === i;
        switch (t.tipo) {
            case 'letra':
                if (enEdicion)
                    return _jsx(CampoLetra, { valor: textoDe(leerLinea(lineas[i])), cursor: cursorCampo, manejo: campo, alSalir: (v, s, c) => guardarCampo(i, v, s, c), ordenar: ordenarCampo, alPegar: (c, x) => pegarEnCampo(i, c, x) }, vueltaCampo);
                return (_jsxs("div", { "data-verso": i, className: sinAcordes.has(i) ? 'caja-verso con-oferta' : 'caja-verso', children: [sinAcordes.has(i) && _jsxs("button", { type: "button", className: "oferta", onClick: (e) => {
                                e.stopPropagation();
                                pegarArmonia(sinAcordes.get(i), bloqueDe(tipos, i));
                            }, children: [_jsx(WandSparkles, { size: 15 }), "Ponerle los acordes de arriba"] }), _jsx(Verso, { raw: lineas[i], n: i, notacion: notacion, elegido: elegido?.linea === i ? elegido.acorde : null, cursor: elegido?.linea === i && elegido.acorde === null ? elegido.pos : null, destino: arrastre?.destino?.linea === i ? arrastre.destino.pos : apunta?.linea === i ? apunta.pos : escribe && elegido?.linea === i && elegido.acorde === null ? elegido.pos : null, asoma: fila && !arrastre && apunta?.linea === i ? mostrar(tocaAhora(fila), notacion) : elegido?.linea === i && elegido.acorde === null ? escribe : undefined, escribe: elegido?.linea === i ? escribe : undefined, levantado: arrastre?.de?.linea === i ? arrastre.de.i : null })] }));
            case 'blanco':
                return _jsx("div", { className: "blanco" });
            case 'abre':
                return _jsx("div", { className: "cabeza-seccion", title: "Marcar entero", onClick: () => marcarBloque(i), children: t.etiqueta || ROTULO[t.seccion] });
            case 'cierra':
                return null;
            case 'repite':
                return _jsxs("div", { className: "repite", children: ["Se repite el ", (t.etiqueta || 'estribillo').toLowerCase()] });
            case 'rotulo':
            case 'arreglo':
                if (enEdicion && t.tipo === 'arreglo')
                    return _jsx(CampoArreglo, { valor: t.texto, alSalir: (v, s) => guardarCampo(i, v, s) });
                if (enEdicion)
                    return _jsx(CampoSuelto, { valor: t.texto, clase: "campo-suelto", alSalir: (v, s) => guardarCampo(i, v, s) });
                return _jsx("button", { type: "button", className: t.tipo, onClick: () => { mesa.irA(i, 'acordes'); setEditando(i); }, children: t.texto || 'Sin texto' });
            case 'partitura': {
                const cual = tipos.slice(0, i).filter((x) => x.tipo === 'partitura').length;
                return _jsxs("button", { type: "button", className: "partitura", onClick: () => setPartitura({ cual, linea: i }), children: [_jsx(Music, { size: 16 }), t.titulo] });
            }
            case 'deducido':
                return _jsxs("div", { className: "deducido", children: [_jsxs("span", { children: ["Acordes deducidos", t.de && ` de ${t.de}`] }), _jsx("button", { type: "button", onClick: () => mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i })), children: "Est\u00E1n bien" })] });
            default:
                return null;
        }
    };
    const paleta = useMemo(() => {
        const usados = acordesUsados(texto);
        return [...usados, ...acordesDelTono(dato(texto, 'key')).filter((a) => !usados.includes(a))].slice(0, 16);
    }, [texto]);
    // Al empezar a editar, que se vea la línea.
    useLayoutEffect(() => {
        if (editando !== null)
            caja.current?.querySelector(`[data-fila="${editando}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [editando]);
    let enSeccion = '';
    return (_jsxs("div", { className: "acordes", onPointerDown: bajar, children: [_jsxs("div", { className: "letra", ref: caja, tabIndex: 0, role: "application", "aria-label": "Acordes sobre la letra", onKeyDown: teclas, onClick: tocar, onPointerMove: fila ? apuntar : undefined, onPointerLeave: fila ? () => setApunta(null) : undefined, onPaste: (e) => {
                    if (e.target.closest('input,textarea'))
                        return;
                    e.preventDefault();
                    pegar(e.clipboardData.getData('text/plain'));
                }, onCopy: (e) => {
                    const c = e.target.closest('input,textarea') ? null : paraCopiar();
                    if (!c)
                        return;
                    e.preventDefault();
                    e.clipboardData.setData('text/plain', c.texto);
                    avisar(c.dice);
                }, onCut: (e) => {
                    const c = e.target.closest('input,textarea') ? null : paraCopiar();
                    if (!c)
                        return;
                    e.preventDefault();
                    e.clipboardData.setData('text/plain', c.texto);
                    if (bloque)
                        borrarMarcado();
                    else if (nombreElegido)
                        quitar();
                    else if (elegido)
                        mesa.cambiar(borrarLineas(texto, { desde: elegido.linea, hasta: elegido.linea }));
                    avisar('Cortado. Elige dónde va y pega.');
                }, children: [tipos.map((t, i) => {
                        if (t.tipo === 'abre')
                            enSeccion = t.seccion;
                        const enLibre = libre && i >= libre.desde && i <= libre.hasta;
                        const contenido = !enLibre ? pintar(t, i) : i === libre.desde ? _jsx(CampoLibre, { rango: libre, notacion: notacion, manejo: campoLibre, cerrar: () => { setLibre(null); caja.current?.focus({ preventScroll: true }); } }) : null;
                        const clase = ['fila', enSeccion && `en-${enSeccion}`, bloque && i >= bloque.desde && i <= bloque.hasta && 'marcada', i === activa && quien !== '' && 'activa', t.tipo === 'letra' && dudosas.has(lineas[i]) && 'dudosa'];
                        if (t.tipo === 'cierra')
                            enSeccion = '';
                        if (contenido === null || (i < primera && !enLibre))
                            return null;
                        return (_jsxs("div", { className: clase.filter(Boolean).join(' '), "data-fila": i, children: [_jsx("button", { type: "button", className: "asa", "aria-label": `Marcar la línea ${i + 1}`, "aria-pressed": !!bloque && i >= bloque.desde && i <= bloque.hasta, title: "Marcar. Arrastra para marcar varias; doble clic, la estrofa entera", onClick: (e) => {
                                        e.stopPropagation();
                                        if (movido.current)
                                            return;
                                        if (e.shiftKey && (bloque || elegido)) {
                                            if (!bloque)
                                                ancla.current = elegido?.linea ?? i;
                                            marcarHasta(i);
                                        }
                                        else if (e.detail === 2)
                                            marcarBloque(i);
                                        else
                                            marcarLinea(i);
                                    } }), contenido] }, i));
                    }), _jsx("div", { className: "cola" })] }), _jsxs("div", { className: "mandos", onMouseDown: bloque || editando !== null || libre ? (e) => e.preventDefault() : undefined, onKeyDown: (e) => {
                    if (e.key !== 'Escape' || !bloque || e.target instanceof HTMLInputElement)
                        return;
                    setRango(null);
                    caja.current?.focus({ preventScroll: true });
                }, children: [toca ? (_jsxs("div", { className: "fila-mandos", children: [_jsx("button", { type: "button", className: "icono principal", "aria-label": "Parar", title: "Parar (espacio)", onClick: callar, children: _jsx(Square, { size: 15, fill: "currentColor" }) }), _jsx(Pestanas, { nombre: "Velocidad", valor: velocidad, opciones: VELOCIDADES, cambiar: (v) => { setVelocidad(v); toca.ritmo(Number(v)); caja.current?.focus({ preventScroll: true }); } })] })) : libre ? (_jsxs("div", { className: "fila-mandos", children: [_jsxs("button", { type: "button", className: "con-texto", title: "Listo (Ctrl+Intro)", onClick: () => campoLibre.current?.guardar(), children: [_jsx(Check, { size: 17 }), _jsx("span", { children: "Listo" })] }), _jsxs("button", { type: "button", className: "con-texto", title: "Dejarlo como estaba (Esc)", onClick: () => campoLibre.current?.dejar(), children: [_jsx(X, { size: 17 }), _jsx("span", { children: "Dejarlo" })] }), _jsx("span", { className: "nota", children: "Los acordes, entre corchetes. Valen en min\u00FAscula: [em]" })] })) : editando !== null && tipos[editando]?.tipo === 'letra' ? (_jsxs("div", { className: "fila-mandos", children: [_jsxs("button", { type: "button", className: "con-texto", title: "Partir el verso por el cursor (May\u00FAs+Intro)", onClick: () => ordenarCampo('partir'), children: [_jsx(Split, { size: 17 }), _jsx("span", { children: "Partir aqu\u00ED" })] }), _jsxs("button", { type: "button", className: "con-texto", title: "Juntar con el verso siguiente (Supr al final)", disabled: tipos[editando + 1]?.tipo !== 'letra', onClick: () => ordenarCampo('despues'), children: [_jsx(Combine, { size: 17 }), _jsx("span", { children: "Juntar" })] }), _jsxs("button", { type: "button", className: "con-texto", title: "Escribir tambi\u00E9n los acordes", onClick: () => ordenarCampo('acordes'), children: [_jsx(Brackets, { size: 17 }), _jsx("span", { children: "Con acordes" })] })] })) : bloque ? (_jsxs("div", { className: "fila-mandos de-bloque", children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Quitar la marca", onClick: () => setRango(null), children: _jsx(X, { size: 18 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "O\u00EDr lo marcado con guitarra", title: "O\u00EDr lo marcado con guitarra (espacio)", onClick: oir, children: _jsx(Play, { size: 18 }) }), !esBloqueEntero(tipos, bloque) && _jsx("button", { type: "button", onClick: () => marcarBloque(bloque.desde), children: "Bloque entero" }), _jsx("button", { type: "button", "aria-pressed": queSeccion === 'estribillo', onClick: () => seccionar('estribillo'), children: "Estribillo" }), _jsx("button", { type: "button", "aria-pressed": queSeccion === 'puente', onClick: () => seccionar('puente'), children: "Puente" }), _jsx("span", { className: "corte" }), _jsx("button", { type: "button", title: "Cambiar la letra y los acordes como texto", onClick: () => { setLibre(bloque); setRango(null); }, children: "Escribir" }), copiado && _jsxs("button", { type: "button", title: `Los de «${copiado.texto}…»`, onClick: () => pegarArmonia(), children: [_jsx(ClipboardPaste, { size: 16 }), " Poner acordes"] }), _jsx(Menu, { ancho: 340, etiqueta: "Los acordes de lo marcado", boton: _jsxs(_Fragment, { children: ["Acordes", _jsx(ChevronDown, { size: 14 })] }), children: (cerrar) => {
                                    const y = (f) => () => { cerrar(); f(); };
                                    return (_jsxs(_Fragment, { children: [_jsx(Opcion, { icono: _jsx(Shuffle, { size: 17 }), nota: "Se quitan, y cada clic en la letra pone el siguiente", onClick: y(recolocar), children: "Recolocarlos todos" }), _jsx(Opcion, { icono: _jsx(ChevronLeft, { size: 17 }), nota: "Alt + \u2190", onClick: () => correr(-1), children: "Todos una s\u00EDlaba antes" }), _jsx(Opcion, { icono: _jsx(ChevronRight, { size: 17 }), nota: "Alt + \u2192", onClick: () => correr(1), children: "Todos una s\u00EDlaba despu\u00E9s" }), _jsx("hr", {}), modelo && _jsx(Opcion, { icono: _jsx(WandSparkles, { size: 17 }), onClick: y(() => pegarArmonia(lineas.slice(modelo.desde, modelo.hasta + 1).filter((_, k) => tipos[modelo.desde + k].tipo === 'letra'))), children: "Poner los de arriba" }), _jsx(Opcion, { icono: _jsx(Copy, { size: 17 }), nota: "Para ponerlos en otra estrofa u otra canci\u00F3n", onClick: y(() => {
                                                    const l = lineas.slice(bloque.desde, bloque.hasta + 1).filter((_, k) => tipos[bloque.desde + k].tipo === 'letra');
                                                    if (!l.length)
                                                        return avisar('Ahí no hay versos con acordes.');
                                                    guardados = { texto: textoDe(leerLinea(l[0])).trim().slice(0, 24), lineas: l };
                                                    setCopiado(guardados);
                                                    setRango(null);
                                                    avisar('Acordes copiados. Marca otra estrofa, también de otra canción, y pulsa «Poner acordes».');
                                                }), children: "Copiar solo los acordes" }), _jsx("hr", {}), _jsx(Opcion, { icono: _jsx(Trash2, { size: 17 }), peligro: true, onClick: y(() => mesa.cambiar(cambiarVersos(texto, bloque.desde, bloque.hasta, quitarTodos))), children: "Quitarlos todos" })] }));
                                } }), _jsx("span", { className: "corte" }), _jsx("button", { type: "button", className: "icono", "aria-label": "Subir", title: "Subir (Alt+\u2191)", onClick: () => mover(bloque, -1), children: _jsx(ArrowUp, { size: 18 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Bajar", title: "Bajar (Alt+\u2193)", onClick: () => mover(bloque, 1), children: _jsx(ArrowDown, { size: 18 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Duplicar", title: "Duplicar (Ctrl+D)", onClick: () => mesa.cambiar(duplicar(texto, bloque)), children: _jsx(CopyPlus, { size: 18 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Copiar las l\u00EDneas", title: "Copiar las l\u00EDneas (Ctrl+C). Con Ctrl+X se cortan y con Ctrl+V se pegan", onClick: () => { const c = paraCopiar(); if (c)
                                    navigator.clipboard.writeText(c.texto).then(() => avisar(c.dice), () => avisar('El navegador no ha dejado copiar.', undefined, true)); }, children: _jsx(Copy, { size: 18 }) }), _jsx("button", { type: "button", className: "icono peligro", "aria-label": "Borrar l\u00EDneas", onClick: borrarMarcado, children: _jsx(Trash2, { size: 18 }) })] })) : (_jsxs("div", { className: "fila-mandos", children: [_jsx("button", { type: "button", className: "icono", "aria-label": "O\u00EDr los acordes con guitarra", title: "O\u00EDr los acordes con guitarra, desde aqu\u00ED (espacio)", onClick: oir, children: _jsx(Play, { size: 18 }) }), _jsx("span", { className: "corte" }), _jsx("button", { type: "button", className: "icono", "aria-label": "Llevar a la s\u00EDlaba anterior", disabled: !elegido, onClick: () => empujar(-1, false), children: _jsx(ChevronLeft, { size: 20 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Llevar a la s\u00EDlaba siguiente", disabled: !elegido, onClick: () => empujar(1, false), children: _jsx(ChevronRight, { size: 20 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Editar la letra", disabled: !elegido, title: "Editar la letra (doble clic en ella)", onClick: () => elegido && editarLetra(elegido.linea, elegido.pos), children: _jsx(Pencil, { size: 17 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Acorde de paso", "aria-pressed": dePaso(nombreElegido) !== null, title: "Acorde de paso, entre par\u00E9ntesis: tecla (", disabled: !nombreElegido || esNota(nombreElegido), onClick: paso, children: _jsx(Parentheses, { size: 17 }) }), _jsx("button", { type: "button", className: "icono peligro", "aria-label": "Quitar el acorde", disabled: !nombreElegido, onClick: quitar, children: _jsx(Trash2, { size: 17 }) }), _jsx("span", { className: "corte" }), _jsx("form", { className: pideFila || sonVarios(otro) ? 'otro-acorde ancho' : 'otro-acorde', onSubmit: (e) => {
                                    e.preventDefault();
                                    if (sonVarios(otro)) {
                                        const { acordes, raros } = leerFila(otro);
                                        if (raros.length)
                                            return avisar(`«${raros[0]}» no parece un acorde.`);
                                        return empezarFila(acordes);
                                    }
                                    const a = aIngles(otro);
                                    if (!esAcorde(a) && !esNota(a))
                                        return avisar(`«${otro}» no parece un acorde.`);
                                    if (!elegido)
                                        return avisar('Toca antes la sílaba donde va.');
                                    poner(a);
                                    setOtro('');
                                    caja.current?.focus({ preventScroll: true });
                                }, children: _jsx("input", { ref: campoOtro, value: otro, onChange: (e) => setOtro(e.target.value), placeholder: pideFila ? 'SOL RE mim DO' : 'Otro acorde', "aria-label": "Escribir un acorde, o varios seguidos", title: "Un acorde, o varios: \u00ABSol Re Mim Do\u00BB", autoCapitalize: "off", autoCorrect: "off", spellCheck: false, enterKeyHint: "done", onBlur: () => setPideFila(false), onKeyDown: (e) => { if (e.key === 'Escape') {
                                        setOtro('');
                                        caja.current?.focus({ preventScroll: true });
                                    } } }) }), _jsx(Menu, { clase: "con-texto", etiqueta: "A\u00F1adir debajo", boton: _jsxs(_Fragment, { children: [_jsx(Plus, { size: 17 }), _jsx("span", { children: "A\u00F1adir" })] }), children: (cerrar) => {
                                    const y = (f) => () => { cerrar(); f(); };
                                    const es = estribillos(texto);
                                    return (_jsxs(_Fragment, { children: [_jsx(Opcion, { icono: _jsx(Repeat, { size: 17 }), disabled: !es.length, onClick: y(() => anadir('repetir')), children: "Repetir el estribillo" }), es.map((x, k) => _jsx(Opcion, { icono: _jsx(CopyPlus, { size: 17 }), nota: x.empieza, onClick: y(() => { meter(['', ...lineas.slice(x.rango.desde, x.rango.hasta + 1)]); }), children: es.length > 1 ? `Estribillo ${k + 1} entero` : 'El estribillo entero otra vez' }, k)), _jsx(Opcion, { icono: _jsx(ListMusic, { size: 17 }), nota: "Escr\u00EDbelos una vez y cada clic pone el siguiente", onClick: y(() => { flushSync(() => setPideFila(true)); campoOtro.current?.focus(); }), children: "Acordes en fila" }), _jsx("hr", {}), _jsx(Opcion, { icono: _jsx(AlignLeft, { size: 17 }), onClick: y(() => anadir('verso')), children: "Verso" }), _jsx(Opcion, { icono: _jsx(ClipboardPaste, { size: 17 }), nota: "Letra sola o con acordes", onClick: y(leerPortapapeles), children: "Pegar lo copiado" }), _jsx(Opcion, { icono: _jsx(StretchHorizontal, { size: 17 }), onClick: y(() => anadir('blanco')), children: "L\u00EDnea en blanco" }), _jsx("hr", {}), _jsx(Opcion, { icono: _jsx(WandSparkles, { size: 17 }), nota: "\u00ABEntra el coro\u00BB, \u00ABsolo guitarra\u00BB", onClick: y(() => anadir('arreglo')), children: "Arreglo" }), _jsx(Opcion, { icono: _jsx(Captions, { size: 17 }), nota: "\u00ABIntro\u00BB, \u00ABFinal\u00BB", onClick: y(() => anadir('rotulo')), children: "R\u00F3tulo" }), _jsx(Opcion, { icono: _jsx(Music, { size: 17 }), onClick: y(() => setPartitura({ cual: null, linea: sitioNuevo() + 1 })), children: "Partitura" })] }));
                                } })] })), !bloque && editando === null && !libre && fila && (_jsxs("div", { className: "paleta en-fila", ref: tira, role: "group", "aria-label": "Acordes en fila: cada clic en la letra pone el siguiente", children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Dejar la fila", title: "Dejar la fila (Esc)", onClick: soltarFila, children: _jsx(X, { size: 18 }) }), fila.acordes.map((a, k) => (_jsxs("button", { type: "button", "aria-pressed": k === fila.i, title: "Seguir por este", onClick: () => { setFila(saltarA(fila, k)); caja.current?.focus({ preventScroll: true }); }, children: [suenan && k < 9 && _jsx("kbd", { "aria-hidden": "true", children: k + 1 }), mostrar(a, notacion)] }, k)))] })), !bloque && editando === null && !libre && !fila && (_jsx("div", { className: "paleta", role: "group", "aria-label": "Acordes de esta canci\u00F3n", children: paleta.map((a, k) => (_jsxs("button", { type: "button", "data-paleta": a, "aria-pressed": a === nombreElegido, onClick: () => { if (movido.current)
                                return; if (!elegido)
                                return avisar('Toca antes la sílaba donde va, o arrastra el acorde hasta ella.'); poner(a); caja.current?.focus({ preventScroll: true }); }, children: [suenan && k < 9 && _jsx("kbd", { "aria-hidden": "true", children: k + 1 }), mostrar(a, notacion)] }, a))) }))] }), partitura && _jsx(Suspense, { children: _jsx(Partitura, { cual: partitura.cual, linea: partitura.linea, cerrar: () => setPartitura(null) }) }), arrastre && (_jsx("div", { className: `fantasma${arrastre.destino ? '' : ' sin-sitio'}`, style: { transform: `translate(${arrastre.x}px, ${arrastre.y - (arrastre.tactil ? 62 : 14)}px) translateX(-50%)` }, children: mostrar(arrastre.nombre, notacion) }))] }));
}
