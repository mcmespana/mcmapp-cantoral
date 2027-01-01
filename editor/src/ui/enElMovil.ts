/** Lo que la app hace con cada verso en un móvil: por dónde lo parte y qué estrofa numera. */
import { useEffect, useState } from 'react';
import type { Notacion } from '../motor/acordes';
import { cargarHoja, pintarHoja } from './Hoja';

export interface EnElMovil {
  /** El verso tal como estaba al medirlo: si ya no es ese, lo medido no vale. */
  raw: string;
  /** Cuántas letras (sin contar espacios) van antes de cada corte. */
  cortes: number[];
  estrofa: string;
}

/** Lee la hoja ya colocada. Va por el texto y no por la posición: en el editor la letra es de otro tamaño. */
export function leerCortes(d: Document, origen: number[], lineas: string[]): Map<number, EnElMovil> {
  const out = new Map<number, EnElMovil>();
  for (const ln of d.querySelectorAll<HTMLElement>('.ln.ly')) {
    const i = origen[Number(ln.dataset.line)];
    if (i === undefined || out.has(i)) continue;
    const cortes: number[] = [];
    let letras = 0;
    let abajo = 0;
    for (const w of ln.querySelectorAll('.w')) {
      const r = w.getBoundingClientRect();
      if (letras && r.bottom > abajo + 12) cortes.push(letras);
      abajo = r.bottom;
      for (const t of w.querySelectorAll('.t')) letras += Array.from((t.textContent ?? '').replace(/\s/g, '')).length;
    }
    out.set(i, { raw: lineas[i], cortes, estrofa: ln.querySelector('.vn')?.textContent ?? '' });
  }
  return out;
}

const NADA = new Map<number, EnElMovil>();

/** Se mide en un móvil que no se ve, al parar de escribir. */
export function useEnElMovil(texto: string, notacion: Notacion, activo: boolean): Map<number, EnElMovil> {
  const [que, setQue] = useState(NADA);
  useEffect(() => {
    if (!activo) return setQue(NADA);
    let marco: HTMLIFrameElement | null = null;
    let leer = 0;
    const id = window.setTimeout(() => {
      cargarHoja().then(() => {
        if (!activo) return;
        const { html, origen } = pintarHoja(texto, 'cantoral', { notation: notacion, lineNumbers: true, chordsVisible: true, chorusStyle: 'negrita' });
        marco = document.createElement('iframe');
        marco.className = 'movil-de-medir';
        marco.tabIndex = -1;
        marco.setAttribute('aria-hidden', 'true');
        // La hoja decide los cortes ella misma, un momento después de cargar.
        marco.onload = () => { leer = window.setTimeout(() => {
          if (marco?.contentDocument) setQue(leerCortes(marco.contentDocument, origen, texto.split('\n')));
          marco?.remove();
        }, 500); };
        marco.srcdoc = html;
        document.body.append(marco);
      }).catch(() => undefined);
    }, 450);
    return () => {
      activo = false;
      clearTimeout(id);
      clearTimeout(leer);
      marco?.remove();
    };
  }, [texto, notacion, activo]);
  return que;
}
