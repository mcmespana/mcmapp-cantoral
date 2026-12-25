/** Quién más está, con sus iniciales. */
import { memo } from 'react';
import type { Persona } from '../companeros';
import { useSesion } from '../sesion';

const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('') || '?';
export const useNombre = () => {
  const { yo } = useSesion();
  return (p: Persona) => (yo && p.usuario === yo.id ? 'Tú, en otro sitio' : p.nombre || 'Alguien');
};

export const Caras = memo(function Caras({ gente, que }: { gente: Persona[]; que?: (p: Persona) => string }) {
  const nombre = useNombre();
  if (!gente.length) return null;
  // Quien tiene dos pestañas abiertas es una sola cara.
  const caras = [...new Map(gente.map((p) => [p.usuario || p.id, p])).values()];
  const dice = gente.map((p) => (que ? que(p) : nombre(p))).join('. ');
  return <span className="caras" role="img" aria-label={dice} title={dice}>{caras.slice(0, 3).map((p) => <i key={p.id}>{iniciales(p.nombre)}</i>)}{caras.length > 3 && <i>+{caras.length - 3}</i>}</span>;
});
