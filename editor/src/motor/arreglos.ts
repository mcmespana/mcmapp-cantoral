import { borrarLineas, clasificar, insertarAntes, type TipoLinea } from './cancion';
import type { Cambio } from './linea';
import { llano } from './titulos';

/** Lo que se anota encima de un verso: un arreglo, `{arr:}`, o un comentario, `{c:}`. */
export type Nota = 'arreglo' | 'comentario';
const TIPO = { arreglo: 'arreglo', comentario: 'rotulo' } as const;
export const lineaNota = (que: Nota, texto: string) => `{${que === 'arreglo' ? 'arr' : 'c'}: ${texto.replace(/[{}\r\n]/g, ' ').trim()}}`;

/** Encima de qué se puede anotar. */
export const anotable = (t: TipoLinea | undefined) => !!t && ['letra', 'repite', 'partitura', 'abre'].includes(t.tipo);

/** Delante de qué línea va. El arreglo, pegado al verso; el comentario, que suele ser el título del trozo, encima de sus arreglos. */
export function sitioNota(tipos: TipoLinea[], i: number, que: Nota): number {
  let k = i;
  if (que === 'comentario') while (tipos[k - 1]?.tipo === 'arreglo') k--;
  return k;
}

/** Las que ya tiene encima esa línea, de abajo arriba. */
function puestas(tipos: TipoLinea[], i: number, que: Nota): number[] {
  const out: number[] = [];
  for (let k = i - 1; tipos[k]?.tipo === 'arreglo' || tipos[k]?.tipo === 'rotulo'; k--) if (tipos[k].tipo === TIPO[que]) out.push(k);
  return out;
}
export const notaPuesta = (tipos: TipoLinea[], i: number, que: Nota): number | null => puestas(tipos, i, que)[0] ?? null;

/** La pone encima de esa línea; si ya la tiene igual, la quita. */
export function alternarNota(texto: string, i: number, que: Nota, valor: string): Cambio[] {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  const suya = puestas(tipos, i, que).find((k) => llano((tipos[k] as { texto: string }).texto) === llano(valor.trim()));
  if (suya !== undefined) return borrarLineas(texto, { desde: suya, hasta: suya });
  return insertarAntes(texto, sitioNota(tipos, i, que), [lineaNota(que, valor)]);
}

/** Las que más se repiten en el cantoral, para no escribirlas. Las de quién empieza o tiene solo ya tienen sus botones. */
export function notasUsadas(textos: Iterable<string>, que: Nota): string[] {
  const veces = new Map<string, { n: number; texto: string }>();
  const busca = que === 'arreglo' ? /^\s*\{arr:\s*(.+?)\s*\}\s*$/gim : /^\s*\{(?:c|comment):\s*(.+?)\s*\}\s*$/gim;
  for (const t of textos) {
    for (const [, texto] of t.matchAll(busca)) {
      if (texto.length > 24 || (que === 'arreglo' && leerPapel(texto).papel)) continue;
      const k = llano(texto);
      const v = veces.get(k);
      if (v) v.n++;
      else veces.set(k, { n: 1, texto });
    }
  }
  return [...veces.values()].filter((v) => v.n > 1).sort((a, b) => b.n - a.n).map((v) => v.texto);
}

/**
 * Quién empieza, tiene un solo o cierra, dentro de `{arr:}`: «Intro: trompeta, piano».
 * Son las palabras que reconoce MCM Cantoral (`utils/songLeads.ts`), que con ellas avisa a cada músico.
 */
export const PAPELES: [string, string][] = [['Intro', 'Empieza'], ['Solo', 'Solo de'], ['Outro', 'Cierra']];
export const MUSICOS = ['guitarra', 'piano', 'trompeta', 'flauta', 'saxo', 'violín', 'chelo', 'bajo', 'batería', 'cajón'];

export function leerPapel(texto: string): { papel: string; musicos: string[]; resto: string } {
  const m = /^\s*(intro|solo|outro)\s*:?\s*(.*)$/i.exec(texto);
  if (!m) return { papel: '', musicos: [], resto: texto.trim() };
  return { papel: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), musicos: m[2].split(/\s*(?:,|\sy\s|\+)\s*/).filter(Boolean), resto: '' };
}
const escribir = (papel: string, musicos: string[], resto = '') => `${papel}: ${musicos.join(', ') || resto}`.trim();

export function ponerPapel(texto: string, papel: string): string {
  const v = leerPapel(texto);
  // Pulsar el que ya está lo quita y deja lo escrito.
  return v.papel === papel ? v.musicos.join(', ') : escribir(papel, v.musicos, v.resto);
}
/** Sin papel elegido, lo normal es que empiece. */
export function ponerMusico(texto: string, quien: string): string {
  const v = leerPapel(texto);
  return escribir(v.papel || 'Intro', v.musicos.includes(quien) ? v.musicos.filter((x) => x !== quien) : [...v.musicos, quien]);
}
