/** Una playlist abierta, con un servidor de mentira que hace lo mismo que `scripts/admin/coros_editor.py`. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const loc = { hash: '' };
  Object.assign(globalThis, {
    window: globalThis, document: { documentElement: { dataset: {}, style: { setProperty: () => {} } }, querySelector: () => null },
    location: loc, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true, innerWidth: 1400,
    matchMedia: () => ({ matches: false, addEventListener: () => {} }), history: { replaceState: () => {} },
  });
});

const { almacen } = await import('./almacen');
const { laMesa, losCoros, mesaDe, NUEVA, traerCoros } = await import('./coros');
const { temaDe } = await import('./motor/repertorios');
type Lista = import('./motor/listas').Lista;

const servidor = {
  listas: {} as Record<string, Lista>, caido: false, pedidas: [] as string[],
  coros: { 'san-jose': { name: 'San José', playlists: {} as Record<string, unknown> } },
  /** Lo que tarda, para tocar cosas mientras se guarda. */
  mientras: null as null | (() => void),
  contesta(metodo: string, ruta: string, c: { lista: Lista; era?: number; coro?: string }): [number, unknown] {
    this.pedidas.push(`${metodo} ${ruta}`);
    if (this.caido) return [503, { error: 'No puedo.' }];
    this.mientras?.();
    this.mientras = null;
    if (metodo === 'GET') return [200, { coros: this.coros, listas: this.listas, sinCopiar: 0 }];
    const codigo = metodo === 'POST' ? '1234' : ruta.split('/').at(-1) as string;
    const antes = this.listas[codigo];
    if (metodo === 'PUT' && antes?.updatedAt !== c.era) return [409, { error: 'La han cambiado mientras tanto.', choque: true, lista: antes ?? null }];
    this.listas = { ...this.listas, [codigo]: { ...c.lista, updatedAt: (antes?.updatedAt ?? 100) + 1 } };
    return [200, { codigo, coros: {}, listas: { [codigo]: this.listas[codigo] } }];
  },
};
const cho = (t: string) => `{title: ${t}}\n{key: G}\n[G]${t}`;
almacen.actual = new Map(Object.entries({ 'songs/indice.json': JSON.stringify({ entrada: { categoryTitle: 'A. Entrada', order: 1 } }), ...Object.fromEntries(['uno', 'dos', 'tres'].map((t, i) => [`songs/A. Entrada/0${i + 1}.${t}.cho`, cho(t)])) }));
const [uno, dos, tres] = almacen.cat.filas.map(temaDe);
const lleva = (l: Lista) => l.songs?.map((s) => String(s.filename).split('.')[1]);
const deApp = (nombres: number[], updatedAt: number): Lista => ({ name: 'Misa', createdAt: 1, updatedAt, by: 'Marta', songs: nombres.map((n, order) => ({ filename: [uno, dos, tres][n].song?.split('/')[1] ? `0${n + 1}.${['uno', 'dos', 'tres'][n]}.cho` : '', transpose: 0, order })) });
const abre = async (codigo = '1111') => {
  const m = mesaDe(codigo);
  const suelta = m.coger();
  return { m, suelta };
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async (ruta: string, o: { method: string; body?: string }) => {
    const [status, j] = servidor.contesta(o.method, ruta.replace('/api/editor/coros', ''), JSON.parse(o.body ?? '{}'));
    const texto = JSON.stringify(j);
    return { ok: status < 400, status, json: async () => JSON.parse(texto) };
  });
  Object.assign(servidor, { listas: { 1111: deApp([0, 1], 10) }, caido: false, pedidas: [], mientras: null });
  await traerCoros();
});

afterEach(async () => { await vi.advanceTimersByTimeAsync(30_000); });

describe('la playlist abierta', () => {
  it('se guarda sola, de una vez, y se deshace', async () => {
    const { m, suelta } = await abre();
    m.poner({ nombre: 'M' }, true);
    m.poner({ nombre: 'Mi' }, true);
    m.poner({ items: [...m.items, tres] });
    expect(m.como).toBe('va');
    await vi.advanceTimersByTimeAsync(2000);
    expect(servidor.pedidas.filter((x) => x.startsWith('PUT'))).toHaveLength(1);
    expect(servidor.listas[1111]).toMatchObject({ name: 'Mi', by: 'Marta' });
    expect(lleva(servidor.listas[1111])).toEqual(['uno', 'dos', 'tres']);
    m.deshacer();
    m.deshacer();
    expect([m.nombre, m.items.length, m.puedeDeshacer]).toEqual(['Misa', 2, false]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(lleva(servidor.listas[1111])).toEqual(['uno', 'dos']);
    suelta();
  });

  it('lo que se toca mientras se guarda también se guarda, sin chocar consigo misma', async () => {
    const { m, suelta } = await abre();
    m.poner({ items: [tres] });
    servidor.mientras = () => m.poner({ items: [tres, uno] });
    await vi.advanceTimersByTimeAsync(4000);
    expect([m.como, lleva(servidor.listas[1111])]).toEqual(['si', ['tres', 'uno']]);
    suelta();
  });

  it('al salir se manda lo que quede', async () => {
    const { m, suelta } = await abre();
    m.poner({ items: [dos] });
    suelta();
    await vi.advanceTimersByTimeAsync(10);
    expect(lleva(servidor.listas[1111])).toEqual(['dos']);
  });

  it('vacía no pisa la del coro', async () => {
    const { m, suelta } = await abre();
    m.poner({ items: [] });
    await vi.advanceTimersByTimeAsync(3000);
    expect([m.como, lleva(servidor.listas[1111])]).toEqual(['vacia', ['uno', 'dos']]);
    suelta();
  });

  it('si la cambian a la vez se elige, y la que no se elige no se pierde', async () => {
    const { m, suelta } = await abre();
    m.poner({ items: [tres] });
    servidor.listas = { 1111: deApp([1, 0], 50) };
    await vi.advanceTimersByTimeAsync(2000);
    expect([m.como, m.suya?.updatedAt, lleva(servidor.listas[1111])]).toEqual(['choque', 50, ['dos', 'uno']]);
    m.elegir('suya');
    expect([m.como, m.items.map((i) => i.title)]).toEqual(['si', ['dos', 'uno']]);
    m.deshacer();
    await vi.advanceTimersByTimeAsync(2000);
    expect([m.como, lleva(servidor.listas[1111])]).toEqual(['si', ['tres']]);
    m.poner({ items: [uno] });
    servidor.listas = { 1111: deApp([1, 0], 90) };
    await vi.advanceTimersByTimeAsync(2000);
    m.elegir('mia');
    await vi.advanceTimersByTimeAsync(10);
    expect([m.como, lleva(servidor.listas[1111])]).toEqual(['si', ['uno']]);
    suelta();
  });

  it('sin tocar nada, lo que llega de una app entra sin preguntar', async () => {
    const { m, suelta } = await abre();
    servidor.listas = { 1111: deApp([2], 70) };
    await traerCoros();
    expect(m.items.map((i) => i.title)).toEqual(['tres']);
    m.poner({ items: [uno] });
    servidor.listas = { 1111: deApp([1], 80) };
    await traerCoros();
    expect(m.items.map((i) => i.title)).toEqual(['uno']);
    await vi.advanceTimersByTimeAsync(2000);
    m.elegir('suya');
    suelta();
  });

  it('si el servidor falla, sigue probando', async () => {
    const { m, suelta } = await abre();
    servidor.caido = true;
    m.poner({ items: [tres] });
    await vi.advanceTimersByTimeAsync(2000);
    expect(m.como).toBe('no');
    servidor.caido = false;
    await vi.advanceTimersByTimeAsync(9000);
    expect([m.como, lleva(servidor.listas[1111])]).toEqual(['si', ['tres']]);
    suelta();
  });

  it('una nueva nace con la primera canción, y con el nombre de su día si no tiene otro', async () => {
    const m = mesaDe(NUEVA, 'san-jose');
    const suelta = m.coger();
    m.ponerFecha(new Date(2026, 11, 27, 12).getTime());
    await vi.advanceTimersByTimeAsync(3000);
    expect(servidor.listas).not.toHaveProperty('1234');
    m.poner({ items: [uno] });
    servidor.mientras = () => m.poner({ items: [uno, dos] });
    await vi.advanceTimersByTimeAsync(5000);
    expect([m.codigo, m.como, servidor.listas[1234].name, lleva(servidor.listas[1234])]).toEqual(['1234', 'si', 'Domingo 27 de diciembre', ['uno', 'dos']]);
    expect(losCoros().listas).toHaveProperty('1234');
    location.hash = '#/playlist/1234';
    expect(laMesa()).toBe(m);
    suelta();
  });
});
