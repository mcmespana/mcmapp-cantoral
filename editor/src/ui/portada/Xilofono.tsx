/** Las láminas de la entrada. Suenan al tocarlas, y arrastrando suenan seguidas. */
import { type CSSProperties, type PointerEvent, type Ref, useRef } from 'react';
import { LAMINAS } from '../../colores';
import { toca } from './baile';

const NOTAS = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si', 'Do'];
/** Donde el blanco se lee mejor que la tinta. */
const BLANCO = [0, 5, 7];

export function Xilofono({ ref }: { ref: Ref<HTMLDivElement> }) {
  const ultima = useRef(-1);
  const pasa = (e: PointerEvent<HTMLDivElement>) => {
    const caja = e.currentTarget;
    const b = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.xilofono b');
    const i = b ? [...caja.querySelectorAll('b')].indexOf(b) : -1;
    if (b && i !== ultima.current) {
      // De la pantalla a dentro de la lámina, que está inclinada con las demás.
      const m = new DOMMatrix(getComputedStyle(caja).transform);
      const r = b.getBoundingClientRect();
      const p = new DOMMatrix([m.a, m.b, m.c, m.d, 0, 0]).inverse().transformPoint({ x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 });
      toca(caja, i, b.offsetWidth / 2 + p.x, b.offsetHeight / 2 + p.y);
    }
    ultima.current = i;
  };
  return (
    <div
      className="xilofono" aria-hidden="true" ref={ref}
      onPointerDown={(e) => {
        if (e.button) return;
        const el = e.target as Element;
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
        ultima.current = -1;
        pasa(e);
      }}
      onPointerMove={(e) => { if (e.buttons & 1) pasa(e); }}
    >
      <i className="liston l1" /><i className="liston l2" />
      {LAMINAS.map((c, i) => <b key={i} style={{ '--k': i, '--c': c, '--ct': BLANCO.includes(i) ? '#fff' : '#1f1c2b' } as CSSProperties}><u /><span>{NOTAS[i]}</span><u /></b>)}
      {[0, 1].map((k) => <i key={k} className="baqueta"><svg viewBox="0 0 150 240"><path d="M30 30 132 228" stroke="#c99357" strokeWidth="11" strokeLinecap="round" /><path d="M28 30 129 227" stroke="#f0cf9d" strokeWidth="4" strokeLinecap="round" /><circle cx="28" cy="28" r="26" fill="#1f1c2b" /><circle cx="20" cy="19" r="7" fill="#fff" opacity=".3" /></svg></i>)}
    </div>
  );
}
