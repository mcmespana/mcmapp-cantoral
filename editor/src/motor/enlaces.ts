/** Vídeos, audios y demás: `{meta: youtube Nombre | https://…}`. */
export const TIPOS = {
  video: 'Vídeo principal', youtube: 'Vídeo', audio: 'Audio', spotify: 'Spotify', drive: 'Documento', otro: 'Otro enlace',
} as const;
export type TipoEnlace = keyof typeof TIPOS;
export interface Enlace {
  tipo: TipoEnlace;
  nombre: string;
  url: string;
}

const youtube = (u: string) => /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|shorts\/|live\/|watch\?(?:.*&)?v=|v\/))([\w-]{11})/.exec(u)?.[1] ?? '';
const drive = (u: string) => /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]+)/.exec(u)?.[1] ?? '';

export function leerEnlaces(datos: Record<string, string[]>): Enlace[] {
  return (Object.keys(TIPOS) as TipoEnlace[]).flatMap((tipo) => (datos[tipo] ?? []).map((v): Enlace => {
    const i = v.lastIndexOf('|');
    return { tipo, nombre: i < 0 ? '' : v.slice(0, i).trim(), url: (i < 0 ? v : v.slice(i + 1)).trim() };
  }));
}
export const valorEnlace = (e: Enlace) => (e.nombre.trim() && e.tipo !== 'video' ? `${e.nombre.replace(/\|/g, '/').trim()} | ${e.url}` : e.url);

/** Qué es lo que se ha pegado. Un Drive puede ser audio o documento: se empieza por audio, que es lo normal. */
export function adivinar(texto: string): Enlace | null {
  const url = /https?:\/\/\S+/.exec(texto)?.[0];
  if (!url) return null;
  const nombre = texto.replace(url, '').replace(/^[\s|:–-]+|[\s|:–-]+$/g, '');
  const tipo: TipoEnlace = youtube(url) ? 'youtube' : /open\.spotify\.com|spotify\.link/.test(url) ? 'spotify' : drive(url) || /\.(mp3|m4a|wav|ogg|aac)(\?|$)/i.test(url) ? 'audio' : /docs\.google\.com/.test(url) ? 'drive' : 'otro';
  return { tipo, nombre, url };
}

/** Lo que se puede frenar y repetir mientras se corrigen los acordes. Drive y Spotify no dejan mandar sobre ellos. */
export function escuchable(e: Enlace): { tipo: 'youtube'; id: string; desde: number } | { tipo: 'audio'; url: string } | null {
  const y = youtube(e.url);
  if (y) return { tipo: 'youtube', id: y, desde: Number(/[?&](?:t|start)=(\d+)/.exec(e.url)?.[1] ?? 0) };
  const i = incrustar(e);
  return i?.tipo === 'audio' ? { tipo: 'audio', url: i.url } : null;
}

/** Lo que se puede oír o ver aquí mismo, o null si solo se puede abrir. */
export function incrustar(e: Enlace): { tipo: 'marco' | 'audio'; url: string } | null {
  const y = youtube(e.url);
  if (y) {
    const t = /[?&](?:t|start)=(\d+)/.exec(e.url)?.[1];
    return { tipo: 'marco', url: `https://www.youtube-nocookie.com/embed/${y}?autoplay=1${t ? `&start=${t}` : ''}` };
  }
  const d = drive(e.url);
  if (d) return { tipo: 'marco', url: `https://drive.google.com/file/d/${d}/preview` };
  const s = /open\.spotify\.com\/(?:intl-\w+\/)?(track|album|playlist|episode)\/(\w+)/.exec(e.url);
  if (s) return { tipo: 'marco', url: `https://open.spotify.com/embed/${s[1]}/${s[2]}` };
  return /\.(mp3|m4a|wav|ogg|aac)(\?|$)/i.test(e.url) ? { tipo: 'audio', url: e.url } : null;
}
