/** Lo propio de Navidad: qué villancicos se cantan en una edición, y el Word y el cantoral de 2008 de donde salen. */
import { ArrowDownToLine, Eye, EyeOff, Plus, RefreshCw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { cargarFuentes, reservas, useFuentes } from '../fuentes';
import { claveLectura, leerUna, seLee, useLecturas } from '../lecturas';
import { mostrar, type Notacion } from '../motor/acordes';
import { alFinal, type Fila, NAVIDAD, numerar, tambienEn } from '../motor/catalogo';
import { buscarDoce, FUENTE_2008, numeroAjeno } from '../motor/fuentes';
import { apagadas, apagar, Buscador, type Edicion, seCanta, temaDe, veces } from '../motor/repertorios';
import { llano } from '../motor/titulos';
import type { Candidata, Version } from '../motor/traer';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ponerCon, useAjuste, useAncho, useRuta } from '../navegar';
import { MenuEstado, MenuNavidad } from './Acciones';
import { ListaCandidatas } from './Importar';
import { cuantas, Dialogo, Numero, Pestanas, Vacio } from './piezas';
import { versionDoce } from './Traer';

// ── Los villancicos ──

export function Villancicos({ ed }: { ed: Edicion | undefined }) {
  const { cat } = useAlmacen();
  const { cotejo } = useFuentes();
  const estrecho = useAncho() < 900;
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  const [q, setQ] = useState('');
  const [solo, setSolo] = useState<'' | 'nunca' | 'ajenos' | 'apagadas' | 'prestadas'>('');
  const [trae, setTrae] = useState(false);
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
        {solo === 'ajenos' && salen.length > 1 && <button type="button" className="pildora" onClick={() => hacer(alFinal(almacen.cat, salen.map((f) => f.path), reservas()))}><ArrowDownToLine size={15} />Todas al final</button>}
        <button type="button" className="pildora" onClick={() => setTrae(true)}><Plus size={15} />Traer del cantoral</button>
        <span className="cuenta">{cuantas(salen.length)}</span>
      </div>
      <div className="rollo de-navidad">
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
                  {ajeno(f) && f.categoria === nav && <button type="button" className="icono" aria-label={`${f.titulo}, al final`} title="Dejarle su número a la otra y pasar esta al final" onClick={() => hacer(alFinal(almacen.cat, [f.path], reservas()))}><ArrowDownToLine size={18} /></button>}
                  <span className="veces" title={v ? v.en.join(', ') : undefined}>{v ? `${v.n} ${v.n === 1 ? 'vez' : 'veces'}` : ''}</span>
                  {!estrecho && <span className="tono-fila">{f.tono && mostrar(f.tono, notacion)}{f.capo > 0 && <small>C{f.capo}</small>}</span>}
                  <MenuEstado filas={[f]} clase="icono" boton={<i className={`punto-estado e-${f.estado || 'lista'}`} />} />
                  <MenuNavidad filas={[f]} clase={nav.subs.some((s) => s.slug === sub(f)) ? 'tipo-boton' : 'tipo-boton falta'} boton={<><i className="punto-tipo" style={{ background: nav.subs.find((s) => s.slug === sub(f))?.color }} />{!estrecho && (nav.subs.find((s) => s.slug === sub(f))?.corto || nav.subs.find((s) => s.slug === sub(f))?.titulo || 'Sin tipo')}</>} />
                  {ed?.eventId && ed.year && <button type="button" className="icono" aria-pressed={no} aria-label={no ? `Que se cante en ${ed.year}` : `No cantarla en ${ed.year}`} title={no ? `No se canta en ${ed.year}` : `Se canta en ${ed.year}`}
                    onClick={() => hacer(apagar(b, ed.eventId as string, ed.year as number, temaDe(f), !no))}>{no ? <EyeOff size={18} /> : <Eye size={18} />}</button>}
                </li>
              );
            })}</ul>
          </section>
        ))}
      </div>
      {trae && <TraerDelCantoral cerrar={() => setTrae(false)} />}
    </>
  );
}

/** Una de cualquier categoría que se canta también en Navidad: vive donde está y sale en las dos. */
function TraerDelCantoral({ cerrar }: { cerrar: () => void }) {
  const { cat } = useAlmacen();
  const [q, setQ] = useState('');
  const [sub, setSub] = useState('');
  const nav = cat.porClave.get(NAVIDAD);
  const k = llano(q.trim());
  const salen = cat.filas.filter((f) => f.categoria !== nav && !f.tambien.some((t) => t.categoria === NAVIDAD) && (!k || llano(`${f.titulo} ${f.autor}`).includes(k)));
  return (
    <Dialogo titulo="Traer del cantoral" cerrar={cerrar}>
      <div className="campos-dialogo">
        <label><span>Canción</span><input type="search" data-foco value={q} placeholder="Título o autor" onChange={(e) => setQ(e.target.value)} /></label>
        <label><span>Qué es en Navidad</span><select value={sub} onChange={(e) => setSub(e.target.value)}><option value="">Sin tipo</option>{nav?.subs.map((s) => <option key={s.slug} value={s.slug}>{s.titulo}</option>)}</select></label>
      </div>
      <p className="nota">Se queda en su categoría y sale también aquí.</p>
      <div className="lista-traer">
        {!salen.length && <Vacio titulo="No hay ninguna así" />}
        {salen.slice(0, 60).map((f) => <button type="button" key={f.path} className="opcion" onClick={() => hacer(tambienEn(almacen.cat, [f.path], NAVIDAD, sub))}><Plus size={17} /><span>{f.titulo}{f.autor && <small>{f.autor}</small>}</span><small>{f.categoria.nombre}</small></button>)}
        {salen.length > 60 && <p className="nota">Y {salen.length - 60} más. Escribe para encontrarla.</p>}
      </div>
    </Dialogo>
  );
}

// ── El Word de villancicos y el cantoral de 2008 ──

export function FuentesNavidad() {
  const { cat } = useAlmacen();
  const { fuentes, cotejo, fallo } = useFuentes();
  const [ultima, setUltima] = useAjuste<'word' | '2008'>('fuenteNavidad', 'word');
  const { con } = useRuta();
  const cual = con.fuente === '2008' || con.fuente === 'word' ? con.fuente : ultima;
  // En la dirección siempre, que quien la reciba puede tener la otra.
  useEffect(() => { ponerCon({ fuente: cual }, 'calla'); }, [cual, con.fuente]);
  const setCual = (v: 'word' | '2008') => { setUltima(v); ponerCon({ fuente: v, ver: '', abierta: '', busca: '' }); };
  const [pide, setPide] = useState(false);
  const lecturas = useLecturas();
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
        nombre: 'Leída con IA', original, repetir: 'Leerla otra vez',
        pedir: async (otraVez) => {
          const l = await leerUna(p.page, s.title, otraVez);
          return { texto: pon((l.cho ?? '').replace(/^\{title:[^\n]*\n/m, '')), original, avisos: l.dudas };
        },
      };
      return {
        id: `p${claveLectura(p.page, s.title)}`, titulo: s.title, autor: '', sitio: s.n ? `nº ${s.n}` : '', grupo: `Página ${p.page}`, letra, numero: s.n ?? null, sub: s.sub, estado: 'revisar', avisos: [],
        situacion: cotejo.c2008.get(`${p.page}|${s.title}`) ?? { como: 'falta' }, ver: 'original', bulto: almacen.ia ? 1 : 0,
        versiones: [{ nombre: 'En blanco, con el papel al lado', texto: pon(''), original }, ...(almacen.ia ? [ia] : []), ...buscarDoce(fuentes.doce, s.title, '', 2).map((d) => versionDoce(d))],
      };
    }));
  }, [fuentes, cotejo, letra]);
  const leidas = useMemo(() => {
    const de = (c: Candidata) => lecturas[c.id.slice(1)];
    return { listas: c2008.filter((c) => c.situacion.como === 'falta' && de(c)?.estado === 'lista'), leyendo: c2008.filter((c) => seLee(de(c))).length };
  }, [c2008, lecturas]);
  if (fallo && !fuentes) return <Vacio titulo="No he podido abrirlos"><p>{fallo}</p></Vacio>;
  if (!fuentes) return <p className="cargando">Leyendo el Word y el cantoral de 2008…</p>;
  const extra = (
    <>
      <Pestanas nombre="Fuente" valor={cual} cambiar={setCual} opciones={[['word', 'Word'], ['2008', 'Cantoral de 2008']]} />
      {cual === 'word' && almacen.modo === 'servidor' && <button type="button" className="pildora" onClick={() => setPide(true)}><RefreshCw size={15} />Actualizar el Word</button>}
    </>
  );
  return (
    <>
      <ListaCandidatas key={cual} todas={cual === 'word' ? word : c2008} nombre={cual === 'word' ? 'el Word' : 'el de 2008'} extra={extra} {...(cual === '2008' && { leidas, aLaVez: 200 })} />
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
      pedir<{ unchanged?: boolean }>(almacen.nube ? '/api/editor/word' : '/api/villancicos/word/refresh', { url }).then(async (r) => {
        if (!r.unchanged) await cargarFuentes(true);
        avisar(r.unchanged ? 'Ya tenías la última versión.' : 'Word actualizado.');
        cerrar();
      }, avisarFallo).finally(() => setVa(false));
    }}>{va ? 'Bajándolo…' : 'Bajar el último'}</button></>}>
      <div className="campos-dialogo"><label className="entero"><span>Enlace del Google Doc, compartido con cualquiera que tenga el enlace</span><input value={url} inputMode="url" onChange={(e) => setUrl(e.target.value)} /></label></div>
    </Dialogo>
  );
}
