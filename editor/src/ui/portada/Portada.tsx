/** La entrada: un xilófono enorme y tres cosas que tocar. */
import type { Sesion } from '../../sesion';
import { Formulario } from './Formulario';
import './portada.css';
import { usePortada } from './usePortada';
import { Xilofono } from './Xilofono';

export function Portada({ sesion }: { sesion: Sesion }) {
  const e = usePortada(sesion, 700);
  return (
    <main className="portada" data-va={e.va}>
      <Xilofono />
      <Formulario e={e} />
    </main>
  );
}
