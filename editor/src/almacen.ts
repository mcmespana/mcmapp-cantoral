/**
 * Todo el cantoral en memoria. `base` es lo que hay publicado y `actual` lo que
 * se ve: la diferencia son los cambios por publicar, que se quedan en este
 * navegador hasta entonces. Cualquier cosa que toque ficheros pasa por
 * `aplicar` y se puede deshacer, también las de muchas canciones a la vez.
 */
import { useSyncExternalStore } from 'react';
import { type Catalogo, leerCatalogo, type Lote, lote } from './motor/catalogo';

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
}

export interface Pendiente {
  path: string;
  tipo: 'nueva' | 'borrada' | 'cambiada' | 'movida';
  /** Si se ha movido, dónde está publicada. */
  de?: string;
  antes: string | null;
  despues: string | null;
  /** También ha cambiado en el servidor mientras tanto. */
  choque: boolean;
}

interface Guardado {
  cambios: Record<string, [string | null, string | null]>;
  movidas: [string, string][];
}

class Almacen {
  base = new Map<string, string>();
  actual = new Map<string, string>();
  modo: 'servidor' | 'prueba' = 'prueba';
  ia = false;
  cargado = false;
  sinSitio = false;
  /** Dónde está ahora → dónde está publicada. */
  movidas = new Map<string, string>();
  choques = new Set<string>();
  private hechos: Paso[] = [];
  private deshechos: Paso[] = [];
  private oyentes = new Set<() => void>();
  private foto = 0;
  private catalogo: Catalogo | null = null;
  private pend: Pendiente[] | null = null;
  private reloj: ReturnType<typeof setTimeout> | undefined;
  /** El editor de la canción abierta se entera por aquí de lo que cambia fuera. */
  alMover: (mueve: [string, string][]) => void = () => {};
  alCambiar: (path: string) => void = () => {};

  suscribir = (f: () => void) => {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  };
  version = () => this.foto;
  private avisa() {
    this.foto++;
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
  cargar(archivos: Record<string, string>) {
    const g = this.cargado ? this.aGuardar() : (JSON.parse(leer('trabajo') ?? 'null') as Guardado | null);
    this.base = new Map(Object.entries(archivos));
    this.actual = new Map(this.base);
    this.movidas = new Map();
    this.choques = new Set();
    for (const [path, [antes, despues]] of Object.entries(g?.cambios ?? {})) {
      const hay = this.base.get(path) ?? null;
      if (hay === despues) continue;
      if (hay !== antes) this.choques.add(path);
      this.poner(path, despues);
    }
    for (const [a, de] of g?.movidas ?? []) if (this.actual.has(a) && this.base.has(de) && !this.actual.has(de)) this.movidas.set(a, de);
    this.cargado = true;
    this.avisa();
  }

  private poner(path: string, texto: string | null) {
    if (texto === null) this.actual.delete(path);
    else this.actual.set(path, texto);
  }

  private aGuardar(): Guardado {
    const cambios: Guardado['cambios'] = {};
    for (const p of this.pendientes()) {
      if (p.de) cambios[p.de] = [this.base.get(p.de) ?? null, this.actual.get(p.de) ?? null];
      cambios[p.path] = [this.base.get(p.path) ?? null, this.actual.get(p.path) ?? null];
    }
    return { cambios, movidas: [...this.movidas] };
  }
  persistir = () => {
    clearTimeout(this.reloj);
    const g = this.aGuardar();
    const sinSitio = !guardar('trabajo', Object.keys(g.cambios).length ? JSON.stringify(g) : null);
    if (sinSitio !== this.sinSitio) {
      this.sinSitio = sinSitio;
      this.foto++;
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
    for (const [de] of mueve) this.movidas.delete(de);
    mueve.forEach(([, a], i) => {
      if (origen[i] !== a && this.base.has(origen[i])) this.movidas.set(a, origen[i]);
    });
    this.alMover(mueve);
  }

  /** Hace un cambio. Devuelve si ha cambiado algo. */
  aplicar(l: Lote): boolean {
    const cambios = [...l.pon]
      .map(([path, despues]) => ({ path, antes: this.actual.get(path) ?? null, despues }))
      .filter((c) => c.antes !== c.despues);
    if (!cambios.length) return false;
    this.hechos.push({ titulo: l.titulo, mueve: l.mueve, cambios });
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

  pendientes(): Pendiente[] {
    if (this.pend) return this.pend;
    const out: Pendiente[] = [];
    const origenes = new Set(this.movidas.values());
    for (const [path, texto] of this.actual) {
      const de = this.movidas.get(path);
      // Si la que estaba aquí se ha ido a otro sitio, esta es nueva aunque el archivo ya existiera.
      const publicada = !de && origenes.has(path) ? null : this.base.get(de ?? path) ?? null;
      if (!de && publicada === texto) continue;
      out.push({ path, de, tipo: de ? 'movida' : publicada === null ? 'nueva' : 'cambiada', antes: publicada, despues: texto, choque: this.choques.has(path) || (!!de && this.choques.has(de)) });
    }
    for (const [path, antes] of this.base) {
      if ((!this.actual.has(path) || this.movidas.has(path)) && !origenes.has(path)) out.push({ path, tipo: 'borrada', antes, despues: null, choque: this.choques.has(path) });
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
  }

  async abrir(): Promise<void> {
    const r = await pedir<{ modo: 'servidor' | 'prueba'; ia: boolean; archivos: Record<string, string> }>('/api/editor/estado');
    this.modo = r.modo;
    this.ia = r.ia;
    this.cargar(r.archivos);
  }

  async publicar(mensaje: string): Promise<{ aviso?: string; subido?: boolean; reinicia?: boolean }> {
    const enviados = new Map<string, string | null>();
    const cambios: { path: string; antes: string | null; texto: string | null }[] = [];
    for (const path of new Set([...this.base.keys(), ...this.actual.keys()])) {
      const antes = this.base.get(path) ?? null;
      const texto = this.actual.get(path) ?? null;
      if (antes === texto) continue;
      enviados.set(path, texto);
      cambios.push({ path, antes, texto });
    }
    try {
      const r = await pedir<{ aviso?: string; subido?: boolean; reinicia?: boolean; archivos: Record<string, string> | null }>('/api/editor/publicar', { mensaje, cambios });
      // Lo que se haya escrito mientras se publicaba sigue pendiente.
      const base = new Map(this.base);
      for (const [path, t] of enviados) {
        if (t === null) base.delete(path);
        else base.set(path, t);
      }
      this.hechos = [];
      this.deshechos = [];
      this.movidas = new Map();
      this.choques = new Set();
      this.base = base;
      if (r.archivos) this.cargar(r.archivos);
      else this.avisa();
      this.persistir();
      for (const p of base.keys()) this.alCambiar(p);
      return r;
    } catch (e) {
      if (e instanceof ErrorServidor && e.codigo === 409) {
        for (const c of (e.datos.conflictos ?? []) as { path: string; texto: string | null }[]) {
          this.choques.add(c.path);
          if (c.texto === null) this.base.delete(c.path);
          else this.base.set(c.path, c.texto);
        }
        this.avisa();
      }
      throw e;
    }
  }
}

export const almacen = new Almacen();

export function useAlmacen() {
  useSyncExternalStore(almacen.suscribir, almacen.version);
  return almacen;
}
