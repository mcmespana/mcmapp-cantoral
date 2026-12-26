/** Lo que propone quien no puede publicar, y lo que se hace con ello. */
import { almacen, pedir } from './almacen';
export const verPropuestas = () => pedir('/api/editor/propuestas').then((r) => r.propuestas);
/** Manda lo que hay a medias, y el editor vuelve a estar como lo publicado. */
export async function proponer(mensaje) {
    const cambios = almacen.pendientes().map(({ path, de, antes, despues }) => ({ path, de, antes, despues }));
    await pedir('/api/editor/propuestas', { mensaje, cambios });
    almacen.descartarTodo();
    almacen.persistir();
}
export const resolver = (id, estado, nota = '') => pedir(`/api/editor/propuestas/${id}`, { estado, nota }, 'PUT');
/** La pone entre mis cambios. Se publica con ellos, y entonces queda hecha. */
export const aceptar = (p) => almacen.incorporar(p.id, `Propuesta de ${p.de.nombre}`, p.cambios);
