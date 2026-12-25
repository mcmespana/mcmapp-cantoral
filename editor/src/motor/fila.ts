/**
 * Acordes en fila: se escribe «Sol Re Mim Do» una vez y cada clic en la letra
 * pone el siguiente. Al llegar al final, vuelve a empezar.
 */
import { aIngles, dePaso, esAcorde, esNota } from './acordes';

export interface Fila {
  acordes: string[];
  /** El que toca ahora. */
  i: number;
}

const vale = (a: string) => esAcorde(a) || esNota(a);
/** Un guion pegado a otra nota separa («Sol-Re»); solo o con número es menor («Re-», «La-7»). */
const GUION = /[-–—](?=(?:do|re|mi|fa|sol|la|si|[A-G])(?![a-z]*[íáéóú]))/gi;

/**
 * Lo escrito, separado en acordes y ya en cifrado inglés. Vale con espacios,
 * comas, barras de compás, guiones o entre corchetes. «%» repite el anterior.
 */
export function leerFila(escrito: string): { acordes: string[]; raros: string[] } {
  const acordes: string[] = [];
  const raros: string[] = [];
  const trozos = escrito
    .replace(/\]\s*\[/g, ' ')
    .replace(/\s+\/\s+/g, ' ')
    .split(/[\s,;|·→>]+|(?:^|\s)[-–—]+(?=\s|$)/)
    .flatMap((t) => (vale(aIngles(t)) && !/[-–—]./.test(t) ? [t] : t.split(GUION)))
    .map((t) => t.replace(/^\[+|\]+$/g, ''))
    // «(Re)» solo es de paso; «(Sol Re Mim Do)» es un grupo, y sus paréntesis sobran.
    .map((t) => dePaso(t) !== null && vale(aIngles(t)) ? t : t.replace(/^[([]+|[\])]+$/g, (x) => (x.startsWith(')') && t.includes('(') ? x : '')))
    .filter((t) => /[^\-–—./]/.test(t));
  for (const t of trozos) {
    if (t === '%') {
      const ultimo = acordes.at(-1);
      if (ultimo) acordes.push(ultimo);
      continue;
    }
    const a = aIngles(t);
    if (vale(a)) acordes.push(a);
    else raros.push(t);
  }
  return { acordes, raros };
}

/** ¿Son varios? Con uno solo se pone y ya está. */
export const sonVarios = (escrito: string) => {
  const { acordes, raros } = leerFila(escrito);
  return acordes.length + raros.length > 1;
};

export const tocaAhora = (f: Fila) => f.acordes[f.i];
export const saltarA = (f: Fila, i: number): Fila => ({ ...f, i: ((i % f.acordes.length) + f.acordes.length) % f.acordes.length });
export const avanzar = (f: Fila) => saltarA(f, f.i + 1);
