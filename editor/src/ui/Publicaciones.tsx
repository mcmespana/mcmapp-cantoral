/** Lo que se ha ido publicando, y por dónde va cada cosa hasta las apps. */
import { Check, CloudUpload, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { almacen, COMO_VA, type Envio, pedir, useAlmacen } from '../almacen';
import { ponerEnvio, useCompaneros } from '../companeros';
import { avisar, avisarFallo, enlace, publicarSe } from '../navegar';
import { Cabecera, cuantas, Vacio } from './piezas';

const PASOS = ['Guardado', 'GitHub avisado', 'En GitHub', 'En las apps'];
/** Cuántos pasos lleva. De lo que se para, solo se sabe seguro si llegó a GitHub. */
const LLEVA: Record<Envio['estado'], number> = { espera: 1, lanzado: 2, github: 3, listo: 4, fallo: 2, parado: 2 };

interface Publicada extends Envio {
  sha: string;
  /** La ejecución en GitHub. */
  url: string;
  nota: string;
  /** En segundos. */
  cuando: number;
  cambiado: number;
  quien: string;
  mensaje: string;
  archivos: { path: string; de: string | null; borrada: boolean }[];
}
const REPO = 'https://github.com/mcmespana/mcmapp-cantoral';
const hora = (s: number) => new Date(s * 1000).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const nombre = (path: string) => almacen.cat.porPath.get(path)?.titulo
  ?? { 'songs/tags.json': 'Etiquetas', 'songs/indice.json': 'Categorías', 'packs/eventos.json': 'Eventos y ediciones', 'scripts/admin/import-ignored.json': 'Archivadas al traer' }[path]
  ?? `${path.startsWith('packs/') ? 'Repertorio ' : ''}${path.split('/').pop()?.replace(/\.(cho|json)$/, '').replace(/^\d+\s*\.\s*/, '')}`;

function Una({ e, reintentar }: { e: Publicada; reintentar: () => void }) {
  const mal = e.estado === 'espera' || e.estado === 'fallo' || e.estado === 'parado';
  const lleva = e.sha ? Math.max(3, LLEVA[e.estado]) : LLEVA[e.estado];
  const minutos = Math.max(1, Math.round((e.cambiado - e.cuando) / 60));
  return (
    <li className="envio">
      <header>
        <div className="tit"><strong>{e.mensaje}</strong><small>{[e.quien, hora(e.cuando)].filter(Boolean).join(', ')}</small></div>
        {e.estado === 'listo' && <span className="dice-bien"><Check size={17} />En las apps<small>{minutos < 60 ? ` en ${cuantas(minutos, 'minuto', 'minutos')}` : ''}</small></span>}
      </header>
      {e.estado !== 'listo' && (
        <>
          <ol className={mal ? 'camino mal' : 'camino'}>
            {PASOS.map((p, i) => <li key={p} className={i < lleva ? 'hecho' : i === lleva ? 'toca' : ''} aria-current={i === lleva ? 'step' : undefined}><span>{p}</span></li>)}
          </ol>
          {mal && <p className="dice-mal" role="status">{e.nota || (e.estado === 'parado' ? 'Hace más de diez minutos que GitHub no dice nada.' : COMO_VA[e.estado])}</p>}
        </>
      )}
      <div className="envio-pie">
        <details><summary>{cuantas(e.archivos.length, 'cambio', 'cambios')}</summary>
          <ul>{e.archivos.map((a) => <li key={a.path}>{a.borrada || !almacen.cat.porPath.has(a.path) ? nombre(a.path) : <a href={enlace('cancion', a.path.replace(/^songs\//, ''))}>{nombre(a.path)}</a>}{a.borrada ? <small> borrada</small> : a.de && <small> cambia de sitio</small>}</li>)}</ul>
        </details>
        {mal && <button type="button" className="principal" onClick={reintentar}><RefreshCw size={17} />Volver a intentarlo</button>}
        {(e.sha || e.url) && <a href={e.estado !== 'listo' && e.url ? e.url : e.sha ? `${REPO}/commit/${e.sha}` : e.url} target="_blank" rel="noreferrer">Ver en GitHub</a>}
      </div>
    </li>
  );
}

export function Publicaciones() {
  const a = useAlmacen();
  const { envio } = useCompaneros();
  const [d, setD] = useState<{ envios: Publicada[]; avisa: boolean } | null>(null);
  const [fallo, setFallo] = useState('');
  const mira = useCallback(() => { if (a.comparte) pedir<{ envios: Publicada[]; avisa: boolean }>('/api/editor/envios').then((r) => { setD(r); setFallo(''); }, (e: Error) => setFallo(e.message)); }, [a.comparte]);
  // El latido dice cuándo ha cambiado algo; aquí solo se vuelve a leer.
  useEffect(mira, [mira, envio?.id, envio?.estado]);
  const reintentar = () => {
    pedir<{ envios: Publicada[]; avisa: boolean }>('/api/editor/envios/reintentar', {}).then((r) => {
      setD(r);
      const malo = r.envios.find((e) => e.estado === 'espera');
      avisar(malo ? malo.nota : 'Allá va otra vez.', undefined, !!malo);
      ponerEnvio(envio);
    }, avisarFallo);
  };
  const pendientes = a.pendientes().length;
  return (
    <div className="pagina">
      <Cabecera seccion="publicaciones">
        <span className="hueco-flex" />
        <button type="button" className={pendientes ? 'principal' : undefined} onClick={publicarSe}><CloudUpload size={18} />{pendientes ? `Publicar ${cuantas(pendientes, 'cambio', 'cambios')}` : 'Todo publicado'}</button>
      </Cabecera>
      <div className="rollo envios">
        {!a.comparte ? <Vacio titulo="Aquí se publica directamente"><p>Lo que publicas sale en el momento, sin pasos por medio.</p></Vacio> : fallo ? <p className="dice-mal">{fallo}</p> : !d ? <p className="nota">Mirando…</p> : (
          <>
            {!d.avisa && <p className="aviso-malo">Falta la clave de GitHub: lo que publiques se guarda, pero no llega a las apps. <a href={enlace('ajustes', 'publicar')}>Ponerla en Ajustes</a></p>}
            {d.envios.length ? <ul>{d.envios.map((e) => <Una key={e.id} e={e} reintentar={reintentar} />)}</ul>
              : <Vacio titulo="Todavía no hay publicaciones"><p>Cuando pulses Publicar, aquí verás por dónde va hasta que esté en las apps.</p></Vacio>}
          </>
        )}
      </div>
    </div>
  );
}
