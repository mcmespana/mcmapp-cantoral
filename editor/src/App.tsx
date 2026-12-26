import { CalendarHeart, CaseSensitive, CloudUpload, Download, Headphones, History, Inbox, MicVocal, MonitorDown, Moon, MoreHorizontal, Plus, Redo2, RefreshCw, Search, Settings, Sun, Tags, Undo2 } from 'lucide-react';
import { lazy, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { almacen, COMO_VA, recordar, red, type Ultima, useAlmacen } from './almacen';
import { acompanar, deCamino, tomarSitio, useCompaneros, usarAqui } from './companeros';
import { tinte } from './colores';
import { mesa } from './estado';
import type { Replantado } from './motor/juntar';
import { etiquetas } from './motor/catalogo';
import { eventos, repertorios } from './motor/repertorios';
import { cargarFuentes } from './fuentes';
import { abrirCancion, abrirDeFuera, alCatalogo, avisar, avisarFallo, callar, deshacer, enlace, ir, ponerAjuste, publicarSe, rehacer, seguirEnCola, useAjuste, useAncho, useDicho, useOscuro, useRuta } from './navegar';
import { actualizar, useInstalada } from './instalada';
import { type Seccion, SECCIONES } from './secciones';
import { comparteAqui, FALLOS_GOOGLE, mirarSesion, seLeOfrece, useSesion } from './sesion';
import { Catalogo } from './ui/Catalogo';
import { Laminas } from './ui/Escalera';
import { Caras } from './ui/Gente';
import { cuandoFue, pedirInstalar } from './ui/Instalada';
import { hayCoros, laMesa, useCoros } from './coros';
import { type Accion, Paleta } from './ui/Paleta';
import { Menu, Opcion } from './ui/piezas';
import { Publicar } from './ui/Publicar';

const Cancion = lazy(() => import('./ui/Cancion').then((m) => ({ default: m.Cancion })));
const Traer = lazy(() => import('./ui/Traer').then((m) => ({ default: m.Traer })));
const Eventos = lazy(() => import('./ui/Eventos').then((m) => ({ default: m.Eventos })));
const Repertorio = lazy(() => import('./ui/Repertorio').then((m) => ({ default: m.Repertorio })));
const Coros = lazy(() => import('./ui/Coros').then((m) => ({ default: m.Coros })));
const Playlist = lazy(() => import('./ui/Playlist').then((m) => ({ default: m.Playlist })));
const Etiquetas = lazy(() => import('./ui/Etiquetas').then((m) => ({ default: m.Etiquetas })));
const Buzon = lazy(() => import('./ui/Buzon').then((m) => ({ default: m.Buzon })));
const Grabaciones = lazy(() => import('./ui/Grabaciones').then((m) => ({ default: m.Grabaciones })));
const Publicaciones = lazy(() => import('./ui/Publicaciones').then((m) => ({ default: m.Publicaciones })));
const Ajustes = lazy(() => import('./ui/Ajustes').then((m) => ({ default: m.Ajustes })));

const Portada = lazy(() => import('./ui/portada/Portada').then((m) => ({ default: m.Portada })));

// En el móvil caben tres abajo; lo demás está en «Más».
const ABAJO: Seccion[] = ['canciones', 'eventos', 'traer'];
const ARRIBA: Seccion[] = ['canciones', 'eventos', 'coros', 'etiquetas', 'traer', 'buzon'];
const DE: Record<string, string> = { cancion: 'canciones', repertorio: 'eventos', playlist: 'coros', grabaciones: 'buzon' };

/** Los enlaces de cuando solo había Navidad. */
function deAntes(sitio: string, resto: string) {
  if (sitio !== 'navidad') return;
  const [id, anio] = recordar('edicion', '').split('|');
  if (resto === 'fuentes') ir('traer', 'navidad', true);
  else ir('eventos', id && anio ? `${id}/${anio}${resto === 'canciones' ? '/canciones' : ''}` : '', true);
}

// Al renumerar o mover, la canción abierta y la cola la siguen.
const seguirMesa = almacen.alMover;
almacen.alMover = (mueve) => {
  const antes = mesa.path;
  seguirMesa(mueve);
  seguirEnCola(mueve);
  if (mesa.path && mesa.path !== antes && location.hash.startsWith('#/cancion/')) ir('cancion', mesa.path.replace(/^songs\//, ''), true);
};

/** Lo que ha llegado de otra persona, y qué ha pasado con lo mío. */
let dichos = new Set<string>();
function contar(r: Replantado, u: Ultima | null) {
  // Lo que se comparte llega cada pocos segundos: cada cosa se dice una vez.
  const nuevos = [...r.choques.keys()].filter((p) => !almacen.comparte || !dichos.has(p));
  dichos = new Set(r.choques.keys());
  const n = nuevos.length;
  const titulo = (p: string) => almacen.cat.porPath.get(p)?.titulo ?? '';
  const quien = u?.quien || 'Alguien';
  if (n && almacen.comparte) return avisar(`Otra persona ha cambiado lo mismo que tú${n === 1 && titulo(nuevos[0]) ? ` en «${titulo(nuevos[0])}»` : ''}.`, { titulo: 'Elegir', hacer: () => publicarSe() }, true);
  if (n) return avisar(`${u ? `${quien} ha publicado` : 'Se ha publicado'} algo que tú también has cambiado${n === 1 && titulo(nuevos[0]) ? `, en «${titulo(nuevos[0])}»` : ''}.`, { titulo: 'Elegir', hacer: () => publicarSe() }, true);
  const [nueva] = r.renumeradas;
  if (nueva) return avisar(`Su número ya lo tenía otra: «${titulo(nueva[1])}» pasa al ${almacen.cat.porPath.get(nueva[1])?.numero ?? 'final'}.`);
  if (r.restauradas.length) return avisar(`«${titulo(r.restauradas[0])}» no se borra: alguien la acaba de cambiar.`, undefined, true);
  if (u) avisar(`${quien} ha publicado: ${u.mensaje}.${r.juntadas.length ? ' Está juntado con lo tuyo.' : ''}`);
}

export function App() {
  const a = useAlmacen();
  const sesion = useSesion();
  const { sitio, resto } = useRuta();
  const dicho = useDicho();
  const movil = useAncho() < 760;
  const [oscuro, ponerOscuro] = useOscuro();
  const [letra] = useAjuste<'normal' | 'grande'>('letra', 'normal');
  const [notacion] = useAjuste<'ES' | 'EN'>('notacion', 'ES');
  const [fallo, setFallo] = useState('');
  const [paleta, setPaleta] = useState(false);
  const [publica, setPublica] = useState(false);
  const [portada, setPortada] = useState(false);

  const { gente, propuestas, envio, otra } = useCompaneros();
  const propone = sesion.yo?.rol === 'colaborador';
  const app = useInstalada();
  const sinRed = red.cortada;
  const conCoros = hayCoros(sesion);
  const { coros, listas } = useCoros();

  const abrir = async () => {
    setFallo('');
    if (!(await tomarSitio(comparteAqui(sesion)))) return;
    almacen.abrir().then((r) => {
      if (r) contar(r, null);
      // Lo que se puede traer tarda más: se va cargando mientras se trabaja.
      setTimeout(() => void cargarFuentes(), 400);
    }, (e: Error) => setFallo(e.message));
  };
  // Al volver de vincular la cuenta de Google.
  useEffect(() => {
    if (sesion.estado !== 'dentro' || !location.search) return;
    const q = new URLSearchParams(location.search);
    const porque = FALLOS_GOOGLE[q.get('fallo') ?? ''];
    if (q.get('hecho') === 'google') avisar('Hecho. Ya puedes entrar con tu cuenta de Google.');
    else if (porque) avisar(porque, undefined, true);
    else return;
    history.replaceState(null, '', location.pathname + location.hash);
  }, [sesion.estado]);
  // Se trabaja en la pestaña que se mira.
  useEffect(() => {
    if (!otra) return;
    let va = false;
    const aqui = () => { if (!va && !document.hidden) { va = true; void usarAqui().then(abrir); } };
    window.addEventListener('focus', aqui);
    window.addEventListener('pointerdown', aqui);
    document.addEventListener('visibilitychange', aqui);
    return () => {
      window.removeEventListener('focus', aqui);
      window.removeEventListener('pointerdown', aqui);
      document.removeEventListener('visibilitychange', aqui);
    };
  }, [otra]);
  const mirar = () => {
    setFallo('');
    mirarSesion().catch((e: Error) => setFallo(e.message));
  };
  useEffect(mirar, []);
  useEffect(() => { if (sesion.estado === 'dentro') void abrir(); }, [sesion.estado]);
  useEffect(() => {
    if (a.modo !== 'servidor' || !a.cargado) return;
    if (a.nube || propone) return;
    // Lo último de GitHub, por si alguien ha publicado desde otro sitio.
    fetch('/api/git/pull', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (j?.changed) almacen.abrir().catch(avisarFallo);
    }).catch(() => {});
  }, [a.modo, a.nube, a.cargado, propone]);
  useEffect(() => (a.cargado ? acompanar(contar) : undefined), [a.cargado]);
  const iba = useRef(false);
  useEffect(() => {
    if (!envio) return;
    const ver = { titulo: 'Ver', hacer: () => ir('publicaciones') };
    if (iba.current && envio.estado === 'listo') avisar('Lo publicado ya está en las apps.');
    if (iba.current && (envio.estado === 'fallo' || envio.estado === 'parado')) avisar('Lo último publicado no ha llegado a las apps.', ver, true);
    iba.current = deCamino(envio);
  }, [envio]);
  // Un corte de un segundo no se cuenta.
  const cortado = useRef(false);
  useEffect(() => {
    if (!a.cargado) return;
    if (!sinRed) {
      if (cortado.current) avisar('Ya hay conexión otra vez.');
      cortado.current = false;
      return;
    }
    const t = setTimeout(() => {
      cortado.current = true;
      avisar(`Sin conexión${a.deCopia ? `: estas son las canciones de ${cuandoFue(a.deCopia)}` : ''}. Puedes seguir: lo que cambies se queda aquí y se junta con lo demás al volver.`);
    }, a.deCopia ? 0 : 2500);
    return () => clearTimeout(t);
  }, [a, a.cargado, a.deCopia, sinRed]);
  useEffect(() => { if (app.nueva) avisar('Hay una versión nueva del editor.', { titulo: 'Actualizar', hacer: actualizar }); }, [app.nueva]);
  useEffect(() => { if (a.guardado === 'no' && !red.cortada && !a.pendientes().some((p) => p.choque)) avisar(`Sin guardar todavía: ${a.porque}`, undefined, true); }, [a, a.guardado, a.porque]);
  useEffect(() => {
    const raiz = document.documentElement;
    raiz.dataset.tema = oscuro ? 'oscuro' : 'claro';
    // La barra del navegador del móvil, del mismo color que la página.
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(raiz).getPropertyValue('--fondo').trim());
  }, [oscuro]);
  useEffect(() => { document.documentElement.dataset.letra = letra; }, [letra]);
  useEffect(() => { deAntes(sitio, resto); }, [sitio, resto]);
  useEffect(() => { if (a.cargado && sitio === 'abrir') abrirDeFuera(resto); }, [a.cargado, sitio, resto]);
  useEffect(() => { if (a.sinSitio) avisar('Este navegador no deja guardar: si recargas, pierdes lo que no hayas publicado.', undefined, true); }, [a.sinSitio]);

  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'k') {
        e.preventDefault();
        setPaleta(true);
        return;
      }
      if (mod && k === 's') {
        e.preventDefault();
        setPublica(true);
        return;
      }
      if (e.defaultPrevented || (e.target as Element).closest('input,textarea,select,.cm-editor,dialog')) return;
      if (e.key === '/' && !mod) {
        e.preventDefault();
        setPaleta(true);
      } else if (mod && (k === 'z' || k === 'y')) {
        e.preventDefault();
        const atras = k === 'z' && !e.shiftKey;
        // En una canción se deshace lo suyo; si no le queda nada, lo de fuera.
        if (location.hash.startsWith('#/cancion/') && (atras ? mesa.puedeDeshacer : mesa.puedeRehacer)) (atras ? mesa.deshacer : mesa.rehacer)();
        else if (location.hash.startsWith('#/playlist/')) (atras ? laMesa()?.deshacer : laMesa()?.rehacer)?.();
        else (atras ? deshacer : rehacer)();
      }
    };
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, []);

  const pendientes = a.cargado ? a.pendientes().length : 0;
  useEffect(() => {
    const f = () => { almacen.persistir(); almacen.guardarYa(); almacen.copiar(); };
    const v = () => setPublica(true);
    window.addEventListener('pagehide', f);
    document.addEventListener('visibilitychange', f);
    window.addEventListener('ver-pendientes', v);
    return () => {
      window.removeEventListener('pagehide', f);
      document.removeEventListener('visibilitychange', f);
      window.removeEventListener('ver-pendientes', v);
    };
  }, []);

  const acciones = useMemo((): Accion[] => [
    { titulo: 'Añadir una canción', icono: <Plus size={18} />, mas: 'nueva traer pegar foto pdf enlace importar', hacer: () => ir('traer') },
    { titulo: 'Volver a la última canción', icono: <History size={18} />, mas: 'seguir editando', hacer: () => { const p = recordar('ultima', ''); if (almacen.leer(p)) abrirCancion(p); } },
    { titulo: 'Canciones por revisar', icono: <i className="punto-estado e-revisar" />, mas: 'pendientes estado', hacer: () => ir('canciones', 'revisar') },
    { titulo: 'Canciones con acordes por revisar', icono: <i className="punto-estado e-acordes" />, mas: 'pendientes estado', hacer: () => ir('canciones', 'acordes') },
    { titulo: 'Las que faltan del Word', icono: <Download size={18} />, mas: 'importar cantoral docx', hacer: () => ir('traer', 'word') },
    { titulo: 'LaTeX', icono: <Download size={18} />, mas: 'importar tex', hacer: () => ir('traer', 'latex') },
    { titulo: 'Buscar en doceacordes', icono: <Download size={18} />, mas: 'importar', hacer: () => ir('traer', 'doce') },
    { titulo: 'Eventos', icono: <CalendarHeart size={18} />, mas: 'repertorios packs navidad pascua concierto bloques', hacer: () => ir('eventos') },
    ...(conCoros ? [{ titulo: 'Coros', icono: <MicVocal size={18} />, mas: 'playlists listas codigo compartir cantado misa domingo', hacer: () => ir('coros') }, ...Object.entries(coros).map(([id, c]) => ({ titulo: `Playlist nueva para ${c.name}`, icono: <Plus size={18} />, mas: 'coro lista', hacer: () => ir('playlist', 'nueva', false, { coro: id }) }))] : []),
    { titulo: 'Word de villancicos y cantoral de 2008', icono: <Download size={18} />, mas: 'navidad pdf importar', hacer: () => ir('traer', 'navidad') },
    { titulo: 'Etiquetas', icono: <Tags size={18} />, hacer: () => ir('etiquetas') },
    { titulo: 'Peticiones y fallitos', icono: <Inbox size={18} />, mas: 'buzon gente app correo propuestas', hacer: () => ir('buzon') },
    { titulo: 'Buscar las grabaciones que faltan', icono: <Headphones size={18} />, mas: 'video youtube audio sin', hacer: () => ir('grabaciones') },
    { titulo: 'Ajustes', icono: <Settings size={18} />, mas: 'menu cuenta tema', hacer: () => ir('ajustes') },
    ...(app.sePuede && !app.instalada ? [{ titulo: 'Instalar el editor como aplicación', icono: <MonitorDown size={18} />, mas: 'app icono escritorio pwa', hacer: pedirInstalar }] : []),
    ...(app.nueva ? [{ titulo: 'Actualizar el editor', icono: <RefreshCw size={18} />, mas: 'version nueva recargar', hacer: actualizar }] : []),
    { titulo: 'Publicar', icono: <CloudUpload size={18} />, mas: 'guardar subir commit cambios', hacer: () => setPublica(true) },
    ...(a.comparte ? [{ titulo: 'Publicaciones', icono: <SECCIONES.publicaciones.Icono size={18} />, mas: 'envios github apps como va', hacer: () => ir('publicaciones') }] : []),
    { titulo: oscuro ? 'Tema claro' : 'Tema oscuro', icono: oscuro ? <Sun size={18} /> : <Moon size={18} />, hacer: () => ponerOscuro(!oscuro) },
    { titulo: `Acordes en ${notacion === 'ES' ? 'C D E' : 'Do Re Mi'}`, icono: <CaseSensitive size={18} />, mas: 'notacion ingles español', hacer: () => ponerAjuste('notacion', notacion === 'ES' ? 'EN' : 'ES') },
  ], [oscuro, notacion, a.comparte, app, conCoros, coros]);

  // Lo que se ve en la pestaña y en el historial del navegador.
  useEffect(() => {
    const nombre = !a.cargado || otra ? '' : sitio === 'cancion' ? a.cat.porPath.get(`songs/${resto}`)?.titulo
      : sitio === 'repertorio' ? repertorios(a.cat.archivos).find((p) => p.slug === resto)?.title
        : sitio === 'eventos' && resto.includes('/') ? `${eventos(a.cat.archivos)[resto.split('/')[0]]?.title ?? 'Evento'} ${resto.split('/')[1]}`
          : sitio === 'playlist' ? (listas[resto]?.name || 'Playlist')
          : sitio === 'coros' && coros[resto.split('/')[0]] ? coros[resto.split('/')[0]].name
          : sitio === 'etiquetas' && resto ? etiquetas(a.cat).find((e) => e.slug === resto)?.label
            : SECCIONES[sitio as Seccion]?.nombre;
    document.title = nombre ? `${nombre} - Cantoral` : 'Editor del cantoral';
  }, [a.cargado, a.cat, otra, sitio, resto, coros, listas]);
  useEffect(() => {
    const f = () => { setPaleta(false); setPublica(false); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);

  // Las demás pantallas se traen sin prisa: la primera vez que se abren, ya están.
  useEffect(() => {
    if (!a.cargado) return;
    const id = setTimeout(() => { for (const trae of [() => import('./ui/Cancion'), () => import('./ui/Eventos'), () => import('./ui/Repertorio'), () => import('./ui/Traer')]) trae().catch(() => {}); }, 1200);
    return () => clearTimeout(id);
  }, [a.cargado]);

  // Lo que hubiera a medias sigue guardado en este navegador, y al volver a entrar está igual.
  const pide = sesion.estado === 'fuera' ? 'entrar' : sesion.estado === 'dentro' && seLeOfrece(sesion.yo) ? 'mio' : '';
  if (pide && !portada) setPortada(true);
  // La portada se queda encima mientras el editor se abre, y se va ella sola.
  const con = (x: ReactNode) => <>{portada && <Suspense fallback={null}><Portada sesion={sesion} pide={pide} listo={a.cargado || !!fallo || otra} cerrar={() => setPortada(false)} /></Suspense>}{x}</>;
  if (pide) return con(null);
  if (fallo) return con(<main className="cargando"><p>{fallo}</p><button type="button" onClick={() => void (sesion.estado === 'dentro' ? abrir() : mirar())}>Probar otra vez</button></main>);
  if (otra) return con(<main className="cargando"><p>Estás en el editor en otra pestaña.</p><button type="button" className="principal">Seguir aquí</button></main>);
  if (!a.cargado) return con(<main className="cargando"><Laminas clase="abriendo" /><p>Abriendo el cantoral…</p></main>);

  const activo = DE[sitio] ?? sitio;
  const pantalla = (() => {
    switch (sitio) {
      case 'cancion': return <Cancion path={`songs/${resto}`} />;
      case 'abrir': return null;
      case 'traer': return <Traer lista={resto} />;
      case 'eventos': return <Eventos parte={resto} />;
      case 'repertorio': return <Repertorio key={resto} slug={resto} />;
      case 'coros': return conCoros ? <Coros parte={resto} /> : <Catalogo filtro="" />;
      case 'playlist': return conCoros ? <Playlist codigo={resto} /> : <Catalogo filtro="" />;
      case 'etiquetas': return <Etiquetas elegida={resto} />;
      case 'buzon': return <Buzon parte={resto} />;
      case 'grabaciones': return <Grabaciones />;
      case 'publicaciones': return <Publicaciones />;
      case 'ajustes': return <Ajustes parte={resto} />;
      default: return <Catalogo filtro={resto} />;
    }
  })();
  const hacerlo = propone ? 'Proponer' : 'Publicar';
  const nombreP = pendientes ? `${hacerlo} ${pendientes} ${pendientes === 1 ? 'cambio' : 'cambios'}` : 'Todo publicado';
  const boton = (s: Seccion) => {
    const { nombre, Icono, color } = SECCIONES[s];
    return (
      <a key={s} className="tinte" style={tinte(color)} href={s === 'canciones' && sitio !== s ? alCatalogo() : enlace(s)} aria-current={activo === s ? 'page' : undefined}>
        <Icono size={21} /><span>{nombre}</span>{s === 'buzon' && propuestas > 0 && <b className="cuantos" title="Propuestas por mirar">{propuestas}</b>}
      </a>
    );
  };
  const vaMal = !!envio && !deCamino(envio) && envio.estado !== 'listo' || envio?.estado === 'espera';
  return con(
    <div className={`marco${movil && (sitio === 'cancion' || sitio === 'repertorio' || sitio === 'playlist') ? ' sin-carril' : ''}`}>
      <nav className="carril" aria-label="Secciones">
        {!movil && <a className="marca-casa" href={enlace('canciones')} aria-label="Editor del cantoral"><Laminas /></a>}
        {(movil ? ABAJO : ARRIBA.filter((s) => s !== 'coros' || conCoros)).map(boton)}
        {movil ? (
          <>
            <button type="button" onClick={() => setPaleta(true)}><Search size={21} /><span>Buscar</span></button>
            <Menu boton={<><span className="con-punto"><MoreHorizontal size={21} />{(pendientes > 0 || propuestas > 0 || vaMal || app.nueva || sinRed) && <i />}</span><span>Más</span></>} etiqueta="Más">
              {(cerrar) => (
                <>
                  {app.nueva && <Opcion icono={<RefreshCw size={18} />} nota="Hay una versión nueva" onClick={actualizar}>Actualizar</Opcion>}
                  <Opcion icono={<CloudUpload size={18} />} nota={sinRed ? 'Sin conexión' : undefined} onClick={() => { cerrar(); setPublica(true); }}>{nombreP}</Opcion>
                  {a.comparte && <Opcion icono={<span className="de-seccion tinte" style={tinte(SECCIONES.publicaciones.color)}><SECCIONES.publicaciones.Icono size={18} /></span>} nota={envio ? COMO_VA[envio.estado] : undefined} onClick={() => { cerrar(); ir('publicaciones'); }}>Publicaciones</Opcion>}
                  {([...(conCoros ? ['coros' as const] : []), 'etiquetas', 'buzon', 'ajustes'] as const).map((s) => { const { nombre, Icono, color } = SECCIONES[s]; return <Opcion key={s} icono={<span className="de-seccion tinte" style={tinte(color)}><Icono size={18} /></span>} nota={s === 'buzon' && propuestas > 0 ? `${propuestas} por mirar` : undefined} onClick={() => { cerrar(); ir(s); }}>{nombre}</Opcion>; })}
                  {app.sePuede && !app.instalada && <Opcion icono={<MonitorDown size={18} />} onClick={() => { cerrar(); pedirInstalar(); }}>Instalar como aplicación</Opcion>}
                  <hr />
                  <Opcion icono={<Undo2 size={18} />} disabled={!a.ultimo} onClick={() => { cerrar(); deshacer(); }}>Deshacer</Opcion>
                  <Opcion icono={<Redo2 size={18} />} disabled={!a.siguiente} onClick={() => { cerrar(); rehacer(); }}>Rehacer</Opcion>
                  <Opcion icono={oscuro ? <Sun size={18} /> : <Moon size={18} />} onClick={() => ponerOscuro(!oscuro)}>{oscuro ? 'Tema claro' : 'Tema oscuro'}</Opcion>
                </>
              )}
            </Menu>
          </>
        ) : (
          <>
            <span className="hueco-flex" />
            {app.nueva && <button type="button" className="icono version-nueva" onClick={actualizar} aria-label="Actualizar el editor" title="Hay una versión nueva: actualizar"><RefreshCw size={21} /></button>}
            <Caras gente={gente} />
            <button type="button" className="icono" onClick={() => setPaleta(true)} aria-label="Buscar cualquier cosa" title="Buscar cualquier cosa (Ctrl+K)"><Search size={21} /></button>
            <a className="icono tinte" style={tinte(SECCIONES.ajustes.color)} href={enlace('ajustes')} aria-label="Ajustes" title="Ajustes" aria-current={activo === 'ajustes' ? 'page' : undefined}><Settings size={21} /></a>
            {sinRed ? <span className="guardado sin-red" role="status" title="Lo que cambies se queda en este aparato y se guarda solo al volver la conexión">Sin conexión</span> : a.comparte && <span className={`guardado ${a.guardado}`} role="status" title={a.porque || undefined}>{a.guardado === 'si' ? 'Guardado' : a.guardado === 'no' ? 'Sin guardar' : 'Guardando…'}</span>}
            {/* Publicar y por dónde va lo publicado, en una sola pieza. */}
            <span className={pendientes ? 'publica hay' : 'publica'}>
              <button type="button" onClick={() => setPublica(true)} title={`${nombreP} (Ctrl+S)`}><CloudUpload size={21} /><span>{hacerlo}</span>{pendientes > 0 && <b>{pendientes}</b>}</button>
              {a.comparte && <a href={enlace('publicaciones')} aria-label={`Publicaciones${envio ? `. ${COMO_VA[envio.estado]}` : ''}`} title={`Publicaciones${envio ? `: ${COMO_VA[envio.estado]}` : ''}`} aria-current={activo === 'publicaciones' ? 'page' : undefined}><span className="con-punto"><SECCIONES.publicaciones.Icono size={20} />{envio && (vaMal || deCamino(envio)) && <i className={vaMal ? 'mal' : 'va'} />}</span></a>}
            </span>
          </>
        )}
      </nav>
      <main className="pantalla"><Suspense fallback={<div className="cargando" />}>{pantalla}</Suspense></main>
      {paleta && <Paleta acciones={acciones} cerrar={() => setPaleta(false)} />}
      {publica && <Publicar cerrar={() => setPublica(false)} />}
      <Dicho dicho={dicho} />
    </div>
  );
}

/** En la capa de arriba, para que también se vea con un diálogo abierto. */
function Dicho({ dicho }: { dicho: ReturnType<typeof useDicho> }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  // Mientras se va, sigue diciendo lo mismo.
  const ultimo = useRef(dicho);
  if (dicho) ultimo.current = dicho;
  const d = ultimo.current;
  useEffect(() => {
    if (!el) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (dicho) el.showPopover();
  }, [el, dicho]);
  return (
    <div ref={setEl} popover="manual" className={d?.malo ? 'dicho malo' : 'dicho'} role="status">
      {d && <><span>{d.texto}</span>{d.accion && <button type="button" onClick={() => { const f = d.accion?.hacer; callar(); f?.(); }}>{d.accion.titulo}</button>}</>}
    </div>
  );
}

