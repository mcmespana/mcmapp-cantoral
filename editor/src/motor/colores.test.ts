import { expect, test } from 'vitest';
import { vidrio } from './colores';

test('la vidriera va del azul al morado sin repetir color', () => {
  const v = Array.from({ length: 18 }, (_, i) => vidrio(i, 18));
  expect(v[0]!.tono).toBe(268);
  expect(v[17]!.tono).toBe(328);
  expect(new Set(v.map((x) => x.tono)).size).toBe(18);
  expect(v.every((x) => x.tono >= 0 && x.tono < 360 && x.claro > 0.4 && x.claro < 0.85)).toBe(true);
});

test('con una sola categoría, o con un número fuera de sitio, no se rompe', () => {
  expect(vidrio(0, 1)).toEqual({ tono: 268, claro: 0.44 });
  expect(vidrio(40, 18)).toEqual(vidrio(17, 18));
});
