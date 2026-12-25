/** Las etiquetas del cantoral: cómo se llaman, cuáles se destacan y juntar las repetidas. */
import { Merge, Plus, Search, Star, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { almacen, useAlmacen } from '../almacen';
import { borrarEtiqueta, cambiarEtiqueta, type Etiqueta, etiquetar, etiquetas, fundirEtiquetas, renombrarEtiqueta } from '../motor/catalogo';
import { llano, slug } from '../motor/titulos';
import { abrirCancion, avisar, enlace, hacer, ir, useAncho, useEnRuta, useRuta } from '../navegar';
import { Cabecera, cuantas, Menu, Opcion, Vacio } from './piezas';

export function Etiquetas({ elegida }: { elegida: string }) {
  const { cat } = useAlmacen();
  const estrecho = useAncho() < 900;
  const todas = useMemo(() => etiquetas(cat), [cat]);
  const { con } = useRuta();
  const [q, setQ] = useEnRuta('busca', '', 'teclea');
  const [solo, setSolo] = useEnRuta<'' | 'destacadas' | 'sueltas'>('solo', '');
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const k = llano(q.trim());
  const salen = todas.filter((e) => (!k || llano([e.label, e.slug, ...e.alias].join(' ')).includes(k)) && (solo !== 'destacadas' || e.destacada) && (solo !== 'sueltas' || e.canciones.length < 2));
  // Con sitio para las dos partes, siempre hay una abierta.
  const e = todas.find((x) => x.slug === elegida || x.alias.includes(elegida)) ?? (estrecho || elegida ? undefined : salen[0]);
  const nueva = slug(q);
  const elegidas = todas.filter((x) => marcadas.has(x.slug));
  const sueltas = todas.filter((x) => x.canciones.length < 2).length;
  return (
    <div className="pagina">
      <Cabecera seccion="etiquetas">
        <label className="buscar"><Search size={18} aria-hidden /><input type="search" value={q} placeholder="Buscar o crear" aria-label="Buscar o crear una etiqueta" onChange={(x) => setQ(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter' && salen[0]) ir('etiquetas', salen[0].slug, false, con); }} /></label>
        {nueva && !todas.some((x) => x.slug === nueva || x.alias.includes(nueva)) && <button type="button" className="principal" onClick={() => { hacer(cambiarEtiqueta(almacen.cat, nueva, { label: q.trim() })); ir('etiquetas', nueva); }}><Plus size={18} />Crear «{q.trim()}»</button>}
      </Cabecera>
      <div className="filtros">
        <button type="button" className="pildora" aria-pressed={solo === 'destacadas'} onClick={() => setSolo(solo === 'destacadas' ? '' : 'destacadas')}>Destacadas {todas.filter((x) => x.destacada).length}</button>
        {sueltas > 0 && <button type="button" className="pildora" aria-pressed={solo === 'sueltas'} onClick={() => setSolo(solo === 'sueltas' ? '' : 'sueltas')}>Con una o ninguna {sueltas}</button>}
        <a className="pildora" href={enlace('canciones', 'etiqueta-sin')}>Canciones sin etiquetas</a>
        <span className="cuenta">{cuantas(salen.length, 'etiqueta', 'etiquetas')}</span>
      </div>
      <div className="traer-dos etiquetas-dos">
        {(!estrecho || !e) && (
          <div className="traer-lista">
            <div className="rollo"><ul>{salen.map((x) => (
              <li key={x.slug} className={`cancion${marcadas.has(x.slug) ? ' marcada-c' : ''}`} aria-current={x === e || undefined}>
                <label className="marca"><input type="checkbox" checked={marcadas.has(x.slug)} aria-label={`Elegir ${x.label}`} onChange={() => { const s = new Set(marcadas); if (!s.delete(x.slug)) s.add(x.slug); setMarcadas(s); }} /></label>
                <a className="abre" href={enlace('etiquetas', x.slug, con)}><span className="tit">{x.emoji} {x.label}{x.alias.length > 0 && <small>{x.alias.join(', ')}</small>}</span></a>
                <span className="tenue">{x.canciones.length}</span>
                <button type="button" className="icono" aria-pressed={x.destacada} aria-label={x.destacada ? 'Quitar de destacadas' : 'Destacar'} onClick={() => hacer(cambiarEtiqueta(almacen.cat, x.slug, { destacada: !x.destacada }))}><Star size={17} fill={x.destacada ? 'currentColor' : 'none'} /></button>
              </li>
            ))}</ul>{!salen.length && <Vacio titulo="No hay ninguna así" />}</div>
            {elegidas.length > 0 && (
              <div className="seleccion" role="toolbar" aria-label="Con las elegidas">
                <button type="button" className="icono" aria-label="Soltarlas" onClick={() => setMarcadas(new Set())}><X size={19} /></button><strong>{cuantas(elegidas.length, 'etiqueta', 'etiquetas')}</strong>
                {elegidas.length > 1 && <Menu boton={<><Merge size={17} /><span>Juntar en una</span></>} ancho={300}>{(cerrar) => <><p className="nota">¿Con cuál te quedas?</p>{elegidas.map((x) => <Opcion key={x.slug} nota={cuantas(x.canciones.length)} onClick={() => { cerrar(); hacer(fundirEtiquetas(almacen.cat, elegidas.map((y) => y.slug), x.slug)); setMarcadas(new Set()); ir('etiquetas', x.slug); }}>{x.label}</Opcion>)}</>}</Menu>}
                {elegidas.length === 1 && <span className="tenue">Elige otra para juntarlas.</span>}
              </div>
            )}
          </div>
        )}
        {e ? <Una key={e.slug} e={e} todas={todas} volver={estrecho} /> : !estrecho && <div className="candidata"><Vacio titulo="Elige una etiqueta"><p>Verás sus canciones y podrás cambiarle el nombre.</p></Vacio></div>}
      </div>
    </div>
  );
}

/** Un campo que se guarda al salir de él o con Intro. */
function Campo({ antes, listo, ...mas }: { antes: string; listo: (v: string) => void; placeholder?: string; inputMode?: 'numeric' }) {
  return <input key={antes} {...mas} defaultValue={antes} onKeyDown={(x) => { if (x.key === 'Enter') x.currentTarget.blur(); }}
    onBlur={(x) => { const v = x.target.value.trim(); if (v !== antes) listo(v); }} />;
}

function Una({ e, todas, volver }: { e: Etiqueta; todas: Etiqueta[]; volver: boolean }) {
  const cambia = (x: Parameters<typeof cambiarEtiqueta>[2]) => hacer(cambiarEtiqueta(almacen.cat, e.slug, x));
  const { con } = useRuta();
  const cola = e.canciones.map((f) => f.path);
  const otras = todas.filter((x) => x !== e);
  return (
    <article className="candidata">
      <header>{volver && <button type="button" className="icono" aria-label="Volver" onClick={() => ir('etiquetas', '', false, con)}><X size={20} /></button>}<div className="tit"><h2>{e.emoji} {e.label}</h2><small>{cuantas(e.canciones.length)}</small></div>
        <button type="button" className="icono" aria-pressed={e.destacada} aria-label={e.destacada ? 'Quitar de destacadas' : 'Destacar'} onClick={() => cambia({ destacada: !e.destacada })}><Star size={18} fill={e.destacada ? 'currentColor' : 'none'} /></button></header>
      <div className="rollo con-margen">
        <div className="campos-dialogo">
          <label><span>Nombre</span><Campo antes={e.label} listo={(v) => v && cambia({ label: v })} /></label>
          <label><span>Dibujo</span><Campo antes={e.emoji} listo={(v) => cambia({ emoji: v })} /></label>
          <label><span>Identificador</span><Campo antes={e.slug} listo={(v) => { const n = slug(v); if (n && n !== e.slug && hacer(renombrarEtiqueta(almacen.cat, e.slug, n))) ir('etiquetas', n, true); }} /></label>
          {e.destacada && <label><span>Orden entre las destacadas</span><Campo inputMode="numeric" antes={String(e.orden ?? '')} listo={(v) => cambia({ orden: Number.parseInt(v, 10) || undefined })} /></label>}
          <label className="entero"><span>También se encuentra como</span><Campo antes={e.alias.join(', ')} listo={(v) => cambia({ alias: [...new Set(v.split(',').map(slug).filter((s) => s && s !== e.slug))] })} placeholder="Separadas por comas" /></label>
        </div>
        <div className="fila-mandos con-aire">
          <Menu boton={<><Merge size={17} />Juntar con otra</>} ancho={320}>
            {(cerrar) => <Juntar otras={otras} elegir={(x) => { cerrar(); if (hacer(fundirEtiquetas(almacen.cat, [e.slug], x.slug))) ir('etiquetas', x.slug, true); }} />}
          </Menu>
          <Menu clase="peligro" boton={<><Trash2 size={17} />Borrar</>}>
            {(cerrar) => (
              <>
                <Opcion peligro onClick={() => { cerrar(); ir('etiquetas'); hacer(borrarEtiqueta(almacen.cat, e.slug, true)); }}>{e.canciones.length ? `Borrarla y quitarla de ${cuantas(e.canciones.length)}` : 'Borrarla'}</Opcion>
                {e.canciones.length > 0 && e.declarada && <Opcion onClick={() => { cerrar(); if (!hacer(borrarEtiqueta(almacen.cat, e.slug, false))) avisar('No había nada que quitar.'); }}>Quitar solo su nombre y su dibujo</Opcion>}
              </>
            )}
          </Menu>
        </div>
        <ul>{e.canciones.map((f) => (
          <li key={f.path} className="cancion"><span className="numero">{f.letra}{f.numero}</span><a className="abre" href={enlace('cancion', f.path.replace(/^songs\//, ''))} onClick={(x) => { if (x.metaKey || x.ctrlKey) return; x.preventDefault(); abrirCancion(f.path, cola); }}><span className="tit">{f.titulo}<small>{f.autor}</small></span></a>
            <button type="button" className="icono" aria-label={`Quitar la etiqueta de ${f.titulo}`} onClick={() => hacer(etiquetar(almacen.cat, [f.path], [], [e.slug, ...e.alias]))}><X size={17} /></button></li>
        ))}</ul>
      </div>
    </article>
  );
}

function Juntar({ otras, elegir }: { otras: Etiqueta[]; elegir: (e: Etiqueta) => void }) {
  const [q, setQ] = useState('');
  const k = llano(q.trim());
  return <><input value={q} placeholder="¿Dentro de cuál?" aria-label="Dentro de cuál" onChange={(x) => setQ(x.target.value)} />{otras.filter((x) => !k || llano(`${x.label} ${x.slug}`).includes(k)).slice(0, 40).map((x) => <Opcion key={x.slug} nota={cuantas(x.canciones.length)} onClick={() => elegir(x)}>{x.label}</Opcion>)}</>;
}
