/** Piezas que se usan en todas las pantallas. */
import { Check, Plus, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { tinte } from '../colores';
import type { Etiqueta } from '../motor/catalogo';
import { llano, slug } from '../motor/titulos';
import { type Seccion, SECCIONES } from '../secciones';

/** Un botón que abre un panel pegado a él. Se cierra al tocar fuera o con Esc. */
export function Menu({ boton, etiqueta, children, clase, disabled, ancho }: {
  boton: ReactNode; etiqueta?: string; children: (cerrar: () => void) => ReactNode; clase?: string; disabled?: boolean; ancho?: number;
}) {
  const [abierto, setAbierto] = useState(false);
  const b = useRef<HTMLButtonElement>(null);
  const p = useRef<HTMLDivElement>(null);
  const cerrar = () => {
    setAbierto(false);
    b.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    const el = p.current;
    if (!abierto || !el || !b.current) return;
    el.showPopover();
    const colocar = () => {
      if (!b.current) return;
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
    (el.querySelector<HTMLElement>('[data-foco]') ?? el.querySelector<HTMLElement>('input:not([type=checkbox]),[aria-checked=true]') ?? el.querySelector<HTMLElement>('button:not(:disabled),select'))?.focus({ preventScroll: true });
    const o = new ResizeObserver(colocar);
    o.observe(el);
    return () => o.disconnect();
  }, [abierto]);
  return (
    <>
      <button ref={b} type="button" className={clase} title={etiqueta} aria-haspopup="true" aria-expanded={abierto} disabled={disabled}
        onClick={(e) => { e.stopPropagation(); setAbierto(!abierto); }}>{boton}</button>
      {abierto && (
        <div ref={p} popover="auto" className="menu" style={ancho ? { width: `min(${ancho}px, calc(100vw - 16px))` } : undefined}
          onToggle={(e) => { if (e.newState === 'closed') setAbierto(false); }}
          onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || (e.target as Element).matches('select')) return;
            const bs = [...(p.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input') ?? [])];
            const i = bs.indexOf(document.activeElement as HTMLElement);
            e.preventDefault();
            bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus();
          }}>
          {children(cerrar)}
        </div>
      )}
    </>
  );
}

export function Opcion({ children, icono, elegida, peligro, disabled, onClick, nota }: {
  children: ReactNode; icono?: ReactNode; elegida?: boolean; peligro?: boolean; disabled?: boolean; onClick: () => void; nota?: ReactNode;
}) {
  return (
    <button type="button" className={peligro ? 'opcion peligro' : 'opcion'} disabled={disabled} aria-checked={elegida} role={elegida === undefined ? undefined : 'menuitemradio'} onClick={onClick}>
      {icono}<span>{children}{nota && <small>{nota}</small>}</span>{elegida && <Check size={17} />}
    </button>
  );
}

export function Dialogo({ titulo, cerrar, children, pie, ancho = 560, clase = '' }: { titulo: string; cerrar: () => void; children: ReactNode; pie?: ReactNode; ancho?: number; clase?: string }) {
  const d = useRef<HTMLDialogElement>(null);
  const id = useId();
  const ref = useRef(cerrar);
  ref.current = cerrar;
  // De «layout»: así se cierra antes de quitarlo de la página, y el foco vuelve a quien lo abrió.
  useLayoutEffect(() => {
    const el = d.current;
    el?.showModal();
    // El navegador se va al primer botón, que es el de cerrar: mejor a donde se escribe.
    el?.querySelector<HTMLElement>('[data-foco]')?.focus();
    return () => el?.close();
  }, []);
  return (
    <dialog ref={d} className={`dialogo ${clase}`} aria-labelledby={id} style={{ width: `min(${ancho}px, 100vw)` }}
      onCancel={(e) => { e.preventDefault(); ref.current(); }} onPointerDown={(e) => { if (e.target === d.current) ref.current(); }}>
      <header><h2 id={id}>{titulo}</h2><button type="button" className="icono" aria-label="Cerrar" onClick={cerrar}><X size={20} /></button></header>
      <div className="dentro">{children}</div>
      {pie && <footer>{pie}</footer>}
    </dialog>
  );
}

export function Pestanas<T extends string>({ valor, opciones, cambiar, nombre }: { valor: T; opciones: [T, ReactNode][]; cambiar: (v: T) => void; nombre: string }) {
  return (
    <div className="vistas" role="group" aria-label={nombre}>
      {opciones.map(([v, n]) => <button type="button" key={v} aria-pressed={v === valor} onClick={() => cambiar(v)}>{n}</button>)}
    </div>
  );
}

/** Un número que se cambia tocándolo. Enter lo pone. */
export function Numero({ valor, poner, etiqueta, min = 0, max = 999 }: { valor: number | null; poner: (n: number) => void; etiqueta: string; min?: number; max?: number }) {
  const [edita, setEdita] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (edita) ref.current?.select(); }, [edita]);
  if (!edita) return <button type="button" className="numero" aria-label={`${etiqueta}: ${valor ?? 'sin número'}. Cambiar`} title="Cambiar el número" onClick={(e) => { e.stopPropagation(); setEdita(true); }}>{valor ?? '?'}</button>;
  const fin = (v: string) => {
    const n = Number.parseInt(v, 10);
    setEdita(false);
    if (Number.isFinite(n) && n >= min && n <= max && n !== valor) poner(n);
  };
  return (
    <input ref={ref} className="numero" inputMode="numeric" defaultValue={valor ?? ''} aria-label={etiqueta} onClick={(e) => e.stopPropagation()}
      onBlur={(e) => fin(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') fin(e.currentTarget.value);
        if (e.key === 'Escape') setEdita(false);
      }} />
  );
}

/**
 * Elegir etiquetas para una o varias canciones. `puestas` dice en cuántas está
 * cada una; las que solo están en algunas salen a medias.
 */
export function ElegirEtiquetas({ todas, puestas, total, sugeridas = [], cambiar }: {
  todas: Etiqueta[]; puestas: Map<string, number>; total: number; sugeridas?: Etiqueta[]; cambiar: (slug: string, pon: boolean) => void;
}) {
  const [q, setQ] = useState('');
  const k = llano(q.trim());
  const lista = useMemo(() => {
    const orden = (e: Etiqueta) => (puestas.get(e.slug) ? 0 : 1);
    return todas.filter((e) => !k || llano([e.label, e.slug, ...e.alias].join(' ')).includes(k)).sort((a, b) => orden(a) - orden(b)).slice(0, 80);
    // El orden no salta mientras se marcan: solo al buscar.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [todas, k]);
  const nueva = slug(q);
  const existe = todas.some((e) => e.slug === nueva || e.alias.includes(nueva));
  const pone = (s: string) => cambiar(s, (puestas.get(s) ?? 0) < total);
  const boton = (e: Etiqueta) => {
    const n = puestas.get(e.slug) ?? 0;
    return (
      <button type="button" key={e.slug} className="opcion" role="menuitemcheckbox" aria-checked={n === total ? true : n ? 'mixed' : false} onClick={() => pone(e.slug)}>
        <span className="casilla" /><span>{e.emoji} {e.label}</span><small>{e.canciones.length}</small>
      </button>
    );
  };
  return (
    <div className="elige-tags">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar o crear" aria-label="Buscar o crear una etiqueta"
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const s = lista[0] && (existe || !nueva || k.length < 3) ? lista[0].slug : nueva;
          if (s) pone(s);
          setQ('');
        }} />
      {!k && sugeridas.length > 0 && (
        <div className="sugeridas" role="group" aria-label="Le pueden ir bien">
          {sugeridas.map((e) => <button type="button" key={e.slug} className="pildora" onClick={() => pone(e.slug)}><Plus size={14} />{e.label}</button>)}
        </div>
      )}
      <div className="lista-tags">
        {lista.map(boton)}
        {nueva && !existe && <button type="button" className="opcion" onClick={() => { pone(nueva); setQ(''); }}><Plus size={17} /><span>Crear «{q.trim()}»</span></button>}
      </div>
    </div>
  );
}

/** La banda de arriba de cada sección: su dibujo, su nombre y su color, y dentro lo que se hace en ella. */
export function Cabecera({ seccion, titulo, color, antes, children }: { seccion: Seccion; titulo?: string; color?: string; antes?: ReactNode; children?: ReactNode }) {
  const { nombre, Icono, color: suyo } = SECCIONES[seccion];
  return (
    <header className="barra tinte" style={tinte(color ?? suyo)}>
      {antes}<h1><Icono aria-hidden />{titulo ?? nombre}</h1>{children}
    </header>
  );
}

export const cuantas = (n: number, uno = 'canción', varias = 'canciones') => `${n} ${n === 1 ? uno : varias}`;

export function Vacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return <div className="vacio-grande"><h2>{titulo}</h2>{children}</div>;
}
