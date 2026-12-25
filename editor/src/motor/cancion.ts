/** La canción entera: qué es cada línea, sus datos, y los cambios por bloques. */
import { esAcorde, esNota, transportar, transportarTono } from './acordes';
import { copiarArmonia, type Cambio } from './linea';

export type Seccion = 'estribillo' | 'estrofa' | 'puente';

export type TipoLinea =
  | { tipo: 'letra' }
  | { tipo: 'blanco' }
  | { tipo: 'abre' | 'cierra'; seccion: Seccion; etiqueta: string }
  | { tipo: 'repite'; etiqueta: string }
  | { tipo: 'rotulo'; texto: string }
  | { tipo: 'arreglo'; texto: string }
  | { tipo: 'partitura'; titulo: string }
  /** Dentro de una partitura: no se toca ni se revisa. */
  | { tipo: 'verbatim' }
  | { tipo: 'dato'; nombre: string; valor: string }
  /** Los acordes de la estrofa que sigue salen de otra: hay que mirarlos. */
  | { tipo: 'deducido'; de: string }
  | { tipo: 'otra' };

const ABRE: Record<string, Seccion> = {
  soc: 'estribillo', start_of_chorus: 'estribillo',
  sov: 'estrofa', start_of_verse: 'estrofa',
  sob: 'puente', start_of_bridge: 'puente',
};
const CIERRA: Record<string, Seccion> = {
  eoc: 'estribillo', end_of_chorus: 'estribillo',
  eov: 'estrofa', end_of_verse: 'estrofa',
  eob: 'puente', end_of_bridge: 'puente',
};
const DIRECTIVA = /^\s*\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/i;
const ABRE_VERBATIM = /^\s*\{\s*(?:start_of_(?:abc|tab|grid)|sot|sog|soa)\b/i;
const CIERRA_VERBATIM = /^\s*\{\s*(?:end_of_(?:abc|tab|grid)|eot|eog|eoa)\s*\}/i;

/** `label="Puente"` o «Puente» → Puente. */
const etiqueta = (v = '') => (/label\s*=\s*"([^"]*)"/i.exec(v)?.[1] ?? v).trim();

export function clasificar(lineas: string[]): TipoLinea[] {
  let dentro = false;
  return lineas.map((raw): TipoLinea => {
    if (dentro) {
      if (CIERRA_VERBATIM.test(raw)) dentro = false;
      return { tipo: 'verbatim' };
    }
    if (ABRE_VERBATIM.test(raw)) {
      dentro = true;
      return { tipo: 'partitura', titulo: etiqueta(DIRECTIVA.exec(raw)?.[2]) || 'Partitura' };
    }
    if (!raw.trim()) return { tipo: 'blanco' };
    if (raw.trimStart().startsWith('#')) return { tipo: 'otra' };
    const m = DIRECTIVA.exec(raw);
    if (!m) return raw.trimStart().startsWith('{') ? { tipo: 'otra' } : { tipo: 'letra' };
    const nombre = m[1].toLowerCase();
    const valor = m[2] ?? '';
    if (ABRE[nombre]) return { tipo: 'abre', seccion: ABRE[nombre], etiqueta: etiqueta(valor) };
    if (CIERRA[nombre]) return { tipo: 'cierra', seccion: CIERRA[nombre], etiqueta: '' };
    if (nombre === 'chorus') return { tipo: 'repite', etiqueta: etiqueta(valor) };
    if (nombre === 'c' || nombre === 'comment' || nombre === 'ci') return { tipo: 'rotulo', texto: valor };
    if (nombre === 'arr') return { tipo: 'arreglo', texto: valor };
    if (nombre === 'x_acordes_deducidos') return { tipo: 'deducido', de: valor };
    if (m[2] === undefined) return { tipo: 'otra' };
    if (nombre === 'meta') {
      const [n, ...resto] = valor.split(/\s+/);
      return { tipo: 'dato', nombre: n.toLowerCase(), valor: resto.join(' ') };
    }
    return { tipo: 'dato', nombre, valor };
  });
}

const DATOS_DIRECTOS = new Set(['title', 'artist', 'composer', 'key', 'capo', 'album', 'duration', 'tag', 'x_mcm_revisar', 'x_mcm_subcategoria', 'x_mcm_tambien_en']);
const ALIAS: Record<string, string> = { t: 'title', author: 'artist', duracion: 'duration' };

/** Datos que se editan en la ficha. Los que llevan varias líneas, en orden. */
export function leerDatos(texto: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const t of clasificar(texto.split('\n'))) {
    if (t.tipo !== 'dato' || !t.valor) continue;
    const n = ALIAS[t.nombre] ?? t.nombre;
    (out[n] ??= []).push(t.valor);
  }
  return out;
}

export const dato = (texto: string, nombre: string) => leerDatos(texto)[nombre]?.[0] ?? '';

const limpio = (v: string) => v.replace(/[{}\r\n]/g, ' ').trim();
const escribir = (nombre: string, v: string) =>
  DATOS_DIRECTOS.has(nombre) ? `{${nombre}: ${v}}` : `{meta: ${nombre} ${v}}`;

/**
 * Pone los valores de un dato. Solo toca SUS líneas: cambia el valor donde
 * está, quita las que sobran y añade las nuevas detrás (o al final de la
 * cabecera si no había ninguna).
 */
export function ponerDato(texto: string, nombre: string, valores: string[]): Cambio[] {
  const nuevos = valores.map(limpio).filter(Boolean);
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  const cambios: Cambio[] = [];
  let at = 0;
  let k = 0;
  let trasCabecera = 0;
  let enCabecera = true;
  let trasUltima = -1;
  lineas.forEach((raw, i) => {
    const t = tipos[i];
    const fin = at + raw.length;
    const salto = i < lineas.length - 1 ? 1 : 0;
    if (t.tipo === 'dato') {
      if (enCabecera) trasCabecera = fin + salto;
      if ((ALIAS[t.nombre] ?? t.nombre) === nombre) {
        if (k < nuevos.length) {
          if (nuevos[k] !== t.valor) {
            const v = t.valor ? raw.lastIndexOf(t.valor) : -1;
            cambios.push(
              v >= 0
                ? { from: at + v, to: at + v + t.valor.length, insert: nuevos[k] }
                : { from: at, to: fin, insert: escribir(nombre, nuevos[k]) },
            );
          }
          trasUltima = fin + salto;
          k++;
        } else if (t.valor) cambios.push({ from: at, to: fin + salto, insert: '' });
      }
    } else enCabecera = false;
    at = fin + salto;
  });
  if (k < nuevos.length) {
    const donde = trasUltima >= 0 ? trasUltima : trasCabecera;
    const sueltas = nuevos.slice(k).map((v) => escribir(nombre, v)).join('\n');
    const sinSalto = donde > 0 && texto[donde - 1] !== '\n';
    cambios.push({ from: donde, to: donde, insert: sinSalto ? `\n${sueltas}` : `${sueltas}\n` });
  }
  return cambios;
}

/** Desde cada línea → su sitio en el texto. */
export function inicios(lineas: string[]): number[] {
  let at = 0;
  return lineas.map((l) => {
    const x = at;
    at += l.length + 1;
    return x;
  });
}

/** Acordes usados, del que más al que menos. */
export function acordesUsados(texto: string): string[] {
  const n = new Map<string, number>();
  const lineas = texto.split('\n');
  clasificar(lineas).forEach((t, i) => {
    if (t.tipo !== 'letra') return;
    for (const m of lineas[i].matchAll(/\[([^\]]+)\]/g)) {
      if (!esNota(m[1]) && esAcorde(m[1])) n.set(m[1], (n.get(m[1]) ?? 0) + 1);
    }
  });
  return [...n].sort((a, b) => b[1] - a[1]).map(([a]) => a);
}

export const tienePartitura = (texto: string) => /^\s*\{\s*(?:start_of_abc|soa)\b/im.test(texto);

export function transportarCancion(texto: string, semitonos: number): Cambio[] {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  const at = inicios(lineas);
  const tono = dato(texto, 'key') || acordesUsados(texto)[0] || 'C';
  const nuevo = transportarTono(tono, semitonos);
  const cambios: Cambio[] = [];
  lineas.forEach((raw, i) => {
    const t = tipos[i];
    if (t.tipo === 'letra') {
      for (const m of raw.matchAll(/\[([^\]]+)\]/g)) {
        const otro = transportar(m[1], semitonos, nuevo.bemoles);
        const from = at[i] + m.index + 1;
        if (otro !== m[1]) cambios.push({ from, to: from + m[1].length, insert: otro });
      }
    } else if (t.tipo === 'dato' && t.nombre === 'key' && t.valor) {
      const from = at[i] + raw.lastIndexOf(t.valor);
      cambios.push({ from, to: from + t.valor.length, insert: nuevo.tono });
    }
  });
  return cambios;
}

// ── Bloques de líneas ──

export interface Rango {
  desde: number;
  hasta: number;
}

/** Un cambio que sustituye las líneas del rango por otras. */
function sustituir(lineas: string[], r: Rango, nuevas: string[]): Cambio[] {
  const at = inicios(lineas);
  const from = at[r.desde];
  const to = at[r.hasta] + lineas[r.hasta].length;
  if (nuevas.length) return [{ from, to, insert: nuevas.join('\n') }];
  const total = lineas.join('\n').length;
  return to < total ? [{ from, to: to + 1, insert: '' }] : [{ from: Math.max(0, from - 1), to, insert: '' }];
}

/** La sección que rodea a una línea, si está entre marcas. */
export function seccionDe(tipos: TipoLinea[], i: number): Rango | null {
  let a = i;
  while (a >= 0 && tipos[a].tipo !== 'abre') {
    if (a !== i && tipos[a].tipo === 'cierra') return null;
    a--;
  }
  if (a < 0) return null;
  let b = Math.max(i, a + 1);
  while (b < tipos.length && tipos[b].tipo !== 'cierra') {
    if (tipos[b].tipo === 'abre') return null;
    b++;
  }
  return b < tipos.length ? { desde: a, hasta: b } : null;
}

/** El bloque natural de una línea: su sección o el párrafo entre blancos. */
export function bloqueDe(tipos: TipoLinea[], i: number): Rango {
  const s = seccionDe(tipos, i);
  if (s) return s;
  const corta = (t: TipoLinea) => t.tipo === 'blanco' || t.tipo === 'dato' || t.tipo === 'abre' || t.tipo === 'cierra';
  let a = i;
  let b = i;
  while (a > 0 && !corta(tipos[a - 1])) a--;
  while (b < tipos.length - 1 && !corta(tipos[b + 1])) b++;
  return { desde: a, hasta: b };
}

const quitaBlancos = (tipos: TipoLinea[], r: Rango): Rango => {
  let { desde, hasta } = r;
  while (desde < hasta && tipos[desde].tipo === 'blanco') desde++;
  while (hasta > desde && tipos[hasta].tipo === 'blanco') hasta--;
  return { desde, hasta };
};

export function marcarSeccion(texto: string, rango: Rango, que: Seccion | null): Cambio[] {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  const s = seccionDe(tipos, rango.desde) ?? seccionDe(tipos, rango.hasta);
  const r = s
    ? { desde: Math.min(s.desde, rango.desde), hasta: Math.max(s.hasta, rango.hasta) }
    : quitaBlancos(tipos, rango);
  const dentro = lineas
    .slice(r.desde, r.hasta + 1)
    .filter((_, k) => !['abre', 'cierra'].includes(tipos[r.desde + k].tipo));
  if (!que) return sustituir(lineas, r, dentro);
  const [abre, cierra] = {
    estribillo: ['{soc}', '{eoc}'],
    estrofa: ['{start_of_verse}', '{end_of_verse}'],
    puente: ['{start_of_bridge}', '{end_of_bridge}'],
  }[que];
  return sustituir(lineas, r, [abre, ...dentro, cierra]);
}

export const borrarLineas = (texto: string, r: Rango) => sustituir(texto.split('\n'), r, []);

export function insertarTras(texto: string, i: number, nuevas: string[]): Cambio[] {
  const lineas = texto.split('\n');
  const fin = inicios(lineas)[i] + lineas[i].length;
  return [{ from: fin, to: fin, insert: `\n${nuevas.join('\n')}` }];
}

export function insertarAntes(texto: string, i: number, nuevas: string[]): Cambio[] {
  const at = inicios(texto.split('\n'))[i];
  return [{ from: at, to: at, insert: `${nuevas.join('\n')}\n` }];
}

export function duplicar(texto: string, r: Rango): Cambio[] {
  const lineas = texto.split('\n');
  const bloque = lineas.slice(r.desde, r.hasta + 1);
  return insertarTras(texto, r.hasta, r.hasta > r.desde ? ['', ...bloque] : bloque);
}

/** Cambia el rango por el bloque vecino, saltando los blancos de en medio. */
export function moverLineas(texto: string, r: Rango, dir: -1 | 1): { cambios: Cambio[]; rango: Rango } | null {
  const lineas = texto.split('\n');
  const j = dir < 0 ? r.desde - 1 : r.hasta + 1;
  if (j < 0 || j >= lineas.length) return null;
  const tipos = clasificar(lineas);
  if (tipos[j].tipo === 'dato' || tipos[j].tipo === 'verbatim' || tipos[j].tipo === 'partitura') return null;
  const mio = lineas.slice(r.desde, r.hasta + 1);
  const total = dir < 0 ? { desde: j, hasta: r.hasta } : { desde: r.desde, hasta: j };
  return {
    cambios: sustituir(lineas, total, dir < 0 ? [...mio, lineas[j]] : [lineas[j], ...mio]),
    rango: { desde: r.desde + dir, hasta: r.hasta + dir },
  };
}

/** ¿Es una estrofa, un estribillo… entero? */
export function esBloqueEntero(tipos: TipoLinea[], rango: Rango): boolean {
  const r = quitaBlancos(tipos, rango);
  return bloqueDe(tipos, r.desde).desde === r.desde && bloqueDe(tipos, r.hasta).hasta === r.hasta;
}

/** Un bloque entero salta por encima del de al lado, sin meterse dentro. */
export function moverBloque(texto: string, rango: Rango, dir: -1 | 1): { cambios: Cambio[]; rango: Rango } | null {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  if (!esBloqueEntero(tipos, rango)) return moverLineas(texto, rango, dir);
  const r = quitaBlancos(tipos, rango);
  let j = dir < 0 ? r.desde - 1 : r.hasta + 1;
  while (tipos[j]?.tipo === 'blanco') j += dir;
  if (!tipos[j] || tipos[j].tipo === 'dato') return null;
  const otro = bloqueDe(tipos, j);
  const [a, b] = dir < 0 ? [otro, r] : [r, otro];
  const trozo = (x: Rango) => lineas.slice(x.desde, x.hasta + 1);
  const medio = lineas.slice(a.hasta + 1, b.desde);
  const desde = dir < 0 ? a.desde : a.desde + (b.hasta - b.desde + 1) + medio.length;
  return {
    cambios: sustituir(lineas, { desde: a.desde, hasta: b.hasta }, [...trozo(b), ...medio, ...trozo(a)]),
    rango: { desde, hasta: desde + r.hasta - r.desde },
  };
}

/** Quitar un bloque entero se lleva también uno de los blancos que lo separaban. */
export function borrarBloque(texto: string, r: Rango): Cambio[] {
  const tipos = clasificar(texto.split('\n'));
  const blanco = (i: number) => tipos[i]?.tipo === 'blanco';
  if (blanco(r.desde - 1) && (blanco(r.hasta + 1) || r.hasta === tipos.length - 1)) return borrarLineas(texto, { desde: r.desde - 1, hasta: r.hasta });
  return borrarLineas(texto, r);
}

/**
 * Dónde y cómo cae lo que se pega. Unos versos, detrás de la línea en la que se
 * está; una sección o una estrofa entera, detrás de la que se está, nunca dentro.
 */
export function pegarTras(texto: string, tras: number, pegadas: string[], entero = false): { cambios: Cambio[]; rango: Rango } {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  const suyos = clasificar(pegadas);
  // Los datos de otra canción (título, tono…) no pintan nada aquí.
  const nuevas = pegadas.filter((_, i) => suyos[i].tipo !== 'dato');
  while (nuevas.length > 1 && !nuevas[0].trim()) nuevas.shift();
  const seccion = entero || nuevas.some((l) => !l.trim()) || suyos.some((t) => t.tipo === 'abre');
  if (!seccion) return { cambios: insertarTras(texto, tras, nuevas), rango: { desde: tras + 1, hasta: tras + nuevas.length } };
  const fin = tipos[tras].tipo === 'blanco' ? tras : bloqueDe(tipos, tras).hasta;
  const antes = tipos[fin].tipo === 'blanco' ? [] : [''];
  const despues = tipos[fin + 1] && tipos[fin + 1].tipo !== 'blanco' ? [''] : [];
  const desde = fin + 1 + antes.length;
  return { cambios: insertarTras(texto, fin, [...antes, ...nuevas, ...despues]), rango: { desde, hasta: desde + nuevas.length - 1 } };
}

/** Pone los acordes de un bloque en otro, verso a verso. */
export function armonizar(texto: string, origen: Rango, destino: Rango): { cambios: Cambio[]; dudosas: number[] } {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  const at = inicios(lineas);
  const versos = (r: Rango) => {
    const out: number[] = [];
    for (let i = r.desde; i <= r.hasta; i++) if (tipos[i].tipo === 'letra') out.push(i);
    return out;
  };
  const de = versos(origen);
  const a = versos(destino);
  const cambios: Cambio[] = [];
  const dudosas: number[] = [];
  if (!de.length) return { cambios, dudosas };
  a.forEach((i, k) => {
    // Si hay más versos que patrón, se repite entero o, si no cuadra, el último.
    const cual = k < de.length ? k : a.length % de.length === 0 ? k % de.length : de.length - 1;
    const r = copiarArmonia(lineas[de[cual]], lineas[i]);
    if (r.dudosa || (cual !== k && a.length % de.length !== 0)) dudosas.push(i);
    if (r.texto !== lineas[i]) cambios.push({ from: at[i], to: at[i] + lineas[i].length, insert: r.texto });
  });
  return { cambios, dudosas };
}

/** Los bloques de versos, de arriba abajo. */
export function bloques(tipos: TipoLinea[]): Rango[] {
  const out: Rango[] = [];
  for (let i = 0; i < tipos.length; i++) {
    if (tipos[i].tipo !== 'letra') continue;
    const r = bloqueDe(tipos, i);
    out.push(r);
    i = Math.max(i, r.hasta);
  }
  return out;
}

/**
 * De qué bloque puede coger los acordes este: el más cercano de antes que los
 * tenga y sea de lo mismo (estrofa con estrofa), mejor si tiene los mismos versos.
 */
export function modeloDe(texto: string, r: Rango): Rango | null {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  const versos = (x: Rango) => lineas.slice(x.desde, x.hasta + 1).filter((_, k) => tipos[x.desde + k].tipo === 'letra');
  const clase = (x: Rango) => {
    const t = tipos[x.desde];
    return t.tipo === 'abre' && t.seccion !== 'estrofa' ? t.seccion : 'estrofa';
  };
  const conAcordes = (x: Rango) => { const v = versos(x); return v.length > 0 && v.filter((l) => /\[[^\]*]/.test(l)).length >= v.length / 2; };
  const antes = bloques(tipos).filter((b) => b.hasta < r.desde && conAcordes(b));
  const iguales = antes.filter((b) => clase(b) === clase(r));
  const n = versos(r).length;
  return iguales.findLast((b) => versos(b).length === n) ?? iguales.at(-1) ?? null;
}

/** Los estribillos que hay escritos, para poder repetir uno. */
export function estribillos(texto: string): { rango: Rango; empieza: string }[] {
  const lineas = texto.split('\n');
  const tipos = clasificar(lineas);
  return tipos.flatMap((t, i) => {
    if (t.tipo !== 'abre' || t.seccion !== 'estribillo') return [];
    const r = seccionDe(tipos, i);
    if (!r) return [];
    const k = tipos.findIndex((x, j) => j > i && x.tipo === 'letra');
    return [{ rango: r, empieza: (lineas[k] ?? '').replace(/\[[^\]]*\]|<\/?[iub]>/g, '').trim() }];
  });
}

/** Cambia el texto de una directiva (`{c: …}`, `{arr: …}`) sin tocar el resto. */
export function cambiarValor(raw: string, nuevo: string): Cambio[] {
  const m = /^(\s*\{\s*[a-z_]+\s*:\s*)(.*?)(\s*\}\s*)$/i.exec(raw);
  const v = limpio(nuevo);
  return m && m[2] !== v ? [{ from: m[1].length, to: m[1].length + m[2].length, insert: v }] : [];
}
