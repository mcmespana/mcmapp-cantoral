/**
 * La entrada: un xilófono enorme y tres cosas que tocar. Al entrar no se quita: toca una melodía mientras
 * el editor se abre debajo, y cuando está, el xilófono se encoge hasta la cabecera.
 */
import { useEffect, useRef, useState } from 'react';
import { useAjuste } from '../../navegar';
import type { Sesion } from '../../sesion';
import { Bienvenida } from './Bienvenida';
import { espera, irse, melodia } from './baile';
import { Formulario } from './Formulario';
import './portada.css';
import { Xilofono } from './Xilofono';

/** Qué se pide: entrar, crearse el usuario propio, o ya nada. */
export type Puerta = 'entrar' | 'mio' | '';

export function Portada({ sesion, pide, listo, cerrar }: { sesion: Sesion; pide: Puerta; listo: boolean; cerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const papel = useRef<HTMLElement>(null);
  const [suena] = useAjuste('melodia', true);
  const [tocada, setTocada] = useState(false);
  const [tarda, setTarda] = useState(false);
  // Al irse se sigue viendo el último formulario, hasta que se apaga.
  const ultima = useRef(pide);
  if (pide) ultima.current = pide;

  useEffect(() => {
    if (pide || !caja.current) return setTocada(false);
    const t = setTimeout(() => setTocada(true), melodia(caja.current, suena));
    return () => clearTimeout(t);
  }, [pide]);
  useEffect(() => {
    if (!tocada || listo || !caja.current) return;
    const para = espera(caja.current);
    const t = setTimeout(() => setTarda(true), 2500);
    return () => { para(); clearTimeout(t); setTarda(false); };
  }, [tocada, listo]);
  useEffect(() => {
    if (!tocada || !listo) return;
    let vale = true;
    // Dos fotogramas, para que el editor esté pintado antes de empezar a moverse.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (vale && caja.current && papel.current) void irse(caja.current, papel.current).then(() => vale && cerrar());
    }));
    return () => { vale = false; };
  }, [tocada, listo]);

  return (
    <main className={pide ? 'portada' : 'portada sale'} inert={!pide}>
      <i className="papel" ref={papel} />
      <Xilofono ref={caja} />
      {ultima.current === 'mio' ? <Bienvenida sesion={sesion} /> : <Formulario sesion={sesion} />}
      {tarda && <p className="pf-tarda" role="status">Abriendo el cantoral…</p>}
    </main>
  );
}
