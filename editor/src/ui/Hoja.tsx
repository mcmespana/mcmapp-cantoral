/** Ver una canción como sale en la app, sin editarla. */
import { useEffect, useRef, useState } from 'react';
import type { Notacion } from '../motor/acordes';
import { type Aparece, paraLaApp } from '../motor/app';
import { dato } from '../motor/cancion';
import { useAjuste, useOscuro } from '../navegar';

interface Motor {
  render(cho: string, o: Record<string, unknown>): { html: string; error?: unknown };
  chorusStyles?: { id: string; name: string }[];
}
const motor = () => (globalThis as { MCMSheet?: Motor }).MCMSheet;
/** Las formas de marcar el estribillo que ofrece la app. */
export const estilosEstribillo = () => (motor()?.chorusStyles ?? []).map((e) => ({ id: e.id, nombre: e.name }));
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

/** Aquí la hoja es una parte del editor y va con sus colores. Los de la app, en la vista «Hoja» de la canción. */
function conColores(html: string): string {
  const css = getComputedStyle(document.documentElement);
  const [fondo, texto, tenue, acento, suave, gris] = ['--carta', '--texto', '--tenue', '--acento', '--acento-suave', '--alzada'].map((v) => css.getPropertyValue(v));
  return html.replace('</head>', `<style>html body:not(#x){background:${fondo};color:${texto};--sh-text:${texto};--sh-title:${texto};--sh-chord:${acento};--sh-muted:${tenue};--sh-label:${texto};--sh-chorus-bar:transparent;--sh-chorus-bg:${gris}}html body:not(#x) h1{color:${texto}}html body:not(#x) .song-meta-author{color:${tenue}}html body:not(#x) .meta-badge{background:${suave};color:${texto}}html body:not(#x) .arrangement{color:${tenue}}</style></head>`);
}

/** Se pinta en el marco de atrás y se cambia al estar lista, para pasar de una a otra sin parpadeo. */
export function Hoja({ texto }: { texto: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [fallo, setFallo] = useState('');
  const [ancha, setAncha] = useState(false);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const o = new ResizeObserver(() => setAncha(el.clientWidth >= 680));
    o.observe(el);
    return () => o.disconnect();
  }, [fallo]);
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  const [oscuro] = useOscuro();
  const [marcos, setMarcos] = useState(['', '']);
  const [delante, setDelante] = useState(0);
  const cual = useRef(0);
  useEffect(() => {
    let vale = true;
    cargarHoja().then(() => {
      if (!vale) return;
      const html = conColores(pintarHoja(texto, 'cantoral', { notation: notacion, dark: oscuro, flow: ancha }).html);
      const atras = 1 - cual.current;
      setMarcos((m) => {
        // Si es la que ya está delante, no hay nada que cambiar.
        if (m[cual.current] === html) return m;
        return m.map((x, i) => (i === atras ? html : x));
      });
      setFallo('');
    }).catch((e: Error) => vale && setFallo(e.message));
    return () => { vale = false; };
  }, [texto, notacion, oscuro, ancha]);
  if (fallo) return <p className="aviso-hoja" role="alert">{fallo}</p>;
  return (
    <div className="hoja-fija" ref={caja}>
      {marcos.map((html, i) => <iframe key={i} title={i === delante ? 'Hoja de la canción' : ''} aria-hidden={i !== delante} tabIndex={i === delante ? 0 : -1} srcDoc={html} style={i === delante ? undefined : { visibility: 'hidden' }}
        onLoad={() => { if (html && i !== cual.current) { cual.current = i; setDelante(i); } }} />)}
    </div>
  );
}
