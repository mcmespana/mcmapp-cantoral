/**
 * Una línea de letra vista por dentro, SIN perder dónde está cada cosa en el
 * texto. Todo lo que se edita se expresa como cambios mínimos sobre el
 * ChordPro (`Cambio`), así lo que no se toca no cambia ni un carácter.
 */

import { parejas } from './diferencias';

export interface Cambio {
  from: number;
  to: number;
  insert: string;
}

export interface Letra {
  ch: string;
  /** Dónde está en la línea escrita. */
  at: number;
  /** Marcado que lleva encima: i (2ª voz), u, b. */
  estilo: string;
}

export interface Acorde {
  nombre: string;
  /** Delante de qué letra va (índice en `letras`; `letras.length` = al final). */
  pos: number;
  /** Dónde empieza y acaba `[…]` en la línea escrita. */
  from: number;
  to: number;
}

export interface Linea {
  letras: Letra[];
  acordes: Acorde[];
}

const MARCA = /^<(\/?)([iub])>/i;

export function leerLinea(raw: string): Linea {
  const letras: Letra[] = [];
  const acordes: Acorde[] = [];
  const estilos = new Set<string>();
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '[') {
      const fin = raw.indexOf(']', i);
      if (fin > i) {
        acordes.push({ nombre: raw.slice(i + 1, fin), pos: letras.length, from: i, to: fin + 1 });
        i = fin + 1;
        continue;
      }
    }
    const m = raw[i] === '<' ? MARCA.exec(raw.slice(i, i + 4)) : null;
    if (m) {
      if (m[1]) estilos.delete(m[2].toLowerCase());
      else estilos.add(m[2].toLowerCase());
      i += m[0].length;
      continue;
    }
    // Un emoji ocupa dos unidades: es una sola letra.
    const ch = String.fromCodePoint(raw.codePointAt(i) ?? 32);
    letras.push({ ch, at: i, estilo: [...estilos].sort().join('') });
    i += ch.length;
  }
  return { letras, acordes };
}

export const textoDe = (l: Linea) => l.letras.map((x) => x.ch).join('');

/** Dónde se escribe un acorde para que caiga delante de esa letra. */
function sitio(raw: string, l: Linea, pos: number): number {
  return pos < l.letras.length ? l.letras[Math.max(0, pos)].at : raw.length;
}

export function ponerAcorde(raw: string, pos: number, nombre: string): Cambio[] {
  const at = sitio(raw, leerLinea(raw), pos);
  return [{ from: at, to: at, insert: `[${nombre}]` }];
}

export function quitarAcorde(raw: string, i: number): Cambio[] {
  const a = leerLinea(raw).acordes[i];
  return a ? [{ from: a.from, to: a.to, insert: '' }] : [];
}

export function cambiarAcorde(raw: string, i: number, nombre: string): Cambio[] {
  const a = leerLinea(raw).acordes[i];
  if (!a) return [];
  return nombre ? [{ from: a.from + 1, to: a.to - 1, insert: nombre }] : quitarAcorde(raw, i);
}

export function moverAcorde(raw: string, i: number, pos: number): Cambio[] {
  const l = leerLinea(raw);
  const a = l.acordes[i];
  if (!a || a.pos === pos) return [];
  const at = sitio(raw, l, pos);
  return [
    { from: a.from, to: a.to, insert: '' },
    { from: at, to: at, insert: `[${a.nombre}]` },
  ].sort((x, y) => x.from - y.from);
}

/** Dónde empieza y acaba cada palabra. */
function trozosDe(xs: string[]): { ini: number; fin: number; txt: string }[] {
  const out: { ini: number; fin: number; txt: string }[] = [];
  xs.forEach((c, k) => {
    if (/\s/.test(c)) return;
    const u = out.at(-1);
    if (u?.fin === k) {
      u.fin++;
      u.txt += c;
    } else out.push({ ini: k, fin: k + 1, txt: c });
  });
  return out;
}

/** De un sitio en la letra de antes al que le toca en la nueva. */
function llevarSitios(antes: string[], despues: string[]): (pos: number) => number {
  const a = trozosDe(antes);
  const b = trozosDe(despues);
  const pares = parejas(a.map((x) => x.txt), b.map((x) => x.txt));
  const igual = new Map(pares);
  return (pos) => {
    const w = a.findLastIndex((x) => x.ini <= pos);
    if (w < 0) return 0;
    const { ini, fin, txt } = a[w];
    const previa = pares.findLast(([x]) => x < w);
    const siguiente = pares.find(([x]) => x > w);
    const v = igual.get(w) ?? (previa ? previa[1] + w - previa[0] : w);
    if (v >= (siguiente?.[1] ?? b.length)) return siguiente ? b[siguiente[1]].ini : despues.length;
    const otra = b[v];
    if (pos >= fin) return Math.min(despues.length, otra.fin + pos - fin);
    if (txt === otra.txt) return otra.ini + pos - ini;
    const n = silabasDePalabra(txt).findLastIndex((s) => s <= pos - ini);
    const nuevas = silabasDePalabra(otra.txt);
    return otra.ini + nuevas[Math.min(n, nuevas.length - 1)];
  };
}

/**
 * Letra nueva sin descolocar los acordes: solo se reescribe el trozo que
 * cambia. Los acordes que caían dentro siguen en su palabra; si la palabra es
 * otra, en la misma sílaba.
 */
export function cambiarLetra(raw: string, nueva: string): Cambio[] {
  const l = leerLinea(raw);
  const antes = l.letras.map((x) => x.ch);
  const despues = [...nueva.replace(/[\n[\]{}]/g, ' ')];
  let ini = 0;
  while (ini < antes.length && ini < despues.length && antes[ini] === despues[ini]) ini++;
  let finA = antes.length;
  let finB = despues.length;
  while (finA > ini && finB > ini && antes[finA - 1] === despues[finB - 1]) {
    finA--;
    finB--;
  }
  if (ini === finA && ini === finB) return [];
  // «vida mía» → «vida muy mía»: lo nuevo es «muy », no «uy m».
  if (ini === finA && !/\s/.test(despues[finB - 1])) {
    let k = 0;
    while (k < ini && antes[ini - 1 - k] === despues[finB - 1 - k] && !/\s/.test(antes[ini - 1 - k])) k++;
    if (/\s/.test(despues[finB - 1 - k]) && (ini === k || /\s/.test(antes[ini - 1 - k]))) {
      ini -= k;
      finA -= k;
      finB -= k;
    }
  }
  const trozo = despues.slice(ini, finB);
  // Pura inserción: una palabra nueva va delante del acorde de la siguiente; unas letras, dentro de la suya.
  if (ini === finA) {
    const pegado = ini < antes.length && (ini === 0 || /\s/.test(antes[ini - 1])) && !/\s/.test(trozo.at(-1) ?? '');
    const at = pegado ? l.letras[ini].at : ini > 0 ? l.letras[ini - 1].at + l.letras[ini - 1].ch.length : antes.length ? 0 : raw.length;
    return [{ from: at, to: at, insert: trozo.join('') }];
  }
  // Desde la letra anterior: el acorde que va delante también puede tener que moverse.
  const desde = ini > 0 ? l.letras[ini - 1].at + l.letras[ini - 1].ch.length : 0;
  const ultima = l.letras[finA - 1];
  const hasta = ultima.at + ultima.ch.length;
  // Lo que hay dentro que no es letra (acordes y marcado) se conserva.
  const dentro: { pos: number; txt: string }[] = [];
  let at = desde;
  for (let k = ini; k < finA; k++) {
    if (l.letras[k].at > at) dentro.push({ pos: k, txt: raw.slice(at, l.letras[k].at) });
    at = l.letras[k].at + l.letras[k].ch.length;
  }
  const donde = llevarSitios(antes, despues);
  let out = '';
  let p = ini;
  for (const d of dentro) {
    const q = Math.min(finB, Math.max(p, donde(d.pos)));
    out += despues.slice(p, q).join('') + d.txt;
    p = q;
  }
  out += despues.slice(p, finB).join('');
  return [{ from: desde, to: hasta, insert: out }];
}

// ── Sílabas ──

const FUERTE = 'aeoáéóAEOÁÉÓíúÍÚ';
const DEBIL = 'iuüIUÜ';
const esVocal = (c: string, sig = '') => FUERTE.includes(c) || DEBIL.includes(c) || (/y/i.test(c) && !esLetra(sig));
const esLetra = (c: string) => /\p{L}/u.test(c);
const JUNTAS = /^(?:[pbcgftdk][rl]|ch|ll|rr|qu|gu)$/i;

/** Dónde empieza cada sílaba de una palabra (la primera siempre en 0). */
export function silabasDePalabra(p: string): number[] {
  const cs = [...p];
  // Núcleos: grupos de vocales que se cantan juntas.
  const nucleos: [number, number][] = [];
  for (let i = 0; i < cs.length; i++) {
    if (!esVocal(cs[i], cs[i + 1])) continue;
    // «que», «gui»: la u es muda.
    if (/u/i.test(cs[i]) && /[qg]/i.test(cs[i - 1] ?? '') && /[eiéí]/i.test(cs[i + 1] ?? '')) continue;
    const ult = nucleos.at(-1);
    if (ult && ult[1] === i - 1) {
      const a = cs[i - 1];
      const dosFuertes = FUERTE.includes(a) && FUERTE.includes(cs[i]);
      if (!dosFuertes) {
        ult[1] = i;
        continue;
      }
    }
    nucleos.push([i, i]);
  }
  const cortes = [0];
  for (let n = 1; n < nucleos.length; n++) {
    const ini = nucleos[n - 1][1] + 1;
    const fin = nucleos[n][0];
    const cons = cs.slice(ini, fin).join('');
    let corte = fin;
    if (cons.length === 1) corte = ini;
    else if (cons.length >= 2) corte = JUNTAS.test(cons.slice(-2)) ? fin - 2 : fin - 1;
    cortes.push(corte);
  }
  return cortes;
}

/** Posiciones de la línea donde empieza una sílaba (en índices de `letras`). */
export function silabas(l: Linea): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < l.letras.length) {
    if (!esLetra(l.letras[i].ch)) {
      i++;
      continue;
    }
    let j = i;
    while (j < l.letras.length && esLetra(l.letras[j].ch)) j++;
    const palabra = l.letras.slice(i, j).map((x) => x.ch).join('');
    for (const s of silabasDePalabra(palabra)) out.push(i + s);
    i = j;
  }
  return out;
}

/** Los sitios a los que salta un acorde: sílabas, acordes ya puestos y el final. */
export function paradas(l: Linea): number[] {
  return [...new Set([...silabas(l), ...l.acordes.map((a) => a.pos), l.letras.length])].sort((a, b) => a - b);
}

/**
 * La armonía de una línea puesta en otra letra: mismo número de sílaba; si no
 * tienen las mismas, la primera mitad cuenta desde el principio y la segunda
 * desde el final. `dudosa` = conviene mirarla.
 */
export function copiarArmonia(origen: string, destino: string): { texto: string; dudosa: boolean } {
  const o = leerLinea(origen);
  const d = leerLinea(destino);
  const so = silabas(o);
  const sd = silabas(d);
  let base = destino;
  for (const a of [...d.acordes].reverse()) base = base.slice(0, a.from) + base.slice(a.to);
  const limpia = leerLinea(base);
  const sitios = o.acordes.map((a) => {
    if (a.pos >= o.letras.length || !so.length) return { a, pos: limpia.letras.length };
    let n = so.findLastIndex((s) => s <= a.pos);
    if (n < 0) return { a, pos: 0 };
    // Suelto tras la última sílaba (los acordes del final del verso).
    if (n === so.length - 1 && /\s/.test(o.letras[a.pos].ch)) return { a, pos: limpia.letras.length };
    if (so.length !== sd.length && n >= so.length / 2) n = Math.max(0, sd.length - (so.length - n));
    return { a, pos: sd[Math.min(n, sd.length - 1)] ?? 0 };
  });
  let out = '';
  let at = 0;
  for (const s of sitios.sort((x, y) => x.pos - y.pos || x.a.from - y.a.from)) {
    const p = sitio(base, limpia, s.pos);
    out += base.slice(at, p) + `[${s.a.nombre}]`;
    at = p;
  }
  return { texto: out + base.slice(at), dudosa: so.length !== sd.length };
}
