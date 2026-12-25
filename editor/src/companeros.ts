/**
 * Quién más está editando, y lo que publica mientras tanto. Cada pocos
 * segundos se le dice al servidor dónde estoy y qué tengo a medias, y contesta
 * con lo de los demás. Con la pestaña escondida o sin tocar nada, se calla.
 */
import { useSyncExternalStore } from 'react';
import { almacen, pedir, type Ultima } from './almacen';
import { mesa } from './estado';
import type { Replantado } from './motor/juntar';

export interface Persona {
  id: string;
  nombre: string;
  usuario: string;
  /** La canción que tiene abierta, con su ruta publicada. */
  sitio: string;
  /** Lo que tiene cambiado y sin publicar. */
  toca: string[];
}
interface Estado {
  gente: Persona[];
  /** Propuestas por mirar. */
  propuestas: number;
  /** El editor está abierto en otra pestaña, y es ella la que guarda. */
  otra: boolean;
}

const CADA = 8000;
const DORMIDO = 10 * 60_000;
const YO = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);

let estado: Estado = { gente: [], propuestas: 0, otra: false };
const oyentes = new Set<() => void>();
function pon(x: Partial<Estado>) {
  const nuevo = { ...estado, ...x };
  if (JSON.stringify(nuevo) === JSON.stringify(estado)) return;
  estado = nuevo;
  for (const f of oyentes) f();
}
export const useCompaneros = () => useSyncExternalStore((f) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
}, () => estado);

/** Quién está en una canción, o la tiene a medias. */
export const enCancion = (gente: Persona[], path: string) => {
  const p = almacen.movidas.get(path) ?? path;
  return gente.filter((g) => g.sitio === p || g.toca.includes(p));
};

let reloj = 0;
let tocado = Date.now();
let yendo = false;
let alLlegar: (r: Replantado, u: Ultima | null) => void = () => {};

export async function latir(): Promise<void> {
  clearTimeout(reloj);
  if (yendo || !almacen.cargado || almacen.modo !== 'servidor' || estado.otra || document.hidden || Date.now() - tocado > DORMIDO) return;
  yendo = true;
  try {
    const abierta = location.hash.startsWith('#/cancion/') ? mesa.path : null;
    const r = await pedir<{ foto: string; gente: Persona[]; ultima: Ultima | null; propuestas: number }>('/api/editor/latido', {
      id: YO, sitio: abierta ? almacen.movidas.get(abierta) ?? abierta : '', toca: almacen.pendientes().slice(0, 60).map((p) => p.de ?? p.path),
    });
    pon({ gente: r.gente, propuestas: r.propuestas });
    if (r.foto !== almacen.foto && !almacen.publicando) {
      const de = almacen.foto;
      const j = await almacen.abrir();
      if (j && almacen.foto !== de) alLlegar(j, r.ultima);
    }
  } catch {
    // Sin conexión se sigue trabajando igual; ya se dirá al publicar.
  }
  yendo = false;
  reloj = window.setTimeout(latir, CADA);
}

/** Empieza a latir. Devuelve cómo parar. */
export function acompanar(f: typeof alLlegar): () => void {
  alLlegar = f;
  const toca = () => {
    const dormia = Date.now() - tocado > DORMIDO;
    tocado = Date.now();
    if (dormia) void latir();
  };
  const vuelve = () => { if (!document.hidden) { tocado = Date.now(); void latir(); } };
  const adios = () => { if (almacen.modo === 'servidor') navigator.sendBeacon('/api/editor/adios', YO); };
  addEventListener('pointerdown', toca);
  addEventListener('keydown', toca);
  addEventListener('hashchange', latir);
  addEventListener('pagehide', adios);
  document.addEventListener('visibilitychange', vuelve);
  void latir();
  return () => {
    clearTimeout(reloj);
    removeEventListener('pointerdown', toca);
    removeEventListener('keydown', toca);
    removeEventListener('hashchange', latir);
    removeEventListener('pagehide', adios);
    document.removeEventListener('visibilitychange', vuelve);
  };
}

// ── Una sola pestaña guarda: dos con lo mismo a medias se pisarían ──

const CERROJO = 'cantoral-mesa';
const canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel(CERROJO) : null;
let soltar: (() => void) | null = null;

function coger(quitar: boolean): Promise<boolean> {
  return new Promise((listo) => {
    navigator.locks.request(CERROJO, quitar ? { steal: true } : { ifAvailable: true }, (c) => {
      listo(!!c);
      return c ? new Promise<void>((r) => { soltar = r; }) : undefined;
    }).catch(ceder);
  });
}
function ceder() {
  if (estado.otra) return;
  almacen.persistir();
  almacen.cargado = false;
  soltar?.();
  soltar = null;
  pon({ otra: true, gente: [] });
}
canal?.addEventListener('message', (e) => {
  if (e.data === 'cede' && soltar) {
    ceder();
    canal.postMessage('cedido');
  }
});

/** ¿Es esta la pestaña que guarda? Sin cerrojos en el navegador, se da por buena. */
export async function soyLaUnica(): Promise<boolean> {
  if (!navigator.locks || soltar) return true;
  const mia = await coger(false);
  pon({ otra: !mia });
  return mia;
}
/** Trae aquí lo que hubiera a medias en la otra. */
export async function usarAqui(): Promise<void> {
  await new Promise<void>((r) => {
    const t = setTimeout(r, 1200);
    canal?.addEventListener('message', (e) => {
      if (e.data !== 'cedido') return;
      clearTimeout(t);
      r();
    });
    canal?.postMessage('cede');
  });
  await coger(true);
  mesa.path = null;
  pon({ otra: false });
}
