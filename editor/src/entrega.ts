/** Lo que se lleva del Buzón a Añadir: el texto y los archivos de un correo. */
export interface Entrega {
  texto: string;
  archivos: File[];
  /** Para darlo por hecho cuando la canción esté dentro. */
  correo: { uid: string; id: string };
}
let espera: Entrega | null = null;
export const dejar = (e: Entrega) => {
  espera = e;
};
export function recoger(): Entrega | null {
  const e = espera;
  espera = null;
  return e;
}
