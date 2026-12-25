/** Las láminas de la entrada. Suenan al tocarlas. */
import { type CSSProperties, useRef } from 'react';
import { sonar } from '../escucha/reproductor';

const LAMINAS = [
  ['Do', '#dc2b23', '#fff'], ['Re', '#f78c1e'], ['Mi', '#ffd21f'], ['Fa', '#45b649'],
  ['Sol', '#14aeb8'], ['La', '#5b4bd6', '#fff'], ['Si', '#e6409a'], ['Do', '#dc2b23', '#fff'],
];
/** Semitonos desde el primer Do. */
const ALTURA = [0, 2, 4, 5, 7, 9, 11, 12];

export function Xilofono() {
  const caja = useRef<HTMLDivElement>(null);
  const toca = (i: number) => {
    sonar([72 + ALTURA[i]]);
    caja.current?.children[i + 2]?.animate([{ translate: '0 0' }, { translate: '0 9px', offset: 0.25 }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
  };
  return (
    <div className="xilofono" aria-hidden="true" ref={caja}>
      <i className="liston l1" /><i className="liston l2" />
      {LAMINAS.map(([n, c, t], i) => <b key={i} style={{ '--k': i, '--c': c, '--ct': t ?? '#1f1c2b' } as CSSProperties} onPointerDown={() => toca(i)}><u /><span>{n}</span><u /></b>)}
    </div>
  );
}
