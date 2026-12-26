import { expect, it } from 'vitest';
import { alternarNota, leerPapel, notaPuesta, notasUsadas, ponerMusico, ponerPapel } from './arreglos';
import { clasificar } from './cancion';
import { aplicar } from './util';

it('quién empieza, tiene solo o cierra', () => {
  expect(leerPapel('Intro: guitarra, violín y chelo')).toEqual({ papel: 'Intro', musicos: ['guitarra', 'violín', 'chelo'], resto: '' });
  expect(leerPapel('entra el coro').papel).toBe('');
  expect(ponerMusico('', 'trompeta')).toBe('Intro: trompeta');
  expect(ponerMusico('Solo: piano', 'saxo')).toBe('Solo: piano, saxo');
  expect(ponerMusico('Solo: piano', 'piano')).toBe('Solo:');
  expect(ponerPapel('Intro: piano', 'Outro')).toBe('Outro: piano');
  expect(ponerPapel('las chicas', 'Solo')).toBe('Solo: las chicas');
  expect(ponerPapel('Solo: piano', 'Solo')).toBe('piano');
});

it('un arreglo va pegado al verso; un comentario, encima de sus arreglos', () => {
  const pon = (t: string, i: number, que: 'arreglo' | 'comentario', v: string) => aplicar(t, alternarNota(t, i, que, v));
  const uno = pon('{title: A}\n\nLetra [C]uno\nLetra dos', 2, 'arreglo', ' Suave ');
  expect(uno).toBe('{title: A}\n\n{arr: Suave}\nLetra [C]uno\nLetra dos');
  const dos = pon(uno, 3, 'comentario', 'Intro');
  expect(dos).toBe('{title: A}\n\n{c: Intro}\n{arr: Suave}\nLetra [C]uno\nLetra dos');
  // Otra vez lo mismo en el mismo verso lo quita, aunque tenga algo en medio.
  expect(pon(dos, 4, 'comentario', 'intro')).toBe(uno);
  expect(pon(dos, 4, 'arreglo', 'Fuerte')).toContain('{arr: Suave}\n{arr: Fuerte}\nLetra [C]uno');
  // Un corchete de más rompería la línea.
  expect(pon('Letra', 0, 'arreglo', 'a}b\nc')).toBe('{arr: a b c}\nLetra');
});

it('la que ya tiene un verso', () => {
  const t = clasificar(['{c: Intro}', '{arr: Suave}', 'Letra', 'Otra']);
  expect(notaPuesta(t, 2, 'arreglo')).toBe(1);
  expect(notaPuesta(t, 2, 'comentario')).toBe(0);
  expect(notaPuesta(t, 3, 'arreglo')).toBeNull();
});

it('las que más se usan, sin repetir por mayúsculas y sin las que tienen botón', () => {
  const textos = ['{arr: Suave}\n{arr: suave}\n{arr: Fuerte}', '{arr: Fuerte}\n{arr: Suave}\n{arr: Solo: trompeta}\n{arr: Solo: trompeta}\n{arr: Una}', '{c: Intro}\n{comment: Intro}'];
  expect(notasUsadas(textos, 'arreglo')).toEqual(['Suave', 'Fuerte']);
  expect(notasUsadas(textos, 'comentario')).toEqual(['Intro']);
});
