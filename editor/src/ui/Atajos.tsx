/** Los atajos, en una ventanita que se queda abierta al lado mientras se edita. */
import { GripHorizontal, X } from 'lucide-react';
import { type PointerEvent, useEffect, useLayoutEffect, useRef } from 'react';
import { ATAJOS, esTecla, type GrupoAtajos, tecla } from '../atajos';
import { useAjuste, useAncho } from '../navegar';

export const ListaAtajos = ({ grupos }: { grupos: GrupoAtajos[] }) => (
  <div className="lista-atajos">
    {grupos.map(({ nombre, filas }) => (
      <section key={nombre}>
        <h3>{nombre}</h3>
        <dl>{filas.map(({ teclas, hace }) => (
          <div key={teclas.join() + hace}><dt>{teclas.map((t, i) => (esTecla(t) ? <kbd key={i}>{tecla(t)}</kbd> : <span key={i}>{t}</span>))}</dt><dd>{hace}</dd></div>
        ))}</dl>
      </section>
    ))}
  </div>
);

interface Sitio { x: number; y: number; ancho: number; alto: number }
const MARGEN = 8;
/** Debajo de la cabecera de la canción. */
const ARRIBA = 132;

export function VentanaAtajos({ cerrar }: { cerrar: () => void }) {
  const caja = useRef<HTMLElement>(null);
  const [sitio, ponerSitio] = useAjuste<Sitio | null>('atajos-sitio', null);
  const ancho = useAncho();
  const agarre = useRef<{ dx: number; dy: number } | null>(null);

  /** Siempre entera a la vista, aunque la última vez la pantalla fuera más grande. */
  const colocar = (x: number, y: number) => {
    const c = caja.current;
    if (!c) return;
    c.style.left = `${Math.max(MARGEN, Math.min(x, innerWidth - c.offsetWidth - MARGEN))}px`;
    c.style.top = `${Math.max(MARGEN, Math.min(y, innerHeight - c.offsetHeight - MARGEN))}px`;
  };
  useLayoutEffect(() => {
    const c = caja.current;
    if (!c) return;
    if (sitio) {
      c.style.width = `${sitio.ancho}px`;
      c.style.height = `${sitio.alto}px`;
    } else c.style.height = `${Math.min(c.offsetHeight, innerHeight - ARRIBA - MARGEN)}px`;
    // La primera vez, a la derecha: a la izquierda se escribe.
    colocar(sitio?.x ?? innerWidth, sitio?.y ?? ARRIBA);
  }, [ancho]);
  const guardar = () => {
    const c = caja.current;
    if (c) ponerSitio({ x: c.offsetLeft, y: c.offsetTop, ancho: c.offsetWidth, alto: c.offsetHeight });
  };
  // Se estira por la esquina.
  useEffect(() => {
    const c = caja.current;
    if (!c) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let primera = true;
    const o = new ResizeObserver(() => {
      if (primera) { primera = false; return; }
      clearTimeout(t);
      t = setTimeout(guardar, 300);
    });
    o.observe(c);
    return () => { clearTimeout(t); o.disconnect(); };
  }, []);

  const coger = (e: PointerEvent<HTMLElement>) => {
    const c = caja.current;
    if (e.button !== 0 || !c || (e.target as Element).closest('button')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    agarre.current = { dx: e.clientX - c.offsetLeft, dy: e.clientY - c.offsetTop };
  };
  const soltar = () => {
    if (!agarre.current) return;
    agarre.current = null;
    guardar();
  };
  return (
    <aside ref={caja} className="ventana-atajos" aria-label="Atajos de teclado">
      <header onPointerDown={coger} onPointerMove={(e) => { const a = agarre.current; if (a) colocar(e.clientX - a.dx, e.clientY - a.dy); }} onPointerUp={soltar} onPointerCancel={soltar} title="Arrastra para moverla">
        <GripHorizontal size={18} aria-hidden="true" /><h2>Atajos</h2>
        <button type="button" className="icono" aria-label="Quitar los atajos" title="Quitar (?)" onClick={cerrar}><X size={18} /></button>
      </header>
      <div className="dentro"><ListaAtajos grupos={ATAJOS} /></div>
    </aside>
  );
}
