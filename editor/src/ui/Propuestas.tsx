/** Las propuestas: quien publica las mira y las acepta; quien propone ve en qué han quedado. */
import { Check, Pencil, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { latir } from '../companeros';
import { avisar, avisarFallo, deshacer, publicarSe } from '../navegar';
import { aceptar, type Propuesta, resolver, verPropuestas } from '../propuestas';
import { useAlmacen } from '../almacen';
import { useSesion } from '../sesion';
import { LineaCambio } from './Cambios';
import { Dialogo, Vacio } from './piezas';

const cuando = (s: number) => new Date(s * 1000).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const QUEDO: Record<Propuesta['estado'], string> = { abierta: 'La están mirando', publicada: 'Publicada', rechazada: 'No ha entrado', retirada: 'Retirada' };

export function Propuestas() {
  const a = useAlmacen();
  const propone = useSesion().yo?.rol === 'colaborador';
  const [ps, setPs] = useState<Propuesta[] | null>(null);
  const [fallo, setFallo] = useState('');
  const [no, setNo] = useState<Propuesta | null>(null);
  const [nota, setNota] = useState('');
  const mira = () => verPropuestas().then(setPs, (e: Error) => setFallo(e.message));
  useEffect(() => { void mira(); }, []);
  if (fallo) return <p className="malo-texto">{fallo}</p>;
  if (!ps) return <p className="nota">Mirando qué hay…</p>;
  const abiertas = ps.filter((p) => p.estado === 'abierta');
  const cerradas = ps.filter((p) => p.estado !== 'abierta');
  const acepta = (p: Propuesta) => {
    const n = aceptar(p);
    if (n === null) avisar('Eso ya está así en el cantoral. Puedes decirle que no hace falta.');
    else avisar(n ? 'La has puesto con tus cambios, pero hay algo que decidir.' : 'Puesta con tus cambios. Falta publicar.', n ? { titulo: 'Ver', hacer: publicarSe } : { titulo: 'Deshacer', hacer: deshacer }, false);
  };
  const cierra = (p: Propuesta, estado: 'rechazada' | 'retirada', dicho: string, n = '') => resolver(p.id, estado, n).then(() => { avisar(dicho); void mira(); void latir(); return true; }, (e) => { avisarFallo(e); void mira(); return false; });
  const una = (p: Propuesta) => {
    const puesta = a.propuestas.has(p.id);
    return (
      <li key={p.id} className="propuesta">
        <header><div className="tit"><strong>{p.mensaje}</strong><small>{[!propone && p.de.nombre, cuando(p.cuando), (propone || p.estado !== 'abierta') && QUEDO[p.estado], p.por && p.estado !== 'retirada' && p.por].filter(Boolean).join(', ')}</small></div>
          {p.estado === 'abierta' && (propone ? (
            <button type="button" onClick={() => void cierra(p, 'retirada', 'Retirada. La tienes otra vez a medias, para seguir.').then((bien) => bien && a.incorporar('', 'Mi propuesta', p.cambios))}><Pencil size={16} />Seguir con ella</button>
          ) : puesta ? <button type="button" className="principal" onClick={publicarSe}>Publicar</button> : (
            <span className="botones"><button type="button" onClick={() => { setNota(''); setNo(p); }}><X size={17} />No</button><button type="button" className="principal" onClick={() => acepta(p)}><Check size={17} />Aceptar</button></span>
          ))}
        </header>
        {p.nota && <p className="nota">«{p.nota}»</p>}
        <ul className="cambios">{p.cambios.map((c) => <LineaCambio key={`${c.path}${c.de ?? ''}`} p={c} abierto={p.estado === 'abierta' && p.cambios.length < 4} />)}</ul>
      </li>
    );
  };
  return (
    <>
      {!ps.length ? (
        <Vacio titulo={propone ? 'Todavía no has propuesto nada' : 'No hay propuestas'}><p>{propone ? 'Cambia lo que quieras en las canciones y pulsa Proponer. Aquí verás en qué queda.' : 'Aquí llega lo que cambian los colaboradores, para que lo mires antes de publicarlo. Se les da acceso en Ajustes, con «Propone».'}</p></Vacio>
      ) : abiertas.length ? <ul className="propuestas">{abiertas.map(una)}</ul> : <p className="nota">Ninguna por mirar.</p>}
      {cerradas.length > 0 && <details><summary>Las de antes ({cerradas.length})</summary><ul className="propuestas">{cerradas.map(una)}</ul></details>}
      {no && (
        <Dialogo titulo="Decirle que no" cerrar={() => setNo(null)} ancho={460} pie={<button type="button" className="principal" onClick={() => void cierra(no, 'rechazada', `Hecho. ${no.de.nombre} lo verá en su Buzón.`, nota).then(() => setNo(null))}>Decirle que no</button>}>
          <div className="campos-dialogo una"><label><span>Por qué, si quieres contárselo a {no.de.nombre}</span><input value={nota} maxLength={400} onChange={(e) => setNota(e.target.value)} /></label></div>
        </Dialogo>
      )}
    </>
  );
}
