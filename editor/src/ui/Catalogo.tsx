/** Todas las canciones: buscarlas, ordenarlas arrastrando y cambiarlas de muchas en muchas. */
import { type Persona, useCompaneros } from '../companeros';
import { BetweenHorizontalStart, CircleDot, FoldVertical, GripVertical, Link2, ListPlus, MoreHorizontal, Music, Pencil, Plus, Search, SlidersHorizontal, Tag, X } from 'lucide-react';
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { almacen, useAlmacen } from '../almacen';
import { tinteCategoria } from '../colores';
import { reservas, useFuentes } from '../fuentes';
import { mostrar, type Notacion } from '../motor/acordes';
import {
  abrirHueco, type Categoria, cerrarHueco, colocar, compactar, ESTADOS, type Etiqueta, etiquetas, type Fila, moverACategoria, NAVIDAD, numerar, usados,
  ponerCampo,
} from '../motor/catalogo';
import { leerDatos } from '../motor/cancion';
import { TIPOS, type TipoEnlace } from '../motor/enlaces';
import { buscable, conDe, type Filtro, filtrar, filtroDe, hayFiltro, type Medio, MEDIOS, SIN_FILTRO } from '../motor/filtrar';
import { abrirCancion, avisar, dejarCatalogo, enlace, hacer, ir, ponerCola, ponerCon, useAjuste, useAncho, useRuta } from '../navegar';
import { BotonBorrar, MenuEstado, MenuMover, MenuNavidad, MenuRepertorio, PanelEtiquetas } from './Acciones';
import { Categorias, LetraColor } from './Categorias';
import { Escalera } from './Escalera';
import { Enlaces } from './Ficha';
import { Hoja } from './Hoja';
import { Caras } from './Gente';
import { Cabecera, cuantas, Menu, Numero, Opcion, Vacio } from './piezas';

/** Al volver, cada filtro sigue por donde iba. */
const alturas = new Map<string, number>();
const deFiltro = (f: Filtro) => enlace('canciones', '', conDe(f));
let miradaViva = '';

const DIRECTOS: Record<string, Partial<Filtro>> = { revisar: { estado: 'revisar' }, acordes: { estado: 'acordes' }, cambios: { solo: 'cambios' }, 'sin-video': { medio: 'sin-video' }, 'sin-audio': { medio: 'sin-audio' } };

interface Soltar {
  path: string;
  y: number;
  /** Dónde caería: detrás o delante de esta fila, o en otra categoría. */
  fila: string | null;
  lado: 'antes' | 'despues';
  letra: string | null;
}

/** Los vídeos y audios, sin abrir la canción. */
function EnlaceRapido({ f, boton }: { f: Fila; boton: React.ReactNode }) {
  return (
    <Menu clase="boton-medios" etiqueta={`Vídeos y audios de ${f.titulo}`} ancho={440} boton={boton}>
      {() => (
        <div className="menu-campos">
          <Enlaces datos={leerDatos(f.texto)} poner={(n, v) => hacer(ponerCampo(almacen.cat, f.path, n, v, `${TIPOS[n as TipoEnlace]} en «${f.titulo}»`))} />
          <a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${f.titulo} ${f.autor}`)}`} target="_blank" rel="noreferrer">Buscarla en YouTube</a>
        </div>
      )}
    </Menu>
  );
}

const FilaCancion = memo(function FilaCancion({ f, suelta, tags, notacion, marcada, tocada, ordenable, linea, llevada, estrecho, caben, principio, mirada, con, mirar, marcar, abrir, coger }: {
  f: Fila; suelta: boolean; tags: Map<string, Etiqueta>; notacion: Notacion; marcada: boolean; tocada: boolean; ordenable: boolean; linea: 'antes' | 'despues' | null; llevada: boolean; estrecho: boolean; caben: number; principio: boolean; mirada: boolean; con: Persona[];
  mirar: (p: string) => void; marcar: (p: string, rango: boolean) => void; abrir: (p: string) => void; coger: (e: React.PointerEvent, f: Fila) => void;
}) {
  const sub = f.categoria.subs.find((s) => s.slug === f.sub);
  const n = f.medios;
  const enlaces = (n.video ? 1 : 0) + n.youtube + n.audio + n.spotify + n.drive + n.otro;
  return (
    <li className={['cancion', marcada && 'marcada-c', llevada && 'llevada', mirada && 'mirada', linea && `cae-${linea}`].filter(Boolean).join(' ')} data-path={f.path} onPointerEnter={(e) => { if (e.pointerType === 'mouse') mirar(f.path); }}>
      <label className="marca"><input type="checkbox" checked={marcada} aria-label={`Elegir ${f.titulo}`} onChange={(e) => marcar(f.path, (e.nativeEvent as MouseEvent).shiftKey)} /></label>
      <span className="agarre" onPointerDown={ordenable ? (e) => coger(e, f) : undefined} aria-hidden style={ordenable ? undefined : { visibility: 'hidden' }}><GripVertical size={16} /></span>
      {suelta && <LetraColor letra={f.letra} titulo={f.categoria.nombre} />}
      <Numero valor={f.numero} etiqueta={`Número de ${f.titulo}`} poner={(k) => hacer(numerar(almacen.cat, f.path, k))} />
      <a className="abre" href={enlace('cancion', f.path.replace(/^songs\//, ''))} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); abrir(f.path); }}>
        <span className="tit"><span className="nombre"><span>{f.titulo}</span><Caras gente={con} /></span>{f.autor && <small>{f.autor}</small>}{principio && <small className="principio">{buscable(f).empieza}</small>}</span>
      </a>
      {!estrecho && (
        <span className="cosas">
          {sub && <span className="tipo"><i className="punto-tipo" style={{ background: sub.color }} />{sub.corto || sub.titulo}</span>}
          {f.categoria.clave !== NAVIDAD && f.tambien.some((t) => t.categoria === NAVIDAD) && <span className="tipo">También en Navidad</span>}
          {f.tags.slice(0, caben).map((t) => <span key={t} className="tag">{tags.get(t)?.label ?? t}</span>)}
          {caben > 0 && f.tags.length > caben && <span className="tag" title={f.tags.slice(caben).map((t) => tags.get(t)?.label ?? t).join(', ')}>+{f.tags.length - caben}</span>}
        </span>
      )}
      {!estrecho && <EnlaceRapido f={f} boton={<span className="medios">{buscable(f).partitura && <Music size={15} aria-label="Con partitura" />}{enlaces > 0 && <span title={cuantas(enlaces, 'enlace', 'enlaces')}><Link2 size={15} />{enlaces > 1 && enlaces}</span>}{!enlaces && <Plus size={15} className="mas" />}</span>} />}
      <span className="tono-fila">{f.tono && mostrar(f.tono, notacion)}{f.capo > 0 && <small>C{f.capo}</small>}</span>
      <MenuEstado filas={[f]} clase={`estado-fila${f.estado ? '' : ' lista'}`} boton={<><i className={`punto-estado e-${f.estado || 'lista'}`} />{!estrecho && <span>{ESTADOS[f.estado]}</span>}</>} />
      {tocada && <span className="tocada" title="Con cambios sin publicar" />}
    </li>
  );
});

function Hueco({ letra, n, hasta }: { letra: string; n: number; hasta: number }) {
  const de = reservas().get(letra)?.get(n);
  return (
    <li className="hueco-num" data-hueco={n} data-letra={letra}>
      <span className="numero">{hasta > n ? `${n}–${hasta}` : n}</span>
      <span className="tit">{de ? `Guardado para «${de}»` : hasta > n ? 'Libres' : 'Libre'}</span>
      {de ? <a className="boton" href={enlace('traer', letra === almacen.cat.porClave.get(NAVIDAD)?.letra ? 'navidad' : 'word')}>Traerla</a>
        : <button type="button" onClick={() => hacer(cerrarHueco(almacen.cat, letra, n, hasta))}>Cerrar</button>}
    </li>
  );
}

const NADIE: Persona[] = [];

export function Catalogo({ filtro: pedido }: { filtro: string }) {
  const a = useAlmacen();
  const { cat } = a;
  const { fuentes, cotejo } = useFuentes();
  const { gente } = useCompaneros();
  const acompanadas = useMemo(() => {
    const m = new Map<string, Persona[]>();
    for (const g of gente) for (const p of new Set([g.sitio, ...g.toca])) if (p) m.set(p, [...(m.get(p) ?? []), g]);
    return m;
  }, [gente]);
  const ancho = useAncho();
  const estrecho = ancho < 900;
  const conColumna = ancho >= 1080;
  const conHoja = ancho >= 1240;
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  const { con } = useRuta();
  const f = useMemo(() => filtroDe(con), [con]);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const ultimaMarca = useRef('');
  const [soltar, setSoltar] = useState<Soltar | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const columna = useRef<HTMLDivElement>(null);
  const [mirada, setMirada] = useState(miradaViva);
  const cambia = (x: Partial<Filtro>) => {
    const y = { ...f, ...x };
    alturas.delete(deFiltro(y));
    ponerCon(conDe(y), 'busca' in x && x !== SIN_FILTRO ? 'teclea' : 'paso');
  };

  // Los atajos de otras pantallas, y los enlaces de antes: `#/canciones/revisar`, `#/canciones/A`.
  useLayoutEffect(() => {
    if (!pedido) return;
    const d = DIRECTOS[pedido] ?? (cat.porLetra.has(pedido) ? { letra: pedido } : pedido.startsWith('etiqueta-') ? { tag: pedido.slice(9) } : {});
    ir('canciones', '', true, conDe({ ...SIN_FILTRO, ...d }));
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido]);

  const todas = useMemo(() => etiquetas(cat), [cat]);
  const tags = useMemo(() => new Map(todas.flatMap((e) => [e.slug, ...e.alias].map((s) => [s, e] as const))), [todas]);
  const cambios = useMemo(() => new Set(a.pendientes().map((p) => p.path)), [a, cat]);
  const enWord = useMemo(() => new Set(cotejo ? [...cotejo.word.values()].flatMap((s) => ('fila' in s && s.fila ? [s.fila.path] : [])) : []), [cotejo]);
  const x = useDeferredValue(f);
  const salen = useMemo(
    () => filtrar(cat, x, { alias: new Map(todas.flatMap((e) => e.alias.map((s) => [s, e.slug] as const))), cambios, mano: (y) => !enWord.has(y.path) }),
    [cat, x, todas, cambios, enWord],
  );
  useEffect(() => {
    dejarCatalogo(deFiltro(x));
    caja.current?.scrollTo(0, alturas.get(deFiltro(x)) ?? 0);
  }, [x]);
  const agrupa = x.orden === 'numero' && !x.busca;
  // Con filtros que se saltan canciones, arrastrar entre dos no diría dónde.
  const ordenable = agrupa && !x.baja && !x.estado && !x.medio && !x.tag && !x.solo;
  const grupos = useMemo(() => {
    if (!agrupa) return [{ c: null as Categoria | null, filas: salen }];
    return cat.categorias.map((c) => ({ c, filas: salen.filter((y) => y.categoria === c) })).filter((g) => g.filas.length || (ordenable && (!x.letra || x.letra === g.c.letra)));
  }, [agrupa, ordenable, salen, cat, x.letra]);

  useEffect(() => {
    // Lo que ya no existe deja de estar elegido.
    setMarcadas((m) => ([...m].every((p) => cat.porPath.has(p)) ? m : new Set([...m].filter((p) => cat.porPath.has(p)))));
  }, [cat]);

  const refSalen = useRef(salen);
  refSalen.current = salen;
  const marcar = useCallback((p: string, rango: boolean) => {
    const desde = ultimaMarca.current;
    ultimaMarca.current = p;
    setMarcadas((m) => {
      const s = new Set(m);
      const orden = refSalen.current.map((y) => y.path);
      const [i, j] = [orden.indexOf(desde), orden.indexOf(p)];
      if (rango && i >= 0) for (const q of orden.slice(Math.min(i, j), Math.max(i, j) + 1)) s.add(q);
      else if (!s.delete(p)) s.add(p);
      return s;
    });
  }, []);
  const abrir = useCallback((p: string) => {
    miradaViva = p;
    abrirCancion(p, refSalen.current.map((y) => y.path));
  }, []);

  // ── Mirar sin abrir: al pasar el ratón por encima, o con las flechas ──
  const espera = useRef(0);
  const quietoDesde = useRef(0);
  const mirar = useCallback((p: string) => {
    clearTimeout(espera.current);
    // Al moverse con las flechas la lista corre por debajo del ratón, y eso no es mirar.
    if (performance.now() - quietoDesde.current < 400) return;
    espera.current = window.setTimeout(() => setMirada((miradaViva = p)), 130);
  }, []);
  const enMira = salen.find((y) => y.path === mirada) ?? salen[0];
  const mueveMirada = (d: number) => {
    const i = enMira ? salen.indexOf(enMira) : -1;
    const y = salen[Math.max(0, Math.min(salen.length - 1, i + d))];
    if (!y) return;
    clearTimeout(espera.current);
    quietoDesde.current = performance.now();
    setMirada((miradaViva = y.path));
    caja.current?.querySelector(`[data-path="${CSS.escape(y.path)}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const tecla = useRef<(e: KeyboardEvent) => void>(() => {});
  tecla.current = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !conHoja) return;
    const t = e.target as Element;
    const enBusca = t.matches?.('.barra input[type=search]');
    if (!enBusca && t.closest?.('input:not([type=checkbox]),textarea,select,dialog,[popover]')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      mueveMirada(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && enMira && (enBusca || t === document.body)) {
      e.preventDefault();
      abrir(enMira.path);
    } else if (e.key === 'x' && !enBusca && enMira) marcar(enMira.path, false);
  };
  useEffect(() => {
    const f2 = (e: KeyboardEvent) => tecla.current(e);
    window.addEventListener('keydown', f2);
    return () => { window.removeEventListener('keydown', f2); clearTimeout(espera.current); };
  }, []);

  // ── Arrastrar para ordenar ──
  const refSoltar = useRef<Soltar | null>(null);
  const coger = useCallback((e: React.PointerEvent, fila: Fila) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const c = caja.current;
    if (!c) return;
    let y = e.clientY;
    let px = e.clientX;
    let cuadro = 0;
    const mira = () => {
      const m = c.getBoundingClientRect();
      const v = y < m.top + 60 ? -(m.top + 60 - y) / 4 : y > m.bottom - 60 ? (y - m.bottom + 60) / 4 : 0;
      if (v) c.scrollTop += Math.max(-22, Math.min(22, v));
      const el = document.elementFromPoint(m.left + Math.min(m.width / 2, 300), Math.max(m.top + 2, Math.min(y, m.bottom - 2)));
      const li = el?.closest<HTMLElement>('li[data-path]');
      const cab = el?.closest<HTMLElement>('[data-letra]');
      let s: Soltar = { path: fila.path, y, fila: null, lado: 'antes', letra: cab?.dataset.letra ?? null };
      if (li) {
        const r = li.getBoundingClientRect();
        s = { ...s, fila: li.dataset.path ?? null, lado: y < r.top + r.height / 2 ? 'antes' : 'despues' };
      } else if (cab?.dataset.hueco) s.fila = `hueco:${cab.dataset.letra}:${cab.dataset.hueco}`;
      // Encima de una categoría de la columna, va a esa.
      const vidrio = columna.current?.contains(document.elementFromPoint(px, y)) ? document.elementFromPoint(px, y)?.closest<HTMLElement>('[data-letra]') : null;
      if (vidrio) s = { path: fila.path, y, fila: null, lado: 'antes', letra: vidrio.dataset.letra ?? null };
      const antes = refSoltar.current;
      if (antes?.fila !== s.fila || antes?.lado !== s.lado || antes?.letra !== s.letra || antes?.y !== s.y) setSoltar((refSoltar.current = s));
      cuadro = requestAnimationFrame(mira);
    };
    cuadro = requestAnimationFrame(mira);
    const mover = (ev: PointerEvent) => { y = ev.clientY; px = ev.clientX; };
    const fin = (ev: Event) => {
      cancelAnimationFrame(cuadro);
      for (const [t, h] of [['pointermove', mover], ['pointerup', fin], ['pointercancel', fin], ['keydown', escape]] as const) window.removeEventListener(t, h as EventListener);
      const s = refSoltar.current;
      setSoltar((refSoltar.current = null));
      if (ev.type !== 'pointerup' || !s) return;
      const hueco = /^hueco:(.+):(\d+)$/.exec(s.fila ?? '');
      const dest = s.fila && !hueco ? almacen.cat.porPath.get(s.fila) : undefined;
      const letra = hueco?.[1] ?? dest?.letra ?? s.letra;
      if (!letra) return;
      if (letra !== fila.letra) {
        if (!hacer(moverACategoria(almacen.cat, [fila.path], letra, reservas()))) return;
        const nuevo = almacen.cat.de(letra).find((q) => q.texto && q.slug === fila.slug);
        const n = hueco ? Number(hueco[2]) : dest?.numero ? dest.numero + (s.lado === 'despues' ? 1 : 0) : 0;
        if (nuevo && n && n !== nuevo.numero) {
          almacen.aplicar(colocar(almacen.cat, nuevo.path, n));
          avisar(`«${fila.titulo}» es la ${n} de ${almacen.cat.porLetra.get(letra)?.nombre}`, { titulo: 'Deshacer', hacer: () => { almacen.deshacer(); almacen.deshacer(); } });
        }
        return;
      }
      if (hueco) hacer(numerar(almacen.cat, fila.path, Number(hueco[2])));
      else if (dest?.numero != null && dest.path !== fila.path) {
        const baja = (fila.numero ?? 1e9) < dest.numero;
        const n = dest.numero + (s.lado === 'despues' ? 1 : 0) - (baja ? 1 : 0);
        // Soltarla donde está no es moverla.
        if (n !== fila.numero && n > 0) hacer(colocar(almacen.cat, fila.path, n));
      }
    };
    const escape = (ev: KeyboardEvent) => { if (ev.key === 'Escape') fin(ev); };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', fin);
    window.addEventListener('pointercancel', fin);
    window.addEventListener('keydown', escape);
  }, []);

  const elegidas = [...marcadas].flatMap((p) => cat.porPath.get(p) ?? []);
  const nEstado = useMemo(() => ({ revisar: cat.filas.filter((y) => y.estado === 'revisar').length, acordes: cat.filas.filter((y) => y.estado === 'acordes').length }), [cat]);
  // Lo que hay en cada categoría con lo demás que esté filtrado.
  const porCategoria = useMemo(() => {
    const m = new Map<string, number>();
    const sin = x.letra ? filtrar(cat, { ...x, letra: '' }, { alias: new Map(todas.flatMap((e) => e.alias.map((s) => [s, e.slug] as const))), cambios, mano: (y) => !enWord.has(y.path) }) : salen;
    for (const y of sin) m.set(y.letra, (m.get(y.letra) ?? 0) + 1);
    return m;
  }, [cat, x, todas, cambios, enWord, salen]);
  const elegirLetra = useCallback((letra: string) => {
    ponerCon({ categoria: letra || undefined });
  }, []);
  const pildora = (n: string, puesta: boolean, x2: Partial<Filtro>, quita: Partial<Filtro>) => <button type="button" className="pildora" aria-pressed={puesta} onClick={() => cambia(puesta ? quita : x2)}>{n}</button>;
  const masFiltros = [f.medio, f.tag, f.solo === 'mano', f.orden !== 'numero' || f.baja].filter(Boolean).length;

  return (
    <div className="pagina" onKeyDown={(e) => { if (e.key === 'Escape' && marcadas.size) setMarcadas(new Set()); }}>
      <Cabecera seccion="canciones">
        <label className="buscar"><Search size={18} aria-hidden /><input type="search" value={f.busca} onChange={(e) => cambia({ busca: e.target.value })} placeholder="Título, autor o un trozo de letra" aria-label="Buscar canción"
          onKeyDown={(e) => { if (e.key === 'Enter' && salen[0] && !conHoja) abrir(salen[0].path); }} /></label>
        {!conColumna && <select aria-label="Categoría" value={f.letra} onChange={(e) => cambia({ letra: e.target.value })}>
          <option value="">Todas</option>
          {cat.categorias.map((c) => <option key={c.letra} value={c.letra}>{c.letra}. {c.nombre} ({cat.de(c.letra).length})</option>)}
        </select>}
        <a className="boton principal" aria-label="Añadir canciones" href={enlace('traer')} onClick={(e) => { if (f.letra) { e.preventDefault(); ir('traer', `en-${f.letra}`); } }}><Plus size={18} /><span>Añadir</span></a>
      </Cabecera>
      <div className="filtros">
        {nEstado.revisar > 0 && pildora(`Por revisar ${nEstado.revisar}`, f.estado === 'revisar', { estado: 'revisar' }, { estado: '' })}
        {nEstado.acordes > 0 && pildora(`Revisar acordes ${nEstado.acordes}`, f.estado === 'acordes', { estado: 'acordes' }, { estado: '' })}
        {(cambios.size > 0 || f.solo === 'cambios') && pildora('Con cambios', f.solo === 'cambios', { solo: 'cambios' }, { solo: '' })}
        <Menu clase="pildora" boton={<><SlidersHorizontal size={15} />Filtrar{masFiltros > 0 && ` (${masFiltros})`}</>} ancho={300}>
          {() => (
            <div className="menu-campos">
              <label><span>Etiqueta</span><select value={f.tag} onChange={(e) => cambia({ tag: e.target.value })}>
                <option value="">Cualquiera</option><option value="sin">Sin etiquetas</option><option value="con">Con alguna</option>
                {todas.filter((e) => e.canciones.length).map((e) => <option key={e.slug} value={e.slug}>{e.label} ({e.canciones.length})</option>)}
              </select></label>
              <label><span>Enlaces</span><select value={f.medio} onChange={(e) => cambia({ medio: e.target.value as Medio })}>
                <option value="">Da igual</option>{Object.entries(MEDIOS).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}
              </select></label>
              <label><span>Estado</span><select value={f.estado} onChange={(e) => cambia({ estado: e.target.value as Filtro['estado'] })}>
                <option value="">Cualquiera</option><option value="cualquiera">Con algo por revisar</option><option value="lista">Listas</option><option value="revisar">Por revisar</option><option value="acordes">Revisar acordes</option>
              </select></label>
              <label><span>Orden</span><select value={f.orden} onChange={(e) => cambia({ orden: e.target.value as Filtro['orden'] })}>
                <option value="numero">Por categoría y número</option><option value="numeros">Por número, todas seguidas</option><option value="titulo">Por título</option><option value="autor">Por autor</option>
              </select></label>
              <label className="linea"><input type="checkbox" checked={f.baja} onChange={(e) => cambia({ baja: e.target.checked })} /><span>Del revés</span></label>
              {fuentes && <label className="linea"><input type="checkbox" checked={f.solo === 'mano'} onChange={(e) => cambia({ solo: e.target.checked ? 'mano' : '' })} /><span>Solo las que no están en el Word</span></label>}
            </div>
          )}
        </Menu>
        {(hayFiltro(f) || f.orden !== 'numero' || f.baja) && <button type="button" className="pildora" onClick={() => cambia(SIN_FILTRO)}><X size={15} />Quitar filtros</button>}
        <span className="cuenta">{cuantas(salen.length)}</span>
      </div>

      <div className="tres">
      {conColumna && <div className="tres-cat" ref={columna}><Categorias cat={cat} elegida={f.letra} cuantas={porCategoria} recibe={soltar && !soltar.fila && columna.current ? soltar.letra : null} elegir={elegirLetra} /></div>}
      <div className={marcadas.size ? 'rollo eligiendo' : 'rollo'} ref={caja} onScroll={(e) => { if (x === f) alturas.set(deFiltro(f), e.currentTarget.scrollTop); }}>
        {!salen.length && hayFiltro(f) && <Vacio titulo="No hay ninguna así">{f.busca && <a className="boton principal" href={enlace('traer')}>Añadirla</a>}</Vacio>}
        {grupos.map(({ c, filas }) => {
          let espera = 1;
          const nums = c && usados(cat, c.letra);
          return (
            <section key={c?.letra ?? 'todas'} className={c ? 'grupo-cat tinte' : 'grupo-cat'} style={c ? tinteCategoria(cat, c.letra) : undefined}>
              {c && (
                <header data-letra={c.letra} className={soltar && soltar.letra === c.letra && !soltar.fila ? 'recibe' : ''}>
                  <LetraColor letra={c.letra} grande /><h2>{c.nombre}</h2><span className="tenue">{filas.length}</span>
                  <span className="hueco-flex" />
                  {!hayFiltro({ ...f, letra: '' }) && <Escalera hechas={filas.filter((y) => !y.estado).length} total={filas.length} />}
                  <Menu clase="icono" etiqueta={`Más de ${c.nombre}`} boton={<MoreHorizontal size={20} />}>
                    {(cerrar) => (
                      <>
                        <Opcion icono={<Plus size={17} />} onClick={() => { cerrar(); ir('traer', `en-${c.letra}`); }}>Añadir aquí</Opcion>
                        <Opcion icono={<ListPlus size={17} />} onClick={() => { cerrar(); setMarcadas(new Set([...marcadas, ...filas.map((y) => y.path)])); }}>Elegir todas</Opcion>
                        <Opcion icono={<FoldVertical size={17} />} nota="Renumera sin saltos" onClick={() => { cerrar(); if (!hacer(compactar(cat, c.letra))) avisar('No hay huecos que quitar.'); }}>Quitar todos los huecos</Opcion>
                      </>
                    )}
                  </Menu>
                </header>
              )}
              <ul>
                {filas.map((y) => {
                  const huecos = [];
                  if (ordenable && c && y.numero !== null && y.numero > 0) {
                    const r = reservas().get(c.letra);
                    for (let n = espera; n < y.numero; n++) {
                      if (nums?.has(n)) continue;
                      let hasta = n;
                      if (!r?.has(n)) while (hasta + 1 < y.numero && !r?.has(hasta + 1)) hasta++;
                      huecos.push(<Hueco key={`h${n}`} letra={c.letra} n={n} hasta={hasta} />);
                      n = hasta;
                    }
                    espera = y.numero + 1;
                  }
                  const cae = soltar?.fila === y.path && soltar.path !== y.path ? soltar.lado : null;
                  return [...huecos, <FilaCancion key={y.path} f={y} suelta={!c} tags={tags} notacion={notacion} marcada={marcadas.has(y.path)} tocada={cambios.has(y.path)} ordenable={ordenable} linea={cae} llevada={soltar?.path === y.path}
                    estrecho={estrecho} caben={!conHoja || ancho >= 1700 ? 3 : ancho < 1400 ? 0 : 1} principio={ancho >= 2100} mirada={conHoja && y === enMira} con={acompanadas.get(almacen.movidas.get(y.path) ?? y.path) ?? NADIE} mirar={mirar} marcar={marcar} abrir={abrir} coger={coger} />];
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {conHoja && enMira && (
        <aside className="mirar" aria-label={`Hoja de ${enMira.titulo}`} onPointerEnter={() => clearTimeout(espera.current)}>
          <Hoja texto={enMira.texto} />
          <footer><LetraColor letra={enMira.letra} /><span className="tit">{enMira.titulo}<small>{enMira.categoria.nombre}{enMira.numero !== null && `, ${enMira.numero}`}</small></span><button type="button" className="principal" title="También con Intro, o con un clic en la canción" onClick={() => abrir(enMira.path)}><Pencil size={17} />Editar</button></footer>
        </aside>
      )}
      </div>
      {soltar && <div className="fantasma-fila" style={{ top: soltar.y }}>{cat.porPath.get(soltar.path)?.titulo}</div>}

      {elegidas.length > 0 && (
        <div className="seleccion" role="toolbar" aria-label="Con las elegidas">
          <button type="button" className="icono" aria-label="Soltarlas" onClick={() => setMarcadas(new Set())}><X size={19} /></button>
          <strong>{cuantas(elegidas.length)}</strong>
          {elegidas.length < salen.length && <button type="button" onClick={() => setMarcadas(new Set(salen.map((y) => y.path)))}>Todas ({salen.length})</button>}
          <span className="corte" />
          <button type="button" onClick={() => { const ps = elegidas.map((y) => y.path); ponerCola(ps); abrirCancion(ps[0], ps); }}><Pencil size={17} /><span>Editar en fila</span></button>
          <MenuEstado filas={elegidas} boton={<><CircleDot size={17} /><span>Estado</span></>} />
          <Menu etiqueta="Etiquetas" ancho={300} boton={<><Tag size={17} /><span>Etiquetas</span></>}>{() => <PanelEtiquetas paths={[...marcadas]} />}</Menu>
          <MenuMover filas={elegidas} />
          {elegidas.length === 1 && !!elegidas[0].numero && <button type="button" title={`Deja libre el ${elegidas[0].numero}: esta y las siguientes corren uno`} onClick={() => hacer(abrirHueco(almacen.cat, elegidas[0].letra, elegidas[0].numero as number))}><BetweenHorizontalStart size={17} /><span>Hueco antes</span></button>}
          <MenuNavidad filas={elegidas} />
          <MenuRepertorio filas={elegidas} />
          <BotonBorrar filas={elegidas} />
        </div>
      )}
    </div>
  );
}
