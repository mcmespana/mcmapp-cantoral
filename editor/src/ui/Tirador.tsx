/** La raya entre dos vistas: se arrastra para darles el ancho que se quiera. */
import { useRef } from 'react';
import { useAjuste } from '../navegar';
import type { Aparato } from './VistaHoja';

/** Lo que ocupa cada aparato de entrada: un móvil no necesita media pantalla. */
const DE_ENTRADA: Record<Aparato, number> = { movil: 440, ipadv: 640, ipad: 760 };
const MINIMO = 300;

const clave = (vista: string, aparato: Aparato) => (vista === 'hoja' ? `hoja-${aparato}` : vista);

/** El ancho de cada vista. Sin ninguno puesto, se reparten el sitio. La primera se queda siempre con lo que sobra. */
export function useAnchos(): (vista: string) => number | undefined {
  const [aparato] = useAjuste<Aparato>('aparato', 'movil');
  const [anchos] = useAjuste<Record<string, number>>('anchos', {});
  return (v) => anchos[clave(v, aparato)] ?? (v === 'hoja' ? DE_ENTRADA[aparato] : undefined);
}

export function Tirador({ izq, der, nombre }: {
  /** La de la izquierda, si no es la primera: entonces lo que gana una lo pierde la otra. */
  izq: string | null; der: string; nombre: string;
}) {
  const [aparato] = useAjuste<Aparato>('aparato', 'movil');
  const [anchos, setAnchos] = useAjuste<Record<string, number>>('anchos', {});
  const ref = useRef<HTMLDivElement>(null);
  const desde = useRef<{ x: number; a: number; b: number } | null>(null);
  const medir = (x = 0) => {
    const el = ref.current;
    const ancho = (e: Element | null | undefined) => e?.getBoundingClientRect().width ?? 0;
    return { x, a: ancho(el?.previousElementSibling), b: ancho(el?.nextElementSibling) };
  };
  const llevar = (d: { a: number; b: number }, dx: number) => {
    const mueve = Math.max(MINIMO - d.a, Math.min(d.b - MINIMO, dx));
    const n = { ...anchos, [clave(der, aparato)]: Math.round(d.b - mueve) };
    if (izq) n[clave(izq, aparato)] = Math.round(d.a + mueve);
    setAnchos(n);
  };
  const soltar = () => { desde.current = null; };
  return (
    <div ref={ref} className="tirador" role="separator" tabIndex={0} aria-orientation="vertical" aria-label={`Ancho de ${nombre}`} aria-valuenow={anchos[clave(der, aparato)] ?? 0} aria-valuemin={MINIMO} aria-valuemax={4000}
      title="Arrastra para cambiar el ancho. Doble clic, como estaba"
      onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); desde.current = medir(e.clientX); }}
      onPointerMove={(e) => { if (desde.current) llevar(desde.current, e.clientX - desde.current.x); }}
      onPointerUp={soltar} onPointerCancel={soltar}
      onDoubleClick={() => {
        const n = { ...anchos };
        delete n[clave(der, aparato)];
        if (izq) delete n[clave(izq, aparato)];
        setAnchos(n);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        llevar(medir(), e.key === 'ArrowLeft' ? -32 : 32);
      }} />
  );
}
