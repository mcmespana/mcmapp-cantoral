/**
 * Partituras: trozos en ABC dentro de la canción, `{start_of_abc: Violín · Intro}`
 * … `{end_of_abc}`. Se guardan en el tono de los acordes y en nota real; la app
 * les suma la cejilla y el instrumento de cada uno. La revisión de tono es la
 * misma que `scripts/tonos_abc.py` y la de MCM Cantoral.
 */
import { clasificar, inicios } from './cancion';
import { dePaso } from './acordes';
import type { Cambio } from './linea';

export interface Partitura {
  /** Líneas de las marcas, inclusive. */
  desde: number;
  hasta: number;
  etiqueta: string;
  instrumento: string;
  sitio: string;
  abc: string;
}
const ABRE = /^\s*\{\s*(?:start_of_abc|soa)\b\s*(?::\s*(.*?))?\s*\}\s*$/i;
const CIERRA = /^\s*\{\s*(?:end_of_abc|eoa)\s*\}\s*$/i;
const SEP = ' · ';

export const INSTRUMENTOS = ['Violín', 'Chelo', 'Flauta', 'Trompeta', 'Saxo', 'Clarinete', 'Piano', 'Guitarra', 'Bajo', 'Voz'];
export type Sitio = 'intro' | 'puente' | 'final' | 'toda' | 'igual';
export const SITIOS: [Exclude<Sitio, 'igual'>, string, string][] = [
  ['intro', 'Intro', 'Antes de la letra'], ['puente', 'Puente', 'Justo antes de un verso'], ['final', 'Final', 'Al final de la canción'], ['toda', 'Toda la canción', 'La parte entera, al final'],
];
export const EJEMPLOS: [string, string][] = [
  ['Intro de violín', 'X:1\nL:1/8\nK:G\nB2 AG A2 GE | D4 G4 | B2 AG A2 Bc | d8 |]'],
  ['Riff con silencio', 'X:1\nL:1/8\nK:D\nz2 FA d2 cB | A4 z4 | z2 FA d2 fe | d8 |]'],
  ['Negras y blancas', 'X:1\nL:1/4\nK:C\nE E F G | G F E D | C C D E | E3/2 D/ D2 |]'],
];

export function leerPartituras(texto: string): Partitura[] {
  const out: Partitura[] = [];
  let abierta: { desde: number; etiqueta: string; abc: string[] } | null = null;
  texto.split('\n').forEach((l, i) => {
    if (!abierta) {
      const m = ABRE.exec(l);
      if (m) abierta = { desde: i, etiqueta: (/label\s*=\s*"([^"]*)"/i.exec(m[1] ?? '')?.[1] ?? m[1] ?? '').trim(), abc: [] };
    } else if (CIERRA.test(l)) {
      const [instrumento, ...resto] = abierta.etiqueta.split(SEP);
      out.push({ desde: abierta.desde, hasta: i, etiqueta: abierta.etiqueta, instrumento: instrumento.trim(), sitio: resto.join(SEP).trim(), abc: abierta.abc.join('\n') });
      abierta = null;
    } else abierta.abc.push(l);
  });
  return out;
}
export const etiquetaDe = (instrumento: string, sitio: string) => [instrumento.trim() || 'Partitura', sitio.trim()].filter(Boolean).join(SEP);
const bloque = (etiqueta: string, abc: string) => [`{start_of_abc: ${etiqueta.replace(/[{}\n]/g, ' ')}}`, ...abc.split('\n'), '{end_of_abc}'];

/** Pone (o cambia de sitio) una partitura. `linea`: el verso delante del que va, si es un puente. */
export function ponerPartitura(texto: string, etiqueta: string, abc: string, sitio: Sitio, linea = 0, vieja: Partitura | null = null): string {
  const lineas = texto.split('\n');
  const b = bloque(etiqueta, abc);
  if (vieja && sitio === 'igual') {
    lineas.splice(vieja.desde, vieja.hasta - vieja.desde + 1, ...b);
    return lineas.join('\n');
  }
  let at = linea;
  if (vieja) {
    lineas.splice(vieja.desde, vieja.hasta - vieja.desde + 1);
    if (at > vieja.hasta) at -= vieja.hasta - vieja.desde + 1;
  }
  const tipos = clasificar(lineas);
  if (sitio === 'intro') {
    at = tipos.findIndex((t) => !['dato', 'blanco', 'verbatim', 'partitura'].includes(t.tipo));
    if (at < 0) at = lineas.length;
  } else if (sitio !== 'puente') {
    at = lineas.length;
    while (at > 0 && !lineas[at - 1].trim()) at--;
    if (at) b.unshift('');
  }
  lineas.splice(Math.min(at, lineas.length), 0, ...b);
  return lineas.join('\n');
}
export function quitarPartitura(texto: string, p: Partitura): string {
  const l = texto.split('\n');
  l.splice(p.desde, p.hasta - p.desde + 1);
  if (p.desde > 0 && p.desde < l.length && !l[p.desde - 1].trim() && !l[p.desde].trim()) l.splice(p.desde, 1);
  return l.join('\n');
}

// ── Tonos ──

const LETRA: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ES: Record<string, string> = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
const MAYORES = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const MENORES = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si'];
const A_MAYOR: Record<string, number> = { '': 0, maj: 0, ion: 0, m: 3, aeo: 3, dor: 10, phr: 8, lyd: 7, mix: 5, loc: 1 };
const mod = (n: number) => ((n % 12) + 12) % 12;
/** Por el camino corto: de −6 a +5. */
const corto = (n: number) => mod(n + 6) - 6;
const alt = (s: string) => (s === '#' ? 1 : s === 'b' ? -1 : 0);

interface Tono {
  pc: number;
  menor: boolean;
  /** La mayor con la misma armadura. */
  mayor: number;
}
function leerTono(nombre: string): Tono | null {
  const k = nombre.trim().replace(/♯/g, '#').replace(/♭/g, 'b');
  const es = /^(do|re|mi|fa|sol|la|si)([#b]?)\s*(.*)$/i.exec(k);
  const m = es ?? /^([A-G])([#b]?)\s*(.*)$/.exec(k);
  if (!m) return null;
  const pc = mod(LETRA[es ? ES[m[1].toLowerCase()] : m[1]] + alt(m[2]));
  const resto = m[3].trim();
  const modo = /^maj/i.test(resto) ? 'maj' : /^m(?!aj|ix)/.test(resto) || /^min/i.test(resto) ? 'm' : (/^(ion|aeo|dor|phr|lyd|mix|loc)/i.exec(resto)?.[1].toLowerCase() ?? '');
  return { pc, menor: modo === 'm' || modo === 'aeo', mayor: mod(pc + A_MAYOR[modo]) };
}
const nombreTono = (pc: number, menor: boolean) => (menor ? `${MENORES[mod(pc)]}m` : MAYORES[mod(pc)]);
export const cabecera = (abc: string, letra: string) => new RegExp(`^\\s*${letra}:\\s*([^%\\n]*)`, 'm').exec(abc)?.[1].trim() ?? '';

/** «Sol», «G», «F#m» → como lo escribe ABC. */
export function tonoAbc(tono: string): string {
  const t = leerTono(tono);
  if (!t) return 'C';
  const m = /^(do|re|mi|fa|sol|la|si|[A-G])([#b♯♭]?)/i.exec(tono.trim());
  const l = ES[m?.[1].toLowerCase() ?? ''] ?? m?.[1].toUpperCase() ?? 'C';
  return l + (m?.[2] ?? '').replace('♯', '#').replace('♭', 'b') + (t.menor ? 'm' : '');
}

const DIATONICO: Record<number, string> = { 0: 'maj', 2: 'min', 4: 'min', 5: 'maj', 7: 'maj', 9: 'min', 11: 'dim' };
function tonoDeAcordes(texto: string): { mayor: number; puntos: number[] } | null {
  const lineas = texto.split('\n');
  const acs = clasificar(lineas).flatMap((t, i) => (t.tipo === 'letra' ? [...lineas[i].matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim()) : []));
  const info = acs.flatMap((c) => {
    const m = /^([A-G])([#b]?)(.*)$/.exec(dePaso(c) ?? c);
    if (!m) return [];
    const r = m[3].split('/')[0];
    return [{ raiz: mod(LETRA[m[1]] + alt(m[2])), q: /^(dim|°|o(?![a-z]))/.test(r) ? 'dim' : /^m(?!aj)/.test(r) ? 'min' : /^(5|sus)/.test(r) ? 'any' : 'maj' }];
  });
  if (info.length < 4) return null;
  const tonica = (c: (typeof info)[0], t: number, peso: number) => {
    if (c.q === 'dim') return 0;
    const rel = mod(c.raiz - t);
    return (rel === 0 && c.q !== 'min') || (rel === 9 && c.q !== 'maj') ? peso : 0;
  };
  const puntos = Array.from({ length: 12 }, (_, t) =>
    info.reduce((s, c) => { const w = DIATONICO[mod(c.raiz - t)]; return s + (w && (c.q === w || c.q === 'any') ? 2 : 0); }, 0) + tonica(info[info.length - 1], t, 4) + tonica(info[0], t, 2));
  return { mayor: puntos.indexOf(Math.max(...puntos)), puntos };
}

/** Las notas que suenan, con la armadura y las alteraciones del compás. */
function notas(abc: string, mayor: number): number[] {
  const f = corto(mayor * 7);
  const sig = (l: string) => (f > 0 && 'FCGDAEB'.slice(0, f).includes(l) ? 1 : f < 0 && 'BEADGCF'.slice(0, -f).includes(l) ? -1 : 0);
  const ACC: Record<string, number> = { '^^': 2, '^': 1, __: -2, _: -1, '=': 0 };
  const musica = abc.split('\n').filter((l) => !/^\s*(?:[A-Za-z]:|%)/.test(l)).join('\n').replace(/"[^"]*"|![^!]*!|\[[A-Za-z]:[^\]]*\]/g, ' ');
  const out: number[] = [];
  let compas: Record<string, number> = {};
  for (const m of musica.matchAll(/(\|)|(\^\^|\^|__|_|=)?([A-Ga-g])/g)) {
    if (m[1]) {
      compas = {};
      continue;
    }
    const l = m[3].toUpperCase();
    if (m[2] !== undefined) compas[l] = ACC[m[2]];
    out.push(mod(LETRA[l] + (compas[l] ?? sig(l))));
  }
  return out;
}
const casan = (pcs: number[], mayor: number) => pcs.filter((p) => [0, 2, 4, 5, 7, 9, 11].includes(mod(p - mayor))).length;

export interface RevisionTono {
  bien: boolean;
  que: 'nada' | 'transportar' | 'armadura' | 'mirar-tono';
  escrita: string;
  esperada: string;
  fuera: number;
  /** Semitonos que hay que moverla. */
  arreglo: number;
  motivos: string[];
  texto: string;
}

export function revisarTono(abc: string, tono: string, cejilla: number, cancion: string): RevisionTono | null {
  const dicho = leerTono(tono);
  const oido = tonoDeAcordes(cancion);
  if (!dicho && !oido) return null;
  let ref = { mayor: dicho?.mayor ?? oido?.mayor ?? 0, menor: dicho?.menor ?? false };
  let noCuadra: { dice: string; acordes: string } | null = null;
  if (dicho && oido && oido.mayor !== dicho.mayor && oido.puntos[dicho.mayor] < oido.puntos[oido.mayor] * 0.8) {
    ref = { mayor: oido.mayor, menor: dicho.menor };
    noCuadra = { dice: nombreTono(dicho.pc, dicho.menor), acordes: nombreTono(dicho.menor ? oido.mayor + 9 : oido.mayor, dicho.menor) };
  }
  const nombreK = cabecera(abc, 'K');
  const k = nombreK ? leerTono(nombreK) : { pc: 0, menor: false, mayor: 0 };
  if (!k) return null;
  const fuera = corto(k.mayor - ref.mayor);
  const c = cejilla > 0 ? cejilla : 0;
  const motivos: string[] = [];
  let que: RevisionTono['que'] = 'nada';
  if (fuera) {
    const pcs = notas(abc, k.mayor);
    if (pcs.length && casan(pcs, ref.mayor) >= casan(pcs, k.mayor)) que = 'armadura';
    else if (noCuadra && k.mayor === dicho?.mayor) que = 'mirar-tono';
    else {
      que = 'transportar';
      if (c && fuera === corto(c)) motivos.push(`parece escrita en lo que suena con la cejilla ${c}`);
      if (fuera === 2) motivos.push('parece escrita para trompeta o clarinete en Si♭');
      if (c && fuera === corto(c + 2)) motivos.push(`parece escrita en lo que suena con la cejilla ${c} y para trompeta en Si♭`);
      if (fuera === -3) motivos.push('parece escrita para saxo alto en Mi♭');
      if (c && fuera === corto(c - 3)) motivos.push(`parece escrita en lo que suena con la cejilla ${c} y para saxo alto en Mi♭`);
    }
  }
  const escrita = nombreTono(k.pc, k.menor);
  const esperada = nombreTono(k.menor ? ref.mayor + 9 : ref.mayor, k.menor);
  let texto = {
    nada: `Está en ${escrita}, el tono de los acordes.`,
    armadura: `La armadura dice ${escrita}, pero las notas ya casan con ${esperada}: cambia solo el K:, no la muevas.`,
    'mirar-tono': `Está en ${escrita}, como dice el tono, pero los acordes parecen estar en ${esperada}. Mira cuál es el bueno.`,
    transportar: `Está en ${escrita} y tendría que estar en ${esperada}${motivos.length ? `: ${motivos.join(', o ')}` : ''}.`,
  }[que];
  if (noCuadra && que !== 'mirar-tono') texto += ` Ojo: el tono dice ${noCuadra.dice}, pero los acordes están en ${noCuadra.acordes}.`;
  return { bien: fuera === 0 && !noCuadra, que, escrita, esperada, fuera, arreglo: que === 'transportar' ? corto(-fuera) : 0, motivos, texto };
}

/**
 * Semitonos para guardarla en el tono de los acordes y en nota real. `sonando`:
 * escrita en lo que suena con la cejilla. `transporte`: el del instrumento.
 */
export const alGuardar = (sonando: boolean, cejilla: number, transporte: number) => corto(transporte - (sonando ? cejilla : 0));

/** ¿Está escrita en lo que suena con la cejilla? Ante la duda, no. */
export function suena(abc: string, tono: string, cejilla: number, transporte: number): boolean {
  const k = leerTono(cabecera(abc, 'K'));
  const s = leerTono(tono || 'C');
  if (!k || !s || cejilla <= 0) return false;
  const real = mod(k.mayor + transporte);
  return real !== s.mayor && real === mod(s.mayor + cejilla);
}

/** Lo mínimo para que se entienda: X: delante, L: y K: al final de la cabecera. */
export function normalizar(abc: string, tono: string): string {
  const l = abc.replace(/\r/g, '').trim().split('\n');
  if (!l[0]) return '';
  if (!l[0].trim().startsWith('X:')) l.unshift('X:1');
  let h = 0;
  while (h < l.length && /^[A-Za-z]:/.test(l[h].trim())) h++;
  const cab = l.slice(0, h);
  if (!cab.some((x) => x.trim().startsWith('L:'))) cab.push('L:1/8');
  const k = cab.findIndex((x) => x.trim().startsWith('K:'));
  cab.push(k < 0 ? `K:${tonoAbc(tono)}` : cab.splice(k, 1)[0]);
  return [...cab, ...l.slice(h)].join('\n');
}
const musica = (abc: string) => abc.split('\n').filter((l) => !/^[A-Za-z]:/.test(l.trim())).join('\n');
export const hayMusica = (abc: string) => /[A-Ga-gz]/.test(musica(abc));

// ── abcjs, solo cuando hace falta ──

export const cargarAbcjs = () => import('abcjs').then((m) => m.default);
export async function transportarAbc(abc: string, n: number): Promise<string> {
  if (!n) return abc;
  const A = await cargarAbcjs();
  const sinX = !/^\s*X:/m.test(abc);
  const t = normalizar(abc, 'C');
  const div = document.createElement('div');
  const out = A.strTranspose(t, A.renderAbc(div, t), n);
  return sinX ? out.replace(/^X:1\n/, '') : out;
}
/** Todas las de la canción, como cambios sobre el texto. */
export async function transportarPartituras(texto: string, n: number): Promise<Cambio[]> {
  const at = inicios(texto.split('\n'));
  const out: Cambio[] = [];
  for (const p of leerPartituras(texto)) {
    const from = at[p.desde + 1];
    const nuevo = await transportarAbc(p.abc, n);
    if (nuevo !== p.abc) out.push({ from, to: from + p.abc.length, insert: nuevo.replace(/\n+$/, '') });
  }
  return out;
}

// ── El teclado: cada tecla escribe su nota ──

const unidad = (abc: string) => {
  const m = /^(\d+)\s*\/\s*(\d+)/.exec(cabecera(abc, 'L'));
  return m ? Number(m[1]) / Number(m[2]) : 1 / 8;
};
const compas = (abc: string) => {
  const m = cabecera(abc, 'M');
  const f = /^(\d+)\s*\/\s*(\d+)/.exec(m);
  return m === 'C' || m === 'C|' ? 1 : f ? Number(f[1]) / Number(f[2]) : 0;
};
function dura(grupo: string, abc: string): number {
  let t = 0;
  for (const m of grupo.matchAll(/(?:\^\^|\^|__|_|=)?[A-Ga-gz][,']*(\d*)(\/*)(\d*)/g)) t += ((m[1] ? Number(m[1]) : 1) / (m[2] ? (m[3] ? Number(m[3]) : 2 ** m[2].length) : 1)) * unidad(abc);
  return t;
}
const limpia = (abc: string) => musica(abc).replace(/"[^"]*"|![^!]*!/g, '');
const enCurso = (abc: string) => { const m = limpia(abc); return m.slice(m.lastIndexOf('|') + 1); };

function nota(midi: number, abc: string): string {
  const k = leerTono(cabecera(abc, 'K'));
  const f = k ? corto(k.mayor * 7) : 0;
  const pc = mod(midi);
  const blanca = Object.keys(LETRA).find((l) => LETRA[l] === pc);
  // En menor, la sensible va con sostenido: Do♯ en Re menor, no Re♭.
  const bemol = f < 0 && !(k?.menor && pc === mod(k.pc + 11));
  const letra = blanca ?? (bemol ? { 1: 'D', 3: 'E', 6: 'G', 8: 'A', 10: 'B' } : { 1: 'C', 3: 'D', 6: 'F', 8: 'G', 10: 'A' })[pc] ?? 'C';
  const a = blanca ? 0 : bemol ? -1 : 1;
  const oct = Math.round((midi - a - LETRA[letra]) / 12) - 1;
  const n = oct >= 5 ? letra.toLowerCase() + "'".repeat(oct - 5) : letra + ','.repeat(Math.max(0, 4 - oct));
  const puestas: Record<string, number> = {};
  for (const m of enCurso(abc).matchAll(/(\^\^|\^|__|_|=)([A-Ga-g][,']*)/g)) puestas[m[2]] = { '^^': 2, '^': 1, __: -2, _: -1, '=': 0 }[m[1]] ?? 0;
  const armadura = f > 0 && 'FCGDAEB'.slice(0, f).includes(letra) ? 1 : f < 0 && 'BEADGCF'.slice(0, -f).includes(letra) ? -1 : 0;
  return (puestas[n] ?? armadura) === a ? n : ({ 1: '^', '-1': '_', 0: '=' } as Record<number, string>)[a] + n;
}
function figura(d: number, abc: string): string {
  const r = d / unidad(abc);
  if (Math.abs(r - 1) < 1e-9) return '';
  for (const q of [1, 2, 4, 8, 16]) {
    const n = Math.round(r * q);
    if (Math.abs(n - r * q) < 1e-9) return q === 1 ? String(n) : n === 1 ? '/'.repeat(Math.log2(q)) : `${n}/${q}`;
  }
  return '';
}
/** Añade una nota (o un silencio con `null`). Cierra el compás cuando se llena. */
export function tocar(abc: string, midi: number | null, d: number): string {
  const base = abc.trimEnd();
  const ultima = base.split('\n').at(-1) ?? '';
  const cab = /^[A-Za-z]:/.test(ultima.trim());
  const grupo = cab ? '' : (/[^\s|]*$/.exec(ultima)?.[0] ?? '');
  const g = dura(grupo, base);
  const junta = grupo && d < 1 / 4 && g > 0 && g < 1 / 4 - 1e-9;
  const out = `${base}${cab ? '\n' : junta ? '' : ' '}${midi === null ? 'z' : nota(midi, base)}${figura(d, base)}`;
  const m = compas(out);
  return m && dura(enCurso(out), out) >= m - 1e-9 ? `${out} |` : out;
}
export const barra = (abc: string) => (/\|\]?\s*$/.test(abc) ? abc.trimEnd() : `${abc.trimEnd()} |`);
export function quitarUltima(abc: string): string {
  let b = abc.trimEnd();
  if (/[^|\]\s]\s*\|$/.test(b)) {
    const antes = b.replace(/\s*\|$/, '');
    const m = compas(b);
    // La barra de un compás lleno la puso el teclado: se va con su nota.
    if (m && dura(enCurso(antes), antes) >= m - 1e-9) b = antes;
  }
  if (/^[A-Za-z]:/.test((b.split('\n').at(-1) ?? '').trim())) return `${b}\n`;
  const out = b.replace(/(\|\]?|(?:\^\^|\^|__|_|=)?[A-Ga-gz][,']*\d*\/*\d*)$/, '').replace(/[ \t]+$/, '');
  return /^[A-Za-z]:/.test((out.split('\n').at(-1) ?? '').trim()) ? `${out}\n` : out;
}

const PARTES: [RegExp, string][] = [
  [/trump|tromp/i, 'Trompeta'], [/flaut|flute/i, 'Flauta'], [/sax/i, 'Saxo'], [/clarin/i, 'Clarinete'], [/trombo/i, 'Trombón'], [/viol[ií]n/i, 'Violín'], [/viola/i, 'Viola'],
  [/cello|chelo/i, 'Chelo'], [/piano|teclado|keyboard/i, 'Piano'], [/guit/i, 'Guitarra'], [/bajo|bass/i, 'Bajo'], [/voz|voice|vocal|soprano|alto|tenor/i, 'Voz'],
];
export const instrumentoDe = (parte: string) => PARTES.find(([rx]) => rx.test(parte))?.[1] ?? (parte.trim() || 'Partitura');
