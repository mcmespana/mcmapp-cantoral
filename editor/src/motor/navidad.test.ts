import { describe, expect, it } from 'vitest';
import { cambiada, comoVa, deEdicion, falla, finDelDia, hayCodigo, leerNavidad, type Navidad, packsDe, paraGuardar, reparos, sinCodigo } from './navidad';
import { ediciones } from './repertorios';

const archivos = new Map<string, string>([
  ['packs/eventos.json', JSON.stringify({ 'villancicos-solidarios': { title: 'Villancicos Solidarios', choir: { name: 'Coro Consolacion Castellon' }, editions: { 2026: { date: '2026-12-19', place: 'Hucha' }, 2027: {} } } })],
  ...['uno', 'dos', 'todas'].map((s, i): [string, string] => [`packs/${s}.json`, JSON.stringify({ title: s, eventId: 'villancicos-solidarios', eventTitle: 'Villancicos Solidarios', year: 2026, order: 3 - i, listado: s === 'todas', targetMinutes: 60, items: [] })]),
]);
const eds = ediciones(archivos);
const e2026 = eds.find((e) => e.year === 2026)!;
const e2027 = eds.find((e) => e.year === 2027)!;
const coros = { c1: { name: 'Coro Consolación Castellón' } };

/** Como está de verdad en Firebase. */
const REAL = { updatedAt: 1797950387919, data: {
  mode: 'navidad', from: '2026-12-01', to: '2026-12-26', featuredCategory: 'navidad', reactions: ['🔥'],
  event: { title: 'Villancicos Solidarios 2026', date: '2026-12-22', eventId: 'villancicos-solidarios', year: 2026, choir: { id: 'c1', name: 'Coro Consolación Castellón' }, liveKey: 'vs-26', liveTransport: 'cloud', leadPinHash: 'abc', packs: ['dos', 'uno'] },
} };
const n = leerNavidad(REAL);
const con = (x: Partial<NonNullable<Navidad['evento']>>): Navidad => ({ ...n, evento: { ...n.evento!, ...x } });

describe('modo Navidad de MCM Cantoral', () => {
  it('leer y volver a guardar no cambia nada', () => {
    expect(paraGuardar(n)).toEqual({ navidad: {
      enabled: true, from: '2026-12-01', to: '2026-12-26', featuredCategory: 'navidad',
      event: { title: 'Villancicos Solidarios 2026', place: '', date: '2026-12-22', packs: ['dos', 'uno'], liveKey: 'vs-26', liveTransport: 'cloud', choir: { id: 'c1', name: 'Coro Consolación Castellón' }, eventId: 'villancicos-solidarios', year: 2026 } } });
    expect(cambiada(n, leerNavidad(REAL))).toBe(false);
    expect(cambiada(n, con({ sitio: ' ' }))).toBe(false);
    expect(cambiada(n, con({ sitio: 'Plaza' }))).toBe(true);
  });

  it('sin nada, o con algo raro, no se rompe', () => {
    const vacia = { puesta: false, desde: '', hasta: '', categoria: '', evento: null };
    for (const x of [null, {}, { data: 'x' as never }, { data: { event: { place: 'sin título' } } }]) expect(leerNavidad(x)).toEqual(vacia);
    expect(paraGuardar(leerNavidad(null)).navidad.event).toBeNull();
    // Un evento de antes, sin edición, se conserva como está.
    const viejo = leerNavidad({ data: { event: { title: 'Concierto', packs: ['x', 3], liveTransport: 'paloma' } } }).evento;
    expect(viejo).toMatchObject({ titulo: 'Concierto', packs: ['x'], por: '', coro: null });
    expect(viejo?.eventId).toBeUndefined();
  });

  it('elegir la edición lo rellena todo', () => {
    expect(deEdicion(archivos, e2026, coros)).toEqual({
      titulo: 'Villancicos Solidarios 2026', sitio: 'Hucha', fecha: '2026-12-19', eventId: 'villancicos-solidarios', year: 2026,
      coro: { id: 'c1', name: 'Coro Consolación Castellón' }, packs: [], directo: 'villancicos-solidarios-2026', por: '', codigoDe: '', codigo: null });
    expect(deEdicion(archivos, e2027, {}).coro).toEqual({ name: 'Coro Consolacion Castellon' });
    expect(packsDe(e2026).map((p) => p.slug)).toEqual(['dos', 'uno', 'todas']);
  });

  it('qué ve la gente hoy', () => {
    expect(comoVa(n, '2026-12-26')).toEqual({ va: true, dice: 'Puesto en la app hasta el 26 de diciembre' });
    expect(comoVa(n, '2026-12-27')).toEqual({ va: false, dice: 'Terminó el 26 de diciembre' });
    expect(comoVa(n, '2026-11-30')).toEqual({ va: false, dice: 'Empieza el 1 de diciembre' });
    expect(comoVa({ ...n, desde: '', hasta: '' }, '2030-01-01').va).toBe(true);
    expect(comoVa({ ...n, puesta: false }, '2026-12-26').va).toBe(false);
    expect(comoVa(n, '2026-12-26', true).va).toBe(false);
  });

  it('el código para dirigir va con la clave del directo', () => {
    expect([hayCodigo(n.evento!), sinCodigo(n.evento!)]).toEqual([true, false]);
    const otra = con({ directo: 'otra' });
    expect([hayCodigo(otra.evento!), sinCodigo(otra.evento!)]).toEqual([false, true]);
    expect(reparos(otra, []).join()).toContain('código');
    const nuevo = con({ directo: 'otra', codigo: '1234' });
    expect([hayCodigo(nuevo.evento!), sinCodigo(nuevo.evento!)]).toEqual([true, false]);
    expect(paraGuardar(nuevo).codigo).toBe('1234');
    expect(paraGuardar(con({ codigo: '' })).codigo).toBe('');
    expect('codigo' in paraGuardar(n)).toBe(false);
    // Volver a la clave de antes lo recupera.
    expect(hayCodigo(con({ directo: ' vs-26 ' }).evento!)).toBe(true);
  });

  it('lo que no deja guardar, y lo que solo avisa', () => {
    expect(falla(n)).toBe('');
    expect(falla({ ...n, desde: '2027-01-01' })).toContain('«Desde»');
    expect(falla(con({ titulo: ' ' }))).toContain('título');
    expect(falla(con({ directo: 'con espacio' }))).toContain('letras');
    expect(falla(con({ codigo: '12' }))).toContain('cuatro');
    expect(falla(con({ codigo: '1234', directo: '' }))).toContain('clave');
    expect(reparos(n, packsDe(e2026))).toEqual([]);
    expect(reparos(con({ packs: [], year: 2027 }), [])).toEqual(['Los repertorios de 2027 todavía no están: la app dirá que aún no hay.']);
    expect(reparos(con({ directo: '', codigoDe: '' }), [])).toEqual(['Sin clave del directo no sale el botón de unirse.']);
    expect(reparos({ ...con({ directo: '' }), puesta: false }, [])).toEqual([]);
  });

  it('una contraseña vale el día entero', () => {
    const f = finDelDia('2026-12-31');
    expect([new Date(f).getDate(), new Date(f + 1000).getDate()]).toEqual([31, 1]);
  });
});
