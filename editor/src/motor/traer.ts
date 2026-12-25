/** Canciones que aún no están en el cantoral, vengan de donde vengan, y cómo entran. */
import { abrirHueco, type Catalogo, conDato, crear, type Estado, type Fila, leerCatalogo, type Lote, NAVIDAD, numeroLibre, type Reservas, usados } from './catalogo';
import { transportar } from './acordes';
import { dato, leerDatos, transportarCancion } from './cancion';
import type { Situacion } from './fuentes';
import { aplicar } from './util';

export interface Original {
  texto?: string;
  fotos?: string[];
}
/** De una canción puede haber varias: la del Word, la de doceacordes… Se elige. */
export interface Version {
  nombre: string;
  texto?: string;
  pedir?: () => Promise<{ texto: string; original?: Original }>;
  original?: Original;
}
export interface Candidata {
  id: string;
  titulo: string;
  autor: string;
  /** Dónde estaba en su fuente: «A 12», «Página 3». */
  sitio: string;
  grupo: string;
  versiones: Version[];
  letra: string;
  numero: number | null;
  sub?: string;
  estado: Estado;
  avisos: string[];
  situacion: Situacion;
  /** Con qué clave se archiva, si se puede. */
  archivar?: string;
  /** Con qué se abre: si el original manda, se ve antes. */
  ver?: 'hoja' | 'original';
  /** Qué versión entra al añadir muchas de golpe. */
  bulto?: number;
}
export interface Entrada {
  texto: string;
  letra: string;
  numero: number | null;
  sub?: string;
  estado: Estado;
  /** Con el número ocupado: las de detrás corren. Sin esto, va al primer hueco. */
  empuja?: boolean;
  original?: Original;
}

/** Título, autor… corregidos antes de entrar. */
export function conCabecera(texto: string, c: { title?: string; artist?: string }): string {
  let t = texto;
  for (const k of ['title', 'artist'] as const) if (c[k] !== undefined && c[k] !== dato(t, k)) t = conDato(t, k, c[k] ? [c[k]] : []);
  return t;
}

export const conTags = (texto: string, tags: Iterable<string>) => conDato(texto, 'tag', [...new Set([...(leerDatos(texto).tag ?? []), ...tags])]);

/** Cuántos semitonos hay de un tono al otro (−5…6), o 0 si falta alguno. */
export function entreTonos(de: string, a: string): number {
  if (!de || !a) return 0;
  for (let n = -5; n <= 6; n++) if (n && [false, true].some((b) => transportar(de.replace(/m.*$/, ''), n, b) === a.replace(/m.*$/, ''))) return n;
  return 0;
}
/** La misma canción en el tono que ya tenía en otra parte. */
export const enTono = (texto: string, a: string) => {
  const n = entreTonos(dato(texto, 'key'), a);
  return n ? aplicar(texto, transportarCancion(texto, n)) : texto;
};

const junta = (a: Lote, b: Lote): Lote => ({ titulo: b.titulo, pon: new Map([...a.pon, ...b.pon]), mueve: [...a.mueve, ...b.mueve] });
function con(cat: Catalogo, l: Lote): Catalogo {
  const m = new Map(cat.archivos);
  for (const [p, t] of l.pon) if (t === null) m.delete(p);
  for (const [p, t] of l.pon) if (t !== null) m.set(p, t);
  return leerCatalogo(m);
}

/** Entran todas en un solo cambio, cada una con su número. */
export function anadir(cat: Catalogo, entradas: Entrada[], reservas: Reservas): Lote & { paths: string[] } {
  let l: Lote = { titulo: '', pon: new Map(), mueve: [] };
  let c = cat;
  const e0 = entradas[0];
  if (entradas.length === 1 && e0.empuja && e0.numero && usados(cat, e0.letra).has(e0.numero)) {
    l = abrirHueco(cat, e0.letra, e0.numero);
    c = con(cat, l);
  }
  const cogidos = new Map<string, Set<number>>();
  const nuevas = entradas.map((e) => {
    const s = cogidos.get(e.letra) ?? new Set<number>();
    cogidos.set(e.letra, s);
    const numero = numeroLibre(c, e.letra, reservas, e.numero, s);
    s.add(numero);
    return { letra: e.letra, numero, texto: e.texto, estado: e.estado, ...(cat.porLetra.get(e.letra)?.clave === NAVIDAD ? { sub: e.sub ?? '' } : {}) };
  });
  const n = crear(c, nuevas);
  return { ...junta(l, n), paths: n.paths };
}

export const yaHay = (cat: Catalogo, titulo: string, clave: (s: string) => string): Fila | undefined => {
  const k = clave(titulo);
  return k ? cat.filas.find((f) => clave(f.titulo) === k) : undefined;
};
