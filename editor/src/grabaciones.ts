/** Las grabaciones que se proponen: las que ya vienen buscadas y las que encuentra el servidor. */
import { useEffect, useSyncExternalStore } from 'react';
import { almacen, apuntar, ErrorServidor, pedir, recordar } from './almacen';
import type { Fila } from './motor/catalogo';
import { type Hallazgo, soloLetra, type Video } from './motor/grabaciones';

type PorSlug<T> = Record<string, T>;
interface Estado {
  cargado: boolean;
  /** Hay clave de YouTube, y por hoy quedan búsquedas. */
  clave: boolean;
  agotada: boolean;
  halladas: PorSlug<Hallazgo & { cuando?: number }>;
  no: PorSlug<string[]>;
  /** Buscando todas las que faltan. */
  va: { hechas: number; de: number } | null;
}
let e: Estado = { cargado: false, clave: false, agotada: false, halladas: {}, no: recordar('grabaciones-no', {}), va: null };
let semilla: PorSlug<Hallazgo> = {};
let yendo: Promise<void> | null = null;
const oyentes = new Set<() => void>();
const pon = (x: Partial<Estado>) => {
  e = { ...e, ...x };
  for (const f of oyentes) f();
};

export function cargarGrabaciones(otraVez = false): Promise<void> {
  if (yendo && !otraVez) return yendo;
  yendo = Promise.all([
    import('./grabaciones.json').then((m) => { semilla = m.default as PorSlug<Hallazgo>; }),
    // Sin servidor se queda con las que ya vienen buscadas.
    pedir<Pick<Estado, 'clave' | 'agotada' | 'halladas' | 'no'>>('/api/grabaciones').then((r) => {
      const no = { ...e.no };
      for (const [s, ids] of Object.entries(r.no)) no[s] = [...new Set([...(no[s] ?? []), ...ids])];
      pon({ clave: r.clave, agotada: r.agotada, halladas: { ...e.halladas, ...r.halladas }, no });
    }).catch(() => {}),
  ]).then(() => pon({ cargado: true }), () => { yendo = null; });
  return yendo;
}

/** Lo que se propone para una canción, sin lo que ya se ha dicho que no es. */
export function propuesta(f: Fila): Hallazgo {
  const h = e.halladas[f.slug];
  const s = semilla[f.slug];
  const no = e.no[f.slug] ?? [];
  // El mismo disco subido dos veces es una sola propuesta.
  const vistas = new Set<string>();
  const videos = (h?.videos.length ? h.videos : s?.videos ?? []).filter((v) => {
    const k = `${v.titulo}|${v.canal}`.toLowerCase();
    return !vistas.has(k) && vistas.add(k) && !no.includes(v.id);
  });
  return { letras: h?.letras.length ? h.letras : s?.letras ?? [], videos };
}
export const buscada = (f: Fila) => !!e.halladas[f.slug]?.cuando;

const enCurso = new Map<string, Promise<void>>();
/** Busca una. Sin clave de YouTube solo averigua quién la canta. */
export function buscar(f: Fila): Promise<void> {
  const ya = enCurso.get(f.slug);
  if (ya) return ya;
  const p = pedir<Hallazgo & { cuando?: number; agotada: boolean }>('/api/grabaciones/buscar', { slug: f.slug, titulo: f.titulo, autor: f.autor, letra: soloLetra(f.texto) }, 'POST', 50)
    .then(({ agotada, ...h }) => pon({ agotada, halladas: { ...e.halladas, [f.slug]: h } }))
    .finally(() => enCurso.delete(f.slug));
  enCurso.set(f.slug, p);
  return p;
}

let sigue = false;
export const pararBusqueda = () => { sigue = false; };
/** De una en una, hasta acabar o hasta que YouTube diga que por hoy basta. */
export async function buscarTodas(filas: Fila[]): Promise<void> {
  if (e.va) return;
  sigue = true;
  let fallos = 0;
  try {
    for (const [i, f] of filas.entries()) {
      if (!sigue || e.agotada) break;
      pon({ va: { hechas: i, de: filas.length } });
      const ahora = almacen.cat.porPath.get(f.path);
      if (!ahora || buscada(ahora)) continue;
      try {
        await buscar(ahora);
        fallos = 0;
      } catch (x) {
        // Una que falla no para a las demás; tres seguidas, sí.
        if (++fallos >= 3 || (x instanceof ErrorServidor && x.codigo >= 400 && x.codigo < 500)) throw x;
      }
    }
  } finally {
    sigue = false;
    pon({ va: null });
  }
}

export function noEs(f: Fila, v: Video) {
  const quita = (m: PorSlug<string[]>) => ({ ...m, [f.slug]: [...new Set([...(m[f.slug] ?? []), v.id])] });
  pon({ no: quita(e.no) });
  apuntar('grabaciones-no', quita(recordar('grabaciones-no', {})));
  // Para los demás también, si se puede: en la prueba y a quien solo propone no se le guarda.
  pedir('/api/grabaciones/no', { slug: f.slug, id: v.id }).catch(() => {});
}
/** Volver a verlas todas: se ha dicho que no por error. */
export function siEra(f: Fila, v: Video) {
  const pone = (m: PorSlug<string[]>) => ({ ...m, [f.slug]: (m[f.slug] ?? []).filter((x) => x !== v.id) });
  pon({ no: pone(e.no) });
  apuntar('grabaciones-no', pone(recordar('grabaciones-no', {})));
  pedir('/api/grabaciones/no', { slug: f.slug, id: v.id, si: true }).catch(() => {});
}

export function useGrabaciones(): Estado {
  const v = useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => e);
  useEffect(() => { void cargarGrabaciones(); }, []);
  return v;
}
