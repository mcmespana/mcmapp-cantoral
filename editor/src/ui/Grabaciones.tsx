/** Las canciones que no tienen grabación, con la que se propone para cada una: se escucha y se dice si es. */
import { ArrowLeft, ArrowUpRight, Check, Headphones, KeyRound, Play, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAlmacen } from '../almacen';
import { buscada, buscar, buscarTodas, noEs, pararBusqueda, propuesta, siEra, useGrabaciones } from '../grabaciones';
import { type Fila, ponerCampo } from '../motor/catalogo';
import { adivinar, escuchable, incrustar, valorEnlace } from '../motor/enlaces';
import { deQuien, direccion, enYoutube, foto, type Hallazgo, ponerGrabaciones, sinDuda, sinGrabacion, soloLetra, type Video } from '../motor/grabaciones';
import { avisar, avisarFallo, enlace, hacer, ponerCon, useAncho, useRuta } from '../navegar';
import { mandaAqui, useSesion } from '../sesion';
import { Proponer } from './escucha/Proponer';
import { abrirVideo, type Reproductor } from './escucha/reproductor';
import { Cabecera, Vacio } from './piezas';

interface Una { f: Fila; h: Hallazgo }

export function Grabaciones() {
  const { cat, modo } = useAlmacen();
  const g = useGrabaciones();
  const manda = mandaAqui(useSesion());
  const movil = useAncho() < 760;
  const [seguras, dudosas, nada] = useMemo(() => {
    const todas = cat.filas.filter(sinGrabacion).map((f): Una => ({ f, h: propuesta(f) }));
    const segura = (x: Una) => sinDuda(x.f, x.h);
    return [todas.filter(segura), todas.filter((x) => x.h.videos.length && !segura(x)), todas.filter((x) => !x.h.videos.length)];
    // `propuesta` sale de `g`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, g]);
  const lista = useMemo(() => (g.cargado ? [...seguras, ...dudosas, ...nada] : []), [g.cargado, seguras, dudosas, nada]);

  const { con } = useRuta();
  const path = con.cancion ? `songs/${con.cancion}` : '';
  // En el móvil es otra pantalla, y con atrás se vuelve a la lista.
  const setPath = (p: string) => ponerCon({ cancion: p.replace(/^songs\//, '') }, movil && p ? 'teclea' : 'calla');
  /** Hasta que no se pide oír una, no se carga YouTube. Luego suenan solas al pasar. */
  const [oir, setOir] = useState(false);
  const donde = useRef(0);
  /** Al quedarse sin propuestas baja al último grupo: las flechas siguen desde donde estaba. */
  const seFue = useRef<{ path: string; i: number } | null>(null);
  const esta = lista.findIndex((x) => x.f.path === path);
  if (esta >= 0) donde.current = esta;
  // La que se acaba de poner sale de la lista: sigue la que ocupa su sitio.
  const una = lista[esta] ?? (path || !movil ? lista[Math.min(donde.current, lista.length - 1)] : undefined);
  const caja = useRef<HTMLDivElement>(null);
  const r = useRef<Reproductor | null>(null);
  const elegir = useCallback((x: Una | undefined, suena = false) => {
    if (!x) return;
    setPath(x.f.path);
    if (suena) setOir(true);
  }, []);
  const [otra, setOtra] = useState('');
  useEffect(() => {
    setOtra('');
    if (una) setPath(una.f.path);
    caja.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [una?.f.path]);
  const video = una?.h.videos.find((v) => v.id === otra) ?? una?.h.videos[0];

  const poner = (cuales: Una[], v?: Video, dura?: number) => {
    hacer(ponerGrabaciones(cat, cuales.map(({ f, h }) => ({ path: f.path, video: v ?? h.videos[0], letras: h.letras, dura }))));
  };
  const esEsta = (v: Video) => una && poner([una], v, r.current?.dura());
  const quitar = (v: Video) => {
    if (!una) return;
    if (una.h.videos.length === 1) seFue.current = { path: una.f.path, i: donde.current };
    noEs(una.f, v);
    setOtra('');
    avisar('Esa ya no se propone.', { titulo: 'Deshacer', hacer: () => { seFue.current = null; siEra(una.f, v); } });
  };
  const pegar = (t: string) => {
    const e = adivinar(t);
    if (!una || !e || !incrustar(e)) return false;
    const y = escuchable(e);
    if (y?.tipo === 'youtube') poner([una], { id: y.id, titulo: e.nombre, canal: '' });
    else hacer(ponerCampo(cat, una.f.path, e.tipo, [valorEnlace(e)], `«${una.f.titulo}» ya tiene grabación`));
    return true;
  };

  const tecla = useRef<(e: KeyboardEvent) => void>(() => {});
  tecla.current = (e) => {
    const t = e.target as Element;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || t.closest?.('input,textarea,select,dialog,[popover]')) return;
    const enBoton = !!t.closest?.('button,a');
    const mueve = (d: number) => {
      const i = seFue.current?.path === una?.f.path && seFue.current ? seFue.current.i + (d > 0 ? 0 : d) : donde.current + d;
      seFue.current = null;
      elegir(lista[Math.max(0, Math.min(lista.length - 1, i))]);
    };
    const haz: Record<string, (() => void) | undefined> = {
      ArrowDown: () => mueve(1), ArrowUp: () => mueve(-1),
      Enter: enBoton || !video ? undefined : () => esEsta(video),
      Delete: video && (() => quitar(video)), Backspace: video && (() => quitar(video)),
      ' ': enBoton || !video ? undefined : () => {
        if (!oir) return setOir(true);
        if (r.current?.suena()) r.current.parar();
        else r.current?.tocar();
      },
    };
    const f = haz[e.key];
    if (!f) return;
    e.preventDefault();
    f();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => tecla.current(e);
    window.addEventListener('keydown', f);
    return () => { window.removeEventListener('keydown', f); pararBusqueda(); };
  }, []);

  // Con clave, la que se abre sin propuesta se busca en el momento.
  const [busca, setBusca] = useState(false);
  const falta = g.clave && !g.agotada && !g.va && una && !una.h.videos.length && !buscada(una.f) ? una.f : null;
  useEffect(() => {
    if (!falta) return;
    let vale = true;
    // Al pasar deprisa con las flechas no se gasta una búsqueda en cada una.
    const t = setTimeout(() => {
      setBusca(true);
      buscar(falta).catch(avisarFallo).finally(() => vale && setBusca(false));
    }, 700);
    return () => { vale = false; clearTimeout(t); setBusca(false); };
  }, [falta?.path]);
  const porBuscar = nada.filter((x) => !buscada(x.f));

  const grupo = (id: string, titulo: string, de: string, xs: Una[], boton?: React.ReactNode) => xs.length > 0 && (
    <section role="group" aria-labelledby={id}>
      <header><div><h2 id={id}>{titulo} <small>{xs.length}</small></h2><p>{de}</p></div>{boton}</header>
      {xs.map(({ f, h }) => {
        const [v] = h.videos;
        return (
          <div key={f.path} role="option" id={`g-${f.path}`} aria-selected={f === una?.f} tabIndex={-1} className="una-sin" onClick={() => elegir({ f, h }, true)}>
            {v ? <img src={foto(v)} alt="" loading="lazy" width={96} height={54} /> : <i><Headphones size={19} /></i>}
            <span><strong>{f.titulo}</strong><small>{v ? deQuien(v) : f.autor || f.categoria.nombre}</small></span>
          </div>
        );
      })}
    </section>
  );

  return (
    <div className="pagina">
      <Cabecera seccion="buzon" titulo="Sin grabación" antes={<a className="boton icono" href={enlace('buzon', 'cantoral')} aria-label="Volver al buzón"><ArrowLeft size={20} /></a>} />
      {!g.cargado ? <p className="nota con-margen">Mirando cuáles faltan…</p> : !lista.length ? <Vacio titulo="Todas tienen grabación" /> : (
        <div className="sin-grabaciones">
          <div className="rollo" ref={caja} role="listbox" tabIndex={0} aria-label="Canciones sin grabación" aria-activedescendant={una && `g-${una.f.path}`}>
            {grupo('g-seguras', 'Seguras', 'De quien la canta y con el mismo título.', seguras,
              <button type="button" onClick={() => poner(seguras)}><Check size={18} />{seguras.length === 1 ? 'Ponerla' : `Poner las ${seguras.length}`}</button>)}
            {grupo('g-dudosas', 'Por escuchar', 'Escúchala y di si es.', dudosas)}
            {grupo('g-nada', 'Sin encontrar', g.va ? `Buscando, van ${g.va.hechas} de ${g.va.de}.` : g.agotada ? 'Por hoy no quedan búsquedas en YouTube. Mañana, más.' : g.clave || !manda || modo === 'prueba' ? 'Búscala tú y pega el enlace.' : 'Con una clave gratuita de Google se buscan solas.', nada,
              g.va ? <button type="button" onClick={pararBusqueda}>Parar</button>
                : g.clave && !g.agotada ? porBuscar.length > 0 && <button type="button" onClick={() => buscarTodas(porBuscar.map((x) => x.f)).catch(avisarFallo)}><Search size={17} />Buscar {porBuscar.length === 1 ? 'la que falta' : `las ${porBuscar.length}`}</button>
                  : !g.clave && manda && modo !== 'prueba' && <a className="boton" href={enlace('ajustes', 'sistema/youtube')}><KeyRound size={17} />Poner la clave</a>)}
          </div>
          {una && (
            <aside className="mirador" aria-label={una.f.titulo}>
              <div className="se-oye">
                {video && (oir ? <Pantalla key={video.id} v={video} mando={r} volver={() => caja.current?.focus({ preventScroll: true })} />
                  : <button type="button" className="video poster" aria-label={`Escuchar ${video.titulo}`} onClick={() => setOir(true)}><img src={foto(video).replace('mqdefault', 'hqdefault')} alt="" /><i><Play size={30} /></i></button>)}
                <header><h2>{una.f.titulo}</h2><small>{[una.f.autor, una.f.categoria.nombre].filter(Boolean).join(', ')}</small><a className="boton icono" href={enlace('cancion', una.f.path.replace(/^songs\//, ''))} aria-label="Abrir la canción" title="Abrir la canción"><ArrowUpRight size={20} /></a></header>
                {video ? <Proponer texto={una.f.texto} video={video} hallada={una.h} esEsta={esEsta} noEs={quitar} ver={(v) => { setOtra(v.id); setOir(true); }} teclas={!movil} />
                  : busca && <p className="nota">Buscándola en YouTube…</p>}
                <div className={video ? 'a-mano' : 'a-mano sola'}>
                  <input key={una.f.path} placeholder={video ? 'Pega otro enlace' : 'Pega el enlace'} aria-label="Pegar un enlace" inputMode="url"
                    onPaste={(e) => { if (pegar(e.clipboardData.getData('text/plain'))) e.preventDefault(); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !pegar(e.currentTarget.value)) avisar('Ese enlace no se puede escuchar aquí.'); }} />
                  <a className={video ? 'boton' : 'boton principal'} href={enYoutube(una.f.texto, una.f.titulo, una.h.letras)} target="_blank" rel="noreferrer"><Search size={17} />Buscar en YouTube</a>
                </div>
              </div>
              <pre className="su-letra" tabIndex={0} aria-label="La letra">{soloLetra(una.f.texto)}</pre>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function Pantalla({ v, mando, volver }: { v: Video; mando: React.RefObject<Reproductor | null>; volver: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const [fallo, setFallo] = useState('');
  useEffect(() => {
    if (!caja.current) return;
    const cierra = abrirVideo(caja.current, v.id, 0, {
      listo: (r) => { mando.current = r; r.tocar(); },
      // Al pulsar en el vídeo se queda él el teclado: se devuelve a la lista.
      cambia: () => { if (document.activeElement?.tagName === 'IFRAME') volver(); },
      falla: setFallo,
    });
    return () => { mando.current = null; cierra(); };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [v.id]);
  return <><div className="video" ref={caja} />{fallo && <p className="nota" role="alert">{fallo} <a href={direccion(v).replace('/embed/', '/watch?v=')} target="_blank" rel="noreferrer">Abrirlo fuera</a></p>}</>;
}
