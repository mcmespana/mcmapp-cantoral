/** Lo que llega al correo del cantoral, listo para añadirlo. */
import { Check, Copy, Download, FilePlus, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { pedir } from '../almacen';
import { dejar } from '../entrega';
import { avisar, avisarFallo, enlace, ir } from '../navegar';
import { cuantas, Vacio } from './piezas';

export interface Mensaje {
  uid: string;
  id: string;
  de: string;
  correo: string;
  asunto: string;
  cuando: number | null;
  texto: string;
  /** Si el texto y los adjuntos están completos o hay que pedirlos. */
  entero: boolean;
  adjuntos: { n: number; nombre: string; tipo: string }[];
  hecho?: boolean;
  /** Hace más de un mes: los adjuntos ya solo están en el correo original. */
  caducado?: boolean;
  /** Si es el de Gmail para confirmar la redirección, su enlace. */
  confirmar?: string;
}
export interface Bandeja {
  correo: string;
  mensajes: Mensaje[];
}
const SE_LEE = /^image\/|pdf$/;
const ES_TEXTO = /\.(cho|chopro|chordpro|crd|pro|txt)$/i;
const cuando = (t: number | null) => (t ? new Date(t).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const adjunto = (m: Mensaje, n: number) => `/api/correo/${m.uid}/adjunto/${n}`;
const entero = async (m: Mensaje): Promise<Mensaje> => (m.entero ? m : { ...(await pedir<Mensaje>(`/api/correo/${m.uid}`)), hecho: m.hecho });

export function Correos({ b, fallo, cambiar, manda }: { b: Bandeja | null; fallo: string; cambiar: (m: Mensaje) => void; manda: boolean }) {
  const [hechos, setHechos] = useState(false);
  if (!b) return <p className={fallo ? 'malo-texto' : 'nota'}>{fallo || 'Abriendo el correo…'}</p>;
  if (!b.correo) {
    return <Vacio titulo="Una dirección para mandar canciones"><p>Todo lo que le manden saldrá aquí: textos, fotos, PDF y enlaces.</p>{manda ? <a className="boton principal" href={enlace('ajustes', 'sistema/correo')}>Ponerlo</a> : <p>Lo pone quien administra.</p>}</Vacio>;
  }
  const lista = b.mensajes.filter((m) => hechos || !m.hecho);
  return (
    <>
      <p className="direccion"><span>Manda lo que sea a <strong>{b.correo}</strong></span><button type="button" onClick={() => navigator.clipboard.writeText(b.correo).then(() => avisar('Copiado.'), () => avisar('No he podido copiar.', undefined, true))}><Copy size={16} />Copiar</button></p>
      {fallo && <p className="malo-texto">{fallo}</p>}
      {lista.length ? <ul>{lista.map((m) => <Uno key={m.uid} m={m} cambiar={cambiar} manda={manda} />)}</ul> : <Vacio titulo="Nada pendiente"><p>Lo que llegue saldrá aquí.</p></Vacio>}
      {b.mensajes.some((m) => m.hecho) && <button type="button" onClick={() => setHechos(!hechos)}>{hechos ? 'Esconder los hechos' : 'Ver también los hechos'}</button>}
    </>
  );
}

function Uno({ m, cambiar, manda }: { m: Mensaje; cambiar: (m: Mensaje) => void; manda: boolean }) {
  const [va, setVa] = useState(false);
  const largo = m.texto.length > 420 || m.texto.split('\n').length > 7;
  const [abierto, setAbierto] = useState(!largo && m.entero);
  // Uno muy largo llega cortado: se completa al verlo.
  useEffect(() => {
    if (!m.entero && !largo) entero(m).then(cambiar, () => {});
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [m.uid]);
  const abrir = () => {
    setAbierto(!abierto);
    if (!abierto && !m.entero) entero(m).then(cambiar, avisarFallo);
  };
  const hecho = (v: boolean) => pedir(`/api/correo/${m.uid}/hecho`, { id: m.id, hecho: v }).then(() => cambiar({ ...m, hecho: v }), avisarFallo);
  const anadir = async () => {
    setVa(true);
    try {
      const x = await entero(m);
      const utiles = x.caducado ? [] : x.adjuntos.filter((a) => SE_LEE.test(a.tipo) || ES_TEXTO.test(a.nombre));
      const archivos = await Promise.all(utiles.slice(0, 6).map(async (a) => {
        const r = await fetch(adjunto(x, a.n));
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'No he podido bajar un adjunto.');
        // El servidor puede haber encogido una foto muy grande.
        return new File([await r.blob()], a.nombre, { type: SE_LEE.test(a.tipo) ? (r.headers.get('content-type') ?? a.tipo) : 'text/plain' });
      }));
      dejar({ texto: x.texto, archivos, correo: { uid: x.uid, id: x.id } });
      ir('traer');
    } catch (e) {
      avisarFallo(e);
      setVa(false);
    }
  };
  return (
    <li className={m.hecho ? 'correo apagada' : 'correo'}>
      <header><strong className="tit">{m.asunto || 'Sin asunto'}</strong><small title={m.correo}>{[m.de, cuando(m.cuando)].filter(Boolean).join(', ')}</small></header>
      {m.texto && <pre className={abierto ? undefined : 'corto'}>{m.texto}</pre>}
      {largo && <button type="button" className="mas-texto" aria-expanded={abierto} onClick={abrir}>{abierto ? 'Ver menos' : 'Ver entero'}</button>}
      {m.adjuntos.length > 0 && (m.caducado ? <p className="nota">Traía {cuantas(m.adjuntos.length, 'adjunto', 'adjuntos')}. Pasado un mes, solo {m.adjuntos.length === 1 ? 'está' : 'están'} en el correo original.</p> : <div className="pildoras" role="group" aria-label={cuantas(m.adjuntos.length, 'adjunto', 'adjuntos')}>{m.adjuntos.map((a) => <a key={a.n} className="pildora" href={adjunto(m, a.n)} download={a.nombre}><Download size={15} />{a.nombre}</a>)}</div>)}
      <div className="fila-mandos">
        {m.confirmar && manda ? <a className="boton principal" href={m.confirmar} target="_blank" rel="noreferrer"><Check size={17} />Confirmar la redirección</a> : <button type="button" className="principal" disabled={va} onClick={() => void anadir()}><FilePlus size={17} />{va ? 'Trayéndola…' : 'Añadirla'}</button>}
        <button type="button" onClick={() => void hecho(!m.hecho)}>{m.hecho ? <RotateCcw size={16} /> : <Check size={17} />}{m.hecho ? 'Pendiente otra vez' : 'Hecho'}</button>
      </div>
    </li>
  );
}
