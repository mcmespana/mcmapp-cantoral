/** En qué tiempo litúrgico cae un día, y su color. El calendario es el de España. */

export type Color = 'blanco' | 'verde' | 'morado' | 'rojo';
export interface Tiempo { nombre: string; color: Color }

const DIA = 86_400_000;
const utc = (a: number, m: number, d: number) => Date.UTC(a, m - 1, d);

/** Domingo de Pascua (algoritmo gregoriano anónimo). */
export function pascua(a: number): number {
  const b = a % 19;
  const c = Math.floor(a / 100);
  const d = a % 100;
  const h = (19 * b + c - Math.floor(c / 4) - Math.floor((c - Math.floor((c + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (c % 4) + 2 * Math.floor(d / 4) - h - (d % 4)) % 7;
  const m = Math.floor((b + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return utc(a, Math.floor(n / 31), (n % 31) + 1);
}

export function tiempoLiturgico(fecha: Date): Tiempo {
  const a = fecha.getFullYear();
  const hoy = utc(a, fecha.getMonth() + 1, fecha.getDate());
  const navidad = utc(a, 12, 25);
  // El Bautismo del Señor es el domingo después de Reyes.
  const reyes = utc(a, 1, 6);
  const bautismo = reyes + (7 - new Date(reyes).getUTCDay()) * DIA;
  if (hoy >= navidad || hoy <= bautismo) return { nombre: 'Navidad', color: 'blanco' };
  const adviento = navidad - ((new Date(navidad).getUTCDay() || 7) + 21) * DIA;
  if (hoy >= adviento) return { nombre: 'Adviento', color: 'morado' };
  const p = Math.round((hoy - pascua(a)) / DIA);
  if (p === -7) return { nombre: 'Domingo de Ramos', color: 'rojo' };
  if (p === -3) return { nombre: 'Jueves Santo', color: 'blanco' };
  if (p === -2) return { nombre: 'Viernes Santo', color: 'rojo' };
  if (p > -7 && p < 0) return { nombre: 'Semana Santa', color: 'morado' };
  if (p >= -46 && p < 0) return { nombre: 'Cuaresma', color: 'morado' };
  if (p === 49) return { nombre: 'Pentecostés', color: 'rojo' };
  if (p >= 0 && p < 49) return { nombre: 'Pascua', color: 'blanco' };
  return { nombre: 'Tiempo ordinario', color: 'verde' };
}
