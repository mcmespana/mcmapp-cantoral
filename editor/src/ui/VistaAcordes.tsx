/**
 * Los acordes sobre la letra. Se arrastran, se tocan o se llevan con el
 * teclado; todo acaba siendo un cambio mínimo en el ChordPro.
 */
import { AlignLeft, ArrowDown, ArrowUp, Captions, ChevronLeft, ChevronRight, ClipboardPaste, Copy, CopyPlus, ListMusic, Music, Parentheses, Pencil, Play, Plus, Repeat, Square, StretchHorizontal, Trash2, WandSparkles, X } from 'lucide-react';
import { lazy, memo, Suspense, type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { mesa, useMesa } from '../estado';
import { acordesDelTono, aIngles, alternarPaso, dePaso, esAcorde, esNota, mostrar, type Notacion } from '../motor/acordes';
import {
  acordesUsados, armonizar, bloqueDe, bloques, borrarLineas, cambiarValor, clasificar, dato, duplicar, estribillos, inicios, insertarTras, marcarSeccion, modeloDe, moverLineas,
  type Rango, seccionDe, type TipoLinea,
} from '../motor/cancion';
import { avanzar, type Fila, leerFila, saltarA, sonVarios, tocaAhora } from '../motor/fila';
import { leerPapel, MUSICOS, PAPELES, ponerMusico, ponerPapel } from '../motor/arreglos';
import { cambiarAcorde, cambiarLetra, type Letra, leerLinea, type Linea, moverAcorde, paradas, ponerAcorde, quitarAcorde, textoDe } from '../motor/linea';
import { desdeAqui, guion } from '../motor/guitarra';
import { avisar, useAjuste } from '../navegar';
import { sonarAcorde, type Tocando, tocarGuion } from './escucha/guitarra';
import { grabacion } from './escucha/turno';
import { Menu, Opcion, Pestanas } from './piezas';
import './acordes.css';

const Partitura = lazy(() => import('./Partitura').then((m) => ({ default: m.Partitura })));

interface Sitio {
  linea: number;
  pos: number;
  /** El acorde elegido, si hay uno. */
  acorde: number | null;
}

interface Arrastre {
  nombre: string;
  /** De dónde sale; null = de la paleta. */
  de: { linea: number; i: number } | null;
  x: number;
  y: number;
  tactil: boolean;
  destino: { linea: number; pos: number } | null;
}

// ── Un verso ──

interface Trozo {
  acordes: number[];
  letras: { l: Letra; p: number }[];
}

/** Palabras enteras (no se parten) y, dentro, un trozo por acorde. */
function palabras(l: Linea): Trozo[][] {
  const out: Trozo[][] = [];
  const enPos = new Map<number, number[]>();
  l.acordes.forEach((a, i) => enPos.set(a.pos, [...(enPos.get(a.pos) ?? []), i]));
  let palabra: Trozo[] = [];
  l.letras.forEach((x, p) => {
    const antes = l.letras[p - 1]?.ch;
    if (p > 0 && /\s/.test(antes) && !/\s/.test(x.ch)) {
      out.push(palabra);
      palabra = [];
    }
    const ac = enPos.get(p);
    if (ac || !palabra.length) palabra.push({ acordes: ac ?? [], letras: [] });
    palabra.at(-1)?.letras.push({ l: x, p });
  });
  if (palabra.length) out.push(palabra);
  return out;
}

const Verso = memo(function Verso({ raw, n, notacion, elegido, cursor, destino, levantado, asoma }: {
  raw: string; n: number; notacion: Notacion; elegido: number | null; cursor: number | null; destino: number | null; levantado: number | null;
  /** El acorde de la fila que caería en `destino`. */
  asoma?: string;
}) {
  const l = useMemo(() => leerLinea(raw), [raw]);
  const fin = l.letras.length;
  // Si el siguiente acorde queda lejos, este puede asomar sobre la letra sin separarla.
  const libre = (t: Trozo) => {
    if (t.acordes.length !== 1) return false;
    const a = l.acordes[t.acordes[0]];
    const sig = l.acordes[t.acordes[0] + 1];
    return (sig?.pos ?? fin) - a.pos >= mostrar(a.nombre, notacion).length + 2;
  };
  const pastilla = (i: number) => {
    const a = l.acordes[i];
    const clase = ['pastilla', esNota(a.nombre) && 'es-nota', !esNota(a.nombre) && !esAcorde(a.nombre) && 'raro', elegido === i && 'elegida', levantado === i && 'levantada'];
    return <span key={i} className={clase.filter(Boolean).join(' ')} data-acorde={i} data-linea={n}>{mostrar(a.nombre, notacion) || '?'}</span>;
  };
  return (
    <span className="verso">
      {palabras(l).map((w, k) => (
        <span className="palabra" key={k}>
          {w.map((t, j) => (
            <span className={libre(t) ? 'trozo libre' : 'trozo'} key={j}>
              <span className="arriba">{t.acordes.map(pastilla)}</span>
              <span className="abajo">
                {t.letras.map(({ l: x, p }) => (
                  <span key={p} data-p={p} data-linea={n} data-asoma={destino === p ? asoma : undefined} className={[x.estilo && `m-${x.estilo}`, cursor === p && 'cursor', destino === p && 'destino'].filter(Boolean).join(' ') || undefined}>{x.ch}</span>
                ))}
              </span>
            </span>
          ))}
        </span>
      ))}
      <span className="trozo final">
        <span className="arriba">{l.acordes.map((a, i) => (a.pos === fin ? pastilla(i) : null))}</span>
        <span className="abajo"><span data-p={fin} data-linea={n} data-asoma={destino === fin ? asoma : undefined} className={cursor === fin ? 'cursor' : destino === fin ? 'destino' : undefined}>{'\u00a0'}</span></span>
      </span>
    </span>
  );
});

/** Un campo en el sitio de la línea. Enter o salir guarda; Esc lo deja como estaba. */
function Campo({ valor, clase, alSalir }: { valor: string; clase: string; alSalir: (v: string | null, sigue: 0 | 1 | -1) => void }) {
  const hecho = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  const salir = (v: string | null, sigue: 0 | 1 | -1 = 0) => {
    if (hecho.current) return;
    hecho.current = true;
    alSalir(v, sigue);
  };
  useEffect(() => ref.current?.focus(), []);
  return (
    <input ref={ref} className={clase} defaultValue={valor} aria-label="Texto de la línea" enterKeyHint="done"
      onBlur={(e) => salir(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') salir(null);
        else if (e.key === 'Enter') salir(e.currentTarget.value);
        else if (e.key === 'Tab') {
          e.preventDefault();
          salir(e.currentTarget.value, e.shiftKey ? -1 : 1);
        }
      }} />
  );
}

/** Un arreglo, con atajos para decir quién empieza, tiene un solo o cierra. */
function CampoArreglo({ valor, alSalir }: { valor: string; alSalir: (v: string | null, sigue: 0 | 1 | -1) => void }) {
  const [v, setV] = useState(valor);
  const ref = useRef<HTMLInputElement>(null);
  const hecho = useRef(false);
  const salir = (x: string | null) => {
    if (hecho.current) return;
    hecho.current = true;
    alSalir(x, 0);
  };
  useEffect(() => ref.current?.focus(), []);
  const { papel, musicos } = leerPapel(v);
  return (
    <div className="campo-arreglo" onKeyDown={(e) => e.stopPropagation()}>
      <input ref={ref} value={v} aria-label="Arreglo" placeholder="Entra el coro, solo guitarra…" enterKeyHint="done" onChange={(e) => setV(e.target.value)} onBlur={() => salir(v)}
        onKeyDown={(e) => { if (e.key === 'Escape') salir(null); else if (e.key === 'Enter') salir(v); }} />
      {/* El foco se queda en el campo: al salir de él se guarda. */}
      <div className="pildoras" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
        {PAPELES.map(([p, n]) => <button type="button" key={p} className="pildora" tabIndex={-1} aria-pressed={papel === p} onClick={() => setV(ponerPapel(v, p))}>{n}</button>)}
        <span className="corte" />
        {MUSICOS.map((m) => <button type="button" key={m} className="pildora" tabIndex={-1} aria-pressed={musicos.includes(m)} onClick={() => setV(ponerMusico(v, m))}>{m}</button>)}
      </div>
    </div>
  );
}

/** Los acordes copiados: valen también al pasar a otra canción. */
let guardados: { texto: string; lineas: string[] } | null = null;

const VELOCIDADES: [string, string][] = [['0.75', 'Lento'], ['1', 'Normal'], ['1.3', 'Rápido']];
const ROTULO: Record<string, string> = { estribillo: 'Estribillo', estrofa: 'Estrofa', puente: 'Puente' };

export function VistaAcordes({ notacion, suenan = false }: { notacion: Notacion; suenan?: boolean }) {
  const { texto, linea: activa, quien, apertura } = useMesa();
  const lineas = useMemo(() => texto.split('\n'), [texto]);
  const tipos = useMemo(() => clasificar(lineas), [lineas]);
  const [sitio, setSitio] = useState<Sitio | null>(null);
  const [rango, setRango] = useState<Rango | null>(null);
  const [editando, setEditando] = useState<number | null>(null);
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const [copiado, setCopiado] = useState(guardados);
  /** La partitura que se está escribiendo: su número, o nueva. */
  const [partitura, setPartitura] = useState<{ cual: number | null; linea: number } | null>(null);
  const [dudosas, setDudosas] = useState<Set<string>>(new Set());
  const [otro, setOtro] = useState('');
  /** «Sol Re Mim Do»: cada clic pone el siguiente. */
  const [fila, setFila] = useState<Fila | null>(null);
  const [pideFila, setPideFila] = useState(false);
  const [apunta, setApunta] = useState<{ linea: number; pos: number } | null>(null);
  /** Por qué acorde se iba con cada texto: así deshacer también vuelve atrás en la fila. */
  const huellas = useRef(new Map<string, number>());
  const tira = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  /** La guitarra, si está tocando lo escrito. */
  const [toca, setToca] = useState<Tocando | null>(null);
  const [velocidad, setVelocidad] = useAjuste('guitarra-ritmo', '1');
  const cejilla = Number(dato(texto, 'capo')) || 0;
  const campoOtro = useRef<HTMLInputElement>(null);
  const pulsado = useRef<{ x: number; y: number; nombre: string; de: Arrastre['de']; id: number } | null>(null);
  const movido = useRef(false);

  useEffect(() => {
    setSitio(null);
    setRango(null);
    setEditando(null);
    setDudosas(new Set());
    setFila(null);
  }, [apertura]);
  useEffect(() => {
    const i = huellas.current.get(texto);
    if (i !== undefined) setFila((f) => (f && f.i !== i ? saltarA(f, i) : f));
  }, [texto]);
  useEffect(() => {
    if (!fila) return setApunta(null);
    huellas.current.set(mesa.texto, fila.i);
    tira.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [fila]);

  // El texto puede haber cambiado por otro lado: lo elegido se ajusta o se suelta.
  const elegido = useMemo((): Sitio | null => {
    if (!sitio || tipos[sitio.linea]?.tipo !== 'letra') return null;
    const l = leerLinea(lineas[sitio.linea]);
    const acorde = sitio.acorde !== null && l.acordes[sitio.acorde] ? sitio.acorde : null;
    return { linea: sitio.linea, acorde, pos: acorde !== null ? l.acordes[acorde].pos : Math.min(sitio.pos, l.letras.length) };
  }, [sitio, lineas, tipos]);
  const bloque = rango && rango.hasta < lineas.length ? rango : null;

  const elegir = (s: Sitio | null) => {
    setSitio(s);
    setRango(null);
    if (s) mesa.irA(s.linea, 'acordes');
  };

  useEffect(() => {
    if (quien === 'acordes' || quien === '') return;
    caja.current?.querySelector(`[data-fila="${activa}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activa, quien]);

  // ── La guitarra ──

  const callar = () => tocaRef.current?.parar();
  const tocaRef = useRef(toca);
  tocaRef.current = toca;
  // Si cambia la canción, lo que sonaba ya no es lo que hay escrito.
  useEffect(() => () => tocaRef.current?.parar(), [texto, apertura]);

  const oir = () => {
    if (toca) return callar();
    const g = guion(texto, bloque);
    if (!g) return avisar(bloque ? 'Ahí todavía no hay acordes.' : 'Todavía no hay acordes que tocar.');
    const alCambiar = (k: number) => {
      const { linea, i } = g.golpes[k];
      setSitio({ linea, pos: 0, acorde: i });
      mesa.irA(linea, 'acordes');
      const c = caja.current;
      const f = c?.querySelector(`[data-fila="${linea}"]`);
      if (!c || !f) return;
      const [a, b] = [f.getBoundingClientRect(), c.getBoundingClientRect()];
      if (a.top < b.top + 20 || a.bottom > b.bottom - 70) f.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    const enSu = elegido && !bloque ? leerLinea(lineas[elegido.linea]).acordes.findIndex((a) => a.pos >= elegido.pos) : 0;
    setToca(tocarGuion(g, {
      desde: elegido && !bloque ? desdeAqui(g, elegido.linea, enSu < 0 ? Infinity : enSu) : 0,
      ritmo: Number(velocidad), cejilla, alCambiar, alAcabar: () => setToca(null),
    }));
    caja.current?.focus({ preventScroll: true });
  };

  // ── Acordes ──

  const poner = (nombre: string, donde = elegido) => {
    if (!nombre || !donde) return;
    if (suenan) sonarAcorde(nombre, cejilla);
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

  const empezarFila = (acordes: string[]) => {
    huellas.current.clear();
    setFila({ acordes, i: 0 });
    setPideFila(false);
    setOtro('');
    caja.current?.focus({ preventScroll: true });
  };
  /** Pone en ese sitio el que toca de la fila, y pasa al siguiente. */
  const ponerDeFila = (donde: Sitio, i = fila?.i ?? 0) => {
    if (!fila) return;
    const f = saltarA(fila, i);
    const sigue = avanzar(f);
    poner(tocaAhora(f), donde);
    huellas.current.set(mesa.texto, sigue.i);
    setFila(sigue);
  };

  const quitar = () => {
    if (elegido?.acorde == null) return;
    mesa.cambiarLinea(elegido.linea, quitarAcorde(lineas[elegido.linea], elegido.acorde));
    elegir({ ...elegido, acorde: null });
  };

  /** Entre paréntesis o sin ellos: un acorde de paso. */
  const paso = () => {
    if (nombreElegido && !esNota(nombreElegido)) poner(alternarPaso(nombreElegido));
  };

  const llevar = (de: { linea: number; i: number }, a: { linea: number; pos: number }) => {
    const raw = lineas[de.linea];
    const l = leerLinea(raw);
    const nombre = l.acordes[de.i].nombre;
    if (de.linea === a.linea) {
      const cambios = moverAcorde(raw, de.i, a.pos);
      if (!cambios.length) return;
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

  const empujar = (dir: -1 | 1, letraALetra: boolean) => {
    if (!elegido) return;
    const l = leerLinea(lineas[elegido.linea]);
    const sitios = letraALetra ? Array.from({ length: l.letras.length + 1 }, (_, i) => i) : paradas(l);
    const pos = dir > 0 ? sitios.find((p) => p > elegido.pos) : sitios.findLast((p) => p < elegido.pos);
    if (pos === undefined) return;
    if (elegido.acorde !== null) llevar({ linea: elegido.linea, i: elegido.acorde }, { linea: elegido.linea, pos });
    else elegir({ linea: elegido.linea, pos, acorde: null });
  };

  // ── Arrastrar ──

  const buscarDestino = (x: number, y: number, tactil: boolean, exacto: boolean): Arrastre['destino'] => {
    const c = caja.current;
    if (!c) return null;
    // La pastilla va encima del dedo; con ratón, la letra queda debajo.
    const py = tactil ? y - 34 : y + 16;
    const marco = c.getBoundingClientRect();
    if (py < marco.top - 30 || py > marco.bottom + 30) return null;
    let mejor: { linea: number; pos: number } | null = null;
    let d = Infinity;
    for (const fila of c.querySelectorAll<HTMLElement>('[data-verso]')) {
      const f = fila.getBoundingClientRect();
      if (py < f.top - 24 || py > f.bottom + 24) continue;
      const n = Number(fila.dataset.verso);
      const vale = exacto ? null : new Set(paradas(leerLinea(lineas[n])));
      for (const s of fila.querySelectorAll<HTMLElement>('[data-p]')) {
        const p = Number(s.dataset.p);
        if (vale && !vale.has(p)) continue;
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

  const bajar = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const p = (e.target as Element).closest<HTMLElement>('[data-acorde],[data-paleta]');
    movido.current = false;
    if (!p) return;
    const de = p.dataset.acorde === undefined ? null : { linea: Number(p.dataset.linea), i: Number(p.dataset.acorde) };
    const nombre = de ? leerLinea(lineas[de.linea]).acordes[de.i].nombre : (p.dataset.paleta ?? '');
    pulsado.current = { x: e.clientX, y: e.clientY, nombre, de, id: e.pointerId };
  };

  const refArr = useRef<Arrastre | null>(null);
  refArr.current = arrastre;
  const llevarRef = useRef(llevar);
  llevarRef.current = llevar;
  const ponerRef = useRef(poner);
  ponerRef.current = poner;
  const buscarRef = useRef(buscarDestino);
  buscarRef.current = buscarDestino;

  useEffect(() => {
    let correr = 0;
    let ultimo: globalThis.PointerEvent | null = null;
    const sigue = (e: globalThis.PointerEvent) => {
      const p = pulsado.current;
      if (!p) return;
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
    const mover = (e: globalThis.PointerEvent) => {
      const p = pulsado.current;
      if (!p || p.id !== e.pointerId) return;
      if (!movido.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
      if (!movido.current) {
        movido.current = true;
        correr = requestAnimationFrame(borde);
      }
      e.preventDefault();
      ultimo = e;
      sigue(e);
    };
    const fin = (soltar: boolean) => {
      cancelAnimationFrame(correr);
      ultimo = null;
      const a = refArr.current;
      pulsado.current = null;
      setArrastre(null);
      if (!soltar || !a?.destino) return;
      if (a.de) llevarRef.current(a.de, a.destino);
      else ponerRef.current(a.nombre, { ...a.destino, acorde: null });
    };
    const arriba = (e: globalThis.PointerEvent) => pulsado.current?.id === e.pointerId && fin(true);
    const nada = () => pulsado.current && fin(false);
    const tecla = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && refArr.current && fin(false);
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
  const sitioDe = (e: { target: EventTarget; clientX: number; clientY: number; altKey: boolean }): Sitio | null => {
    const t = e.target as Element;
    const verso = t.closest<HTMLElement>('[data-verso]');
    if (!verso) return null;
    const linea = Number(verso.dataset.verso);
    const l = leerLinea(lineas[linea]);
    const letra = t.closest<HTMLElement>('[data-p]');
    let pos = l.letras.length;
    if (letra) pos = Number(letra.dataset.p);
    else {
      // Encima de la letra, donde van los acordes, también vale.
      const cerca = buscarDestino(e.clientX, e.clientY, false, true);
      if (cerca?.linea === linea) pos = cerca.pos;
    }
    if (!e.altKey) pos = paradas(l).findLast((p) => p <= pos) ?? 0;
    const i = l.acordes.findIndex((a) => a.pos === pos);
    return { linea, pos, acorde: i < 0 ? null : i };
  };

  const tocar = (e: React.MouseEvent) => {
    if (movido.current) return;
    callar();
    const t = e.target as Element;
    const pas = t.closest<HTMLElement>('[data-acorde]');
    if (pas) {
      const n = Number(pas.dataset.linea);
      const i = Number(pas.dataset.acorde);
      const a = leerLinea(lineas[n]).acordes[i];
      if (suenan) sonarAcorde(a.nombre, cejilla);
      elegir({ linea: n, pos: a.pos, acorde: i });
      return;
    }
    // Si la sílaba ya tiene acorde, se elige: ponerle otro es cambiarlo.
    const s = sitioDe(e);
    if (!s) return;
    if (fila) {
      if (e.detail < 2) ponerDeFila(s);
      return;
    }
    elegir(s);
    if (e.detail === 2 && t.closest('[data-p]')) setEditando(s.linea);
  };

  /** Con la fila puesta, el acorde que viene se asoma donde caería. */
  const apuntar = (e: PointerEvent) => {
    if (!fila || arrastre || e.pointerType !== 'mouse') return;
    const s = (e.target as Element).closest('[data-acorde]') ? null : sitioDe(e);
    if (s?.linea !== apunta?.linea || s?.pos !== apunta?.pos) setApunta(s && { linea: s.linea, pos: s.pos });
  };

  // ── Teclado ──

  const teclas = (e: KeyboardEvent) => {
    if (editando !== null || (e.target as Element).closest('input,button,select')) return;
    const letras = tipos.flatMap((t, i) => (t.tipo === 'letra' ? [i] : []));
    if (!letras.length) return;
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
      if (e.key === 'Escape') return;
    }
    const r = bloque ?? (elegido ? { desde: elegido.linea, hasta: elegido.linea } : null);
    if (mod) {
      if (r && e.key.toLowerCase() === 'd') {
        hecho();
        mesa.cambiar(duplicar(texto, r));
      } else if (r && e.key === 'Enter') {
        hecho();
        anadir('blanco');
      }
      return;
    }
    if (e.altKey && r && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      hecho();
      const m = moverLineas(texto, r, e.key === 'ArrowUp' ? -1 : 1);
      if (!m) return;
      mesa.cambiar(m.cambios);
      setSitio(null);
      setRango(m.rango);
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
        if (otra === undefined) return;
        const lo = leerLinea(lineas[otra]);
        const p = dir > 0 ? 0 : lo.letras.length;
        const i = lo.acordes.findIndex((a) => a.pos === p);
        elegir({ linea: otra, pos: p, acorde: i < 0 ? null : i });
      } else {
        const i = l.acordes.findIndex((a) => a.pos === pos);
        elegir({ linea: s.linea, pos, acorde: i < 0 ? null : i });
      }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      hecho();
      const otra = letras[letras.indexOf(s.linea) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (otra === undefined) return;
      const l = leerLinea(lineas[otra]);
      const pos = paradas(l).findLast((p) => p <= s.pos) ?? 0;
      const i = l.acordes.findIndex((a) => a.pos === pos);
      elegir({ linea: otra, pos, acorde: i < 0 ? null : i });
      caja.current?.querySelector(`[data-fila="${otra}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      hecho();
      if (bloque) borrarBloque();
      else quitar();
    } else if ((e.key === '(' || e.key === ')') && elegido?.acorde != null) {
      hecho();
      paso();
    } else if (e.key === 'Escape') {
      if (fila) setFila(null);
      else elegir(null);
    } else if (e.key === 'Enter' && elegido) {
      hecho();
      if (fila) ponerDeFila(elegido);
      else if (elegido.acorde !== null) {
        const nombre = mostrar(leerLinea(lineas[elegido.linea]).acordes[elegido.acorde].nombre, notacion);
        flushSync(() => setOtro(nombre));
        campoOtro.current?.select();
      } else setEditando(elegido.linea);
    } else if (/^[1-9]$/.test(e.key) && elegido) {
      const k = Number(e.key) - 1;
      if (!(fila?.acordes ?? paleta)[k]) return;
      hecho();
      if (fila) ponerDeFila(elegido, k);
      else poner(paleta[k]);
    } else if (/^[a-gA-GlmrsLMRS]$/.test(e.key) && elegido) {
      // Empezar a escribir un acorde: C, G7… o Do, Sol7…
      hecho();
      // Al momento, sin esperar al siguiente dibujo: quien escribe rápido no pierde letras.
      flushSync(() => setOtro(e.key.toUpperCase()));
      campoOtro.current?.focus();
      campoOtro.current?.setSelectionRange(1, 1);
    }
  };

  // ── Líneas ──

  const marcarLinea = (i: number) => {
    callar();
    setSitio(null);
    mesa.irA(i, 'acordes');
    setRango((r) => {
      if (!r) return { desde: i, hasta: i };
      if (r.desde === i && r.hasta === i) return null;
      return i < r.desde ? { desde: i, hasta: r.hasta } : { desde: r.desde, hasta: i };
    });
  };

  const borrarBloque = () => {
    if (!bloque) return;
    mesa.cambiar(borrarLineas(texto, bloque));
    setRango(null);
  };

  const seccion = bloque ? (seccionDe(tipos, bloque.desde) ?? seccionDe(tipos, bloque.hasta)) : null;
  const queSeccion = seccion && tipos[seccion.desde].tipo === 'abre' ? (tipos[seccion.desde] as { seccion: string }).seccion : null;

  const seccionar = (que: 'estribillo' | 'puente') => {
    if (!bloque) return;
    mesa.cambiar(marcarSeccion(texto, bloque, queSeccion === que ? null : que));
    setRango(null);
  };

  const pegarArmonia = (de = copiado?.lineas, a = bloque) => {
    if (!a || !de) return;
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
    const out = new Map<number, string[]>();
    if (!/\[[^\]*]/.test(texto)) return out;
    for (const b of bloques(tipos)) {
      const suyas = lineas.slice(b.desde, b.hasta + 1);
      if (suyas.some((l, k) => tipos[b.desde + k].tipo === 'letra' && l.includes('['))) continue;
      const m = modeloDe(texto, b);
      const primera = tipos.findIndex((t, i) => i >= b.desde && t.tipo === 'letra');
      if (m) out.set(primera, lineas.slice(m.desde, m.hasta + 1).filter((_, k) => tipos[m.desde + k].tipo === 'letra'));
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
      while (tras > 0 && tipos[tras].tipo === 'blanco') tras--;
    }
    while (tras < tipos.length - 1 && ['verbatim', 'partitura', 'dato'].includes(tipos[tras].tipo) && ['verbatim', 'dato'].includes(tipos[tras + 1].tipo)) tras++;
    return tras;
  };
  const meter = (nuevas: string[], marca = false) => {
    const tras = sitioNuevo();
    mesa.cambiar(insertarTras(texto, tras, nuevas));
    setSitio(null);
    setRango(marca ? { desde: tras + 1, hasta: tras + nuevas.length } : null);
    mesa.irA(tras + nuevas.length, 'acordes');
    requestAnimationFrame(() => caja.current?.querySelector(`[data-fila="${tras + 1}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    return tras + 1;
  };
  const anadir = (que: 'verso' | 'arreglo' | 'rotulo' | 'blanco' | 'repetir') => {
    const nuevas = { verso: ['Verso nuevo'], blanco: [''], arreglo: ['{arr: }'], rotulo: ['{c: }'], repetir: ['', '{chorus}'] }[que];
    const i = meter(nuevas);
    if (que === 'verso' || que === 'arreglo' || que === 'rotulo') setEditando(i);
  };
  const pegarLetra = (t: string) => {
    const nuevas = t.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '').split('\n').map((l) => l.trimEnd());
    if (!nuevas.join('')) return;
    meter(nuevas, true);
    avisar(`${nuevas.length === 1 ? 'Un verso pegado' : `${nuevas.length} líneas pegadas`}. Están marcadas por si son un estribillo.`);
  };
  const leerPortapapeles = () => navigator.clipboard.readText().then(pegarLetra, () => avisar('El navegador no deja leer lo copiado. Toca la letra y pega con el teclado.', undefined, true));

  const guardarCampo = (i: number, v: string | null, sigue: 0 | 1 | -1) => {
    setEditando(null);
    const t = tipos[i];
    if (v !== null) {
      if (t.tipo === 'letra') mesa.cambiarLinea(i, v.trim() ? cambiarLetra(lineas[i], v) : []);
      else if (!v.trim()) mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i }));
      else mesa.cambiarLinea(i, cambiarValor(lineas[i], v));
    } else if ((t.tipo === 'arreglo' || t.tipo === 'rotulo') && !t.texto) mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i }));
    if (sigue) {
      const letras = tipos.flatMap((x, k) => (x.tipo === 'letra' ? [k] : []));
      const otra = letras[letras.indexOf(i) + sigue];
      if (otra !== undefined) {
        setEditando(otra);
        mesa.irA(otra, 'acordes');
      }
    } else caja.current?.focus({ preventScroll: true });
  };

  const pintar = (t: TipoLinea, i: number) => {
    const enEdicion = editando === i;
    switch (t.tipo) {
      case 'letra':
        if (enEdicion) return <Campo valor={textoDe(leerLinea(lineas[i]))} clase="campo-letra" alSalir={(v, s) => guardarCampo(i, v, s)} />;
        return (
          <div data-verso={i} className={sinAcordes.has(i) ? 'caja-verso con-oferta' : 'caja-verso'}>
            {sinAcordes.has(i) && <button type="button" className="oferta" onClick={(e) => {
              e.stopPropagation();
              pegarArmonia(sinAcordes.get(i), bloqueDe(tipos, i));
            }}><WandSparkles size={15} />Ponerle los acordes de arriba</button>}
            <Verso raw={lineas[i]} n={i} notacion={notacion}
              elegido={elegido?.linea === i ? elegido.acorde : null}
              cursor={elegido?.linea === i && elegido.acorde === null ? elegido.pos : null}
              destino={arrastre?.destino?.linea === i ? arrastre.destino.pos : apunta?.linea === i ? apunta.pos : null}
              asoma={fila && !arrastre && apunta?.linea === i ? mostrar(tocaAhora(fila), notacion) : undefined}
              levantado={arrastre?.de?.linea === i ? arrastre.de.i : null} />
          </div>
        );
      case 'blanco':
        return <div className="blanco" />;
      case 'abre':
        return <div className="cabeza-seccion">{t.etiqueta || ROTULO[t.seccion]}</div>;
      case 'cierra':
        return null;
      case 'repite':
        return <div className="repite">Se repite el {(t.etiqueta || 'estribillo').toLowerCase()}</div>;
      case 'rotulo':
      case 'arreglo':
        if (enEdicion && t.tipo === 'arreglo') return <CampoArreglo valor={t.texto} alSalir={(v, s) => guardarCampo(i, v, s)} />;
        if (enEdicion) return <Campo valor={t.texto} clase="campo-suelto" alSalir={(v, s) => guardarCampo(i, v, s)} />;
        return <button type="button" className={t.tipo} onClick={() => { mesa.irA(i, 'acordes'); setEditando(i); }}>{t.texto || 'Sin texto'}</button>;
      case 'partitura': {
        const cual = tipos.slice(0, i).filter((x) => x.tipo === 'partitura').length;
        return <button type="button" className="partitura" onClick={() => setPartitura({ cual, linea: i })}><Music size={16} />{t.titulo}</button>;
      }
      case 'deducido':
        return <div className="deducido"><span>Acordes deducidos{t.de && ` de ${t.de}`}</span><button type="button" onClick={() => mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i }))}>Están bien</button></div>;
      default:
        return null;
    }
  };

  const nombreElegido = elegido?.acorde != null ? leerLinea(lineas[elegido.linea]).acordes[elegido.acorde].nombre : '';
  const paleta = useMemo(() => {
    const usados = acordesUsados(texto);
    return [...usados, ...acordesDelTono(dato(texto, 'key')).filter((a) => !usados.includes(a))].slice(0, 16);
  }, [texto]);

  // Al empezar a editar, que se vea la línea.
  useLayoutEffect(() => {
    if (editando !== null) caja.current?.querySelector(`[data-fila="${editando}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [editando]);

  // Los blancos entre los datos y la primera línea no se enseñan.
  const primera = tipos.findIndex((t) => t.tipo !== 'dato' && t.tipo !== 'blanco');
  let enSeccion = '';
  return (
    <div className="acordes" onPointerDown={bajar}>
      {/* biome-ignore lint: el contenedor recibe el teclado de toda la vista */}
      <div className="letra" ref={caja} tabIndex={0} role="application" aria-label="Acordes sobre la letra" onKeyDown={teclas} onClick={tocar}
        onPointerMove={fila ? apuntar : undefined} onPointerLeave={fila ? () => setApunta(null) : undefined}
        onPaste={(e) => {
          if ((e.target as Element).closest('input')) return;
          e.preventDefault();
          pegarLetra(e.clipboardData.getData('text/plain'));
        }}
        onCopy={(e) => {
          if (!bloque || (e.target as Element).closest('input')) return;
          e.preventDefault();
          e.clipboardData.setData('text/plain', lineas.slice(bloque.desde, bloque.hasta + 1).join('\n'));
          avisar('Líneas copiadas, con sus acordes.');
        }}>
        {tipos.map((t, i) => {
          if (t.tipo === 'abre') enSeccion = t.seccion;
          const contenido = pintar(t, i);
          const clase = ['fila', enSeccion && `en-${enSeccion}`, bloque && i >= bloque.desde && i <= bloque.hasta && 'marcada', i === activa && quien !== '' && 'activa', t.tipo === 'letra' && dudosas.has(lineas[i]) && 'dudosa'];
          if (t.tipo === 'cierra') enSeccion = '';
          if (contenido === null || i < primera) return null;
          return (
            <div key={i} className={clase.filter(Boolean).join(' ')} data-fila={i}>
              <button type="button" className="asa" aria-label={`Marcar la línea ${i + 1}`} aria-pressed={!!bloque && i >= bloque.desde && i <= bloque.hasta}
                onClick={(e) => { e.stopPropagation(); marcarLinea(i); }} />
              {contenido}
            </div>
          );
        })}
        <div className="cola" />
      </div>

      <div className="mandos" onKeyDown={(e) => {
          if (e.key !== 'Escape' || !bloque || e.target instanceof HTMLInputElement) return;
          setRango(null);
          caja.current?.focus({ preventScroll: true });
        }}>
        {toca ? (
          <div className="fila-mandos">
            <button type="button" className="icono principal" aria-label="Parar" title="Parar (espacio)" onClick={callar}><Square size={15} fill="currentColor" /></button>
            <Pestanas nombre="Velocidad" valor={velocidad} opciones={VELOCIDADES} cambiar={(v) => { setVelocidad(v); toca.ritmo(Number(v)); caja.current?.focus({ preventScroll: true }); }} />
          </div>
        ) : bloque ? (
          <div className="fila-mandos">
            <button type="button" className="icono" aria-label="Quitar la marca" onClick={() => setRango(null)}><X size={18} /></button>
            <button type="button" className="icono" aria-label="Oír lo marcado con guitarra" title="Oír lo marcado con guitarra (espacio)" onClick={oir}><Play size={18} /></button>
            <button type="button" onClick={() => setRango(bloqueDe(tipos, bloque.desde))}>Bloque entero</button>
            <button type="button" aria-pressed={queSeccion === 'estribillo'} onClick={() => seccionar('estribillo')}>Estribillo</button>
            <button type="button" aria-pressed={queSeccion === 'puente'} onClick={() => seccionar('puente')}>Puente</button>
            <span className="corte" />
            {modelo && <button type="button" onClick={() => pegarArmonia(lineas.slice(modelo.desde, modelo.hasta + 1).filter((_, k) => tipos[modelo.desde + k].tipo === 'letra'))}><WandSparkles size={16} /> Acordes de arriba</button>}
            <button type="button" onClick={() => {
              const l = lineas.slice(bloque.desde, bloque.hasta + 1).filter((_, k) => tipos[bloque.desde + k].tipo === 'letra');
              if (!l.length) return avisar('Ahí no hay versos con acordes.');
              guardados = { texto: textoDe(leerLinea(l[0])).trim().slice(0, 24), lineas: l };
              setCopiado(guardados);
              setRango(null);
              avisar('Acordes copiados. Marca otra estrofa, también de otra canción, y pulsa «Poner acordes».');
            }}><Copy size={16} /> Copiar acordes</button>
            {copiado && <button type="button" title={`Los de «${copiado.texto}…»`} onClick={() => pegarArmonia()}><ClipboardPaste size={16} /> Poner acordes</button>}
            <span className="corte" />
            <button type="button" className="icono" aria-label="Subir" onClick={() => { const m = moverLineas(texto, bloque, -1); if (m) { mesa.cambiar(m.cambios); setRango(m.rango); } }}><ArrowUp size={18} /></button>
            <button type="button" className="icono" aria-label="Bajar" onClick={() => { const m = moverLineas(texto, bloque, 1); if (m) { mesa.cambiar(m.cambios); setRango(m.rango); } }}><ArrowDown size={18} /></button>
            <button type="button" className="icono" aria-label="Duplicar" title="Duplicar" onClick={() => mesa.cambiar(duplicar(texto, bloque))}><CopyPlus size={18} /></button>
            <button type="button" className="icono" aria-label="Copiar las líneas" title="Copiar las líneas (Ctrl+C)" onClick={() => navigator.clipboard.writeText(lineas.slice(bloque.desde, bloque.hasta + 1).join('\n')).then(() => avisar('Líneas copiadas, con sus acordes.'), () => avisar('El navegador no ha dejado copiar.', undefined, true))}><Captions size={18} /></button>
            <button type="button" className="icono peligro" aria-label="Borrar líneas" onClick={borrarBloque}><Trash2 size={18} /></button>
          </div>
        ) : (
          <div className="fila-mandos">
            <button type="button" className="icono" aria-label="Oír los acordes con guitarra" title="Oír los acordes con guitarra, desde aquí (espacio)" onClick={oir}><Play size={18} /></button>
            <span className="corte" />
            <button type="button" className="icono" aria-label="Llevar a la sílaba anterior" disabled={!elegido} onClick={() => empujar(-1, false)}><ChevronLeft size={20} /></button>
            <button type="button" className="icono" aria-label="Llevar a la sílaba siguiente" disabled={!elegido} onClick={() => empujar(1, false)}><ChevronRight size={20} /></button>
            <button type="button" className="icono" aria-label="Editar la letra" disabled={!elegido} onClick={() => elegido && setEditando(elegido.linea)}><Pencil size={17} /></button>
            <button type="button" className="icono" aria-label="Acorde de paso" aria-pressed={dePaso(nombreElegido) !== null} title="Acorde de paso, entre paréntesis: tecla (" disabled={!nombreElegido || esNota(nombreElegido)} onClick={paso}><Parentheses size={17} /></button>
            <button type="button" className="icono peligro" aria-label="Quitar el acorde" disabled={!nombreElegido} onClick={quitar}><Trash2 size={17} /></button>
            <span className="corte" />
            <form className={pideFila || sonVarios(otro) ? 'otro-acorde ancho' : 'otro-acorde'} onSubmit={(e) => {
              e.preventDefault();
              if (sonVarios(otro)) {
                const { acordes, raros } = leerFila(otro);
                if (raros.length) return avisar(`«${raros[0]}» no parece un acorde.`);
                return empezarFila(acordes);
              }
              const a = aIngles(otro);
              if (!esAcorde(a) && !esNota(a)) return avisar(`«${otro}» no parece un acorde.`);
              if (!elegido) return avisar('Toca antes la sílaba donde va.');
              poner(a);
              setOtro('');
              caja.current?.focus({ preventScroll: true });
            }}>
              <input ref={campoOtro} value={otro} onChange={(e) => setOtro(e.target.value)} placeholder={pideFila ? 'Sol Re Mim Do' : 'Otro acorde'} aria-label="Escribir un acorde, o varios seguidos" title="Un acorde, o varios: «Sol Re Mim Do»"
                autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" onBlur={() => setPideFila(false)}
                onKeyDown={(e) => { if (e.key === 'Escape') { setOtro(''); caja.current?.focus({ preventScroll: true }); } }} />
            </form>
            <Menu clase="con-texto" etiqueta="Añadir debajo" boton={<><Plus size={17} /><span>Añadir</span></>}>
              {(cerrar) => {
                const y = (f: () => void) => () => { cerrar(); f(); };
                const es = estribillos(texto);
                return (
                  <>
                    <Opcion icono={<Repeat size={17} />} disabled={!es.length} onClick={y(() => anadir('repetir'))}>Repetir el estribillo</Opcion>
                    {es.map((x, k) => <Opcion key={k} icono={<CopyPlus size={17} />} nota={x.empieza} onClick={y(() => { meter(['', ...lineas.slice(x.rango.desde, x.rango.hasta + 1)]); })}>{es.length > 1 ? `Estribillo ${k + 1} entero` : 'El estribillo entero otra vez'}</Opcion>)}
                    <Opcion icono={<ListMusic size={17} />} nota="Escríbelos una vez y cada clic pone el siguiente" onClick={y(() => { flushSync(() => setPideFila(true)); campoOtro.current?.focus(); })}>Acordes en fila</Opcion>
                    <hr />
                    <Opcion icono={<AlignLeft size={17} />} onClick={y(() => anadir('verso'))}>Verso</Opcion>
                    <Opcion icono={<ClipboardPaste size={17} />} nota="Letra sola o con acordes" onClick={y(leerPortapapeles)}>Pegar lo copiado</Opcion>
                    <Opcion icono={<StretchHorizontal size={17} />} onClick={y(() => anadir('blanco'))}>Línea en blanco</Opcion>
                    <hr />
                    <Opcion icono={<WandSparkles size={17} />} nota="«Entra el coro», «solo guitarra»" onClick={y(() => anadir('arreglo'))}>Arreglo</Opcion>
                    <Opcion icono={<Captions size={17} />} nota="«Intro», «Final»" onClick={y(() => anadir('rotulo'))}>Rótulo</Opcion>
                    <Opcion icono={<Music size={17} />} onClick={y(() => setPartitura({ cual: null, linea: sitioNuevo() + 1 }))}>Partitura</Opcion>
                  </>
                );
              }}
            </Menu>
          </div>
        )}
        {!bloque && fila && (
          <div className="paleta en-fila" ref={tira} role="group" aria-label="Acordes en fila: cada clic en la letra pone el siguiente">
            <button type="button" className="icono" aria-label="Dejar la fila" title="Dejar la fila (Esc)" onClick={() => { setFila(null); caja.current?.focus({ preventScroll: true }); }}><X size={18} /></button>
            {fila.acordes.map((a, k) => (
              <button type="button" key={k} aria-pressed={k === fila.i} title="Seguir por este" onClick={() => { setFila(saltarA(fila, k)); caja.current?.focus({ preventScroll: true }); }}>
                {suenan && k < 9 && <kbd aria-hidden="true">{k + 1}</kbd>}{mostrar(a, notacion)}
              </button>
            ))}
          </div>
        )}
        {!bloque && !fila && (
          <div className="paleta" role="group" aria-label="Acordes de esta canción">
            {paleta.map((a, k) => (
              <button type="button" key={a} data-paleta={a} aria-pressed={a === nombreElegido}
                onClick={() => { if (movido.current) return; if (!elegido) return avisar('Toca antes la sílaba donde va, o arrastra el acorde hasta ella.'); poner(a); caja.current?.focus({ preventScroll: true }); }}>
                {suenan && k < 9 && <kbd aria-hidden="true">{k + 1}</kbd>}{mostrar(a, notacion)}
              </button>
            ))}
          </div>
        )}
      </div>

      {partitura && <Suspense><Partitura cual={partitura.cual} linea={partitura.linea} cerrar={() => setPartitura(null)} /></Suspense>}
      {arrastre && (
        <div className={`fantasma${arrastre.destino ? '' : ' sin-sitio'}`} style={{ transform: `translate(${arrastre.x}px, ${arrastre.y - (arrastre.tactil ? 62 : 14)}px) translateX(-50%)` }}>
          {mostrar(arrastre.nombre, notacion)}
        </div>
      )}
    </div>
  );
}
