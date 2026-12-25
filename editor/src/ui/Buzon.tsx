/** Lo que pide y avisa la gente desde las apps, y lo que el propio cantoral tiene por mirar. */
import { Check, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { pedir, useAlmacen } from '../almacen';
import { useFuentes } from '../fuentes';
import { dato } from '../motor/cancion';
import type { Fila } from '../motor/catalogo';
import { leerPartituras, revisarTono } from '../motor/partituras';
import { PorTitulo } from '../motor/titulos';
import { abrirCancion, avisar, avisarFallo, enlace, ir, useAjuste } from '../navegar';
import { useCompaneros } from '../companeros';
import { useSesion } from '../sesion';
import { Propuestas } from './Propuestas';
import { cuantas, Pestanas, Vacio } from './piezas';

interface Peticion {
  _id: string;
  status?: string;
  timestamp?: number;
  title?: string;
  songTitle?: string;
  songFilename?: string;
  artist?: string;
  description?: string;
  comment?: string;
  comments?: string;
  link?: string;
  url?: string;
  userName?: string;
  userDelegation?: string;
  platform?: string;
  _inFirebase?: boolean;
}
interface Buzon {
  updatedAt: string | null;
  solicitudes: Peticion[];
  fallitos: Peticion[];
}
const HECHO = /^(hecho|done|cancelado|cancelled|resuelto)$/i;
const cuando = (t?: number) => (t ? new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export function Buzon() {
  const { cat, modo } = useAlmacen();
  const { cotejo } = useFuentes();
  const propone = useSesion().yo?.rol === 'colaborador';
  const porMirar = useCompaneros().propuestas;
  const [elegida, setCual] = useAjuste<'gente' | 'cantoral' | 'propuestas'>('buzon', 'gente');
  // A quien propone no le llega lo de la gente, y la prueba no tiene propuestas.
  const cual = propone && elegida === 'gente' ? 'propuestas' : modo === 'prueba' && elegida === 'propuestas' ? 'gente' : elegida;
  const [b, setB] = useState<Buzon | null>(null);
  const [fallo, setFallo] = useState('');
  const [va, setVa] = useState(false);
  const [hechas, setHechas] = useState(false);
  const mirar = () => {
    setVa(true);
    pedir<Buzon & { new_solicitudes: number; new_fallitos: number }>('/api/peticiones/refresh', {}).then((r) => {
      setB(r);
      setFallo('');
      const n = r.new_solicitudes + r.new_fallitos;
      if (!n) return;
      avisar(`${cuantas(n, 'aviso nuevo', 'avisos nuevos')}.`);
      // Se guardan en el repositorio para no perder lo que se borre en Firebase.
      pedir('/api/peticiones/commit', {}).catch(() => {});
    }, (e: Error) => setFallo(e.message)).finally(() => setVa(false));
  };
  useEffect(() => {
    if (modo !== 'servidor' || propone) return;
    pedir<Buzon>('/api/peticiones').then(setB, () => {}).finally(mirar);
  }, [modo, propone]);

  const porTitulo = useMemo(() => new PorTitulo(cat.filas, (f) => f.titulo), [cat]);
  const cancion = (p: Peticion): Fila | undefined => cat.filas.find((f) => f.archivo === p.songFilename) ?? porTitulo.exacto(p.songTitle ?? p.title ?? '');
  const partituras = useMemo(() => cat.filas.flatMap((f) => {
    const mal = leerPartituras(f.texto).map((x) => revisarTono(x.abc, dato(f.texto, 'key'), f.capo, f.texto)).filter((r) => r && !r.bien);
    return mal.length ? [{ f, que: mal[0]?.texto ?? '' }] : [];
  }), [cat]);
  const marca = async (tipo: 'solicitudes' | 'fallitos', p: Peticion, hecho: boolean) => {
    try {
      setB(await pedir<Buzon>('/api/peticiones/estado', { tipo, id: p._id, hecho }));
    } catch (e) {
      avisarFallo(e);
    }
  };
  const abiertos = (l: Peticion[]) => l.filter((p) => hechas || !HECHO.test(p.status ?? ''));
  const una = (tipo: 'solicitudes' | 'fallitos') => (p: Peticion) => {
    const f = cancion(p);
    const hecho = HECHO.test(p.status ?? '');
    const texto = p.description ?? p.comment ?? p.comments;
    const url = p.link ?? p.url;
    const t = p.songTitle ?? p.title ?? 'Sin título';
    return (
      <li key={p._id} className={hecho ? 'aviso-gente apagada' : 'aviso-gente'}>
        <div className="tit"><strong>{t}{p.artist && `, ${p.artist}`}</strong>{texto && <p>{texto}</p>}{url && /^https?:/.test(url) && <a href={url} target="_blank" rel="noreferrer">{url}</a>}
          <small>{[p.userName, p.userDelegation, cuando(p.timestamp)].filter(Boolean).join(', ')}</small></div>
        <div className="fila-mandos">
          {f ? <button type="button" onClick={() => abrirCancion(f.path)}>{tipo === 'fallitos' ? 'Arreglarla' : 'Ya está: verla'}</button>
            : <button type="button" onClick={() => ir('traer')}><Search size={16} />Añadirla</button>}
          <button type="button" onClick={() => marca(tipo, p, !hecho)}>{hecho ? <RotateCcw size={16} /> : <Check size={17} />}{hecho ? 'Pendiente otra vez' : 'Hecho'}</button>
        </div>
      </li>
    );
  };
  const n = (e: Fila['estado']) => cat.filas.filter((f) => f.estado === e).length;
  const nada = (f: (x: Fila) => boolean) => cat.filas.filter(f).length;
  const faltan = cotejo ? [...cotejo.word.values()].filter((s) => s.como === 'falta').length : null;
  const latex = cotejo ? [...cotejo.latex.values()].filter((s) => s.como === 'falta').length : null;
  return (
    <div className="pagina">
      <header className="barra"><h1>Buzón</h1>
        <Pestanas nombre="Buzón" valor={cual} cambiar={setCual} opciones={[
          ...(propone ? [] : [['gente', 'De la gente']] as ['gente', string][]),
          ...(modo === 'prueba' ? [] : [['propuestas', propone ? 'Lo que propones' : porMirar ? `Propuestas (${porMirar})` : 'Propuestas']] as ['propuestas', string][]),
          ['cantoral', 'Por mirar'],
        ]} />
        <span className="hueco-flex" />
        {cual === 'gente' && modo === 'servidor' && <button type="button" disabled={va} onClick={mirar}><RefreshCw size={17} /><span>{va ? 'Mirando…' : 'Mirar otra vez'}</span></button>}
      </header>
      {cual === 'propuestas' ? <div className="rollo con-margen"><Propuestas /></div> : cual === 'gente' ? (
        <div className="rollo con-margen">
          {modo === 'prueba' ? <Vacio titulo="En la prueba no se ven"><p>Aquí salen las canciones que pide la gente y los fallos que avisan desde las apps.</p></Vacio>
            : !b ? <p className="nota">{fallo || 'Mirando qué hay…'}</p> : (
              <>
                {fallo && <p className="malo-texto">{fallo}</p>}
                <h2>Fallos en canciones</h2>
                {abiertos(b.fallitos).length ? <ul>{abiertos(b.fallitos).map(una('fallitos'))}</ul> : <p className="nota">Ninguno pendiente.</p>}
                <h2>Canciones que piden</h2>
                {abiertos(b.solicitudes).length ? <ul>{abiertos(b.solicitudes).map(una('solicitudes'))}</ul> : <p className="nota">Ninguna pendiente.</p>}
                {[...b.fallitos, ...b.solicitudes].some((p) => HECHO.test(p.status ?? '')) && <button type="button" onClick={() => setHechas(!hechas)}>{hechas ? 'Esconder las hechas' : 'Ver también las hechas'}</button>}
              </>
            )}
        </div>
      ) : (
        <div className="rollo con-margen">
          <ul className="por-mirar">
            <Linea a={enlace('canciones', 'revisar')} n={n('revisar')} t="Canciones por revisar" />
            <Linea a={enlace('canciones', 'acordes')} n={n('acordes')} t="Con los acordes por revisar" />
            <Linea a={enlace('traer', 'word')} n={faltan} t="Del Word que aún no están" />
            <Linea a={enlace('traer', 'latex')} n={latex} t="De LaTeX que aún no están" />
            <Linea a={enlace('canciones', 'sin-video')} n={nada((f) => !f.medios.video && !f.medios.youtube)} t="Sin vídeo" />
            <Linea a={enlace('canciones', 'sin-audio')} n={nada((f) => !f.medios.audio && !f.medios.spotify)} t="Sin audio" />
            <Linea a={enlace('canciones', 'etiqueta-sin')} n={nada((f) => !f.tags.length)} t="Sin etiquetas" />
          </ul>
          {partituras.length > 0 && <><h2>Partituras en otro tono que los acordes</h2><ul>{partituras.map(({ f, que }) => <li key={f.path} className="aviso-gente"><div className="tit"><strong>{f.titulo}</strong><p>{que}</p></div><button type="button" onClick={() => abrirCancion(f.path, partituras.map((x) => x.f.path))}>Arreglarla</button></li>)}</ul></>}
        </div>
      )}
    </div>
  );
}
const Linea = ({ a, n, t }: { a: string; n: number | null; t: string }) => <li><a href={a}><strong>{n ?? '…'}</strong><span>{t}</span></a></li>;
