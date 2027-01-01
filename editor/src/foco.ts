/**
 * Con el teclado, el foco no se pierde. Si al pulsar un botón desaparece (se quita su fila, se cambia de
 * canción, se cierra un campo), el navegador lo manda al principio de la página y hay que volver a recorrerla
 * entera. Aquí pasa al mismo botón, si ha vuelto a salir; si no, al que ocupa su sitio; y si no, al contenido.
 */
const SE_PUEDE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]';
const rotulo = (e: Element) => e.getAttribute('aria-label') || e.textContent || '';
const aLaVista = (e: HTMLElement) => e.offsetWidth > 0 && e.tabIndex >= 0;
const enOrden = (en: Element) => [...en.querySelectorAll<HTMLElement>(SE_PUEDE)].filter(aLaVista);

interface Antes { nombre: string; clase: string; padres: { en: Element; n: number }[] }

export function recordarSitio(e: Element): Antes {
  const padres: Antes['padres'] = [];
  for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) padres.push({ en: p, n: enOrden(p).indexOf(e as HTMLElement) });
  return { nombre: rotulo(e), clase: e.className, padres };
}

/** Dónde tiene que ir el foco ahora que aquello ya no está. */
export function sitioNuevo(a: Antes, doc: Document = document): HTMLElement | null {
  const quedan = a.padres.filter(({ en }) => en.isConnected);
  const cerca = quedan[0];
  const principal = doc.querySelector('main') ?? doc.body;
  const ambito = cerca && principal.contains(cerca.en) ? cerca.en : principal;
  // En una lista hay muchos que se llaman igual: ahí manda la posición.
  const iguales = enOrden(ambito).filter((e) => rotulo(e) === a.nombre && e.className === a.clase);
  if (iguales.length === 1) return iguales[0];
  if (cerca && cerca.en !== principal && principal.contains(cerca.en)) {
    const hay = enOrden(cerca.en);
    if (hay.length) return hay[Math.min(Math.max(0, cerca.n), hay.length - 1)];
  }
  // Al abrir una canción, a la letra: desde ahí se trabaja con las flechas.
  return principal.querySelector<HTMLElement>('.letra') ?? enOrden(principal)[0] ?? doc.querySelector<HTMLElement>('[aria-current="page"]');
}

export function cuidarElFoco() {
  let vez = 0;
  window.addEventListener('keydown', (e) => {
    const n = ++vez;
    const el = document.activeElement;
    if (!['Enter', ' ', 'Escape', 'Delete', 'Backspace'].includes(e.key) || !el || el === document.body) return;
    const a = recordarSitio(el);
    const mirar = (queda: number) => {
      if (n !== vez || (document.activeElement && document.activeElement !== document.body)) return;
      // Mientras carga no hay a dónde ir; al final, lo que haya.
      const nuevo = document.querySelector('.cargando') && queda ? null : sitioNuevo(a);
      if (nuevo) nuevo.focus({ preventScroll: false });
      else if (queda) setTimeout(mirar, 150, queda - 1);
    };
    setTimeout(mirar, 120, 8);
  }, true);
  // Quien coge el ratón no está esperando nada.
  window.addEventListener('pointerdown', () => { vez++; }, true);
}
