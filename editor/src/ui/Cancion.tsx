/** Una canción: letra con acordes, ChordPro, hoja de verdad y todo lo suyo. */
import {
  AlertTriangle, ArrowLeft, CaseSensitive, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, FileText, FoldVertical, Headphones, History, Keyboard, Link2, MoreHorizontal, PanelLeft, Redo2, Sparkles, Trash2, Undo, Undo2,
} from 'lucide-react';
import { Fragment, lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { almacen, recordar, useAlmacen } from '../almacen';
import { tinteCategoria } from '../colores';
import { mesa, useMesa } from '../estado';
import { mostrar, type Notacion, transportarTono } from '../motor/acordes';
import { dato, tienePartitura, transportarCancion } from '../motor/cancion';
import { type Catalogo, ESTADOS, moverACategoria, numerar } from '../motor/catalogo';
import { leerPartituras, transportarPartituras } from '../motor/partituras';
import { revisar } from '../motor/revisar';
import { reservas } from '../fuentes';
import { abrirCancion, alCatalogo, avisar, avisarFallo, copiarEnlace, dondeEsta, enlace, hacer, ir, irA, leerCola, ponerCola, useAjuste, useAncho, useOscuro } from '../navegar';
import { borrarCanciones, MapaNumeros, MenuEstado, MenuRepertorio } from './Acciones';
import { enCancion, useCompaneros } from '../companeros';
import { VentanaAtajos } from './Atajos';
import { LetraColor } from './Categorias';
import { Ficha } from './Ficha';
import { Caras, useNombre } from './Gente';
import { Menu, Opcion, Vacio } from './piezas';
import { VistaAcordes } from './VistaAcordes';
import { Tirador, useAnchos } from './Tirador';
import { VistaHoja } from './VistaHoja';
import { VistaTexto } from './VistaTexto';

const Historial = lazy(() => import('./Historial').then((m) => ({ default: m.Historial })));
const Corregir = lazy(() => import('./Corregir').then((m) => ({ default: m.Corregir })));
const Escucha = lazy(() => import('./escucha/Escucha'));
const Originales = lazy(() => import('./Originales').then((m) => ({ default: m.Originales })));

type Vista = 'acordes' | 'texto' | 'hoja' | 'original';
const NOMBRES: Record<Vista, string> = { acordes: 'Acordes', texto: 'ChordPro', hoja: 'Hoja', original: 'Original' };
const ORDEN = Object.keys(NOMBRES) as Vista[];

/** Las demás de la lista, al lado: en una pantalla grande se pasa de una a otra sin volver. */
const Cola = memo(function Cola({ cat, cola, path }: { cat: Catalogo; cola: string[]; path: string }) {
  const caja = useRef<HTMLElement>(null);
  useEffect(() => { caja.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [path, cola]);
  const varias = new Set(cola.map((p) => cat.porPath.get(p)?.letra)).size > 1;
  return (
    <nav className="las-de-al-lado" aria-label="Las de la lista" ref={caja}>
      {cola.map((p) => {
        const o = cat.porPath.get(p);
        return o && (
          <a key={p} href={enlace('cancion', p.replace(/^songs\//, ''))} aria-current={p === path ? 'page' : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); abrirCancion(p); }}>
            {varias && <LetraColor letra={o.letra} />}<span className="num">{o.numero}</span><span className="tit">{o.titulo}</span>{o.estado && <i className={`punto-estado e-${o.estado}`} title={ESTADOS[o.estado]} />}
          </a>
        );
      })}
    </nav>
  );
});

export function Cancion({ path }: { path: string }) {
  const { cat } = useAlmacen();
  const m = useMesa();
  const ancho = useAncho();
  const [vistas, setVistas] = useAjuste<Vista[]>('vistas', ['hoja', 'acordes']);
  const [notacion, setNotacion] = useAjuste<Notacion>('notacion', 'ES');
  const [oscuro] = useOscuro();
  const [junta, setJunta] = useAjuste('junta', false);
  const [ficha, setFicha] = useAjuste('ficha', ancho >= 2100);
  const [conCola, setConCola] = useAjuste('cola', true);
  // Se queda puesto al pasar de una canción a otra: así se revisan seguidas.
  const [escucha, setEscucha] = useAjuste('escucha', false);
  const [oir] = useAjuste('oir-acordes', true);
  const [atajos, setAtajos] = useAjuste('atajos', false);
  const [panel, setPanel] = useState<'' | 'avisos' | 'historial' | 'ia'>('');
  const caben = ancho < 760 ? 1 : ancho < 1400 ? 2 : ancho < 2100 ? 3 : 4;

  const anchos = useAnchos();

  const f = cat.porPath.get(path);
  useEffect(() => { if (almacen.leer(path) !== null) mesa.abrir(path); }, [path]);
  useEffect(() => { setPanel(''); }, [m.apertura]);
  const gente = enCancion(useCompaneros().gente, path);
  const nombre = useNombre();
  const publicada = almacen.movidas.get(path) ?? path;
  const cerrarFicha = useCallback(() => setFicha(false), [setFicha]);

  const original = recordar<{ texto?: string; fotos?: string[] } | null>(`original:${f?.slug}`, null);
  const visibles = ORDEN.filter((v) => vistas.filter((x) => x !== 'original' || original).slice(-caben).includes(v));
  if (!visibles.length) visibles.push('acordes');

  const fila = cat.porPath.get(path);
  const cola = useMemo(() => {
    const c = leerCola().filter((p) => cat.porPath.has(p));
    if (c.includes(path)) return c;
    return fila ? cat.de(fila.letra).map((x) => x.path) : [];
  }, [cat, path, fila]);
  const en = cola.indexOf(path);
  const salto = (d: number) => {
    const p = cola[en + d];
    if (p) abrirCancion(p);
  };
  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'PageUp' && e.key !== 'PageDown')) return;
      e.preventDefault();
      const p = cola[en + (e.key === 'PageDown' ? 1 : -1)];
      if (p) abrirCancion(p);
    };
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, [cola, en]);
  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.defaultPrevented || (e.target as Element).closest('input,textarea,select,.cm-editor,dialog')) return;
      e.preventDefault();
      setAtajos(!atajos);
    };
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, [atajos]);

  const texto = m.texto;
  const avisos = useMemo(() => revisar(texto), [texto]);
  const suSitio = f ? null : dondeEsta(path);
  useEffect(() => { if (suSitio) ir('cancion', suSitio.replace(/^songs\//, ''), true); }, [suSitio]);
  if (suSitio) return <div className="cargando" />;
  if (!f) return <Vacio titulo="Esta canción no está"><p>Puede que la hayan borrado, o que quien te ha pasado el enlace todavía no la haya publicado.</p><a className="boton" href={alCatalogo()}>Ver las canciones</a></Vacio>;
  if (m.path !== path) return <div className="cargando" />;

  const graves = avisos.filter((a) => a.grave).length;
  const tono = dato(texto, 'key');
  const flota = ancho < 1200;
  const ancha = ancho >= 1240;
  const cabeCola = ancho >= 1700 && cola.length > 1;
  const alternar = (v: Vista) => setVistas(caben === 1 ? [...vistas.filter((y) => y !== v), v] : visibles.includes(v) ? (visibles.length > 1 ? visibles.filter((y) => y !== v) : vistas) : [...visibles, v]);
  const transportar = async (n: number) => {
    if (!n) return;
    const cambios = transportarCancion(texto, n);
    if (!tienePartitura(texto)) return mesa.cambiar(cambios);
    // La partitura sube con los acordes: van en el mismo tono.
    try {
      const pa = await transportarPartituras(texto, n);
      if (mesa.texto === texto) mesa.cambiar([...cambios, ...pa].sort((a, b) => a.from - b.from));
    } catch (e) {
      avisarFallo(e);
    }
  };
  const descargar = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain' }));
    a.download = f.archivo;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copiar = () => navigator.clipboard.writeText(texto).then(() => avisar('ChordPro copiado.'), () => avisar('El navegador no ha dejado copiar.', undefined, true));

  const otraNotacion = notacion === 'ES' ? 'C D E' : 'Do Re Mi';
  const cambiarNotacion = () => setNotacion(notacion === 'ES' ? 'EN' : 'ES');
  // Con sitio, lo de uso diario no se guarda en «Más».
  const aMano = ancho >= 1700;

  const vistasBotones = (
    <div className="vistas" role="group" aria-label="Vistas">
      {ORDEN.filter((v) => v !== 'original' || original).map((v) => <button type="button" key={v} aria-pressed={visibles.includes(v)} onClick={() => alternar(v)}>{NOMBRES[v]}</button>)}
    </div>
  );
  // Lo que se hace a la letra va con ella, en sus mandos; arriba queda lo que es de la canción.
  const enMandos = ancha && visibles.includes('acordes');
  const deLaLetra = (
    <>
      <div className="grupo historia">
        <button type="button" className="icono" aria-label="Deshacer" disabled={!m.puedeDeshacer} onClick={mesa.deshacer}><Undo2 size={19} /></button>
        <button type="button" className="icono" aria-label="Rehacer" disabled={!m.puedeRehacer} onClick={mesa.rehacer}><Redo2 size={19} /></button>
      </div>
      <div className="grupo tono" role="group" aria-label="Transportar">
        <button type="button" className="icono" aria-label="Bajar medio tono" onClick={() => transportar(-1)}>−</button>
        <Menu boton={<output>{tono ? mostrar(tono, notacion) : 'Tono'}</output>} etiqueta="Pasar a otro tono" disabled={!tono}>
          {(cerrar) => <div className="tonos">{Array.from({ length: 12 }, (_, i) => (i < 6 ? i : i - 12)).map((n) => ({ n, t: transportarTono(tono, n).tono })).sort((a, b) => 'CDEFGAB'.indexOf(a.t[0]) - 'CDEFGAB'.indexOf(b.t[0]) || a.t.localeCompare(b.t)).map(({ n, t }) => (
            <button type="button" key={n} aria-pressed={n === 0} onClick={() => { cerrar(); void transportar(n); }}>{mostrar(t, notacion)}</button>
          ))}</div>}
        </Menu>
        <button type="button" className="icono" aria-label="Subir medio tono" onClick={() => transportar(1)}>+</button>
      </div>
    </>
  );
  const verAtajos = ancho >= 760 && <button type="button" className="icono solo-raton" aria-pressed={atajos} aria-label="Atajos de teclado" title="Atajos de teclado (?)" onClick={() => setAtajos(!atajos)}><Keyboard size={20} /></button>;
  const finMandos = (
    <>
      <button type="button" className="icono" aria-pressed={junta} aria-label="Líneas más juntas" title="Líneas más juntas" onClick={() => setJunta(!junta)}><FoldVertical size={18} /></button>
      <button type="button" className="icono letras" aria-label={`Acordes en ${otraNotacion}`} title={`Acordes en ${otraNotacion}`} onClick={cambiarNotacion}>{notacion === 'ES' ? 'Do' : 'C'}</button>
      {verAtajos}
    </>
  );
  const aRepertorio = <MenuRepertorio filas={[f]} clase="con-texto" />;

  return (
    <div className={junta ? 'editor junta' : 'editor'}>
      <header className="cabecera tinte" style={tinteCategoria(cat, f.letra)}>
        <button type="button" className="icono" aria-label="Volver a las canciones" onClick={() => irA(alCatalogo())}><ArrowLeft size={20} /></button>
        {cabeCola && <button type="button" className="icono" aria-pressed={conCola} aria-label="Ver las de la lista" title="Ver las de la lista" onClick={() => setConCola(!conCola)}><PanelLeft size={20} /></button>}
        <div className="titulo">
          <h1 title={f.titulo}>{f.titulo}</h1>
          <div className="donde-esta"><Menu clase="sitio" ancho={370} etiqueta="Cambiar de sitio" boton={<><LetraColor letra={f.letra} /><span>{f.categoria.nombre}{f.numero !== null && `, ${f.numero}`}</span><ChevronDown size={14} /></>}>
            {(cerrar) => (
              <div className="menu-campos">
                <label><span>Categoría</span><select value={f.letra} onChange={(e) => hacer(moverACategoria(almacen.cat, [path], e.target.value, reservas()))}>
                  {cat.categorias.map((c) => <option key={c.letra} value={c.letra}>{c.letra}. {c.nombre}</option>)}
                </select></label>
                <MapaNumeros letra={f.letra} actual={f.numero} elegir={(n) => { cerrar(); hacer(numerar(almacen.cat, path, n)); }} />
              </div>
            )}
          </Menu>
          <Caras gente={gente} que={(p) => `${nombre(p)}: ${p.toca.includes(publicada) ? 'tiene cambios sin publicar en esta canción' : 'está mirando esta canción'}`} /></div>
        </div>
        {cola.length > 1 && (
          <div className="grupo pasar">
            <button type="button" className="icono" aria-label="Anterior" title="Anterior (Alt+RePág)" disabled={en <= 0} onClick={() => salto(-1)}><ChevronLeft size={20} /></button>
            <Menu clase="cuantas" ancho={320} etiqueta="Ir a otra de la lista" boton={<>{en + 1} de {cola.length}</>}>
              {(cerrar) => cola.map((p) => { const o = cat.porPath.get(p); return o && <Opcion key={p} elegida={p === path} nota={o.autor} onClick={() => { cerrar(); abrirCancion(p); }}>{o.numero !== null && `${o.numero}. `}{o.titulo}</Opcion>; })}
            </Menu>
            <button type="button" className="icono" aria-label="Siguiente" title="Siguiente (Alt+AvPág)" disabled={en >= cola.length - 1} onClick={() => salto(1)}><ChevronRight size={20} /></button>
          </div>
        )}
        {ancha && vistasBotones}
        {!enMandos && deLaLetra}
        <MenuEstado filas={[f]} clase="estado" boton={<><i className={`punto-estado e-${f.estado || 'lista'}`} /><span>{ESTADOS[f.estado]}</span></>} />
        {avisos.some((a) => !a.texto.startsWith('Pendiente:')) && (
          <button type="button" className={graves ? 'con-avisos grave' : 'con-avisos'} aria-expanded={panel === 'avisos'} aria-label={`${avisos.length} avisos`} onClick={() => setPanel(panel === 'avisos' ? '' : 'avisos')}><AlertTriangle size={17} />{avisos.length}</button>
        )}
        <button type="button" className="con-texto" aria-pressed={escucha} aria-label="Escuchar" title="Corregir los acordes con la grabación" onClick={() => { setEscucha(!escucha); if (!escucha) { setFicha(false); if (!visibles.includes('acordes')) alternar('acordes'); } }}><Headphones size={17} /><span>Escuchar</span></button>
        <button type="button" className="con-texto" aria-pressed={ficha} aria-label="Datos" title="Datos" onClick={() => { setFicha(!ficha); if (!ficha) setEscucha(false); }}><FileText size={17} /><span>Datos</span></button>
        {ancha && aRepertorio}
        {aMano && <>
          {almacen.ia && <button type="button" className="con-texto" title="Repasa acordes, estribillos y erratas" onClick={() => setPanel('ia')}><Sparkles size={17} /><span>Corregir</span></button>}
          <button type="button" className="icono" aria-label="Versiones anteriores" title="Versiones anteriores" onClick={() => setPanel('historial')}><History size={19} /></button>
          <button type="button" className="icono" aria-label="Copiar el enlace" title="Copiar el enlace, para otro editor" onClick={() => void copiarEnlace()}><Link2 size={19} /></button>
        </>}
        {!enMandos && verAtajos}
        <Menu clase="icono" etiqueta="Más" boton={<MoreHorizontal size={20} />}>
          {(cerrar) => {
            const y = (g: () => void) => () => { cerrar(); g(); };
            return (
              <>
                {!aMano && almacen.ia && <Opcion icono={<Sparkles size={17} />} nota="Repasa acordes, estribillos y erratas" onClick={y(() => setPanel('ia'))}>Corregir con IA</Opcion>}
                {!aMano && <Opcion icono={<History size={17} />} onClick={y(() => setPanel('historial'))}>Versiones anteriores</Opcion>}
                <Opcion icono={<Undo size={17} />} disabled={!m.cambiada || m.publicada === null} onClick={y(() => { mesa.descartar(); avisar('Como está publicada.', { titulo: 'Deshacer', hacer: mesa.deshacer }); })}>Volver a la publicada</Opcion>
                <hr />
                {!aMano && <Opcion icono={<Link2 size={17} />} nota="Para otro editor" onClick={y(() => void copiarEnlace())}>Copiar el enlace</Opcion>}
                <Opcion icono={<Copy size={17} />} onClick={y(copiar)}>Copiar el ChordPro</Opcion>
                <Opcion icono={<Download size={17} />} onClick={y(descargar)}>Descargar el archivo</Opcion>
                {!enMandos && <>
                  <Opcion icono={<FoldVertical size={17} />} elegida={junta} onClick={y(() => setJunta(!junta))}>Líneas más juntas</Opcion>
                  <Opcion icono={<CaseSensitive size={17} />} onClick={y(cambiarNotacion)}>Acordes en {otraNotacion}</Opcion>
                </>}
                <hr />
                <Opcion icono={<Trash2 size={17} />} peligro onClick={y(() => {
                  const sig = cola[en + 1] ?? cola[en - 1];
                  ponerCola(cola.filter((p) => p !== path));
                  borrarCanciones([f]);
                  if (sig) abrirCancion(sig);
                  else irA(alCatalogo());
                })}>Borrar la canción</Opcion>
              </>
            );
          }}
        </Menu>
      </header>

      <div className={escucha ? 'cuerpo con-escucha' : 'cuerpo'}>
        {cabeCola && conCola && <Cola cat={cat} cola={cola} path={path} />}
        <div className="paneles">
          {visibles.map((v, i) => (
            <Fragment key={v}>
            {i > 0 && <Tirador izq={i > 1 ? visibles[i - 1] : null} der={v} nombre={NOMBRES[v]} />}
            <section className={`panel p-${v}`} aria-label={NOMBRES[v]} data-vista={v} style={i > 0 && anchos(v) ? { flex: `0 1 ${anchos(v)}px` } : undefined}>
              {v === 'acordes' ? <VistaAcordes notacion={notacion} suenan={escucha && oir} inicio={enMandos && deLaLetra} fin={enMandos && finMandos} /> : v === 'texto' ? <VistaTexto /> : v === 'hoja' ? <VistaHoja notacion={notacion} oscuro={oscuro} /> : <Suspense><Originales slug={f.slug} /></Suspense>}
            </section>
            </Fragment>
          ))}
        </div>
        {escucha && <Suspense><Escucha fila={f} cerrar={() => setEscucha(false)} siguiente={en >= 0 && en < cola.length - 1 ? () => salto(1) : null} /></Suspense>}
        {ficha && <Ficha fila={f} cerrar={cerrarFicha} flota={flota} />}
        {panel === 'historial' && <Suspense><Historial path={path} cerrar={() => setPanel('')} /></Suspense>}
        {panel === 'ia' && <Suspense><Corregir original={original?.texto ?? ''} cerrar={() => setPanel('')} /></Suspense>}
        {panel === 'avisos' && (
          <div className="avisos" role="dialog" aria-label="Avisos">
            {avisos.length === 0 && <p><Check size={17} /> Lista para cantar.</p>}
            <ul>{avisos.map((a, i) => (
              <li key={`${a.from}${a.texto}${i}`}>
                <button type="button" className={a.grave ? 'grave' : ''} onClick={() => { mesa.irA(a.linea, 'avisos'); if (flota) setPanel(''); }}><small>Línea {a.linea + 1}</small>{a.texto}</button>
                {a.arreglo && <button type="button" className="arregla" onClick={() => a.arreglo && mesa.cambiar(a.arreglo.cambios)}>{a.arreglo.titulo}</button>}
              </li>
            ))}</ul>
          </div>
        )}
      </div>

      {atajos && ancho >= 760 && <VentanaAtajos cerrar={() => setAtajos(false)} />}
      {!ancha && <footer className="pie">
        {vistasBotones}
        <span className="hueco-flex" />
        {leerPartituras(texto).length > 0 && ancho >= 760 && <span className="nota">{leerPartituras(texto).length === 1 ? 'Lleva una partitura' : `Lleva ${leerPartituras(texto).length} partituras`}</span>}
        {aRepertorio}
      </footer>}
    </div>
  );
}
