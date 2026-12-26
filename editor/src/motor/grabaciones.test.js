import { describe, expect, it } from 'vitest';
import semilla from '../grabaciones.json';
import { dato, leerDatos } from './cancion';
import { leerCatalogo } from './catalogo';
import { aporta, conGrabacion, enYoutube, letraDe, motivo, ponerGrabaciones, sinDuda, sinGrabacion, soloLetra } from './grabaciones';
const T = '{title: Cascada}\n{key: G}\n\n{start_of_verse}\n[G]Como una cas[C]cada\n<b>cae</b> sobre mí\n{end_of_verse}\n\n{c: Final}\n[D]Hoy\n';
const v = { id: 'abcdefghijk', titulo: 'Cascada // Vídeo oficial', canal: 'Marcela Gandara Oficial', segura: true };
const letras = [{ artista: 'Coro de Allí', titulo: 'Cascada', segundos: 300, parecido: 0.9 }, { artista: 'Marcela Gándara', titulo: 'Cascada', segundos: 223, parecido: 0.95 }];
describe('grabaciones', () => {
    it('la letra sola, por estrofas', () => {
        expect(soloLetra(T)).toBe('Como una cascada\ncae sobre mí\n\nHoy');
    });
    it('sabe quién la canta en ese vídeo', () => {
        expect(letraDe(v, letras)?.artista).toBe('Marcela Gándara');
        expect(letraDe({ ...v, canal: 'MarcelaGandaraVEVO' }, letras)?.artista).toBe('Marcela Gándara');
        expect(letraDe({ ...v, canal: 'Otra gente' }, letras)).toBeUndefined();
        expect(motivo(v, letras)).toBe('Tiene esta misma letra y es de su canal');
        expect(motivo(v, [])).toBe('Es de su canal');
        expect(motivo({ ...v, canal: 'Marcela Gandara - Topic' }, letras)).toBe('Tiene esta misma letra y es la del disco');
        expect(motivo({ ...v, segura: undefined }, [])).toBe('');
    });
    it('si le han cambiado la letra, hay que oírla', () => {
        const f = (carpeta, t) => leerCatalogo(new Map([
            ['songs/indice.json', JSON.stringify({ entrada: { categoryTitle: 'A. Entrada', order: 1 }, navidad: { categoryTitle: 'N. Navidad', order: 2 } })], [`songs/${carpeta}/01.uno.cho`, t]
        ])).filas[0];
        const h = { videos: [v], letras: [] };
        expect(sinDuda(f('A. Entrada', T), h)).toBe(true);
        expect(sinDuda(f('A. Entrada', T), { ...h, videos: [{ ...v, segura: undefined }] })).toBe(false);
        expect(sinDuda(f('A. Entrada', T.replace('{key', '{tag: melodias-conocidas}\n{key')), h)).toBe(false);
        expect(sinDuda(f('N. Navidad', T), h)).toBe(false);
        expect(sinDuda(f('N. Navidad', T), { ...h, letras })).toBe(true);
    });
    it('al aceptarla pone vídeo, autor y duración, y nada más', () => {
        const t = conGrabacion(T, v, letras);
        expect(leerDatos(t)).toEqual({ title: ['Cascada'], key: ['G'], video: ['https://www.youtube.com/embed/abcdefghijk'], artist: ['Marcela Gándara'], duration: ['3:43'] });
        expect(soloLetra(t)).toBe(soloLetra(T));
    });
    it('no pisa lo que ya diga la canción', () => {
        const t = T.replace('{key: G}', '{composer: Alguien}\n{duration: 2:10}');
        expect(aporta(t, v, letras)).toEqual({});
        expect(dato(conGrabacion(t, v, letras), 'duration')).toBe('2:10');
    });
    it('sin saber de quién es, la duración la da el propio vídeo, y un disco entero no vale', () => {
        expect(aporta(T, v, [], 185.4)).toEqual({ duration: '3:05' });
        expect(aporta(T, { ...v, segundos: 200 }, [], 185)).toEqual({ duration: '3:20' });
        expect(aporta(T, v, [], 3600)).toEqual({});
    });
    it('varias a la vez, en un solo cambio', () => {
        const cat = leerCatalogo(new Map([['songs/indice.json', JSON.stringify({ entrada: { categoryTitle: 'A. Entrada', order: 1 } })], ['songs/A. Entrada/01.uno.cho', T], ['songs/A. Entrada/02.dos.cho', T.replace('Cascada', 'Dos')]]));
        expect(cat.filas.every(sinGrabacion)).toBe(true);
        const l = ponerGrabaciones(cat, cat.filas.map((f) => ({ path: f.path, video: v, letras: [] })));
        expect([l.titulo, l.pon.size]).toEqual(['2 canciones ya tienen vídeo', 2]);
        expect(ponerGrabaciones(cat, [{ path: 'songs/A. Entrada/02.dos.cho', video: v, letras }]).titulo).toBe('«Dos» ya tiene vídeo');
    });
    it('la búsqueda a mano ya va escrita', () => {
        expect(decodeURIComponent(enYoutube(T, 'Cascada (Otra)', letras))).toMatch(/=Cascada Coro de Allí$/);
    });
    it('las que ya vienen buscadas están bien', () => {
        for (const [s, h] of Object.entries(semilla)) {
            expect(h.videos.length, s).toBeGreaterThan(0);
            for (const x of h.videos)
                expect(x.id, s).toMatch(/^[\w-]{11}$/);
        }
    });
});
