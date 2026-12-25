/** Solo suena una cosa a la vez: al empezar la guitarra calla la grabación, y al revés. */
let callar: (() => void) | null = null;

export function tomarTurno(parar: () => void) {
  if (callar !== parar) callar?.();
  callar = parar;
}
export function dejarTurno(parar: () => void) {
  if (callar === parar) callar = null;
}

/** ¿Hay una grabación abierta al lado? Entonces el espacio es suyo. */
export const grabacion = { lista: false };
