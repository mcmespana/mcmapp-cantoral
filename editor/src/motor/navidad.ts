/**
 * Los ajustes de la app MCM Cantoral (`songs/cantoralConfig`): leerlos, prepararlos para
 * guardar y contar qué ve la gente hoy. El servidor es `scripts/admin/app_cantoral.py`, y la
 * app los lee en `mcmcantoral/utils/cantoralConfig.ts`: `comoVa` sigue sus mismas reglas.
 */
import type { Archivos } from './catalogo';
import type { Coro } from './listas';
import { type Edicion, eventos, type Repertorio } from './repertorios';
import { llano } from './titulos';

type Crudo = Record<string, unknown>;
export interface AjustesApp { updatedAt?: number; data?: Crudo }
/** Las que dejan editar canciones desde la app. `caduca`, en milisegundos. */
export interface Clave { id: string; nombre: string; caduca?: number | null; creada?: number | null; quien?: string }

export type Por = '' | 'both' | 'cloud' | 'local';
export interface ElEvento {
  titulo: string;
  sitio: string;
  fecha: string;
  eventId?: string;
  year?: number;
  coro: { id?: string; name: string } | null;
  /** Los elegidos, en orden. Ninguno: todos los de la edición. */
  packs: string[];
  directo: string;
  por: Por;
  /** Con qué clave del directo se puso el código para dirigir. '': no hay código. */
  codigoDe: string;
  /** Uno nuevo; '' lo quita y `null` deja el que haya. */
  codigo: string | null;
}
export interface Navidad { puesta: boolean; desde: string; hasta: string; categoria: string; evento: ElEvento | null }

const texto = (x: unknown) => (typeof x === 'string' ? x.trim() : '');
const objeto = (x: unknown): Crudo => (x && typeof x === 'object' && !Array.isArray(x) ? x as Crudo : {});

export function leerNavidad(a: AjustesApp | null): Navidad {
  const d = objeto(a?.data);
  const e = objeto(d.event);
  const coro = objeto(e.choir);
  const por = texto(e.liveTransport) as Por;
  const directo = texto(e.liveKey);
  return {
    puesta: d.mode === 'navidad', desde: texto(d.from), hasta: texto(d.to), categoria: texto(d.featuredCategory),
    evento: texto(e.title) ? {
      titulo: texto(e.title), sitio: texto(e.place), fecha: texto(e.date),
      ...(texto(e.eventId) && Number(e.year) ? { eventId: texto(e.eventId), year: Number(e.year) } : {}),
      coro: texto(coro.name) ? { ...(texto(coro.id) ? { id: texto(coro.id) } : {}), name: texto(coro.name) } : null,
      packs: Array.isArray(e.packs) ? e.packs.map(texto).filter(Boolean) : [],
      directo, por: ['both', 'cloud', 'local'].includes(por) ? por : '', codigoDe: texto(e.leadPinHash) ? directo : '', codigo: null,
    } : null,
  };
}

/** Lo que se le manda al servidor. */
export function paraGuardar(n: Navidad): { navidad: Crudo; codigo?: string } {
  const e = n.evento;
  return {
    navidad: {
      enabled: n.puesta, from: n.desde, to: n.hasta, featuredCategory: n.categoria,
      event: e && {
        title: e.titulo.trim(), place: e.sitio.trim(), date: e.fecha, packs: e.packs, liveKey: e.directo.trim(), liveTransport: e.por,
        choir: e.coro, ...(e.eventId && e.year ? { eventId: e.eventId, year: e.year } : {}),
      },
    },
    ...(e && e.codigo !== null ? { codigo: e.codigo } : {}),
  };
}

const iguales = (a: Navidad, b: Navidad) => JSON.stringify(paraGuardar(a)) === JSON.stringify(paraGuardar(b));
export const cambiada = (a: Navidad, b: Navidad) => !iguales(a, b);

/** Todos los repertorios de una edición, también el listado con todas. */
export const packsDe = (e: Edicion | undefined): Repertorio[] => (e ? [...e.packs, ...(e.listado ? [e.listado] : [])] : []);

/** Con qué coro de los de las apps se corresponde el que tiene escrito el evento. */
const suCoro = (coros: Record<string, Coro>, nombre: string) => {
  const id = Object.keys(coros).find((k) => llano(coros[k].name) === llano(nombre));
  return id ? { id, name: coros[id].name } : { name: nombre };
};

/** El evento de una edición: lo que ya se sabe de ella, y el directo con su clave puesta. */
export function deEdicion(a: Archivos, ed: Edicion, coros: Record<string, Coro>): ElEvento {
  const ev = ed.eventId ? eventos(a)[ed.eventId] : undefined;
  const suya = ev?.editions[String(ed.year)] ?? {};
  return {
    titulo: ed.titulo, sitio: suya.place ?? '', fecha: suya.date ?? '', eventId: ed.eventId, year: ed.year,
    coro: ev?.choir?.name ? suCoro(coros, ev.choir.name) : null, packs: [], directo: `${ed.eventId}-${ed.year}`.slice(0, 64), por: '', codigoDe: '', codigo: null,
  };
}

/** Si el código que había ya no vale, porque depende de la clave del directo. */
export const sinCodigo = (e: ElEvento) => !e.codigo && !!e.codigoDe && e.codigo === null && e.codigoDe !== e.directo.trim();
export const hayCodigo = (e: ElEvento) => (e.codigo === null ? !!e.codigoDe && e.codigoDe === e.directo.trim() : !!e.codigo);

const dia = (campo: string) => new Date(`${campo}T12:00`).toLocaleDateString('es', { day: 'numeric', month: 'long' });

/** Qué ve la gente hoy (`2026-12-26`), en una frase. */
export function comoVa(n: Navidad, hoy: string, revision = false): { va: boolean; dice: string } {
  if (!n.puesta) return { va: false, dice: 'Apagado' };
  if (revision) return { va: false, dice: 'No sale mientras dure la revisión de tiendas' };
  if (n.desde && hoy < n.desde) return { va: false, dice: `Empieza el ${dia(n.desde)}` };
  if (n.hasta && hoy > n.hasta) return { va: false, dice: `Terminó el ${dia(n.hasta)}` };
  return { va: true, dice: n.hasta ? `Puesto en la app hasta el ${dia(n.hasta)}` : 'Puesto en la app, sin fecha de fin' };
}

export const CLAVE_DIRECTO = /^[A-Za-z0-9_-]{1,64}$/;
/** Lo que no deja guardar. */
export function falla(n: Navidad): string {
  const e = n.evento;
  if (n.desde && n.hasta && n.desde > n.hasta) return '«Desde» es después de «Hasta».';
  if (!e) return '';
  if (!e.titulo.trim()) return 'Al evento le falta el título.';
  if (e.directo.trim() && !CLAVE_DIRECTO.test(e.directo.trim())) return 'La clave del directo solo puede llevar letras, números y guiones.';
  if (e.codigo && !/^\d{4}$/.test(e.codigo)) return 'El código para dirigir son cuatro cifras.';
  if (e.codigo && !e.directo.trim()) return 'Para poner un código hace falta la clave del directo.';
  return '';
}

/** Lo que se puede guardar, pero igual no es lo que se quería. */
export function reparos(n: Navidad, packs: Repertorio[]): string[] {
  const e = n.evento;
  if (!e || !n.puesta) return [];
  const out: string[] = [];
  if (!e.packs.length && !packs.length) out.push(e.year ? `Los repertorios de ${e.year} todavía no están: la app dirá que aún no hay.` : 'Sin repertorios elegidos, la app los enseña todos.');
  if (!e.directo.trim()) out.push('Sin clave del directo no sale el botón de unirse.');
  if (sinCodigo(e)) out.push('Al cambiar la clave del directo, el código para dirigir deja de valer. Pon otro.');
  return out;
}

/** La contraseña vale hasta que acaba ese día, a la hora de aquí. */
export const finDelDia = (campo: string) => new Date(`${campo}T23:59:59`).getTime();
