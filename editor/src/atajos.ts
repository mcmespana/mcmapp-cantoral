/** Los atajos del editor. Salen de aquí la ventanita que se tiene al lado al editar y la lista de Ajustes. */

/** Las teclas, una a una. Lo que va en minúscula («y», «a») no es una tecla: se lee entre ellas. */
export interface Atajo { teclas: string[]; hace: string }
export interface GrupoAtajos { nombre: string; filas: Atajo[] }

const g = (nombre: string, ...filas: [string, string][]): GrupoAtajos => ({ nombre, filas: filas.map(([t, hace]) => ({ teclas: t.split(' '), hace })) });

export const ATAJOS: GrupoAtajos[] = [
  g('Arreglos y comentarios',
    ['Alt A', 'Arreglo encima'],
    ['Alt C', 'Comentario encima'],
    ['Tab', 'Usar el propuesto'],
    ['Intro', 'Guardarlo']),
  g('Acordes',
    ['← → ↑ ↓', 'Ir de sílaba en sílaba'],
    ['Do a Si', 'Escribirlo (o C a B)'],
    ['1 a 9', 'Los de abajo'],
    ['Alt ← →', 'Llevarlo a otra sílaba'],
    ['Alt Mayús ← →', 'Llevarlo letra a letra'],
    ['(', 'Entre paréntesis'],
    ['Intro', 'Cambiarlo'],
    ['Supr', 'Quitarlo'],
    ['Espacio', 'Oírlo con guitarra']),
  g('Letra',
    ['Doble-clic', 'Escribir en el verso'],
    ['Tab', 'Pasar al siguiente'],
    ['Mayús Intro', 'Partirlo por el cursor'],
    ['Retroceso', 'Al principio, juntarlo']),
  g('Versos marcados',
    ['Mayús ↑ ↓', 'Marcar'],
    ['Ctrl A', 'Marcar todo'],
    ['Alt ↑ ↓', 'Subir o bajar'],
    ['Alt ← →', 'Correr sus acordes'],
    ['Ctrl D', 'Duplicar'],
    ['Ctrl C , X , V', 'Copiar, cortar, pegar'],
    ['Ctrl Intro', 'Línea en blanco'],
    ['Supr', 'Borrar']),
  g('En general',
    ['Ctrl Z', 'Deshacer'],
    ['Ctrl Mayús Z', 'Rehacer'],
    ['Ctrl S', 'Publicar'],
    ['Ctrl K', 'Buscar e ir'],
    ['Alt RePág , AvPág', 'Otra canción'],
    ['?', 'Ver o quitar esto']),
];

/** Los que no son de editar una canción: solo salen en Ajustes. */
export const ATAJOS_LISTAS = g('En las listas',
  ['↑ ↓', 'Ir de una a otra'],
  ['Intro', 'Abrirla'],
  ['X', 'Elegirla'],
  ['Mayús Clic', 'Elegir varias seguidas'],
  ['Alt ↑ ↓', 'Moverla en un repertorio']);

export const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform);
const DE_MAC: Record<string, string> = { Ctrl: '⌘', Alt: '⌥', Mayús: '⇧' };
export const tecla = (t: string) => (MAC ? DE_MAC[t] ?? t : t).replace('-', ' ');
export const esTecla = (t: string) => t !== ',' && !/^[a-záéíóú]+$/.test(t);
/** Para decirlo en un rótulo: «Alt+A». */
export const conTeclas = (...t: string[]) => t.map(tecla).join(MAC ? '' : '+');
