/** Corregir los acordes con la grabación sonando: más despacio, repitiendo un trozo y sin soltar el teclado. */
import { CheckCheck, ChevronRight, FolderOpen, Pause, Play, Repeat, RotateCcw, RotateCw, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { almacen } from '../../almacen';
import { mesa, useMesa } from '../../estado';
import { leerDatos, ponerDato } from '../../motor/cancion';
import { type Fila, ponerEstado } from '../../motor/catalogo';
import { adivinar, type Enlace, escuchable, incrustar, leerEnlaces, TIPOS, valorEnlace } from '../../motor/enlaces';
import { buscada, buscar, noEs, propuesta, siEra, useGrabaciones } from '../../grabaciones';
import { conGrabacion, direccion, enYoutube, type Video } from '../../motor/grabaciones';
import { avisar, hacer, useAjuste, useAncho } from '../../navegar';
import { Proponer } from './Proponer';
import { abrirVideo, deAudio, type Reproductor } from './reproductor';
import { dejarTurno, grabacion, tomarTurno } from './turno';

const RITMOS: [number, string][] = [[0.5, 'Mitad'], [0.75, 'Lento'], [1, 'Normal']];
const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Quien pulsa llega siempre un poco tarde. */
const REFLEJOS = 0.35;

interface Fuente extends Enlace {
  suelto?: boolean;
  /** Aún no es de la canción: hay que decir si es esta. */
  propuesta?: Video;
}

export default function Escucha({ fila, cerrar, siguiente }: { fila: Fila; cerrar: () => void; siguiente: (() => void) | null }) {
  const { texto } = useMesa();
  const movil = useAncho() < 760;
  const enlaces = useMemo(() => leerEnlaces(leerDatos(texto)).filter((e) => incrustar(e)), [texto]);
  const [suelto, setSuelto] = useState<Fuente | null>(null);
  // Si no tiene ninguna, suenan las que se proponen hasta que se diga cuál es.
  const g = useGrabaciones();
  const hallada = propuesta(fila);
  const sinNada = !suelto && !enlaces.length;
  const [busca, setBusca] = useState(false);
  const fuentes: Fuente[] = suelto ? [suelto, ...enlaces] : enlaces.length ? enlaces
    : hallada.videos.map((v) => ({ tipo: 'video', nombre: v.titulo, url: direccion(v), propuesta: v }));
  const [url, setUrl] = useState('');
  // De entrada, la primera que se puede frenar y repetir.
  const puesta = fuentes.find((e) => e.url === url) ?? fuentes.find((e) => e.suelto || escuchable(e)) ?? fuentes[0];
  const que = !puesta ? null : puesta.suelto ? { tipo: 'audio' as const, url: puesta.url } : escuchable(puesta);
  const clave = que ? (que.tipo === 'youtube' ? `${que.id}@${que.desde}` : que.url) : '';

  const caja = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const r = useRef<Reproductor | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [listo, setListo] = useState(false);
  const [suena, setSuena] = useState(false);
  const [fallo, setFallo] = useState('');
  const [ritmo, setRitmo] = useAjuste('escucha-ritmo', 1);
  const [oir, setOir] = useAjuste('oir-acordes', true);
  const [trozo, setTrozo] = useState<{ a: number; b: number | null } | null>(null);

  useEffect(() => {
    r.current = null;
    setListo(false);
    setSuena(false);
    setFallo('');
    setTrozo(null);
    const pon = (x: Reproductor) => {
      r.current = x;
      setListo(true);
    };
    if (que?.tipo === 'audio' && audio.current) pon(deAudio(audio.current));
    if (que?.tipo !== 'youtube' || !caja.current) return;
    return abrirVideo(caja.current, que.id, que.desde, {
      listo: pon,
      cambia: (s) => {
        setSuena(s);
        // Al pulsar en el vídeo se queda él el teclado: se devuelve a la letra.
        if (document.activeElement?.tagName === 'IFRAME') document.querySelector<HTMLElement>('.acordes .letra')?.focus({ preventScroll: true });
      },
      falla: setFallo,
    });
    // `clave` dice todo lo que importa de `que`.
  }, [clave]);
  useEffect(() => { if (listo) r.current?.ritmo(ritmo); }, [ritmo, listo, suena]);
  useEffect(() => {
    grabacion.lista = listo;
    return () => { grabacion.lista = false; };
  }, [listo]);
  // Si empieza la guitarra, calla la grabación; y al revés.
  useEffect(() => {
    if (!suena) return;
    const parar = () => r.current?.parar();
    tomarTurno(parar);
    return () => dejarTurno(parar);
  }, [suena]);
  // El archivo de otra canción no vale para esta.
  useEffect(() => () => { if (suelto) URL.revokeObjectURL(suelto.url); }, [suelto]);
  useEffect(() => { setSuelto(null); setUrl(''); }, [fila.slug]);
  const porBuscar = g.cargado && sinNada && !hallada.videos.length && !buscada(fila) && !g.halladas[fila.slug];
  useEffect(() => {
    if (!porBuscar || almacen.modo === 'prueba') return;
    let vale = true;
    setBusca(true);
    buscar(fila).catch(() => {}).finally(() => vale && setBusca(false));
    return () => { vale = false; setBusca(false); };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [fila.slug, porBuscar]);

  useEffect(() => {
    if (!trozo?.b) return;
    const { a, b } = trozo;
    const t = setInterval(() => {
      const x = r.current;
      if (x?.suena() && (x.ahora() >= b || x.ahora() < a - 1.5)) x.ir(a);
    }, 80);
    return () => clearInterval(t);
  }, [trozo]);

  const alternar = () => {
    const x = r.current;
    if (!x) return;
    if (x.suena()) x.parar();
    else x.tocar();
  };
  const saltar = (s: number) => r.current?.ir(r.current.ahora() + s);
  const repetir = () => {
    const x = r.current;
    if (!x) return;
    const t = Math.max(0, x.ahora() - REFLEJOS);
    if (!trozo) setTrozo({ a: t, b: null });
    else if (trozo.b === null && t > trozo.a + 0.5) {
      setTrozo({ a: trozo.a, b: t });
      x.ir(trozo.a);
      x.tocar();
    } else setTrozo(null);
  };
  const masLento = (d: -1 | 1) => {
    const i = RITMOS.findIndex(([n]) => n === ritmo);
    const n = RITMOS[Math.max(0, Math.min(RITMOS.length - 1, i + d))];
    if (n) setRitmo(n[0]);
  };

  const tecla = useRef<(e: KeyboardEvent) => void>(() => {});
  tecla.current = (e) => {
    const t = e.target as Element;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || t.closest?.('input,textarea,select,[contenteditable=true],dialog,[popover]')) return;
    const haz: Record<string, () => void> = { ' ': alternar, ',': () => saltar(-3), '.': () => saltar(3), t: repetir, T: repetir, '-': () => masLento(-1), '+': () => masLento(1) };
    const f = haz[e.key];
    // En un botón, el espacio es del botón.
    if (!f || !r.current || (e.key === ' ' && t.closest?.('button,a,audio'))) return;
    e.preventDefault();
    f();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => tecla.current(e);
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  const pegar = (t: string) => {
    const e = adivinar(t);
    if (!e || !incrustar(e)) return false;
    if (!enlaces.some((x) => x.url === e.url)) mesa.cambiar(ponerDato(mesa.texto, e.tipo, [...(leerDatos(mesa.texto)[e.tipo] ?? []), valorEnlace(e)]));
    setUrl(e.url);
    return true;
  };
  const esEsta = (v: Video) => {
    // La dirección es la misma: sigue sonando.
    setUrl(direccion(v));
    mesa.reemplazar(conGrabacion(mesa.texto, v, hallada.letras, r.current?.dura()));
    avisar('Ya tiene grabación.', { titulo: 'Deshacer', hacer: () => mesa.deshacer() });
  };
  const noEra = (v: Video) => {
    noEs(fila, v);
    setUrl('');
    avisar('Esa ya no se propone.', { titulo: 'Deshacer', hacer: () => { siEra(fila, v); setUrl(direccion(v)); } });
  };
  const abrirArchivo = (f: File | undefined) => {
    if (!f) return;
    const s: Fuente = { tipo: 'audio', nombre: f.name, url: URL.createObjectURL(f), suelto: true };
    setSuelto(s);
    setUrl(s.url);
  };
  const nombreRitmo = RITMOS.find(([n]) => n === ritmo)?.[1] ?? 'Normal';
  const queRepite = !trozo ? 'Repetir desde aquí' : trozo.b === null ? `Desde ${reloj(trozo.a)}, hasta aquí` : `Repitiendo de ${reloj(trozo.a)} a ${reloj(trozo.b)}. Quitar`;
  const marco = puesta && !que ? incrustar(puesta) : null;

  const elegirFuente = (
    <select aria-label="Qué suena" value={puesta?.url} onChange={(e) => setUrl(e.target.value)}>
      {fuentes.map((e, i) => <option key={e.url} value={e.url}>{e.nombre || TIPOS[e.tipo]}{!e.nombre && i > 0 && fuentes.slice(0, i).some((y) => y.tipo === e.tipo && !y.nombre) ? ` ${i + 1}` : ''}</option>)}
    </select>
  );

  return (
    <aside className="escucha" aria-label="Escuchar y corregir" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); abrirArchivo([...e.dataTransfer.files].find((f) => /^(audio|video)\//.test(f.type))); }}>
      <header><h2>Escuchar</h2><button type="button" className="icono" aria-label="Cerrar" onClick={cerrar}><X size={20} /></button></header>
      <div className="escucha-dentro">
        {que?.tipo === 'youtube' && <div className="video" ref={caja} />}
        {/* biome-ignore lint: es una grabación de la canción, y la letra está al lado */}
        {que?.tipo === 'audio' && <audio ref={audio} src={que.url} controls onPlay={() => setSuena(true)} onPause={() => setSuena(false)} onError={() => setFallo('No se ha podido abrir este audio.')} />}
        {marco && <iframe className={puesta?.tipo === 'spotify' ? 'video de-spotify' : 'video'} src={marco.url} title={puesta?.nombre || (puesta && TIPOS[puesta.tipo])} allow="autoplay; encrypted-media" />}
        {fallo && <p className="nota" role="alert">{fallo}{puesta && !puesta.suelto && <> <a href={puesta.url.replace('/embed/', '/watch?v=')} target="_blank" rel="noreferrer">Abrirlo fuera</a></>}</p>}
        {puesta?.propuesta && <Proponer texto={texto} video={puesta.propuesta} hallada={hallada} esEsta={esEsta} noEs={noEra} ver={(v) => setUrl(direccion(v))} />}
        {sinNada && !fuentes.length && g.cargado && (
          <p className="sin-grabacion"><strong>{busca ? 'Buscándola…' : 'No tiene grabación'}</strong><a className="boton" href={enYoutube(texto, fila.titulo, hallada.letras)} target="_blank" rel="noreferrer"><Search size={17} />Buscarla en YouTube</a></p>
        )}

        {que && !fallo && (
          <>
            <div className="mandos-escucha">
              <button type="button" className="icono" aria-label="Tres segundos atrás" title="Tres segundos atrás (coma)" disabled={!listo} onClick={() => saltar(-3)}><RotateCcw size={19} /></button>
              <button type="button" className="principal tocar" aria-label={suena ? 'Parar' : 'Tocar'} title="Espacio" disabled={!listo} onClick={alternar}>{suena ? <Pause size={22} /> : <Play size={22} />}</button>
              <button type="button" className="icono" aria-label="Tres segundos adelante" title="Tres segundos adelante (punto)" disabled={!listo} onClick={() => saltar(3)}><RotateCw size={19} /></button>
              {movil ? (
                <>
                  <button type="button" className={trozo ? 'repetir puesto' : 'repetir'} aria-label={queRepite} disabled={!listo} onClick={repetir}><Repeat size={17} />{!trozo ? 'Repetir' : trozo.b === null ? 'Hasta aquí' : 'Quitar'}</button>
                  <button type="button" aria-label={`Velocidad: ${nombreRitmo}. Cambiar`} onClick={() => setRitmo(ritmo === 1 ? 0.75 : ritmo === 0.75 ? 0.5 : 1)}>{nombreRitmo}</button>
                </>
              ) : (
                <div className="vistas" role="group" aria-label="Velocidad">
                  {RITMOS.map(([n, t]) => <button type="button" key={n} aria-pressed={ritmo === n} onClick={() => setRitmo(n)}>{t}</button>)}
                </div>
              )}
            </div>
            {!movil && <button type="button" className={trozo ? 'repetir puesto' : 'repetir'} aria-pressed={!!trozo} disabled={!listo} title="Tecla T" onClick={repetir}><Repeat size={17} />{queRepite}</button>}
          </>
        )}
        {fuentes.length > 1 && !puesta?.propuesta && elegirFuente}
        {marco && <p className="nota">{puesta?.tipo === 'spotify' ? 'Spotify' : 'Drive'} no deja frenarlo ni repetir un trozo. Con un vídeo de YouTube, o el audio descargado, sí.</p>}

        <label className="ajuste"><span>Oír cada acorde al ponerlo</span><input type="checkbox" checked={oir} onChange={(e) => setOir(e.target.checked)} /></label>

        <div className="mas-fuentes">
          <input placeholder={fuentes.length ? 'Pega otro enlace' : 'Pega aquí el enlace'} aria-label="Añadir una grabación" inputMode="url"
            onPaste={(e) => { if (pegar(e.clipboardData.getData('text/plain'))) e.preventDefault(); }}
            onKeyDown={(e) => { if (e.key !== 'Enter') return; if (pegar(e.currentTarget.value)) e.currentTarget.value = ''; else avisar('Ese enlace no se puede escuchar aquí.'); }} />
          <button type="button" onClick={() => archivo.current?.click()}><FolderOpen size={17} />Un audio de este aparato</button>
          <input ref={archivo} type="file" accept="audio/*,video/mp4" hidden onChange={(e) => { abrirArchivo(e.target.files?.[0]); e.target.value = ''; }} />
        </div>

        {que && <dl className="atajos solo-teclado">
          {[['Espacio', 'Tocar y parar'], [', y .', 'Tres segundos atrás o adelante'], ['T', 'Repetir un trozo'], ['− y +', 'Más lento, más rápido'], ['← → ↑ ↓', 'Ir de sílaba en sílaba'], ['1 a 9', 'Poner ese acorde de los de abajo']].map(([k, q]) => <div key={k}><dt>{k}</dt><dd>{q}</dd></div>)}
        </dl>}
      </div>
      <footer>
        {fila.estado ? <button type="button" className="principal" onClick={() => hacer(ponerEstado(almacen.cat, [fila.path], ''))}><CheckCheck size={18} />Ya está bien</button> : <span className="tenue">Está lista</span>}
        <span className="hueco-flex" />
        {siguiente && <button type="button" onClick={siguiente}>Siguiente<ChevronRight size={18} /></button>}
      </footer>
    </aside>
  );
}
