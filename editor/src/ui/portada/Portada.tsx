/** La entrada: un xilófono enorme y tres cosas que tocar. Las láminas suenan. */
import { type CSSProperties, useRef } from 'react';
import type { Sesion } from '../../sesion';
import { sonar } from '../escucha/reproductor';
import { Formulario } from './Formulario';
import './portada.css';
import { usePortada } from './usePortada';

const LAMINAS = [
  ['Do', '#dc2b23', '#fff'], ['Re', '#f78c1e'], ['Mi', '#ffd21f'], ['Fa', '#45b649'],
  ['Sol', '#14aeb8'], ['La', '#5b4bd6', '#fff'], ['Si', '#e6409a'], ['Do', '#dc2b23', '#fff'],
];
/** Semitonos desde el primer Do. */
const ALTURA = [0, 2, 4, 5, 7, 9, 11, 12];

export function Portada({ sesion }: { sesion: Sesion }) {
  const e = usePortada(sesion, 700);
  const caja = useRef<HTMLDivElement>(null);
  const toca = (i: number) => {
    sonar([72 + ALTURA[i]]);
    caja.current?.children[i + 2]?.animate([{ translate: '0 0' }, { translate: '0 9px', offset: 0.25 }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
  };
  return (
    <main className="portada" data-va={e.va}>
      <div className="xilofono" aria-hidden="true" ref={caja}>
        <i className="liston l1" /><i className="liston l2" />
        {LAMINAS.map(([n, c, t], i) => <b key={i} style={{ '--k': i, '--c': c, '--ct': t ?? '#1f1c2b' } as CSSProperties} onPointerDown={() => toca(i)}><u /><span>{n}</span><u /></b>)}
      </div>
      <Formulario e={e} />
    </main>
  );
}
