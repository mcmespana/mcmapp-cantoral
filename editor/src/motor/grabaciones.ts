/** Encontrarle grabación a una canción: qué se propone, por qué, y qué se escribe al aceptarla. */
import { clasificar, dato, leerDatos } from './cancion';
import { conDato, type Catalogo, type Fila, type Lote, lote, NAVIDAD } from './catalogo';
import { leerLinea, textoDe } from './linea';
import { escribirDuracion } from './repertorios';
import { llano } from './titulos';

export interface Video {
  id: string;
  titulo: string;
  canal: string;
  segundos?: number;
  /** De quien la canta, y se llama igual: se puede poner sin mirarla. */
  segura?: boolean;
}
/** Una grabación que lleva esta misma letra. */
export interface Letra {
  artista: string;
  titulo: string;
  segundos: number;
  parecido: number;
}
export interface Hallazgo {
  letras: Letra[];
  videos: Video[];
}

export const sinGrabacion = ({ medios: m }: Fila) => !m.video && !m.youtube && !m.audio && !m.spotify;
export const direccion = (v: Video) => `https://www.youtube.com/embed/${v.id}`;
export const foto = (v: Video) => `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`;

/** «X - Topic» es como llama YouTube al canal que hace con los discos de X. */
export const delDisco = (v: Video) => v.canal.endsWith(' - Topic');
export const deQuien = (v: Video) => v.canal.replace(/ - Topic$/, '');

/** Los versos, sin acordes ni datos. Entre estrofas, una línea en blanco. */
export function soloLetra(texto: string): string {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  return lineas.map((l, i) => (tipos[i].tipo === 'letra' ? textoDe(leerLinea(l)).replace(/\s+/g, ' ').trim() : tipos[i].tipo === 'dato' ? null : ''))
    .filter((l) => l !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const VACIAS = new Set('de del la el los las y e feat ft the grupo coro hermana'.split(' '));
const palabras = (s: string): string[] => llano(s).match(/[a-z0-9ñ]+/g) ?? [];

/** Quién la canta en ese vídeo con esta misma letra, si se sabe. */
export function letraDe(v: Video, letras: Letra[]): Letra | undefined {
  const suyas = palabras(`${v.titulo} ${v.canal}`);
  const seguido = suyas.join('');
  return letras.find((x) => {
    const a = palabras(x.artista).filter((p) => !VACIAS.has(p));
    return a.length > 0 && (a.every((p) => suyas.includes(p)) || seguido.includes(a.join('')));
  });
}

export function motivo(v: Video, letras: Letra[]): string {
  const suya = delDisco(v) ? 'es la del disco' : v.segura ? 'es de su canal' : '';
  if (letraDe(v, letras)) return `Tiene esta misma letra${suya && ` y ${suya}`}`;
  return suya && suya[0].toUpperCase() + suya.slice(1);
}

/**
 * Se puede poner sin oírla. A muchos villancicos y a las melodías conocidas se
 * les ha cambiado la letra: el vídeo es el de la original, así que esas se
 * escuchan salvo que se sepa que la letra es la misma.
 */
export function sinDuda(f: Fila, { videos: [v], letras }: Hallazgo): boolean {
  const otraLetra = f.categoria.clave === NAVIDAD || f.tags.includes('melodias-conocidas');
  return !!v?.segura && (!otraLetra || !!letraDe(v, letras));
}

/** Lo que además se sabe al aceptarla. Lo que la canción ya diga no se toca. */
export function aporta(texto: string, v: Video, letras: Letra[], dura = 0): { artist?: string; duration?: string } {
  const l = letraDe(v, letras);
  const d = leerDatos(texto);
  const s = Math.round(l?.segundos || v.segundos || dura);
  return {
    ...(l && !d.artist?.length && !d.composer?.length ? { artist: l.artista } : {}),
    ...(s >= 30 && s <= 900 && !d.duration?.length ? { duration: escribirDuracion(s) } : {}),
  };
}

export function conGrabacion(texto: string, v: Video, letras: Letra[], dura = 0): string {
  let t = conDato(texto, 'video', [direccion(v)]);
  for (const [k, x] of Object.entries(aporta(texto, v, letras, dura))) t = conDato(t, k, [x]);
  return t;
}

export function ponerGrabaciones(cat: Catalogo, cuales: { path: string; video: Video; letras: Letra[]; dura?: number }[]): Lote {
  const l = lote('');
  for (const { path, video, letras, dura } of cuales) {
    const f = cat.porPath.get(path);
    if (f) l.pon.set(path, conGrabacion(f.texto, video, letras, dura));
  }
  const [una] = l.pon.keys();
  l.titulo = l.pon.size === 1 ? `«${cat.porPath.get(una)?.titulo}» ya tiene vídeo` : `${l.pon.size} canciones ya tienen vídeo`;
  return l;
}

/** Buscarla a mano, con el título y quien la canta ya escritos. */
export function enYoutube(texto: string, titulo: string, letras: Letra[] = []): string {
  const quien = dato(texto, 'artist') || letras[0]?.artista || '';
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${titulo.replace(/\s*\(.*?\)/g, '')} ${quien}`.trim())}`;
}
