import { expect, test } from 'vitest';
import { escuchable } from './enlaces';
import { notasDe } from './sonido';
const clases = (a, c = 0) => [...new Set(notasDe(a, c).map((n) => n % 12))].sort((x, y) => x - y);
test('las notas de cada acorde', () => {
    expect(clases('C')).toEqual([0, 4, 7]);
    expect(clases('Am')).toEqual([0, 4, 9]);
    expect(clases('G7')).toEqual([2, 5, 7, 11]);
    expect(clases('Cmaj7')).toEqual([0, 4, 7, 11]);
    expect(clases('Dsus4')).toEqual([2, 7, 9]);
    expect(clases('Dsus2')).toEqual([2, 4, 9]);
    expect(clases('Bdim')).toEqual([2, 5, 11]);
    expect(clases('Cadd9')).toEqual([0, 2, 4, 7]);
    expect(clases('F#m7')).toEqual([1, 4, 6, 9]);
    expect(clases('A5')).toEqual([4, 9]);
});
test('el bajo va abajo y la cejilla sube todo', () => {
    expect(notasDe('G/B')[0] % 12).toBe(11);
    expect(clases('C', 2)).toEqual(clases('D'));
});
test('lo que no es un acorde no suena', () => {
    expect(notasDe('*palmas')).toEqual([]);
    expect(notasDe('')).toEqual([]);
});
test('YouTube y los audios se pueden frenar; Drive y Spotify, no', () => {
    const e = (url) => escuchable({ tipo: 'audio', nombre: '', url });
    expect(e('https://www.youtube.com/embed/abcdefghijk?start=26')).toEqual({ tipo: 'youtube', id: 'abcdefghijk', desde: 26 });
    expect(e('https://ejemplo.org/a.mp3')).toEqual({ tipo: 'audio', url: 'https://ejemplo.org/a.mp3' });
    expect(e('https://drive.google.com/file/d/abc123/view')).toBeNull();
    expect(e('https://open.spotify.com/track/abc123')).toBeNull();
});
