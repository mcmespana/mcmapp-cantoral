import { AlertTriangle, Check, Copy, Download, FileText, Library, Moon, Redo2, Sun, Undo2, Undo } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apuntar, type Cancion, mesa, recordar, useMesa } from './estado';
import { mostrar, type Notacion } from './motor/acordes';
import { dato, tienePartitura, transportarCancion } from './motor/cancion';
import { revisar } from './motor/revisar';
import { Ficha } from './ui/Ficha';
import { Lista } from './ui/Lista';
import { VistaAcordes } from './ui/VistaAcordes';
import { VistaHoja } from './ui/VistaHoja';
import { VistaTexto } from './ui/VistaTexto';

type Vista = 'acordes' | 'texto' | 'hoja';
const VISTAS: [Vista, string][] = [['acordes', 'Acordes'], ['texto', 'ChordPro'], ['hoja', 'Hoja']];

const useAncho = () => {
  const [w, setW] = useState(innerWidth);
  useEffect(() => {
    const f = () => setW(innerWidth);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return w;
};

export function App() {
  const m = useMesa();
  const [canciones, setCanciones] = useState<Cancion[]>([]);
  const [fallo, setFallo] = useState(false);
  const [vistas, setVistas] = useState<Vista[]>(() => recordar('vistas', ['hoja', 'acordes']));
  const [notacion, setNotacion] = useState<Notacion>(() => recordar('notacion', 'ES'));
  const [oscuro, setOscuro] = useState<boolean>(() => recordar('oscuro', matchMedia('(prefers-color-scheme: dark)').matches));
  const [lista, setLista] = useState(() => innerWidth >= 1280);
  const [ficha, setFicha] = useState(false);
  const [verAvisos, setVerAvisos] = useState(false);
  const [dicho, setDicho] = useState('');
  const reloj = useRef(0);
  const ancho = useAncho();
  const caben = ancho < 760 ? 1 : ancho < 1500 ? 2 : 3;
  const flota = ancho < 1100;
  const visibles = VISTAS.map(([v]) => v).filter((v) => vistas.slice(-caben).includes(v));

  const avisar = useCallback((t: string) => {
    setDicho(t);
    clearTimeout(reloj.current);
    reloj.current = window.setTimeout(() => setDicho(''), 5000);
  }, []);
  const cerrarFicha = useCallback(() => setFicha(false), []);

  useEffect(() => {
    fetch('/canciones.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin datos')))).then((cs: Cancion[]) => {
      setCanciones(cs);
      const pedida = decodeURIComponent(location.hash.slice(1)) || recordar('ultima', '');
      mesa.abrir(cs.find((c) => c.path === pedida) ?? cs[0]);
    }).catch(() => setFallo(true));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro';
    apuntar('oscuro', oscuro);
  }, [oscuro]);
  useEffect(() => { apuntar('vistas', vistas); }, [vistas]);
  useEffect(() => { apuntar('notacion', notacion); }, [notacion]);
  useEffect(() => { if (m.falloAlGuardar) avisar('Este navegador no deja guardar la prueba: si recargas, se pierde.'); }, [m.falloAlGuardar, avisar]);

  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.defaultPrevented || (e.target as Element).closest('input,textarea,.cm-editor')) return;
      const k = e.key.toLowerCase();
      if (k === 'z') {
        e.preventDefault();
        if (e.shiftKey) mesa.rehacer();
        else mesa.deshacer();
      } else if (k === 'y') {
        e.preventDefault();
        mesa.rehacer();
      }
    };
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, []);

  const texto = m.texto;
  const avisos = useMemo(() => revisar(texto), [texto]);
  const graves = avisos.filter((a) => a.grave).length;
  const titulo = dato(texto, 'title') || 'Sin título';
  const tono = dato(texto, 'key');

  if (fallo) return <main className="cargando"><p>No se han podido cargar las canciones.</p><button type="button" onClick={() => location.reload()}>Probar otra vez</button></main>;
  if (!m.cancion) return <main className="cargando"><p>Abriendo el cantoral…</p></main>;

  const abrir = (c: Cancion) => {
    mesa.abrir(c);
    history.replaceState(null, '', `#${encodeURIComponent(c.path)}`);
    if (flota) setLista(false);
  };
  const alternar = (v: Vista) => setVistas((x) => (caben === 1 ? [...x.filter((y) => y !== v), v] : visibles.includes(v) ? (visibles.length > 1 ? visibles.filter((y) => y !== v) : x) : [...visibles, v]));
  const transportar = (n: number) => {
    if (tienePartitura(texto)) return avisar('Esta canción lleva partitura y aún no sé subirla con los acordes. Lo dejo como está.');
    mesa.cambiar(transportarCancion(texto, n));
  };

  return (
    <div className="app">
      <header className="cabecera">
        <button type="button" className="icono" aria-label="Canciones" aria-pressed={lista} onClick={() => setLista(!lista)}><Library size={20} /></button>
        <div className="titulo"><h1>{titulo}</h1><p>{m.cancion.categoria}, nº {m.cancion.numero}</p></div>
        <div className="grupo historia">
          <button type="button" className="icono" aria-label="Deshacer" disabled={!m.puedeDeshacer} onClick={mesa.deshacer}><Undo2 size={19} /></button>
          <button type="button" className="icono" aria-label="Rehacer" disabled={!m.puedeRehacer} onClick={mesa.rehacer}><Redo2 size={19} /></button>
        </div>
        <div className="grupo tono" role="group" aria-label="Transportar">
          <button type="button" className="icono" aria-label="Bajar medio tono" onClick={() => transportar(-1)}>−</button>
          <output>{tono ? mostrar(tono, notacion) : 'Tono'}</output>
          <button type="button" className="icono" aria-label="Subir medio tono" onClick={() => transportar(1)}>+</button>
        </div>
        <button type="button" className="ancho" onClick={() => setNotacion(notacion === 'ES' ? 'EN' : 'ES')} aria-label={`Acordes en ${notacion === 'ES' ? 'Do Re Mi' : 'C D E'}. Cambiar`}>{notacion === 'ES' ? 'Do Re Mi' : 'C D E'}</button>
        <button type="button" className={graves ? 'con-avisos grave' : 'con-avisos'} aria-expanded={verAvisos} onClick={() => setVerAvisos(!verAvisos)}>
          {avisos.length ? <AlertTriangle size={17} /> : <Check size={17} />}<span>{avisos.length ? `${avisos.length} ${avisos.length === 1 ? 'aviso' : 'avisos'}` : 'Lista para cantar'}</span>
        </button>
        <button type="button" aria-pressed={ficha} onClick={() => setFicha(!ficha)}><FileText size={17} /><span>Datos</span></button>
        <button type="button" className="icono tema" aria-label={oscuro ? 'Tema claro' : 'Tema oscuro'} onClick={() => setOscuro(!oscuro)}>{oscuro ? <Sun size={19} /> : <Moon size={19} />}</button>
      </header>

      <div className="cuerpo">
        {lista && flota && <button type="button" className="velo" aria-label="Cerrar la lista" onClick={() => setLista(false)} />}
        {lista && <div className={flota ? 'lateral flota' : 'lateral'}><Lista canciones={canciones} abrir={abrir} /></div>}
        <main className="paneles">
          {visibles.map((v) => (
            <section key={v} className={`panel p-${v}`} aria-label={VISTAS.find(([x]) => x === v)?.[1]}>
              {v === 'acordes' ? <VistaAcordes notacion={notacion} avisar={avisar} /> : v === 'texto' ? <VistaTexto /> : <VistaHoja notacion={notacion} oscuro={oscuro} />}
            </section>
          ))}
        </main>
        {ficha && <Ficha cerrar={cerrarFicha} />}
        {verAvisos && (
          <div className="avisos" role="dialog" aria-label="Avisos">
            {avisos.length === 0 && <p>No hay nada que arreglar.</p>}
            <ul>{avisos.map((a, i) => (
              <li key={`${a.from}${a.texto}${i}`}>
                <button type="button" className={a.grave ? 'grave' : ''} onClick={() => { mesa.irA(a.linea, 'avisos'); if (flota) setVerAvisos(false); }}><small>Línea {a.linea + 1}</small>{a.texto}</button>
                {a.arreglo && <button type="button" className="arregla" onClick={() => a.arreglo && mesa.cambiar(a.arreglo.cambios)}>{a.arreglo.titulo}</button>}
              </li>
            ))}</ul>
          </div>
        )}
      </div>

      <footer className="pie">
        <div className="vistas" role="group" aria-label="Vistas">
          {VISTAS.map(([v, n]) => <button type="button" key={v} aria-pressed={visibles.includes(v)} onClick={() => alternar(v)}>{n}</button>)}
        </div>
        <p className="prueba">{caben === 1 ? 'Prueba' : m.cambiada ? 'Cambios solo en este navegador' : 'Prueba: nada llega al cantoral'}</p>
        {caben > 1 && <button type="button" className="icono" aria-label="Copiar el ChordPro" onClick={() => navigator.clipboard.writeText(texto).then(() => avisar('ChordPro copiado.'), () => avisar('El navegador no ha dejado copiar.'))}><Copy size={18} /></button>}
        <button type="button" className="icono" aria-label="Descargar el archivo" onClick={() => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain' }));
          a.download = m.cancion?.path.split('/').pop() ?? 'cancion.cho';
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }}><Download size={18} /></button>
        <button type="button" className="icono" aria-label="Volver a la original" disabled={!m.cambiada} onClick={() => { mesa.descartar(); avisar('Has vuelto a la original. Con deshacer recuperas tus cambios.'); }}><Undo size={18} /></button>
      </footer>
      <div className={dicho ? 'dicho se-ve' : 'dicho'} role="status">{dicho}</div>
    </div>
  );
}
