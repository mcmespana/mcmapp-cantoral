/**
 * Tocar lo escrito, sin grabación: cómo se pone cada acorde en la guitarra,
 * cuándo cambia (contando sílabas) y cómo suena una cuerda. Sin navegador.
 */
import { esNota } from './acordes';
import { clasificar, dato, estribillos, type Rango } from './cancion';
import { leerLinea, silabas } from './linea';
import { notasDe } from './sonido';

// ── La mano izquierda ──

/** Las seis al aire, de la gorda a la fina. */
const AL_AIRE = [40, 45, 50, 55, 59, 64];
const TRASTES = 4;

/**
 * Qué suena en cada cuerda (nota MIDI, o null si no se toca), en los primeros
 * trastes, como lo pondría cualquiera. Con cejilla, suena más arriba.
 */
export function digitar(acorde: string, cejilla = 0): (number | null)[] {
  const notas = notasDe(acorde);
  if (!notas.length) return AL_AIRE.map(() => null);
  const bajo = notas[0] % 12;
  const quiere = [...new Set(notas.slice(1).map((n) => n % 12))];
  const en = (cuerda: number, tono: number) => {
    const t = (tono - AL_AIRE[cuerda] % 12 + 12) % 12;
    return t <= TRASTES ? t : null;
  };
  const deBajo = [0, 1, 2].find((c) => en(c, bajo) !== null) ?? 2;
  const trastes = AL_AIRE.map((_, c): number | null => {
    if (c < deBajo) return null;
    if (c === deBajo) return en(c, bajo);
    const vale = quiere.flatMap((q) => en(c, q) ?? []);
    return vale.length ? Math.min(...vale) : null;
  });
  const tono = (c: number) => (trastes[c] === null ? -1 : (AL_AIRE[c] + (trastes[c] as number)) % 12);
  // La que falte (la séptima, casi siempre) entra donde otra está repetida, o en vez de la
  // quinta, que es la que menos se echa de menos. Si no llega la mano, más arriba del mástil.
  const quinta = quiere.find((q) => [6, 7, 8].includes((q - quiere[0] + 12) % 12));
  for (const falta of quiere) {
    if (AL_AIRE.some((_, c) => tono(c) === falta)) continue;
    const sobra = AL_AIRE.flatMap((_, c) => {
      const repetida = trastes[c] === null || AL_AIRE.filter((_, d) => tono(d) === tono(c)).length > 1;
      const t = (falta - AL_AIRE[c] % 12 + 12) % 12;
      return c > deBajo && t <= 9 && (repetida || (tono(c) === quinta && falta !== quinta)) ? [{ c, t, pega: (t > TRASTES ? 2 : 0) + (repetida ? 0 : 1) }] : [];
    }).sort((x, y) => x.pega - y.pega)[0];
    if (sobra) trastes[sobra.c] = sobra.t;
  }
  return trastes.map((t, c) => (t === null ? null : AL_AIRE[c] + t + cejilla));
}

// ── Cuándo cambia cada acorde ──

export interface Golpe {
  /** En pulsos, desde el principio. */
  en: number;
  dura: number;
  acorde: string;
  linea: number;
  /** Cuál es dentro de su línea. */
  i: number;
}

export interface Guion {
  golpes: Golpe[];
  pulsos: number;
  compas: 3 | 4;
  /** Lo que dura un pulso, en segundos. */
  segundos: number;
}

/** Lo que se tarda en cantar una sílaba: la mediana de 73 canciones del cantoral con grabación. */
const SILABA = 0.43;
/** Respirar entre versos y entre estrofas, en sílabas. */
const VERSO = 1.1;
const ESTROFA = 2;

const TRES = /^\s*(?:3\s*[x/]\s*4|6\s*[x/]\s*8|vals)/i;

/** Cuántos pulsos se le dan a algo que dura `b`, procurando que los cambios caigan a compás. */
function cuadrar(b: number, en: number, compas: 3 | 4): number {
  let mejor = 1;
  let nota = Infinity;
  for (let n = 1; n <= Math.max(16, Math.ceil(b) + compas); n++) {
    const cae = (en + n) % compas;
    const feo = cae === 0 ? 0 : compas === 4 && cae === 2 ? 0.14 : 0.36;
    const x = Math.abs(Math.log(n / b)) + feo;
    if (x < nota) [mejor, nota] = [n, x];
  }
  return mejor;
}

/** Las líneas de letra en el orden en que se cantan; `null` separa estrofas. */
function enOrden(texto: string, solo: Rango | null): (number | null)[] {
  const tipos = clasificar(texto.split('\n'));
  const es = estribillos(texto);
  const out: (number | null)[] = [];
  const hasta = Math.min(solo?.hasta ?? Infinity, tipos.length - 1);
  for (let i = solo?.desde ?? 0; i <= hasta; i++) {
    const t = tipos[i].tipo;
    if (t === 'letra') out.push(i);
    else if (t === 'repite') {
      const cual = es.findLast((x) => x.rango.hasta < i) ?? es[0];
      out.push(null);
      for (let k = cual?.rango.desde ?? 1; k <= (cual?.rango.hasta ?? 0); k++) if (tipos[k].tipo === 'letra') out.push(k);
      out.push(null);
    } else if (t === 'blanco' || t === 'abre' || t === 'cierra') out.push(null);
  }
  return out;
}

/** Toda la canción (o solo un trozo), con los estribillos donde se repiten. `null` si no hay acordes. */
export function guion(texto: string, solo: Rango | null = null): Guion | null {
  const lineas = texto.split('\n');
  const estrofas: number[][] = [[]];
  for (const i of enOrden(texto, solo)) {
    if (i === null) estrofas.push([]);
    else estrofas.at(-1)?.push(i);
  }
  const sueltos: { u: number; seguido: boolean; acorde: string; linea: number; i: number }[] = [];
  let u = 0;
  for (const e of estrofas) {
    const leidas = e.map((n) => ({ n, l: leerLinea(lineas[n]) })).map(({ n, l }) => ({
      n, silabas: silabas(l), acordes: l.acordes.map((a, i) => ({ ...a, i })).filter((a) => a.nombre.trim() && !esNota(a.nombre)),
    }));
    // Una estrofa sin acordes se salta: aún no hay nada que oír.
    if (!leidas.some((x) => x.acordes.length)) continue;
    for (const x of leidas) {
      for (const a of x.acordes) {
        const v = u + x.silabas.filter((s) => s < a.pos).length;
        const antes = sueltos.at(-1);
        // Sin letra entre medias (una entrada, un final): cada uno, lo suyo.
        if (antes && v - antes.u < 0.5) antes.seguido = true;
        sueltos.push({ u: v, seguido: false, acorde: a.nombre, linea: x.n, i: a.i });
      }
      // Una línea solo de acordes no gasta sílabas, pero el último también dura.
      u += x.silabas.length + (x.silabas.length || !x.acordes.length ? VERSO : 0.5);
      if (!x.silabas.length && sueltos.length) (sueltos.at(-1) as { seguido: boolean }).seguido = true;
    }
    u += ESTROFA;
  }
  if (!sueltos.length) return null;

  const compas = TRES.test(dato(texto, 'time') || dato(texto, 'ritmo')) ? 3 : 4;
  const largos = sueltos.map((s, k) => Math.max(0.5, (sueltos[k + 1]?.u ?? u) - s.u));
  const cantados = largos.filter((_, k) => !sueltos[k].seguido).sort((a, b) => a - b);
  const normal = (cantados[cantados.length >> 1] ?? 8) * SILABA;
  const escrito = Number.parseFloat(dato(texto, 'tempo'));
  // Un pulso cómodo en el que lo que suele durar un acorde sea un compás, medio o dos.
  const segundos = escrito >= 40 && escrito <= 240
    ? 60 / escrito
    : Math.min(0.72, Math.max(0.42, (compas === 3 ? [1, 3, 6, 12] : [1, 2, 4, 8, 16]).map((n) => normal / n).reduce((a, b) => (Math.abs(Math.log(b / 0.56)) < Math.abs(Math.log(a / 0.56)) ? b : a))));

  let en = 0;
  const golpes = sueltos.map((s, k): Golpe => {
    const ultimo = k === sueltos.length - 1;
    const suelto = compas === 3 ? 3 : sueltos.some((x) => x.linea === s.linea && !x.seguido) ? 2 : 4;
    let dura = s.seguido ? suelto : cuadrar(largos[k] * SILABA / segundos, en, compas);
    if (ultimo) dura = Math.max(dura, compas - (en % compas), 3);
    const g = { en, dura, acorde: s.acorde, linea: s.linea, i: s.i };
    en += dura;
    return g;
  });
  return { golpes, pulsos: en, compas, segundos };
}

/** Por dónde empezar: el primer acorde desde ese verso y esa letra. */
export function desdeAqui(g: Guion, linea: number, i = 0): number {
  const k = g.golpes.findIndex((x) => x.linea === linea && x.i >= i);
  return k >= 0 ? k : Math.max(0, g.golpes.findIndex((x) => x.linea > linea));
}

// ── La mano derecha ──

export interface Rasgueo {
  /** En pulsos, desde el principio. */
  en: number;
  golpe: number;
  que: 'todas' | 'bajo' | 'agudas';
  fuerza: number;
  haciaArriba?: boolean;
}

const COMPAS: Record<3 | 4, Omit<Rasgueo, 'golpe'>[]> = {
  4: [
    { en: 0, que: 'todas', fuerza: 0.85 }, { en: 1, que: 'agudas', fuerza: 0.5 }, { en: 1.5, que: 'agudas', fuerza: 0.3, haciaArriba: true },
    { en: 2, que: 'todas', fuerza: 0.62 }, { en: 3, que: 'agudas', fuerza: 0.5 }, { en: 3.5, que: 'agudas', fuerza: 0.3, haciaArriba: true },
  ],
  3: [{ en: 0, que: 'bajo', fuerza: 0.9 }, { en: 1, que: 'agudas', fuerza: 0.5 }, { en: 2, que: 'agudas', fuerza: 0.45 }],
};

export function rasgueos(g: Guion): Rasgueo[] {
  return g.golpes.flatMap((x, golpe) => {
    // Al cambiar de acorde, entero y con ganas: es lo que hay que oír.
    const out: Rasgueo[] = [{ en: x.en, golpe, que: 'todas', fuerza: 1 }];
    // El último se deja sonar.
    if (golpe === g.golpes.length - 1) return out;
    for (let c = Math.floor(x.en / g.compas) * g.compas; c < x.en + x.dura; c += g.compas) {
      for (const r of COMPAS[g.compas]) if (c + r.en > x.en + 0.1 && c + r.en < x.en + x.dura) out.push({ ...r, en: c + r.en, golpe });
    }
    return out;
  });
}

// ── Una cuerda ──

/**
 * Una cuerda pulsada (Karplus-Strong): un ruido corto que da vueltas y se va
 * apagando, antes lo agudo que lo grave, como en una guitarra de verdad.
 */
export function cuerda(midi: number, muestras: number, segundos = 2.8): Float32Array<ArrayBuffer> {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const total = Math.round(muestras * segundos);
  const out = new Float32Array(total);
  // La vuelta dura: las muestras guardadas + media (el promedio) + lo que ajusta la afinación.
  const vuelta = muestras / hz - 0.5;
  const n = Math.floor(vuelta - 0.1);
  const resto = vuelta - n;
  const afina = (1 - resto) / (1 + resto);
  const apaga = 10 ** (-3 / (hz * Math.max(1.6, 4.6 - (midi - 40) * 0.075)));

  const vaiven = new Float32Array(n);
  let azar = 9301 * (midi + 7) + 49297;
  let suave = 0;
  for (let i = 0; i < n; i++) {
    azar = (azar * 1103515245 + 12345) & 0x7fffffff;
    suave += 0.42 * ((azar / 0x3fffffff) - 1 - suave);
    vaiven[i] = suave;
  }
  // Se pulsa cerca de la boca, no en medio de la cuerda: eso le quita unos armónicos.
  const boca = Math.max(1, Math.round(n * 0.17));
  const pulsada = vaiven.map((x, i) => x - vaiven[(i - boca + n) % n]);
  const media = pulsada.reduce((a, b) => a + b, 0) / n;
  for (let i = 0; i < n; i++) vaiven[i] = pulsada[i] - media;

  let p = 0;
  let previa = 0;
  let entro = 0;
  let salio = 0;
  let pico = 0;
  for (let k = 0; k < total; k++) {
    const x = vaiven[p];
    out[k] = x;
    pico = Math.max(pico, Math.abs(x));
    const y = apaga * 0.5 * (x + previa);
    previa = x;
    const z = afina * y + entro - afina * salio;
    entro = y;
    salio = z;
    vaiven[p] = z;
    p = p + 1 === n ? 0 : p + 1;
  }
  // Todas igual de fuertes, y sin chasquido al acabar.
  const cola = Math.round(muestras * 0.08);
  for (let k = 0; k < total; k++) out[k] *= (0.8 / (pico || 1)) * Math.min(1, (total - k) / cola);
  return out;
}
