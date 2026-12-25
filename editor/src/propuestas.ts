/** Lo que propone quien no puede publicar, y lo que se hace con ello. */
import { almacen, pedir } from './almacen';
import type { Cambio } from './motor/juntar';

export interface Propuesta {
  id: string;
  de: { id: string; nombre: string };
  /** En segundos. */
  cuando: number;
  mensaje: string;
  estado: 'abierta' | 'publicada' | 'rechazada' | 'retirada';
  cambios: Cambio[];
  /** Quién la ha resuelto, y qué ha dicho. */
  por?: string;
  nota?: string;
}

export const verPropuestas = () => pedir<{ propuestas: Propuesta[] }>('/api/editor/propuestas').then((r) => r.propuestas);

/** Manda lo que hay a medias, y el editor vuelve a estar como lo publicado. */
export async function proponer(mensaje: string): Promise<void> {
  const cambios = almacen.pendientes().map(({ path, de, antes, despues }) => ({ path, de, antes, despues }));
  await pedir('/api/editor/propuestas', { mensaje, cambios });
  almacen.descartarTodo();
  almacen.persistir();
}
export const resolver = (id: string, estado: 'rechazada' | 'retirada', nota = '') => pedir(`/api/editor/propuestas/${id}`, { estado, nota }, 'PUT');

/** La pone entre mis cambios. Se publica con ellos, y entonces queda hecha. */
export const aceptar = (p: Propuesta) => almacen.incorporar(p.id, `Propuesta de ${p.de.nombre}`, p.cambios);
