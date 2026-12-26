import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
    const loc = { hash: '' };
    Object.assign(globalThis, {
        window: globalThis, document: { documentElement: { dataset: {}, style: { setProperty: () => { } } }, querySelector: () => null },
        location: loc, localStorage: { getItem: () => null, setItem: () => { }, removeItem: () => { } }, addEventListener: () => { }, removeEventListener: () => { }, dispatchEvent: () => true, innerWidth: 1400,
        matchMedia: () => ({ matches: false, addEventListener: () => { } }),
        history: { replaceState: (_, __, u) => { loc.hash = u; }, pushState: (_, __, u) => { loc.hash = u; } },
    });
});
const { almacen } = await import('./almacen');
const { abrirDeFuera, dondeEsta, enlace, ir, partirRuta, ponerCon } = await import('./navegar');
const { conDe, empieza, filtroDe, SIN_FILTRO } = await import('./motor/filtrar');
const poner = (m) => {
    almacen.actual = new Map(Object.entries({ 'songs/indice.json': JSON.stringify({ entrada: { categoryTitle: 'A. Entrada', order: 1 }, salida: { categoryTitle: 'B. Salida', order: 2 } }), ...m }));
    almacen.catalogo = null;
};
describe('el enlace de las apps', () => {
    beforeEach(() => {
        location.hash = '';
        poner({ 'songs/A. Entrada/03.ven.cho': '{title: Ven}\n[G]Ven', 'songs/B. Salida/01.ven.cho': '{title: Ven}\n[G]Ven' });
    });
    const va = (r) => { abrirDeFuera(r); return decodeURIComponent(location.hash); };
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
describe('las direcciones', () => {
    const pon = (h) => { location.hash = h; };
    it('van y vuelven, también con barras, signos y a medio copiar', () => {
        const h = enlace('cancion', 'A. Entrada/03.¿quién?.cho', { ver: 'a&b #1', nada: '' });
        expect(h.split('/').length).toBe(4);
        expect(partirRuta(h)).toEqual({ sitio: 'cancion', resto: 'A. Entrada/03.¿quién?.cho', con: { ver: 'a&b #1' } });
        expect(partirRuta('#/cancion/A%2FB.cho').resto).toBe('A/B.cho');
        expect(partirRuta('#/cancion/A/100%').resto).toBe('A/100%');
        expect(partirRuta('').sitio).toBe('canciones');
    });
    it('los filtros caben en la dirección, y lo que no existe se deja', () => {
        const f = { ...SIN_FILTRO, busca: 'ave maría', letra: 'B', medio: 'sin-video', orden: 'titulo', baja: true };
        expect(filtroDe(partirRuta(enlace('canciones', '', conDe(f))).con)).toEqual(f);
        expect(enlace('canciones', '', conDe(SIN_FILTRO))).toBe('#/canciones');
        expect(filtroDe({ enlaces: 'inventado', estado: 'x', orden: 'y' })).toEqual(SIN_FILTRO);
    });
    it('al teclear llega cuando se para, y antes si se va a otro sitio', () => {
        vi.useFakeTimers();
        const puestos = [];
        const antes = history.replaceState;
        history.replaceState = (_, __, u) => { puestos.push(String(u)); pon(String(u)); };
        pon('#/canciones');
        ponerCon({ busca: 'a' }, 'teclea');
        ponerCon({ busca: 'av' }, 'teclea');
        expect(location.hash).toBe('#/canciones');
        vi.advanceTimersByTime(400);
        expect([location.hash, puestos]).toEqual(['#/canciones?busca=av', []]);
        ponerCon({ busca: 'ave' }, 'teclea');
        ir('etiquetas');
        expect([puestos, location.hash]).toEqual([['#/canciones?busca=ave'], '#/etiquetas']);
        vi.advanceTimersByTime(400);
        expect(location.hash).toBe('#/etiquetas');
        history.replaceState = antes;
        vi.useRealTimers();
    });
    it('una canción que ha cambiado de sitio se encuentra solo si no hay duda', () => {
        poner({ 'songs/A. Entrada/03.ven.cho': '{title: Ven}', 'songs/B. Salida/01.ven.cho': '{title: Ven}', 'songs/B. Salida/02.paz.cho': '{title: Paz}' });
        expect(dondeEsta('songs/A. Entrada/09.paz.cho')).toBe('songs/B. Salida/02.paz.cho');
        expect(dondeEsta('songs/A. Entrada/09.ven.cho')).toBe('songs/A. Entrada/03.ven.cho');
        expect(dondeEsta('songs/C. Otra/09.ven.cho')).toBeNull();
        expect(dondeEsta('songs/A. Entrada/01.nada.cho')).toBeNull();
    });
});
