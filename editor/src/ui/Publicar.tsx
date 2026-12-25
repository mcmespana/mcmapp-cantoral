/** Lo que hay sin publicar: qué cambia, quitar lo que no, decidir lo que choca, y publicarlo o proponerlo. */
import { CloudUpload, Send, Undo2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { almacen, HayChoques, type Pendiente, useAlmacen } from '../almacen';
import { type Eleccion, trozos } from '../motor/juntar';
import { abrirCancion, avisar, avisarFallo, deshacer } from '../navegar';
import { type Propuesta, proponer, verPropuestas } from '../propuestas';
import { useSesion } from '../sesion';
import { LineaCambio, nombreDe, QUE } from './Cambios';
import { Dialogo } from './piezas';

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
        <div><strong>Lo que ya está publicado</strong><pre>{lineas(t.suyo)}</pre><button type="button" onClick={() => elige(i, 'suyo')}>Lo publicado</button></div>
      </div>
      {p.path.endsWith('.cho') && t.mio.join('').trim() && t.suyo.join('').trim() && <button type="button" onClick={() => elige(i, 'los dos')}>Dejar los dos, uno detrás de otro</button>}
    </div>
  ));
}

function Uno({ p, cerrar }: { p: Pendiente; cerrar: () => void }) {
  return (
    <LineaCambio p={p} malo={!!p.choque} nota={p.choque ? 'Lo habéis cambiado los dos. Elige.' : undefined} botones={(
      <>
        {p.path.endsWith('.cho') && p.despues !== null && <button type="button" onClick={() => { cerrar(); abrirCancion(p.path); }}>Abrir</button>}
        <button type="button" className="icono" aria-label={`Quitar el cambio de ${nombreDe(p)}`} title="Dejarla como está publicada" onClick={() => {
          if (almacen.descartar(p)) avisar(`${nombreDe(p)}: como está publicada`, { titulo: 'Deshacer', hacer: deshacer });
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
  const propone = useSesion().yo?.rol === 'colaborador';
  const ps = a.pendientes();
  const [mensaje, setMensaje] = useState('');
  const [yendo, setYendo] = useState(false);
  // Un intercambio de números son muchas líneas iguales: lo que solo cambia de sitio va aparte.
  const mueven = ps.filter((p) => p.de && p.antes === p.despues);
  const resto = ps.filter((p) => !mueven.includes(p)).sort((x, y) => Number(!!y.choque) - Number(!!x.choque));
  const chocan = resto.filter((p) => p.choque).length;
  const propuesto = resumen(ps);
  const publicar = async () => {
    setYendo(true);
    try {
      if (propone) {
        await proponer(mensaje.trim() || propuesto);
        avisar('Propuesto. Cuando lo miren, lo verás en el Buzón.');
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
          <button type="button" onClick={() => { a.descartarTodo(); avisar('Todo como está publicado.', { titulo: 'Deshacer', hacer: deshacer }); }}>Quitar todos</button>
          <span className="hueco-flex" />
          {a.modo === 'prueba'
            ? <p className="nota">En la prueba no se publica. Los cambios se quedan en este navegador.</p>
            : <button type="button" className="principal" disabled={yendo || chocan > 0} onClick={publicar}>{propone ? <Send size={18} /> : <CloudUpload size={18} />}{yendo ? (propone ? 'Mandando…' : 'Publicando…') : propone ? 'Proponer' : 'Publicar'}</button>}
        </>
      )}>
      {ps.length === 0 ? <p>No tienes nada pendiente.</p> : (
        <>
          {chocan > 0 && <p className="aviso-malo" role="status">{chocan === 1 ? 'Alguien ha cambiado lo mismo que tú.' : `Alguien ha cambiado lo mismo que tú en ${chocan} sitios.`} Elige con qué te quedas y podrás {propone ? 'proponerlo' : 'publicar'}. Lo demás ya está juntado.</p>}
          {!propone && a.propuestas.size > 0 && <Incluye ids={[...a.propuestas]} />}
          <ul className="cambios">{resto.map((p) => <Uno key={`${p.tipo}${p.path}`} p={p} cerrar={cerrar} />)}</ul>
          {mueven.length > 0 && (
            <details className="mueven" open={resto.length === 0 && mueven.length < 12}>
              <summary>{mueven.length === 1 ? 'Una solo cambia de sitio' : `${mueven.length} solo cambian de sitio`}</summary>
              <ul className="cambios">{mueven.map((p) => <Uno key={`${p.tipo}${p.path}`} p={p} cerrar={cerrar} />)}</ul>
            </details>
          )}
          {a.modo === 'servidor' && <label className="campo"><span>{propone ? 'Cuéntale a quien lo mire qué has hecho' : 'Qué has hecho'}</span><input value={mensaje} placeholder={propuesto} onChange={(e) => setMensaje(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !yendo && !chocan && publicar()} /></label>}
        </>
      )}
    </Dialogo>
  );
}
