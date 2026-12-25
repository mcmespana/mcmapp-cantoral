/**
 * Lo que se puede traer: el Word grande y los sueltos, LaTeX, doceacordes, el
 * Word de villancicos y el cantoral de 2008. El servidor lo da ya convertido;
 * aquí se decide qué falta mirando el catálogo de ahora mismo, así que en
 * cuanto se añade una deja de salir como pendiente.
 */
import { type Catalogo, type Fila, NAVIDAD, type Reservas, usados } from './catalogo';
import { claveTitulo, llano, parecido, PorTitulo } from './titulos';

export interface DeWord {
  id: string;
  titulo: string;
  autor: string;
  letra: string;
  seccion: string;
  posicion: number | null;
  /** Word suelto del que viene; vacío = el grande. */
  archivo: string;
  avisos: string[];
  cho: string;
}
export interface DeLatex {
  id: string;
  titulo: string;
  letra: string;
  carpeta: string;
  original: string;
  cho: string;
}
export interface DeVillancicos {
  id: number;
  numero: number | null;
  titulo: string;
  autor: string;
  avisos: string[];
  cho: string;
  original: string;
}
export interface DeDoce {
  id: string;
  titulo: string;
  autor: string;
  url: string;
}
export interface Pagina2008 {
  page: number;
  note?: string;
  songs: { title: string; n?: number; sub?: string; repeat?: boolean }[];
}
export interface Fuentes {
  word: DeWord[];
  latex: DeLatex[];
  villancicos: DeVillancicos[];
  c2008: { file?: string; pages: Pagina2008[] };
  doce: DeDoce[];
}

export type Situacion = { como: 'falta' } | { como: 'esta' | 'fuera' | 'archivada'; fila?: Fila };
export const IGNORADAS = 'scripts/admin/import-ignored.json';
export type Ignoradas = Record<string, { title?: string; section?: string; section_letter?: string; archived_at?: string }>;

const enNavidad = (f: Fila) => f.categoria.clave === NAVIDAD || f.tambien.some((t) => t.categoria === NAVIDAD);
const parentesis = (s: string) => [...s.matchAll(/\(([^)]*)\)/g)].map((m) => claveTitulo(m[1]));

/** Qué título del índice de 2008 es cuál: los cortos no se emparejan por parecido. */
function puntos2008(pedido: string, titulo: string, texto: string, blando = false): number {
  const k = claveTitulo(titulo);
  const letra = llano(texto.replace(/\[[^\]]*\]|\{[^}]*\}|<[^>]*>/g, '')).replace(/[^a-z0-9]+/g, ' ').slice(0, 600);
  let mejor = 0;
  for (const v of new Set([claveTitulo(pedido), ...parentesis(pedido)].filter(Boolean))) {
    if (v === k) return 1;
    const n = v.split(' ').length;
    if (n >= 4 && letra.includes(v)) mejor = Math.max(mejor, 0.95);
    if (k && (blando || Math.min(n, k.split(' ').length) >= 3)) mejor = Math.max(mejor, parecido(v, k));
  }
  return mejor;
}

export interface Cotejo {
  word: Map<string, Situacion>;
  latex: Map<string, Situacion>;
  villancicos: Map<number, Situacion>;
  /** `página|título` */
  c2008: Map<string, Situacion>;
  doce: Map<string, Fila>;
  reservas: Reservas;
  /** De quién es cada número de Navidad: el papel de 2008 (1 a 18) y el Word. */
  duenos: Map<number, { titulo: string; de: '2008' | 'word' }>;
}

export const FUENTE_2008 = (pagina: number) => `Cantoral Villancicos Solidarios 2008 (p. ${pagina})`;

/**
 * La categoría de hoy de una sección del Word. Va por el nombre, no por la letra:
 * en el Word la N es Pascua, la L Alianza y la «N+1» los estribillos.
 */
export function letraDeWord(cat: Catalogo, w: Pick<DeWord, 'letra' | 'seccion'>): string {
  const raices = (t: string) => llano(t).split(/[^a-z]+/).filter((x) => x.length > 2 && x !== 'cantos').map((x) => x.slice(0, 5));
  const suyas = raices(w.seccion);
  const c = cat.categorias.find((x) => raices(x.nombre).some((r) => suyas.includes(r)));
  return c?.letra ?? (cat.porLetra.has(w.letra) ? w.letra : '');
}

export function cotejar(cat: Catalogo, f: Fuentes, ign: Ignoradas): Cotejo {
  const todas = new PorTitulo(cat.filas, (x) => x.titulo);
  const word = new Map<string, Situacion>();
  for (const w of f.word) {
    // Las de Words sueltos, solo por título exacto («A tu modo» no es «Tu modo»).
    const fila = w.archivo ? todas.exacto(w.titulo) : todas.buscar(w.titulo);
    word.set(w.id, fila ? { como: 'esta', fila } : { como: ign[w.id] ? 'archivada' : 'falta' });
  }
  const latex = new Map<string, Situacion>();
  for (const x of f.latex) {
    const fila = todas.buscar(x.titulo);
    latex.set(x.id, ign[`latex:${x.id}`] ? { como: 'archivada', fila } : fila ? { como: 'esta', fila } : { como: 'falta' });
  }

  // Villancicos: por el número de su {fuente} o, si no, por el título.
  const nav = cat.filas.filter(enNavidad);
  const porNumero = new Map<number, Fila>();
  for (const x of nav) {
    const m = /Villancicos Solidarios.*\(nº\s*(\d+)\)/.exec(x.fuente);
    if (m) porNumero.set(Number(m[1]), x);
  }
  const titulosNav = new PorTitulo(nav, (x) => x.titulo);
  const villancicos = new Map<number, Situacion>();
  for (const v of f.villancicos) {
    const fila = (v.numero !== null ? porNumero.get(v.numero) : undefined) ?? titulosNav.exacto(v.titulo);
    const otra = fila ?? todas.exacto(v.titulo);
    villancicos.set(v.id, fila ? { como: 'esta', fila } : otra ? { como: 'fuera', fila: otra } : { como: 'falta' });
  }

  const c2008 = new Map<string, Situacion>();
  for (const p of f.c2008.pages) {
    const aqui = nav.filter((x) => x.fuente.includes(`2008 (p. ${p.page})`));
    for (const s of p.songs) {
      let fila: Fila | undefined;
      let mejor = 0;
      for (const x of aqui) {
        const n = puntos2008(s.title, x.titulo, x.texto, true);
        if (n > mejor && n >= 0.7) [mejor, fila] = [n, x];
      }
      if (!fila) {
        for (const x of cat.filas) {
          const n = puntos2008(s.title, x.titulo, '');
          if (n > mejor && n >= 0.82) [mejor, fila] = [n, x];
        }
      }
      c2008.set(`${p.page}|${s.title}`, fila ? { como: enNavidad(fila) ? 'esta' : 'fuera', fila } : { como: 'falta' });
    }
  }

  const doce = new Map<string, Fila>();
  for (const d of f.doce) {
    const fila = todas.exacto(d.titulo);
    if (fila) doce.set(d.id, fila);
  }

  const duenos: Cotejo['duenos'] = new Map();
  for (let n = 1; n <= 18; n++) duenos.set(n, { titulo: '', de: '2008' });
  for (const p of f.c2008.pages) for (const s of p.songs) if (s.n && s.n <= 18) duenos.set(s.n, { titulo: s.title, de: '2008' });
  for (const v of f.villancicos) if (v.numero) duenos.set(v.numero, { titulo: v.titulo, de: 'word' });

  const reservas = new Map<string, Map<number, string>>();
  for (const w of f.word) {
    if (w.archivo || !w.letra || !w.posicion || word.get(w.id)?.como !== 'falta') continue;
    const letra = letraDeWord(cat, w);
    if (!letra || usados(cat, letra).has(w.posicion)) continue;
    if (!reservas.has(letra)) reservas.set(letra, new Map());
    reservas.get(letra)?.set(w.posicion, w.titulo);
  }
  const letraNav = cat.porClave.get(NAVIDAD)?.letra;
  if (letraNav) {
    const u = usados(cat, letraNav);
    const m = new Map<number, string>();
    for (const [n, d] of duenos) if (!u.has(n)) m.set(n, d.titulo || (d.de === '2008' ? 'Cantoral de 2008' : 'Word de villancicos'));
    reservas.set(letraNav, m);
  }
  return { word, latex, villancicos, c2008, doce, reservas, duenos };
}

/** Si un villancico tiene el número de otro, de quién es. */
export function numeroAjeno(f: Fila, duenos: Cotejo['duenos']): string {
  const d = f.numero ? duenos.get(f.numero) : undefined;
  if (!d || f.categoria.clave !== NAVIDAD) return '';
  if (d.de === '2008' ? f.fuente.includes('2008') : Number(/\(nº\s*(\d+)\)/.exec(f.fuente)?.[1]) === f.numero || claveTitulo(f.titulo) === claveTitulo(d.titulo)) return '';
  return d.titulo ? `Es el de «${d.titulo}»` : 'Es del cantoral de 2008';
}

/** Candidatas de doceacordes para un título. */
export function buscarDoce(doce: DeDoce[], titulo: string, autor = '', max = 4): DeDoce[] {
  const t = claveTitulo(titulo);
  const pesa = (w: string) => w.length > 2 && !/^(que|los|las|del|con|por|una|mis|tus|sus)$/.test(w);
  const pt = new Set(t.split(' ').filter(pesa));
  if (!t) return [];
  return doce
    .map((d) => {
      const k = claveTitulo(d.titulo);
      let n = 0;
      if (k === t) n = 100;
      else {
        const pk = k.split(' ').filter(pesa);
        const c = pk.filter((w) => pt.has(w)).length;
        if (c) n = (200 * c) / (pt.size + pk.length);
        // Compartir solo «eres» no es ser la misma: el parecido cuenta si casi todas las palabras están o es casi igual.
        const r = n > 30 ? parecido(t, k) : 0;
        if (r >= 0.85 || c > 0.6 * Math.min(pt.size, pk.length)) n = Math.max(n, 100 * r - 5);
      }
      if (n && autor && d.autor && claveTitulo(d.autor).includes(claveTitulo(autor))) n += 8;
      return { d, n };
    })
    .filter((x) => x.n >= 60)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.d);
}
