/**
 * Lo que hay sin publicar: qué cambia y quién lo ha tocado, quitar lo que no,
 * decidir lo que choca, y publicarlo (todo o una parte) o proponerlo.
 */
import { CloudUpload, Send, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { almacen, claveDe, COMO_VA, HayChoques, type Pendiente, useAlmacen } from '../almacen';
import { ponerEnvio, useCompaneros } from '../companeros';
import { type Eleccion, trozos } from '../motor/juntar';
import { arrastran } from '../motor/publicar';
import { abrirCancion, avisar, avisarFallo, deshacer, enlace, ir } from '../navegar';
import { type Propuesta, proponer, verPropuestas } from '../propuestas';
import { useSesion } from '../sesion';
import { LineaCambio, nombreDe, QUE } from './Cambios';
import { cuantas, Dialogo } from './piezas';

function resumen(ps: Pendiente[]): string {
  const canciones = ps.filter((p) => p.path.endsWith('.cho'));
  if (canciones.length === 1 && ps.length === 1) return `${QUE[canciones[0].tipo]}: ${nombreDe(canciones[0])}`;
  const n = (t: Pendiente['tipo'][]) => canciones.filter((p) => t.includes(p.tipo)).length;
  const packs = ps.filter((p) => p.path.startsWith('packs/')).length;
  const partes = [
    [n(['nueva']), 'nuevas'], [n(['cambiada']), 'cambiadas'], [n(['movida']), 'recolocadas'], [n(['borrada']), 'borradas'],
  ].filter(([k]) => k).map(([k, t]) => `${k} ${t}`);
  return [partes.length ? `Canciones: ${partes.join(', ')}` : '', packs ? 'repertorios' : '', ps.some((p) => p.path === 'songs/tags.json') ? 'etiquetas' : ''].filter(Boolean).join('; ') || 'Cambios del editor';
}

/** Lo que hemos cambiado los dos: se elige trozo a trozo. */
function Decidir({ p }: { p: Pendiente }) {
  if (!p.choque) return null;
  const elige = (i: number, q: Eleccion) => almacen.decidir(p.path, i, q);
  if (p.choque.suyo === null) {
    return <div className="decide"><p>Otra persona la ha borrado mientras la cambiabas.</p><div className="decide-botones"><button type="button" onClick={() => elige(0, 'mio')}>Que se quede</button><button type="button" className="peligro" onClick={() => elige(0, 'suyo')}>Borrarla</button></div></div>;
  }
  const lineas = (ls: string[]) => (ls.join('').trim() ? ls.map((l, i) => <div key={i}>{l || ' '}</div>) : <em>Lo quita</em>);
  return trozos(p.choque, p.despues ?? '').map((t, i) => (
    <div key={i} className="decide" role="group" aria-label={`Decidir en ${nombreDe(p)}`}>
      <div className="decide-lados">
        <div><strong>Lo tuyo</strong><pre>{lineas(t.mio)}</pre><button type="button" onClick={() => elige(i, 'mio')}>Lo mío</button></div>
        <div><strong>{almacen.comparte ? 'Lo de la otra persona' : 'Lo que ya está publicado'}</strong><pre>{lineas(t.suyo)}</pre><button type="button" onClick={() => elige(i, 'suyo')}>{almacen.comparte ? 'Lo suyo' : 'Lo publicado'}</button></div>
      </div>
      {p.path.endsWith('.cho') && t.mio.join('').trim() && t.suyo.join('').trim() && <button type="button" onClick={() => elige(i, 'los dos')}>Dejar los dos, uno detrás de otro</button>}
    </div>
  ));
}

/** Si va en lo que se publica. `con`: va por fuerza, con esa otra. */
interface Va { va: boolean; con?: Pendiente; cambiar: () => void }
function Uno({ p, cerrar, va, quien }: { p: Pendiente; cerrar: () => void; va?: Va; quien?: string }) {
  return (
    <LineaCambio p={p} malo={!!p.choque} nota={p.choque ? 'Lo habéis cambiado los dos. Elige.' : undefined} quien={va?.con ? `Va con «${nombreDe(va.con)}»` : quien}
      antes={va && <label className="va"><input type="checkbox" checked={va.va} disabled={!!va.con} aria-label={`Publicar ${nombreDe(p)}`} onChange={va.cambiar} /></label>} botones={(
      <>
        {p.path.endsWith('.cho') && p.despues !== null && <button type="button" onClick={() => { cerrar(); abrirCancion(p.path); }}>Abrir</button>}
        <button type="button" className="icono" aria-label={`Quitar el cambio de ${nombreDe(p)}`} title="Dejarla como está publicada" onClick={() => {
          if (!almacen.descartar([p])) avisar(`${nombreDe(p)}: como está publicada`, { titulo: 'Deshacer', hacer: deshacer });
          else avisar('Su sitio de antes lo tiene ahora otra canción. Quita antes el cambio de esa.', undefined, true);
        }}><Undo2 size={17} /></button>
      </>
    )}><Decidir p={p} /></LineaCambio>
  );
}

/** Las propuestas que van con lo mío: al publicar quedan hechas. */
function Incluye({ ids }: { ids: string[] }) {
  const [ps, setPs] = useState<Propuesta[]>([]);
  useEffect(() => { void verPropuestas().then(setPs, () => {}); }, []);
  return ids.map((id) => {
    const p = ps.find((x) => x.id === id);
    return p && <p key={id} className="incluye"><span>Va la propuesta de {p.de.nombre}: «{p.mensaje}»</span><button type="button" className="icono" aria-label="No darla por hecha" title="No darla por hecha al publicar" onClick={() => almacen.sinPropuesta(id)}><X size={16} /></button></p>;
  });
}

export function Publicar({ cerrar }: { cerrar: () => void }) {
  const a = useAlmacen();
  const { yo } = useSesion();
  const propone = yo?.rol === 'colaborador';
  const { gente, envio } = useCompaneros();
  const ps = a.pendientes();
  const [mensaje, setMensaje] = useState('');
  const [yendo, setYendo] = useState(false);
  // Un intercambio de números son muchas líneas iguales: lo que solo cambia de sitio va aparte.
  const mueven = ps.filter((p) => p.de && p.antes === p.despues);
  const resto = ps.filter((p) => !mueven.includes(p)).sort((x, y) => Number(!!y.choque) - Number(!!x.choque));
  const chocan = resto.filter((p) => p.choque).length;
  // Lo que otra persona está tocando ahora mismo no va, si no se marca.
  const [marcas, setMarcas] = useState(new Map<string, boolean>());
  const elige = a.comparte && ps.length > 1;
  const ajenos = (p: Pendiente) => p.quienes.filter((q) => q.id !== yo?.id);
  const aMedias = (p: Pendiente) => gente.find((g) => g.usuario !== yo?.id && g.sitio === p.path && ajenos(p).some((q) => q.id === g.usuario));
  const elegidas = elige ? ps.filter((p) => marcas.get(claveDe(p)) ?? !aMedias(p)) : ps;
  const cat = a.cat;
  const detras = useMemo(() => arrastran(a.publicado, ps, elegidas, (path) => cat.porPath.get(path)?.ref),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- las elegidas salen de estas tres
    [ps, marcas, gente]);
  const van = ps.filter((p) => elegidas.includes(p) || detras.has(p));
  const marcar = (cuales: Pendiente[], si: boolean) => setMarcas(new Map([...marcas, ...cuales.map((p): [string, boolean] => [claveDe(p), si])]));
  const delUno = (p: Pendiente): Va | undefined => (elige ? { va: van.includes(p), con: detras.get(p), cambiar: () => marcar([p], !van.includes(p)) } : undefined);
  const deQuien = (p: Pendiente) => {
    const otros = ajenos(p);
    if (!a.comparte || !otros.length) return undefined;
    const de = [...(otros.length < p.quienes.length ? ['tuyo'] : []), ...otros.map((q) => `de ${q.nombre}`)];
    const todos = de.length > 1 ? `${de.slice(0, -1).join(', ')} y ${de.at(-1)}` : de[0];
    return `${todos[0].toUpperCase()}${todos.slice(1)}${aMedias(p) ? ', que está en ella ahora' : ''}`;
  };
  const deOtros = a.comparte && ps.some((p) => ajenos(p).length);
  const mios = ps.filter((p) => !ajenos(p).length);
  const chocanVan = van.filter((p) => p.choque).length;
  const propuesto = resumen(van);
  const publicar = async () => {
    setYendo(true);
    try {
      if (propone) {
        await proponer(mensaje.trim() || propuesto);
        avisar('Propuesto. Cuando lo miren, lo verás en el Buzón.');
      } else if (a.comparte) {
        const e = await a.publicarGuardado(mensaje.trim() || propuesto, van.map(claveDe));
        ponerEnvio(e);
        const bien = e?.estado !== 'espera';
        avisar(bien ? 'Publicado. Va de camino a las apps.' : 'Publicado, pero no he podido avisar a GitHub.', { titulo: 'Ver cómo va', hacer: () => ir('publicaciones') }, !bien);
      } else {
        const r = await a.publicar(mensaje.trim() || propuesto);
        avisar(r.aviso ?? (r.subido ? 'Publicado. En unos minutos lo tiene todo el mundo.' : 'Guardado.'), undefined, !!r.aviso);
      }
      cerrar();
    } catch (e) {
      // Lo que hay que decidir se ve aquí mismo.
      if (!(e instanceof HayChoques)) avisarFallo(e);
    }
    setYendo(false);
  };
  return (
    <Dialogo titulo={ps.length ? `${ps.length} ${ps.length === 1 ? 'cambio' : 'cambios'} sin ${propone ? 'proponer' : 'publicar'}` : 'Todo publicado'} cerrar={cerrar} ancho={680}
      pie={ps.length > 0 && (
        <>
          {deOtros ? mios.length > 0 && <button type="button" onClick={() => { a.descartar(mios, 'Lo tuyo, como está publicado'); avisar('Lo tuyo, como está publicado.', { titulo: 'Deshacer', hacer: deshacer }); }}>Quitar los míos</button>
            : <button type="button" onClick={() => { a.descartarTodo(); avisar('Todo como está publicado.', { titulo: 'Deshacer', hacer: deshacer }); }}>Quitar todos</button>}
          <span className="hueco-flex" />
          {a.modo === 'prueba'
            ? <p className="nota">En la prueba no se publica. Los cambios se quedan en este navegador.</p>
            : <button type="button" className="principal" disabled={yendo || chocanVan > 0 || !van.length} onClick={publicar}>{propone ? <Send size={18} /> : <CloudUpload size={18} />}{yendo ? (propone ? 'Mandando…' : 'Publicando…') : propone ? 'Proponer' : van.length < ps.length ? `Publicar ${van.length}` : 'Publicar'}</button>}
        </>
      )}>
      {a.comparte && envio && <p className="como-va"><a href={enlace('publicaciones')} onClick={cerrar}>Publicaciones</a> <span className={envio.estado === 'fallo' || envio.estado === 'parado' || envio.estado === 'espera' ? 'dice-mal' : ''}>{COMO_VA[envio.estado]}</span></p>}
      {ps.length === 0 ? <p>No hay nada pendiente.</p> : (
        <>
          {chocan > 0 && <p className="aviso-malo" role="status">{chocan === 1 ? 'Alguien ha cambiado lo mismo que tú.' : `Alguien ha cambiado lo mismo que tú en ${chocan} sitios.`} Elige con qué te quedas y podrás {propone ? 'proponerlo' : 'publicar'}. Lo demás ya está juntado.</p>}
          {!propone && a.propuestas.size > 0 && <Incluye ids={[...a.propuestas]} />}
          {deOtros && <p className="nota">Está lo de todos. Lo que no marques se queda guardado, para otro momento.</p>}
          <ul className="cambios">{resto.map((p) => <Uno key={`${p.tipo}${p.path}`} p={p} cerrar={cerrar} va={delUno(p)} quien={deQuien(p)} />)}</ul>
          {mueven.length > 0 && (
            <details className="mueven" open={resto.length === 0 && mueven.length < 12}>
              <summary>{mueven.length === 1 ? 'Una solo cambia de sitio' : `${mueven.length} solo cambian de sitio`}</summary>
              {elige && <div className="botones"><button type="button" onClick={() => marcar(mueven, true)}>Marcar {cuantas(mueven.length, 'esta', 'todas')}</button><button type="button" onClick={() => marcar(mueven, false)}>Ninguna</button></div>}
              <ul className="cambios">{mueven.map((p) => <Uno key={`${p.tipo}${p.path}`} p={p} cerrar={cerrar} va={delUno(p)} quien={deQuien(p)} />)}</ul>
            </details>
          )}
          {a.modo === 'servidor' && <label className="campo"><span>{propone ? 'Cuéntale a quien lo mire qué has hecho' : 'Qué has hecho'}</span><input value={mensaje} placeholder={propuesto} onChange={(e) => setMensaje(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !yendo && !chocanVan && van.length > 0 && publicar()} /></label>}
        </>
      )}
    </Dialogo>
  );
}
