/** Lo que se lleva a Añadir desde otro sitio: un correo del Buzón, o lo que se comparte o se abre con la app. */
export interface Entrega {
  texto: string;
  archivos: File[];
  /** Si es de un correo, para darlo por hecho cuando la canción esté dentro. */
  correo?: { uid: string; id: string };
}
let espera: Entrega | null = null;
export const dejar = (e: Entrega) => {
  espera = e;
  dispatchEvent(new Event('entrega'));
};
export function recoger(): Entrega | null {
  const e = espera;
  espera = null;
  return e;
}
