/** La copia para abrir sin conexión, y lo que llega compartido desde el móvil. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Almacen, type Novedades } from './almacen';

const A = 'songs/A. Entrada/';
const uno = '{title: Uno}\n\nHola uno\nHola dos\nHola tres\n';
const todo = (): Novedades => ({
  foto: '7', rev: 3, propuestas: ['p1'], hay: [`${A}02.dos.cho`, `+${A}04.nueva.cho`, `${A}03.tres.cho`],
  archivos: { 'songs/indice.json': '{"entrada":{"categoryTitle":"A. Entrada","order":1}}', 'songs/tags.json': '{}', [`${A}01.uno.cho`]: uno, [`${A}02.dos.cho`]: 'dos', [`${A}03.tres.cho`]: 'tres' },
  borradores: [
    { clave: `${A}02.dos.cho`, path: `${A}05.dos.cho`, de: `${A}02.dos.cho`, igual: true, quienes: [{ id: 'ana', nombre: 'Ana' }] },
    { clave: `+${A}04.nueva.cho`, path: `${A}04.nueva.cho`, de: null, antes: null, texto: 'nueva', quienes: [] },
    { clave: `${A}03.tres.cho`, path: `${A}03.tres.cho`, de: null, texto: null, quienes: [] },
  ],
});
const abrir = (n: Novedades) => {
  const a = new Almacen();
  a.comparte = true;
  a.recibir(n, true);
  return a;
};

beforeEach(() => {
  vi.useFakeTimers();
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('abrir con la copia deja lo mismo que abrir con el servidor', () => {
  const a = abrir(todo());
  // Pasa por IndexedDB, que clona.
  const b = abrir(structuredClone(a.retrato()));
  expect(b.desde).toEqual({ foto: '7', rev: 3 });
  expect([...b.actual].sort()).toEqual([...a.actual].sort());
  expect([...b.publicado].sort()).toEqual([...a.publicado].sort());
  expect(b.pendientes()).toEqual(a.pendientes());
  expect(b.pendientes()).toHaveLength(3);
  expect([...b.propuestas]).toEqual(['p1']);
});

it('lo escrito sin conexión se junta con lo que otra persona hizo mientras', () => {
  const b = abrir(structuredClone(abrir(todo()).retrato()));
  b.escribir(`${A}01.uno.cho`, uno.replace('Hola uno', 'Hola UNO'));
  const r = b.recibir({ foto: '8', rev: 3, archivos: { [`${A}01.uno.cho`]: uno.replace('Hola tres', 'Hola TRES') }, borradores: [], hay: todo().hay });
  expect(r?.choques.size).toBe(0);
  expect(b.leer(`${A}01.uno.cho`)).toBe(uno.replace('Hola uno', 'Hola UNO').replace('Hola tres', 'Hola TRES'));
});

it('de lo compartido se queda con el enlace o con la letra', async () => {
  const oye = { addEventListener: () => {}, matches: false };
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('window', { addEventListener: () => {} });
  vi.stubGlobal('matchMedia', () => oye);
  vi.stubGlobal('document', { querySelector: () => null });
  vi.stubGlobal('location', { hash: '', search: '' });
  const { textoCompartido: t } = await import('./instalada');
  expect(t({ titulo: 'Un vídeo', enlace: 'https://a.es/x' })).toBe('https://a.es/x');
  expect(t({ texto: 'Mira esta\nhttps://a.es/x' })).toBe('https://a.es/x');
  expect(t({ titulo: 'Alegre la mañana', texto: 'uno\ndos\ntres\ncuatro\nhttps://a.es/x' })).toBe('Alegre la mañana\n\nuno\ndos\ntres\ncuatro\nhttps://a.es/x');
  expect(t({ titulo: 'Uno', texto: 'Uno\nletra' })).toBe('Uno\nletra');
  expect(t({})).toBe('');
});
