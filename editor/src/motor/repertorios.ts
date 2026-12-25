/**
 * Repertorios (`packs/*.json`): bloques ordenados de canciones para un evento.
 * El formato es el de `scripts/packs.py`, que es quien los publica en la app:
 * al escribirlos se respetan sus campos y su orden.
 */
import { transportarTono } from './acordes';
import { type Archivos, type Catalogo, type Fila, type Lote, lote, NAVIDAD } from './catalogo';
import { claveTitulo, parecido, slug } from './titulos';

export const EVENTOS = 'packs/eventos.json';
export const SEGUNDOS = 150;

export interface Tema {
  tipo: 'cancion';
  song: string | null;
  title: string;
  key?: string;
  capo?: number;
  duration?: string;
  notes?: string;
  page?: string;
  n?: number;
  off?: boolean;
}
export interface Pausa {
  tipo: 'pausa';
  title: string;
  minutes: number;
}
export type Item = Tema | Pausa;

export interface Repertorio {
  slug: string;
  title: string;
  event?: string;
  eventId?: string;
  eventTitle?: string;
  year?: number;
  place?: string;
  choir?: { id?: string; name: string };
  order?: number;
  notes?: string;
  rehearsal?: boolean;
  listado?: boolean;
  date?: string;
  start?: string;
  targetMinutes: number;
  defaultDuration?: string;
  items: Item[];
}
export interface Evento {
  title: string;
  choir?: { id?: string; name: string };
  /** Con qué color se reconoce en el editor. Sin él, le toca uno por orden. */
  color?: string;
  /** De qué categoría salen sus canciones (la clave, «navidad»). Vacío: de todo el cantoral. */
  category?: string;
  editions: Record<string, { place?: string; date?: string }>;
}

/** «3:30», «3'30», «210» → segundos. 0 si no se entiende. */
export function leerDuracion(v = ''): number {
  const m = /^\s*(\d{1,3})\s*(?::|'|’|m(?:in)?\.?)\s*(\d{1,2})?\s*(?:"|”|s(?:eg)?\.?)?\s*$/i.exec(v);
  if (m) return Number(m[2] ?? 0) < 60 ? Number(m[1]) * 60 + Number(m[2] ?? 0) : 0;
  const s = /^\s*(\d{1,4})\s*(?:"|”|s(?:eg)?\.?)?\s*$/i.exec(v);
  return s ? Number(s[1]) : 0;
}
export const escribirDuracion = (s: number) => (s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
export const reloj = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};

const RX_PACK = /^packs\/([a-z0-9][a-z0-9-]*)\.json$/;

export function leerPack(s: string, texto: string): Repertorio {
  const j = JSON.parse(texto);
  return {
    ...j, slug: s, targetMinutes: j.targetMinutes ?? 60,
    items: (j.items ?? []).map((i: Record<string, unknown>) =>
      i.type === 'break' ? { tipo: 'pausa', title: i.title, minutes: i.minutes } : { ...i, tipo: 'cancion', song: i.song ?? null, title: i.title ?? '' }),
  };
}

const visto = new Map<string, { texto: string; pack: Repertorio | null }>();
export function repertorios(a: Archivos): Repertorio[] {
  const out: Repertorio[] = [];
  for (const [p, texto] of a) {
    const m = RX_PACK.exec(p);
    if (!m || p === EVENTOS) continue;
    let v = visto.get(p);
    if (v?.texto !== texto) {
      let pack: Repertorio | null = null;
      try {
        pack = leerPack(m[1], texto);
      } catch { /* roto a mano: no se enseña, pero tampoco se toca */ }
      v = { texto, pack };
      visto.set(p, v);
    }
    if (v.pack) out.push(v.pack);
  }
  return out;
}
export const eventos = (a: Archivos): Record<string, Evento> => JSON.parse(a.get(EVENTOS) ?? '{}');

export const componerEvento = (titulo = '', anio?: number, sitio = '') =>
  titulo && anio ? `${titulo} ${anio}${sitio ? ` · ${sitio}` : ''}` : '';

export function escribirPack(p: Repertorio): string {
  const o: Record<string, unknown> = { title: p.title.replace(/\s+/g, ' ').trim() || 'Repertorio' };
  const ev = componerEvento(p.eventTitle, p.year, p.place) || p.event;
  const pon = (k: string, v: unknown) => {
    if (v !== undefined && v !== null && v !== '' && !(typeof v === 'number' && Number.isNaN(v))) o[k] = v;
  };
  pon('event', ev);
  pon('eventId', p.eventId);
  pon('eventTitle', p.eventTitle);
  pon('year', p.year);
  pon('place', p.place?.trim());
  pon('choir', p.choir?.name ? p.choir : undefined);
  pon('order', p.order);
  pon('notes', p.notes?.trim());
  if (typeof p.rehearsal === 'boolean') o.rehearsal = p.rehearsal;
  if (p.listado) o.listado = true;
  pon('date', /^\d{4}-\d{2}-\d{2}$/.test(p.date ?? '') ? p.date : undefined);
  pon('start', /^\d{2}:\d{2}$/.test(p.start ?? '') ? p.start : undefined);
  o.targetMinutes = Math.max(1, Math.min(600, Math.round(p.targetMinutes) || 60));
  pon('defaultDuration', escribirDuracion(leerDuracion(p.defaultDuration)));
  o.items = p.items.map((i) => {
    if (i.tipo === 'pausa') return { type: 'break', title: i.title.trim() || 'Pausa', minutes: Math.max(0, Math.min(240, Math.round(i.minutes) || 0)) };
    const t: Record<string, unknown> = { song: i.song, title: i.title.trim() };
    if (i.key?.trim()) t.key = i.key.trim();
    if (i.capo !== undefined && i.capo >= 0 && i.capo <= 12) t.capo = i.capo;
    const d = escribirDuracion(leerDuracion(i.duration));
    if (d) t.duration = d;
    if (i.notes?.trim()) t.notes = i.notes.trim();
    if (i.page?.trim()) t.page = i.page.trim();
    if (i.n !== undefined) t.n = i.n;
    if (i.off) t.off = true;
    return t;
  });
  return `${JSON.stringify(o, null, 2)}\n`;
}

export const rutaPack = (s: string) => `packs/${s}.json`;
export function guardarPack(p: Repertorio, titulo: string): Lote {
  const l = lote(titulo);
  l.pon.set(rutaPack(p.slug), escribirPack(p));
  return l;
}
export function slugLibre(a: Archivos, titulo: string): string {
  const base = slug(titulo).slice(0, 56) || 'repertorio';
  let s = base === 'eventos' ? 'eventos-2' : base;
  for (let n = 2; a.has(rutaPack(s)); n++) s = `${base}-${n}`;
  return s;
}

// ── Encontrar cada canción ──

export type Hallazgo = { fila: Fila; como: 'ok' | 'titulo' } | { fila: Fila; como: 'sugerida' } | { fila: null; como: 'falta' };

const enNavidad = (f: Fila) => f.categoria.clave === NAVIDAD || f.tambien.some((t) => t.categoria === NAVIDAD);

/** Busca las canciones de un repertorio: por su referencia, si se movió, o por el título. */
export class Buscador {
  private porRef = new Map<string, Fila>();
  private porSlug = new Map<string, Fila[]>();
  private porTitulo = new Map<string, Fila[]>();
  private memo = new Map<string, Hallazgo>();
  constructor(readonly cat: Catalogo) {
    const mete = (m: Map<string, Fila[]>, k: string, f: Fila) => m.set(k, [...(m.get(k) ?? []), f]);
    for (const f of cat.filas) {
      this.porRef.set(f.ref, f);
      mete(this.porSlug, f.slug, f);
      mete(this.porTitulo, claveTitulo(f.titulo), f);
    }
  }
  buscar(i: { song: string | null; title: string }): Hallazgo {
    const k = `${i.song}|${i.title}`;
    let h = this.memo.get(k);
    if (!h) {
      h = this.deVerdad(i.song, i.title);
      this.memo.set(k, h);
    }
    return h;
  }
  private deVerdad(ref: string | null, titulo: string): Hallazgo {
    if (ref) {
      const f = this.porRef.get(ref);
      if (f) return { fila: f, como: 'ok' };
      const c = this.porSlug.get(ref.split('/').at(-1) ?? '') ?? [];
      if (c.length === 1) return { fila: c[0], como: 'ok' };
    }
    const t = claveTitulo(titulo);
    if (!t) return { fila: null, como: 'falta' };
    let c = this.porTitulo.get(t) ?? [];
    if (!c.length) {
      let mejor = 0.82;
      for (const [k, filas] of this.porTitulo) {
        // Con longitudes muy distintas no puede llegar.
        if (!k || (2 * Math.min(k.length, t.length)) / (k.length + t.length) < mejor) continue;
        const r = parecido(t, k);
        if (r >= mejor) {
          mejor = r;
          c = filas;
        }
      }
    }
    // Por el título solo se enlaza sola una de Navidad: «Hallelujah» es la navideña.
    const nav = c.filter(enNavidad).sort((a, b) => Number(b.categoria.clave === NAVIDAD) - Number(a.categoria.clave === NAVIDAD));
    if (nav[0]) return { fila: nav[0], como: 'titulo' };
    if (c[0]) return { fila: c[0], como: 'sugerida' };
    return { fila: null, como: 'falta' };
  }
  fila(i: Item): Fila | null {
    if (i.tipo === 'pausa') return null;
    const h = this.buscar(i);
    return h.como === 'sugerida' ? null : h.fila;
  }
}

/** Con qué se cuenta una canción, esté o no en el cantoral. */
export const claveItem = (b: Buscador, i: Tema) => b.fila(i)?.path ?? `t:${claveTitulo(i.title)}`;

/** Una canción del cantoral como tema de un repertorio. */
export const temaDe = (f: Fila): Tema => ({ tipo: 'cancion', song: f.ref, title: f.titulo });

/** Fija las que se encontraron por el título o se movieron de categoría. */
export const enlazar = (b: Buscador, p: Repertorio): Repertorio => ({
  ...p,
  items: p.items.map((i) => {
    const f = b.fila(i);
    return i.tipo === 'cancion' && f && f.ref !== i.song ? { ...i, song: f.ref } : i;
  }),
});

export const segundosDe = (b: Buscador, p: Repertorio, i: Item): { s: number; aprox: boolean } => {
  if (i.tipo === 'pausa') return { s: i.minutes * 60, aprox: false };
  const s = leerDuracion(i.duration) || leerDuracion(b.fila(i)?.duracion);
  return s ? { s, aprox: false } : { s: leerDuracion(p.defaultDuration) || SEGUNDOS, aprox: true };
};
export function tiempos(b: Buscador, p: Repertorio): { empieza: number[]; total: number; aprox: boolean } {
  let total = 0;
  let aprox = false;
  const empieza = p.items.map((i) => {
    const a = total;
    const d = segundosDe(b, p, i);
    total += d.s;
    aprox ||= d.aprox;
    return a;
  });
  return { empieza, total, aprox };
}

/** Un ensayo no cuenta en «cuántas veces se canta». Si no se dice, sale del título. */
export const esEnsayo = (p: Repertorio) => (typeof p.rehearsal === 'boolean' ? p.rehearsal : /\bensayo/i.test(p.title));
export const claveEdicion = (p: Repertorio) => (p.eventId && p.year ? `${p.eventId}|${p.year}` : p.event ? `e:${p.event}` : '');
export const porOrden = (a: Repertorio, b: Repertorio) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.title.localeCompare(b.title, 'es', { numeric: true });

export interface Edicion {
  clave: string;
  titulo: string;
  eventId?: string;
  year?: number;
  packs: Repertorio[];
  listado: Repertorio | null;
}

/** Por evento y año, lo último primero. Salen también las ediciones aún vacías. */
export function ediciones(a: Archivos): Edicion[] {
  const evs = eventos(a);
  const m = new Map<string, Edicion>();
  const de = (clave: string, titulo: string, eventId?: string, year?: number) => {
    let e = m.get(clave);
    if (!e) {
      e = { clave, titulo, eventId, year, packs: [], listado: null };
      m.set(clave, e);
    }
    return e;
  };
  for (const [id, ev] of Object.entries(evs)) for (const y of Object.keys(ev.editions ?? {})) de(`${id}|${y}`, `${ev.title} ${y}`, id, Number(y));
  for (const p of repertorios(a)) {
    const e = de(claveEdicion(p), p.eventId && p.year ? `${evs[p.eventId]?.title ?? p.eventTitle} ${p.year}` : p.event || 'Sin evento', p.eventId, p.year);
    if (p.listado && !e.listado) e.listado = p;
    else e.packs.push(p);
  }
  for (const e of m.values()) e.packs.sort(porOrden);
  return [...m.values()].sort((x, y) => (y.year ?? 0) - (x.year ?? 0) || x.titulo.localeCompare(y.titulo, 'es'));
}

/** Lo que hereda un repertorio nuevo de su edición. */
export function deLaEdicion(a: Archivos, eventId: string, year: number): Partial<Repertorio> {
  const ev = eventos(a)[eventId];
  if (!ev) return {};
  const ed = ev.editions[String(year)] ?? {};
  const orden = Math.max(0, ...repertorios(a).filter((p) => p.eventId === eventId && p.year === year).map((p) => p.order ?? 0)) + 1;
  return { eventId, eventTitle: ev.title, year, choir: ev.choir, place: ed.place, order: orden };
}

/** ¿Es de villancicos? Entonces se monta por tipos y con las fijas al principio y al final. */
export const esDeNavidad = (ev: Evento | undefined) => !ev || (ev.category === undefined ? /navidad|villancic/i.test(ev.title) : ev.category === NAVIDAD);
export const packDeNavidad = (a: Archivos, p: Repertorio) => (p.eventId ? esDeNavidad(eventos(a)[p.eventId]) : /navidad|villancic/i.test(`${p.event ?? ''} ${p.title}`));

const escribirEventos = (e: Record<string, Evento>) => `${JSON.stringify(e, null, 2)}\n`;
export type DatosEvento = { titulo: string; coro: string; color: string; categoria: string };
/** El orden de los campos es el de `scripts/packs.py`. */
const conDatos = (ev: Pick<Evento, 'editions' | 'choir'>, d: DatosEvento): Evento => ({
  title: d.titulo.replace(/\s+/g, ' ').trim(),
  ...(d.coro.trim() ? { choir: ev.choir?.name === d.coro.trim() ? ev.choir : { name: d.coro.trim() } } : {}),
  color: d.color, category: d.categoria, editions: ev.editions,
});
export function nuevoEvento(a: Archivos, d: DatosEvento): Lote & { id: string } {
  const evs = eventos(a);
  const base = slug(d.titulo).slice(0, 56) || 'evento';
  let id = base;
  for (let n = 2; evs[id]; n++) id = `${base}-${n}`;
  evs[id] = conDatos({ editions: {} }, d);
  const l = { ...lote(`Evento «${evs[id].title}»`), id };
  l.pon.set(EVENTOS, escribirEventos(evs));
  return l;
}
/** Cambia el evento, y con él lo que sus repertorios llevan escrito de su parte. */
export function cambiarEvento(a: Archivos, id: string, d: DatosEvento): Lote {
  const evs = eventos(a);
  const antes = evs[id];
  const l = lote(`Evento «${d.titulo.trim()}»`);
  if (!antes || !d.titulo.trim()) return l;
  const ev = (evs[id] = conDatos(antes, d));
  l.pon.set(EVENTOS, escribirEventos(evs));
  if (ev.title === antes.title && ev.choir?.name === antes.choir?.name) return l;
  for (const p of repertorios(a)) {
    if (p.eventId !== id) continue;
    // El coro solo si era el del evento: puede haber uno invitado.
    const suyo = !p.choir || p.choir.name === antes.choir?.name;
    l.pon.set(rutaPack(p.slug), escribirPack({ ...p, eventTitle: ev.title, ...(suyo ? { choir: ev.choir } : {}) }));
  }
  return l;
}
/** Crea una edición o cambia su lugar y su fecha. El lugar va también a los repertorios que lo heredaron. */
export function ponerEdicion(a: Archivos, id: string, year: number, sitio = '', fecha = ''): Lote {
  const evs = eventos(a);
  const l = lote(`${evs[id]?.title} ${year}`);
  if (!evs[id] || !(year >= 2000 && year <= 2100)) return l;
  const antes = evs[id].editions[String(year)];
  const place = sitio.replace(/\s+/g, ' ').trim() || undefined;
  evs[id].editions[String(year)] = { ...(place ? { place } : {}), ...(/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? { date: fecha } : {}) };
  evs[id].editions = Object.fromEntries(Object.entries(evs[id].editions).sort(([x], [y]) => Number(x) - Number(y)));
  l.pon.set(EVENTOS, escribirEventos(evs));
  if (antes && antes.place !== place) {
    for (const p of repertorios(a)) if (p.eventId === id && p.year === year && (p.place || undefined) === antes.place) l.pon.set(rutaPack(p.slug), escribirPack({ ...p, place }));
  }
  return l;
}
/** Solo lo que está vacío: los repertorios se borran uno a uno, a sabiendas. */
export function borrarEdicion(a: Archivos, id: string, year: number): Lote {
  const evs = eventos(a);
  const l = lote(`${evs[id]?.title} ${year} borrada`);
  if (!evs[id]?.editions[String(year)] || repertorios(a).some((p) => p.eventId === id && p.year === year)) return l;
  delete evs[id].editions[String(year)];
  l.pon.set(EVENTOS, escribirEventos(evs));
  return l;
}
export function borrarEvento(a: Archivos, id: string): Lote {
  const evs = eventos(a);
  const l = lote(`Evento «${evs[id]?.title}» borrado`);
  if (!evs[id] || repertorios(a).some((p) => p.eventId === id)) return l;
  delete evs[id];
  l.pon.set(EVENTOS, escribirEventos(evs));
  return l;
}

// ── Las que una edición no canta ──

export const apagadas = (b: Buscador, listado: Repertorio | null): Set<string> =>
  new Set((listado?.items ?? []).flatMap((i) => (i.tipo === 'cancion' && i.off ? [claveItem(b, i)] : [])));

/** Apaga o enciende una canción en su edición. Si no hay listado general, lo hace con todas las de Navidad. */
export function apagar(b: Buscador, eventId: string, year: number, tema: Tema, off: boolean): Lote {
  const a = b.cat.archivos;
  const hay = repertorios(a).find((p) => p.listado && p.eventId === eventId && p.year === year);
  const l: Repertorio = hay ?? {
    slug: slugLibre(a, `${eventId} ${year} listado`), targetMinutes: 60, listado: true, ...deLaEdicion(a, eventId, year), title: 'Listado general',
    notes: 'Todas las canciones de la edición. Las grises no se cantan este año.',
    items: b.cat.filas.filter((f) => f.categoria.clave === NAVIDAD).map((f) => ({ ...temaDe(f), ...(f.numero === null ? {} : { n: f.numero }) })),
  };
  const k = claveItem(b, tema);
  let esta = false;
  const items = l.items.map((i) => {
    if (i.tipo === 'pausa' || claveItem(b, i) !== k) return i;
    esta = true;
    const { off: _, ...resto } = i as Tema;
    return (off ? { ...i, off: true } : resto) as Item;
  });
  if (!esta && off) items.push({ ...tema, off: true } as Tema);
  return guardarPack({ ...l, items }, `«${tema.title}» ${off ? 'no se canta' : 'sí se canta'} en ${year}`);
}

// ── Desde una playlist de la app ──

export function desdePlaylist(b: Buscador, raw: Record<string, unknown>): { items: Item[]; faltan: string[] } {
  type Crudo = Record<string, unknown>;
  const directa = Array.isArray(raw.items) && raw.items.length > 0;
  const lista = ((directa ? raw.items : raw.songs) as Crudo[] | undefined ?? []).filter((x) => x && typeof x === 'object');
  if (!directa) lista.sort((x, y) => Number(x.order ?? 0) - Number(y.order ?? 0));
  const faltan: string[] = [];
  const items = lista.map((s): Item => {
    if (s.type === 'break') return { tipo: 'pausa', title: String(s.title ?? 'Pausa'), minutes: Number(s.minutes) || 0 };
    const archivo = String(s.filename ?? '');
    let c = b.cat.filas.filter((f) => f.archivo === archivo);
    const de = c.filter((f) => f.categoria.clave === s.category);
    if (de.length) c = de;
    else if (c.length > 1) c = c.filter((f) => f.categoria.clave === NAVIDAD);
    const f = c.length === 1 ? c[0] : null;
    if (!f) {
      const t = String(s.title ?? '') || archivo.replace(/^\d+\.|\.cho$/g, '').replace(/_/g, ' ').trim();
      faltan.push(t);
      return { tipo: 'cancion', song: null, title: t };
    }
    let key = String(s.key ?? '').trim();
    if (!key && Number(s.transpose) && f.tono) key = transportarTono(f.tono, Number(s.transpose)).tono;
    return {
      ...temaDe(f), ...(s.title ? { title: String(s.title) } : {}), ...(key && key !== f.tono ? { key } : {}),
      ...(Number(s.capo) > 0 ? { capo: Number(s.capo) } : {}), ...(s.notes ? { notes: String(s.notes) } : {}), ...(s.duration ? { duration: String(s.duration) } : {}),
    };
  });
  return { items, faltan };
}

// ── Exportar ──

const tonoDe = (b: Buscador, i: Tema) => {
  const f = b.fila(i);
  const c = i.capo ?? f?.capo ?? 0;
  return [i.key || f?.tono || '', c ? `C/${c}` : ''].filter(Boolean).join(' ');
};
const enCorto = (s: number) => {
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : `${m}′`;
};

export function textoWhatsApp(b: Buscador, p: Repertorio, dibujo = '🎵'): string {
  const t = tiempos(b, p);
  const f = p.date?.split('-');
  let n = 0;
  return [
    `${dibujo} *${p.title}*${p.event ? ` — ${p.event}` : ''}${f ? ` (${f[2]}/${f[1]})` : ''}`,
    `⏱ ${t.aprox ? '≈ ' : ''}${enCorto(t.total)} (objetivo ${p.targetMinutes}′)`, '',
    ...p.items.map((i) => {
      if (i.tipo === 'pausa') return `   ⏸ ${i.title}${i.minutes ? ` (${i.minutes}′)` : ''}`;
      const x = [tonoDe(b, i), i.notes ?? ''].filter(Boolean).join(' · ');
      return `${++n}. ${i.title || b.fila(i)?.titulo}${x ? ` — ${x}` : ''}`;
    }),
    ...(p.notes ? ['', p.notes] : []), '',
  ].join('\n');
}

export function textoMarkdown(b: Buscador, p: Repertorio): string {
  const t = tiempos(b, p);
  const l = (s: string) => s.replace(/\|/g, '/');
  let n = 0;
  const meta = [p.event, p.date].filter(Boolean).join(' · ');
  return [
    `# ${p.title}`, '', ...(meta ? [meta, ''] : []), `Duración: ${t.aprox ? '≈ ' : ''}${enCorto(t.total)} (objetivo ${p.targetMinutes}′)`, '',
    '| # | Empieza | Canción | Tono | Notas | Pág. |', '|---|---|---|---|---|---|',
    ...p.items.map((i, k) => i.tipo === 'pausa'
      ? `|  | ${enCorto(t.empieza[k])} | ⏸ *${l(i.title)}* (${i.minutes}′) |  |  |  |`
      : `| ${++n} | ${enCorto(t.empieza[k])} | ${l(i.title || b.fila(i)?.titulo || '')} | ${tonoDe(b, i)} | ${l(i.notes ?? '')} | ${i.page ?? ''} |`),
    ...(p.notes ? ['', p.notes] : []), '',
  ].join('\n');
}

// ── Montar uno viendo los demás ──

/** Cuántas veces sale cada canción en unos repertorios, y en cuáles. */
export function veces(b: Buscador, packs: Repertorio[]): Map<string, { n: number; en: string[]; titulo: string }> {
  const m = new Map<string, { n: number; en: string[]; titulo: string }>();
  for (const p of packs) {
    for (const i of p.items) {
      if (i.tipo === 'pausa') continue;
      const k = claveItem(b, i);
      const v = m.get(k) ?? { n: 0, en: [], titulo: b.fila(i)?.titulo ?? i.title };
      v.n++;
      if (!v.en.includes(p.title)) v.en.push(p.title);
      m.set(k, v);
    }
  }
  return m;
}
/** ¿Cuenta al sumar veces si nadie dice otra cosa? Ni ensayos ni el listado. */
export const seCanta = (p: Repertorio) => !esEnsayo(p) && !p.listado;

/** «Mañana 1, Mañana 2, Tarde»: los que empiezan igual, para elegirlos de golpe. */
export function tandas(packs: Repertorio[]): { nombre: string; slugs: string[] }[] {
  const m = new Map<string, string[]>();
  for (const p of packs.filter(seCanta)) {
    const w = p.title.trim().split(/\s+/)[0].replace(/\d+$/, '');
    if (w && !/^\d*$/.test(w)) m.set(w, [...(m.get(w) ?? []), p.slug]);
  }
  const g = [...m].filter(([, s]) => s.length > 1);
  return g.length > 1 || (g.length === 1 && m.size > 1) ? g.map(([nombre, slugs]) => ({ nombre, slugs })) : [];
}

export const subDe = (b: Buscador, i: Item): string => {
  const f = b.fila(i);
  return !f ? '' : f.categoria.clave === NAVIDAD ? f.sub : (f.tambien.find((t) => t.categoria === NAVIDAD)?.sub ?? '');
};
/** Fuera de Navidad, el tipo de una canción es su categoría. */
export const letraDe = (b: Buscador, i: Item): string => b.fila(i)?.letra ?? '';
/** El himno y Feliz Navidad van en todos: no cuentan en la mezcla. */
export const esFijo = (b: Buscador, i: Item) => b.fila(i)?.categoria.clave === NAVIDAD && b.fila(i)?.numero === 0;

/** Cuántas hay de cada tipo, sin las fijas. La clave '' son las que no tienen. */
export function mezcla(b: Buscador, items: Item[], tipo = subDe): Map<string, number> {
  const m = new Map<string, number>();
  for (const i of items) if (i.tipo === 'cancion' && !(tipo === subDe && esFijo(b, i))) m.set(tipo(b, i), (m.get(tipo(b, i)) ?? 0) + 1);
  return m;
}
/** Las del mismo tipo seguidas justo antes de `hasta`. */
export function racha(b: Buscador, items: Item[], hasta: number, tipo = subDe): { sub: string; n: number } {
  let sub = '';
  let n = 0;
  for (let k = hasta; k >= 0; k--) {
    const i = items[k];
    if (!i || i.tipo === 'pausa') continue;
    const s = tipo(b, i);
    if ((tipo === subDe && esFijo(b, i)) || !s || (sub && s !== sub)) break;
    sub = s;
    n++;
  }
  return { sub, n };
}

/** El que más se parece a este del año anterior: para tenerlo al lado. */
export function deReferencia(todos: Repertorio[], p: Repertorio): Repertorio | undefined {
  const otros = todos.filter((x) => x.slug !== p.slug);
  const antes = otros.filter((x) => x.eventId && x.eventId === p.eventId && (x.year ?? 0) < (p.year ?? 9999));
  const ultimo = Math.max(...antes.map((x) => x.year ?? 0));
  const de = antes.filter((x) => x.year === ultimo).sort(porOrden);
  const t = claveTitulo(p.title);
  return de.find((x) => claveTitulo(x.title) === t) ?? de.find((x) => x.order !== undefined && x.order === p.order) ?? de[0] ?? otros[0];
}

/** Himno y Feliz Navidad al principio y al final. */
export function conFijas(b: Buscador, items: Item[]): Item[] {
  const de = (rx: RegExp, titulo: string): Tema => {
    const f = b.cat.filas.find((x) => enNavidad(x) && rx.test(claveTitulo(x.titulo)));
    return f ? temaDe(f) : { tipo: 'cancion', song: null, title: titulo };
  };
  const par = () => [de(/himno/, 'Himno Villancicos Solidarios'), de(/feliz navidad/, 'Feliz Navidad')];
  return [...par(), ...items, ...par()];
}

export const numeroItem = (b: Buscador, i: Tema) => {
  const f = b.fila(i);
  return f?.categoria.clave === NAVIDAD ? f.numero : (i.n ?? null);
};
export const porNumero = (b: Buscador, items: Item[]) =>
  items.map((i, k) => ({ i, k, n: i.tipo === 'pausa' ? 1e6 : (numeroItem(b, i) ?? 1e6) })).sort((x, y) => x.n - y.n || x.k - y.k).map((x) => x.i);
/** Las de Navidad que aún no están en el listado general. */
export function faltanEnListado(b: Buscador, items: Item[]): Fila[] {
  const hay = new Set(items.flatMap((i) => b.fila(i)?.path ?? []));
  return b.cat.filas.filter((f) => enNavidad(f) && !hay.has(f.path));
}
