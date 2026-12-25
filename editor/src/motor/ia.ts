/** Las correcciones de la IA: cambios de línea entera, cada uno con su porqué. */
export interface Correccion {
  find: string;
  replace: string;
  why: string;
  matches: number;
}
export interface RespuestaIa {
  summary: string;
  edits: Correccion[];
  meta: { title?: string; artist?: string; key?: string; capo?: number | null; category?: string };
}
export function aplicarCorrecciones(cho: string, cs: Correccion[]): string {
  let lineas = cho.split('\n');
  for (const c of cs) {
    const busca = c.find.trimEnd();
    lineas = lineas.flatMap((l) => (l.trimEnd() !== busca ? [l] : c.replace === '' ? [] : c.replace.split('\n')));
  }
  return lineas.join('\n');
}
