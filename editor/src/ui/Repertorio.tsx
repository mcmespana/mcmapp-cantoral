/** Montar un repertorio o una playlist: la lista a un lado y de dónde escoger al otro. */
import {
  ArrowLeft, BookOpen, ChevronDown, Clock, Copy, Eye, EyeOff, ExternalLink, FileDown, GripVertical, Link2, ListOrdered, MessageCircle, MoreHorizontal, Pause, Plus, Printer, Search, Settings2, Trash2, X,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { almacen, useAlmacen } from '../almacen';
import { colorCategoria, colorEvento, tinte } from '../colores';
import { aIngles, mostrar, type Notacion, transportarTono } from '../motor/acordes';
import { type Fila, lote, NAVIDAD, ponerCampo } from '../motor/catalogo';
import { cancionero, empiezaEn, hojaListado, hojaLista } from '../motor/imprimir';
import {
  apagadas, Buscador, claveEdicion, claveItem, conFijas, deReferencia, type Edicion, ediciones, enlazar, escribirDuracion, esEnsayo, esFijo, eventos, faltanEnListado, guardarPack, type Item, leerDuracion, letraDe, mezcla, numeroItem, packDeNavidad, porNumero, racha, reloj, type Repertorio as Pack, repertorios, rutaPack, seCanta, slugLibre, subDe, tandas, type Tema, temaDe, textoMarkdown, textoWhatsApp, tiempos, veces,
} from '../motor/repertorios';
import { llano } from '../motor/titulos';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ir, copiarEnlace, useAjuste, useAncho, useEnRuta } from '../navegar';
import { LetraColor } from './Categorias';
import { rutaEdicion } from './Eventos';
import { cargarHoja, pintarHoja } from './Hoja';
import { cuantas, Dialogo, Menu, Opcion, Pestanas, Vacio } from './piezas';

/** Abre una ventana para imprimir. Va antes de esperar nada, o el navegador la bloquea. */
async function imprimir(html: () => string | Promise<string>) {
  const w = window.open('', '_blank');
  if (!w) return avisar('El navegador ha bloqueado la ventana de imprimir.', undefined, true);
  w.document.write('<p style="font:16px system-ui;padding:24px">Preparándolo…</p>');
  try {
    const h = await html();
    if (!h) {
      w.close();
      return avisar('Ninguna de sus canciones está todavía en el cantoral.', undefined, true);
    }
    w.document.open();
    w.document.write(h);
    w.document.close();
    setTimeout(() => w.print(), 500);
  } catch (e) {
    w.close();
    avisarFallo(e);
  }
}

const copiar = (que: string, dice: string) => navigator.clipboard.writeText(que).then(() => avisar(dice), () => avisar('El navegador no ha dejado copiar.', undefined, true));

export function Repertorio({ slug }: { slug: string }) {
  const { cat } = useAlmacen();
  const b = useMemo(() => new Buscador(cat), [cat]);
  const todos = useMemo(() => repertorios(cat.archivos), [cat]);
  const eds = useMemo(() => ediciones(cat.archivos), [cat]);
  const p = todos.find((x) => x.slug === slug);
  const [datos, setDatos] = useState(false);
  const vivo = useRef(p);
  vivo.current = p;

  const guarda = useCallback((x: Partial<Pack>, titulo: string) => {
    const q = vivo.current;
    if (!q) return false;
    const nuevo = enlazar(new Buscador(almacen.cat), { ...q, ...x });
    vivo.current = nuevo;
    return almacen.aplicar(guardarPack(nuevo, titulo));
  }, []);

  if (!p) return <Vacio titulo="Este repertorio ya no está"><a className="boton" href={enlace('eventos')}>Ver los eventos</a></Vacio>;
  const { items } = p;
  const t = tiempos(b, p);
  const obj = p.targetMinutes * 60;
  const nv = packDeNavidad(cat.archivos, p);
  const vuelta = rutaEdicion(p.eventId, p.year);
  const color = colorEvento(cat.archivos, p.eventId);
  const ed = eds.find((e) => e.clave === claveEdicion(p));

  return (
    <div className="editor">
      <header className="cabecera tinte" style={tinte(color)}>
        <button type="button" className="icono" aria-label="Volver a los repertorios" onClick={() => ir('eventos', vuelta)}><ArrowLeft size={20} /></button>
        <div className="titulo">
          <h1 className="solo-voz">{p.title}</h1><input className="titulo-campo" key={p.title} defaultValue={p.title} aria-label="Nombre del repertorio" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== p.title) guarda({ title: v }, `Ahora se llama «${v}»`); else e.target.value = p.title; }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          <button type="button" className="sitio" onClick={() => setDatos(true)}><span>{p.event || 'Sin evento'}{esEnsayo(p) && ', ensayo'}{p.listado && ', listado general'}</span><Settings2 size={14} /></button>
        </div>
        <div className="tiempo-total" title={`Objetivo: ${p.targetMinutes} min`}>
          <strong className={t.total > obj ? 'pasa' : ''}>{t.aprox && 'Sobre '}{reloj(t.total)}</strong>
          <span>{Math.abs(t.total - obj) < 60 ? 'justo lo previsto' : t.total > obj ? `${reloj(t.total - obj)} de más` : `quedan ${reloj(obj - t.total)}`}</span>
          <span className="barra-tiempo"><i style={{ width: `${Math.min(100, (100 * t.total) / obj)}%` }} className={t.total > obj ? 'pasa' : ''} /></span>
        </div>
        <Sacar p={p} b={b} dibujo={nv ? '🎄' : '🎵'} />
        <Menu clase="icono" etiqueta="Más" boton={<MoreHorizontal size={20} />}>
          {(cerrar) => (
            <>
              <Opcion icono={<Settings2 size={17} />} onClick={() => { cerrar(); setDatos(true); }}>Datos del repertorio</Opcion>
              <Opcion icono={<Link2 size={17} />} nota="Para otro editor" onClick={() => { cerrar(); void copiarEnlace(); }}>Copiar el enlace</Opcion>
              <Opcion icono={<BookOpen size={17} />} onClick={() => { cerrar(); const ps = items.flatMap((i) => b.fila(i)?.path ?? []); if (ps[0]) abrirCancion(ps[0], [...new Set(ps)]); }}>Repasar sus canciones</Opcion>
              <Opcion icono={<Copy size={17} />} onClick={() => {
                cerrar();
                const s = slugLibre(cat.archivos, `${p.title} copia`);
                if (hacer(guardarPack({ ...p, slug: s, title: `${p.title} (copia)`, order: undefined }, `Copia de «${p.title}»`))) ir('repertorio', s);
              }}>Duplicar</Opcion>
              <hr />
              <Opcion icono={<Trash2 size={17} />} peligro onClick={() => {
                cerrar();
                const l = lote(`Repertorio «${p.title}» borrado`);
                l.pon.set(rutaPack(p.slug), null);
                ir('eventos', vuelta);
                hacer(l);
              }}>Borrar el repertorio</Opcion>
            </>
          )}
        </Menu>
      </header>

      <Montaje p={p} b={b} nv={nv} eds={eds} otro={deReferencia(todos, p)?.slug} off={p.listado ? NINGUNA : apagadas(b, ed?.listado ?? null)}
        leer={() => vivo.current?.items ?? []} guarda={(x, que) => guarda({ items: x }, que)} deshacer={() => almacen.deshacer()} />
      {datos && <DatosPack p={p} guarda={guarda} cerrar={() => setDatos(false)} />}
    </div>
  );
}
/** Imprimir, o pasarlo por WhatsApp. `lista`: es una playlist, sin horas ni evento. */
export function Sacar({ p, b, dibujo = '🎵', lista, antes }: { p: Pack; b: Buscador; dibujo?: string; lista?: boolean; antes?: (y: (g: () => void) => () => void) => ReactNode }) {
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  return (
    <Menu boton={<><Printer size={18} /><span>Sacar</span></>} clase="con-texto" etiqueta="Imprimir o compartir" ancho={300}>
      {(cerrar) => {
        const y = (g: () => void) => () => { cerrar(); g(); };
        return (
          <>
            {antes && <>{antes(y)}<hr /></>}
            <Opcion icono={<MessageCircle size={17} />} onClick={y(() => copiar(textoWhatsApp(b, p, dibujo), 'Copiado. Ya lo puedes pegar en WhatsApp.'))}>Copiar para WhatsApp</Opcion>
            <Opcion icono={<Printer size={17} />} nota={lista ? 'Con el tono y las notas' : 'Con la hora de cada una'} onClick={y(() => imprimir(() => hojaLista(b, p)))}>Imprimir la lista</Opcion>
            {!lista && <Opcion icono={<ListOrdered size={17} />} nota="A dos columnas, para el coro" onClick={y(() => imprimir(() => hojaListado(b, p)))}>Imprimir el listado</Opcion>}
            <Opcion icono={<BookOpen size={17} />} nota="Todas con acordes, en su tono" onClick={y(() => imprimir(async () => { await cargarHoja(); return cancionero(b, p, (c) => pintarHoja(c, 'cantoral', { notation: notacion, dark: false }).html); }))}>Imprimir el cancionero</Opcion>
            {!lista && <Opcion icono={<FileDown size={17} />} onClick={y(() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([textoMarkdown(b, p)], { type: 'text/markdown' }));
              a.download = `${p.slug}.md`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            })}>Descargar en Markdown</Opcion>}
          </>
        );
      }}
    </Menu>
  );
}

const NINGUNA: ReadonlySet<string> = new Set();

/** Lo propio de una playlist de un coro: cuántas veces ha cantado cada una, y si solo se mira. */
export interface DeCoro { mira: boolean; veces: ReadonlyMap<string, { n: number; dice: string }> }

/** La lista, que se ordena y se cambia, y al lado de dónde escoger. */
export function Montaje({ p, b, nv, eds, otro, off = NINGUNA, leer, guarda, deshacer, coro }: {
  p: Pack; b: Buscador; nv: boolean; eds: Edicion[]; otro?: string; off?: ReadonlySet<string>; coro?: DeCoro;
  /** Lo último, aunque aún no se haya pintado. */
  leer: () => Item[]; guarda: (items: Item[], que: string) => boolean; deshacer: () => void;
}) {
  const { cat } = b;
  const ancho = useAncho();
  const estrecho = ancho < 900;
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  /** La fila abierta. Lo que se añade va detrás; sin ninguna, al final. */
  const [abierta, setAbierta] = useState<number | null>(null);
  const [parte, setParte] = useEnRuta<'lista' | 'escoger'>('ver', 'lista');
  const [enlaza, setEnlaza] = useState<number | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  const nav = cat.porClave.get(NAVIDAD);
  const mira = !!coro?.mira;
  const { items } = p;
  const mete = (nuevas: Item[], que: string) => {
    const l = leer();
    const en = abierta === null ? l.length : abierta + 1;
    guarda([...l.slice(0, en), ...nuevas, ...l.slice(en)], que);
    if (abierta !== null) setAbierta(abierta + nuevas.length);
    avisar(que, { titulo: 'Deshacer', hacer: () => { deshacer(); setAbierta(null); } });
    requestAnimationFrame(() => lista.current?.querySelector(`[data-i="${en + nuevas.length - 1}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const mueve = (de: number, a: number) => {
    const l = [...leer()];
    if (de === a || a < 0 || a >= l.length) return;
    const [x] = l.splice(de, 1);
    l.splice(a, 0, x);
    guarda(l, `«${x.title}» ${a < de ? 'antes' : 'después'}`);
    setAbierta((k) => (k === de ? a : k === null ? null : k > de && k <= a ? k - 1 : k < de && k >= a ? k + 1 : k));
  };
  const cambia = (i: number, x: Partial<Tema> | { title?: string; minutes?: number }, que: string) => guarda(leer().map((y, k) => (k === i ? ({ ...y, ...x } as Item) : y)), que);
  const quita = (i: number) => {
    const x = leer()[i];
    guarda(leer().filter((_, k) => k !== i), `«${x?.title}» fuera`);
    setAbierta(null);
    avisar(`«${x?.title}» fuera`, { titulo: 'Deshacer', hacer: deshacer });
  };

  // ── Arrastrar ──
  const [cae, setCae] = useState<{ de: number; a: number; y: number } | null>(null);
  const coger = (e: React.PointerEvent, de: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    let y = e.clientY;
    let a = de;
    let cuadro = 0;
    const mira = () => {
      const c = lista.current;
      if (!c) return;
      const m = c.getBoundingClientRect();
      const v = y < m.top + 50 ? -(m.top + 50 - y) / 4 : y > m.bottom - 50 ? (y - m.bottom + 50) / 4 : 0;
      if (v) c.scrollTop += Math.max(-20, Math.min(20, v));
      const filas = [...c.querySelectorAll<HTMLElement>('[data-i]')];
      a = filas.filter((f) => { const r = f.getBoundingClientRect(); return y > r.top + r.height / 2; }).length;
      setCae({ de, a, y });
      cuadro = requestAnimationFrame(mira);
    };
    cuadro = requestAnimationFrame(mira);
    const sigue = (ev: PointerEvent) => { y = ev.clientY; };
    const fin = (ev: Event) => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener('pointermove', sigue);
      for (const t of ['pointerup', 'pointercancel']) window.removeEventListener(t, fin);
      window.removeEventListener('keydown', tecla);
      setCae(null);
      if (ev.type === 'pointerup') mueve(de, a > de ? a - 1 : a);
    };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') fin(ev); };
    window.addEventListener('pointermove', sigue);
    for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, fin);
    window.addEventListener('keydown', tecla);
  };

  const t = tiempos(b, p);
  // Lo de Navidad se reparte por tipos; lo demás, por categorías.
  const tipoDe = nv ? subDe : letraDe;
  const mz = mezcla(b, items, tipoDe);
  const nmz = [...mz.values()].reduce((x, y) => x + y, 0);
  const tipos = nv ? (nav?.subs ?? []).map((s) => ({ slug: s.slug, titulo: s.titulo, color: s.color })) : cat.categorias.map((c) => ({ slug: c.letra, titulo: c.nombre, color: colorCategoria(cat, c.letra) }));
  const colores = new Map(tipos.map((s) => [s.slug, s]));
  const rc = racha(b, items, abierta ?? items.length - 1, tipoDe);
  const faltan = p.listado ? faltanEnListado(b, items) : [];
  let n = 0;

  return (
    <>
      {estrecho && !mira && <div className="barra-panel"><Pestanas nombre="Ver" valor={parte} cambiar={setParte} opciones={[['lista', `${coro ? 'Playlist' : 'Repertorio'} (${items.filter((i) => i.tipo === 'cancion').length})`], ['escoger', 'Añadir canciones']]} /></div>}
      <div className="cuerpo">
        {(!estrecho || mira || parte === 'lista') && (
          <section className="montaje" aria-label="Las canciones">
            {nmz > 0 && !p.listado && !coro && (
              <div className="mezcla">
                <div className="mezcla-barra">{[...tipos.map((s) => s.slug), ''].filter((s) => mz.get(s)).map((s) => <i key={s} style={{ flexGrow: mz.get(s), background: colores.get(s)?.color }} />)}</div>
                <p>{[...tipos.map((s) => s.slug), ''].filter((s) => mz.get(s)).map((s) => <span key={s}><i className="punto-tipo" style={{ background: colores.get(s)?.color }} />{colores.get(s)?.titulo ?? (nv ? 'Sin tipo' : 'Fuera del cantoral')} {mz.get(s)}</span>)}</p>
              </div>
            )}
            <div className="rollo" ref={lista}>
              {!items.length && !mira && <Vacio titulo={coro ? 'Empieza a llenarla' : 'Empieza a llenarlo'}><p>{estrecho ? 'Escoge las canciones en «Añadir canciones».' : 'Toca las canciones de la derecha para añadirlas.'}</p></Vacio>}
              <ol className="temas">
                {items.map((i, k) => {
                  const f = b.fila(i);
                  const cl = ['tema', abierta === k && 'abierta', cae?.de === k && 'llevada', cae && cae.a === k && 'cae-antes', cae && cae.a === items.length && k === items.length - 1 && 'cae-despues', i.tipo === 'pausa' && 'pausa', i.tipo === 'cancion' && (i.off || off.has(claveItem(b, i))) && 'apagada'].filter(Boolean).join(' ');
                  if (i.tipo === 'cancion') n++;
                  const sub = colores.get(tipoDe(b, i));
                  const h = i.tipo === 'cancion' ? b.buscar(i) : null;
                  return (
                    <li key={k} data-i={k} className={cl}>
                      <div className="tema-fila">
                        {!mira && <span className="agarre" onPointerDown={(e) => coger(e, k)} aria-hidden><GripVertical size={16} /></span>}
                        <span className="num">{i.tipo === 'pausa' ? <Pause size={15} /> : p.listado ? (numeroItem(b, i) ?? '') : n}</span>
                        <button type="button" className="abre" aria-expanded={mira ? undefined : abierta === k} onClick={() => { if (!mira) setAbierta(abierta === k ? null : k); else if (f) abrirCancion(f.path, items.flatMap((x) => b.fila(x)?.path ?? [])); }}
                          onKeyDown={(e) => {
                            if (mira) return;
                            if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                              e.preventDefault();
                              const a = k + (e.key === 'ArrowUp' ? -1 : 1);
                              mueve(k, a);
                              requestAnimationFrame(() => lista.current?.querySelector<HTMLElement>(`[data-i="${a}"] .abre`)?.focus());
                            } else if (e.key === 'Delete' || e.key === 'Backspace') quita(k);
                          }}>
                          {sub && <i className="punto-tipo" style={{ background: sub.color }} />}
                          <span className="tit">{i.title || f?.titulo}{i.tipo === 'pausa' ? <small>{i.minutes} min</small> : (i.notes || !f) && <small className={f ? '' : 'malo-texto'}>{f ? i.notes : h?.como === 'sugerida' ? `¿Es «${h.fila.titulo}»?` : 'No está en el cantoral'}</small>}</span>
                        </button>
                        {i.tipo === 'cancion' && <span className={i.key && i.key !== f?.tono ? 'tono-fila otro' : 'tono-fila'}>{mostrar(i.key || f?.tono || '', notacion)}{(i.capo ?? f?.capo ?? 0) > 0 && <small>C{i.capo ?? f?.capo}</small>}</span>}
                        {!p.listado && !coro && <span className="empieza">{empiezaEn(p, t.empieza[k])}</span>}
                        {p.listado && i.tipo === 'cancion' && <button type="button" className="icono" aria-pressed={!!i.off} aria-label={i.off ? 'Que se cante' : 'No cantarla'} onClick={() => cambia(k, { off: i.off ? undefined : true }, `«${i.title}» ${i.off ? 'sí' : 'no'} se canta`)}>{i.off ? <EyeOff size={17} /> : <Eye size={17} />}</button>}
                        {!mira && <button type="button" className="icono quita" aria-label={`Quitar ${i.title}`} onClick={() => quita(k)}><X size={17} /></button>}
                      </div>
                      {abierta === k && (i.tipo === 'pausa' ? (
                        <div className="fila-campos">
                          <label><span>Qué es</span><Campo valor={i.title} poner={(v) => cambia(k, { title: v || 'Pausa' }, 'Pausa cambiada')} /></label>
                          <label className="corto"><span>Minutos</span><Campo valor={String(i.minutes)} numerico poner={(v) => cambia(k, { minutes: Number.parseInt(v, 10) || 0 }, 'Pausa cambiada')} /></label>
                        </div>
                      ) : (
                        <DatosTema i={i} f={f} notacion={notacion} pagina={!coro} cambia={(x) => cambia(k, x, `«${i.title}»: cambiada`)}
                          sugerida={h?.como === 'sugerida' ? h.fila : null} enlazar={() => { setEnlaza(k); setParte('escoger'); }} />
                      ))}
                    </li>
                  );
                })}
              </ol>
              {cae && <div className="fantasma-fila" style={{ top: cae.y }}>{items[cae.de]?.title}</div>}
              {!mira && <div className="fila-mandos con-aire">
                <button type="button" onClick={() => mete([{ tipo: 'pausa', title: 'Pausa', minutes: 3 }], 'Pausa añadida')}><Pause size={17} />Pausa</button>
                {nv && !p.listado && !items.some((i) => esFijo(b, i)) && <button type="button" onClick={() => { guarda(conFijas(b, leer()), 'Himno y Feliz Navidad puestos'); avisar('Himno y Feliz Navidad, al principio y al final.', { titulo: 'Deshacer', hacer: deshacer }); }}><Plus size={17} />Himno y Feliz Navidad</button>}
                {p.listado && <button type="button" onClick={() => { if (!guarda(porNumero(b, leer()), 'Listado por número')) avisar('Ya estaba por número.'); }}><ListOrdered size={17} />Ordenar por número</button>}
                {faltan.length > 0 && <button type="button" onClick={() => guarda(porNumero(b, [...leer(), ...faltan.map((f) => ({ ...temaDe(f), ...(f.numero !== null && f.categoria === nav ? { n: f.numero } : {}) }))]), `${cuantas(faltan.length)} al listado`)}><Plus size={17} />Añadir {faltan.length === 1 ? 'la que falta' : `las ${faltan.length} que faltan`}</button>}
              </div>}
              {p.notes && <p className="notas-pack">{p.notes}</p>}
            </div>
          </section>
        )}
        {!mira && (!estrecho || parte === 'escoger') && (
          <Escoger nv={nv} p={p} b={b} eds={eds} otra={otro} coro={coro} off={off} notacion={notacion} detras={abierta === null ? '' : (items[abierta]?.title ?? '')} alFinal={() => setAbierta(null)}
            racha={rc.n >= (nv ? 2 : 3) && !p.listado && !coro ? `Llevas ${rc.n} seguidas de ${colores.get(rc.sub)?.titulo.toLowerCase()}.` : ''}
            enlazando={enlaza === null ? '' : (items[enlaza]?.title ?? '')} dejar={() => setEnlaza(null)}
            anadir={(nuevas, que) => {
              const x = nuevas[0];
              if (enlaza !== null && x?.tipo === 'cancion') {
                cambia(enlaza, { song: x.song }, `«${items[enlaza]?.title}» enlazada`);
                setEnlaza(null);
                if (estrecho) setParte('lista');
              } else mete(nuevas, que);
            }} />
        )}
      </div>
    </>
  );
}

function Campo({ valor, poner, numerico, ej, tipo }: { valor: string; poner: (v: string) => void; numerico?: boolean; ej?: string; tipo?: string }) {
  return <input key={valor} type={tipo} defaultValue={valor} placeholder={ej} inputMode={numerico ? 'numeric' : undefined} onBlur={(e) => { if (e.target.value.trim() !== valor) poner(e.target.value.trim()); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

function DatosTema({ i, f, notacion, pagina, cambia, sugerida, enlazar: enlaza }: { i: Tema; f: Fila | null; notacion: Notacion; pagina: boolean; cambia: (x: Partial<Tema>) => void; sugerida: Fila | null; enlazar: () => void }) {
  const tonos = f?.tono ? [...new Set([f.tono, ...Array.from({ length: 11 }, (_, k) => transportarTono(f.tono, k < 6 ? k + 1 : k - 11).tono), ...(i.key ? [i.key] : [])])] : [];
  return (
    <div className="tema-datos">
      {!f && <div className="fila-mandos">{sugerida && <button type="button" className="principal" onClick={() => cambia({ song: sugerida.ref })}>Es «{sugerida.titulo}»</button>}<button type="button" onClick={enlaza}><Search size={17} />Buscar cuál es</button><a className="boton" href={enlace('traer')}><Plus size={17} />Añadirla al cantoral</a></div>}
      <div className="fila-campos">
        <label><span>Cómo sale en la lista</span><Campo valor={i.title} poner={(v) => cambia({ title: v || (f?.titulo ?? i.title) })} /></label>
        <label className="corto"><span>Tono</span>{tonos.length ? <select value={i.key || f?.tono} onChange={(e) => cambia({ key: e.target.value === f?.tono ? undefined : e.target.value })}>{tonos.map((x) => <option key={x} value={x}>{mostrar(x, notacion)}{x === f?.tono ? ' (el suyo)' : ''}</option>)}</select>
          : <Campo valor={mostrar(i.key ?? '', notacion)} poner={(v) => cambia({ key: v ? aIngles(v) : undefined })} />}</label>
        <label className="corto"><span>Cejilla</span><select value={i.capo ?? ''} onChange={(e) => cambia({ capo: e.target.value === '' ? undefined : Number(e.target.value) })}><option value="">{f?.capo ? `La suya (${f.capo})` : 'Sin cambiar'}</option>{Array.from({ length: 12 }, (_, k) => <option key={k} value={k}>{k || 'Sin cejilla'}</option>)}</select></label>
        <label className="corto"><span>Dura</span><Campo valor={i.duration ?? ''} ej={f?.duracion || '2:30'} poner={(v) => cambia({ duration: escribirDuracion(leerDuracion(v)) || undefined })} /></label>
        {pagina && <label className="corto"><span>Página</span><Campo valor={i.page ?? ''} poner={(v) => cambia({ page: v || undefined })} /></label>}
        <label className="entero"><span>Notas</span><Campo valor={i.notes ?? ''} ej="Entra solo la guitarra…" poner={(v) => cambia({ notes: v || undefined })} /></label>
      </div>
      {f && <div className="fila-mandos">
        <a className="boton" href={enlace('cancion', f.path.replace(/^songs\//, ''))}><ExternalLink size={17} />Abrir la canción</a>
        {i.duration && i.duration !== f.duracion && <button type="button" onClick={() => { hacer(ponerCampo(almacen.cat, f.path, 'duration', [i.duration as string], `«${f.titulo}» dura ${i.duration}`)); }}><Clock size={17} />Que dure siempre {i.duration}</button>}
      </div>}
    </div>
  );
}

// ── De dónde escoger ──

function Escoger({ nv, p, b, eds, otra, coro, off, notacion, anadir, detras, alFinal, racha: aviso, enlazando, dejar }: {
  nv: boolean; p: Pack; b: Buscador; eds: Edicion[]; otra?: string; coro?: DeCoro; off: ReadonlySet<string>; notacion: Notacion; anadir: (i: Item[], que: string) => void; detras: string; alFinal: () => void; racha: string; enlazando: string; dejar: () => void;
}) {
  const { cat } = useAlmacen();
  const [cual, setCual] = useState<'cantoral' | 'otro'>('cantoral');
  const [q, setQ] = useState('');
  const [meta, setMeta] = useAjuste('metaVeces', 3);
  const [solo, setSolo] = useAjuste('soloFaltan', false);
  const [cmp, setCmp] = useAjuste<{ ed: string; mano: Record<string, boolean> }>(`cmp:${p.slug}`, { ed: '', mano: {} });
  const [otro, setOtro] = useState(otra ?? '');
  const [verOff, setVerOff] = useState(false);
  const caja = useRef<HTMLInputElement>(null);
  useEffect(() => { if (enlazando) { setCual('cantoral'); caja.current?.focus(); } }, [enlazando]);
  const ed = eds.find((e) => e.clave === (cmp.ed || claveEdicion(p))) ?? eds[0];
  const rivales = coro ? [] : (ed?.packs ?? []).filter((x) => x.slug !== p.slug);
  const cuenta = (x: Pack) => cmp.mano[x.slug] ?? seCanta(x);
  const elegidos = rivales.filter(cuenta);
  const antes = useMemo(() => veces(b, elegidos), [b, elegidos.map((x) => x.slug).join()]); // oxlint-disable-line react-hooks/exhaustive-deps
  const aqui = useMemo(() => veces(b, [p]), [b, p]);
  const nav = cat.porClave.get(NAVIDAD);
  const total = (k: string) => (antes.get(k)?.n ?? 0) + (aqui.get(k)?.n ?? 0);
  const poner = (x: (y: Pack) => boolean) => setCmp({ ed: ed.clave, mano: Object.fromEntries(rivales.map((y) => [y.slug, x(y)])) });

  const k = llano(q.trim());
  const deNavidad = (f: Fila) => f.categoria === nav || f.tambien.some((t) => t.categoria === NAVIDAD);
  const subF = (f: Fila) => (f.categoria === nav ? f.sub : (f.tambien.find((t) => t.categoria === NAVIDAD)?.sub ?? ''));
  // Lo que se ofrece: los villancicos, o el cantoral entero.
  const navidad = nv ? cat.filas.filter(deNavidad) : cat.filas;
  const encontradas = k ? cat.filas.filter((f) => llano(`${f.titulo} ${f.autor}`).includes(k)).sort((x, y) => Number(nv && deNavidad(y)) - Number(nv && deNavidad(x)) || Number(llano(y.titulo).startsWith(k)) - Number(llano(x.titulo).startsWith(k))).slice(0, 60) : [];
  const pasa = (f: Fila) => !solo || total(f.path) < meta;
  const fijas = nv ? navidad.filter((f) => f.categoria === nav && f.numero === 0) : [];
  const vivas = navidad.filter((f) => !fijas.includes(f) && !off.has(f.path));
  const grupos = !nv ? cat.categorias.map((c) => {
    const l = vivas.filter((f) => f.categoria === c);
    return { t: c.nombre, c: '', letra: c.letra, filas: l.filter(pasa), faltan: 0 };
  }).filter((g) => g.filas.length) : [
    { t: 'Himno y Feliz Navidad', c: '', filas: fijas, faltan: 0 },
    ...[...(nav?.subs ?? []).map((s) => ({ s: s.slug, t: s.titulo, c: s.color })), { s: '', t: 'Sin tipo', c: '' }].map((g) => {
      const l = vivas.filter((f) => (nav?.subs.some((s) => s.slug === subF(f)) ? subF(f) : '') === g.s);
      return { t: g.t, c: g.c, filas: l.filter(pasa), faltan: l.filter((f) => total(f.path) < meta).length };
    }),
  ].filter((g) => g.filas.length);
  const deFuera = [...antes].filter(([x]) => !navidad.some((f) => f.path === x) && !off.has(x)).map(([x, v]) => ({ x, v, f: cat.porPath.get(x) }));
  const apagadasF = navidad.filter((f) => off.has(f.path));

  const boton = (f: Fila) => {
    const v = antes.get(f.path);
    const n = total(f.path);
    const ya = aqui.get(f.path)?.n ?? 0;
    const suyas = coro?.veces.get(f.path);
    return (
      <li key={f.path}>
        <button type="button" className={`escoge${ya ? ' ya' : ''}`} title={v ? `En ${v.en.join(', ')}` : undefined} onClick={() => { anadir([temaDe(f)], `«${f.titulo}» añadida`); if (q) { setQ(''); caja.current?.focus(); } }}>
          {nv && deNavidad(f) ? <span className="num">{f.categoria === nav ? f.numero : ''}</span> : <LetraColor letra={f.letra} titulo={f.categoria.nombre} />}
          <span className="tit">{f.titulo}{ya > 0 ? <small>Ya está aquí{ya > 1 && ` ${ya} veces`}</small> : suyas && <small>{suyas.dice}</small>}</span>
          <span className="tono-fila">{f.tono && mostrar(f.tono, notacion)}</span>
          {!p.listado && !coro && (nv ? deNavidad(f) && f.numero !== 0 : n > 0) && <span className={`cuantas-veces ${!nv ? '' : n === 0 ? 'cero' : n < meta ? 'poco' : 'bien'}`} aria-label={`${n} veces`}>{n}</span>}
          <Plus size={16} aria-hidden />
        </button>
      </li>
    );
  };
  const ref = eds.flatMap((e) => [...e.packs, ...(e.listado ? [e.listado] : [])]).find((x) => x.slug === otro);
  // En una playlist solo caben las que están en el cantoral.
  const valen = (l: Item[]) => l.map((i) => copia(b, i)).filter((i) => !coro || i.tipo === 'pausa' || i.song || i.crudo?.filename);
  return (
    <section className="escoger" aria-label="Añadir canciones">
      <div className="filtros">
        <Pestanas nombre="De dónde" valor={cual} cambiar={setCual} opciones={[['cantoral', 'Cantoral'], ['otro', coro ? 'Otra lista' : 'Otro repertorio']]} />
        {cual === 'cantoral' && <label className="buscar"><Search size={18} aria-hidden /><input ref={caja} type="search" value={q} placeholder="Cualquier canción" aria-label="Buscar canción" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && encontradas[0]) { anadir([temaDe(encontradas[0])], `«${encontradas[0].titulo}» añadida`); setQ(''); } }} /></label>}
      </div>
      {(detras || aviso || enlazando) && <p className="detras">{enlazando ? <>¿Cuál es «{enlazando}»? <button type="button" onClick={dejar}>Dejarlo</button></> : <>{detras && <>Irán detrás de «{detras}». <button type="button" onClick={alFinal}>Al final</button></>} {aviso}</>}</p>}
      {cual === 'cantoral' ? (
        <>
          {!k && !p.listado && nv && (
            <div className="filtros">
              <button type="button" className="pildora" aria-pressed={solo} onClick={() => setSolo(!solo)}>Cantadas menos de</button>
              <input className="numero" inputMode="numeric" aria-label="Cuántas veces cantar cada una" key={meta} defaultValue={meta} onBlur={(e) => setMeta(Math.max(0, Math.min(20, Number.parseInt(e.target.value, 10) || 0)))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
              <Menu clase="pildora" ancho={320} boton={<>Contando {elegidos.length === rivales.length ? 'todos' : cuantas(elegidos.length, 'repertorio', 'repertorios')}<ChevronDown size={14} /></>}>
                {() => (
                  <>
                    <div className="menu-campos"><label><span>De qué edición</span><select value={ed?.clave} onChange={(e) => setCmp({ ed: e.target.value, mano: {} })}>{eds.filter((e) => e.packs.length).map((e) => <option key={e.clave} value={e.clave}>{e.titulo}</option>)}</select></label></div>
                    <div className="pildoras">
                      {tandas(rivales).map((g) => <button type="button" key={g.nombre} className="pildora" onClick={() => poner((x) => g.slugs.includes(x.slug))}>{g.nombre}</button>)}
                      {p.order && rivales.some((x) => x.order && x.order < (p.order as number)) && <button type="button" className="pildora" onClick={() => poner((x) => !!x.order && x.order < (p.order as number) && seCanta(x))}>Los anteriores</button>}
                      <button type="button" className="pildora" onClick={() => poner(seCanta)}>Todos</button><button type="button" className="pildora" onClick={() => poner(() => false)}>Ninguno</button>
                    </div>
                    {rivales.map((x) => <button type="button" key={x.slug} className="opcion" role="menuitemcheckbox" aria-checked={cuenta(x)} onClick={() => setCmp({ ed: ed.clave, mano: { ...cmp.mano, [x.slug]: !cuenta(x) } })}><span className="casilla" /><span>{x.title}</span><small>{x.items.filter((i) => i.tipo === 'cancion').length}</small></button>)}
                  </>
                )}
              </Menu>
            </div>
          )}
          <div className="rollo">
            {k ? (encontradas.length ? <ul>{encontradas.map(boton)}</ul> : <Vacio titulo="No está en el cantoral">{coro ? <a className="boton" href={enlace('traer')}><Plus size={17} />Añadirla al cantoral</a> : <button type="button" onClick={() => { anadir([{ tipo: 'cancion', song: null, title: q.trim() }], `«${q.trim()}» apuntada`); setQ(''); }}>Apuntar «{q.trim()}» igualmente</button>}</Vacio>) : (
              <>
                {grupos.map((g) => <section key={g.t} className={'letra' in g ? 'grupo-cat tinte' : 'grupo-cat'} style={'letra' in g ? tinte(colorCategoria(cat, g.letra as string)) : undefined}><header>{'letra' in g && <LetraColor letra={g.letra as string} />}<h2>{g.c && <i className="punto-tipo" style={{ background: g.c }} />}{g.t}</h2>{g.faltan > 0 && !p.listado && <span className="tenue">faltan {g.faltan}</span>}</header><ul>{g.filas.map(boton)}</ul></section>)}
                {!grupos.length && <Vacio titulo="Todas llegan" />}
                {deFuera.length > 0 && <section className="grupo-cat"><header><h2>En otros repertorios, fuera de Navidad</h2></header><ul>{deFuera.map(({ x, v, f }) => f ? boton(f) : <li key={x}><button type="button" className="escoge" onClick={() => anadir([{ tipo: 'cancion', song: null, title: v.titulo }], `«${v.titulo}» añadida`)}><span className="num" /><span className="tit">{v.titulo}<small>No está en el cantoral</small></span><Plus size={16} aria-hidden /></button></li>)}</ul></section>}
                {apagadasF.length > 0 && <section className="grupo-cat"><header><button type="button" aria-expanded={verOff} onClick={() => setVerOff(!verOff)}>No se cantan este año ({apagadasF.length})<ChevronDown size={15} /></button></header>{verOff && <ul className="apagadas">{apagadasF.map(boton)}</ul>}</section>}
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="filtros">
            <select aria-label={coro ? 'Qué lista' : 'Qué repertorio'} value={ref ? otro : ''} onChange={(e) => setOtro(e.target.value)}>{!ref && <option value="">Elige cuál</option>}{eds.map((e) => <optgroup key={e.clave} label={e.titulo}>{[...e.packs, ...(e.listado ? [e.listado] : [])].filter((x) => x.slug !== p.slug).map((x) => <option key={x.slug} value={x.slug}>{x.title}</option>)}</optgroup>)}</select>
            {ref && ref.items.length > 0 && <button type="button" onClick={() => anadir(valen(ref.items), `${cuantas(ref.items.filter((i) => i.tipo === 'cancion').length)} de «${ref.title}»`)}><Copy size={16} />Copiarlas todas</button>}
          </div>
          <div className="rollo"><ul>{ref?.items.map((i, x) => {
            const ya = i.tipo === 'cancion' && (aqui.get(claveItem(b, i))?.n ?? 0) > 0;
            const f = b.fila(i);
            return (
              <li key={x}><button type="button" className={`escoge${ya ? ' ya' : ''}`} disabled={!valen([i]).length} onClick={() => anadir(valen([i]), `«${i.title}» añadida`)}>
                <span className="num">{i.tipo === 'pausa' ? <Pause size={15} /> : x + 1}</span><span className="tit">{i.title}{(ya || (i.tipo === 'cancion' && i.notes)) && <small>{ya ? 'Ya está aquí' : i.tipo === 'cancion' && i.notes}</small>}</span>
                {i.tipo === 'cancion' && <span className="tono-fila">{mostrar(i.key || f?.tono || '', notacion)}{(i.capo ?? f?.capo ?? 0) > 0 && <small>C{i.capo ?? f?.capo}</small>}</span>}<Plus size={16} aria-hidden />
              </button></li>
            );
          })}</ul></div>
        </>
      )}
    </section>
  );
}
/** Con su tono, cejilla y notas de aquel día; sin lo de «este año no se canta». */
const copia = (b: Buscador, i: Item): Item => {
  if (i.tipo === 'pausa') return { ...i };
  const { off: _, ...x } = i;
  return { ...x, song: b.fila(i)?.ref ?? i.song };
};

function DatosPack({ p, guarda, cerrar }: { p: Pack; guarda: (x: Partial<Pack>, que: string) => boolean; cerrar: () => void }) {
  const evs = eventos(almacen.actual);
  const pon = (x: Partial<Pack>) => guarda(x, `Datos de «${p.title}»`);
  const evento = (id: string, year?: number) => {
    if (!id) return pon({ eventId: undefined, eventTitle: undefined, event: undefined, year: undefined });
    const ev = evs[id];
    const y = year ?? p.year ?? new Date().getFullYear();
    pon({ eventId: id, eventTitle: ev.title, year: y, choir: ev.choir ?? p.choir, place: ev.editions?.[String(y)]?.place ?? p.place });
  };
  return (
    <Dialogo titulo="Datos del repertorio" cerrar={cerrar} pie={<><span className="hueco-flex" /><button type="button" className="principal" onClick={cerrar}>Hecho</button></>}>
      <div className="campos-dialogo">
        <label><span>Evento</span><select value={p.eventId ?? ''} onChange={(e) => evento(e.target.value)}><option value="">Sin evento</option>{Object.entries(evs).map(([k, v]) => <option key={k} value={k}>{v.title}</option>)}</select></label>
        <label><span>Año</span><Campo valor={String(p.year ?? '')} numerico poner={(v) => (p.eventId ? evento(p.eventId, Number(v) || undefined) : pon({ year: Number(v) || undefined }))} /></label>
        <label><span>Lugar</span><Campo valor={p.place ?? ''} poner={(v) => pon({ place: v || undefined })} /></label>
        <label><span>Coro</span><Campo valor={p.choir?.name ?? ''} poner={(v) => pon({ choir: v ? { ...p.choir, name: v } : undefined })} /></label>
        <label><span>Día</span><input type="date" key={p.date} defaultValue={p.date ?? ''} onBlur={(e) => { if (e.target.value !== (p.date ?? '')) pon({ date: e.target.value || undefined }); }} /></label>
        <label><span>Empieza a las</span><input type="time" key={p.start} defaultValue={p.start ?? ''} onBlur={(e) => { if (e.target.value !== (p.start ?? '')) pon({ start: e.target.value || undefined }); }} /></label>
        <label><span>Minutos que tiene que durar</span><Campo valor={String(p.targetMinutes)} numerico poner={(v) => pon({ targetMinutes: Number.parseInt(v, 10) || 60 })} /></label>
        <label><span>Si no se sabe, cada una dura</span><Campo valor={p.defaultDuration ?? ''} ej="2:30" poner={(v) => pon({ defaultDuration: escribirDuracion(leerDuracion(v)) || undefined })} /></label>
        <label><span>Orden en la edición</span><Campo valor={String(p.order ?? '')} numerico poner={(v) => pon({ order: Number.parseInt(v, 10) || undefined })} /></label>
        <label className="linea"><input type="checkbox" checked={esEnsayo(p)} onChange={(e) => pon({ rehearsal: e.target.checked })} /><span>Es un ensayo: no cuenta en las veces que se canta</span></label>
        <label className="linea"><input type="checkbox" checked={!!p.listado} onChange={(e) => pon({ listado: e.target.checked || undefined })} /><span>Es el listado general: todas las de la edición</span></label>
        <label className="entero"><span>Notas</span><textarea key={p.notes} defaultValue={p.notes ?? ''} rows={3} onBlur={(e) => { if (e.target.value.trim() !== (p.notes ?? '')) pon({ notes: e.target.value.trim() || undefined }); }} /></label>
      </div>
    </Dialogo>
  );
}
