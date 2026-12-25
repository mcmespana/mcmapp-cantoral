import type { Cambio } from './linea';

/** Aplica cambios (todos referidos al texto de partida, como en CodeMirror). */
export function aplicar(texto: string, cambios: Cambio[]): string {
  let out = '';
  let at = 0;
  for (const c of [...cambios].sort((a, b) => a.from - b.from || a.to - b.to)) {
    out += texto.slice(at, c.from) + c.insert;
    at = c.to;
  }
  return out + texto.slice(at);
}
