import { CalendarHeart, CloudUpload, Download, Inbox, Library, Moon, MoreHorizontal, Plus, Redo2, Search, Settings, Sun, Tags, Undo2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { almacen, recordar, type Ultima, useAlmacen } from './almacen';
import { acompanar, soyLaUnica, useCompaneros, usarAqui } from './companeros';
import { mesa } from './estado';
import type { Replantado } from './motor/juntar';
import { cargarFuentes } from './fuentes';
import { abrirCancion, avisar, avisarFallo, callar, deshacer, enlace, ir, ponerAjuste, publicarSe, rehacer, seguirEnCola, useAjuste, useAncho, useDicho, useRuta } from './navegar';
import { mirarSesion, useSesion } from './sesion';
import { Catalogo } from './ui/Catalogo';
import { Caras } from './ui/Gente';
import { type Accion, Paleta } from './ui/Paleta';
import { Menu, Opcion } from './ui/piezas';
import { Publicar } from './ui/Publicar';

const Cancion = lazy(() => import('./ui/Cancion').then((m) => ({ default: m.Cancion })));
const Traer = lazy(() => import('./ui/Traer').then((m) => ({ default: m.Traer })));
const Navidad = lazy(() => import('./ui/Navidad').then((m) => ({ default: m.Navidad })));
const Repertorio = lazy(() => import('./ui/Repertorio').then((m) => ({ default: m.Repertorio })));
const Etiquetas = lazy(() => import('./ui/Etiquetas').then((m) => ({ default: m.Etiquetas })));
const Buzon = lazy(() => import('./ui/Buzon').then((m) => ({ default: m.Buzon })));
const Ajustes = lazy(() => import('./ui/Ajustes').then((m) => ({ default: m.Ajustes })));

const Portada = lazy(() => import('./ui/Portada').then((m) => ({ default: m.Portada })));

const SITIOS = [
  ['canciones', 'Canciones', Library], ['traer', 'Añadir', Plus], ['navidad', 'Navidad', CalendarHeart],
  ['etiquetas', 'Etiquetas', Tags], ['buzon', 'Buzón', Inbox], ['ajustes', 'Ajustes', Settings],
] as const;
const DE: Record<string, string> = { cancion: 'canciones', repertorio: 'navidad' };

// Al renumerar o mover, la canción abierta y la cola la siguen.
const seguirMesa = almacen.alMover;
almacen.alMover = (mueve) => {
  const antes = mesa.path;
  seguirMesa(mueve);
  seguirEnCola(mueve);
  if (mesa.path && mesa.path !== antes && location.hash.startsWith('#/cancion/')) ir('cancion', mesa.path.replace(/^songs\//, ''), true);
};

/** Lo que ha llegado de otra persona, y qué ha pasado con lo mío. */
function contar(r: Replantado, u: Ultima | null) {
  const n = r.choques.size;
  const titulo = (p: string) => almacen.cat.porPath.get(p)?.titulo ?? '';
  const quien = u?.quien || 'Alguien';
  if (n) return avisar(`${u ? `${quien} ha publicado` : 'Se ha publicado'} algo que tú también has cambiado${n === 1 && titulo([...r.choques.keys()][0]) ? `, en «${titulo([...r.choques.keys()][0])}»` : ''}.`, { titulo: 'Elegir', hacer: () => publicarSe() }, true);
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
  const [oscuro] = useAjuste('oscuro', matchMedia('(prefers-color-scheme: dark)').matches);
  const [notacion] = useAjuste<'ES' | 'EN'>('notacion', 'ES');
  const [fallo, setFallo] = useState('');
  const [paleta, setPaleta] = useState(false);
  const [publica, setPublica] = useState(false);

  const { gente, propuestas, otra } = useCompaneros();
  const propone = sesion.yo?.rol === 'colaborador';

  const abrir = async () => {
    setFallo('');
    if (!(await soyLaUnica())) return;
    almacen.abrir().then((r) => {
      if (r) contar(r, null);
      // Lo que se puede traer tarda más: se va cargando mientras se trabaja.
      setTimeout(() => void cargarFuentes(), 400);
    }, (e: Error) => setFallo(e.message));
  };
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
  useEffect(() => { document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro'; }, [oscuro]);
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
        else (atras ? deshacer : rehacer)();
      }
    };
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, []);

  const pendientes = a.cargado ? a.pendientes().length : 0;
  useEffect(() => {
    const f = () => almacen.persistir();
    const v = () => setPublica(true);
    window.addEventListener('pagehide', f);
    window.addEventListener('ver-pendientes', v);
    return () => {
      window.removeEventListener('pagehide', f);
      window.removeEventListener('ver-pendientes', v);
    };
  }, []);

  const acciones = useMemo((): Accion[] => [
    { titulo: 'Añadir una canción', icono: <Plus size={18} />, mas: 'nueva traer pegar foto pdf enlace importar', hacer: () => ir('traer') },
    { titulo: 'Volver a la última canción', mas: 'seguir editando', hacer: () => { const p = recordar('ultima', ''); if (almacen.leer(p)) abrirCancion(p); } },
    { titulo: 'Canciones por revisar', mas: 'pendientes estado', hacer: () => ir('canciones', 'revisar') },
    { titulo: 'Canciones con acordes por revisar', mas: 'pendientes estado', hacer: () => ir('canciones', 'acordes') },
    { titulo: 'Las que faltan del Word', icono: <Download size={18} />, mas: 'importar cantoral docx', hacer: () => ir('traer', 'word') },
    { titulo: 'LaTeX', icono: <Download size={18} />, mas: 'importar tex', hacer: () => ir('traer', 'latex') },
    { titulo: 'Buscar en doceacordes', icono: <Download size={18} />, mas: 'importar', hacer: () => ir('traer', 'doce') },
    { titulo: 'Repertorios', icono: <CalendarHeart size={18} />, mas: 'packs navidad bloques', hacer: () => ir('navidad') },
    { titulo: 'Villancicos', icono: <CalendarHeart size={18} />, mas: 'navidad especiales clasicos', hacer: () => ir('navidad', 'canciones') },
    { titulo: 'Word de villancicos y cantoral de 2008', icono: <CalendarHeart size={18} />, mas: 'navidad pdf importar', hacer: () => ir('navidad', 'fuentes') },
    { titulo: 'Etiquetas', icono: <Tags size={18} />, hacer: () => ir('etiquetas') },
    { titulo: 'Peticiones y fallitos', icono: <Inbox size={18} />, mas: 'buzon gente app', hacer: () => ir('buzon') },
    { titulo: 'Ajustes', icono: <Settings size={18} />, mas: 'ia copias backups git descargar json', hacer: () => ir('ajustes') },
    { titulo: 'Publicar', icono: <CloudUpload size={18} />, mas: 'guardar subir commit cambios', hacer: () => setPublica(true) },
    { titulo: oscuro ? 'Tema claro' : 'Tema oscuro', icono: oscuro ? <Sun size={18} /> : <Moon size={18} />, hacer: () => ponerAjuste('oscuro', !oscuro) },
    { titulo: `Acordes en ${notacion === 'ES' ? 'C D E' : 'Do Re Mi'}`, mas: 'notacion ingles español', hacer: () => ponerAjuste('notacion', notacion === 'ES' ? 'EN' : 'ES') },
  ], [oscuro, notacion]);

  // Lo que hubiera a medias sigue guardado en este navegador, y al volver a entrar está igual.
  if (sesion.estado === 'fuera') return <Suspense fallback={null}><Portada sesion={sesion} /></Suspense>;
  if (fallo) return <main className="cargando"><p>{fallo}</p><button type="button" onClick={() => void (sesion.estado === 'dentro' ? abrir() : mirar())}>Probar otra vez</button></main>;
  if (otra) return <main className="cargando"><p>Tienes el editor abierto en otra pestaña. Lo que tengas a medias está allí.</p><button type="button" className="principal" onClick={() => void usarAqui().then(abrir)}>Traerlo aquí</button></main>;
  if (!a.cargado) return <main className="cargando"><p>Abriendo el cantoral…</p></main>;

  const activo = DE[sitio] ?? sitio;
  const pantalla = (() => {
    switch (sitio) {
      case 'cancion': return <Cancion path={`songs/${resto}`} />;
      case 'traer': return <Traer lista={resto} />;
      case 'navidad': return <Navidad parte={resto} />;
      case 'repertorio': return <Repertorio key={resto} slug={resto} />;
      case 'etiquetas': return <Etiquetas elegida={resto} />;
      case 'buzon': return <Buzon />;
      case 'ajustes': return <Ajustes />;
      default: return <Catalogo filtro={resto} />;
    }
  })();
  const hacerlo = propone ? 'Proponer' : 'Publicar';
  const nombreP = pendientes ? `${hacerlo} ${pendientes} ${pendientes === 1 ? 'cambio' : 'cambios'}` : 'Todo publicado';
  return (
    <div className={`marco${movil && (sitio === 'cancion' || sitio === 'repertorio') ? ' sin-carril' : ''}`}>
      <nav className="carril" aria-label="Secciones">
        {!movil && <a className="marca-casa" href={enlace('canciones')} aria-label="Editor del cantoral"><img src={`${import.meta.env.BASE_URL}icono.svg`} alt="" width={40} height={40} /></a>}
        {!movil && <button type="button" onClick={() => setPaleta(true)} title="Buscar cualquier cosa (Ctrl+K)"><Search size={21} /><span>Buscar</span></button>}
        {SITIOS.filter(([s]) => !movil || !['etiquetas', 'buzon', 'ajustes'].includes(s)).map(([s, n, Icono]) => (
          <a key={s} href={s === 'canciones' && sitio === 'cancion' ? enlace('canciones', recordar('filtro', '')) : enlace(s)} aria-current={activo === s ? 'page' : undefined}><Icono size={21} /><span>{n}</span>{s === 'buzon' && propuestas > 0 && <b className="cuantos" title="Propuestas por mirar">{propuestas}</b>}</a>
        ))}
        {movil && <button type="button" onClick={() => setPaleta(true)}><Search size={21} /><span>Buscar</span></button>}
        {movil ? (
          <Menu boton={<><span className="con-punto"><MoreHorizontal size={21} />{pendientes > 0 && <i />}</span><span>Más</span></>} etiqueta="Más">
            {(cerrar) => (
              <>
                <Opcion icono={<CloudUpload size={18} />} onClick={() => { cerrar(); setPublica(true); }}>{nombreP}</Opcion>
                {SITIOS.filter(([s]) => ['etiquetas', 'buzon', 'ajustes'].includes(s)).map(([s, n, Icono]) => <Opcion key={s} icono={<Icono size={18} />} nota={s === 'buzon' && propuestas > 0 ? `${propuestas} por mirar` : undefined} onClick={() => { cerrar(); ir(s); }}>{n}</Opcion>)}
                <hr />
                <Opcion icono={<Undo2 size={18} />} disabled={!a.ultimo} onClick={() => { cerrar(); deshacer(); }}>Deshacer</Opcion>
                <Opcion icono={<Redo2 size={18} />} disabled={!a.siguiente} onClick={() => { cerrar(); rehacer(); }}>Rehacer</Opcion>
                <Opcion icono={oscuro ? <Sun size={18} /> : <Moon size={18} />} onClick={() => ponerAjuste('oscuro', !oscuro)}>{oscuro ? 'Tema claro' : 'Tema oscuro'}</Opcion>
              </>
            )}
          </Menu>
        ) : (
          <>
            <span className="hueco-flex" />
            <Caras gente={gente} />
            <button type="button" className={pendientes ? 'publica hay' : 'publica'} onClick={() => setPublica(true)} title={`${nombreP} (Ctrl+S)`}>
              <span className="con-punto"><CloudUpload size={21} />{pendientes > 0 && <b>{pendientes}</b>}</span><span>{hacerlo}</span>
            </button>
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
  useEffect(() => {
    if (!el) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (dicho) el.showPopover();
  }, [el, dicho]);
  return (
    <div ref={setEl} popover="manual" className={dicho?.malo ? 'dicho malo' : 'dicho'} role="status">
      {dicho && <><span>{dicho.texto}</span>{dicho.accion && <button type="button" onClick={() => { const f = dicho.accion?.hacer; callar(); f?.(); }}>{dicho.accion.titulo}</button>}</>}
    </div>
  );
}

