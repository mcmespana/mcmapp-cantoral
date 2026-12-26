import { expect, test } from 'vitest';
import { pascua, tiempoLiturgico } from './liturgia';
const dia = (s) => {
    const [a = 0, m = 0, d = 0] = s.split('-').map(Number);
    return tiempoLiturgico(new Date(a, m - 1, d, 12)).nombre;
};
test('Pascua', () => {
    expect([2024, 2025, 2026, 2027].map((a) => new Date(pascua(a)).toISOString().slice(0, 10))).toEqual(['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28']);
});
test('los tiempos del año, y sus bordes', () => {
    expect(dia('2026-12-25')).toBe('Navidad');
    expect(dia('2027-01-10')).toBe('Navidad');
    expect(dia('2027-01-11')).toBe('Tiempo ordinario');
    expect(dia('2026-11-28')).toBe('Tiempo ordinario');
    expect(dia('2026-11-29')).toBe('Adviento');
    expect(dia('2022-12-24')).toBe('Adviento');
    expect(dia('2022-11-27')).toBe('Adviento');
    expect(dia('2027-02-09')).toBe('Tiempo ordinario');
    expect(dia('2027-02-10')).toBe('Cuaresma');
    expect(dia('2027-03-21')).toBe('Domingo de Ramos');
    expect(dia('2027-03-26')).toBe('Viernes Santo');
    expect(dia('2027-03-28')).toBe('Pascua');
    expect(dia('2027-05-16')).toBe('Pentecostés');
    expect(dia('2027-05-17')).toBe('Tiempo ordinario');
});
