/**
 * Todo el cantoral en memoria. `base` es lo que hay publicado y `actual` lo que
 * se ve: la diferencia son los cambios por publicar, que se quedan en este
 * navegador hasta entonces. Cualquier cosa que toque ficheros pasa por
 * `aplicar` y se puede deshacer, también las de muchas canciones a la vez.
 */
import { useSyncExternalStore } from 'react';
import { type Catalogo, leerCatalogo, type Lote, lote, slugDe } from './motor/catalogo';
import { type Cambio, type Choque, type Eleccion, elegir, juntar, type Replantado, replantar, trozos } from './motor/juntar';

const CLAVE = 'cantoral:';
export const leer = (k: string) => {
  try {
    return localStorage.getItem(CLAVE + k);
  } catch {
    return null;
  }
};
export const guardar = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(CLAVE + k);
    else localStorage.setItem(CLAVE + k, v);
    return true;
  } catch {
    return false;
  }
};
export const recordar = <T,>(k: string, serie: T): T => {
  try {
    const v = leer(`ajuste:${k}`);
    return v === null ? serie : (JSON.parse(v) as T);
  } catch {
    return serie;
  }
};
export const apuntar = (k: string, v: unknown) => guardar(`ajuste:${k}`, JSON.stringify(v));

export class ErrorServidor extends Error {
  constructor(mensaje: string, readonly codigo: number, readonly datos: Record<string, unknown>) {
    super(mensaje);
  }
}
/** Llama al servidor. Los errores llegan con un texto que se puede enseñar. */
export async function pedir<T>(ruta: string, cuerpo?: unknown, metodo?: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(ruta, cuerpo === undefined
      ? { method: metodo ?? 'GET' }
      : cuerpo instanceof FormData
        ? { method: metodo ?? 'POST', body: cuerpo }
        : { method: metodo ?? 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  } catch {
    throw new ErrorServidor('No llego al servidor. Mira la conexión y prueba otra vez.', 0, {});
  }
  const j = await r.json().catch(() => null);
  if (r.status === 401 && j?.entrar) window.dispatchEvent(new Event('sin-sesion'));
  if (!r.ok || !j) throw new ErrorServidor((j?.error as string) || `El servidor ha fallado (${r.status}).`, r.status, j ?? {});
  return j as T;
}

interface Paso {
  titulo: string;
  mueve: [string, string][];
  cambios: { path: string; antes: string | null; despues: string | null }[];
  /** La propuesta que se aceptó con él. */
  propuesta?: string;
}

export interface Pendiente extends Cambio {
  tipo: 'nueva' | 'borrada' | 'cambiada' | 'movida';
  /** Otra persona ha cambiado lo mismo y hay que decidir. */
  choque: Choque | null;
}

interface Guardado {
  pend: Cambio[];
  choques: [string, Choque][];
  propuestas: string[];
}
/** Lo que había a medias en este navegador, también como se guardaba antes. */
function aMedias(): Guardado {
  const g = JSON.parse(leer('trabajo') ?? 'null') as (Guardado & { cambios?: Record<string, [string | null, string | null]>; movidas?: [string, string][] }) | null;
  if (!g?.cambios) return { pend: g?.pend ?? [], choques: g?.choques ?? [], propuestas: g?.propuestas ?? [] };
  const de = new Map(g.movidas);
  const origenes = new Set(de.values());
  const pend: Cambio[] = [];
  for (const [path, [antes, despues]] of Object.entries(g.cambios)) {
    const d = de.get(path);
    if (d) pend.push({ path, de: d, antes: g.cambios[d]?.[0] ?? null, despues });
    if (origenes.has(path) ? !d && despues !== null : !d) pend.push({ path, antes: origenes.has(path) ? null : antes, despues });
    else if (d && antes !== null && !origenes.has(path)) pend.push({ path, antes, despues: null });
  }
  return { pend, choques: [], propuestas: [] };
}

export interface Ultima { id: string | number; quien: string; mensaje: string }
interface Publicado { aviso?: string; subido?: boolean; reinicia?: boolean; foto: string; archivos: Record<string, string> | null }
/** Hay algo que decidir antes de publicar. */
export class HayChoques extends Error {}

class Almacen {
  base = new Map<string, string>();
  actual = new Map<string, string>();
  modo: 'servidor' | 'prueba' = 'prueba';
  /** El de la nube: guarda en una base de datos y no tiene el repositorio al lado. */
  nube = false;
  ia = false;
  /** La versión publicada de la que se parte. */
  foto = '';
  cargado = false;
  sinSitio = false;
  publicando = false;
  /** Para no hacer caso a una respuesta más vieja que lo último que se sabe. */
  private vez = 0;
  /** Dónde está ahora → dónde está publicada. */
  movidas = new Map<string, string>();
  choques = new Map<string, Choque>();
  /** Propuestas de colaboradores aceptadas que van con lo pendiente. */
  propuestas = new Set<string>();
  private hechos: Paso[] = [];
  private deshechos: Paso[] = [];
  private oyentes = new Set<() => void>();
  private vuelta = 0;
  private catalogo: Catalogo | null = null;
  private pend: Pendiente[] | null = null;
  private reloj: ReturnType<typeof setTimeout> | undefined;
  /** El editor de la canción abierta se entera por aquí de lo que cambia fuera. */
  alMover: (mueve: [string, string][]) => void = () => {};
  alCambiar: (path: string, deFuera?: boolean) => void = () => {};

  suscribir = (f: () => void) => {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  };
  version = () => this.vuelta;
  private avisa() {
    this.vuelta++;
    this.catalogo = null;
    this.pend = null;
    for (const f of this.oyentes) f();
    clearTimeout(this.reloj);
    this.reloj = setTimeout(this.persistir, 250);
  }

  get cat(): Catalogo {
    this.catalogo ??= leerCatalogo(this.actual);
    return this.catalogo;
  }
  leer = (path: string) => this.actual.get(path) ?? null;

  /** Pone lo publicado y, encima, lo que había a medias en este navegador. */
  cargar(archivos: Record<string, string>): Replantado {
    const g: Guardado = this.cargado ? this.aGuardar() : aMedias();
    const base = new Map(Object.entries(archivos));
    const r = replantar(base, g.pend, new Map(g.choques), this.cargado ? this.base : undefined);
    const antes = this.actual;
    this.base = base;
    this.actual = r.actual;
    this.movidas = r.movidas;
    this.choques = r.choques;
    this.propuestas = new Set(g.propuestas);
    // Lo abierto sigue a su canción aunque otra persona le haya cambiado el número.
    const mueve: [string, string][] = [];
    const nuevas = [...r.actual.keys()].filter((p) => p.endsWith('.cho') && !antes.has(p));
    for (const p of antes.keys()) {
      if (!p.endsWith('.cho') || r.actual.has(p)) continue;
      const mismas = nuevas.filter((q) => slugDe(q.split('/').pop() as string) === slugDe(p.split('/').pop() as string));
      const a = mismas.find((q) => r.actual.get(q) === antes.get(p)) ?? mismas[0];
      if (a) mueve.push([p, a]);
    }
    if (mueve.length) this.alMover(mueve);
    const cambian = this.cargado ? [...new Set([...antes.keys(), ...r.actual.keys()])].filter((p) => antes.get(p) !== r.actual.get(p)) : [];
    this.cargado = true;
    this.avisa();
    for (const p of cambian) this.alCambiar(p, true);
    return r;
  }

  private poner(path: string, texto: string | null) {
    if (texto === null) this.actual.delete(path);
    else this.actual.set(path, texto);
  }

  private aGuardar(): Guardado {
    const ps = this.pendientes();
    return {
      pend: ps.map(({ path, de, antes, despues }) => ({ path, de, antes, despues })),
      choques: ps.flatMap((p): [string, Choque][] => (p.choque ? [[p.path, p.choque]] : [])),
      propuestas: ps.length ? [...this.propuestas] : [],
    };
  }
  persistir = () => {
    clearTimeout(this.reloj);
    // Sin abrir no hay nada que guardar, y se borraría lo que hubiera.
    if (!this.cargado) return;
    const g = this.aGuardar();
    const sinSitio = !guardar('trabajo', g.pend.length ? JSON.stringify(g) : null);
    if (sinSitio !== this.sinSitio) {
      this.sinSitio = sinSitio;
      this.vuelta++;
      for (const f of this.oyentes) f();
    }
  };

  /** Lo escribe el editor de la canción: su deshacer es el suyo. */
  escribir(path: string, texto: string) {
    if (!this.actual.has(path) || this.actual.get(path) === texto) return;
    this.actual.set(path, texto);
    this.avisa();
  }

  private seguir(mueve: [string, string][]) {
    // De una vez: en un intercambio, el destino de una es el origen de otra.
    const origen = mueve.map(([de]) => this.movidas.get(de) ?? de);
    const choques = mueve.map(([de]) => this.choques.get(de));
    for (const [de] of mueve) {
      this.movidas.delete(de);
      this.choques.delete(de);
    }
    mueve.forEach(([, a], i) => {
      if (origen[i] !== a && this.base.has(origen[i])) this.movidas.set(a, origen[i]);
      const ch = choques[i];
      if (ch) this.choques.set(a, ch);
    });
    this.alMover(mueve);
  }

  /** Hace un cambio. Devuelve si ha cambiado algo. */
  aplicar(l: Lote, propuesta = ''): boolean {
    const cambios = [...l.pon]
      .map(([path, despues]) => ({ path, antes: this.actual.get(path) ?? null, despues }))
      .filter((c) => c.antes !== c.despues);
    if (!cambios.length) return false;
    this.hechos.push({ titulo: l.titulo, mueve: l.mueve, cambios, propuesta: propuesta || undefined });
    if (propuesta) this.propuestas.add(propuesta);
    if (this.hechos.length > 200) this.hechos.shift();
    this.deshechos = [];
    for (const c of cambios) this.poner(c.path, c.despues);
    this.seguir(l.mueve);
    this.avisa();
    for (const c of cambios) this.alCambiar(c.path);
    return true;
  }

  get ultimo() {
    return this.hechos.at(-1)?.titulo ?? null;
  }
  get siguiente() {
    return this.deshechos.at(-1)?.titulo ?? null;
  }

  /**
   * Vuelve atrás el último cambio de ficheros. Si después se ha escrito en una
   * canción que solo cambió de sitio, vuelve a su sitio con lo escrito.
   */
  private revertir(p: Paso, atras: boolean): Paso | null {
    const mueve = atras ? p.mueve.map(([de, a]): [string, string] => [a, de]) : p.mueve;
    const viejo = new Map(p.cambios.map((c) => [c.path, atras ? c.despues : c.antes]));
    const nuevo = new Map(p.cambios.map((c) => [c.path, atras ? c.antes : c.despues]));
    const pon = new Map(nuevo);
    const llega = new Map(mueve);
    for (const [path, esperado] of viejo) {
      const hay = this.actual.get(path) ?? null;
      if (hay === esperado || (nuevo.has(path) && hay === nuevo.get(path))) continue;
      const a = llega.get(path);
      if (hay === null || a === undefined || nuevo.get(a) !== esperado) return null;
      pon.set(a, hay);
    }
    const cambios = [...pon].map(([path, despues]) => ({ path, antes: this.actual.get(path) ?? null, despues }));
    for (const c of cambios) this.poner(c.path, c.despues);
    if (p.propuesta) this.propuestas[atras ? 'delete' : 'add'](p.propuesta);
    this.seguir(mueve);
    this.avisa();
    for (const c of cambios) this.alCambiar(c.path);
    return p;
  }
  deshacer = (): string | null => {
    const p = this.hechos.pop();
    if (!p) return null;
    if (!this.revertir(p, true)) return `No puedo deshacer «${p.titulo}»: después se ha cambiado algo de lo mismo.`;
    this.deshechos.push(p);
    return `Deshecho: ${p.titulo}`;
  };
  rehacer = (): string | null => {
    const p = this.deshechos.pop();
    if (!p) return null;
    if (!this.revertir(p, false)) return `No puedo rehacer «${p.titulo}».`;
    this.hechos.push(p);
    return p.titulo;
  };

  private sinDecidir(path: string, texto: string): Choque | null {
    const c = this.choques.get(path);
    return c && (c.suyo === null || trozos(c, texto).length) ? c : null;
  }
  /** Decide un trozo de los que también ha cambiado otra persona. */
  decidir(path: string, cual: number, que: Eleccion) {
    const c = this.choques.get(path);
    const mio = this.actual.get(path);
    if (!c || mio === undefined) return;
    if (c.suyo === null) {
      this.choques.delete(path);
      if (que === 'suyo') this.actual.delete(path);
    } else {
      const r = elegir(path, c, mio, cual, que);
      if (r.choque) this.choques.set(path, r.choque);
      else this.choques.delete(path);
      this.actual.set(path, r.texto);
    }
    this.avisa();
    this.alCambiar(path);
  }

  pendientes(): Pendiente[] {
    if (this.pend) return this.pend;
    const out: Pendiente[] = [];
    const origenes = new Set(this.movidas.values());
    for (const [path, texto] of this.actual) {
      const de = this.movidas.get(path);
      // Si la que estaba aquí se ha ido a otro sitio, esta es nueva aunque el archivo ya existiera.
      const publicada = !de && origenes.has(path) ? null : this.base.get(de ?? path) ?? null;
      if (!de && publicada === texto) continue;
      out.push({ path, de, tipo: de ? 'movida' : publicada === null ? 'nueva' : 'cambiada', antes: publicada, despues: texto, choque: this.sinDecidir(path, texto) });
    }
    for (const [path, antes] of this.base) {
      if ((!this.actual.has(path) || this.movidas.has(path)) && !origenes.has(path)) out.push({ path, tipo: 'borrada', antes, despues: null, choque: null });
    }
    this.pend = out.sort((a, b) => a.path.localeCompare(b.path, 'es', { numeric: true }));
    return this.pend;
  }

  /** Deja una como está publicada. Se puede deshacer. */
  descartar(p: Pendiente): boolean {
    const l = lote('Cambio descartado');
    if (p.de) {
      // Su sitio de antes puede ser ya de otra.
      if (this.actual.has(p.de)) return false;
      l.mueve.push([p.path, p.de]);
      l.pon.set(p.path, null);
      l.pon.set(p.de, p.antes);
    } else {
      if (p.tipo === 'borrada' && this.actual.has(p.path)) return false;
      l.pon.set(p.path, p.antes);
    }
    return this.aplicar(l);
  }
  descartarTodo() {
    const l = lote('Todo como está publicado');
    for (const p of this.pendientes()) {
      if (p.de) l.mueve.push([p.path, p.de]);
      if (!this.base.has(p.path)) l.pon.set(p.path, null);
    }
    for (const [path, t] of this.base) if (this.actual.get(path) !== t) l.pon.set(path, t);
    this.aplicar(l);
    this.propuestas.clear();
  }

  /**
   * Lo que propone otra persona, con lo mío. Se puede deshacer. Devuelve en
   * cuántas canciones hay algo que decidir, o null si ya no cambia nada.
   */
  incorporar(id: string, titulo: string, cambios: Cambio[]): number | null {
    const r = replantar(this.base, cambios);
    const mia = new Map([...this.movidas].map(([a, de]) => [de, a]));
    const l = lote(titulo);
    const choques: [string, Choque][] = [];
    const origenes = new Set(r.movidas.values());
    for (const path of new Set([...r.actual.keys(), ...this.base.keys()])) {
      const texto = r.actual.get(path);
      const de = r.movidas.get(path) ?? path;
      const nueva = !r.movidas.has(path) && origenes.has(path);
      const antes = nueva ? null : this.base.get(de) ?? null;
      if (texto === undefined) {
        if (!origenes.has(path) && this.actual.has(mia.get(path) ?? path)) l.pon.set(mia.get(path) ?? path, null);
        continue;
      }
      if (de === path && antes === texto) continue;
      const aqui = antes === null ? path : mia.get(de) ?? de;
      const a = aqui === de ? path : aqui;
      const hay = this.actual.get(aqui);
      const j = hay === undefined ? { texto, choque: null } : juntar(path, antes, hay, texto);
      if (a !== aqui && hay !== undefined) {
        l.mueve.push([aqui, a]);
        if (!l.pon.has(aqui)) l.pon.set(aqui, null);
      }
      l.pon.set(a, j.texto);
      const ch = j.choque ?? r.choques.get(path);
      if (ch) choques.push([a, ch]);
    }
    if (!this.aplicar(l, id) && !choques.length) return null;
    for (const [p, c] of choques) this.choques.set(p, c);
    this.avisa();
    return choques.length;
  }

  sinPropuesta(id: string) {
    this.propuestas.delete(id);
    this.avisa();
  }

  async abrir(): Promise<Replantado | null> {
    const vez = ++this.vez;
    const r = await pedir<{ modo: 'servidor' | 'prueba'; nube?: boolean; ia: boolean; foto: string; archivos: Record<string, string> }>('/api/editor/estado');
    if (vez !== this.vez) return null;
    this.modo = r.modo;
    this.nube = !!r.nube;
    this.ia = r.ia;
    this.foto = r.foto;
    return this.cargar(r.archivos);
  }

  /** Si otra persona ha publicado mientras tanto, lo junta y vuelve a probar. */
  async publicar(mensaje: string): Promise<Publicado> {
    this.publicando = true;
    this.vez++;
    try {
      return await this.mandar(mensaje, 0);
    } finally {
      this.publicando = false;
    }
  }
  private async mandar(mensaje: string, intento: number): Promise<Publicado> {
    if (this.pendientes().some((p) => p.choque)) throw new HayChoques('Antes de publicar, elige con qué te quedas.');
    const enviados = new Map<string, string | null>();
    const cambios: { path: string; antes: string | null; texto: string | null }[] = [];
    for (const path of new Set([...this.base.keys(), ...this.actual.keys()])) {
      const antes = this.base.get(path) ?? null;
      const texto = this.actual.get(path) ?? null;
      if (antes === texto) continue;
      enviados.set(path, texto);
      cambios.push({ path, antes, texto });
    }
    const movidas = this.movidas;
    try {
      const r = await pedir<Publicado>('/api/editor/publicar', { mensaje, foto: this.foto, cambios, propuestas: [...this.propuestas] });
      // Lo que se haya escrito mientras se publicaba sigue pendiente.
      const base = new Map(this.base);
      for (const [path, t] of enviados) {
        if (t === null) base.delete(path);
        else base.set(path, t);
      }
      this.hechos = [];
      this.deshechos = [];
      this.movidas = new Map([...this.movidas].filter(([a, de]) => movidas.get(a) !== de));
      this.choques = new Map();
      this.propuestas = new Set();
      this.base = base;
      this.foto = r.foto;
      if (r.archivos) this.cargar(r.archivos);
      else this.avisa();
      this.persistir();
      return r;
    } catch (e) {
      if (!(e instanceof ErrorServidor) || e.codigo !== 409 || !e.datos.archivos) throw e;
      this.foto = String(e.datos.foto);
      this.cargar(e.datos.archivos as Record<string, string>);
      if (!this.pendientes().length) return { subido: true, foto: this.foto, archivos: null };
      if (intento >= 3) throw e;
      return this.mandar(mensaje, intento + 1);
    }
  }
}

export const almacen = new Almacen();

export function useAlmacen() {
  useSyncExternalStore(almacen.suscribir, almacen.version);
  return almacen;
}
