import { expect, test } from 'vitest';
import { arco, contraste, DE_EVENTO, encima, LAMINAS } from './colores';
import { SECCIONES } from './secciones';
test('el arcoíris empieza en rojo, acaba en rosa y no repite ninguno', () => {
    const n = 18;
    const todos = Array.from({ length: n }, (_, i) => arco(i, n));
    expect(todos[0]).toBe(LAMINAS[0]);
    expect(todos[n - 1]).toBe(LAMINAS[6]);
    expect(new Set(todos).size).toBe(n);
});
test('sobre cualquier color de la casa se lee bien lo que se escribe', () => {
    const de = [...Array.from({ length: 40 }, (_, i) => arco(i, 40)), ...DE_EVENTO.map(([c]) => c), ...Object.values(SECCIONES).map((s) => s.color)];
    for (const c of de)
        expect(contraste(c, encima(c)), c).toBeGreaterThanOrEqual(4.5);
});
