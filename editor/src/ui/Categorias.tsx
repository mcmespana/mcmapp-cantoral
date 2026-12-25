/** Las categorías, siempre a la vista en el escritorio: cada una, un vidrio. Se puede soltar una canción encima. */
import { memo } from 'react';
import type { Catalogo } from '../motor/catalogo';
import { luzDe } from '../motor/colores';

export function Vidrio({ letra }: { letra: string }) {
  return <i className="vidrio" aria-hidden="true">{letra}</i>;
}

export const Categorias = memo(function Categorias({ cat, elegida, cuantas, recibe, elegir }: {
  cat: Catalogo; elegida: string; cuantas: Map<string, number>; recibe: string | null; elegir: (letra: string) => void;
}) {
  const total = [...cuantas.values()].reduce((a, b) => a + b, 0);
  return (
    <nav className="categorias" aria-label="Categorías">
      <button type="button" aria-pressed={!elegida} onClick={() => elegir('')}><i className="vidrio todo" aria-hidden="true" /><span>Todas</span><small>{total}</small></button>
      {cat.categorias.map((c) => {
        const n = cuantas.get(c.letra) ?? 0;
        return (
          <button type="button" key={c.letra} data-luz data-letra={c.letra} style={luzDe(cat, c.letra)} aria-pressed={elegida === c.letra} className={[!n && 'nada', recibe === c.letra && 'recibe'].filter(Boolean).join(' ')} onClick={() => elegir(elegida === c.letra ? '' : c.letra)}>
            <Vidrio letra={c.letra} /><span>{c.nombre}</span><small>{n}</small>
          </button>
        );
      })}
    </nav>
  );
});
