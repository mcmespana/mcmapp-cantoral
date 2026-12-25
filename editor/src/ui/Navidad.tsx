/** Todo lo de Navidad: los repertorios de cada edición, los villancicos y de dónde salen. */
import { CalendarPlus, ChevronDown, Copy, Eye, EyeOff, ListChecks, Plus, RefreshCw, Search, Smartphone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { cargarFuentes, useFuentes } from '../fuentes';
import { mostrar, type Notacion } from '../motor/acordes';
import { type Fila, NAVIDAD, numerar } from '../motor/catalogo';
import { buscarDoce, FUENTE_2008, numeroAjeno } from '../motor/fuentes';
import {
  apagadas, apagar, Buscador, deLaEdicion, desdePlaylist, type Edicion, ediciones, enlazar, esEnsayo, eventos, guardarPack, type Item, nuevaEdicion, nuevoEvento, reloj, type Repertorio, seCanta, slugLibre, temaDe, tiempos, veces,
} from '../motor/repertorios';
import { llano } from '../motor/titulos';
import type { Candidata, Version } from '../motor/traer';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ir, useAjuste, useAncho } from '../navegar';
import { MenuEstado, MenuNavidad } from './Acciones';
import { ListaCandidatas } from './Importar';
import { cuantas, Dialogo, Menu, Numero, Opcion, Pestanas, Vacio } from './piezas';
import { versionDoce } from './Traer';

export function Navidad({ parte }: { parte: string }) {
  const a = useAlmacen();
  const { cat } = a;
  const { fuentes, cotejo } = useFuentes();
  const [clave, setClave] = useAjuste('edicion', '');
  const [dialogo, setDialogo] = useState<'' | 'edicion' | 'playlist'>('');
  const eds = useMemo(() => ediciones(cat.archivos), [cat]);
  const ed = eds.find((e) => e.clave === clave) ?? eds[0];
  const cual = parte === 'canciones' || parte === 'fuentes' ? parte : 'repertorios';
  const faltan = cotejo ? [...cotejo.villancicos.values(), ...cotejo.c2008.values()].filter((s) => s.como === 'falta').length : 0;
  return (
    <div className="pagina">
      <header className="barra">
        <h1>Navidad</h1>
        <Pestanas nombre="Navidad" valor={cual} cambiar={(v) => ir('navidad', v === 'repertorios' ? '' : v)}
          opciones={[['repertorios', 'Repertorios'], ['canciones', 'Villancicos'], ['fuentes', <>Word y 2008 {fuentes && faltan > 0 && <small key="n">{faltan}</small>}</>]]} />
        <span className="hueco-flex" />
        {cual !== 'fuentes' && eds.length > 0 && (
          <Menu clase="como-campo" etiqueta="Edición" boton={<>{ed.titulo}<ChevronDown size={14} /></>}>
            {(cerrar) => (
              <>
                {eds.map((e) => <Opcion key={e.clave || 'sin'} elegida={e === ed} onClick={() => { cerrar(); setClave(e.clave); }}>{e.titulo}</Opcion>)}
                <hr /><Opcion icono={<CalendarPlus size={17} />} onClick={() => { cerrar(); setDialogo('edicion'); }}>Otra edición o evento</Opcion>
              </>
            )}
          </Menu>
        )}
      </header>
      {cual === 'repertorios' ? <Repertorios ed={ed} eds={eds} playlist={() => setDialogo('playlist')} nueva={() => setDialogo('edicion')} /> : cual === 'canciones' ? <Villancicos ed={ed} /> : <Fuentes />}
      {dialogo === 'edicion' && <NuevaEdicion cerrar={() => setDialogo('')} alCrear={setClave} />}
      {dialogo === 'playlist' && <DePlaylist ed={ed} cerrar={() => setDialogo('')} />}
    </div>
  );
}

/** Un repertorio nuevo en esta edición, y a montarlo. */
function crearRepertorio(ed: Edicion | undefined, titulo: string, items: Item[] = [], mas: Partial<Repertorio> = {}) {
  const a = almacen.actual;
  const p: Repertorio = { slug: slugLibre(a, [titulo, ed?.year].filter(Boolean).join(' ')), targetMinutes: 60, ...(ed?.eventId && ed.year ? deLaEdicion(a, ed.eventId, ed.year) : {}), ...mas, title: titulo, items };
  if (hacer(guardarPack(enlazar(new Buscador(almacen.cat), p), `Repertorio «${titulo}»`))) ir('repertorio', p.slug);
}

function Repertorios({ ed, eds, playlist, nueva }: { ed: Edicion | undefined; eds: Edicion[]; playlist: () => void; nueva: () => void }) {
  const { cat } = useAlmacen();
  const b = useMemo(() => new Buscador(cat), [cat]);
  if (!ed) return <Vacio titulo="Todavía no hay ningún evento"><button type="button" className="principal" onClick={nueva}><CalendarPlus size={18} />Crear el primero</button></Vacio>;
  const nombre = `Repertorio ${ed.packs.filter(seCanta).length + 1}`;
  return (
    <div className="rollo con-margen">
      <ul className="repertorios">
        {ed.packs.map((p) => {
          const t = tiempos(b, p);
          const n = p.items.filter((i) => i.tipo === 'cancion').length;
          const sin = p.items.filter((i) => i.tipo === 'cancion' && !b.fila(i)).length;
          const obj = p.targetMinutes * 60;
          const canta = p.items.flatMap((i) => (i.tipo === 'cancion' ? [b.fila(i)?.titulo ?? ''] : [])).filter(Boolean);
          return (
            <li key={p.slug} className="repertorio">
              <Numero valor={p.order ?? null} etiqueta={`Orden de ${p.title}`} poner={(k) => hacer(guardarPack({ ...p, order: k }, `«${p.title}» es el ${k}`))} />
              <a href={enlace('repertorio', p.slug)} className="abre">
                <span className="tit">{p.title}<small>{cuantas(n)}{esEnsayo(p) && ', ensayo'}{p.date && `, ${p.date.split('-').reverse().slice(0, 2).join('/')}`}{p.start && ` a las ${p.start}`}{sin > 0 && `, ${sin} sin encontrar`}</small></span>
                {canta.length > 1 && <span className="de-que-va">Empieza con {canta[0]} y acaba con {canta.at(-1)}</span>}
                <span className="barra-tiempo" title={`Objetivo: ${p.targetMinutes} min`}><i style={{ width: `${Math.min(100, (100 * t.total) / obj)}%` }} className={t.total > obj ? 'pasa' : ''} /></span>
                <span className="tiempo">{t.aprox && 'unos '}{reloj(t.total)}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {!ed.packs.length && <Vacio titulo={`${ed.titulo} está sin repertorios`} />}
      <div className="fila-mandos con-aire">
        <button type="button" className="principal" onClick={() => crearRepertorio(ed, nombre)}><Plus size={18} />Repertorio nuevo</button>
        <Menu boton={<><Copy size={17} />Copiar uno</>} ancho={330}>
          {(cerrar) => eds.filter((e) => e.packs.length).map((e) => (
            <section key={e.clave}><p className="nota">{e.titulo}</p>{e.packs.map((p) => <Opcion key={p.slug} nota={cuantas(p.items.filter((i) => i.tipo === 'cancion').length)} onClick={() => {
              cerrar();
              crearRepertorio(ed, e === ed ? `${p.title} (copia)` : p.title, p.items, { targetMinutes: p.targetMinutes, notes: p.notes, defaultDuration: p.defaultDuration, start: p.start, ...(e === ed ? {} : { order: p.order }) });
            }}>{p.title}</Opcion>)}</section>
          ))}
        </Menu>
        <button type="button" onClick={playlist}><Smartphone size={17} />Desde una playlist de la app</button>
        {ed.listado ? <a className="boton" href={enlace('repertorio', ed.listado.slug)}><ListChecks size={17} />Listado general</a>
          : ed.eventId && ed.year && <button type="button" onClick={() => {
            const nav = cat.filas.filter((f) => f.categoria.clave === NAVIDAD);
            crearRepertorio(ed, 'Listado general', nav.map((f) => ({ ...temaDe(f), ...(f.numero === null ? {} : { n: f.numero }) })), { listado: true, notes: 'Todas las canciones de la edición. Las grises no se cantan este año.' });
          }}><ListChecks size={17} />Hacer el listado general</button>}
      </div>
    </div>
  );
}

function NuevaEdicion({ cerrar, alCrear }: { cerrar: () => void; alCrear: (clave: string) => void }) {
  const evs = eventos(almacen.actual);
  const ids = Object.keys(evs);
  const [id, setId] = useState(ids[0] ?? '');
  const [f, setF] = useState({ titulo: '', coro: '', anio: String(new Date().getFullYear() + (ids.length ? 1 : 0)), sitio: '', fecha: '' });
  const pon = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const anio = Number(f.anio);
  const vale = (id || f.titulo.trim()) && anio >= 2000 && anio <= 2100;
  return (
    <Dialogo titulo="Otra edición o evento" cerrar={cerrar} pie={<><span className="hueco-flex" /><button type="button" className="principal" disabled={!vale} onClick={() => {
      let suyo = id;
      if (!suyo) {
        const l = nuevoEvento(almacen.actual, f.titulo, f.coro);
        almacen.aplicar(l);
        suyo = l.id;
      }
      hacer(nuevaEdicion(almacen.actual, suyo, anio, f.sitio.trim(), f.fecha));
      alCrear(`${suyo}|${anio}`);
      cerrar();
    }}>Crear</button></>}>
      <div className="campos-dialogo">
        <label><span>Evento</span><select value={id} onChange={(e) => setId(e.target.value)}>{ids.map((k) => <option key={k} value={k}>{evs[k].title}</option>)}<option value="">Uno nuevo</option></select></label>
        {!id && <><label><span>Cómo se llama</span><input value={f.titulo} onChange={pon('titulo')} /></label><label><span>Coro</span><input value={f.coro} onChange={pon('coro')} /></label></>}
        <label><span>Año</span><input value={f.anio} inputMode="numeric" onChange={pon('anio')} /></label>
        <label><span>Lugar</span><input value={f.sitio} onChange={pon('sitio')} /></label>
        <label><span>Fecha</span><input type="date" value={f.fecha} onChange={pon('fecha')} /></label>
      </div>
    </Dialogo>
  );
}

function DePlaylist({ ed, cerrar }: { ed: Edicion | undefined; cerrar: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [va, setVa] = useState(false);
  const traer = async () => {
    const c = /(\d{4})(?!\d)/.exec(codigo.replace(/\s/g, ''))?.[1] ?? codigo.trim();
    setVa(true);
    try {
      const r = await pedir<{ playlist: Record<string, unknown> }>(`/api/editor/playlist/${encodeURIComponent(c)}`);
      const { items, faltan } = desdePlaylist(new Buscador(almacen.cat), r.playlist);
      cerrar();
      crearRepertorio(ed, String(r.playlist.name ?? '').trim() || `Playlist ${c}`, items);
      if (faltan.length) avisar(`${faltan.length === 1 ? `No he encontrado «${faltan[0]}»` : `No he encontrado ${faltan.length}`}: te lo marco en la lista.`);
    } catch (e) {
      avisarFallo(e);
    } finally {
      setVa(false);
    }
  };
  return (
    <Dialogo titulo="Desde una playlist de la app" cerrar={cerrar} ancho={420} pie={<><span className="hueco-flex" /><button type="button" className="principal" disabled={!codigo.trim() || va} onClick={traer}>{va ? 'Buscándola…' : 'Traerla'}</button></>}>
      <div className="campos-dialogo"><label className="entero"><span>El código de cuatro cifras, o el enlace</span><input value={codigo} inputMode="text" autoFocus onChange={(e) => setCodigo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && codigo.trim()) void traer(); }} /></label></div>
    </Dialogo>
  );
}

// ── Los villancicos ──

function Villancicos({ ed }: { ed: Edicion | undefined }) {
  const { cat } = useAlmacen();
  const { cotejo } = useFuentes();
  const estrecho = useAncho() < 900;
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  const [q, setQ] = useState('');
  const [solo, setSolo] = useState<'' | 'nunca' | 'ajenos' | 'apagadas' | 'prestadas'>('');
  const b = useMemo(() => new Buscador(cat), [cat]);
  const nav = cat.porClave.get(NAVIDAD);
  const cuenta = useMemo(() => veces(b, (ed?.packs ?? []).filter(seCanta)), [b, ed]);
  const off = useMemo(() => apagadas(b, ed?.listado ?? null), [b, ed]);
  if (!nav) return <Vacio titulo="No hay categoría de Navidad" />;
  const todas = [...cat.de(nav.letra), ...cat.filas.filter((f) => f.categoria !== nav && f.tambien.some((t) => t.categoria === NAVIDAD))];
  const sub = (f: Fila) => (f.categoria === nav ? f.sub : (f.tambien.find((t) => t.categoria === NAVIDAD)?.sub ?? ''));
  const ajeno = (f: Fila) => (cotejo ? numeroAjeno(f, cotejo.duenos) : '');
  const k = llano(q.trim());
  const filtros: Record<Exclude<typeof solo, ''>, (f: Fila) => boolean> = {
    nunca: (f) => f.numero !== 0 && !off.has(f.path) && !cuenta.has(f.path), ajenos: (f) => !!ajeno(f), apagadas: (f) => off.has(f.path), prestadas: (f) => f.categoria !== nav,
  };
  const salen = todas.filter((f) => (!k || llano(`${f.titulo} ${f.autor}`).includes(k)) && (!solo || filtros[solo](f)));
  const grupos = [
    { t: 'En todos los repertorios', c: '', filas: salen.filter((f) => f.numero === 0 && f.categoria === nav) },
    ...nav.subs.map((s) => ({ t: s.titulo, c: s.color, filas: salen.filter((f) => sub(f) === s.slug && !(f.numero === 0 && f.categoria === nav)) })),
    { t: 'Sin tipo', c: '', filas: salen.filter((f) => !nav.subs.some((s) => s.slug === sub(f)) && !(f.numero === 0 && f.categoria === nav)) },
  ].filter((g) => g.filas.length);
  const cola = grupos.flatMap((g) => g.filas.map((f) => f.path));
  const NOMBRES = { nunca: 'Sin cantar', ajenos: 'Con el número de otra', apagadas: 'No se cantan', prestadas: 'De otra categoría' };
  return (
    <>
      <div className="filtros">
        <label className="buscar"><Search size={18} aria-hidden /><input type="search" value={q} placeholder="Buscar villancico" aria-label="Buscar villancico" onChange={(e) => setQ(e.target.value)} /></label>
        {(Object.keys(NOMBRES) as (keyof typeof NOMBRES)[]).map((s) => {
          const n = todas.filter(filtros[s]).length;
          return n > 0 || solo === s ? <button type="button" key={s} className="pildora" aria-pressed={solo === s} onClick={() => setSolo(solo === s ? '' : s)}>{NOMBRES[s]} {n}</button> : null;
        })}
        <span className="cuenta">{cuantas(salen.length)}</span>
      </div>
      <div className="rollo">
        {!salen.length && <Vacio titulo="No hay ninguno así" />}
        {grupos.map((g) => (
          <section key={g.t} className="grupo-cat">
            <header><h2>{g.c && <i className="punto-tipo" style={{ background: g.c }} />}{g.t}</h2><span className="tenue">{g.filas.length}</span></header>
            <ul>{g.filas.map((f) => {
              const v = cuenta.get(f.path);
              const no = off.has(f.path);
              return (
                <li key={f.path} className={no ? 'cancion apagada' : 'cancion'}>
                  {f.categoria === nav ? <Numero valor={f.numero} etiqueta={`Número de ${f.titulo}`} poner={(n) => hacer(numerar(almacen.cat, f.path, n))} /> : <span className="numero" title={f.categoria.nombre}>{f.letra}{f.numero}</span>}
                  <a className="abre" href={enlace('cancion', f.path.replace(/^songs\//, ''))} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); abrirCancion(f.path, cola); }}>
                    <span className="tit">{f.titulo}<small>{ajeno(f) || (f.categoria !== nav ? `Vive en ${f.categoria.nombre}` : f.autor)}</small></span></a>
                  <span className="veces" title={v ? v.en.join(', ') : undefined}>{v ? `${v.n} ${v.n === 1 ? 'vez' : 'veces'}` : ''}</span>
                  {!estrecho && <span className="tono-fila">{f.tono && mostrar(f.tono, notacion)}{f.capo > 0 && <small>C{f.capo}</small>}</span>}
                  <MenuEstado filas={[f]} clase="icono" boton={<i className={`punto-estado e-${f.estado || 'lista'}`} />} />
                  <MenuNavidad filas={[f]} clase="tipo-boton" boton={<><i className="punto-tipo" style={{ background: nav.subs.find((s) => s.slug === sub(f))?.color }} />{!estrecho && (nav.subs.find((s) => s.slug === sub(f))?.corto || nav.subs.find((s) => s.slug === sub(f))?.titulo || 'Sin tipo')}</>} />
                  {ed?.eventId && ed.year && <button type="button" className="icono" aria-pressed={no} aria-label={no ? `Que se cante en ${ed.year}` : `No cantarla en ${ed.year}`} title={no ? `No se canta en ${ed.year}` : `Se canta en ${ed.year}`}
                    onClick={() => hacer(apagar(b, ed.eventId as string, ed.year as number, temaDe(f), !no))}>{no ? <EyeOff size={18} /> : <Eye size={18} />}</button>}
                </li>
              );
            })}</ul>
          </section>
        ))}
      </div>
    </>
  );
}

// ── El Word de villancicos y el cantoral de 2008 ──

function Fuentes() {
  const { cat } = useAlmacen();
  const { fuentes, cotejo, fallo } = useFuentes();
  const [cual, setCual] = useAjuste<'word' | '2008'>('fuenteNavidad', 'word');
  const [pide, setPide] = useState(false);
  const letra = cat.porClave.get(NAVIDAD)?.letra ?? '';
  const word = useMemo((): Candidata[] => {
    if (!fuentes || !cotejo) return [];
    return fuentes.villancicos.map((v): Candidata => ({
      id: `v${v.id}`, titulo: v.titulo, autor: v.autor, sitio: v.numero === null ? '' : `nº ${v.numero}`, grupo: '', letra, numero: v.numero, estado: 'revisar', avisos: v.avisos, situacion: cotejo.villancicos.get(v.id) ?? { como: 'falta' },
      versiones: [{ nombre: 'Word', texto: v.cho, original: { texto: v.original } }, ...(cotejo.villancicos.get(v.id)?.como === 'falta' ? buscarDoce(fuentes.doce, v.titulo, v.autor, 2).map((d) => versionDoce(d)) : [])],
    }));
  }, [fuentes, cotejo, letra]);
  const c2008 = useMemo((): Candidata[] => {
    if (!fuentes || !cotejo) return [];
    return fuentes.c2008.pages.flatMap((p) => p.songs.filter((s) => !s.repeat).map((s): Candidata => {
      const original = { fotos: [`/api/villancicos/pdf/page/${p.page}`] };
      const pon = (t: string) => `{title: ${s.title}}\n{meta: fuente ${FUENTE_2008(p.page)}}\n${t}`;
      const ia: Version = {
        nombre: 'Leída con IA', original,
        pedir: async () => {
          const pdf = await fetch(original.fotos[0]);
          if (!pdf.ok) throw new Error('No he podido abrir la página del cantoral.');
          const fd = new FormData();
          fd.append('files', new File([await pdf.blob()], `pagina-${p.page}.pdf`, { type: 'application/pdf' }));
          fd.append('only', s.title);
          const r = await pedir<{ songs: { text: string; doubts?: string[] }[] }>('/api/song/read', fd);
          if (!r.songs[0]) throw new Error('La IA no la ha encontrado en esa página.');
          const x = await pedir<{ cho: string }>('/api/song/import/preview', { text: r.songs[0].text });
          return { texto: pon(x.cho.replace(/^\{title:[^\n]*\n/m, '')), original };
        },
      };
      return {
        id: `p${p.page}|${s.title}`, titulo: s.title, autor: '', sitio: s.n ? `nº ${s.n}` : '', grupo: `Página ${p.page}`, letra, numero: s.n ?? null, sub: s.sub, estado: 'revisar', avisos: [],
        situacion: cotejo.c2008.get(`${p.page}|${s.title}`) ?? { como: 'falta' }, ver: 'original', bulto: almacen.ia ? 1 : 0,
        versiones: [{ nombre: 'En blanco, con el papel al lado', texto: pon(''), original }, ...(almacen.ia ? [ia] : []), ...buscarDoce(fuentes.doce, s.title, '', 2).map((d) => versionDoce(d))],
      };
    }));
  }, [fuentes, cotejo, letra]);
  if (fallo && !fuentes) return <Vacio titulo="No he podido abrirlos"><p>{fallo}</p></Vacio>;
  if (!fuentes) return <p className="cargando">Leyendo el Word y el cantoral de 2008…</p>;
  const extra = (
    <>
      <Pestanas nombre="Fuente" valor={cual} cambiar={setCual} opciones={[['word', 'Word'], ['2008', 'Cantoral de 2008']]} />
      {cual === 'word' && almacen.modo === 'servidor' && !almacen.nube && <button type="button" className="pildora" onClick={() => setPide(true)}><RefreshCw size={15} />Actualizar el Word</button>}
    </>
  );
  return (
    <>
      <ListaCandidatas key={cual} todas={cual === 'word' ? word : c2008} nombre={cual === 'word' ? 'el Word' : 'el de 2008'} extra={extra} />
      {pide && <ActualizarWord cerrar={() => setPide(false)} />}
    </>
  );
}

function ActualizarWord({ cerrar }: { cerrar: () => void }) {
  const [url, setUrl] = useAjuste('wordVillancicos', '');
  const [va, setVa] = useState(false);
  useEffect(() => { if (url && !/docs\.google\.com/.test(url)) setUrl(''); }, [url, setUrl]);
  return (
    <Dialogo titulo="Actualizar el Word de villancicos" cerrar={cerrar} pie={<><span className="hueco-flex" /><button type="button" className="principal" disabled={!url || va} onClick={() => {
      setVa(true);
      pedir<{ unchanged?: boolean }>('/api/villancicos/word/refresh', { url }).then(async (r) => {
        if (!r.unchanged) await cargarFuentes(true);
        avisar(r.unchanged ? 'Ya tenías la última versión.' : 'Word actualizado.');
        cerrar();
      }, avisarFallo).finally(() => setVa(false));
    }}>{va ? 'Bajándolo…' : 'Bajar el último'}</button></>}>
      <div className="campos-dialogo"><label className="entero"><span>Enlace del Google Doc, compartido con cualquiera que tenga el enlace</span><input value={url} inputMode="url" onChange={(e) => setUrl(e.target.value)} /></label></div>
    </Dialogo>
  );
}
