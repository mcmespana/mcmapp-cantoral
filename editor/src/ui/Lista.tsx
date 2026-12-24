import { Search } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { borrador, type Cancion, useMesa } from '../estado';
import { dato } from '../motor/cancion';

const llano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function Lista({ canciones, abrir }: { canciones: Cancion[]; abrir: (c: Cancion) => void }) {
  const mesa = useMesa();
  const [busca, setBusca] = useState('');
  const [solo, setSolo] = useState('todas');
  const q = useDeferredValue(llano(busca.trim()));
  const campo = useRef<HTMLInputElement>(null);
  const indice = useMemo(
    () => canciones.map((c) => {
      const titulo = dato(c.texto, 'title') || c.path;
      return { c, titulo, autor: dato(c.texto, 'artist'), t: llano(titulo), todo: llano(c.texto.replace(/\[[^\]]*\]|<\/?[iub]>/g, '')), pendiente: /x_mcm_revisar/.test(c.texto) };
    }),
    [canciones],
  );
  const vistas = useMemo(() => {
    const r = indice.filter((x) => (!q || x.todo.includes(q)) && (solo === 'todas' || (solo === 'pendientes' ? x.pendiente : solo === 'tocadas' ? borrador(x.c.path) !== null : x.c.categoria === solo)));
    return q ? r.sort((a, b) => Number(b.t.includes(q)) - Number(a.t.includes(q))) : r;
    // `cambiada` hace que «Tocadas» se ponga al día.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [indice, q, solo, mesa.cambiada]);
  const categorias = useMemo(() => [...new Set(canciones.map((c) => c.categoria))], [canciones]);

  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        campo.current?.focus();
        campo.current?.select();
      }
    };
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, []);

  let cat = '';
  return (
    <nav className="lista" aria-label="Canciones">
      <label className="buscar"><Search size={17} aria-hidden /><input ref={campo} type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Título, autor o un trozo de letra" aria-label="Buscar canción" /></label>
      <select aria-label="Qué canciones" value={solo} onChange={(e) => setSolo(e.target.value)}>
        <option value="todas">Todas</option>
        <option value="pendientes">Pendientes de revisar</option>
        <option value="tocadas">Tocadas en esta prueba</option>
        <optgroup label="Categorías">{categorias.map((c) => <option key={c}>{c}</option>)}</optgroup>
      </select>
      <ul>
        {vistas.map(({ c, titulo, autor }) => {
          const nueva = !q && c.categoria !== cat;
          cat = c.categoria;
          return (
            <li key={c.path}>
              {nueva && <h3>{cat}</h3>}
              <button type="button" aria-current={mesa.cancion?.path === c.path || undefined} onClick={() => abrir(c)}>
                <span className="num">{c.numero}</span>
                <span className="tit">{titulo}{autor && <small>{autor}</small>}</span>
                {borrador(c.path) !== null && <span className="tocada" title="Con cambios en esta prueba" />}
              </button>
            </li>
          );
        })}
      </ul>
      {!vistas.length && <p className="vacio">No hay ninguna canción así.</p>}
    </nav>
  );
}
