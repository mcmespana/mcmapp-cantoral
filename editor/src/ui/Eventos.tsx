/** Los eventos, cada uno con su color: sus ediciones, sus repertorios y lo que se canta en ellos. */
import { ArrowLeft, CalendarPlus, Check, ChevronDown, Copy, ListChecks, Pencil, Plus, Smartphone, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { almacen, apuntar, pedir, useAlmacen } from '../almacen';
import { colorEvento, DE_EVENTO, tinte } from '../colores';
import { mostrar, type Notacion } from '../motor/acordes';
import { NAVIDAD } from '../motor/catalogo';
import {
  borrarEdicion, borrarEvento, Buscador, cambiarEvento, deLaEdicion, desdePlaylist, type Edicion, ediciones, enlazar, esDeNavidad, esEnsayo, type Evento, eventos, guardarPack, type Item, nuevoEvento, ponerEdicion, reloj, type Repertorio, repertorios, seCanta, slugLibre, temaDe, tiempos, veces,
} from '../motor/repertorios';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ir, useAjuste } from '../navegar';
import { LetraColor } from './Categorias';
import { Cabecera, cuantas, Dialogo, Menu, Numero, Opcion, Pestanas, Vacio } from './piezas';
import { Villancicos } from './Villancicos';

export const rutaEdicion = (id?: string, year?: number) => (id && year ? `${id}/${year}` : 'sueltos');
const dia = (f = '') => { const [y, m, d] = f.split('-').map(Number); return d ? new Date(y, m - 1, d).toLocaleDateString('es', { day: 'numeric', month: 'long' }) : ''; };
const nCanciones = (p: Repertorio) => p.items.filter((i) => i.tipo === 'cancion').length;

export function Eventos({ parte }: { parte: string }) {
  const [id, anio, cual] = parte.split('/');
  if (id === 'sueltos') return <Sueltos />;
  if (id && anio) return <UnaEdicion key={`${id}/${anio}`} id={id} year={Number(anio)} canciones={cual === 'canciones'} />;
  return <Todos />;
}

// ── Todos los eventos ──

function Todos() {
  const { cat } = useAlmacen();
  const evs = useMemo(() => eventos(cat.archivos), [cat]);
  const eds = useMemo(() => ediciones(cat.archivos), [cat]);
  const b = useMemo(() => new Buscador(cat), [cat]);
  const [dialogo, setDialogo] = useState<{ de?: string; edicion?: string } | null>(null);
  const sueltos = eds.filter((e) => !e.eventId);
  const ultima = (id: string) => Math.max(0, ...eds.filter((e) => e.eventId === id).map((e) => e.year ?? 0));
  const ids = Object.keys(evs).sort((x, y) => ultima(y) - ultima(x) || evs[x].title.localeCompare(evs[y].title, 'es'));
  return (
    <div className="pagina">
      <Cabecera seccion="eventos">
        <span className="hueco-flex" />
        <button type="button" className="principal" onClick={() => setDialogo({})}><CalendarPlus size={18} />Evento nuevo</button>
      </Cabecera>
      <div className="rollo con-margen">
        {!ids.length && <Vacio titulo="Todavía no hay ningún evento"><p>Un concierto, una Pascua, un encuentro: cada uno con su color, sus años y sus repertorios.</p></Vacio>}
        <ul className="eventos">
          {ids.map((id) => {
            const suyas = eds.filter((e) => e.eventId === id).sort((x, y) => (y.year ?? 0) - (x.year ?? 0));
            const [e, ...antes] = suyas;
            const datos = evs[id].editions[String(e?.year)];
            return (
              <li key={id} className="evento tinte" style={tinte(colorEvento(cat.archivos, id))}>
                <header>
                  <h2>{evs[id].title}</h2>
                  <button type="button" className="icono" aria-label={`Editar ${evs[id].title}`} title="Nombre, color y coro" onClick={() => setDialogo({ de: id })}><Pencil size={18} /></button>
                  {evs[id].choir && <p>{evs[id].choir?.name}</p>}
                </header>
                {e ? (
                  <>
                    <a className="edicion" href={enlace('eventos', rutaEdicion(id, e.year))}><strong>{e.year}</strong><span>{[dia(datos?.date), datos?.place].filter(Boolean).join(', ') || cuantas(e.packs.length, 'repertorio', 'repertorios')}</span></a>
                    {e.packs.length > 0 ? <div className="pildoras">{e.packs.map((p) => <a key={p.slug} className="pildora" href={enlace('repertorio', p.slug)}><span>{p.title}</span><small>{cuantas(nCanciones(p))}{nCanciones(p) > 0 && `, ${reloj(tiempos(b, p).total)}`}</small></a>)}</div> : <p className="nota">Sin repertorios todavía.</p>}
                  </>
                ) : <p className="nota">Todavía no tiene ninguna edición.</p>}
                <footer>
                  {antes.map((x) => <a key={x.clave} className="boton" href={enlace('eventos', rutaEdicion(id, x.year))}>{x.year}</a>)}
                  <button type="button" onClick={() => setDialogo({ edicion: id })}><Plus size={17} />Otro año</button>
                </footer>
              </li>
            );
          })}
        </ul>
        {sueltos.length > 0 && <p className="con-aire"><a href={enlace('eventos', 'sueltos')}>{cuantas(sueltos.reduce((n, e) => n + e.packs.length + (e.listado ? 1 : 0), 0), 'repertorio', 'repertorios')} sin evento</a></p>}
      </div>
      {dialogo && (dialogo.edicion ? <DialogoEdicion id={dialogo.edicion} cerrar={() => setDialogo(null)} /> : <DialogoEvento id={dialogo.de} cerrar={() => setDialogo(null)} />)}
    </div>
  );
}

function DialogoEvento({ id, cerrar }: { id?: string; cerrar: () => void }) {
  const a = almacen.actual;
  const evs = eventos(a);
  const ev: Evento | undefined = id ? evs[id] : undefined;
  const usados = Object.keys(evs).map((k) => colorEvento(a, k));
  const [f, setF] = useState({
    titulo: ev?.title ?? '', coro: ev?.choir?.name ?? '', categoria: ev ? (esDeNavidad(ev) ? NAVIDAD : '') : '',
    color: ev ? colorEvento(a, id) : (DE_EVENTO.find(([c]) => !usados.includes(c)) ?? DE_EVENTO[0])[0],
    anio: String(new Date().getFullYear()), sitio: '', fecha: '',
  });
  const pon = (x: Partial<typeof f>) => setF({ ...f, ...x });
  const anio = Number(f.fecha.slice(0, 4) || f.anio);
  const vale = f.titulo.trim() && (ev || (anio >= 2000 && anio <= 2100));
  const conPacks = !!id && repertorios(a).some((p) => p.eventId === id);
  const guardar = () => {
    if (!vale) return;
    if (id) {
      hacer(cambiarEvento(a, id, f));
      return cerrar();
    }
    const l = nuevoEvento(a, f);
    // De una vez, para que se deshaga de una vez.
    for (const [k, v] of ponerEdicion(new Map([...a, ...l.pon] as [string, string][]), l.id, anio, f.sitio, f.fecha).pon) l.pon.set(k, v);
    hacer(l);
    cerrar();
    ir('eventos', rutaEdicion(l.id, anio));
  };
  return (
    <Dialogo titulo={ev ? 'Editar el evento' : 'Evento nuevo'} cerrar={cerrar} pie={<>
      {id && <button type="button" className="peligro" disabled={conPacks} title={conPacks ? 'Primero hay que borrar sus repertorios' : undefined} onClick={() => { hacer(borrarEvento(a, id)); cerrar(); ir('eventos'); }}><Trash2 size={17} />Borrar</button>}
      <span className="hueco-flex" /><button type="button" className="principal" disabled={!vale} onClick={guardar}>{ev ? 'Guardar' : 'Crear'}</button></>}>
      <form className="campos-dialogo" onSubmit={(e) => { e.preventDefault(); guardar(); }}>
        <label className="entero"><span>Cómo se llama</span><input value={f.titulo} data-foco placeholder="Vigilia Pascual, Concierto de fin de curso…" onChange={(e) => pon({ titulo: e.target.value })} /></label>
        <div className="entero campo-suelto" role="radiogroup" aria-label="Color"><span>Color</span>
          <div className="muestras">{DE_EVENTO.map(([c, n]) => <button type="button" key={c} role="radio" aria-checked={f.color === c} aria-label={n} title={n} className="tinte" style={tinte(c)} onClick={() => pon({ color: c })}>{f.color === c && <Check size={20} />}</button>)}</div></div>
        {!ev && <><label><span>Fecha</span><input type="date" value={f.fecha} onChange={(e) => pon({ fecha: e.target.value })} /></label>
          {!f.fecha && <label><span>O solo el año</span><input value={f.anio} inputMode="numeric" onChange={(e) => pon({ anio: e.target.value })} /></label>}
          <label><span>Lugar</span><input value={f.sitio} onChange={(e) => pon({ sitio: e.target.value })} /></label></>}
        <label><span>Coro</span><input value={f.coro} onChange={(e) => pon({ coro: e.target.value })} /></label>
        <label><span>Qué canciones se ofrecen al montarlo</span><select value={f.categoria} onChange={(e) => pon({ categoria: e.target.value })}><option value="">Todo el cantoral</option><option value={NAVIDAD}>Las de Navidad</option></select></label>
        <button type="submit" hidden />
      </form>
    </Dialogo>
  );
}

function DialogoEdicion({ id, year, cerrar }: { id: string; year?: number; cerrar: () => void }) {
  const a = almacen.actual;
  const ev = eventos(a)[id];
  const ed = year ? ev.editions[String(year)] : undefined;
  const siguiente = Math.max(new Date().getFullYear() - 1, ...Object.keys(ev.editions).map(Number)) + 1;
  const [f, setF] = useState({ anio: String(year ?? siguiente), sitio: ed?.place ?? '', fecha: ed?.date ?? '' });
  const anio = year ?? Number(f.anio);
  const repe = !year && !!ev.editions[String(anio)];
  const vale = anio >= 2000 && anio <= 2100 && !repe;
  const conPacks = !!year && repertorios(a).some((p) => p.eventId === id && p.year === year);
  const guardar = () => {
    if (!vale) return;
    hacer(ponerEdicion(a, id, anio, f.sitio, f.fecha));
    cerrar();
    ir('eventos', rutaEdicion(id, anio));
  };
  return (
    <Dialogo titulo={year ? `${ev.title} ${year}` : `Otro año de ${ev.title}`} cerrar={cerrar} pie={<>
      {year && <button type="button" className="peligro" disabled={conPacks} title={conPacks ? 'Primero hay que borrar sus repertorios' : undefined} onClick={() => { hacer(borrarEdicion(a, id, year)); cerrar(); ir('eventos'); }}><Trash2 size={17} />Borrar este año</button>}
      <span className="hueco-flex" /><button type="button" className="principal" disabled={!vale} onClick={guardar}>{year ? 'Guardar' : 'Crear'}</button></>}>
      <form className="campos-dialogo" onSubmit={(e) => { e.preventDefault(); guardar(); }}>
        {!year && <label><span>{repe ? 'Ese año ya está' : 'Año'}</span><input value={f.anio} inputMode="numeric" data-foco aria-invalid={repe} onChange={(e) => setF({ ...f, anio: e.target.value })} /></label>}
        <label><span>Fecha</span><input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value, ...(year || !e.target.value ? {} : { anio: e.target.value.slice(0, 4) }) })} /></label>
        <label className={year ? undefined : 'entero'}><span>Lugar</span><input value={f.sitio} onChange={(e) => setF({ ...f, sitio: e.target.value })} /></label>
        <button type="submit" hidden />
      </form>
    </Dialogo>
  );
}

// ── Una edición ──

function UnaEdicion({ id, year, canciones }: { id: string; year: number; canciones: boolean }) {
  const { cat } = useAlmacen();
  const [dialogo, setDialogo] = useState<'' | 'evento' | 'edicion' | 'otra' | 'playlist'>('');
  const ev = eventos(cat.archivos)[id];
  const eds = useMemo(() => ediciones(cat.archivos), [cat]);
  const ed = eds.find((e) => e.eventId === id && e.year === year);
  // Al añadir una canción a un repertorio, se ofrece primero la última edición abierta.
  useEffect(() => { apuntar('edicion', `${id}|${year}`); }, [id, year]);
  if (!ed) return <Vacio titulo="Este evento ya no está"><a className="boton" href={enlace('eventos')}>Ver todos</a></Vacio>;
  const datos = ev?.editions[String(year)];
  const deEl = eds.filter((e) => e.eventId === id).sort((x, y) => (y.year ?? 0) - (x.year ?? 0));
  const color = colorEvento(cat.archivos, id);
  const nav = esDeNavidad(ev);
  return (
    <div className="pagina">
      <Cabecera seccion="eventos" titulo={ev?.title ?? ed.titulo} color={color} antes={<a className="boton icono" href={enlace('eventos')} aria-label="Todos los eventos" title="Todos los eventos"><ArrowLeft size={20} /></a>}>
        <Menu clase="como-campo anio" etiqueta="Año" boton={<>{year}<ChevronDown size={15} /></>}>
          {(cerrar) => (
            <>
              {deEl.map((e) => <Opcion key={e.clave} elegida={e === ed} nota={cuantas(e.packs.length, 'repertorio', 'repertorios')} onClick={() => { cerrar(); ir('eventos', rutaEdicion(id, e.year) + (canciones ? '/canciones' : '')); }}>{e.year}</Opcion>)}
              <hr /><Opcion icono={<CalendarPlus size={17} />} onClick={() => { cerrar(); setDialogo('otra'); }}>Otro año</Opcion>
            </>
          )}
        </Menu>
        <Pestanas nombre={ev?.title ?? 'Evento'} valor={canciones ? 'canciones' : 'repertorios'} cambiar={(v) => ir('eventos', rutaEdicion(id, year) + (v === 'canciones' ? '/canciones' : ''))} opciones={[['repertorios', 'Repertorios'], ['canciones', nav ? 'Villancicos' : 'Canciones']]} />
        <span className="hueco-flex" />
        {ev && <button type="button" aria-label="Editar el evento" onClick={() => setDialogo('evento')}><Pencil size={17} /><span>Editar</span></button>}
      </Cabecera>
      <p className="cuando"><button type="button" onClick={() => setDialogo('edicion')}>{[dia(datos?.date), datos?.place].filter(Boolean).join(', ') || 'Poner la fecha y el lugar'}<Pencil size={14} /></button>{ev?.choir && <span>{ev.choir.name}</span>}</p>
      {!canciones ? <Repertorios ed={ed} eds={eds} nav={nav} playlist={() => setDialogo('playlist')} /> : nav ? <Villancicos ed={ed} /> : <LasQueSeCantan ed={ed} />}
      {dialogo === 'evento' && <DialogoEvento id={id} cerrar={() => setDialogo('')} />}
      {(dialogo === 'edicion' || dialogo === 'otra') && <DialogoEdicion id={id} year={dialogo === 'edicion' ? year : undefined} cerrar={() => setDialogo('')} />}
      {dialogo === 'playlist' && <DePlaylist ed={ed} cerrar={() => setDialogo('')} />}
    </div>
  );
}

/** Los que no son de ningún evento. */
function Sueltos() {
  const { cat } = useAlmacen();
  const eds = useMemo(() => ediciones(cat.archivos), [cat]);
  const ed: Edicion = { clave: '', titulo: 'Sin evento', packs: eds.filter((e) => !e.eventId).flatMap((e) => [...e.packs, ...(e.listado ? [e.listado] : [])]), listado: null };
  return (
    <div className="pagina">
      <Cabecera seccion="eventos" titulo="Sin evento" color="#8a879a" antes={<a className="boton icono" href={enlace('eventos')} aria-label="Todos los eventos"><ArrowLeft size={20} /></a>} />
      <Repertorios ed={ed} eds={eds} nav={false} />
    </div>
  );
}

/** Un repertorio nuevo en esta edición, y a montarlo. */
export function crearRepertorio(ed: Edicion | undefined, titulo: string, items: Item[] = [], mas: Partial<Repertorio> = {}) {
  const a = almacen.actual;
  const p: Repertorio = { slug: slugLibre(a, [titulo, ed?.year].filter(Boolean).join(' ')), targetMinutes: 60, ...(ed?.eventId && ed.year ? deLaEdicion(a, ed.eventId, ed.year) : {}), ...mas, title: titulo, items };
  if (hacer(guardarPack(enlazar(new Buscador(almacen.cat), p), `Repertorio «${titulo}»`))) ir('repertorio', p.slug);
}

function Repertorios({ ed, eds, nav, playlist }: { ed: Edicion; eds: Edicion[]; nav: boolean; playlist?: () => void }) {
  const { cat } = useAlmacen();
  const b = useMemo(() => new Buscador(cat), [cat]);
  const nombre = `Repertorio ${ed.packs.filter(seCanta).length + 1}`;
  return (
    <div className="rollo con-margen">
      {!ed.packs.length && <Vacio titulo="Todavía no tiene repertorios"><p>Empieza uno en blanco, o copia el de otro año y cámbialo.</p></Vacio>}
      <div className="fila-mandos mandos-evento">
        <button type="button" className="principal" onClick={() => crearRepertorio(ed, nombre)}><Plus size={18} />Repertorio nuevo</button>
        <Menu boton={<><Copy size={17} />Copiar uno</>} ancho={330}>
          {(cerrar) => eds.filter((e) => e.packs.length).map((e) => (
            <section key={e.clave}><p className="nota"><i className="punto-tipo" style={{ background: colorEvento(cat.archivos, e.eventId) }} /> {e.titulo}</p>{e.packs.map((p) => <Opcion key={p.slug} nota={cuantas(nCanciones(p))} onClick={() => {
              cerrar();
              crearRepertorio(ed, e === ed ? `${p.title} (copia)` : p.title, p.items, { targetMinutes: p.targetMinutes, notes: p.notes, defaultDuration: p.defaultDuration, start: p.start, ...(e === ed ? {} : { order: p.order }) });
            }}>{p.title}</Opcion>)}</section>
          ))}
        </Menu>
        {playlist && <button type="button" onClick={playlist}><Smartphone size={17} />Desde una playlist de la app</button>}
        {ed.listado ? <a className="boton" href={enlace('repertorio', ed.listado.slug)}><ListChecks size={17} />Listado general</a>
          : nav && ed.eventId && ed.year && <button type="button" onClick={() => {
            const suyas = cat.filas.filter((f) => f.categoria.clave === NAVIDAD);
            crearRepertorio(ed, 'Listado general', suyas.map((f) => ({ ...temaDe(f), ...(f.numero === null ? {} : { n: f.numero }) })), { listado: true, notes: 'Todas las canciones de la edición. Las grises no se cantan este año.' });
          }}><ListChecks size={17} />Hacer el listado general</button>}
      </div>
      <ul className="repertorios">
        {ed.packs.map((p) => {
          const t = tiempos(b, p);
          const sin = p.items.filter((i) => i.tipo === 'cancion' && !b.fila(i)).length;
          const obj = p.targetMinutes * 60;
          const canta = p.items.flatMap((i) => (i.tipo === 'cancion' ? [b.fila(i)?.titulo ?? ''] : [])).filter(Boolean);
          return (
            <li key={p.slug} className={esEnsayo(p) ? 'repertorio ensayo' : 'repertorio'}>
              <Numero valor={p.order ?? null} etiqueta={`Orden de ${p.title}`} poner={(k) => hacer(guardarPack({ ...p, order: k }, `«${p.title}» es el ${k}`))} />
              <a href={enlace('repertorio', p.slug)} className="abre">
                <span className="tit">{p.title}<small>{cuantas(nCanciones(p))}{esEnsayo(p) && ', ensayo'}{!ed.eventId && p.event && `, ${p.event}`}{p.date && `, ${dia(p.date)}`}{p.start && ` a las ${p.start}`}{sin > 0 && `, ${sin} sin encontrar`}</small></span>
                {canta.length > 1 && <span className="de-que-va">Empieza con {canta[0]} y acaba con {canta.at(-1)}</span>}
                <span className="barra-tiempo" title={`Objetivo: ${p.targetMinutes} min`}><i style={{ width: `${Math.min(100, (100 * t.total) / obj)}%` }} className={t.total > obj ? 'pasa' : ''} /></span>
                <span className="tiempo">{t.aprox && 'sobre '}{reloj(t.total)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Todo lo que suena en una edición, y cuántas veces. */
function LasQueSeCantan({ ed }: { ed: Edicion }) {
  const { cat } = useAlmacen();
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  const b = useMemo(() => new Buscador(cat), [cat]);
  const todas = useMemo(() => [...veces(b, ed.packs)].map(([k, v]) => ({ k, v, f: cat.porPath.get(k) })).sort((x, y) => y.v.n - x.v.n || x.v.titulo.localeCompare(y.v.titulo, 'es')), [b, cat, ed]);
  const cola = todas.flatMap((x) => (x.f ? [x.k] : []));
  return (
    <div className="rollo">
      {!todas.length && <Vacio titulo="Aún no hay canciones"><p>Aquí saldrán todas las que pongas en sus repertorios.</p></Vacio>}
      <ul className="lista-suelta">{todas.map(({ k, v, f }) => (
        <li key={k} className="cancion">
          {f ? <LetraColor letra={f.letra} titulo={f.categoria.nombre} /> : <span className="numero" />}
          {f ? <a className="abre" href={enlace('cancion', k.replace(/^songs\//, ''))} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); abrirCancion(k, cola); }}><span className="tit">{f.titulo}<small>{v.en.join(', ')}</small></span></a>
            : <span className="abre"><span className="tit">{v.titulo}<small className="malo-texto">No está en el cantoral</small></span></span>}
          <span className="veces">{v.n} {v.n === 1 ? 'vez' : 'veces'}</span>
          <span className="tono-fila">{f?.tono && mostrar(f.tono, notacion)}</span>
        </li>
      ))}</ul>
    </div>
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
      <div className="campos-dialogo"><label className="entero"><span>El código de cuatro cifras, o el enlace</span><input value={codigo} inputMode="text" data-foco onChange={(e) => setCodigo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && codigo.trim()) void traer(); }} /></label></div>
    </Dialogo>
  );
}
