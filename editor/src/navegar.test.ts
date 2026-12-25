import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const loc = { hash: '' };
  Object.assign(globalThis, {
    window: globalThis, document: { documentElement: { dataset: {}, style: { setProperty: () => {} } }, querySelector: () => null },
    location: loc, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true, innerWidth: 1400,
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    history: { replaceState: (_: unknown, __: string, u: string) => { loc.hash = u; }, pushState: (_: unknown, __: string, u: string) => { loc.hash = u; } },
  });
});

const { almacen } = await import('./almacen');
const { abrirDeFuera } = await import('./navegar');
const { empieza } = await import('./motor/filtrar');

const poner = (m: Record<string, string>) => {
  almacen.actual = new Map(Object.entries({ 'songs/indice.json': JSON.stringify({ entrada: { categoryTitle: 'A. Entrada', order: 1 }, salida: { categoryTitle: 'B. Salida', order: 2 } }), ...m }));
};

describe('el enlace de las apps', () => {
  beforeEach(() => {
    location.hash = '';
    poner({ 'songs/A. Entrada/03.ven.cho': '{title: Ven}\n[G]Ven', 'songs/B. Salida/01.ven.cho': '{title: Ven}\n[G]Ven' });
  });
  const va = (r: string) => { abrirDeFuera(r); return decodeURIComponent(location.hash); };
  it('la encuentra aunque haya cambiado de número o de categoría', () => {
    expect(va('entrada/03.ven.cho')).toBe('#/cancion/A. Entrada/03.ven.cho');
    expect(va('salida/09.ven.cho')).toBe('#/cancion/B. Salida/01.ven.cho');
    expect(va('comunion/02.ven.cho')).toBe('#/cancion/A. Entrada/03.ven.cho');
  });
  it('si ya no está, va al catálogo', () => {
    expect(va('entrada/01.otra.cho')).toBe('#/canciones');
    expect(va('')).toBe('#/canciones');
  });
});

it('cómo empieza una canción', () => {
  expect(empieza('{title: X}\n# nota\n{sot}\ne|--3--|\n{eot}\n[G]  [C]\n{soc}\n[G]Ven a cele[C]brar  <i>hoy</i>\nmás')).toBe('Ven a celebrar hoy');
  expect(empieza('{title: X}')).toBe('');
});
