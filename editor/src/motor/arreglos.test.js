import { expect, it } from 'vitest';
import { leerPapel, ponerMusico, ponerPapel } from './arreglos';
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
