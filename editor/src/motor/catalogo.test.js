import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { almacen } from '../almacen';
import { abrirHueco, alFinal, borrarEtiqueta, colocar, compactar, crear, etiquetar, etiquetas, fundirEtiquetas, leerCatalogo, moverACategoria, numerar, numeroFinal, numeroLibre, ponerEstado, ponerSub, SIN_RESERVAS, sugerirTags, tambienEn, } from './catalogo';
import { filtrar, SIN_FILTRO } from './filtrar';
import { letraDeWord } from './fuentes';
import { parecido } from './titulos';
const cancion = (t, mas = '') => `{title: ${t}}\n{key: G}\n${mas}\n[G]Hola\n`;
const INDICE = JSON.stringify({
    entrada: { categoryTitle: 'A. Canciones Entrada 🎉', order: 1 },
    navidad: { categoryTitle: 'N. Navidad 🎄', order: 2, subcategories: { clasicos: { title: 'Clásicos', order: 1 }, otras: { title: 'Otras', order: 2 } } },
});
const mini = () => ({
    'songs/indice.json': INDICE,
    'songs/tags.json': '{"maria": {"label": "María"}, "vieja": {"label": "Vieja"}}',
    'songs/A. Entrada/01.uno.cho': cancion('Uno', '{tag: maria}\n'),
    'songs/A. Entrada/02.dos.cho': cancion('Dos', '{tag: vieja}\n{tag: maria}\n'),
    'songs/A. Entrada/03. Tres Raro.cho': cancion('Tres'),
    'songs/A. Entrada/05.cinco.cho': cancion('Cinco'),
    'songs/N. Navidad/00.himno.cho': cancion('Himno'),
    'songs/N. Navidad/04.noche.cho': cancion('Noche', '{x_mcm_subcategoria: clasicos}\n'),
});
const A = 'songs/A. Entrada/';
const numeros = () => almacen.cat.de('A').map((f) => `${f.numero}:${f.titulo}`).join(' ');
const haz = (l) => almacen.aplicar(l);
describe('cambios de ficheros', () => {
    beforeEach(() => {
        almacen.cargado = false;
        almacen.cargar(mini());
    });
    it('lee categorías y filas', () => {
        expect(almacen.cat.categorias.map((c) => c.nombre)).toEqual(['Canciones Entrada', 'Navidad']);
        expect(numeros()).toBe('1:Uno 2:Dos 3:Tres 5:Cinco');
        expect(almacen.cat.porPath.get(`${A}03. Tres Raro.cho`)?.ref).toBe('entrada/tres_raro');
    });
    it('dar un número ocupado los intercambia, y conserva el nombre', () => {
        haz(numerar(almacen.cat, `${A}03. Tres Raro.cho`, 1));
        expect(numeros()).toBe('1:Tres 2:Dos 3:Uno 5:Cinco');
        expect(almacen.leer(`${A}01. Tres Raro.cho`)).not.toBeNull();
        expect(almacen.pendientes().map((p) => [p.tipo, p.de])).toEqual([['movida', `${A}03. Tres Raro.cho`], ['movida', `${A}01.uno.cho`]]);
        almacen.deshacer();
        expect(almacen.pendientes()).toEqual([]);
    });
    it('una nueva en el sitio de otra sale como nueva, y una borrada cuyo sitio ocupa otra, como borrada', () => {
        haz(colocar(almacen.cat, `${A}01.uno.cho`, 2));
        haz({ titulo: 'x', mueve: [], pon: new Map([[`${A}01.uno.cho`, cancion('Otra')]]) });
        expect(almacen.pendientes().map((p) => `${p.tipo} ${p.path.slice(A.length)}`)).toEqual(['nueva 01.uno.cho', 'movida 01.dos.cho', 'movida 02.uno.cho'].sort((a, b) => a.split(' ')[1].localeCompare(b.split(' ')[1], 'es', { numeric: true })));
        almacen.cargado = false;
        almacen.cargar(mini());
        haz({ titulo: 'y', mueve: [[`${A}05.cinco.cho`, `${A}01.uno.cho`]], pon: new Map([[`${A}05.cinco.cho`, null], [`${A}01.uno.cho`, cancion('Cinco')]]) });
        expect(almacen.pendientes().map((p) => p.tipo).sort()).toEqual(['borrada', 'movida']);
    });
    it('colocar corre las de en medio y aprovecha los huecos', () => {
        haz(colocar(almacen.cat, `${A}03. Tres Raro.cho`, 1));
        expect(numeros()).toBe('1:Tres 2:Uno 3:Dos 5:Cinco');
        haz(colocar(almacen.cat, `${A}01. Tres Raro.cho`, 3));
        expect(numeros()).toBe('1:Uno 2:Dos 3:Tres 5:Cinco');
        haz(colocar(almacen.cat, `${A}05.cinco.cho`, 2));
        expect(numeros()).toBe('1:Uno 2:Cinco 3:Dos 4:Tres');
        haz(compactar(almacen.cat, 'A'));
        expect(numeros()).toBe('1:Uno 2:Cinco 3:Dos 4:Tres');
    });
    it('propone número: hueco sin dueño, y en Navidad el final', () => {
        const r = new Map([['A', new Map([[4, 'Una del Word']])]]);
        expect(numeroLibre(almacen.cat, 'A', SIN_RESERVAS)).toBe(4);
        expect(numeroLibre(almacen.cat, 'A', r)).toBe(6);
        expect(numeroLibre(almacen.cat, 'A', r, 4)).toBe(4);
        expect(numeroFinal(almacen.cat, 'A', r)).toBe(6);
        expect(numeroLibre(almacen.cat, 'N', SIN_RESERVAS)).toBe(19);
        expect(numeroLibre(almacen.cat, 'N', SIN_RESERVAS, null, new Set([19]))).toBe(20);
    });
    it('mover a otra categoría en bloque reparte números y limpia lo que sobra', () => {
        haz(moverACategoria(almacen.cat, ['songs/N. Navidad/04.noche.cho', 'songs/N. Navidad/00.himno.cho'], 'A', SIN_RESERVAS));
        expect(numeros()).toBe('1:Uno 2:Dos 3:Tres 4:Noche 5:Cinco 6:Himno');
        expect(almacen.leer(`${A}04.noche.cho`)).not.toContain('subcategoria');
    });
    it('estado, tipo y «también en»', () => {
        const p = `${A}01.uno.cho`;
        haz(ponerEstado(almacen.cat, [p], 'revisar'));
        expect(almacen.cat.porPath.get(p)?.estado).toBe('revisar');
        haz(ponerEstado(almacen.cat, [p], 'acordes'));
        expect(almacen.cat.porPath.get(p)?.estado).toBe('acordes');
        haz(ponerEstado(almacen.cat, [p], ''));
        haz(tambienEn(almacen.cat, [p], 'navidad', 'otras'));
        expect(almacen.cat.porPath.get(p)?.tambien).toEqual([{ categoria: 'navidad', sub: 'otras' }]);
        haz(ponerSub(almacen.cat, [p, 'songs/N. Navidad/00.himno.cho'], 'clasicos'));
        expect(almacen.leer(p)).toContain('{x_mcm_tambien_en: navidad/clasicos}');
        expect(almacen.leer('songs/N. Navidad/00.himno.cho')).toContain('{x_mcm_subcategoria: clasicos}');
        haz(tambienEn(almacen.cat, [p], 'navidad', null));
        expect(almacen.pendientes().map((x) => x.path)).toEqual(['songs/N. Navidad/00.himno.cho']);
    });
    it('etiquetas: poner, quitar, fundir y borrar', () => {
        haz(etiquetar(almacen.cat, [`${A}01.uno.cho`, `${A}03. Tres Raro.cho`], ['bodas'], ['maria']));
        expect(etiquetas(almacen.cat).map((e) => [e.slug, e.canciones.length])).toEqual([['bodas', 2], ['maria', 1], ['vieja', 1]]);
        haz(fundirEtiquetas(almacen.cat, ['vieja'], 'maria'));
        expect(almacen.cat.porPath.get(`${A}02.dos.cho`)?.tags).toEqual(['maria']);
        expect(etiquetas(almacen.cat).find((e) => e.slug === 'maria')?.alias).toEqual(['vieja']);
        haz(borrarEtiqueta(almacen.cat, 'maria', true));
        expect(almacen.cat.filas.some((f) => f.tags.includes('maria'))).toBe(false);
        for (let i = 0; i < 3; i++)
            almacen.deshacer();
        expect(almacen.pendientes()).toEqual([]);
    });
    it('crear no pisa a nadie', () => {
        const l = crear(almacen.cat, [{ letra: 'A', numero: 4, texto: cancion('Uno'), estado: 'revisar' }, { letra: 'A', numero: 4, texto: cancion('Uno') }]);
        haz(l);
        expect(l.paths).toEqual([`${A}04.uno.cho`, `${A}04.uno_2.cho`]);
        expect(almacen.cat.porPath.get(l.paths[0])?.estado).toBe('revisar');
    });
    it('deshacer un cambio de número no pierde lo escrito después', () => {
        haz(numerar(almacen.cat, `${A}01.uno.cho`, 9));
        almacen.escribir(`${A}09.uno.cho`, cancion('Uno', '{capo: 2}\n'));
        almacen.deshacer();
        expect(almacen.leer(`${A}01.uno.cho`)).toContain('capo');
        haz(ponerEstado(almacen.cat, [`${A}02.dos.cho`], 'revisar'));
        almacen.escribir(`${A}02.dos.cho`, 'otra cosa');
        expect(almacen.deshacer()).toContain('No puedo');
        expect(almacen.leer(`${A}02.dos.cho`)).toBe('otra cosa');
    });
    it('al volver a cargar, lo pendiente sigue y lo que choca se marca', () => {
        haz(numerar(almacen.cat, `${A}01.uno.cho`, 9));
        almacen.escribir(`${A}02.dos.cho`, cancion('Dos y medio'));
        almacen.escribir(`${A}05.cinco.cho`, cancion('Cinco y medio'));
        almacen.cargar({ ...mini(), [`${A}02.dos.cho`]: cancion('Dos del servidor'), [`${A}05.cinco.cho`]: cancion('Cinco y medio') });
        expect(almacen.pendientes().map((p) => [p.tipo, !!p.choque, p.path.slice(A.length)])).toEqual([['cambiada', true, '02.dos.cho'], ['movida', false, '09.uno.cho']]);
    });
    it('decidir un choque, y lo abierto sigue a la que otra persona mueve', () => {
        const mueve = [];
        almacen.alMover = (m) => mueve.push(...m);
        almacen.escribir(`${A}02.dos.cho`, cancion('Dos mía'));
        const { [`${A}01.uno.cho`]: uno, ...resto } = mini();
        almacen.cargar({ ...resto, [`${A}07.uno.cho`]: uno, [`${A}02.dos.cho`]: cancion('Dos suya') });
        almacen.alMover = () => { };
        expect(mueve).toEqual([[`${A}01.uno.cho`, `${A}07.uno.cho`]]);
        almacen.decidir(`${A}02.dos.cho`, 0, 'suyo');
        expect(almacen.pendientes()).toEqual([]);
    });
    it('aceptar una propuesta la junta con lo mío, y se deshace entera', () => {
        const [p1, p2] = [`${A}01.uno.cho`, `${A}02.dos.cho`];
        const [uno, dos] = [almacen.leer(p1), almacen.leer(p2)];
        haz(numerar(almacen.cat, p1, 9));
        almacen.escribir(`${A}09.uno.cho`, `${uno}\nmía\n`);
        const n = almacen.incorporar('p1', 'De Leo', [
            { path: p1, antes: uno, despues: uno.replace('{title: Uno}', '{title: Uno de Leo}') },
            { path: `${A}08.dos.cho`, de: p2, antes: dos, despues: dos },
            { path: `${A}06.nueva.cho`, antes: null, despues: cancion('Nueva') },
        ]);
        expect(n).toBe(0);
        expect(almacen.leer(`${A}09.uno.cho`)).toBe(`${uno.replace('{title: Uno}', '{title: Uno de Leo}')}\nmía\n`);
        expect(almacen.pendientes().map((p) => [p.tipo, p.path.slice(A.length)])).toEqual([['nueva', '06.nueva.cho'], ['movida', '08.dos.cho'], ['movida', '09.uno.cho']]);
        expect([...almacen.propuestas]).toEqual(['p1']);
        almacen.deshacer();
        expect(almacen.pendientes().map((p) => p.path.slice(A.length))).toEqual(['09.uno.cho']);
        expect(almacen.propuestas.size).toBe(0);
    });
    it('publicar junta lo que otra persona ha publicado y vuelve a probar', async () => {
        const [p1, p2] = [`${A}01.uno.cho`, `${A}02.dos.cho`];
        const uno = almacen.leer(p1);
        almacen.escribir(p1, `${uno}\nmía\n`);
        const suyo = { ...mini(), [p1]: uno.replace('Uno', 'Uno suyo'), [p2]: cancion('Dos suya') };
        const pedidos = [];
        vi.stubGlobal('fetch', async (_r, o) => {
            pedidos.push(JSON.parse(o.body));
            return pedidos.length === 1 ? Response.json({ error: 'x', foto: 'f2', archivos: suyo }, { status: 409 }) : Response.json({ foto: 'f3', archivos: null, subido: true });
        });
        await almacen.publicar('x');
        vi.unstubAllGlobals();
        expect(pedidos[1]).toMatchObject({ foto: 'f2', cambios: [{ path: p1, antes: suyo[p1], texto: `${suyo[p1]}\nmía\n` }] });
        expect([almacen.pendientes(), almacen.foto, almacen.leer(p2)]).toEqual([[], 'f3', cancion('Dos suya')]);
    });
});
describe('con el cantoral de verdad', () => {
    const songs = join(__dirname, '..', '..', '..', 'songs');
    const archivos = new Map();
    for (const d of readdirSync(songs, { withFileTypes: true })) {
        if (d.name === 'indice.json' || d.name === 'tags.json')
            archivos.set(`songs/${d.name}`, readFileSync(join(songs, d.name), 'utf8'));
        if (d.isDirectory())
            for (const f of readdirSync(join(songs, d.name)))
                if (f.endsWith('.cho'))
                    archivos.set(`songs/${d.name}/${f}`, readFileSync(join(songs, d.name, f), 'utf8'));
    }
    const cat = leerCatalogo(archivos);
    it('están todas, con título y categoría', () => {
        expect(cat.filas.length).toBe([...archivos.keys()].filter((k) => k.endsWith('.cho')).length);
        expect(cat.filas.every((f) => f.titulo && f.categoria.clave)).toBe(true);
        expect([...archivos.values()].some((t) => t.includes('\r'))).toBe(false);
    });
    it('quitar y poner el estado deja el archivo igual', () => {
        for (const f of cat.filas.filter((x) => x.estado === '')) {
            const l = ponerEstado(cat, [f.path], 'revisar');
            const c2 = leerCatalogo(new Map([...archivos, [f.path, l.pon.get(f.path)]]));
            expect(ponerEstado(c2, [f.path], '').pon.get(f.path)).toBe(f.texto);
        }
    }, 60000);
});
it('parecido es el de difflib', () => {
    expect(parecido('ande la marimorena', 'ande ande la marimorena')).toBeCloseTo(0.878, 3);
    expect(parecido('abcd', 'bcde')).toBe(0.75);
});
it('las secciones del Word van a su categoría de hoy, aunque la letra sea otra', () => {
    const songs = join(__dirname, '../../../songs');
    const c = leerCatalogo(new Map([
        ['songs/indice.json', readFileSync(join(songs, 'indice.json'), 'utf8')],
        ...readdirSync(songs, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => [`songs/${d.name}/01.x.cho`, cancion('X')]),
    ]));
    const de = (letra, seccion) => letraDeWord(c, { letra, seccion });
    expect(['A. Cantos de Entrada', 'B. Piedad y Gloria', 'F. Santos', 'J. Salidas', 'L. Alianza', 'M. Acción de Gracias', 'N. Pascua', 'N+1. Estribillos Cortos'].map((s) => de(s.split('.')[0], s)).join(' ')).toBe('A B F J M L O Y');
});
describe('lo que ya hacía el editor viejo', () => {
    beforeEach(() => {
        almacen.cargado = false;
        almacen.cargar(mini());
    });
    it('deja un hueco delante de una y las que van seguidas corren', () => {
        haz(abrirHueco(almacen.cat, 'A', 2));
        expect(numeros()).toBe('1:Uno 3:Dos 4:Tres 5:Cinco');
    });
    it('pasa varias al final, una detrás de otra, y en Navidad después del 18', () => {
        haz(alFinal(almacen.cat, [`${A}01.uno.cho`, `${A}02.dos.cho`, 'songs/N. Navidad/04.noche.cho'], SIN_RESERVAS));
        expect(numeros()).toBe('3:Tres 5:Cinco 6:Uno 7:Dos');
        expect(almacen.cat.de('N').map((f) => f.numero)).toEqual([0, 19]);
    });
    it('ordena del revés y por número en todas las categorías a la vez', () => {
        const salen = (x) => filtrar(almacen.cat, { ...SIN_FILTRO, ...x }, { alias: new Map(), cambios: new Set(), mano: () => false }).map((f) => `${f.letra}${f.numero}`).join(' ');
        expect(salen({ baja: true })).toBe('A5 A3 A2 A1 N4 N0');
        expect(salen({ orden: 'numeros' })).toBe('N0 A1 A2 A3 N4 A5');
        expect(salen({ orden: 'titulo', baja: true })).toBe('A1 A3 N4 N0 A2 A5');
    });
});
it('propone etiquetas por lo que dice la canción; por la categoría, solo si casi todas las suyas son de ahí', () => {
    almacen.cargado = false;
    almacen.cargar({
        ...mini(), 'songs/tags.json': '{}',
        'songs/A. Entrada/06.seis.cho': cancion('Seis', '{tag: fiesta}\n{tag: suelta}\n'), 'songs/A. Entrada/07.siete.cho': cancion('Siete', '{tag: fiesta}\n'),
        'songs/N. Navidad/05.a.cho': cancion('Aa', '{tag: suelta}\n'), 'songs/N. Navidad/06.b.cho': cancion('Bb', '{tag: suelta}\n'),
    });
    const de = (texto, solo = false) => sugerirTags(etiquetas(almacen.cat), 'Otra', 'A', texto, 6, solo).map((e) => e.slug);
    expect(de('[G]Hola')).toEqual(expect.arrayContaining(['fiesta']));
    expect(de('[G]Hola')).not.toContain('suelta');
    expect(de('[G]Hola', true)).toEqual([]);
    expect(de('Ave [G]María', true)).toEqual(['maria']);
});
