/** Una playlist: se monta igual que un repertorio, se guarda sola y llega a las apps en el momento. */
import { ArrowLeft, BookOpen, CalendarDays, CalendarHeart, Copy, History, MoreHorizontal, RotateCcw, Trash2, Unlink } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAlmacen } from '../almacen';
import { tinte } from '../colores';
import { conDia, cantadas, comoRepertorio, type Coro, diaLargo, haceCuanto, leerLista, type Lista, nombreDeSerie, NUNCA, paraCampo, paraCopiar, type Puesta } from '../motor/listas';
import { deQueCoro, type Guardado, losCoros, type Mesa, NUEVA, recuperar, traerCoros, useCoros, useMesa, type Version, versiones } from '../coros';
import { Buscador, ediciones, type Item } from '../motor/repertorios';
import { abrirCancion, avisar, avisarFallo, enlace, ir, useRuta } from '../navegar';
import { colorCoro, duplicar, mayus, OpcionesCompartir, PideFecha, sacar, soloMira } from './Coros';
import { crearRepertorio } from './Eventos';
import { Montaje, Sacar } from './Repertorio';
import { cuantas, Dialogo, Menu, Opcion, Vacio } from './piezas';

const DICE: Record<Guardado, string> = { si: 'Guardada', va: 'Guardando…', no: 'Sin guardar', vacia: '', choque: '' };

export function Playlist({ codigo }: { codigo: string }) {
  const c = useCoros();
  const { con } = useRuta();
  useEffect(() => { void traerCoros(20_000); }, []);
  const m = useMesa(codigo, codigo === NUEVA ? con.coro : undefined);
  // Recién creada: ya tiene su código, y su dirección es esa.
  const suyo = m?.codigo;
  useEffect(() => { if (codigo === NUEVA && suyo && suyo !== NUEVA) ir('playlist', suyo, true, { ver: con.ver }); }, [codigo, suyo, con.ver]);
  if (!m || (codigo === NUEVA && !c.cargado)) return !c.cargado && !c.fallo ? <p className="con-margen nota">Abriendo la playlist…</p>
    : <Vacio titulo={c.cargado ? 'Esta playlist ya no está' : 'No llego a las playlists'}>{c.cargado ? <p>Puede que la hayan borrado: mira en <a href={enlace('coros', 'papelera')}>lo borrado</a>.</p> : <button type="button" className="principal" onClick={() => void traerCoros()}>Probar otra vez</button>}<a className="boton" href={enlace('coros')}>Ver los coros</a></Vacio>;
  return <Abierta m={m} />;
}

function Abierta({ m }: { m: Mesa }) {
  const { cat } = useAlmacen();
  const { coros, listas } = useCoros();
  const mira = soloMira();
  const b = useMemo(() => new Buscador(cat), [cat]);
  const [dialogo, setDialogo] = useState<'' | 'fecha' | 'otra' | 'historial' | 'repertorio'>('');
  const { codigo, items } = m;
  const nueva = codigo === NUEVA;
  const lista = listas[codigo] as Lista | undefined;
  const suyo = deQueCoro(codigo);
  const id = suyo?.id ?? m.coro;
  const coro = id ? coros[id] : undefined;
  const e: Puesta | undefined = suyo?.coro.playlists?.[codigo] && { ...suyo.coro.playlists[codigo], codigo };
  const cuando = e?.updatedAt ?? (nueva ? m.fecha : lista?.updatedAt ?? m.fecha);
  const nombre = m.nombre || (nueva ? '' : `Playlist ${codigo}`);
  const veces = useMemo(() => new Map((coro ? cantadas(b, sin(coro, codigo), listas) : []).flatMap((x) => (x.fila ? [[x.fila.path, { n: x.total, dice: `La última, ${haceCuanto(x.ultima)}` }] as const] : []))), [b, coro, codigo, listas]);
  const otras = useMemo(() => [...paraCopiar(b, coros, Object.fromEntries(Object.entries(listas).filter(([k]) => k !== codigo)), id, (x) => `${x.name}, ${haceCuanto(x.updatedAt)}`), ...ediciones(cat.archivos)], [b, coros, listas, codigo, id, cat]);
  const p = comoRepertorio(codigo, nombre || 'Playlist', items, { date: paraCampo(cuando), ...(coro ? { event: coro.name } : {}) });
  const volver = id ? enlace('coros', id) : enlace('coros', nueva ? '' : 'sueltas');
  const borrar = () => { ir('coros', id ?? 'sueltas'); void sacar([{ codigo, name: nombre, updatedAt: e?.updatedAt }], id, true); };

  return (
    <div className="editor">
      <header className="cabecera tinte" style={tinte(id ? colorCoro(coros, id) : '#8a879a')}>
        <a className="boton icono" aria-label={coro ? `Volver a ${coro.name}` : 'Volver a los coros'} href={volver}><ArrowLeft size={20} /></a>
        <div className="titulo">
          <h1 className="solo-voz">{nombre || 'Playlist nueva'}</h1>
          <input className="titulo-campo" value={m.nombre} readOnly={mira} aria-label="Nombre de la playlist" placeholder={nueva ? nombreDeSerie(m.fecha) : nombre} maxLength={80} autoFocus={nueva && !m.nombre}
            onChange={(x) => m.poner({ nombre: x.target.value }, true)} onKeyDown={(x) => x.key === 'Enter' && x.currentTarget.blur()} />
          <div className="datos-lista">
            {coro && id && <a className="sitio" href={enlace('coros', id)}><span>{coro.name}</span></a>}
            {nueva ? <label className="sitio" title="Cuándo se canta"><CalendarDays size={14} /><input type="date" aria-label="Cuándo se canta" value={paraCampo(m.fecha)} onChange={(x) => { if (x.target.value) m.ponerFecha(conDia(x.target.value, Date.now())); }} /></label>
              : e && !mira ? <button type="button" className="sitio" title="Cambiar la fecha" onClick={() => setDialogo('fecha')}><CalendarDays size={14} /><span>{diaLargo(cuando)}</span></button>
                : <span className="sitio quieto"><span>{e ? diaLargo(cuando) : `Sin coro${lista?.expiresAt && lista.expiresAt < NUNCA ? `, caduca el ${new Date(lista.expiresAt).toLocaleDateString('es', { day: 'numeric', month: 'long' })}` : ''}`}</span></span>}
          </div>
        </div>
        {!mira && DICE[m.como] && <span className={m.como === 'no' ? 'como-va malo-texto' : 'como-va'} role="status" title={m.porque || undefined}>{DICE[m.como]}</span>}
        {!nueva && <span className="codigo grande" title="El código, para abrirla en la app">{codigo}</span>}
        {!nueva && <Sacar lista b={b} p={{ ...p, notes: `Ábrela en la app con el código ${codigo}: https://mcm.expo.app/playlist?p=${codigo}` }} antes={(y) => <OpcionesCompartir codigo={codigo} y={y} />} />}
        {!nueva && <Menu clase="icono" etiqueta="Más" boton={<MoreHorizontal size={20} />}>
          {(cerrar) => {
            const y = (f: () => void) => () => { cerrar(); f(); };
            return (
              <>
                <Opcion icono={<BookOpen size={17} />} onClick={y(() => { const ps = [...new Set(items.flatMap((i) => b.fila(i)?.path ?? []))]; if (ps[0]) abrirCancion(ps[0], ps); })}>Repasar sus canciones</Opcion>
                <Opcion icono={<History size={17} />} onClick={y(() => setDialogo('historial'))}>Cómo estaba antes</Opcion>
                {!mira && lista && <>
                  {e && <Opcion icono={<RotateCcw size={17} />} onClick={y(() => setDialogo('otra'))}>Volver a cantarla</Opcion>}
                  <Opcion icono={<Copy size={17} />} onClick={y(() => { void duplicar(lista, nombre, id); })}>Duplicar</Opcion>
                  <Opcion icono={<CalendarHeart size={17} />} nota="Una copia en un evento" onClick={y(() => setDialogo('repertorio'))}>Hacer un repertorio</Opcion>
                  <hr />
                  {id && <Opcion icono={<Unlink size={17} />} nota="El código sigue valiendo" onClick={y(() => { void sacar([{ codigo, name: nombre, updatedAt: e?.updatedAt }], id, false); })}>Quitar del coro</Opcion>}
                  <Opcion icono={<Trash2 size={17} />} peligro onClick={y(borrar)}>Borrar</Opcion>
                </>}
              </>
            );
          }}
        </Menu>}
      </header>

      {m.como === 'choque' && <div className="aviso-linea choca"><span className="tit">{m.suya ? `${m.suya.by || 'Otra persona'} la ha cambiado mientras tanto` : 'La han borrado mientras tanto'}<small>{m.suya ? cambio(leerLista(b, m.suya), items) : 'Lo tuyo sigue aquí.'}</small></span>
        {m.suya ? <button type="button" onClick={() => m.elegir('suya')}>Quedarme con la suya</button> : <button type="button" onClick={() => ir('coros', id)}>Dejarla borrada</button>}
        <button type="button" className="principal" onClick={() => m.elegir('mia')}>{m.suya ? 'Poner la mía' : 'Volver a ponerla'}</button></div>}
      {m.como === 'vacia' && !nueva && !mira && <div className="aviso-linea choca"><span className="tit">Sin canciones no se guarda<small>En la app sigue como estaba.</small></span><button type="button" onClick={m.deshacer}>Deshacer</button><button type="button" className="peligro" onClick={borrar}>Borrar la playlist</button></div>}

      <Montaje p={p} b={b} nv={false} eds={otras} leer={() => m.items} guarda={(x) => m.poner({ items: x })} deshacer={m.deshacer} coro={{ mira, veces }} />

      {(dialogo === 'fecha' || dialogo === 'otra') && e && id && <PideFecha e={{ ...e, name: nombre }} coro={id} otraVez={dialogo === 'otra'} cerrar={() => setDialogo('')} />}
      {dialogo === 'historial' && <Antes m={m} b={b} mira={mira} cerrar={() => setDialogo('')} />}
      {dialogo === 'repertorio' && <ARepertorio nombre={nombre} items={items} cerrar={() => setDialogo('')} />}
    </div>
  );
}

/** Un coro sin una de sus playlists: al montarla, lo que cuenta es lo cantado antes. */
const sin = (c: Coro, codigo: string): Coro => ({
  ...c, playlists: Object.fromEntries(Object.entries(c.playlists ?? {}).filter(([k]) => k !== codigo)), log: Object.fromEntries(Object.entries(c.log ?? {}).filter(([, x]) => x.code !== codigo)),
});
const titulos = (l: Item[]) => l.map((i) => i.title);
/** En qué se diferencian dos, dicho corto: lo que gana la primera sobre la segunda. */
function cambio(suya: Item[], mia: Item[]): string {
  const [a, z] = [titulos(suya), titulos(mia)];
  const de = (x: string[], n: string) => (x.length ? `${n} ${x.slice(0, 3).map((t) => `«${t}»`).join(', ')}${x.length > 3 ? ` y ${x.length - 3} más` : ''}` : '');
  return [de(a.filter((t) => !z.includes(t)), 'En la suya está'), de(z.filter((t) => !a.includes(t)), 'Solo en la tuya')].filter(Boolean).join('. ') || 'Llevan las mismas canciones: cambia el orden, el tono o las notas.';
}

/** Cada vez que se ha guardado, y volver a cualquiera. */
function Antes({ m, b, mira, cerrar }: { m: Mesa; b: Buscador; mira: boolean; cerrar: () => void }) {
  const [vs, setVs] = useState<Version[] | null>(null);
  const [fallo, setFallo] = useState('');
  const [cual, setCual] = useState<Version | null>(null);
  useEffect(() => { versiones(m.codigo).then((v) => { const con = v.filter((x) => x.lista); setVs(con); setCual(con[1] ?? con[0] ?? null); }, (e: Error) => setFallo(e.message)); }, [m.codigo]);
  const suya = useMemo(() => (cual?.lista ? leerLista(b, cual.lista) : []), [cual, b]);
  const [ahora, antes] = [new Set(titulos(m.items)), new Set(titulos(suya))];
  const salen = m.items.filter((i) => !antes.has(i.title));
  const hora = (t: number) => `${diaLargo(t)} a las ${new Date(t).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' })}`;
  return (
    <Dialogo titulo="Cómo estaba antes" cerrar={cerrar} ancho={860} clase="alto" pie={!mira && cual && cual !== vs?.[0] && <><span className="nota">Lo de ahora también se queda guardado aquí.</span><span className="hueco-flex" /><button type="button" className="principal" onClick={() => {
      cerrar();
      recuperar({ codigo: m.codigo, version: cual.id }).then(() => { m.llega(losCoros().listas[m.codigo]); avisar('Ya está como estaba.'); }, avisarFallo);
    }}>Volver a esta</button></>}>
      {fallo ? <p>{fallo}</p> : !vs ? <p>Buscando…</p> : (
        <div className="historial">
          <ul>{vs.map((v, k) => <li key={v.id}><button type="button" aria-current={v === cual || undefined} onClick={() => setCual(v)}><span className="tit">{k ? mayus(hora(v.cuando)) : 'La de ahora'}<small>{[v.quien || (v.origen === 'editor' ? 'Desde aquí' : 'Desde la app'), v.nota, cuantas(v.lista?.songs?.length ?? 0)].filter(Boolean).join(', ')}</small></span></button></li>)}</ul>
          <ol className="de-antes">
            {suya.map((i, k) => <li key={k} className={ahora.has(i.title) ? undefined : 'mas'}>{i.title}{i.tipo === 'cancion' && i.key && <small>{i.key}</small>}</li>)}
            {salen.map((i, k) => <li key={`f${k}`} className="menos">{i.title}</li>)}
          </ol>
        </div>
      )}
    </Dialogo>
  );
}

/** Una copia en un evento, donde se le ponen horas y se publica con el cantoral. */
function ARepertorio({ nombre, items, cerrar }: { nombre: string; items: Item[]; cerrar: () => void }) {
  const { cat } = useAlmacen();
  const eds = ediciones(cat.archivos).filter((e) => e.eventId);
  return (
    <Dialogo titulo="Hacer un repertorio" cerrar={cerrar} ancho={460}>
      <p className="nota">¿En qué evento? La playlist se queda como está.</p>
      <div className="elige-evento">
        {eds.map((e) => <Opcion key={e.clave} icono={<CalendarHeart size={17} />} nota={cuantas(e.packs.length, 'repertorio', 'repertorios')} onClick={() => { cerrar(); crearRepertorio(e, nombre, items.map(({ ...i }) => { if ('crudo' in i) delete i.crudo; return i; })); }}>{e.titulo}</Opcion>)}
        {!eds.length && <p>Aún no hay ningún evento. <a href={enlace('eventos')}>Crea el primero.</a></p>}
      </div>
    </Dialogo>
  );
}
