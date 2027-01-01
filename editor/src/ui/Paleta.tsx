/** Ctrl+K: cualquier canción, repertorio o cosa que se pueda hacer. */
import { CornerDownLeft, ListMusic, Search } from 'lucide-react';
import { type ReactNode, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAlmacen } from '../almacen';
import { colorEvento, tinte } from '../colores';
import { llano } from '../motor/titulos';
import { repertorios } from '../motor/repertorios';
import { abrirCancion, ir } from '../navegar';
import { LetraColor } from './Categorias';

export interface Accion {
  titulo: string;
  icono?: ReactNode;
  /** Otras formas de buscarla. */
  mas?: string;
  hacer: () => void;
}

export function Paleta({ acciones, cerrar }: { acciones: Accion[]; cerrar: () => void }) {
  const a = useAlmacen();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const k = useDeferredValue(llano(q.trim()));
  const d = useRef<HTMLDialogElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const el = d.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const indice = useMemo(() => a.cat.filas.map((f) => ({ f, t: llano(f.titulo), au: llano(f.autor), letra: llano(f.texto.replace(/\[[^\]]*\]|\{[^}]*\}|<\/?[iub]>/g, '')).replace(/\s+/g, ' ') })), [a.cat]);
  const salen = useMemo(() => {
    const partes = k.split(/\s+/).filter(Boolean);
    const casa = (s: string) => partes.every((p) => s.includes(p));
    const acc = acciones.filter((x) => casa(llano(`${x.titulo} ${x.mas ?? ''}`)));
    if (!k) return acc.map((x) => ({ clave: x.titulo, titulo: x.titulo, nota: '', icono: x.icono, hacer: x.hacer }));
    const canciones = indice
      .map((x) => ({ x, n: x.t === k ? 5 : x.t.startsWith(k) ? 4 : casa(x.t) ? 3 : casa(`${x.t} ${x.au}`) ? 2 : k.length > 3 && x.letra.includes(k) ? 1 : 0 }))
      .filter((y) => y.n).sort((p, r) => r.n - p.n).slice(0, 30)
      .map(({ x: { f, letra }, n }) => {
        const at = n === 1 ? letra.indexOf(k) : -1;
        return { clave: f.path, titulo: f.titulo, nota: at >= 0 ? `…${letra.slice(Math.max(0, at - 18), at + k.length + 30)}…` : [`${f.categoria.nombre} ${f.numero ?? ''}`.trim(), f.autor].filter(Boolean).join(', '), icono: <LetraColor letra={f.letra} titulo={f.categoria.nombre} />, hacer: () => abrirCancion(f.path) };
      });
    const packs = repertorios(a.actual).filter((p) => casa(llano(`${p.title} ${p.event ?? ''}`))).slice(0, 6)
      .map((p) => ({ clave: `p:${p.slug}`, titulo: p.title, nota: `Repertorio${p.event ? ` de ${p.event}` : ''}`, icono: <span className="letra-color tinte" style={tinte(colorEvento(a.actual, p.eventId))}><ListMusic size={15} /></span>, hacer: () => ir('repertorio', p.slug) }));
    const accs = acc.slice(0, 6).map((x) => ({ clave: x.titulo, titulo: x.titulo, nota: '', icono: x.icono, hacer: x.hacer }));
    return [...canciones.slice(0, 8), ...accs, ...packs, ...canciones.slice(8)];
  }, [k, indice, acciones, a.actual]);
  const ya = Math.min(i, salen.length - 1);
  useEffect(() => { lista.current?.children[ya]?.scrollIntoView({ block: 'nearest' }); }, [ya]);
  const elegir = (n: number) => {
    const x = salen[n];
    if (!x) return;
    cerrar();
    x.hacer();
  };
  return (
    <dialog ref={d} className="paleta-todo" aria-label="Ir a cualquier sitio" onCancel={(e) => { e.preventDefault(); cerrar(); }} onPointerDown={(e) => { if (e.target === d.current) cerrar(); }}>
      <label className="buscar"><Search size={19} aria-hidden />
        <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder="Canción, repertorio o qué quieres hacer" aria-label="Buscar" role="combobox" aria-expanded aria-controls="paleta-lista" aria-activedescendant={salen.length ? `ir-${ya}` : undefined}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setI((ya + (e.key === 'ArrowDown' ? 1 : -1) + salen.length) % Math.max(1, salen.length));
            } else if (e.key === 'Enter') elegir(ya);
          }} />
      </label>
      <ul id="paleta-lista" ref={lista} role="listbox">
        {salen.map((x, n) => (
          <li key={x.clave} role="none"><button type="button" role="option" id={`ir-${n}`} aria-selected={n === ya} tabIndex={-1} onPointerMove={() => n !== ya && setI(n)} onClick={() => elegir(n)}>
            <span className="dibujo">{x.icono}</span><span className="tit">{x.titulo}{x.nota && <small>{x.nota}</small>}</span>{n === ya && <CornerDownLeft size={16} className="tenue" />}
          </button></li>
        ))}
      </ul>
      {!salen.length && <p className="vacio">No hay nada así.</p>}
    </dialog>
  );
}
