/**
 * Quién más está editando, y lo que hace mientras tanto. Cada pocos segundos se
 * le dice al servidor dónde estoy y contesta con lo de los demás: lo que
 * publican y, si se comparte, también lo que están cambiando. Con la pestaña
 * escondida o sin tocar nada, se calla.
 */
import { useSyncExternalStore } from 'react';
import { almacen, type Envio, huecosConAlgo, type Novedades, pedir, red, type Ultima } from './almacen';
import { mesa } from './estado';
import type { Replantado } from './motor/juntar';

export interface Persona {
  id: string;
  nombre: string;
  usuario: string;
  /** La canción que tiene abierta, con su ruta en el servidor. */
  sitio: string;
  /** Lo que tiene cambiado y sin publicar. */
  toca: string[];
}
interface Estado {
  gente: Persona[];
  /** Propuestas por mirar. */
  propuestas: number;
  /** Lo último publicado, de camino a las apps. */
  envio: Envio | null;
  /** Lo está usando otra pestaña, y es ella la que guarda. */
  otra: boolean;
}

const CADA = 5000;
/** Con alguien más dentro, o con algo de camino a las apps. */
const SEGUIDO = 2500;
const DORMIDO = 10 * 60_000;
const YO = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);

let estado: Estado = { gente: [], propuestas: 0, envio: null, otra: false };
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

/** Quién está en una canción, o la tiene a medias. Quien propone la conoce por donde está publicada. */
export const enCancion = (gente: Persona[], path: string) => {
  const ps = [almacen.movidas.get(path) ?? path, almacen.origen(path)];
  return gente.filter((g) => ps.some((p) => p && (g.sitio === p || g.toca.includes(p))));
};
export const deCamino = (e: Envio | null) => !!e && ['espera', 'lanzado', 'github'].includes(e.estado);

let reloj = 0;
let tocado = Date.now();
let yendo = false;
/** Lo último publicado que ya se ha contado. */
let contada: string | number | null = null;
let alLlegar: (r: Replantado, u: Ultima | null) => void = () => {};
/** Lo que se acaba de publicar aquí, sin esperar al siguiente latido. */
export const ponerEnvio = (envio: Envio | null) => {
  pon({ envio });
  void latir();
};

export async function latir(): Promise<void> {
  clearTimeout(reloj);
  if (yendo || !almacen.cargado || almacen.modo !== 'servidor' || estado.otra || document.hidden || Date.now() - tocado > DORMIDO) return;
  yendo = true;
  try {
    const abierta = location.hash.startsWith('#/cancion/') ? mesa.path : null;
    const pregunta = () => pedir<{ foto: string; gente: Persona[]; ultima: Ultima | null; propuestas: number; envio?: Envio | null; novedades?: Novedades }>('/api/editor/latido', {
      id: YO, sitio: abierta ? almacen.movidas.get(abierta) ?? abierta : '',
      ...(almacen.comparte ? { toca: [], ...almacen.desde } : { toca: almacen.pendientes().slice(0, 60).map((p) => p.de ?? p.path) }),
    }, 'POST', 20);
    if (almacen.comparte) {
      await almacen.enFila(async () => {
        const { foto } = almacen;
        const r = await pregunta();
        if (!almacen.cargado) return;
        pon({ gente: r.gente, propuestas: r.propuestas, envio: r.envio ?? null });
        const j = r.novedades && almacen.recibir(r.novedades);
        if (j) alLlegar(j, almacen.foto !== foto && r.ultima?.id !== contada ? r.ultima : null);
        contada = r.ultima?.id ?? null;
      });
    } else {
      const r = await pregunta();
      pon({ gente: r.gente, propuestas: r.propuestas });
      if (r.foto !== almacen.foto && !almacen.publicando) {
        const de = almacen.foto;
        const j = await almacen.abrir();
        if (j && almacen.foto !== de) alLlegar(j, r.ultima);
      }
    }
  } catch {
    // Sin conexión se sigue trabajando igual; ya se dirá al publicar.
  }
  yendo = false;
  reloj = window.setTimeout(latir, almacen.comparte && (estado.gente.length || deCamino(estado.envio)) ? SEGUIDO : CADA);
}

/** Empieza a latir. Devuelve cómo parar. */
export function acompanar(f: typeof alLlegar): () => void {
  alLlegar = f;
  almacen.alJuntar = (r) => f(r, null);
  const toca = () => {
    const dormia = Date.now() - tocado > DORMIDO;
    tocado = Date.now();
    if (dormia) void latir();
  };
  const vuelve = () => { if (!document.hidden) { tocado = Date.now(); void latir(); } };
  const adios = () => { if (almacen.modo === 'servidor') navigator.sendBeacon('/api/editor/adios', YO); };
  addEventListener('pointerdown', toca);
  addEventListener('keydown', toca);
  const vuelveRed = () => { almacen.guardarYa(); void latir(); };
  const cortan = () => red.pon(true);
  addEventListener('online', vuelveRed);
  addEventListener('offline', cortan);
  addEventListener('hashchange', latir);
  addEventListener('pagehide', adios);
  document.addEventListener('visibilitychange', vuelve);
  void latir();
  return () => {
    clearTimeout(reloj);
    removeEventListener('pointerdown', toca);
    removeEventListener('keydown', toca);
    removeEventListener('online', vuelveRed);
    removeEventListener('offline', cortan);
    removeEventListener('hashchange', latir);
    removeEventListener('pagehide', adios);
    document.removeEventListener('visibilitychange', vuelve);
  };
}

// ── Varias pestañas ──
// Si se comparte, cada una es como otra persona: tiene su sitio para lo que aún
// no ha llegado al servidor. Si no, guarda una sola, la que se está mirando:
// dos con lo mismo a medias se pisarían.

const CERROJO = 'cantoral-mesa';
const canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel(CERROJO) : null;
let soltar: (() => void) | null = null;

let conHueco = false;
/** Se queda con un sitio mientras la pestaña siga abierta. */
const pillar = (hueco: string, espera: number) => new Promise<boolean>((listo) => {
  navigator.locks.request(`cantoral-trabajo:${hueco}`, espera ? { signal: AbortSignal.timeout(espera) } : { ifAvailable: true }, (c) => {
    listo(!!c);
    return c ? new Promise<void>(() => {}) : undefined;
  }).catch(() => listo(false));
});
async function cogerHueco() {
  if (conHueco) return;
  conHueco = true;
  // Al recargar sigue con el suyo. Una pestaña duplicada llega con el de la otra, que está cogido.
  const mio = sessionStorage.getItem('pestana');
  const llenos = huecosConAlgo();
  const posibles = [...(mio !== null && llenos.includes(mio) ? [mio] : []), ...llenos.filter((h) => h !== mio), ...(mio !== null && !llenos.includes(mio) ? [mio] : [])];
  let hueco = YO;
  for (const h of posibles) {
    // La página de antes puede tardar un momento en soltarlo.
    if (await pillar(h, h === mio ? 300 : 0)) { hueco = h; break; }
  }
  if (hueco === YO) await pillar(YO, 0);
  sessionStorage.setItem('pestana', hueco);
  almacen.hueco = hueco;
}
// Lo que se guarda en una se ve en las demás sin esperar.
almacen.alGuardar = () => canal?.postMessage('guardado');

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
  if (e.data === 'guardado' && almacen.comparte) void latir();
  if (e.data === 'cede' && soltar) {
    ceder();
    canal.postMessage('cedido');
  }
});

/** ¿Se puede trabajar en esta pestaña? Sin cerrojos en el navegador, se da por bueno. */
export async function tomarSitio(comparte: boolean): Promise<boolean> {
  if (!navigator.locks) return true;
  if (comparte) {
    await cogerHueco();
    return true;
  }
  if (soltar || await coger(false)) pon({ otra: false });
  // Abierta por detrás no le quita el sitio a la que se está usando.
  else if (document.hidden) pon({ otra: true });
  else await usarAqui();
  return !estado.otra;
}
/** Trae aquí lo que hubiera a medias en la otra. */
export async function usarAqui(): Promise<void> {
  await new Promise<void>((r) => {
    const fin = () => { clearTimeout(t); canal?.removeEventListener('message', oye); r(); };
    const oye = (e: MessageEvent) => { if (e.data === 'cedido') fin(); };
    const t = setTimeout(fin, 1200);
    canal?.addEventListener('message', oye);
    canal?.postMessage('cede');
  });
  await coger(true);
  mesa.path = null;
  pon({ otra: false });
}
