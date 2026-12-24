/** La hoja de verdad: el mismo código que MCM Cantoral, en el tamaño de cada aparato. */
import { useEffect, useRef, useState } from 'react';
import { apuntar, mesa, recordar, useMesa } from '../estado';
import { paraLaApp, type Aparece } from '../motor/app';
import { dato } from '../motor/cancion';
import type { Notacion } from '../motor/acordes';

interface Hoja {
  render(cho: string, o: Record<string, unknown>): { html: string; error?: unknown };
}
const hoja = () => (globalThis as { MCMSheet?: Hoja }).MCMSheet;

const APARATOS = {
  movil: { nombre: 'Móvil', w: 390, h: 844 },
  ipadv: { nombre: 'iPad vertical', w: 820, h: 1180 },
  ipad: { nombre: 'iPad horizontal', w: 1180, h: 820 },
} as const;
type Aparato = keyof typeof APARATOS;

export function VistaHoja({ notacion, oscuro }: { notacion: Notacion; oscuro: boolean }) {
  const { texto, linea, quien, cancion } = useMesa();
  const [aparato, setAparato] = useState<Aparato>(() => recordar('aparato', 'movil'));
  const [app, setApp] = useState<Aparece>(() => recordar('app', 'cantoral'));
  const [listo, setListo] = useState(!!hoja());
  const [fallo, setFallo] = useState('');
  const [escala, setEscala] = useState(1);
  const hueco = useRef<HTMLDivElement>(null);
  const marcos = useRef<(HTMLIFrameElement | null)[]>([null, null]);
  const [delante, setDelante] = useState(0);
  const cual = useRef(0);
  const origen = useRef<number[]>([]);
  const pintada = useRef('');
  const { w, h } = APARATOS[aparato];

  useEffect(() => {
    if (hoja()) return;
    const s = document.createElement('script');
    s.src = '/mcm-sheet.js';
    s.onload = () => setListo(true);
    s.onerror = () => setFallo('No se ha podido cargar la hoja. Recarga la página.');
    document.head.append(s);
  }, []);

  useEffect(() => {
    const el = hueco.current;
    if (!el) return;
    const medir = () => setEscala(Math.min(1, (el.clientWidth - 24) / w, aparato === 'movil' ? 1 : Infinity));
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [w, aparato]);

  // Se pinta en el marco de atrás y se cambia al estar listo: no parpadea.
  useEffect(() => {
    if (!listo) return;
    let vale = true;
    const id = setTimeout(() => {
      const { cuerpo, origen: o } = paraLaApp(texto, app);
      let html = '';
      try {
        const r = hoja()?.render(cuerpo, {
          notation: notacion, dark: oscuro, lineNumbers: true, flow: aparato !== 'movil' && app === 'cantoral',
          author: dato(texto, 'artist') || dato(texto, 'composer') || undefined,
          title: dato(texto, 'title') || undefined, key: dato(texto, 'key') || undefined, capo: Number(dato(texto, 'capo')) || 0,
        });
        html = r?.html ?? '';
        setFallo('');
      } catch {
        setFallo('La hoja no entiende algo del texto. Mira los avisos.');
        return;
      }
      const atras = 1 - cual.current;
      const marco = marcos.current[atras];
      const viejo = marcos.current[cual.current];
      if (!marco) return;
      const misma = pintada.current === cancion?.path;
      const y = misma ? (viejo?.contentWindow?.scrollY ?? 0) : 0;
      marco.onload = () => {
        if (!vale) return;
        const d = marco.contentDocument;
        if (!d) return;
        origen.current = o;
        pintada.current = cancion?.path ?? '';
        const st = d.createElement('style');
        st.textContent = '[data-line]{cursor:pointer}.mcm-aqui{outline:2px solid rgba(255,190,46,.65);outline-offset:3px;border-radius:4px}';
        d.head.append(st);
        d.addEventListener('click', (e) => {
          const el = (e.target as Element).closest?.('[data-line]');
          const n = Number(el?.getAttribute('data-line'));
          if (el && origen.current[n] !== undefined) mesa.irA(origen.current[n], 'hoja');
        });
        marco.contentWindow?.scrollTo(0, y);
        cual.current = atras;
        setDelante(atras);
      };
      marco.srcdoc = html;
    }, 160);
    return () => {
      vale = false;
      clearTimeout(id);
    };
  }, [listo, texto, app, notacion, oscuro, aparato, cancion]);

  useEffect(() => {
    const d = marcos.current[delante]?.contentDocument;
    if (!d) return;
    for (const x of d.querySelectorAll('.mcm-aqui')) x.classList.remove('mcm-aqui');
    if (!quien) return;
    const n = origen.current.indexOf(linea);
    const els = n < 0 ? [] : [...d.querySelectorAll(`[data-line="${n}"]`)];
    for (const el of els) el.classList.add('mcm-aqui');
    const v = marcos.current[delante]?.contentWindow;
    if (els[0] && v && quien !== 'hoja') {
      const r = els[0].getBoundingClientRect();
      if (r.top < 40 || r.bottom > v.innerHeight - 40) v.scrollBy({ top: r.top - v.innerHeight / 3, behavior: 'smooth' });
    }
  }, [linea, quien, delante]);

  return (
    <div className="hoja">
      <div className="barra-panel">
        <select aria-label="Aparato" value={aparato} onChange={(e) => { setAparato(e.target.value as Aparato); apuntar('aparato', e.target.value); }}>
          {Object.entries(APARATOS).map(([k, a]) => <option key={k} value={k}>{a.nombre}</option>)}
        </select>
        <select aria-label="Aplicación" value={app} onChange={(e) => { setApp(e.target.value as Aparece); apuntar('app', e.target.value); }}>
          <option value="cantoral">Texto de MCM Cantoral</option>
          <option value="mcmapp">Texto de MCM App</option>
        </select>
      </div>
      {fallo && <p className="aviso-hoja" role="alert">{fallo}</p>}
      <div className="hueco" ref={hueco}>
        <div className="aparato" style={{ width: w * escala, height: h * escala }}>
          {[0, 1].map((i) => (
            <iframe key={i} title={i === delante ? 'Hoja de la canción' : ''} aria-hidden={i !== delante} tabIndex={i === delante ? 0 : -1}
              ref={(el) => { marcos.current[i] = el; }}
              style={{ width: w, height: h, transform: `scale(${escala})`, visibility: i === delante ? 'visible' : 'hidden' }} />
          ))}
        </div>
      </div>
    </div>
  );
}
