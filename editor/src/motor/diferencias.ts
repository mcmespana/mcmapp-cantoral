/** Qué líneas cambian entre dos textos, con un poco de lo de alrededor. */
export interface LineaDif {
  tipo: 'igual' | 'fuera' | 'dentro' | 'corte';
  texto: string;
}

/**
 * Lo común entre dos listas, en orden: [posición en a, posición en b]. Con
 * textos enormes solo se mira el principio y el final.
 */
export function parejas(a: string[], b: string[]): [number, number][] {
  const out: [number, number][] = [];
  let ini = 0;
  while (ini < a.length && ini < b.length && a[ini] === b[ini]) out.push([ini, ini++]);
  let fa = a.length;
  let fb = b.length;
  while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) {
    fa--;
    fb--;
  }
  const n = fa - ini;
  const m = fb - ini;
  if (n && m && n * m <= 4_000_000) {
    const w = m + 1;
    const t = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[ini + i] === b[ini + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[ini + i] === b[ini + j]) out.push([ini + i++, ini + j++]);
      else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
      else j++;
    }
  }
  for (let i = fa, j = fb; i < a.length; i++, j++) out.push([i, j]);
  return out;
}

export function diferencias(antes: string, despues: string, contexto = 1): LineaDif[] {
  const a = antes ? antes.replace(/\n$/, '').split('\n') : [];
  const b = despues ? despues.replace(/\n$/, '').split('\n') : [];
  const todo: LineaDif[] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...parejas(a, b), [a.length, b.length]]) {
    while (i < x) todo.push({ tipo: 'fuera', texto: a[i++] });
    while (j < y) todo.push({ tipo: 'dentro', texto: b[j++] });
    if (i < a.length) todo.push({ tipo: 'igual', texto: a[i] });
    i++;
    j++;
  }
  const cerca = todo.map((_, k) => todo.slice(Math.max(0, k - contexto), k + contexto + 1).some((l) => l.tipo !== 'igual'));
  const out: LineaDif[] = [];
  todo.forEach((l, k) => {
    if (cerca[k]) out.push(l);
    else if (out.length && out.at(-1)?.tipo !== 'corte') out.push({ tipo: 'corte', texto: '' });
  });
  if (out.at(-1)?.tipo === 'corte') out.pop();
  return out;
}
