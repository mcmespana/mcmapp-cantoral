/** Acordes: reconocerlos, escribirlos en Do Re Mi o C D E, y transportarlos. */

export type Notacion = 'ES' | 'EN';

const NOTA_ES: Record<string, string> = {
  C: 'DO', D: 'RE', E: 'MI', F: 'FA', G: 'SOL', A: 'LA', B: 'SI',
};
const SOSTENIDOS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BEMOLES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const SEMITONO: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const FUGA_ES = /^(Do|Fa)[#b]?m?[0-9]*$/;

/** `(Em)` es un acorde de paso, como en ChordPro: lo de dentro, o `null` si no lo es. */
export const dePaso = (raw: string): string | null =>
  /^\(\s*([^()]+(?:\([^()]*\)[^()]*)*)\)$/.exec(raw.trim())?.[1].trim() ?? null;

/** Le pone los paréntesis a un acorde, o se los quita. */
export const alternarPaso = (acorde: string) => dePaso(acorde) ?? `(${acorde})`;

/** ¿Parece un acorde? La misma regla que las apps (`utils/chordProLint.ts`). */
export function esAcorde(raw: string): boolean {
  const t = dePaso(raw) ?? raw.trim();
  if (!t || FUGA_ES.test(t)) return false;
  const partes = t.split('/');
  if (partes.length > 2) return false;
  if (!/^[A-G][#b]?[A-Za-z0-9°ºø+\-#b().,]*$/.test(partes[0])) return false;
  return partes.length < 2 || /^[A-G][#b]?[A-Za-z0-9#b]*$/.test(partes[1]);
}

/** `[*palmas]` es una nota, no un acorde: ni se transporta ni se revisa. */
export const esNota = (raw: string) => raw.startsWith('*');

/** Como se enseña, igual que en las apps: los mayores «DO7/SOL», los menores «lam7/sol». */
export function mostrar(acorde: string, notacion: Notacion): string {
  if (esNota(acorde)) return acorde.slice(1);
  if (notacion === 'EN' || !esAcorde(acorde)) return acorde;
  const menor = /^\(?[A-G][#b]?m(?!aj)/.test(acorde);
  // Solo cambia la nota: lo de detrás («M7», «sus4») se queda como está escrito.
  return acorde.replace(/(^\(?|\/)([A-G])/g, (_, antes: string, n: string) => antes + (menor ? NOTA_ES[n].toLowerCase() : NOTA_ES[n]));
}

const RAICES_ES: [string, string][] = [
  ['sol', 'G'], ['do', 'C'], ['re', 'D'], ['mi', 'E'], ['fa', 'F'], ['la', 'A'], ['si', 'B'],
];

function parteAIngles(parte: string): string {
  const s = parte.trim();
  const min = s.toLowerCase();
  for (const [es, en] of RAICES_ES) {
    if (min.startsWith(es)) return en + s.slice(es.length).replace(/^-/, 'm');
  }
  return /^[a-g](#|b)?(m|maj|min|dim|aug|sus|add|\d|$)/i.test(s) ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Lo que se teclea («Sol7», «lam», «do/mi», «g») → cifrado inglés, que es como se guarda. */
export function aIngles(entrada: string): string {
  const limpio = entrada.trim().replace(/[[\]{}\n]/g, '').replace(/♯/g, '#').replace(/♭/g, 'b');
  const paso = dePaso(limpio);
  if (paso !== null) return `(${aIngles(paso)})`;
  return esNota(limpio) ? limpio : limpio.split('/').map(parteAIngles).join('/');
}

const TONOS_CON_BEMOLES = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

function altura(nota: string): number {
  const base = SEMITONO[nota[0]] ?? 0;
  return (base + (nota[1] === '#' ? 1 : nota[1] === 'b' ? 11 : 0)) % 12;
}

export function transportar(acorde: string, semitonos: number, bemoles: boolean): string {
  if (esNota(acorde) || !esAcorde(acorde)) return acorde;
  const notas = bemoles ? BEMOLES : SOSTENIDOS;
  return acorde.replace(
    /(^\(?|\/)([A-G][#b]?)/g,
    (_, antes: string, nota: string) => antes + notas[(altura(nota) + semitonos + 120) % 12],
  );
}

/** Tono nuevo y si se escribe con bemoles. */
export function transportarTono(tono: string, semitonos: number): { tono: string; bemoles: boolean } {
  const menor = /^[A-G][#b]?m(?!aj)/.test(tono);
  const raiz = /^[A-G][#b]?/.exec(tono)?.[0] ?? 'C';
  const i = (altura(raiz) + semitonos + 120) % 12;
  const conBemol = BEMOLES[i] + (menor ? 'm' : '');
  const bemoles = TONOS_CON_BEMOLES.has(conBemol);
  return { tono: (bemoles ? BEMOLES[i] : SOSTENIDOS[i]) + (menor ? 'm' : ''), bemoles };
}

/** Los acordes propios de un tono, en el orden en que más se usan. */
export function acordesDelTono(tono: string): string[] {
  const m = /^([A-G][#b]?)(m(?!aj))?/.exec(tono.trim());
  if (!m) return [];
  const menor = !!m[2];
  const notas = TONOS_CON_BEMOLES.has(m[1] + (menor ? 'm' : '')) ? BEMOLES : SOSTENIDOS;
  const base = altura(m[1]);
  const g = (s: number, tipo = '') => notas[(base + s) % 12] + tipo;
  return menor
    ? [g(0, 'm'), g(5, 'm'), g(7), g(7, '7'), g(3), g(8), g(10), g(7, 'm')]
    : [g(0), g(5), g(7), g(7, '7'), g(9, 'm'), g(2, 'm'), g(4, 'm'), g(4)];
}
