/** Publicar solo una parte: qué más tiene que ir para que no se rompa nada. */
import { type Cambio } from './juntar';
import { numeroDe, slugDe } from './catalogo';

const carpeta = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
const archivo = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const esCancion = (p: string) => p.endsWith('.cho');
/** Su sitio en el cantoral: la categoría y el número, o el archivo si no tiene. */
const sitio = (p: string) => (esCancion(p) && numeroDe(archivo(p)) !== null ? `${carpeta(p)}${numeroDe(archivo(p))}` : p);

/**
 * Las que hay que publicar con las elegidas, y por cuál. `ref` es cómo nombran
 * los repertorios a una canción de las de ahora.
 */
export function arrastran<T extends Cambio>(publicado: ReadonlyMap<string, string>, todas: T[], elegidas: T[], ref: (path: string) => string | undefined): Map<T, T> {
  const van = new Set(elegidas);
  const out = new Map<T, T>();
  const deja = (c: T) => (c.antes === null ? null : c.de || c.despues === null ? c.de ?? c.path : null);
  const dejan = new Map(todas.flatMap((c): [string, T][] => { const p = deja(c); return p ? [[sitio(p), c]] : []; }));
  const carpetas = new Set([...publicado.keys()].map(carpeta));
  const cambiaRef = (c: T) => esCancion(c.path) && c.despues !== null && (c.antes === null || (!!c.de && (carpeta(c.de) !== carpeta(c.path) || slugDe(archivo(c.de)) !== slugDe(archivo(c.path)))));
  const nombra = (pack: T, c: T) => { const r = ref(c.path); return !!r && !!pack.despues?.includes(`"${r}"`); };
  const packs = todas.filter((c) => c.path.startsWith('packs/') && c.despues !== null);
  const indice = todas.find((c) => c.path === 'songs/indice.json');
  const cola = [...elegidas];
  const pon = (c: T | undefined, por: T) => {
    if (!c || van.has(c)) return;
    van.add(c);
    out.set(c, por);
    cola.push(c);
  };
  for (let c = cola.shift(); c; c = cola.shift()) {
    // Va al sitio de otra: la que lo deja libre, con ella.
    if (c.despues !== null && (c.de || c.antes === null)) pon(dejan.get(sitio(c.path)), c);
    if (packs.includes(c)) for (const x of todas) if (cambiaRef(x) && nombra(c, x)) pon(x, c);
    // Si cambia cómo se llama, los repertorios que ya la nombran así.
    if (c.de && cambiaRef(c)) for (const p of packs) if (nombra(p, c)) pon(p, c);
    if (esCancion(c.path) && c.despues !== null && !carpetas.has(carpeta(c.path))) pon(indice, c);
  }
  return out;
}
