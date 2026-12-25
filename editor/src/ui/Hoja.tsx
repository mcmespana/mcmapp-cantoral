/** Ver una canción como sale en la app, sin editarla. */
import { useEffect, useRef, useState } from 'react';
import type { Notacion } from '../motor/acordes';
import { type Aparece, paraLaApp } from '../motor/app';
import { dato } from '../motor/cancion';
import { useAjuste } from '../navegar';

interface Motor {
  render(cho: string, o: Record<string, unknown>): { html: string; error?: unknown };
}
const motor = () => (globalThis as { MCMSheet?: Motor }).MCMSheet;
let carga: Promise<void> | null = null;

/** El código que pinta la hoja es el de MCM Cantoral: pesa, así que se trae cuando hace falta. */
export function cargarHoja(): Promise<void> {
  if (motor()) return Promise.resolve();
  carga ??= new Promise((bien, mal) => {
    const s = document.createElement('script');
    // En el NAS se usa la del gestor, que es la que actualiza el repo de MCM Cantoral.
    s.src = `${import.meta.env.BASE_URL}${import.meta.env.MODE === 'nas' ? '../' : ''}mcm-sheet.js`;
    s.onload = () => bien();
    s.onerror = () => {
      carga = null;
      s.remove();
      mal(new Error('No se ha podido cargar la hoja. Recarga la página.'));
    };
    document.head.append(s);
  });
  return carga;
}

export function pintarHoja(texto: string, app: Aparece, o: Record<string, unknown>): { html: string; origen: number[] } {
  const { cuerpo, origen } = paraLaApp(texto, app);
  const r = motor()?.render(cuerpo, {
    author: dato(texto, 'artist') || dato(texto, 'composer') || undefined,
    title: dato(texto, 'title') || undefined, key: dato(texto, 'key') || undefined, capo: Number(dato(texto, 'capo')) || 0, ...o,
  });
  return { html: r?.html ?? '', origen };
}

/** Se pinta en el marco de atrás y se cambia al estar lista, para pasar de una a otra sin parpadeo. */
export function Hoja({ texto }: { texto: string }) {
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  const [oscuro] = useAjuste('oscuro', false);
  const [marcos, setMarcos] = useState(['', '']);
  const [delante, setDelante] = useState(0);
  const cual = useRef(0);
  const [fallo, setFallo] = useState('');
  useEffect(() => {
    let vale = true;
    cargarHoja().then(() => {
      if (!vale) return;
      const { html } = pintarHoja(texto, 'cantoral', { notation: notacion, dark: oscuro });
      const atras = 1 - cual.current;
      setMarcos((m) => {
        // Si es la que ya está delante, no hay nada que cambiar.
        if (m[cual.current] === html) return m;
        return m.map((x, i) => (i === atras ? html : x));
      });
      setFallo('');
    }).catch((e: Error) => vale && setFallo(e.message));
    return () => { vale = false; };
  }, [texto, notacion, oscuro]);
  if (fallo) return <p className="aviso-hoja" role="alert">{fallo}</p>;
  return (
    <div className="hoja-fija">
      {marcos.map((html, i) => <iframe key={i} title={i === delante ? 'Hoja de la canción' : ''} aria-hidden={i !== delante} tabIndex={i === delante ? 0 : -1} srcDoc={html} style={i === delante ? undefined : { visibility: 'hidden' }}
        onLoad={() => { if (html && i !== cual.current) { cual.current = i; setDelante(i); } }} />)}
    </div>
  );
}
