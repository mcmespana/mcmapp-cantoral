/** Las categorías: su letra en su color, y todas juntas el arcoíris del cantoral. */
import { memo } from 'react';
import { useAlmacen } from '../almacen';
import { tinteCategoria } from '../colores';
import type { Catalogo } from '../motor/catalogo';

/** La letra de una categoría, en su lámina de color. */
export function LetraColor({ letra, titulo, grande }: { letra: string; titulo?: string; grande?: boolean }) {
  const { cat } = useAlmacen();
  return <i className={grande ? 'letra-color grande tinte' : 'letra-color tinte'} style={tinteCategoria(cat, letra)} title={titulo} aria-hidden="true">{letra}</i>;
}

/** Siempre a la vista en el escritorio. Se puede soltar una canción encima. */
export const Categorias = memo(function Categorias({ cat, elegida, cuantas, recibe, elegir }: {
  cat: Catalogo; elegida: string; cuantas: Map<string, number>; recibe: string | null; elegir: (letra: string) => void;
}) {
  const total = [...cuantas.values()].reduce((a, b) => a + b, 0);
  return (
    <nav className="categorias" aria-label="Categorías">
      <button type="button" aria-pressed={!elegida} onClick={() => elegir('')}><span>Todas</span><small>{total}</small></button>
      {cat.categorias.map((c) => {
        const n = cuantas.get(c.letra) ?? 0;
        return (
          <button type="button" key={c.letra} data-letra={c.letra} aria-pressed={elegida === c.letra} style={tinteCategoria(cat, c.letra)} className={['tinte', !n && 'nada', recibe === c.letra && 'recibe'].filter(Boolean).join(' ')} onClick={() => elegir(elegida === c.letra ? '' : c.letra)}>
            <i className="letra-color" aria-hidden="true">{c.letra}</i><span>{c.nombre}</span><small>{n}</small>
          </button>
        );
      })}
    </nav>
  );
});
