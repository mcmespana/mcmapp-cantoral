/**
 * Dos personas a la vez. `juntar` mezcla lo que ha cambiado cada una en un
 * archivo; `replantar` pone lo que yo tenía a medias encima de un cantoral que
 * ha cambiado mientras tanto.
 *
 * Solo hay choque cuando las dos han tocado lo mismo. Entonces el texto que
 * queda es el mío con todo lo demás ya juntado, y el `Choque` guarda lo justo
 * para decidir: comparar `antes`, el texto de ahora y `suyo` da los trozos en
 * los que no estamos de acuerdo, y ninguno más.
 */
import { conNumero, numeroDe, slugDe } from './catalogo';
import { parejas } from './diferencias';

export interface Choque {
  antes: string;
  /** Lo de la otra persona. Null: ha borrado el archivo. */
  suyo: string | null;
}
export interface Trozo {
  antes: string[];
  mio: string[];
  suyo: string[];
}
type Parte = { igual: string[] } | Trozo;

const iguales = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Lo cambiado por uno solo ya está resuelto; lo cambiado por los dos, no. */
function partir(a: string[], m: string[], s: string[]): Parte[] {
  const enM = new Map(parejas(a, m));
  const enS = new Map(parejas(a, s));
  const out: Parte[] = [];
  const trozo = (x: string[], y: string[], z: string[]) => {
    if (iguales(y, x) || iguales(y, z)) out.push({ igual: z });
    else if (iguales(z, x)) out.push({ igual: y });
    else out.push({ antes: x, mio: y, suyo: z });
  };
  let [i, j, k] = [0, 0, 0];
  for (let q = 0; q < a.length; q++) {
    const jm = enM.get(q);
    const ks = enS.get(q);
    if (jm === undefined || ks === undefined) continue;
    trozo(a.slice(i, q), m.slice(j, jm), s.slice(k, ks));
    out.push({ igual: [a[q]] });
    [i, j, k] = [q + 1, jm + 1, ks + 1];
  }
  trozo(a.slice(i), m.slice(j), s.slice(k));
  return out;
}

/** Un acorde, una palabra o un signo. */
const fichas = (l: string) => l.match(/\[[^\]]*\]|\{[\w-]+|[\p{L}\p{N}]+|[^]/gu) ?? [];
const parecido = (a: string[], b: string[]) => (a.length + b.length ? (2 * parejas(a, b).length) / (a.length + b.length) : 1);

/** Los tres textos con lo que no choca ya juntado: solo se distinguen en lo que choca. */
interface Tres { antes: string; mio: string; suyo: string }

function juntarTexto(antes: string, mio: string, suyo: string): Tres {
  const r: [string[], string[], string[]] = [[], [], []];
  const pon = (x: string[], y = x, z = x) => [x, y, z].forEach((ls, i) => r[i].push(...ls));
  for (const p of partir(antes.split('\n'), mio.split('\n'), suyo.split('\n'))) {
    if ('igual' in p) {
      pon(p.igual);
      continue;
    }
    // Con las mismas líneas se mira una a una, y dentro de cada una lo que ha tocado cada cual.
    const n = p.antes.length;
    const lineas = n && p.mio.length === n && p.suyo.length === n
      ? p.antes.map((l, i) => {
        const [a, m, s] = [fichas(l), fichas(p.mio[i]), fichas(p.suyo[i])];
        return parecido(a, m) >= 0.5 && parecido(a, s) >= 0.5 ? partir(a, m, s) : null;
      })
      : [null];
    if (lineas.includes(null)) pon(p.antes, p.mio, p.suyo);
    else {
      for (const partes of lineas as Parte[][]) {
        const de = (k: keyof Trozo) => partes.map((x) => ('igual' in x ? x.igual : x[k]).join('')).join('');
        pon([de('antes')], [de('mio')], [de('suyo')]);
      }
    }
  }
  return { antes: r[0].join('\n'), mio: r[1].join('\n'), suyo: r[2].join('\n') };
}

// ── Repertorios, etiquetas y categorías ──

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Quiza = Json | undefined;
const mismo = (a: Quiza, b: Quiza) => JSON.stringify(a) === JSON.stringify(b);
const esObjeto = (x: Quiza): x is { [k: string]: Json } => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Con qué se reconoce una entrada de una lista aunque la cambien. */
function clavesDe(xs: Json[]): string[] {
  const veces = new Map<string, number>();
  return xs.map((x) => {
    const k = esObjeto(x) ? String(x.id ?? x.song ?? x.title ?? JSON.stringify(x)) : JSON.stringify(x);
    const n = (veces.get(k) ?? 0) + 1;
    veces.set(k, n);
    return n > 1 ? `${k}#${n}` : k;
  });
}

function juntarLista(a: Json[], m: Json[], s: Json[]): [Json, Json, Json] {
  const [ka, km, ks] = [clavesDe(a), clavesDe(m), clavesDe(s)];
  const [ia, im, is] = [[ka, a], [km, m], [ks, s]].map(([k, v]) => new Map((k as string[]).map((x, i) => [x, (v as Json[])[i]])));
  // Si uno la quita y el otro la cambia, se queda.
  const sigue = (k: string) => (im.has(k) && is.has(k)) || !ia.has(k) || (im.has(k) ? !mismo(im.get(k), ia.get(k)) : is.has(k) && !mismo(is.get(k), ia.get(k)));
  const orden = partir(ka, km, ks).flatMap((p) => ('igual' in p ? p.igual : [...p.suyo, ...p.mio]));
  const claves = [...new Set([...orden, ...km, ...ks])].filter(sigue);
  const tres = claves.map((k) => (im.has(k) && is.has(k) ? juntarValor(ia.get(k), im.get(k), is.get(k)) : Array(3).fill(im.get(k) ?? is.get(k))) as [Json, Json, Json]);
  return [0, 1, 2].map((i) => tres.map((t) => t[i])) as [Json, Json, Json];
}

function juntarValor(a: Quiza, m: Quiza, s: Quiza): [Quiza, Quiza, Quiza] {
  if (mismo(m, s) || mismo(a, m)) return [s, s, s];
  if (mismo(a, s)) return [m, m, m];
  if (Array.isArray(m) && Array.isArray(s)) return juntarLista(Array.isArray(a) ? a : [], m, s);
  if (!esObjeto(m) || !esObjeto(s)) return [a, m, s];
  const r: { [k: string]: Json }[] = [{}, {}, {}];
  for (const k of new Set([...Object.keys(m), ...Object.keys(s)])) {
    juntarValor(esObjeto(a) ? a[k] : undefined, m[k], s[k]).forEach((v, i) => {
      if (v !== undefined) r[i][k] = v;
    });
  }
  return r as [Json, Json, Json];
}

const bien = (t: string) => {
  try {
    JSON.parse(t);
    return true;
  } catch {
    return false;
  }
};

/** El archivo con lo de los dos. Hay `choque` si en algo no se puede decidir. */
export function juntar(path: string, antes: string | null, mio: string, suyo: string): { texto: string; choque: Choque | null } {
  if (mio === suyo || antes === mio) return { texto: suyo, choque: null };
  if (antes === suyo) return { texto: mio, choque: null };
  let t: Tres;
  if (path.endsWith('.json') && bien(mio) && bien(suyo) && bien(antes ?? '{}')) {
    const [a, m, s] = juntarValor(JSON.parse(antes ?? '{}'), JSON.parse(mio), JSON.parse(suyo)).map((x) => `${JSON.stringify(x ?? {}, null, 2)}\n`);
    t = { antes: a, mio: m, suyo: s };
  } else t = juntarTexto(antes ?? '', mio, suyo);
  return { texto: t.mio, choque: t.mio === t.suyo ? null : { antes: t.antes, suyo: t.suyo } };
}

/** En qué trozos no estamos de acuerdo, tal como está ahora el texto. */
export const trozos = (c: Choque, mio: string): Trozo[] =>
  c.suyo === null ? [] : partir(c.antes.split('\n'), mio.split('\n'), c.suyo.split('\n')).filter((p): p is Trozo => !('igual' in p));

export type Eleccion = 'mio' | 'suyo' | 'los dos';
/** Decide un trozo. Sin más trozos, ya no hay choque. */
export function elegir(path: string, c: Choque, mio: string, cual: number, que: Eleccion): { texto: string; choque: Choque | null } {
  if (c.suyo === null) return { texto: mio, choque: null };
  const [a, m]: string[][] = [[], []];
  let n = 0;
  for (const p of partir(c.antes.split('\n'), mio.split('\n'), c.suyo.split('\n'))) {
    if ('igual' in p) {
      a.push(...p.igual);
      m.push(...p.igual);
    } else if (n++ === cual) {
      a.push(...p.suyo);
      m.push(...(que === 'mio' ? p.mio : que === 'suyo' ? p.suyo : [...p.suyo, ...p.mio]));
    } else {
      a.push(...p.antes);
      m.push(...p.mio);
    }
  }
  let texto = m.join('\n');
  // Una coma de más al elegir a trozos: entonces se elige entero.
  if (path.endsWith('.json') && !bien(texto)) texto = que === 'mio' ? mio : c.suyo;
  const choque = { antes: a.join('\n'), suyo: c.suyo };
  return { texto, choque: trozos(choque, texto).length ? choque : null };
}

// ── Todo lo que yo tenía a medias ──

export interface Cambio {
  path: string;
  /** Si se ha movido, dónde estaba. */
  de?: string;
  antes: string | null;
  despues: string | null;
}
export interface Replantado {
  actual: Map<string, string>;
  /** Dónde está ahora → dónde está publicada. */
  movidas: Map<string, string>;
  choques: Map<string, Choque>;
  /** Las que tienen algo de los dos, sin choque. */
  juntadas: string[];
  /** Mías que cambian de número porque el suyo lo ha cogido otra. */
  renumeradas: [string, string][];
  /** Yo la borraba y otra persona la ha cambiado: vuelve. */
  restauradas: string[];
}

const carpeta = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
const archivo = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const esCancion = (p: string) => p.endsWith('.cho');

/** Dónde está ahora una canción que ya no está donde estaba. */
function buscar(base: ReadonlyMap<string, string>, path: string, antes: string, conocidas?: ReadonlyMap<string, string>): string | null {
  if (base.has(path)) return path;
  if (!esCancion(path)) return null;
  const s = slugDe(archivo(path));
  let mejor: string | null = null;
  let cuanto = 0.5;
  for (const [p, t] of base) {
    if (!esCancion(p) || conocidas?.has(p) || slugDe(archivo(p)) !== s) continue;
    const q = t === antes ? 2 : parecido(antes.split('\n'), t.split('\n'));
    if (q >= cuanto) [mejor, cuanto] = [p, q];
  }
  return mejor;
}

/** Un número libre al final de su categoría. */
export function alFinal(actual: ReadonlyMap<string, string>, path: string): string {
  let n = 0;
  for (const p of actual.keys()) if (carpeta(p) === carpeta(path)) n = Math.max(n, numeroDe(archivo(p)) ?? 0);
  return carpeta(path) + conNumero(archivo(path), n + 1);
}

/**
 * `conocidas` es lo publicado de lo que se partía, si se sabe: así no se
 * confunde una que ya estaba con la que se ha movido.
 */
export function replantar(base: ReadonlyMap<string, string>, cambios: Cambio[], previos: ReadonlyMap<string, Choque> = new Map(), conocidas?: ReadonlyMap<string, string>): Replantado {
  const r: Replantado = { actual: new Map(base), movidas: new Map(), choques: new Map(), juntadas: [], renumeradas: [], restauradas: [] };
  const poner: { path: string; de?: string; texto: string; choque: Choque | null }[] = [];
  for (const c of cambios) {
    const origen = c.de ?? c.path;
    const previo = previos.get(c.path);
    if (c.antes === null) {
      if (c.despues !== null) poner.push({ path: c.path, texto: c.despues, choque: previo ?? null });
      continue;
    }
    const esta = buscar(base, origen, c.antes, conocidas);
    if (c.despues === null) {
      if (esta === null) continue;
      if (base.get(esta) === c.antes) r.actual.delete(esta);
      else r.restauradas.push(esta);
      continue;
    }
    if (esta === null) {
      // La han borrado. Si yo solo la movía, borrada se queda.
      if (c.despues !== c.antes) poner.push({ path: c.path, texto: c.despues, choque: { antes: c.antes, suyo: null } });
      continue;
    }
    const suyo = base.get(esta) as string;
    // Si también la han cambiado de sitio, vale el suyo.
    const path = esta === origen ? c.path : esta;
    let j = juntar(path, c.antes, c.despues, suyo);
    if (previo && previo.suyo !== null) {
      if (suyo === c.antes) j = { texto: c.despues, choque: previo };
      else {
        const nuevo = juntar(path, c.antes, previo.suyo, suyo);
        j = nuevo.choque ? { texto: c.despues, choque: { antes: '', suyo } } : juntar(path, previo.antes, c.despues, nuevo.texto);
      }
    }
    if (suyo !== c.antes && c.despues !== c.antes && !j.choque && j.texto !== suyo) r.juntadas.push(path);
    r.actual.delete(esta);
    poner.push({ path, de: path === esta ? undefined : esta, ...j });
  }
  const mias = new Set(poner.map((p) => p.path));
  for (const p of poner) {
    const hay = r.actual.get(p.path);
    if (hay !== undefined && !p.de) {
      // Los dos hemos creado el mismo archivo.
      Object.assign(p, juntar(p.path, null, p.texto, hay));
    } else if (esCancion(p.path)) {
      const n = numeroDe(archivo(p.path));
      const cogido = n !== null && [...r.actual.keys()].some((q) => carpeta(q) === carpeta(p.path) && numeroDe(archivo(q)) === n && !mias.has(q) && !conocidas?.has(q));
      if (hay !== undefined || cogido) {
        const a = alFinal(new Map([...r.actual, ...poner.map((x): [string, string] => [x.path, ''])]), p.path);
        r.renumeradas.push([p.path, a]);
        mias.add(a);
        p.path = a;
      }
    }
    r.actual.set(p.path, p.texto);
    if (p.de) r.movidas.set(p.path, p.de);
    if (p.choque) r.choques.set(p.path, p.choque);
  }
  return r;
}
