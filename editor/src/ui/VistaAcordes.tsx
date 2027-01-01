/**
 * Los acordes sobre la letra. Se arrastran, se tocan o se llevan con el
 * teclado; todo acaba siendo un cambio mínimo en el ChordPro.
 */
import { AlignLeft, ArrowDown, ArrowUp, Brackets, Captions, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardPaste, Columns2, Combine, Copy, CopyPlus, CornerDownLeft, ListMusic, MessageSquareText, Music, Parentheses, Pencil, Play, Plus, Repeat, Shuffle, Split, Square, StretchHorizontal, Trash2, WandSparkles, X } from 'lucide-react';
import { Fragment, lazy, memo, type ReactNode, Suspense, type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { almacen } from '../almacen';
import { conTeclas } from '../atajos';
import { mesa, useMesa } from '../estado';
import { acordesDelTono, aIngles, alternarPaso, dePaso, esAcorde, esNota, mostrar, type Notacion } from '../motor/acordes';
import {
  acordesUsados, armonizar, bloqueDe, bloques, borrarBloque, borrarLineas, cambiarValor, clasificar, dato, duplicar, esBloqueEntero, estribillos, inicios, insertarAntes, insertarTras, marcarSeccion, modeloDe, moverBloque, pegarTras,
  type Rango, seccionDe, type TipoLinea,
} from '../motor/cancion';
import { acordesDe, aEscrito, cambiarVersos, correrAcordes, deEscrito, juntarVersos, partirVerso, pegarEnVerso, ponerBien, ponerBienTexto, sinAcordes as quitarTodos } from '../motor/escribir';
import { avanzar, type Fila, leerFila, saltarA, sonVarios, tocaAhora } from '../motor/fila';
import { alternarNota, anotable, leerPapel, lineaNota, MUSICOS, type Nota, notaPuesta, notasUsadas, PAPELES, ponerMusico, ponerPapel, sitioNota } from '../motor/arreglos';
import { llano } from '../motor/titulos';
import { cambiarAcorde, cambiarLetra, type Letra, leerLinea, type Linea, moverAcorde, paradas, ponerAcorde, quitarAcorde, textoDe } from '../motor/linea';
import { desdeAqui, guion } from '../motor/guitarra';
import { aplicar } from '../motor/util';
import { avisar, useAjuste } from '../navegar';
import { sonarAcorde, type Tocando, tocarGuion } from './escucha/guitarra';
import { grabacion } from './escucha/turno';
import { useEnElMovil } from './enElMovil';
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

const Verso = memo(function Verso({ raw, n, notacion, elegido, cursor, destino, levantado, asoma, escribe, cortes }: {
  raw: string; n: number; notacion: Notacion; elegido: number | null; cursor: number | null; destino: number | null; levantado: number | null;
  /** El acorde de la fila que caería en `destino`. */
  asoma?: string;
  /** Lo que se está tecleando para el acorde elegido: se ve en su sitio. */
  escribe?: string;
  /** Por dónde lo parte el móvil: «12,30», las letras que van antes. */
  cortes?: string;
}) {
  const l = useMemo(() => leerLinea(raw), [raw]);
  const parte = useMemo(() => {
    const van = new Set(cortes?.split(',').map(Number));
    let n = 0;
    return new Set(l.letras.flatMap((x, p) => (!/\s/.test(x.ch) && van.has(++n) ? [p] : [])));
  }, [l, cortes]);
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
    return <span key={i} className={clase.filter(Boolean).join(' ')} data-acorde={i} data-linea={n}>{(elegido === i && escribe) || mostrar(a.nombre, notacion) || '?'}</span>;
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
                  <span key={p} data-p={p} data-linea={n} data-asoma={destino === p ? asoma : undefined} className={[x.estilo && `m-${x.estilo}`, cursor === p && 'cursor', destino === p && 'destino', parte.has(p) && 'parte'].filter(Boolean).join(' ') || undefined}>{x.ch}</span>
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

interface Campo {
  valor: string;
  desde: number;
  hasta: number;
}
interface ManejoCampo {
  leer: () => Campo;
  /** Lo que venga ya está guardado: al desaparecer no se guarda otra vez. */
  soltar: () => void;
}
type OrdenCampo = 'partir' | 'antes' | 'despues' | 'acordes';

/** La letra de un verso. Partirlo, juntarlo con otro y pegar varios, sin salir de él. */
function CampoLetra({ valor, cursor, manejo, alSalir, ordenar, alPegar }: {
  valor: string;
  /** Dónde empieza el cursor; `todo` = con el texto elegido. */
  cursor: number | 'todo' | null;
  manejo: RefObject<ManejoCampo | null>;
  alSalir: (v: string | null, sigue: 0 | 1 | -1, cursor?: number) => void;
  ordenar: (que: OrdenCampo) => boolean;
  alPegar: (c: Campo, texto: string) => void;
}) {
  const hecho = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  const salir = (v: string | null, sigue: 0 | 1 | -1 = 0, donde?: number) => {
    if (hecho.current) return;
    hecho.current = true;
    alSalir(v, sigue, donde);
  };
  const leer = (): Campo => {
    const e = ref.current;
    return { valor: e?.value ?? valor, desde: e?.selectionStart ?? 0, hasta: e?.selectionEnd ?? 0 };
  };
  useLayoutEffect(() => {
    const mio = { leer, soltar: () => { hecho.current = true; } };
    manejo.current = mio;
    return () => { if (manejo.current === mio) manejo.current = null; };
  });
  useEffect(() => {
    const e = ref.current;
    e?.focus();
    if (cursor === 'todo') e?.select();
    else if (cursor !== null) e?.setSelectionRange(cursor, cursor);
  }, []);
  return (
    <input ref={ref} className="campo-letra" defaultValue={valor} aria-label="Letra del verso" enterKeyHint="done"
      onBlur={(e) => salir(e.target.value)}
      onPaste={(e) => {
        const t = e.clipboardData.getData('text/plain');
        if (!/\n|\[[^\]]*\]/.test(t.trim())) return;
        e.preventDefault();
        alPegar(leer(), t);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        const v = e.currentTarget.value;
        const { desde, hasta } = leer();
        const hace = (f: () => void) => { e.preventDefault(); f(); };
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') salir(null);
        else if (e.key === 'Enter' && e.shiftKey) hace(() => ordenar('partir'));
        else if (e.key === 'Enter') hace(() => salir(v));
        else if (e.key === 'Tab') hace(() => salir(v, e.shiftKey ? -1 : 1));
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') hace(() => salir(v, e.key === 'ArrowUp' ? -1 : 1, desde));
        else if (e.key === 'Backspace' && desde === 0 && hasta === 0) hace(() => ordenar('antes'));
        else if (e.key === 'Delete' && desde === v.length) hace(() => ordenar('despues'));
      }} />
  );
}

/** Unas líneas como texto, con los acordes entre corchetes. Para lo que no se arregla moviendo de uno en uno. */
function CampoLibre({ rango, notacion, manejo, cerrar }: { rango: Rango; notacion: Notacion; manejo: RefObject<{ guardar: () => void; dejar: () => void } | null>; cerrar: () => void }) {
  const [antes] = useState(() => mesa.texto.split('\n').slice(rango.desde, rango.hasta + 1));
  const [v, setV] = useState(() => aEscrito(antes, notacion));
  const ref = useRef<HTMLTextAreaElement>(null);
  const hecho = useRef(false);
  const dejar = () => {
    hecho.current = true;
    cerrar();
  };
  const guardar = () => {
    if (hecho.current) return;
    const nuevo = deEscrito(v, antes, notacion);
    if (nuevo !== antes.join('\n')) {
      // Mientras tanto otra persona puede haber cambiado algo: se busca dónde están ahora.
      const lineas = mesa.texto.split('\n');
      const esta = (k: number) => antes.every((l, j) => lineas[k + j] === l);
      const desde = esta(rango.desde) ? rango.desde : lineas.findIndex((_, k) => esta(k));
      if (desde < 0) return avisar('Otra persona acaba de cambiar estas líneas. Copia lo tuyo y pulsa Esc para ver lo suyo.', undefined, true);
      const r = { desde, hasta: desde + antes.length - 1 };
      if (nuevo.trim()) {
        const from = inicios(lineas)[r.desde];
        mesa.cambiar([{ from, to: from + antes.join('\n').length, insert: nuevo }]);
      } else mesa.cambiar(borrarBloque(mesa.texto, r));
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
  return (
    <textarea ref={ref} className="campo-libre" value={v} rows={v.split('\n').length} aria-label="Letra con los acordes entre corchetes" autoCapitalize="off" autoCorrect="off" spellCheck={false}
      onChange={(e) => setV(e.target.value)} onBlur={guardar} onCopy={(e) => e.stopPropagation()} onCut={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') dejar();
        else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          guardar();
        }
      }} />
  );
}

/** Las notas que más se usan. Se cuentan una vez, al ir a escribir la primera. */
const usadas: Partial<Record<Nota, string[]>> = {};
const lasUsadas = (que: Nota) => (usadas[que] ??= notasUsadas(almacen.cat.archivos.values(), que));

/** Un arreglo o un comentario. Las de siempre se ponen con un toque; en el arreglo, además, quién empieza, tiene un solo o cierra. */
function CampoNota({ que, valor, alSalir }: { que: Nota; valor: string; alSalir: (v: string | null) => void }) {
  const [v, setV] = useState(valor);
  const ref = useRef<HTMLInputElement>(null);
  const hecho = useRef(false);
  const salir = (x: string | null) => {
    if (hecho.current) return;
    hecho.current = true;
    alSalir(x);
  };
  useEffect(() => ref.current?.focus(), []);
  const { papel, musicos } = leerPapel(v);
  const k = llano(v.trim());
  const propone = lasUsadas(que).filter((x) => v === valor || (llano(x).includes(k) && llano(x) !== k)).slice(0, que === 'arreglo' ? 6 : 8);
  const nombre = que === 'arreglo' ? 'Arreglo' : 'Comentario';
  return (
    <div className={`campo-nota de-${que}`} onKeyDown={(e) => e.stopPropagation()}>
      <input ref={ref} value={v} aria-label={nombre} placeholder={que === 'arreglo' ? 'Entra el coro, solo guitarra…' : 'Intro, Puente, se repite…'} enterKeyHint="done" onChange={(e) => setV(e.target.value)} onBlur={() => salir(v)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') salir(null);
          else if (e.key === 'Enter') salir(v);
          else if (e.key === 'Tab' && !e.shiftKey && k && v !== valor && propone[0]) {
            e.preventDefault();
            setV(propone[0]);
          }
        }} />
      {/* El foco se queda en el campo: al salir de él se guarda. */}
      <div className="pildoras" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
        {que === 'arreglo' && <>
          {PAPELES.map(([p, n]) => <button type="button" key={p} className="pildora" tabIndex={-1} aria-pressed={papel === p} onClick={() => setV(ponerPapel(v, p))}>{n}</button>)}
          <span className="corte" />
          {MUSICOS.map((m) => <button type="button" key={m} className="pildora" tabIndex={-1} aria-pressed={musicos.includes(m)} onClick={() => setV(ponerMusico(v, m))}>{m}</button>)}
          {!papel && propone.length > 0 && <span className="corte" />}
        </>}
        {!papel && propone.map((x) => <button type="button" key={x} className="pildora usada" tabIndex={-1} title="Ponerlo ya" onClick={() => salir(x)}>{x}</button>)}
      </div>
    </div>
  );
}

/** Los acordes copiados: valen también al pasar a otra canción. */
let guardados: { texto: string; lineas: string[] } | null = null;
/** Lo último copiado que era una estrofa o una sección entera: se pega aparte, no en medio de otra. */
let entero = '';
const NUEVO = 'Verso nuevo';
const QUE: Record<Nota, string> = { arreglo: 'Arreglo', comentario: 'Comentario' };

const VELOCIDADES: [string, string][] = [['0.75', 'Lento'], ['1', 'Normal'], ['1.3', 'Rápido']];
const ROTULO: Record<string, string> = { estribillo: 'Estribillo', estrofa: 'Estrofa', puente: 'Puente' };

/** Lo que tiene que medir la letra para que quepan dos columnas, y tres. */
const DOS = 1060;
const TRES = 1680;

export function VistaAcordes({ notacion, suenan = false, inicio, fin }: {
  notacion: Notacion; suenan?: boolean;
  /** Lo que la pantalla de la canción pone en los mandos, a un lado y a otro. Están siempre, se esté haciendo lo que se esté haciendo. */
  inicio?: ReactNode; fin?: ReactNode;
}) {
  const { texto, linea: activa, quien, apertura } = useMesa();
  const lineas = useMemo(() => texto.split('\n'), [texto]);
  const tipos = useMemo(() => clasificar(lineas), [lineas]);
  const [sitio, setSitio] = useState<Sitio | null>(null);
  const [rango, setRango] = useState<Rango | null>(null);
  const [editando, setEditando] = useState<number | null>(null);
  const [cursorCampo, setCursorCampo] = useState<number | 'todo' | null>(null);
  /** Para que el campo empiece de nuevo aunque siga en la misma línea. */
  const [vueltaCampo, setVueltaCampo] = useState(0);
  const campo = useRef<ManejoCampo>(null);
  const [libre, setLibre] = useState<Rango | null>(null);
  const campoLibre = useRef<{ guardar: () => void; dejar: () => void }>(null);
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const [copiado, setCopiado] = useState(guardados);
  /** El arreglo o comentario que se está escribiendo. Hasta que se guarda no está en la canción. */
  const [nota, setNota] = useState<{ que: Nota; antes: number; raw: string } | null>(null);
  /** Anotando seguido: cada toque en un verso escribe o quita. Con `sello`, pone siempre eso. */
  const [anota, setAnota] = useState<{ que: Nota; sello: string } | null>(null);
  /** Dónde se pulsó con un campo de estos abierto (`tocarTrasCerrar`). */
  const antesDeCerrar = useRef<{ linea: number; raw: string; sitio: Sitio | null } | null>(null);
  const yaTocado = useRef(false);
  /** La partitura que se está escribiendo: su número, o nueva. */
  const [partitura, setPartitura] = useState<{ cual: number | null; linea: number } | null>(null);
  const [dudosas, setDudosas] = useState<Set<string>>(new Set());
  const [otro, setOtro] = useState('');
  /** «Sol Re Mim Do»: cada clic pone el siguiente. */
  const [fila, setFila] = useState<Fila | null>(null);
  const [pideFila, setPideFila] = useState(false);
  /** Recolocando: cuántos pasos de deshacer había antes de quitar los acordes. */
  const [vez, setVez] = useState<number | null>(null);
  const [apunta, setApunta] = useState<{ linea: number; pos: number } | null>(null);
  /** Por qué acorde se iba con cada texto: así deshacer también vuelve atrás en la fila. */
  const huellas = useRef(new Map<string, number>());
  const tira = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const [enColumnas, setEnColumnas] = useAjuste('columnas', true);
  const [mide, setMide] = useState(0);
  const caben = mide >= TRES ? 3 : mide >= DOS ? 2 : 1;
  const columnas = enColumnas ? caben : 1;
  const columnasRef = useRef(columnas);
  columnasRef.current = columnas;
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setMide(el.clientWidth);
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const [conCortes, setConCortes] = useAjuste('cortes-movil', true);
  const enMovil = useEnElMovil(texto, notacion, conCortes && !!fin);
  /** La guitarra, si está tocando lo escrito. */
  const [toca, setToca] = useState<Tocando | null>(null);
  const [velocidad, setVelocidad] = useAjuste('guitarra-ritmo', '1');
  const cejilla = Number(dato(texto, 'capo')) || 0;
  const campoOtro = useRef<HTMLInputElement>(null);
  const pulsado = useRef<{ x: number; y: number; nombre: string; de: Arrastre['de']; id: number } | null>(null);
  const movido = useRef(false);
  /** Marcar líneas: dónde se empezó, y si se está arrastrando por el margen. */
  const ancla = useRef(0);
  const barrido = useRef<number | null>(null);

  useEffect(() => {
    setSitio(null);
    setRango(null);
    setEditando(null);
    setLibre(null);
    setNota(null);
    setDudosas(new Set());
    setFila(null);
    setVez(null);
    setOtro('');
  }, [apertura]);
  useEffect(() => {
    const i = huellas.current.get(texto);
    if (i !== undefined) setFila((f) => (f && f.i !== i ? saltarA(f, i) : f));
    // Deshaciendo se ha vuelto a antes de quitarlos: ya están todos puestos.
    if (vez !== null && mesa.pasos <= vez) {
      setFila(null);
      setVez(null);
    }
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
  const nombreElegido = elegido?.acorde != null ? leerLinea(lineas[elegido.linea]).acordes[elegido.acorde].nombre : '';
  /** Lo que se teclea se ve ya en su sílaba, sin tener que mirar al campo. */
  const escribe = otro && elegido && !fila && !pideFila && esAcorde(aIngles(otro)) ? mostrar(aIngles(otro), notacion) : undefined;
  // Los blancos entre los datos y la primera línea no se enseñan.
  const primera = tipos.findIndex((t) => t.tipo !== 'dato' && t.tipo !== 'blanco');
  const ultima = tipos.findLastIndex((t) => t.tipo !== 'blanco');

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
    setAnota(null);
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
      avisar(quedan === 1 ? 'Quedaba un acorde por poner.' : `Quedaban ${quedan} acordes por poner.`, { titulo: 'Dejarlos como estaban', hacer: () => { if (mesa.apertura === abierta) mesa.volverA(n); } });
    }
    setFila(null);
    setVez(null);
    caja.current?.focus({ preventScroll: true });
  };
  /** Con mucho lío es más rápido quitarlos y volver a ponerlos, clic a clic y en su orden. */
  const recolocar = () => {
    if (!bloque) return;
    const versos = lineas.slice(bloque.desde, bloque.hasta + 1).filter((_, k) => tipos[bloque.desde + k].tipo === 'letra');
    const suyos = acordesDe(versos);
    if (!suyos.length) return avisar('Ahí no hay acordes.');
    const pasos = mesa.pasos;
    mesa.cambiar(cambiarVersos(texto, bloque.desde, bloque.hasta, quitarTodos));
    setSitio({ linea: tipos.findIndex((t, i) => i >= bloque.desde && t.tipo === 'letra'), pos: 0, acorde: null });
    setRango(null);
    empezarFila(suyos);
    setVez(pasos);
  };
  const correr = (dir: -1 | 1) => bloque && mesa.cambiar(cambiarVersos(texto, bloque.desde, bloque.hasta, (l) => correrAcordes(l, dir)));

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
    antesDeCerrar.current = null;
    yaTocado.current = false;
    if (enNota && !(e.target as Element).closest('.campo-nota,button')) {
      const linea = Number((e.target as Element).closest<HTMLElement>('[data-fila]')?.dataset.fila ?? -1);
      if (linea >= 0) antesDeCerrar.current = { linea, raw: lineas[linea], sitio: sitioDe(e) };
    }
    const asa = e.pointerType === 'mouse' ? (e.target as Element).closest('.asa')?.closest<HTMLElement>('[data-fila]') : null;
    if (asa && !e.shiftKey) barrido.current = Number(asa.dataset.fila);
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
    /** El margen de la columna en la que está el ratón. */
    const margen = (c: DOMRect, x: number) => {
      const una = c.width / columnasRef.current;
      return c.left + 40 + una * Math.max(0, Math.min(columnasRef.current - 1, Math.floor((x - c.left) / una)));
    };
    const mover = (e: globalThis.PointerEvent) => {
      if (barrido.current !== null) {
        const c = caja.current?.getBoundingClientRect();
        const f = c && document.elementFromPoint(margen(c, e.clientX), Math.max(c.top + 2, Math.min(c.bottom - 2, e.clientY)))?.closest<HTMLElement>('[data-fila]');
        const n = f ? Number(f.dataset.fila) : barrido.current;
        if (n === barrido.current && !movido.current) return;
        movido.current = true;
        ancla.current = barrido.current;
        setSitio(null);
        setRango({ desde: Math.min(n, ancla.current), hasta: Math.max(n, ancla.current) });
        f?.scrollIntoView({ block: 'nearest' });
        return;
      }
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
    const arriba = (e: globalThis.PointerEvent) => {
      if (barrido.current !== null && movido.current) caja.current?.focus({ preventScroll: true });
      barrido.current = null;
      if (pulsado.current?.id === e.pointerId) fin(true);
      trasCerrarRef.current();
    };
    const nada = () => {
      antesDeCerrar.current = null;
      if (pulsado.current) fin(false);
    };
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
    const l = leerLinea(mesa.state.doc.line(linea + 1).text);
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

  /**
   * Se ha pulsado en la letra con un arreglo a medio escribir: al guardarse, todo se mueve
   * bajo el ratón, y el clic caería en otro verso o en ninguno. Vale lo que había al pulsar.
   */
  const tocarTrasCerrar = () => {
    const previo = antesDeCerrar.current;
    antesDeCerrar.current = null;
    if (!previo || movido.current) return;
    yaTocado.current = true;
    // Al guardarse, la línea puede estar una más abajo, o una más arriba si se ha quitado.
    const ahora = mesa.texto.split('\n');
    const linea = [previo.linea, previo.linea + 1, previo.linea - 1].find((k) => ahora[k] === previo.raw);
    if (linea === undefined) return;
    if (anota) anotarEn(linea);
    else if (previo.sitio) elegir({ ...previo.sitio, linea });
  };
  const trasCerrarRef = useRef(tocarTrasCerrar);
  trasCerrarRef.current = tocarTrasCerrar;

  const tocar = (e: React.MouseEvent) => {
    if (movido.current) return;
    if (yaTocado.current) return;
    callar();
    const t = e.target as Element;
    if (t.closest('button,.campo-nota')) return;
    if (anota) {
      const n = t.closest<HTMLElement>('[data-fila]')?.dataset.fila;
      if (n !== undefined) anotarEn(Number(n));
      return;
    }
    const verso = t.closest<HTMLElement>('[data-verso]');
    if (e.shiftKey && verso && (bloque || elegido)) {
      if (!bloque) ancla.current = elegido?.linea ?? 0;
      return marcarHasta(Number(verso.dataset.verso));
    }
    // Lo que se estaba tecleando se pone antes de irse a otro sitio.
    if (escribe && elegido) {
      poner(aIngles(otro));
      setOtro('');
    }
    const pas = t.closest<HTMLElement>('[data-acorde]');
    if (pas) {
      const n = Number(pas.dataset.linea);
      const a = leerLinea(lineas[n]).acordes[Number(pas.dataset.acorde)];
      // Si se acaba de poner uno delante, su número ha cambiado.
      const ahora = leerLinea(mesa.state.doc.line(n + 1).text).acordes;
      const i = ahora[Number(pas.dataset.acorde)]?.pos === a.pos ? Number(pas.dataset.acorde) : ahora.findIndex((x) => x.pos === a.pos);
      if (suenan) sonarAcorde(a.nombre, cejilla);
      elegir({ linea: n, pos: a.pos, acorde: i });
      if (e.detail === 2) reescribir(a.nombre);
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
    if (e.detail === 2 && t.closest('[data-p]')) editarLetra(s.linea, s.pos);
  };

  /** El acorde elegido, al campo, para cambiarlo entero o solo un trozo. */
  const reescribir = (nombre: string) => {
    flushSync(() => setOtro(mostrar(nombre, notacion)));
    campoOtro.current?.select();
  };

  /** Con la fila puesta, el acorde que viene se asoma donde caería. */
  const apuntar = (e: PointerEvent) => {
    if (!fila || arrastre || e.pointerType !== 'mouse') return;
    const en = (e.target as Element).closest('[data-acorde]') ? null : sitioDe(e);
    // Encima del que se acaba de poner no se asoma el siguiente: lo taparía.
    const s = en && en.linea === elegido?.linea && en.pos === elegido.pos && elegido.acorde !== null ? null : en;
    if (s?.linea !== apunta?.linea || s?.pos !== apunta?.pos) setApunta(s && { linea: s.linea, pos: s.pos });
  };

  // ── Teclado ──

  const teclas = (e: KeyboardEvent) => {
    if (editando !== null || libre || (e.target as Element).closest('input,button,select')) return;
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
      } else if (e.key.toLowerCase() === 'a') {
        hecho();
        ancla.current = primera;
        setSitio(null);
        setRango({ desde: primera, hasta: ultima });
      } else if (r && e.key === 'Enter') {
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
      if (!bloque) ancla.current = r.desde;
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      let n = (bloque ? (ancla.current === r.desde ? r.hasta : r.desde) : r.desde) + dir;
      while (tipos[n]?.tipo === 'cierra' && n < ultima) n += dir;
      if (n >= primera && n <= ultima) marcarHasta(n);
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
      if (bloque) borrarMarcado();
      else quitar();
    } else if ((e.key === '(' || e.key === ')') && elegido?.acorde != null) {
      hecho();
      paso();
    } else if (e.key === 'Escape') {
      if (fila) soltarFila();
      else if (anota) setAnota(null);
      else elegir(null);
    } else if (anota && e.key !== 'Enter') {
      // Aquí no se ponen acordes: una letra suelta no hace nada.
    } else if (e.key === 'Enter' && elegido) {
      hecho();
      if (anota) anotarEn(elegido.linea);
      else if (fila) ponerDeFila(elegido);
      else if (elegido.acorde !== null) {
        reescribir(leerLinea(lineas[elegido.linea]).acordes[elegido.acorde].nombre);
      } else editarLetra(elegido.linea, elegido.pos);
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
    if (!bloque) ancla.current = i;
    caja.current?.focus({ preventScroll: true });
    setRango((r) => {
      if (!r) return { desde: i, hasta: i };
      if (r.desde === i && r.hasta === i) return null;
      return i < r.desde ? { desde: i, hasta: r.hasta } : { desde: r.desde, hasta: i };
    });
  };

  const marcarHasta = (i: number) => {
    setSitio(null);
    setRango({ desde: Math.min(i, ancla.current), hasta: Math.max(i, ancla.current) });
    mesa.irA(i, 'acordes');
    caja.current?.focus({ preventScroll: true });
    caja.current?.querySelector(`[data-fila="${i}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const marcarBloque = (i: number) => {
    const r = bloqueDe(tipos, i);
    ancla.current = r.desde;
    setSitio(null);
    setRango(r);
    mesa.irA(r.desde, 'acordes');
    caja.current?.focus({ preventScroll: true });
  };

  const borrarMarcado = () => {
    if (!bloque) return;
    mesa.cambiar(borrarBloque(texto, bloque));
    setRango(null);
  };
  const mover = (r: Rango, dir: -1 | 1) => {
    const m = moverBloque(texto, r, dir);
    if (!m) return;
    mesa.cambiar(m.cambios);
    setSitio(null);
    setRango(m.rango);
    requestAnimationFrame(() => caja.current?.querySelector(`[data-fila="${dir < 0 ? m.rango.desde : m.rango.hasta}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  /** Lo que se copia: lo marcado, el acorde elegido o el verso en el que se está. */
  const paraCopiar = (): { texto: string; dice: string } | null => {
    if (bloque) {
      const t = lineas.slice(bloque.desde, bloque.hasta + 1).join('\n');
      entero = esBloqueEntero(tipos, bloque) ? t : '';
      return { texto: t, dice: 'Líneas copiadas, con sus acordes.' };
    }
    if (!elegido) return null;
    if (nombreElegido) return { texto: `[${nombreElegido}]`, dice: `${mostrar(nombreElegido, notacion)} copiado. Elige otra sílaba y pega.` };
    return { texto: lineas[elegido.linea], dice: 'Verso copiado, con sus acordes.' };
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
  const anadir = (que: 'verso' | 'blanco' | 'repetir') => {
    const i = meter({ verso: [NUEVO], blanco: [''], repetir: ['', '{chorus}'] }[que]);
    if (que === 'verso') editarLetra(i, 'todo');
  };

  // ── Arreglos y comentarios ──

  const enNota = nota !== null || (editando !== null && ['arreglo', 'rotulo'].includes(tipos[editando]?.tipo));
  /** Abre el campo encima de esa línea. */
  const anotar = (i: number, que: Nota) => {
    callar();
    const ahora = mesa.texto.split('\n');
    const antes = sitioNota(clasificar(ahora), i, que);
    setRango(null);
    setEditando(null);
    setNota({ que, antes, raw: ahora[antes] });
    requestAnimationFrame(() => caja.current?.querySelector('.campo-nota')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  /** Al poner una línea encima, lo elegido baja con su verso. */
  const correrSitio = (desde: number, cuanto: number) => setSitio((x) => (x && x.linea >= desde ? { ...x, linea: x.linea + cuanto } : x));
  const guardarNota = (v: string | null) => {
    const n = nota;
    setNota(null);
    caja.current?.focus({ preventScroll: true });
    if (!n || !v?.trim()) return;
    const ahora = mesa.texto.split('\n');
    // Mientras tanto otra persona puede haber movido el verso.
    const antes = ahora[n.antes] === n.raw ? n.antes : ahora.indexOf(n.raw);
    if (antes < 0) return avisar('Otra persona acaba de cambiar ese verso. Vuelve a ponerlo donde vaya.', undefined, true);
    mesa.cambiar(insertarAntes(mesa.texto, antes, [lineaNota(n.que, v)]));
    correrSitio(antes, 1);
  };
  const empezarNotas = (que: Nota) => {
    callar();
    if (fila) soltarFila();
    setRango(null);
    setAnota({ que, sello: '' });
    caja.current?.focus({ preventScroll: true });
  };
  /** Un toque anotando seguido. */
  const anotarEn = (i: number) => {
    const ts = clasificar(mesa.texto.split('\n'));
    if (!anota || !anotable(ts[i])) return;
    if (ts[i].tipo === 'letra') setSitio({ linea: i, pos: 0, acorde: null });
    mesa.irA(i, 'acordes');
    if (!anota.sello.trim()) return anotar(i, anota.que);
    const habia = ts.length;
    mesa.cambiar(alternarNota(mesa.texto, i, anota.que, anota.sello));
    correrSitio(i, mesa.state.doc.lines - habia);
    caja.current?.focus({ preventScroll: true });
  };
  /** Desde el teclado o el menú: en el verso en el que se está. Si ya tiene uno, se abre ese. */
  const anotarAqui = (que: Nota) => {
    if (editando !== null && tipos[editando]?.tipo === 'letra') {
      const c = campo.current;
      if (!c) return;
      const raw = aplicar(lineas[editando], cambiarLetra(lineas[editando], c.leer().valor));
      if (!c.leer().valor.trim() || raw === NUEVO) return;
      c.soltar();
      if (raw !== lineas[editando]) cambiarEntera(editando, 1, [raw]);
      setSitio({ linea: editando, pos: 0, acorde: null });
      return anotar(editando, que);
    }
    const i = bloque ? tipos.findIndex((t, k) => k >= bloque.desde && k <= bloque.hasta && anotable(t)) : elegido?.linea ?? -1;
    if (i < 0) return empezarNotas(que);
    const suya = notaPuesta(tipos, i, que);
    if (suya === null) return anotar(i, que);
    setRango(null);
    setEditando(suya);
  };
  const anotarAquiRef = useRef(anotarAqui);
  anotarAquiRef.current = anotarAqui;
  // Valen también sin haber tocado antes la letra, y escribiéndola.
  useEffect(() => {
    const t = (e: globalThis.KeyboardEvent) => {
      const que = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey ? ({ KeyA: 'arreglo', KeyC: 'comentario' } as const)[e.code as 'KeyA'] : undefined;
      const en = e.target as Element;
      if (!que || document.querySelector('dialog[open]') || (en.closest('input,textarea,select,.cm-editor') && !en.closest('.campo-letra'))) return;
      e.preventDefault();
      e.stopPropagation();
      anotarAquiRef.current(que);
    };
    window.addEventListener('keydown', t, true);
    return () => window.removeEventListener('keydown', t, true);
  }, []);
  const quitarNota = (i: number) => {
    mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i }));
    correrSitio(i, -1);
    caja.current?.focus({ preventScroll: true });
  };
  const pegar = (pegado: string) => {
    const t = pegado.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
    if (!t) return;
    // Un acorde suelto va a la sílaba elegida.
    const uno = /^\[([^\]\n]+)\]$/.exec(t);
    if (uno && elegido) return poner(ponerBien(uno[1]));
    const { cambios, rango: r } = pegarTras(texto, sitioNuevo(), ponerBienTexto(t).split('\n').map((l) => l.trimEnd()), t === entero.trim());
    if (r.hasta < r.desde) return;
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

  const editarLetra = (i: number, donde: number | 'todo' | null = null) => {
    // Un emoji ocupa dos: el cursor del campo va por unidades, no por letras.
    const pos = typeof donde === 'number' ? leerLinea(mesa.state.doc.line(i + 1).text).letras.slice(0, donde).reduce((n, x) => n + x.ch.length, 0) : donde;
    setCursorCampo(pos);
    setVueltaCampo((n) => n + 1);
    setEditando(i);
    mesa.irA(i, 'acordes');
  };
  const cambiarEntera = (i: number, cuantas: number, nuevas: string[]) => {
    const from = inicios(lineas)[i];
    mesa.cambiar([{ from, to: from + lineas.slice(i, i + cuantas).join('\n').length, insert: nuevas.join('\n') }]);
  };
  /** Partir el verso, juntarlo con el de al lado o pasarlo a texto, con lo que lleve escrito. */
  const ordenarCampo = (que: OrdenCampo): boolean => {
    const c = campo.current;
    const i = editando;
    if (!c || i === null) return false;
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
      if (raw !== lineas[i]) cambiarEntera(i, 1, [raw]);
      setEditando(null);
      setLibre({ desde: i, hasta: i });
      return true;
    }
    const a = que === 'antes' ? i - 1 : i;
    if (tipos[a]?.tipo !== 'letra' || tipos[a + 1]?.tipo !== 'letra') return false;
    const [x, y] = que === 'antes' ? [lineas[a], raw] : [raw, lineas[a + 1]];
    c.soltar();
    cambiarEntera(a, 2, [juntarVersos(x, y)]);
    editarLetra(a, leerLinea(x.trimEnd()).letras.length);
    return true;
  };
  const pegarEnCampo = (i: number, { valor, desde, hasta }: Campo, t: string) => {
    campo.current?.soltar();
    const nuevas = pegarEnVerso(lineas[i], valor, desde, hasta, t);
    cambiarEntera(i, 1, nuevas);
    setEditando(null);
    ancla.current = i;
    if (nuevas.length > 1) setRango({ desde: i, hasta: i + nuevas.length - 1 });
    else setSitio({ linea: i, pos: 0, acorde: null });
    caja.current?.focus({ preventScroll: true });
  };

  const guardarCampo = (i: number, v: string | null, sigue: 0 | 1 | -1, donde?: number) => {
    setEditando(null);
    const t = tipos[i];
    if (t.tipo === 'letra' && lineas[i] === NUEVO && (v === null || !v.trim())) {
      mesa.cambiar(borrarLineas(texto, { desde: i, hasta: i }));
      caja.current?.focus({ preventScroll: true });
      return;
    }
    if (v !== null) {
      // Sin letra: si tenía acordes se quedan ellos solos, y si no, se va el verso.
      if (t.tipo === 'letra' && (v.trim() || lineas[i].includes('['))) mesa.cambiarLinea(i, cambiarLetra(lineas[i], v.trim() ? v : ''));
      else if (!v.trim()) return quitarNota(i);
      else mesa.cambiarLinea(i, cambiarValor(lineas[i], v));
    } else if ((t.tipo === 'arreglo' || t.tipo === 'rotulo') && !t.texto) return quitarNota(i);
    if (sigue) {
      const letras = tipos.flatMap((x, k) => (x.tipo === 'letra' ? [k] : []));
      const otra = letras[letras.indexOf(i) + sigue];
      if (otra !== undefined) {
        editarLetra(otra, donde === undefined ? null : Math.min(donde, leerLinea(mesa.state.doc.line(otra + 1).text).letras.length));
      }
    } else caja.current?.focus({ preventScroll: true });
  };

  const pintar = (t: TipoLinea, i: number) => {
    const enEdicion = editando === i;
    switch (t.tipo) {
      case 'letra':
        if (enEdicion) return <CampoLetra key={vueltaCampo} valor={textoDe(leerLinea(lineas[i]))} cursor={cursorCampo} manejo={campo} alSalir={(v, s, c) => guardarCampo(i, v, s, c)} ordenar={ordenarCampo} alPegar={(c, x) => pegarEnCampo(i, c, x)} />;
        return (
          <div data-verso={i} className={sinAcordes.has(i) ? 'caja-verso con-oferta' : 'caja-verso'}>
            {sinAcordes.has(i) && <button type="button" className="oferta" onClick={(e) => {
              e.stopPropagation();
              pegarArmonia(sinAcordes.get(i), bloqueDe(tipos, i));
            }}><WandSparkles size={15} />Ponerle los acordes de arriba</button>}
            <Verso raw={lineas[i]} n={i} notacion={notacion}
              elegido={elegido?.linea === i ? elegido.acorde : null}
              cursor={elegido?.linea === i && elegido.acorde === null ? elegido.pos : null}
              destino={arrastre?.destino?.linea === i ? arrastre.destino.pos : apunta?.linea === i ? apunta.pos : escribe && elegido?.linea === i && elegido.acorde === null ? elegido.pos : null}
              asoma={fila && !arrastre && apunta?.linea === i ? mostrar(tocaAhora(fila), notacion) : elegido?.linea === i && elegido.acorde === null ? escribe : undefined}
              escribe={elegido?.linea === i ? escribe : undefined}
              cortes={enMovil.get(i)?.raw === lineas[i] ? enMovil.get(i)?.cortes.join() || undefined : undefined}
              levantado={arrastre?.de?.linea === i ? arrastre.de.i : null} />
          </div>
        );
      case 'blanco':
        return <div className="blanco" />;
      case 'abre':
        return <button type="button" className="cabeza-seccion" title="Marcar entero" onClick={() => marcarBloque(i)}>{t.etiqueta || ROTULO[t.seccion]}</button>;
      case 'cierra':
        return null;
      case 'repite':
        return <div className="repite">Se repite el {(t.etiqueta || 'estribillo').toLowerCase()}</div>;
      case 'rotulo':
      case 'arreglo':
        if (enEdicion) return <CampoNota que={t.tipo === 'arreglo' ? 'arreglo' : 'comentario'} valor={t.texto} alSalir={(v) => guardarCampo(i, v, 0)} />;
        return (
          <div className="nota-puesta">
            <button type="button" className={t.tipo} onClick={() => { mesa.irA(i, 'acordes'); setEditando(i); }}>{t.texto || 'Sin texto'}</button>
            <button type="button" className="icono quita-nota" aria-label={`Quitar «${t.texto}»`} title="Quitar" onClick={() => quitarNota(i)}><X size={16} /></button>
          </div>
        );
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

  const paleta = useMemo(() => {
    const usados = acordesUsados(texto);
    return [...usados, ...acordesDelTono(dato(texto, 'key')).filter((a) => !usados.includes(a))].slice(0, 16);
  }, [texto]);

  // Al empezar a editar, que se vea la línea.
  useLayoutEffect(() => {
    if (editando !== null) caja.current?.querySelector(`[data-fila="${editando}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [editando]);

  /** En columnas, una estrofa no se parte entre dos. Una sección y lo que la anuncia van juntas. */
  const grupos = useMemo(() => {
    const out: number[][] = [];
    let dentro = false;
    tipos.forEach((t, i) => {
      const antes = tipos[i - 1]?.tipo;
      if (!out.length || (!dentro && ((t.tipo !== 'blanco' && antes === 'blanco') || (t.tipo === 'abre' && antes !== 'rotulo' && antes !== 'arreglo')))) out.push([]);
      out.at(-1)?.push(i);
      if (t.tipo === 'abre') dentro = true;
      if (t.tipo === 'cierra') dentro = false;
    });
    return out;
  }, [tipos]);

  let enSeccion = '';
  return (
    <div className="acordes" onPointerDown={bajar}>
      {/* biome-ignore lint: el contenedor recibe el teclado de toda la vista */}
      <div className={anota ? 'letra anotando' : 'letra'} ref={caja} tabIndex={0} role="application" aria-label="Acordes sobre la letra" onKeyDown={teclas} onClick={tocar}
        onPointerMove={fila ? apuntar : undefined} onPointerLeave={fila ? () => setApunta(null) : undefined}
        onPaste={(e) => {
          if ((e.target as Element).closest('input,textarea')) return;
          e.preventDefault();
          pegar(e.clipboardData.getData('text/plain'));
        }}
        onCopy={(e) => {
          const c = (e.target as Element).closest('input,textarea') ? null : paraCopiar();
          if (!c) return;
          e.preventDefault();
          e.clipboardData.setData('text/plain', c.texto);
          avisar(c.dice);
        }}
        onCut={(e) => {
          const c = (e.target as Element).closest('input,textarea') ? null : paraCopiar();
          if (!c) return;
          e.preventDefault();
          e.clipboardData.setData('text/plain', c.texto);
          if (bloque) borrarMarcado();
          else if (nombreElegido) quitar();
          else if (elegido) mesa.cambiar(borrarLineas(texto, { desde: elegido.linea, hasta: elegido.linea }));
          avisar('Cortado. Elige dónde va y pega.');
        }}>
        <div className="columnas" style={columnas > 1 ? { columnCount: columnas } : undefined}>
        {grupos.map((g, k) => <div className="de-una" key={k}>{g.map((i) => {
          const t = tipos[i];
          if (t.tipo === 'abre') enSeccion = t.seccion;
          const enLibre = libre && i >= libre.desde && i <= libre.hasta;
          const contenido = !enLibre ? pintar(t, i) : i === libre.desde ? <CampoLibre rango={libre} notacion={notacion} manejo={campoLibre} cerrar={() => { setLibre(null); caja.current?.focus({ preventScroll: true }); }} /> : null;
          const clase = ['fila', enSeccion && `en-${enSeccion}`, bloque && i >= bloque.desde && i <= bloque.hasta && 'marcada', i === activa && quien !== '' && 'activa', t.tipo === 'letra' && dudosas.has(lineas[i]) && 'dudosa'];
          if (t.tipo === 'cierra') enSeccion = '';
          if (contenido === null || (i < primera && !enLibre)) return null;
          const sePuede = anotable(t) && editando !== i && !enLibre;
          const estrofa = enMovil.get(i)?.raw === lineas[i] ? enMovil.get(i)?.estrofa : '';
          return (
            <Fragment key={i}>
            {nota?.antes === i && <div className={clase.slice(0, t.tipo === 'abre' ? 1 : 2).filter(Boolean).join(' ')}><span className="asa" /><CampoNota key={nota.que} que={nota.que} valor="" alSalir={guardarNota} /></div>}
            <div className={clase.filter(Boolean).join(' ')} data-fila={i} data-anota={anota && sePuede && !nota ? anota.sello.trim() || QUE[anota.que] : undefined}>
              <button type="button" className="asa" tabIndex={-1} aria-label={`Marcar la línea ${i + 1}`} aria-pressed={!!bloque && i >= bloque.desde && i <= bloque.hasta}
                title="Marcar. Arrastra para marcar varias; doble clic, la estrofa entera"
                onClick={(e) => {
                  e.stopPropagation();
                  if (movido.current) return;
                  if (e.shiftKey && (bloque || elegido)) {
                    if (!bloque) ancla.current = elegido?.linea ?? i;
                    marcarHasta(i);
                  } else if (e.detail === 2) marcarBloque(i);
                  else marcarLinea(i);
                }} />
              {contenido}
              {estrofa && <span className="n-estrofa" aria-hidden="true">{estrofa}</span>}
              {/* Entre un verso y el de encima, solo con el ratón ahí. */}
              {sePuede && !anota && !fila && !nota && !toca && !arrastre && !bloque && (
                <div className="al-pasar">
                  {(['arreglo', 'comentario'] as const).map((q) => <button type="button" key={q} tabIndex={-1} title={`${QUE[q]} encima (${conTeclas('Alt', q === 'arreglo' ? 'A' : 'C')})`} onClick={(e) => { e.stopPropagation(); anotar(i, q); }}><Plus size={13} />{QUE[q]}</button>)}
                </div>
              )}
            </div>
            </Fragment>
          );
        })}</div>)}
        </div>
        <div className={columnas > 1 ? 'cola corta' : 'cola'} />
      </div>

      {/* Con algo marcado o escribiéndose, pulsar un mando no le quita el teclado a la letra. */}
      <div className={!inicio ? 'mandos' : `mandos repartidos ${mide >= 1150 ? 'en-dos' : mide >= 900 ? 'en-dos media' : 'en-tres'}`} onMouseDown={bloque || editando !== null || libre ? (e) => e.preventDefault() : undefined} onKeyDown={(e) => {
          if (e.key !== 'Escape' || !bloque || e.target instanceof HTMLInputElement) return;
          setRango(null);
          caja.current?.focus({ preventScroll: true });
        }}>
        <div className="linea-mandos">
        {inicio && <div className="fila-mandos inicio">{inicio}<span className="corte" /></div>}
        <div className="modo">
        {toca ? (
          <div className="fila-mandos">
            <button type="button" className="icono principal" aria-label="Parar" title="Parar (espacio)" onClick={callar}><Square size={15} fill="currentColor" /></button>
            <Pestanas nombre="Velocidad" valor={velocidad} opciones={VELOCIDADES} cambiar={(v) => { setVelocidad(v); toca.ritmo(Number(v)); caja.current?.focus({ preventScroll: true }); }} />
          </div>
        ) : libre ? (
          <div className="fila-mandos">
            <button type="button" className="con-texto" title="Listo (Ctrl+Intro)" onClick={() => campoLibre.current?.guardar()}><Check size={17} /><span>Listo</span></button>
            <button type="button" className="con-texto" title="Dejarlo como estaba (Esc)" onClick={() => campoLibre.current?.dejar()}><X size={17} /><span>Dejarlo</span></button>
            <span className="nota">Los acordes, entre corchetes. Valen en minúscula: [em]</span>
          </div>
        ) : editando !== null && tipos[editando]?.tipo === 'letra' ? (
          <div className="fila-mandos">
            <button type="button" className="con-texto" title="Partir el verso por el cursor (Mayús+Intro)" onClick={() => ordenarCampo('partir')}><Split size={17} /><span>Partir aquí</span></button>
            <button type="button" className="con-texto" title="Juntar con el verso siguiente (Supr al final)" disabled={tipos[editando + 1]?.tipo !== 'letra'} onClick={() => ordenarCampo('despues')}><Combine size={17} /><span>Juntar</span></button>
            <button type="button" className="con-texto" title="Escribir también los acordes" onClick={() => ordenarCampo('acordes')}><Brackets size={17} /><span>Con acordes</span></button>
          </div>
        ) : bloque ? (
          <div className="fila-mandos de-bloque">
            <button type="button" className="icono" aria-label="Quitar la marca" onClick={() => setRango(null)}><X size={18} /></button>
            <button type="button" className="icono" aria-label="Oír lo marcado con guitarra" title="Oír lo marcado con guitarra (espacio)" onClick={oir}><Play size={18} /></button>
            {!esBloqueEntero(tipos, bloque) && <button type="button" onClick={() => marcarBloque(bloque.desde)}>Bloque entero</button>}
            <button type="button" aria-pressed={queSeccion === 'estribillo'} onClick={() => seccionar('estribillo')}>Estribillo</button>
            <button type="button" aria-pressed={queSeccion === 'puente'} onClick={() => seccionar('puente')}>Puente</button>
            <span className="corte" />
            <button type="button" title="Cambiar la letra y los acordes como texto" onClick={() => { setLibre(bloque); setRango(null); }}>Escribir</button>
            {copiado && <button type="button" title={`Los de «${copiado.texto}…»`} onClick={() => pegarArmonia()}><ClipboardPaste size={16} /> Poner acordes</button>}
            <Menu ancho={340} etiqueta="Los acordes de lo marcado" boton={<>Acordes<ChevronDown size={14} /></>}>
              {(cerrar) => {
                const y = (f: () => void) => () => { cerrar(); f(); };
                return (
                  <>
                    <Opcion icono={<Shuffle size={17} />} nota="Se quitan, y cada clic en la letra pone el siguiente" onClick={y(recolocar)}>Recolocarlos todos</Opcion>
                    <Opcion icono={<ChevronLeft size={17} />} nota="Alt + ←" onClick={() => correr(-1)}>Todos una sílaba antes</Opcion>
                    <Opcion icono={<ChevronRight size={17} />} nota="Alt + →" onClick={() => correr(1)}>Todos una sílaba después</Opcion>
                    <hr />
                    {modelo && <Opcion icono={<WandSparkles size={17} />} onClick={y(() => pegarArmonia(lineas.slice(modelo.desde, modelo.hasta + 1).filter((_, k) => tipos[modelo.desde + k].tipo === 'letra')))}>Poner los de arriba</Opcion>}
                    <Opcion icono={<Copy size={17} />} nota="Para ponerlos en otra estrofa u otra canción" onClick={y(() => {
                      const l = lineas.slice(bloque.desde, bloque.hasta + 1).filter((_, k) => tipos[bloque.desde + k].tipo === 'letra');
                      if (!l.length) return avisar('Ahí no hay versos con acordes.');
                      guardados = { texto: textoDe(leerLinea(l[0])).trim().slice(0, 24), lineas: l };
                      setCopiado(guardados);
                      setRango(null);
                      avisar('Acordes copiados. Marca otra estrofa, también de otra canción, y pulsa «Poner acordes».');
                    })}>Copiar solo los acordes</Opcion>
                    <hr />
                    <Opcion icono={<Trash2 size={17} />} peligro onClick={y(() => mesa.cambiar(cambiarVersos(texto, bloque.desde, bloque.hasta, quitarTodos)))}>Quitarlos todos</Opcion>
                  </>
                );
              }}
            </Menu>
            <span className="corte" />
            <button type="button" className="icono" aria-label="Subir" title="Subir (Alt+↑)" onClick={() => mover(bloque, -1)}><ArrowUp size={18} /></button>
            <button type="button" className="icono" aria-label="Bajar" title="Bajar (Alt+↓)" onClick={() => mover(bloque, 1)}><ArrowDown size={18} /></button>
            <button type="button" className="icono" aria-label="Duplicar" title="Duplicar (Ctrl+D)" onClick={() => mesa.cambiar(duplicar(texto, bloque))}><CopyPlus size={18} /></button>
            <button type="button" className="icono" aria-label="Copiar las líneas" title="Copiar las líneas (Ctrl+C). Con Ctrl+X se cortan y con Ctrl+V se pegan" onClick={() => { const c = paraCopiar(); if (c) navigator.clipboard.writeText(c.texto).then(() => avisar(c.dice), () => avisar('El navegador no ha dejado copiar.', undefined, true)); }}><Copy size={18} /></button>
            <button type="button" className="icono peligro" aria-label="Borrar líneas" onClick={borrarMarcado}><Trash2 size={18} /></button>
          </div>
        ) : anota ? (
          <div className="fila-mandos de-notas">
            <button type="button" className="icono" aria-label="Terminar" title="Terminar (Esc)" onClick={() => { setAnota(null); caja.current?.focus({ preventScroll: true }); }}><X size={18} /></button>
            <Pestanas nombre="Qué se pone" valor={anota.que} opciones={[['arreglo', 'Arreglos'], ['comentario', 'Comentarios']]} cambiar={(que) => setAnota({ que, sello: '' })} />
            <input className="sello" value={anota.sello} placeholder="El mismo en varios sitios" aria-label="Texto que se repite en cada toque" autoComplete="off" enterKeyHint="done" onChange={(e) => setAnota({ ...anota, sello: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); if (e.key === 'Escape') setAnota({ ...anota, sello: '' }); caja.current?.focus({ preventScroll: true }); } }} />
            <span className="nota">{anota.sello.trim() ? 'Cada toque lo pone o lo quita.' : 'Toca el verso que lo lleva.'}</span>
          </div>
        ) : (
          <div className="fila-mandos">
            <button type="button" className="icono" aria-label="Oír los acordes con guitarra" title="Oír los acordes con guitarra, desde aquí (espacio)" onClick={oir}><Play size={18} /></button>
            <span className="corte" />
            <button type="button" className="icono" aria-label="Llevar a la sílaba anterior" disabled={!elegido} onClick={() => empujar(-1, false)}><ChevronLeft size={20} /></button>
            <button type="button" className="icono" aria-label="Llevar a la sílaba siguiente" disabled={!elegido} onClick={() => empujar(1, false)}><ChevronRight size={20} /></button>
            <button type="button" className="icono" aria-label="Editar la letra" disabled={!elegido} title="Editar la letra (doble clic en ella)" onClick={() => elegido && editarLetra(elegido.linea, elegido.pos)}><Pencil size={17} /></button>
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
              <input ref={campoOtro} value={otro} onChange={(e) => setOtro(e.target.value)} placeholder={pideFila ? 'SOL RE mim DO' : 'Otro acorde'} aria-label="Escribir un acorde, o varios seguidos" title="Un acorde, o varios: «Sol Re Mim Do»"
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
                    <Opcion icono={<Captions size={17} />} nota={<>«Entra el coro», «solo guitarra»<span className="solo-teclado"> · {conTeclas('Alt', 'A')}</span></>} onClick={y(() => anotarAqui('arreglo'))}>Arreglo</Opcion>
                    <Opcion icono={<MessageSquareText size={17} />} nota={<>«Intro», «Final»<span className="solo-teclado"> · {conTeclas('Alt', 'C')}</span></>} onClick={y(() => anotarAqui('comentario'))}>Comentario</Opcion>
                    <Opcion icono={<Music size={17} />} onClick={y(() => setPartitura({ cual: null, linea: sitioNuevo() + 1 }))}>Partitura</Opcion>
                  </>
                );
              }}
            </Menu>
            <button type="button" className="con-texto abre-notas" title="Poner o quitar arreglos y comentarios, uno en cada toque" onClick={() => empezarNotas('arreglo')}><Captions size={17} /><span>Arreglos</span></button>
          </div>
        )}
        </div>
        {fin && <div className="fila-mandos fin">
          <button type="button" className="icono" aria-pressed={conCortes} aria-label="Cortes del móvil" title="Ver por dónde parte el móvil cada verso" onClick={() => setConCortes(!conCortes)}><CornerDownLeft size={18} /></button>
          {caben > 1 && <button type="button" className="icono" aria-pressed={enColumnas} aria-label="En columnas" title="La letra en columnas" onClick={() => setEnColumnas(!enColumnas)}><Columns2 size={18} /></button>}
          {fin}
        </div>}
        </div>
        {!bloque && editando === null && !libre && !toca && anota && (
          <div className="pildoras de-sello" role="group" aria-label="Las que más se usan">
            {lasUsadas(anota.que).slice(0, 8).map((x) => <button type="button" key={x} className="pildora" aria-pressed={anota.sello === x} onClick={() => { setAnota({ ...anota, sello: anota.sello === x ? '' : x }); caja.current?.focus({ preventScroll: true }); }}>{x}</button>)}
          </div>
        )}
        {!bloque && editando === null && !libre && fila && (
          <div className="paleta en-fila" ref={tira} role="group" aria-label="Acordes en fila: cada clic en la letra pone el siguiente">
            <button type="button" className="icono" aria-label="Dejar la fila" title="Dejar la fila (Esc)" onClick={soltarFila}><X size={18} /></button>
            {fila.acordes.map((a, k) => (
              <button type="button" key={k} aria-pressed={k === fila.i} title="Seguir por este" onClick={() => { setFila(saltarA(fila, k)); caja.current?.focus({ preventScroll: true }); }}>
                {suenan && k < 9 && <kbd aria-hidden="true">{k + 1}</kbd>}{mostrar(a, notacion)}
              </button>
            ))}
          </div>
        )}
        {!bloque && editando === null && !libre && !fila && !anota && (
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
