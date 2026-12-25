/** Las piezas de «Añadir»: ver una canción que aún no está, decidir dónde va y meterla. */
import { Archive, ArchiveRestore, ArrowLeft, Check, ChevronDown, ExternalLink, Pencil, Plus, RefreshCw, Replace, Search, Tag } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { almacen, apuntar, useAlmacen } from '../almacen';
import { reservas, useFuentes } from '../fuentes';
import { mostrar, type Notacion } from '../motor/acordes';
import { dato, leerDatos } from '../motor/cancion';
import { type Estado, ESTADOS, type Etiqueta, etiquetas, type Fila, lote, NAVIDAD, numeroLibre, slugDe, sugerirTags, tambienEn, usados } from '../motor/catalogo';
import { IGNORADAS } from '../motor/fuentes';
import { llano } from '../motor/titulos';
import { anadir, type Candidata, conTags, entreTonos, enTono, type Entrada, type Original, reemplazar, sinLetra, type Traida } from '../motor/traer';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ponerCon, useAjuste, useAncho, useEnRuta, useRuta } from '../navegar';
import { MapaNumeros } from './Acciones';
import { Hoja } from './Hoja';
import { VerOriginal } from './Originales';
import { cuantas, Dialogo, ElegirEtiquetas, Menu, Opcion, Pestanas, Vacio } from './piezas';

const guardaOriginal = (path: string, o?: Original) => {
  if (o?.texto || o?.fotos?.length) apuntar(`original:${slugDe(path.slice(path.lastIndexOf('/') + 1))}`, o);
};

/** Mete canciones en el cantoral y guarda su original para compararlo luego. */
export function meter(entradas: Entrada[], abrir = false): string[] {
  const l = anadir(almacen.cat, entradas, reservas());
  if (!l.paths.length || !hacer(l)) return [];
  l.paths.forEach((p, i) => guardaOriginal(p, entradas[i].original));
  if (abrir) abrirCancion(l.paths[0], l.paths);
  return l.paths;
}

/** Cambia la que ya está por esta, sin mover su número ni sus datos. */
export function cambiar(fila: Fila, texto: string, estado: Estado, original?: Original): boolean {
  if (!hacer(reemplazar(almacen.cat, fila.path, texto, estado))) {
    avisar(`«${fila.titulo}» ya está así.`);
    return false;
  }
  guardaOriginal(fila.path, original);
  return true;
}

/** Baja lo que haga falta de una versión, una sola vez. */
const bajadas = new Map<string, Promise<Traida>>();
export function textoDe(c: Candidata, k = 0, otraVez = false): Promise<Traida> {
  const v = c.versiones[k];
  if (v.texto !== undefined) return Promise.resolve({ texto: v.texto, original: v.original });
  const clave = `${c.id}|${v.nombre}`;
  let p = bajadas.get(clave);
  if ((!p || otraVez) && v.pedir) {
    p = v.pedir(otraVez);
    bajadas.set(clave, p);
    p.catch(() => bajadas.delete(clave));
  }
  return p ?? Promise.reject(new Error('Sin texto'));
}

export function archivar(claves: { clave: string; titulo: string }[], fuera: boolean) {
  const j = JSON.parse(almacen.leer(IGNORADAS) ?? '{}');
  for (const { clave, titulo } of claves) {
    if (fuera) j[clave] = { title: titulo, section: '', section_letter: '', archived_at: new Date().toISOString().slice(0, 19) };
    else delete j[clave];
  }
  const l = lote(`${claves.length === 1 ? `«${claves[0].titulo}»` : cuantas(claves.length)} ${fuera ? 'fuera de las que faltan' : 'otra vez entre las que faltan'}`);
  l.pon.set(IGNORADAS, `${JSON.stringify(j, null, 2)}\n`);
  hacer(l);
}

export interface Donde {
  letra: string;
  numero: number | null;
  sub: string;
  estado: Estado;
}

/** Categoría, número y estado, en una línea. */
export function ElegirDonde({ v, cambiar }: { v: Donde; cambiar: (x: Partial<Donde>) => void }) {
  const { cat } = useAlmacen();
  const c = cat.porLetra.get(v.letra);
  const ocupa = v.numero ? usados(cat, v.letra).get(v.numero) : undefined;
  const n = c ? (v.numero ?? numeroLibre(cat, v.letra, reservas())) : null;
  return (
    <div className="donde">
      <select aria-label="Categoría" value={v.letra} onChange={(e) => cambiar({ letra: e.target.value, numero: null })}>
        <option value="" disabled>Elige categoría</option>
        {cat.categorias.map((x) => <option key={x.letra} value={x.letra}>{x.letra}. {x.nombre}</option>)}
      </select>
      {c && (
        <Menu clase="como-campo" etiqueta="Cambiar el número" ancho={370} boton={<>Nº {n}<ChevronDown size={14} /></>}>
          {(cerrar) => <MapaNumeros letra={v.letra} actual={n} nueva elegir={(k) => { cerrar(); cambiar({ numero: k }); }} />}
        </Menu>
      )}
      {c?.clave === NAVIDAD && (
        <select aria-label="Tipo de villancico" value={v.sub} onChange={(e) => cambiar({ sub: e.target.value })}>
          <option value="">Sin tipo</option>{c.subs.map((s) => <option key={s.slug} value={s.slug}>{s.titulo}</option>)}
        </select>
      )}
      <select aria-label="Estado" value={v.estado} onChange={(e) => cambiar({ estado: e.target.value as Estado })}>
        {(Object.keys(ESTADOS) as Estado[]).map((e) => <option key={e} value={e}>{ESTADOS[e]}</option>)}
      </select>
      {ocupa && <p className="nota">El {v.numero} es de «{ocupa.titulo}»: esa y las siguientes corren uno.</p>}
    </div>
  );
}

/** Una que no está: se ve, se elige versión y sitio, y entra. */
export function PanelCandidata({ c, volver, hecho, mas }: { c: Candidata; volver?: () => void; hecho: (paths: string[]) => void; mas?: ReactNode }) {
  const { cat } = useAlmacen();
  const [k, setK] = useState(0);
  const [t, setT] = useState<Traida | null>(null);
  const [fallo, setFallo] = useState('');
  const [ver, setVer] = useState<'hoja' | 'texto' | 'original' | 'hay'>(c.ver ?? 'hoja');
  const [aparte, setAparte] = useState(false);
  const [d, setD] = useState<Donde>({ letra: c.letra, numero: c.numero, sub: c.sub ?? '', estado: c.estado });
  const [tags, setTags] = useState<ReadonlySet<string>>(new Set());
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  const version = c.versiones[k] ?? c.versiones[0];
  const sugeridas = useMemo(() => {
    if (!t || !d.letra) return [];
    const ya = new Set(leerDatos(t.texto).tag ?? []);
    return sugerirTags(etiquetas(cat), c.titulo, d.letra, t.texto, 5).filter((e) => !ya.has(e.slug));
  }, [t, d.letra, cat, c.titulo]);
  // Otra versión puede venir en otro tono: el bueno es el de la fuente de la que salió.
  const suTono = dato(c.versiones[0].texto ?? '', 'key');
  const otroTono = t ? dato(t.texto, 'key') : '';
  const cambiaTono = k > 0 && entreTonos(otroTono, suTono) !== 0;
  // La lista se rehace con cada cambio del cantoral, y no por eso hay que volver a traerla.
  const vez = useRef(0);
  const trae = (otraVez = false) => {
    const esta = ++vez.current;
    setT(null);
    setFallo('');
    textoDe(c, k, otraVez).then((x) => esta === vez.current && setT(x), (e: Error) => esta === vez.current && setFallo(e.message));
  };
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { trae(); return () => { vez.current++; }; }, [c.id, k]);
  const falta = c.situacion.como === 'falta' || c.situacion.como === 'archivada';
  const fila = 'fila' in c.situacion ? c.situacion.fila : undefined;
  const pon = (abrir: boolean) => {
    if (!t) return;
    // Lo de su Word o PDF se guarda aunque se elija otra versión, para comparar.
    const original = t.original ?? c.versiones[0].original;
    const paths = meter([{ ...d, texto: tags.size ? conTags(t.texto, tags) : t.texto, empuja: d.numero !== null, original }], abrir);
    if (paths.length && !abrir) hecho(paths);
  };
  const cambia = () => {
    if (t && fila && cambiar(fila, t.texto, d.estado, t.original ?? c.versiones[0].original)) hecho([fila.path]);
  };
  const nav = cat.porClave.get(NAVIDAD);
  const vistas: [typeof ver, string][] = [['hoja', 'Hoja'], ['texto', 'ChordPro']];
  if (t?.original?.texto || t?.original?.fotos?.length) vistas.push(['original', 'Original']);
  if (fila) vistas.push(['hay', 'La que hay']);
  const avisos = [...(k === 0 ? c.avisos : []), ...(t?.avisos ?? [])];
  return (
    <article className="candidata" aria-label={c.titulo}>
      <header>
        {volver && <button type="button" className="icono" aria-label="Volver a la lista" onClick={volver}><ArrowLeft size={20} /></button>}
        <div className="tit"><h2>{c.titulo}</h2><small>{[c.autor, c.sitio].filter(Boolean).join(', ')}</small></div>
        <Pestanas nombre="Ver" valor={vistas.some(([v]) => v === ver) ? ver : 'hoja'} cambiar={setVer} opciones={vistas} />
      </header>
      {c.versiones.length > 1 && (
        <div className="pildoras" role="group" aria-label="Versión">
          {c.versiones.map((v, i) => <button type="button" key={v.nombre} className="pildora" aria-pressed={i === k} onClick={() => setK(i)}>{v.nombre}</button>)}
        </div>
      )}
      {(version.url || version.repetir) && (
        <div className="fila-mandos de-version">
          {version.url && <a className="boton" href={version.url} target="_blank" rel="noreferrer"><ExternalLink size={16} />Verla en la web</a>}
          {version.repetir && (t || fallo) && <button type="button" onClick={() => trae(true)}><RefreshCw size={16} />{version.repetir}</button>}
        </div>
      )}
      {avisos.length > 0 && <ul className="nota avisos-lista">{avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
      {cambiaTono && t && <p className="aviso-linea">En {c.versiones[0].nombre} está en {mostrar(suTono, notacion)} y aquí en {mostrar(otroTono, notacion)}.<button type="button" onClick={() => setT({ ...t, texto: enTono(t.texto, suTono) })}>Pasarla a {mostrar(suTono, notacion)}</button></p>}
      <div className="candidata-ver">
        {ver === 'hay' && fila ? <Hoja texto={fila.texto} /> : fallo ? <Vacio titulo="No la he podido traer"><p>{fallo}</p><button type="button" onClick={() => trae(!!version.repetir)}>Probar otra vez</button></Vacio>
          : !t ? <p className="nota">Trayendo {version.nombre}…</p>
            : ver === 'texto' ? <pre>{t.texto}</pre> : ver === 'original' && t.original ? <VerOriginal o={t.original} /> : <Hoja texto={t.texto} />}
      </div>
      <footer>
        {fila && <p className="nota">{c.situacion.como === 'fuera' ? 'Está en' : 'Ya está en'} <a href={enlace('cancion', fila.path.replace(/^songs\//, ''))}>{fila.categoria.nombre}, {fila.numero}</a>{c.situacion.como === 'fuera' && ', pero no sale en Navidad.'}</p>}
        {fila && !falta && !aparte ? (
          <div className="fila-mandos">
            {c.situacion.como === 'fuera' && nav && <Menu clase="principal" boton={<>Que salga también en Navidad<ChevronDown size={14} /></>}>
            {(cerrar) => [...nav.subs.map((s) => ({ s: s.slug, t: s.titulo })), { s: '', t: 'Sin tipo' }].map((s) => <Opcion key={s.s} elegida={c.sub === s.s} onClick={() => { cerrar(); if (hacer(tambienEn(almacen.cat, [fila.path], NAVIDAD, s.s))) hecho([fila.path]); }}>{s.t}</Opcion>)}
            </Menu>}
            <button type="button" className={c.situacion.como === 'esta' ? 'principal' : ''} disabled={!t || sinLetra(t.texto)} title="Conserva su número, sus etiquetas, sus enlaces y sus repertorios" onClick={cambia}><Replace size={17} />Cambiar la que hay por esta</button>
            <button type="button" onClick={() => setAparte(true)}><Plus size={17} />Añadirla aparte</button>
            {mas}
          </div>
        ) : (
          <>
            {sugeridas.length > 0 && <div className="pildoras" role="group" aria-label="Etiquetas que le pueden ir bien">{sugeridas.map((e) => <button type="button" key={e.slug} className="pildora" aria-pressed={tags.has(e.slug)} onClick={() => { const s = new Set(tags); if (!s.delete(e.slug)) s.add(e.slug); setTags(s); }}>{e.label}</button>)}</div>}
            <ElegirDonde v={d} cambiar={(x) => setD({ ...d, ...x })} />
            <div className="fila-mandos">
              <button type="button" className="principal" disabled={!t || !d.letra} onClick={() => pon(false)}><Check size={18} />Añadir</button>
              <button type="button" disabled={!t || !d.letra} onClick={() => pon(true)}><Pencil size={17} />Añadir y editar</button>
              {aparte ? <button type="button" onClick={() => setAparte(false)}>Volver</button> : mas}
              {c.archivar && c.situacion.como === 'falta' && <button type="button" onClick={() => { archivar([{ clave: c.archivar as string, titulo: c.titulo }], true); hecho([]); }}><Archive size={17} />No la quiero</button>}
              {c.archivar && c.situacion.como === 'archivada' && <button type="button" onClick={() => archivar([{ clave: c.archivar as string, titulo: c.titulo }], false)}><ArchiveRestore size={17} />Volver a ponerla</button>}
            </div>
          </>
        )}
      </footer>
    </article>
  );
}

const SITUACION = { falta: 'Faltan', esta: 'Ya están', fuera: 'Fuera de Navidad', archivada: 'Archivadas' } as const;
type Cual = keyof typeof SITUACION;

/** Una fuente entera: buscar, ver, y traer una o muchas. */
export function ListaCandidatas({ todas, nombre, siempre = false, alVer, vacio, extra, sinEleccion, aLaVez = 4, leidas }: {
  todas: Candidata[]; nombre: string; siempre?: boolean; alVer?: (cs: Candidata[]) => void; vacio?: ReactNode; extra?: ReactNode; sinEleccion?: boolean;
  /** Cuántas se traen a la vez: pocas, para no agobiar a la web de donde vienen. */
  aLaVez?: number;
  /** Las que la IA ha leído o está leyendo y aún no se han añadido. */
  leidas?: { listas: Candidata[]; leyendo: number };
}) {
  useFuentes();
  const estrecho = useAncho() < 900;
  const [q, setQ] = useEnRuta('busca', '', 'teclea');
  const { con } = useRuta();
  const cual: Cual = con.ver && con.ver in SITUACION ? con.ver as Cual : 'falta';
  const abierta = con.abierta ?? '';
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [hechas, setHechas] = useState<string[]>([]);
  const [va, setVa] = useState('');
  const [bulto, setBulto] = useState('');
  const [tags, setTags] = useState<ReadonlySet<string>>(new Set());
  const [suyas, setSuyas] = useState<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const [etiqueta, setEtiqueta] = useState(false);
  const ultima = useRef('');
  const caja = useRef<HTMLDivElement>(null);
  const cuentas = useMemo(() => {
    const m = new Map<Cual, number>();
    for (const c of todas) m.set(c.situacion.como, (m.get(c.situacion.como) ?? 0) + 1);
    return m;
  }, [todas]);
  const k = llano(q.trim());
  const salen = useMemo(() => todas.filter((c) => c.situacion.como === cual && (!k || llano(`${c.titulo} ${c.autor} ${c.sitio}`).includes(k))), [todas, cual, k]);
  const c = todas.find((x) => x.id === abierta) ?? (estrecho ? undefined : salen[0]);
  const elegidas = salen.filter((x) => marcadas.has(x.id));
  const ver = useRef(alVer);
  ver.current = alVer;
  useEffect(() => { const t = setTimeout(() => ver.current?.(salen.slice(0, 20)), 400); return () => clearTimeout(t); }, [salen]);

  const siguiente = (paths: string[]) => {
    if (paths.length) setHechas((h) => [...h, ...paths]);
    const i = salen.findIndex((x) => x.id === c?.id);
    ponerCon({ abierta: estrecho ? '' : (salen[i + 1] ?? salen[i - 1])?.id }, 'calla');
  };
  const marcar = (id: string, rango: boolean) => {
    const s = new Set(marcadas);
    const ids = salen.map((x) => x.id);
    const [i, j] = [ids.indexOf(ultima.current), ids.indexOf(id)];
    if (rango && i >= 0) for (const x of ids.slice(Math.min(i, j), Math.max(i, j) + 1)) s.add(x);
    else if (!s.delete(id)) s.add(id);
    ultima.current = id;
    setMarcadas(s);
  };
  const traer = async (van: Candidata[]) => {
    const sin = van.filter((x) => !x.letra).length;
    if (sin && !bulto) return avisar(`${cuantas(sin)} no ${sin === 1 ? 'tiene' : 'tienen'} categoría: elígela al lado.`, undefined, true);
    const entradas: Entrada[] = [];
    const mal: string[] = [];
    let n = 0;
    const cola = [...van];
    const textos = new Map<string, Traida>();
    setVa(`0 de ${van.length}`);
    await Promise.all(Array.from({ length: aLaVez }, async () => {
      for (let x = cola.shift(); x; x = cola.shift()) {
        try {
          textos.set(x.id, await textoDe(x, x.bulto));
        } catch {
          mal.push(x.titulo);
        }
        setVa(`${++n} de ${van.length}`);
      }
    }));
    for (const x of van) {
      const t = textos.get(x.id);
      const con = [...tags, ...(suyas.get(x.id) ?? [])];
      if (t) entradas.push({ letra: x.letra || bulto, numero: x.numero, sub: x.sub, estado: x.estado, texto: con.length ? conTags(t.texto, con) : t.texto, original: t.original });
    }
    setVa('');
    const paths = meter(entradas);
    setHechas((h) => [...h, ...paths]);
    setMarcadas(new Set());
    setTags(new Set());
    setSuyas(new Map());
    if (mal.length) avisar(`No he podido traer ${mal.length === 1 ? `«${mal[0]}»` : cuantas(mal.length)}.`, undefined, true);
  };
  const vivas = hechas.filter((p) => almacen.leer(p) !== null);
  const grupos = [...new Set(salen.map((x) => x.grupo))];
  const seEligen = !sinEleccion && (cual === 'falta' || cual === 'fuera');
  const nav = almacen.cat.porClave.get(NAVIDAD);
  const conEtiquetas = tags.size + [...suyas.values()].filter((s) => s.size).length;
  return (
    <div className="traer-dos">
      {(!estrecho || !c) && (
        <div className="traer-lista">
          <div className="filtros">
            <label className="buscar"><Search size={18} aria-hidden /><input type="search" value={q} placeholder={`Buscar en ${nombre}`} aria-label={`Buscar en ${nombre}`} onChange={(e) => { setQ(e.target.value); caja.current?.scrollTo(0, 0); }} /></label>
            {(Object.keys(SITUACION) as Cual[]).filter((s) => cuentas.get(s) || s === cual).map((s) => <button type="button" key={s} className="pildora" aria-pressed={cual === s} onClick={() => { ponerCon({ ver: s === 'falta' ? '' : s, abierta: '' }); setMarcadas(new Set()); }}>{SITUACION[s]} {cuentas.get(s) ?? 0}</button>)}
            {extra}
          </div>
          {vivas.length > 0 && <div className="hechas"><span>{cuantas(vivas.length, 'puesta', 'puestas')}</span><button type="button" onClick={() => abrirCancion(vivas[0], vivas)}><Pencil size={16} />Repasarlas una a una</button></div>}
          {leidas && !va && (leidas.listas.length > 0 || leidas.leyendo > 0) && (
            <div className="hechas"><span>{leidas.leyendo > 0 ? `La IA está leyendo ${cuantas(leidas.leyendo)}` : `${cuantas(leidas.listas.length, 'leída', 'leídas')} con IA, sin añadir`}</span>
              {!leidas.leyendo && <button type="button" onClick={() => traer(leidas.listas).catch(avisarFallo)}><Check size={16} />Añadirlas</button>}</div>
          )}
          <div className="rollo" ref={caja}>
            {!salen.length && <Vacio titulo={k ? 'No hay ninguna así' : cual === 'falta' ? 'No falta ninguna' : 'Ninguna'}>{!k && vacio}</Vacio>}
            {grupos.map((g) => (
              <section key={g} className="grupo-cat">
                {g && <header><h2>{g}</h2><span className="tenue">{salen.filter((x) => x.grupo === g).length}</span><span className="hueco-flex" />
                  {seEligen && <button type="button" onClick={() => {
                    const ids = salen.filter((x) => x.grupo === g).map((x) => x.id);
                    const todasYa = ids.every((x) => marcadas.has(x));
                    const s = new Set(marcadas);
                    for (const x of ids) if (todasYa) s.delete(x); else s.add(x);
                    setMarcadas(s);
                  }}>{salen.filter((x) => x.grupo === g).every((x) => marcadas.has(x.id)) ? 'Ninguna' : 'Todas'}</button>}</header>}
                <ul>{salen.filter((x) => x.grupo === g).slice(0, siempre && !k ? 300 : 1000).map((x) => (
                  <li key={x.id} className={`cancion${marcadas.has(x.id) ? ' marcada-c' : ''}`} aria-current={x === c || undefined}>
                    {seEligen && <label className="marca"><input type="checkbox" checked={marcadas.has(x.id)} aria-label={`Elegir ${x.titulo}`} onChange={(e) => marcar(x.id, (e.nativeEvent as MouseEvent).shiftKey)} /></label>}
                    <button type="button" className="abre" onClick={() => ponerCon({ abierta: x.id })}><span className="tit">{x.titulo}{x.autor && <small>{x.autor}</small>}</span></button>
                    <span className="tenue sitio-c">{x.sitio}</span>
                  </li>
                ))}</ul>
              </section>
            ))}
          </div>
          {elegidas.length > 0 && (
            <div className="seleccion" role="toolbar" aria-label="Con las elegidas">
              <strong>{cuantas(elegidas.length)}</strong>
              {elegidas.some((x) => !x.letra) && <select aria-label="Categoría de las que no tienen" value={bulto} onChange={(e) => setBulto(e.target.value)}><option value="">¿En qué categoría?</option>{almacen.cat.categorias.map((y) => <option key={y.letra} value={y.letra}>{y.letra}. {y.nombre}</option>)}</select>}
              {cual === 'fuera' && nav && <Menu clase="principal" boton={<>También en Navidad<ChevronDown size={14} /></>}>{(cerrar) => [...nav.subs.map((s) => ({ s: s.slug, t: s.titulo })), { s: '', t: 'Sin tipo' }].map((s) => <Opcion key={s.s} onClick={() => {
                cerrar();
                if (hacer(tambienEn(almacen.cat, elegidas.flatMap((x) => ('fila' in x.situacion && x.situacion.fila ? [x.situacion.fila.path] : [])), NAVIDAD, s.s))) setMarcadas(new Set());
              }}>{s.t}</Opcion>)}</Menu>}
              <button type="button" className={cual === 'falta' ? 'principal' : ''} disabled={!!va} onClick={() => traer(elegidas).catch(avisarFallo)}>{va ? `Trayendo ${va}` : cual === 'falta' ? 'Añadirlas' : 'Añadirlas aparte'}</button>
              <button type="button" onClick={() => setEtiqueta(true)}><Tag size={17} />Etiquetas{conEtiquetas > 0 && ` (${conEtiquetas})`}</button>
              {cual === 'falta' && elegidas.every((x) => x.archivar) && <button type="button" onClick={() => { archivar(elegidas.map((x) => ({ clave: x.archivar as string, titulo: x.titulo })), true); setMarcadas(new Set()); }}><Archive size={17} />No las quiero</button>}
              <button type="button" onClick={() => setMarcadas(new Set())}>Soltarlas</button>
            </div>
          )}
        </div>
      )}
      {c ? <PanelCandidata key={c.id} c={c} volver={estrecho ? () => ponerCon({ abierta: '' }) : undefined} hecho={siguiente} /> : !estrecho && <div className="candidata" />}
      {etiqueta && <EtiquetasDelLote canciones={elegidas} bulto={bulto} tags={tags} suyas={suyas} setTags={setTags} setSuyas={setSuyas} cerrar={() => setEtiqueta(false)} />}
    </div>
  );
}

const alterna = (s: ReadonlySet<string> | undefined, x: string, pon = !s?.has(x)) => {
  const n = new Set(s);
  if (pon) n.add(x);
  else n.delete(x);
  return n;
};

/** Antes de añadir varias: las etiquetas de todas, y las que le van a cada una. */
function EtiquetasDelLote({ canciones, bulto, tags, suyas, setTags, setSuyas, cerrar }: {
  canciones: Candidata[]; bulto: string; tags: ReadonlySet<string>; suyas: ReadonlyMap<string, ReadonlySet<string>>;
  setTags: (t: ReadonlySet<string>) => void; setSuyas: (m: ReadonlyMap<string, ReadonlySet<string>>) => void; cerrar: () => void;
}) {
  const { cat } = useAlmacen();
  const todas = useMemo(() => etiquetas(cat), [cat]);
  const [textos, setTextos] = useState<ReadonlyMap<string, string>>(new Map());
  // Con la letra delante se acierta más. La IA no: leer cuesta, y ya se leerán al añadirlas.
  useEffect(() => {
    let vale = true;
    for (const c of canciones) if (!c.versiones[c.bulto ?? 0].repetir?.startsWith('Leer')) void textoDe(c, c.bulto).then((t) => vale && setTextos((m) => new Map(m).set(c.id, t.texto)), () => {});
    return () => { vale = false; };
    // Las elegidas no cambian con el diálogo abierto.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const filas = canciones.map((c) => {
    const t = textos.get(c.id) ?? '';
    const ya = new Set([...(leerDatos(t).tag ?? []), ...tags]);
    return { c, van: sugerirTags(todas, c.titulo, c.letra || bulto, t, 6, true).filter((e) => !ya.has(e.slug)) };
  });
  const con = filas.filter((f) => f.van.length);
  const pone = (c: Candidata, e: Etiqueta) => setSuyas(new Map(suyas).set(c.id, alterna(suyas.get(c.id), e.slug)));
  return (
    <Dialogo titulo={`Etiquetas para ${cuantas(canciones.length)}`} cerrar={cerrar} ancho={860} pie={<>
      {con.length > 0 && <button type="button" onClick={() => setSuyas(new Map([...suyas, ...con.map(({ c, van }) => [c.id, new Set([...(suyas.get(c.id) ?? []), ...van.map((e) => e.slug)])] as const)]))}>Poner todas las que propone</button>}
      <span className="hueco-flex" /><button type="button" className="principal" onClick={cerrar}>Listo</button></>}>
      <div className="etiquetas-lote">
        <section><h3>En todas</h3><ElegirEtiquetas todas={todas} puestas={new Map([...tags].map((s) => [s, 1]))} total={1} cambiar={(s, pon) => setTags(alterna(tags, s, pon))} /></section>
        <section><h3>En cada una</h3>
          {!con.length && <p className="nota">No se me ocurre ninguna por el título ni la letra.</p>}
          <ul>{con.map(({ c, van }) => (
            <li key={c.id}><span>{c.titulo}</span><div className="pildoras">{van.map((e) => <button type="button" key={e.slug} className="pildora" aria-pressed={!!suyas.get(c.id)?.has(e.slug)} onClick={() => pone(c, e)}>{e.label}</button>)}</div></li>
          ))}</ul>
        </section>
      </div>
    </Dialogo>
  );
}

