/** Qué líneas cambian entre dos textos, con un poco de lo de alrededor. */
export interface LineaDif {
  tipo: 'igual' | 'fuera' | 'dentro' | 'corte';
  texto: string;
}

export function diferencias(antes: string, despues: string, contexto = 1): LineaDif[] {
  const a = antes ? antes.replace(/\n$/, '').split('\n') : [];
  const b = despues ? despues.replace(/\n$/, '').split('\n') : [];
  let ini = 0;
  while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++;
  let fa = a.length;
  let fb = b.length;
  while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) {
    fa--;
    fb--;
  }
  const x = a.slice(ini, fa);
  const y = b.slice(ini, fb);
  const w = y.length + 1;
  // Con textos enormes no se busca lo común: fuera lo viejo, dentro lo nuevo.
  const grande = x.length * y.length > 4_000_000;
  const t = new Uint16Array(grande ? 0 : (x.length + 1) * w);
  if (!grande) {
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
  }
  const todo: LineaDif[] = a.slice(0, ini).map((texto) => ({ tipo: 'igual', texto }));
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (!grande && i < x.length && j < y.length && x[i] === y[j]) {
      todo.push({ tipo: 'igual', texto: x[i++] });
      j++;
    } else if (i < x.length && (grande || j >= y.length || t[(i + 1) * w + j] >= t[i * w + j + 1])) todo.push({ tipo: 'fuera', texto: x[i++] });
    else todo.push({ tipo: 'dentro', texto: y[j++] });
  }
  todo.push(...a.slice(fa).map((texto): LineaDif => ({ tipo: 'igual', texto })));
  const cerca = todo.map((_, k) => todo.slice(Math.max(0, k - contexto), k + contexto + 1).some((l) => l.tipo !== 'igual'));
  const out: LineaDif[] = [];
  todo.forEach((l, k) => {
    if (cerca[k]) out.push(l);
    else if (out.length && out.at(-1)?.tipo !== 'corte') out.push({ tipo: 'corte', texto: '' });
  });
  if (out.at(-1)?.tipo === 'corte') out.pop();
  return out;
}
