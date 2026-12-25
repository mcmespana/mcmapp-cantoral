/** Lo que se puede traer, cargado una vez en segundo plano, y cotejado con el catálogo. */
import { useEffect, useSyncExternalStore } from 'react';
import { almacen, pedir, useAlmacen } from './almacen';
import { type Catalogo, type Reservas, SIN_RESERVAS } from './motor/catalogo';
import { type Cotejo, cotejar, type Fuentes, IGNORADAS, type Ignoradas } from './motor/fuentes';

let fuentes: Fuentes | null = null;
let fallo = '';
let yendo: Promise<void> | null = null;
let foto = 0;
const oyentes = new Set<() => void>();
const avisa = () => {
  foto++;
  for (const f of oyentes) f();
};

export function cargarFuentes(otraVez = false): Promise<void> {
  if (yendo || (fuentes && !otraVez)) return yendo ?? Promise.resolve();
  yendo = pedir<Fuentes>('/api/editor/fuentes')
    .then((f) => {
      fuentes = f;
      fallo = '';
    })
    .catch((e: Error) => { fallo = e.message; })
    .finally(() => {
      yendo = null;
      avisa();
    });
  return yendo;
}

let memo: { cat: Catalogo; f: Fuentes; ign: string; c: Cotejo } | null = null;
export const ignoradas = (): Ignoradas => JSON.parse(almacen.leer(IGNORADAS) ?? '{}');
/** El cotejo de ahora mismo, o null si aún no han llegado las fuentes. */
export function cotejo(): Cotejo | null {
  if (!fuentes) return null;
  const { cat } = almacen;
  const ign = almacen.leer(IGNORADAS) ?? '{}';
  if (memo?.cat !== cat || memo.f !== fuentes || memo.ign !== ign) memo = { cat, f: fuentes, ign, c: cotejar(cat, fuentes, JSON.parse(ign)) };
  return memo.c;
}
export const reservas = (): Reservas => cotejo()?.reservas ?? SIN_RESERVAS;

export function useFuentes(): { fuentes: Fuentes | null; cotejo: Cotejo | null; fallo: string } {
  useAlmacen();
  useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => foto);
  useEffect(() => { void cargarFuentes(); }, []);
  return { fuentes, cotejo: cotejo(), fallo };
}
