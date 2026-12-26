/** Las partes del editor: cómo se llaman, su dibujo y su color. */
import { CalendarHeart, History, Inbox, Library, MicVocal, Plus, Settings, Tags } from 'lucide-react';

export const SECCIONES = {
  canciones: { nombre: 'Canciones', Icono: Library, color: '#c8175d' },
  eventos: { nombre: 'Eventos', Icono: CalendarHeart, color: '#f78c1e' },
  coros: { nombre: 'Coros', Icono: MicVocal, color: '#b23fc4' },
  etiquetas: { nombre: 'Etiquetas', Icono: Tags, color: '#ffd21f' },
  traer: { nombre: 'Añadir', Icono: Plus, color: '#45b649' },
  buzon: { nombre: 'Buzón', Icono: Inbox, color: '#14aeb8' },
  publicaciones: { nombre: 'Publicaciones', Icono: History, color: '#2b7fe0' },
  ajustes: { nombre: 'Ajustes', Icono: Settings, color: '#5b4bd6' },
} as const;
export type Seccion = keyof typeof SECCIONES;
