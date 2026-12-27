/** Lo que se decide desde aquí de la app MCM Cantoral. Lo guarda `scripts/admin/app_cantoral.py`, y les llega a todos en el momento. */
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorServidor, pedir, useAlmacen } from '../almacen';
import { traerCoros, useCoros } from '../coros';
import { diaLargo, paraCampo } from '../motor/listas';
import { type AjustesApp, type Clave, comoVa, deEdicion, type ElEvento, falla, finDelDia, hayCodigo, leerNavidad, type Navidad, packsDe, paraGuardar, type Por, reparos } from '../motor/navidad';
import { ediciones, type Repertorio, repertorios } from '../motor/repertorios';
import { slug } from '../motor/titulos';
import { avisar, avisarFallo } from '../navegar';
import { cuantas, Dialogo, Pestanas } from './piezas';

const RAIZ = '/api/editor/app';
const ETIQUETA = 'consolacion';
const POR: [Por, string][] = [['', 'Lo elige quien dirige'], ['both', 'Internet y wifi del coro'], ['cloud', 'Solo internet'], ['local', 'Solo wifi del coro']];
const dia = (f: string) => new Date(`${f}T12:00`).toLocaleDateString('es', { day: 'numeric', month: 'long' });
interface Todo { ajustes: AjustesApp | null; claves: Clave[] | null }

export function AppCantoral() {
  const [d, setD] = useState<Todo | null>(null);
  const [fallo, setFallo] = useState('');
  const [va, setVa] = useState(false);
  const mira = () => { setFallo(''); pedir<Todo>(RAIZ).then(setD, (e: Error) => setFallo(e.message)); };
  useEffect(mira, []);
  if (!d) return <section><h2>App MCM Cantoral</h2>{fallo ? <div className="ajuste"><span className="malo-texto">{fallo}</span><button type="button" onClick={mira}>Probar otra vez</button></div> : <p className="nota">Abriendo…</p>}</section>;

  /** Con lo que se tenía delante: si otra persona lo ha cambiado entretanto, se ve lo suyo. */
  const pon = async (ruta: string, x: object, a = d.ajustes): Promise<AjustesApp | null> => {
    setVa(true);
    try {
      const r = await pedir<{ ajustes: AjustesApp }>(`${RAIZ}/${ruta}`, { era: a?.updatedAt ?? null, ...x }, 'PUT', 40);
      setD((t) => t && { ...t, ajustes: r.ajustes });
      return r.ajustes;
    } catch (e) {
      if (e instanceof ErrorServidor && e.datos.choque) setD((t) => t && { ...t, ajustes: e.datos.ajustes as AjustesApp | null });
      avisarFallo(e);
      return null;
    } finally {
      setVa(false);
    }
  };
  return (
    <>
      <ModoNavidad a={d.ajustes} va={va} pon={pon} />
      <Revision a={d.ajustes} va={va} pon={pon} />
      <Claves claves={d.claves} llegan={(claves) => setD((t) => t && { ...t, claves })} mira={mira} />
    </>
  );
}
type Pon = (ruta: string, x: object, a?: AjustesApp | null) => Promise<AjustesApp | null>;

// ── Navidad ──

function ModoNavidad({ a, va, pon }: { a: AjustesApp | null; va: boolean; pon: Pon }) {
  const { cat } = useAlmacen();
  const [n, setN] = useState(() => leerNavidad(a));
  const [abre, setAbre] = useState(false);
  const antes = useMemo(() => leerNavidad(a), [a]);
  const ahora = useRef(antes);
  ahora.current = antes;
  useEffect(() => setN(antes), [antes]);
  const packs = useMemo(() => repertorios(cat.archivos), [cat]);
  const revision = !!(a?.data?.review as { enabled?: boolean } | undefined)?.enabled;
  const como = comoVa(antes, paraCampo(Date.now()), revision);
  const guarda = async (x: Navidad, dicho: string) => {
    const mal = falla(x);
    if (mal) { avisar(mal, undefined, true); return false; }
    setN(x);
    const r = await pon('navidad', paraGuardar(x));
    if (!r) { setN(ahora.current); return false; }
    // El código no se puede deshacer: de él solo se guarda la huella.
    avisar(dicho, x.evento?.codigo || (antes.evento?.codigoDe && !leerNavidad(r).evento?.codigoDe) ? undefined : { titulo: 'Deshacer', hacer: () => void pon('navidad', paraGuardar(antes), r) });
    return true;
  };
  // Se guardan al parar, no a cada tecla: escribiendo un año se pasa por el 2 y por el 20.
  const mandadas = useRef('');
  const fechas = () => {
    const x = { ...antes, desde: n.desde, hasta: n.hasta };
    const van = `${x.desde}|${x.hasta}|${a?.updatedAt ?? 0}`;
    if (van === mandadas.current || (x.desde === antes.desde && x.hasta === antes.hasta) || [x.desde, x.hasta].some((f) => f && f < '2020')) return;
    mandadas.current = van;
    void guarda(x, 'Fechas cambiadas.');
  };
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(fechas, 1200); return () => clearTimeout(t); }, [n.desde, n.hasta]);
  const e = antes.evento;
  const suyos = e ? packs.filter((p) => (e.packs.length ? e.packs.includes(p.slug) : p.eventId === e.eventId && p.year === e.year)) : [];
  return (
    <section>
      <h2>Modo Navidad</h2>
      <label className="ajuste"><span>El evento en Inicio y los villancicos los primeros<small className={`debajo${como.va ? ' dice-bien' : ''}`}>{como.dice}</small></span>
        <input type="checkbox" checked={n.puesta} disabled={va} onChange={(ev) => void guarda({ ...antes, puesta: ev.target.checked }, ev.target.checked ? 'Encendido.' : 'Apagado: la app vuelve a ser la de siempre.')} /></label>
      <div className="ajuste"><span>Cuándo<small className="debajo">Fuera de esos días se apaga solo.</small></span>
        <span className="botones de-a">
          <input type="date" aria-label="Desde" value={n.desde} onChange={(ev) => setN({ ...n, desde: ev.target.value })} onBlur={fechas} />
          <span>a</span>
          <input type="date" aria-label="Hasta" value={n.hasta} onChange={(ev) => setN({ ...n, hasta: ev.target.value })} onBlur={fechas} />
        </span></div>
      <div className="ajuste"><label htmlFor="la-primera">Categoría que sale la primera</label>
        <select id="la-primera" value={n.categoria} disabled={va} onChange={(ev) => void guarda({ ...antes, categoria: ev.target.value }, 'Cambiada.')}>
          <option value="">Ninguna</option>
          {n.categoria && !cat.porClave.has(n.categoria) && <option value={n.categoria}>{n.categoria}</option>}
          {cat.categorias.map((c) => <option key={c.clave} value={c.clave}>{c.nombre}</option>)}
        </select></div>
      <div className="ajuste"><span>{e ? e.titulo : 'Evento en Inicio'}<small className="debajo">{e ? [e.fecha && dia(e.fecha), e.sitio, e.coro?.name, suyos.length ? cuantas(suyos.length, 'repertorio', 'repertorios') : 'sin repertorios', hayCodigo(e) && 'con código para dirigir'].filter(Boolean).join(', ') : 'Ninguno'}</small></span>
        <button type="button" disabled={va} onClick={() => setAbre(true)}>{e ? 'Cambiar' : 'Elegir'}</button></div>
      {reparos(antes, suyos).map((r) => <p key={r} className="nota ojo">{r}</p>)}
      {abre && <UnEvento n={antes} va={va} cerrar={() => setAbre(false)} guardar={(x) => void guarda(x, x.evento ? 'Guardado. Ya está en la app.' : 'Quitado de Inicio.').then((bien) => bien && setAbre(false))} />}
    </section>
  );
}

function UnEvento({ n, va, cerrar, guardar }: { n: Navidad; va: boolean; cerrar: () => void; guardar: (n: Navidad) => void }) {
  const { cat } = useAlmacen();
  const { coros } = useCoros();
  useEffect(() => { void traerCoros(300_000); }, []);
  const eds = useMemo(() => ediciones(cat.archivos).filter((x) => x.eventId), [cat]);
  const todos = useMemo(() => new Map(repertorios(cat.archivos).map((p) => [p.slug, p])), [cat]);
  const [e, setE] = useState(n.evento);
  const [elige, setElige] = useState(!!n.evento?.packs.length);
  const clave = e?.eventId ? `${e.eventId}|${e.year}` : e ? 'suyo' : '';
  const ed = eds.find((x) => x.clave === clave);
  const pon = (x: Partial<ElEvento>) => setE((t) => t && { ...t, ...x });
  const cambia = (k: string) => {
    const otra = eds.find((x) => x.clave === k);
    // Al volver a la que estaba, vuelve todo lo suyo.
    const era = n.evento && (n.evento.eventId ? `${n.evento.eventId}|${n.evento.year}` : 'suyo') === k ? n.evento : null;
    setE(era ?? (otra ? deEdicion(cat.archivos, otra, coros) : null));
    setElige(!!era?.packs.length);
  };
  const listo: Navidad = { ...n, evento: e && { ...e, packs: elige ? e.packs : [] } };
  const mal = falla(listo);
  const suyos = packsDe(ed);
  const nombres = Object.entries(coros).sort(([, x], [, y]) => x.name.localeCompare(y.name, 'es'));
  return (
    <Dialogo titulo="Evento en Inicio" cerrar={cerrar} pie={<>{mal && <span className="malo-texto falla">{mal}</span>}<button type="submit" form="evento-app" className="principal" disabled={va || !!mal}>{va ? 'Guardando…' : 'Guardar'}</button></>}>
      <form id="evento-app" className="campos-dialogo" onSubmit={(ev) => { ev.preventDefault(); guardar(listo); }}>
        <label className="entero"><span>Evento</span><select data-foco value={clave} onChange={(ev) => cambia(ev.target.value)}>
          <option value="">Ninguno</option>
          {n.evento && !eds.some((x) => x.clave === (n.evento?.eventId ? `${n.evento.eventId}|${n.evento.year}` : '')) && <option value={n.evento.eventId ? `${n.evento.eventId}|${n.evento.year}` : 'suyo'}>{n.evento.titulo}</option>}
          {eds.map((x) => <option key={x.clave} value={x.clave}>{x.titulo}</option>)}
        </select></label>
        {e && <>
          <label className="entero"><span>Título</span><input value={e.titulo} maxLength={80} onChange={(ev) => pon({ titulo: ev.target.value })} /></label>
          <label><span>Fecha</span><input type="date" value={e.fecha} onChange={(ev) => pon({ fecha: ev.target.value })} /></label>
          <label><span>Sitio</span><input value={e.sitio} maxLength={80} onChange={(ev) => pon({ sitio: ev.target.value })} /></label>
          <label className="entero"><span>Coro</span><select value={e.coro ? e.coro.id ?? '-' : ''} onChange={(ev) => pon({ coro: coros[ev.target.value] ? { id: ev.target.value, name: coros[ev.target.value].name } : null })}>
            <option value="">Ninguno</option>
            {e.coro && !(e.coro.id && coros[e.coro.id]) && <option value={e.coro.id ?? '-'}>{e.coro.name}</option>}
            {nombres.map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}
          </select></label>
          <div className="campo entero"><span>Repertorios</span>
            <Pestanas nombre="Repertorios" valor={elige ? 'elige' : 'todos'} cambiar={(v) => { setElige(v === 'elige'); if (v === 'elige' && !e.packs.length) pon({ packs: suyos.map((p) => p.slug) }); }} opciones={[['todos', ed ? `Todos (${suyos.length})` : 'Todos'], ['elige', 'Elegir']]} />
            {elige && <Elegidos elegidos={e.packs} suyos={suyos} todos={todos} pon={(packs) => pon({ packs })} />}
          </div>
          <label><span>Directo por</span><select value={e.por} onChange={(ev) => pon({ por: ev.target.value as Por })}>{POR.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label><span>Clave del directo</span><input value={e.directo} maxLength={64} autoCapitalize="none" spellCheck={false} onChange={(ev) => pon({ directo: ev.target.value })} /></label>
          <div className="campo entero"><span>Código para dirigir</span>
            <span className="botones al-lado"><input id="codigo-dirigir" aria-label="Código para dirigir" inputMode="numeric" maxLength={4} autoComplete="off" value={e.codigo ?? ''} placeholder={hayCodigo(e) ? 'Puesto' : 'Cuatro cifras'} onChange={(ev) => pon({ codigo: ev.target.value.replace(/\D/g, '') || null })} />
              {hayCodigo(e) && <button type="button" onClick={() => pon({ codigo: '' })}>Quitar</button>}</span>
            <small className="nota">{e.codigo === '' ? 'Se quita al guardar: podrá dirigir cualquiera.' : 'Lo pide la app a quien vaya a dirigir el directo.'}</small></div>
          {reparos({ ...listo, puesta: true }, suyos).map((r) => <p key={r} className="nota entero ojo">{r}</p>)}
        </>}
      </form>
    </Dialogo>
  );
}

/** Los elegidos, en su orden, y debajo los que quedan. */
function Elegidos({ elegidos, suyos, todos, pon }: { elegidos: string[]; suyos: Repertorio[]; todos: Map<string, Repertorio>; pon: (x: string[]) => void }) {
  const mueve = (i: number, a: number) => { const x = [...elegidos]; x.splice(a, 0, ...x.splice(i, 1)); pon(x); };
  const nombre = (s: string) => todos.get(s)?.title ?? s;
  return (
    <ul className="elegidos">
      {elegidos.map((s, i) => (
        <li key={s}><b>{i + 1}</b><span>{nombre(s)}</span>
          <button type="button" className="icono" aria-label={`Subir ${nombre(s)}`} disabled={!i} onClick={() => mueve(i, i - 1)}><ArrowUp size={17} /></button>
          <button type="button" className="icono" aria-label={`Bajar ${nombre(s)}`} disabled={i === elegidos.length - 1} onClick={() => mueve(i, i + 1)}><ArrowDown size={17} /></button>
          <button type="button" className="icono" aria-label={`Quitar ${nombre(s)}`} onClick={() => pon(elegidos.filter((x) => x !== s))}><X size={17} /></button></li>
      ))}
      {suyos.filter((p) => !elegidos.includes(p.slug)).map((p) => (
        <li key={p.slug} className="fuera"><b /><span>{p.title}</span><button type="button" className="icono" aria-label={`Poner ${p.title}`} onClick={() => pon([...elegidos, p.slug])}><Plus size={17} /></button></li>
      ))}
    </ul>
  );
}

// ── Revisión de las tiendas ──

function Revision({ a, va, pon }: { a: AjustesApp | null; va: boolean; pon: Pon }) {
  const { cat } = useAlmacen();
  const r = (a?.data?.review ?? {}) as { enabled?: boolean; since?: number };
  const puesta = r.enabled === true;
  const n = cat.filas.filter((f) => f.tags.some((t) => slug(t) === ETIQUETA)).length;
  const cambia = async (encendida: boolean) => {
    const ya = await pon('revision', { encendida });
    if (ya) avisar(encendida ? `Encendida: la app enseña ${cuantas(n, 'canción', 'canciones')}.` : 'Apagada: vuelven todas.', { titulo: 'Deshacer', hacer: () => void pon('revision', { encendida: !encendida }, ya) });
  };
  return (
    <section>
      <h2>Revisión de las tiendas</h2>
      <label className="ajuste"><span>Enseñar solo las canciones de la Consolación
        <small className={`debajo${puesta ? ' dice-bien' : ''}`}>{!n ? 'Ninguna canción lleva la etiqueta «Consolación».' : puesta ? `Encendida${r.since ? ` desde ${haceDia(r.since)}` : ''}: se ven ${n} de ${cat.filas.length}, y no sale lo de Navidad.` : `Se verían ${n} de ${cat.filas.length}. Enciéndelo antes de sacar la versión que vaya a las tiendas.`}</small></span>
        <input type="checkbox" checked={puesta} disabled={va || (!n && !puesta)} onChange={(e) => void cambia(e.target.checked)} /></label>
    </section>
  );
}
const haceDia = (t: number) => { const s = diaLargo(t); return /^(hoy|ayer)$/.test(s) ? s : `el ${s}`; };

// ── Contraseñas para editar desde la app ──

const hasta = (c: Clave) => (!c.caduca ? 'No caduca' : c.caduca < Date.now() ? `Caducó ${haceDia(c.caduca)}` : `Vale hasta ${/^(hoy|mañana)$/.test(diaLargo(c.caduca)) ? diaLargo(c.caduca) : `el ${diaLargo(c.caduca)}`}`);

function Claves({ claves, llegan, mira }: { claves: Clave[] | null; llegan: (c: Clave[] | null) => void; mira: () => void }) {
  const [abre, setAbre] = useState<'nueva' | Clave | null>(null);
  return (
    <section>
      <div className="titulo-con"><h2>Contraseñas de la app</h2>{claves && <button type="button" className="principal" onClick={() => setAbre('nueva')}><Plus size={17} />Nueva</button>}</div>
      <p>Para editar canciones desde MCM Cantoral. Se pone en sus Ajustes, en «Soy administrador».</p>
      {!claves && <div className="ajuste"><span className="malo-texto">No he podido leerlas.</span><button type="button" onClick={mira}>Probar otra vez</button></div>}
      {claves?.length === 0 && <p className="nota">Todavía no hay ninguna.</p>}
      <ul>{claves?.map((c) => (
        <li key={c.id} className={`ajuste usuario${c.caduca && c.caduca < Date.now() ? ' fuera' : ''}`}><span>{c.nombre}<small className="debajo">{[hasta(c), c.quien && `la puso ${c.quien}`].filter(Boolean).join(', ')}</small></span><button type="button" onClick={() => setAbre(c)}>Cambiar</button></li>
      ))}</ul>
      {abre && <UnaClave c={abre === 'nueva' ? null : abre} cerrar={() => setAbre(null)} hecho={(x) => { llegan(x); setAbre(null); }} />}
    </section>
  );
}

function UnaClave({ c, cerrar, hecho }: { c: Clave | null; cerrar: () => void; hecho: (c: Clave[] | null) => void }) {
  const era = c?.caduca ? paraCampo(c.caduca) : '';
  const [nombre, setNombre] = useState(c?.nombre ?? '');
  const [clave, setClave] = useState('');
  const [fin, setFin] = useState(era);
  const [va, setVa] = useState(false);
  const manda = (ruta: string, cuerpo: object | undefined, metodo: string, dicho: string) => {
    setVa(true);
    pedir<{ claves: Clave[] | null }>(`${RAIZ}/claves${ruta}`, cuerpo, metodo, 40).then((r) => { avisar(dicho); hecho(r.claves); }, avisarFallo).finally(() => setVa(false));
  };
  const caduca = fin ? finDelDia(fin) : null;
  const vale = c ? (clave ? clave.trim().length >= 4 : fin !== era) : !!nombre.trim() && clave.trim().length >= 4;
  const guarda = () => (c
    ? manda(`/${c.id}`, { ...(fin !== era ? { caduca } : {}), ...(clave ? { clave } : {}) }, 'PUT', 'Cambiada.')
    : manda('', { nombre: nombre.trim(), clave, caduca }, 'POST', `Puesta. Dásela a ${nombre.trim()}.`));
  return (
    <Dialogo titulo={c ? c.nombre : 'Contraseña nueva'} cerrar={cerrar} ancho={440} pie={<>{c && <button type="button" className="peligro" disabled={va} onClick={() => manda(`/${c.id}`, undefined, 'DELETE', `Quitada. Quien entró con ella ya no edita.`)}>Quitar</button>}<button type="submit" form="clave-app" className="principal" disabled={va || !vale}>Guardar</button></>}>
      <form id="clave-app" className="campos-dialogo una" onSubmit={(e) => { e.preventDefault(); guarda(); }}>
        {!c && <label><span>Para quién</span><input data-foco value={nombre} maxLength={60} autoComplete="off" onChange={(e) => setNombre(e.target.value)} /></label>}
        <label><span>{c ? 'Otra contraseña, si quieres cambiarla' : 'Contraseña'}</span><input value={clave} maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setClave(e.target.value)} /><small className="nota">Da igual en mayúsculas o minúsculas.</small></label>
        <label><span>Vale hasta</span><input type="date" value={fin} min={paraCampo(Date.now())} onChange={(e) => setFin(e.target.value)} /><small className="nota">Vacío, no caduca.</small></label>
      </form>
    </Dialogo>
  );
}
