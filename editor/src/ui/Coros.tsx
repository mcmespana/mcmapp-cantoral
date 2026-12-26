/** Los coros y sus playlists: lo que la gente comparte desde las apps, y lo que se prepara aquí. */
import { ArrowLeft, CalendarDays, Copy, CornerDownRight, Eraser, Hash, Link2, ListPlus, MicVocal, MoreHorizontal, Pencil, Plus, Radio, RotateCcw, Search, Trash2, Unlink, X } from 'lucide-react';
import { type ReactNode, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useAlmacen } from '../almacen';
import { DE_EVENTO, tinte } from '../colores';
import { borrarCoro, cerrarDirecto, crearCoro, crearLista, type Directo, losCoros, nombrarCoro, NUEVA, papelera, ponerFecha, quitarListas, recuperar, type Tirada, traerCoros, useCoros, verDirecto } from '../coros';
import { antiguas, type Cantada, cantadas, conDia, type Coro, diaLargo, haceCuanto, lasDe, leerLista, type Lista, paraCampo, pasaBusqueda, type Puesta, sueltas } from '../motor/listas';
import { Buscador } from '../motor/repertorios';
import { llano } from '../motor/titulos';
import { abrirCancion, avisar, avisarFallo, enlace, ir, useEnRuta } from '../navegar';
import { useSesion } from '../sesion';
import { LetraColor } from './Categorias';
import { Cabecera, cuantas, Dialogo, Menu, Opcion, Pestanas, Vacio } from './piezas';

/** Los enlaces que abren las apps: si no están instaladas, su web. */
export const enlaceApp = (codigo: string, app: 'cantoral' | 'mcm') => `https://${app === 'mcm' ? 'mcm' : 'mcmcantoral'}.expo.app/playlist?p=${codigo}`;
export const copiarAlgo = (que: string, dice: string) => navigator.clipboard.writeText(que).then(() => avisar(dice), () => avisar('El navegador no ha dejado copiar.', undefined, true));
const listasDe = (n: number) => cuantas(n, 'playlist', 'playlists');

/** El color de cada coro: por orden de llegada, para que no baile al cambiarle el nombre. */
export function colorCoro(coros: Record<string, Coro>, id: string): string {
  const i = Object.entries(coros).sort(([x, a], [y, b]) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || x.localeCompare(y)).findIndex(([k]) => k === id);
  return i < 0 ? '#8a879a' : DE_EVENTO[(i + 3) % DE_EVENTO.length][0];
}
export const soloMira = () => useSesion().yo?.rol === 'colaborador';

export function Coros({ parte }: { parte: string }) {
  const c = useCoros();
  useEffect(() => { void traerCoros(20_000); }, [parte]);
  useEffect(() => {
    const f = () => { if (!document.hidden) void traerCoros(60_000); };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  const [id, cual] = parte.split('/');
  if (!c.cargado) return (
    <div className="pagina"><Cabecera seccion="coros" />
      {c.fallo ? <Vacio titulo="No llego a los coros"><p>{c.fallo}</p><button type="button" className="principal" onClick={() => void traerCoros()}>Probar otra vez</button></Vacio> : <p className="con-margen nota">Abriendo los coros…</p>}
    </div>
  );
  if (id === 'sueltas') return <Sueltas />;
  if (id === 'papelera') return <Papelera />;
  if (id) return <UnCoro key={id} id={id} cual={cual === 'cantadas' ? 'cantadas' : 'playlists'} />;
  return <Todos />;
}

const Volver = () => <a className="boton icono" href={enlace('coros')} aria-label="Todos los coros" title="Todos los coros"><ArrowLeft size={20} /></a>;

// ── Todos ──

function Todos() {
  const { coros, listas } = useCoros();
  const [nuevo, setNuevo] = useState(false);
  const mira = soloMira();
  const ids = Object.keys(coros).sort((x, y) => (lasDe(coros[y])[0]?.updatedAt ?? 0) - (lasDe(coros[x])[0]?.updatedAt ?? 0) || coros[x].name.localeCompare(coros[y].name, 'es'));
  const solas = sueltas(coros, listas).length;
  return (
    <div className="pagina">
      <Cabecera seccion="coros"><span className="hueco-flex" />
        {!mira && <button type="button" className="principal" onClick={() => setNuevo(true)}><Plus size={18} />Coro nuevo</button>}
      </Cabecera>
      <div className="rollo con-margen">
        {!ids.length && <Vacio titulo="Todavía no hay ningún coro"><p>Se crean aquí o desde la app, al compartir una playlist.</p></Vacio>}
        <ul className="eventos coros">
          {ids.map((id) => {
            const [ultima, ...antes] = lasDe(coros[id]);
            return (
              <li key={id} className="evento tinte" style={tinte(colorCoro(coros, id))}>
                <header><h2><a href={enlace('coros', id)}>{coros[id].name}</a></h2></header>
                {ultima ? (
                  <>
                    <a className="edicion" href={enlace('playlist', ultima.codigo)}><strong>{ultima.name}</strong><span>{mayus(diaLargo(ultima.updatedAt))}, {cuantas(ultima.songCount)}</span></a>
                    {antes.length > 0 && <div className="pildoras">{antes.slice(0, 5).map((e) => <a key={e.codigo} className="pildora" href={enlace('playlist', e.codigo)}><span>{e.name}</span><small>{haceCuanto(e.updatedAt)}</small></a>)}</div>}
                  </>
                ) : <p className="nota">Sin playlists todavía.</p>}
                <footer>
                  <a className="boton" href={enlace('coros', id)}>{antes.length > 5 ? `Las ${antes.length + 1}` : 'Abrir'}</a>
                  {ultima && <a className="boton" href={enlace('coros', `${id}/cantadas`)}>Qué han cantado</a>}
                  {!mira && <a className="boton" href={enlace('playlist', NUEVA, { coro: id })}><Plus size={17} />Playlist</a>}
                </footer>
              </li>
            );
          })}
        </ul>
        <p className="con-aire coros-pie">
          {solas > 0 && <a className="boton" href={enlace('coros', 'sueltas')}><Unlink size={17} />{listasDe(solas)} sin coro</a>}
          <a className="boton" href={enlace('coros', 'papelera')}><Trash2 size={17} />Lo borrado</a>
        </p>
      </div>
      {nuevo && <PideNombre titulo="Coro nuevo" boton="Crear" ej="Coro de San José…" cerrar={() => setNuevo(false)} hacer={async (n) => ir('coros', await crearCoro(n))} />}
    </div>
  );
}
export const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function PideNombre({ titulo, valor = '', boton, ej, max = 60, cerrar, hacer }: { titulo: string; valor?: string; boton: string; ej?: string; max?: number; cerrar: () => void; hacer: (n: string) => Promise<unknown> }) {
  const [v, setV] = useState(valor);
  const [va, setVa] = useState(false);
  const [fallo, setFallo] = useState('');
  const vale = v.trim().length >= 3 && v.trim() !== valor && !va;
  const ya = async () => {
    if (!vale) return;
    setVa(true);
    try {
      await hacer(v.trim());
      cerrar();
    } catch (e) {
      setFallo((e as Error).message);
      setVa(false);
    }
  };
  return (
    <Dialogo titulo={titulo} cerrar={cerrar} ancho={460} pie={<><span className="hueco-flex" /><button type="button" className="principal" disabled={!vale} onClick={ya}>{boton}</button></>}>
      <form className="campos-dialogo" onSubmit={(e) => { e.preventDefault(); void ya(); }}>
        <label className="entero"><span>{fallo || 'Cómo se llama'}</span><input value={v} data-foco maxLength={max} placeholder={ej} aria-invalid={!!fallo} onChange={(e) => { setV(e.target.value); setFallo(''); }} /></label>
        <button type="submit" hidden />
      </form>
    </Dialogo>
  );
}

/** Cuándo se canta. `otraVez`: además de la que ya estaba. */
export function PideFecha({ e, coro, otraVez, cerrar }: { e: Puesta; coro: string; otraVez: boolean; cerrar: () => void }) {
  const [f, setF] = useState(paraCampo(otraVez ? Date.now() : e.updatedAt));
  const ya = () => {
    if (!f) return;
    const t = conDia(f, otraVez ? Date.now() : e.updatedAt);
    cerrar();
    ponerFecha(coro, e.codigo, t, otraVez).then(() => avisar(`«${e.name}», ${diaLargo(t)}.`, { titulo: 'Deshacer', hacer: () => { ponerFecha(coro, e.codigo, e.updatedAt).catch(avisarFallo); } }), avisarFallo);
  };
  return (
    <Dialogo titulo={otraVez ? 'Volver a cantarla' : 'Cambiar la fecha'} cerrar={cerrar} ancho={420} pie={<><span className="hueco-flex" /><button type="button" className="principal" disabled={!f || (!otraVez && f === paraCampo(e.updatedAt))} onClick={ya}>{otraVez ? 'Ponerla ese día' : 'Cambiar'}</button></>}>
      <form className="campos-dialogo" onSubmit={(x) => { x.preventDefault(); ya(); }}>
        <label className="entero"><span>Día</span><input type="date" data-foco value={f} onChange={(x) => setF(x.target.value)} /></label>
        <p className="nota entero">{otraVez ? 'Cuenta como cantada otra vez, y sale por su fecha en la app.' : `La más reciente es la primera que ve el coro en la app.`}</p>
        <button type="submit" hidden />
      </form>
    </Dialogo>
  );
}

/** Quitar del coro, o borrar del todo, y poder arrepentirse. */
export function sacar(es: { codigo: string; name: string; updatedAt?: number }[], coro: string | undefined, borrar: boolean) {
  const cod = es.map((e) => e.codigo);
  const que = es.length === 1 ? `«${es[0].name}»` : listasDe(es.length);
  const n = es.length === 1 ? '' : 's';
  return quitarListas(cod, { coro, borrar }).then(() => avisar(borrar ? `${que}, borrada${n}` : `${que} fuera del coro`, {
    titulo: 'Deshacer',
    hacer: () => { void (async () => {
      try {
        for (const e of es) await (borrar ? recuperar({ codigo: e.codigo }) : ponerFecha(coro as string, e.codigo, e.updatedAt ?? Date.now()));
        avisar(es.length === 1 ? 'Ha vuelto.' : 'Han vuelto todas.');
      } catch (x) { avisarFallo(x); }
    })(); },
  }), avisarFallo);
}

/** Otra igual, para cambiarle cosas. */
export const duplicar = (l: Lista, nombre: string, coro?: string) => crearLista({ ...l, name: `${nombre} (copia)` }, coro).then((k) => { ir('playlist', k); avisar('Es una copia: cámbiala sin miedo.'); }, avisarFallo);

export function OpcionesCompartir({ codigo, y }: { codigo: string; y: (f: () => void) => () => void }) {
  return (
    <>
      <Opcion icono={<Hash size={17} />} nota="Para escribirlo en la app" onClick={y(() => copiarAlgo(codigo, `Copiado: ${codigo}`))}>Copiar el código {codigo}</Opcion>
      <Opcion icono={<Link2 size={17} />} onClick={y(() => copiarAlgo(enlaceApp(codigo, 'mcm'), 'Enlace de MCM App copiado.'))}>Enlace para MCM App</Opcion>
      <Opcion icono={<Link2 size={17} />} onClick={y(() => copiarAlgo(enlaceApp(codigo, 'cantoral'), 'Enlace de MCM Cantoral copiado.'))}>Enlace para MCM Cantoral</Opcion>
    </>
  );
}

// ── Un coro ──

function UnCoro({ id, cual }: { id: string; cual: 'playlists' | 'cantadas' }) {
  const { coros } = useCoros();
  const [q, setQ] = useEnRuta('busca', '', 'teclea');
  const [nombre, setNombre] = useState(false);
  const mira = soloMira();
  const coro = coros[id];
  if (!coro) return <Vacio titulo="Este coro ya no está"><a className="boton" href={enlace('coros')}>Ver todos</a></Vacio>;
  const n = lasDe(coro).length;
  const viejas = antiguas(coro).length;
  return (
    <div className="pagina tinte" style={tinte(colorCoro(coros, id))}>
      <Cabecera seccion="coros" titulo={coro.name} color={colorCoro(coros, id)} antes={<Volver />}>
        <Pestanas nombre={coro.name} valor={cual} cambiar={(v) => ir('coros', v === 'cantadas' ? `${id}/cantadas` : id)} opciones={[['playlists', <>Playlists <small>{n}</small></>], ['cantadas', 'Cantadas']]} />
        <Busca valor={q} poner={setQ} dice={cual === 'cantadas' ? 'Buscar una canción' : 'Buscar por nombre, código o canción'} />
        {!mira && <a className="boton principal" href={enlace('playlist', NUEVA, { coro: id })}><Plus size={18} /><span>Playlist nueva</span></a>}
        <Menu clase="icono" etiqueta="Más" boton={<MoreHorizontal size={20} />}>
          {(cerrar) => (
            <>
              <Opcion icono={<Link2 size={17} />} nota="Quien lo abra ve sus playlists" onClick={() => { cerrar(); void copiarAlgo(`https://mcmcantoral.expo.app/playlist?coro=${id}`, 'Enlace copiado.'); }}>Copiar el enlace del coro</Opcion>
              {!mira && <>
                <Opcion icono={<Pencil size={17} />} onClick={() => { cerrar(); setNombre(true); }}>Cambiar el nombre</Opcion>
                {viejas > 0 && <Opcion icono={<Eraser size={17} />} nota={`${viejas} de hace más de año y medio`} onClick={() => { cerrar(); ir('coros', id, false, { ver: 'limpieza' }); }}>Hacer limpieza</Opcion>}
                <hr />
                <Opcion icono={<Trash2 size={17} />} peligro nota={n ? 'Sus playlists siguen, sin coro, seis meses' : undefined} onClick={() => {
                  cerrar();
                  borrarCoro(id).then(() => { ir('coros'); avisar(`Coro «${coro.name}» borrado.`, { titulo: 'Deshacer', hacer: () => { recuperar({ coro: id }).then(() => ir('coros', id), avisarFallo); } }); }, avisarFallo);
                }}>Borrar el coro</Opcion>
              </>}
            </>
          )}
        </Menu>
      </Cabecera>
      <EnDirecto id={id} mira={mira} />
      {cual === 'cantadas' ? <Cantadas coro={coro} q={q} /> : <Playlists id={id} coro={coro} q={q} mira={mira} />}
      {nombre && <PideNombre titulo="Cambiar el nombre" valor={coro.name} boton="Guardar" cerrar={() => setNombre(false)} hacer={async (v) => {
        const era = coro.name;
        await nombrarCoro(id, v);
        avisar(`Ahora se llama «${v}».`, { titulo: 'Deshacer', hacer: () => { nombrarCoro(id, era).catch(avisarFallo); } });
      }} />}
    </div>
  );
}

const Busca = ({ valor, poner, dice }: { valor: string; poner: (v: string) => void; dice: string }) => (
  <label className="buscar"><Search size={18} /><input type="search" value={valor} placeholder={dice} aria-label={dice} onChange={(e) => poner(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && valor) { e.stopPropagation(); poner(''); } }} /></label>
);

function EnDirecto({ id, mira }: { id: string; mira: boolean }) {
  const [d, setD] = useState<Directo | null>(null);
  useEffect(() => {
    let vale = true;
    verDirecto(id).then((x) => { if (vale) setD(x); }, () => {});
    return () => { vale = false; };
  }, [id]);
  if (!d) return null;
  return (
    <div className="aviso-linea directo"><Radio size={18} /><span className="tit">{d.quien ? `${d.quien} está dirigiendo en directo` : 'Hay un directo abierto'}<small>{[d.cancion && `En «${d.cancion}»`, `desde ${diaLargo(d.desde)} a las ${new Date(d.desde).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' })}`].filter(Boolean).join(', ')}</small></span>
      {!mira && <button type="button" title="Quien lo siga deja de seguirlo" onClick={() => { cerrarDirecto(id).then(() => { setD(null); avisar('Directo cerrado.'); }, avisarFallo); }}>Cerrarlo</button>}</div>
  );
}

const mesDe = (t: number) => {
  const d = new Date(t);
  return mayus(d.toLocaleDateString('es', { month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }));
};

/** De la más nueva a la más vieja, por meses. */
function porMeses<T>(todas: T[], cuando: (x: T) => number): [string, T[]][] {
  const g: [string, T[]][] = [];
  for (const x of todas) {
    const m = mesDe(cuando(x));
    if (g.at(-1)?.[0] === m) g.at(-1)?.[1].push(x);
    else g.push([m, [x]]);
  }
  return g;
}

function Playlists({ id, coro, q, mira }: { id: string; coro: Coro; q: string; mira: boolean }) {
  const { cat } = useAlmacen();
  const { listas } = useCoros();
  const b = useMemo(() => new Buscador(cat), [cat]);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [abre, setAbre] = useEnRuta<'' | 'limpieza'>('ver', '');
  const setLimpia = (si: boolean) => setAbre(si ? 'limpieza' : '');
  const [fecha, setFecha] = useState<{ e: Puesta; otraVez: boolean } | null>(null);
  const k = useDeferredValue(llano(q.trim()));
  const todas = useMemo(() => lasDe(coro), [coro]);
  const salen = useMemo(() => todas.filter((e) => pasaBusqueda(b, k, e.codigo, e.name, listas[e.codigo])), [todas, k, b, listas]);
  const viejas = useMemo(() => antiguas(coro), [coro]);
  const grupos = useMemo(() => porMeses(salen, (e) => e.updatedAt), [salen]);
  const elegidas = todas.filter((e) => marcadas.has(e.codigo));
  const marca = (c: string) => { const s = new Set(marcadas); if (!s.delete(c)) s.add(c); setMarcadas(s); };
  const lote = (borrar: boolean) => { void sacar(elegidas, id, borrar); setMarcadas(new Set()); };
  return (
    <>
      <div className={marcadas.size ? 'rollo eligiendo' : 'rollo'} onKeyDown={(e) => { if (e.key === 'Escape') setMarcadas(new Set()); }}>
        {!todas.length && <Vacio titulo="Todavía no tiene playlists"><p>Prepara una aquí y saldrá en la app de todo el coro, o que la compartan desde el móvil.</p></Vacio>}
        {todas.length > 0 && !salen.length && <Vacio titulo="Ninguna es así" />}
        {grupos.map(([mes, es]) => (
          <section key={mes} className="mes">
            <h2>{mes}</h2>
            <ul>{es.map((e) => (
              <FilaLista key={e.codigo} b={b} codigo={e.codigo} nombre={e.name} n={e.songCount} cuando={e.updatedAt} lista={listas[e.codigo]} k={k} primera={e === todas[0]} marcada={marcadas.has(e.codigo)} marcar={mira ? undefined : marca}>
                {(cerrar) => {
                  const y = (f: () => void) => () => { cerrar(); f(); };
                  const l = listas[e.codigo];
                  return (
                    <>
                      <OpcionesCompartir codigo={e.codigo} y={y} />
                      {!mira && <><hr />
                        <Opcion icono={<RotateCcw size={17} />} onClick={y(() => setFecha({ e, otraVez: true }))}>Volver a cantarla</Opcion>
                        <Opcion icono={<CalendarDays size={17} />} onClick={y(() => setFecha({ e, otraVez: false }))}>Cambiar la fecha</Opcion>
                        {l && <Opcion icono={<Copy size={17} />} onClick={y(() => { void duplicar(l, e.name, id); })}>Duplicar</Opcion>}
                        <hr />
                        <Opcion icono={<Unlink size={17} />} nota="El código sigue valiendo" onClick={y(() => { void sacar([e], id, false); })}>Quitar del coro</Opcion>
                        <Opcion icono={<Trash2 size={17} />} peligro onClick={y(() => { void sacar([e], id, true); })}>Borrar</Opcion></>}
                    </>
                  );
                }}
              </FilaLista>
            ))}</ul>
          </section>
        ))}
        {!mira && !k && viejas.length > 0 && <p className="limpieza"><span>{viejas.length === 1 ? 'Hay una' : `Hay ${viejas.length}`} de hace más de año y medio. No caducan.</span><button type="button" onClick={() => setLimpia(true)}><Eraser size={17} />Hacer limpieza</button></p>}
      </div>
      {elegidas.length > 0 && (
        <div className="seleccion" role="toolbar" aria-label="Con las elegidas">
          <button type="button" className="icono" aria-label="Soltarlas" onClick={() => setMarcadas(new Set())}><X size={19} /></button>
          <strong>{listasDe(elegidas.length)}</strong>
          {elegidas.length < salen.length && <button type="button" onClick={() => setMarcadas(new Set(salen.map((e) => e.codigo)))}>Todas ({salen.length})</button>}
          <span className="corte" />
          <button type="button" onClick={() => lote(false)}><Unlink size={17} /><span>Quitar del coro</span></button>
          <button type="button" className="peligro" onClick={() => lote(true)}><Trash2 size={17} /><span>Borrar</span></button>
        </div>
      )}
      {fecha && <PideFecha {...fecha} coro={id} cerrar={() => setFecha(null)} />}
      {abre === 'limpieza' && <Limpieza id={id} viejas={viejas} cerrar={() => setLimpia(false)} />}
    </>
  );
}

/** Una playlist en la lista: el día en grande, su nombre y qué lleva. */
function FilaLista({ b, codigo, nombre, n, cuando, dice, lista, k, primera, marcada, marcar, children }: {
  b: Buscador; codigo: string; nombre: string; n: number; cuando: number; dice?: string; lista?: Lista; k: string; primera?: boolean; marcada?: boolean; marcar?: (c: string) => void; children: (cerrar: () => void) => ReactNode;
}) {
  const d = new Date(cuando);
  const lleva = useMemo(() => {
    const ts = lista ? leerLista(b, lista).filter((i) => i.tipo === 'cancion').map((i) => i.title) : [];
    // Al buscar, primero las que casan: que se vea por qué sale.
    return k ? [...ts.filter((t) => llano(t).includes(k)), ...ts.filter((t) => !llano(t).includes(k))] : ts;
  }, [b, lista, k]);
  return (
    <li className={marcada ? 'cancion puesta-fila marcada-c' : 'cancion puesta-fila'}>
      {marcar && <label className="marca"><input type="checkbox" checked={!!marcada} aria-label={`Elegir ${nombre}`} onChange={() => marcar(codigo)} /></label>}
      <a className="abre" href={enlace('playlist', codigo)}>
        <span className="dia" title={diaLargo(cuando)}><strong>{d.getDate()}</strong><small>{d.toLocaleDateString('es', { weekday: 'short' }).replace('.', '')}</small></span>
        <span className="tit"><span className="nombre-lista">{nombre}{primera && <b className="ultima" title="La primera que ve el coro en la app">La última</b>}</span><small className="canta">{lleva.join(', ') || 'Sin canciones'}</small></span>
        <span className="veces">{dice ?? cuantas(n)}</span>
        <span className="codigo">{codigo}</span>
      </a>
      <Menu clase="icono" etiqueta={`Más de ${nombre}`} ancho={300} boton={<MoreHorizontal size={20} />}>{children}</Menu>
    </li>
  );
}

/** Las de hace más de año y medio: se marcan las que se salvan. Por defecto no se borra ninguna. */
function Limpieza({ id, viejas, cerrar }: { id: string; viejas: Puesta[]; cerrar: () => void }) {
  const [fuera, setFuera] = useState<ReadonlySet<string>>(new Set());
  const [va, setVa] = useState(false);
  const todas = fuera.size === viejas.length;
  const cambia = (c: string) => { const s = new Set(fuera); if (!s.delete(c)) s.add(c); setFuera(s); };
  return (
    <Dialogo titulo="De hace más de año y medio" cerrar={cerrar} ancho={620} clase="alto" pie={<>
      <button type="button" onClick={() => setFuera(todas ? new Set() : new Set(viejas.map((e) => e.codigo)))}>{todas ? 'Ninguna' : 'Todas'}</button><span className="hueco-flex" />
      <button type="button" className="principal" disabled={!fuera.size || va} onClick={() => { setVa(true); void sacar(viejas.filter((e) => fuera.has(e.codigo)), id, true).then(cerrar); }}>{va ? 'Borrando…' : fuera.size ? `Borrar ${listasDe(fuera.size)}` : 'Borrar'}</button></>}>
      <p className="nota">No caducan. Marca las que quieras borrar: las demás se quedan, y lo que cantasteis se sigue contando.</p>
      <ul className="limpia">{viejas.map((e) => (
        <li key={e.codigo}><label className="opcion"><input type="checkbox" checked={fuera.has(e.codigo)} onChange={() => cambia(e.codigo)} /><span>{e.name}<small>{mayus(diaLargo(e.updatedAt))}, {cuantas(e.songCount)}</small></span></label></li>
      ))}</ul>
    </Dialogo>
  );
}

// ── Lo que han cantado ──

function Cantadas({ coro, q }: { coro: Coro; q: string }) {
  const { cat } = useAlmacen();
  const { listas } = useCoros();
  const [orden, setOrden] = useEnRuta<'curso' | 'siempre' | 'hace'>('orden', 'curso');
  const b = useMemo(() => new Buscador(cat), [cat]);
  const todas = useMemo(() => cantadas(b, coro, listas), [b, coro, listas]);
  const k = useDeferredValue(llano(q.trim()));
  const salen = useMemo(() => {
    const l = todas.filter((x) => (orden !== 'curso' || x.curso > 0) && (!k || llano(x.titulo).includes(k)));
    const titulo = (x: Cantada, y: Cantada) => x.titulo.localeCompare(y.titulo, 'es');
    return orden === 'curso' ? l : l.sort((x, y) => (orden === 'hace' ? x.ultima - y.ultima : y.total - x.total) || titulo(x, y));
  }, [todas, k, orden]);
  const cuantasVeces = (x: Cantada) => (orden === 'curso' ? x.curso : x.total);
  const cola = salen.flatMap((x) => x.fila?.path ?? []);
  const max = Math.max(1, ...salen.map(cuantasVeces));
  if (!todas.length) return <Vacio titulo="Aún no han cantado nada"><p>Se cuenta solo, con cada playlist que se comparte en el coro.</p></Vacio>;
  return (
    <>
      <div className="filtros"><Pestanas nombre="Orden" valor={orden} cambiar={setOrden} opciones={[['curso', 'Este curso'], ['siempre', 'Desde siempre'], ['hace', 'Las que hace más']]} /><span className="cuenta">{cuantas(salen.length)}</span></div>
      <div className="rollo">
        {!salen.length && <Vacio titulo={k ? 'Esa no la han cantado' : 'Este curso, ninguna todavía'} />}
        <ul className="lista-suelta cantadas">{salen.map((x) => (
          <li key={x.fila?.path ?? x.titulo} className="cancion">
            {x.fila ? <LetraColor letra={x.fila.letra} titulo={x.fila.categoria.nombre} /> : <span className="numero" />}
            {x.fila ? <a className="abre" href={enlace('cancion', x.fila.path.replace(/^songs\//, ''))} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); abrirCancion(x.fila?.path as string, cola); }}><span className="tit">{x.titulo}<small>{orden === 'hace' ? mayus(haceCuanto(x.ultima)) : `La última, ${haceCuanto(x.ultima)}`}</small></span></a>
              : <span className="abre"><span className="tit">{x.titulo}<small>Ya no está en el cantoral. La última, {haceCuanto(x.ultima)}</small></span></span>}
            {orden === 'hace' ? <span className="veces">{x.total} {x.total === 1 ? 'vez' : 'veces'}</span> : <>
              <span className="barra-tiempo" aria-hidden><i style={{ width: `${(100 * cuantasVeces(x)) / max}%` }} /></span>
              <span className="veces" title={x.dias.map((d) => diaLargo(d)).join('\n')}>{cuantasVeces(x)} {cuantasVeces(x) === 1 ? 'vez' : 'veces'}{orden === 'curso' && x.total > x.curso && <small>{x.total} en total</small>}</span></>}
          </li>
        ))}</ul>
      </div>
    </>
  );
}

// ── Las que no son de nadie, y lo borrado ──

function Sueltas() {
  const { cat } = useAlmacen();
  const { coros, listas } = useCoros();
  const [q, setQ] = useEnRuta('busca', '', 'teclea');
  const mira = soloMira();
  const b = useMemo(() => new Buscador(cat), [cat]);
  const k = useDeferredValue(llano(q.trim()));
  const todas = useMemo(() => sueltas(coros, listas), [coros, listas]);
  const salen = todas.filter(([c, l]) => pasaBusqueda(b, k, c, String(l.name ?? ''), l));
  return (
    <div className="pagina">
      <Cabecera seccion="coros" titulo="Sin coro" color="#8a879a" antes={<Volver />}><Busca valor={q} poner={setQ} dice="Buscar por nombre, código o canción" /></Cabecera>
      <div className="rollo">
        <p className="cuando">Compartidas con un código, sin ser de ningún coro. Caducan a los seis meses de la última vez que se tocan.</p>
        {!salen.length && <Vacio titulo={todas.length ? 'Ninguna es así' : 'No hay ninguna'} />}
        {porMeses(salen, ([, l]) => l.updatedAt).map(([mes, es]) => <section key={mes} className="mes"><h2>{mes}</h2><ul>{es.map(([c, l]) => {
          const nombre = l.name || `Playlist ${c}`;
          return (
            <FilaLista key={c} b={b} codigo={c} nombre={nombre} n={l.songs?.length ?? 0} cuando={l.updatedAt} dice={l.by} lista={l} k={k}>
              {(cerrar) => {
                const y = (f: () => void) => () => { cerrar(); f(); };
                return (
                  <>
                    <OpcionesCompartir codigo={c} y={y} />
                    {!mira && <><hr />
                      {Object.entries(coros).map(([id, x]) => <Opcion key={id} icono={<CornerDownRight size={17} />} onClick={y(() => { ponerFecha(id, c, l.updatedAt).then(() => avisar(`«${nombre}» ya es de ${x.name}.`, { titulo: 'Verla ahí', hacer: () => ir('coros', id) }), avisarFallo); })}>Pasarla a {x.name}</Opcion>)}
                      <hr />
                      <Opcion icono={<Trash2 size={17} />} peligro onClick={y(() => { void sacar([{ codigo: c, name: nombre }], undefined, true); })}>Borrar</Opcion></>}
                  </>
                );
              }}
            </FilaLista>
          );
        })}</ul></section>)}
      </div>
    </div>
  );
}

function Papelera() {
  const [cosas, setCosas] = useState<Tirada[] | null>(null);
  const [fallo, setFallo] = useState('');
  const mira = soloMira();
  useEffect(() => { papelera().then(setCosas, (e: Error) => setFallo(e.message)); }, []);
  const vuelve = (x: Tirada) => recuperar(x.que === 'coro' ? { coro: x.id } : { codigo: x.id }).then(() => {
    setCosas((cosas ?? []).filter((y) => y !== x));
    const suyo = Object.entries(losCoros().coros).find(([, c]) => c.playlists?.[x.id]);
    avisar(`«${x.datos.name || x.id}» ha vuelto${suyo ? ` a ${suyo[1].name}` : ''}.`, { titulo: 'Abrir', hacer: () => ir(x.que === 'coro' ? 'coros' : 'playlist', x.id) });
  }, avisarFallo);
  return (
    <div className="pagina">
      <Cabecera seccion="coros" titulo="Lo borrado" color="#8a879a" antes={<Volver />} />
      <div className="rollo">
        {fallo ? <Vacio titulo="No llego a lo borrado"><p>{fallo}</p></Vacio> : !cosas ? <p className="cuando">Mirando…</p> : !cosas.length && <Vacio titulo="No hay nada borrado" />}
        <ul className="lista-suelta">{cosas?.map((x) => (
          <li key={x.que + x.id} className="cancion borrada">
            {x.que === 'coro' ? <MicVocal size={20} /> : <ListPlus size={20} />}
            <span className="abre"><span className="tit">{x.datos.name || (x.que === 'coro' ? x.id : `Playlist ${x.id}`)}<small>{[x.que === 'coro' ? 'Coro' : `Código ${x.id}, ${cuantas(x.datos.songs?.length ?? 0)}`, `borrad${x.que === 'coro' ? 'o' : 'a'} ${haceCuanto(x.cuando)}${x.quien ? ` por ${x.quien}` : x.origen === 'editor' ? '' : ' desde la app'}`].join(', ')}</small></span></span>
            {!mira && <button type="button" onClick={() => { void vuelve(x); }}><RotateCcw size={17} />Recuperar</button>}
          </li>
        ))}</ul>
      </div>
    </div>
  );
}
