/** Todas las versiones publicadas de una canción, y volver a cualquiera. */
import { useEffect, useMemo, useState } from 'react';
import { almacen, pedir } from '../almacen';
import { mesa } from '../estado';
import { diferencias } from '../motor/diferencias';
import { avisar } from '../navegar';
import { Dialogo } from './piezas';

interface Version {
  version: string;
  fecha: string;
  autor: string;
  asunto: string;
  en: string;
}
export const fecha = (s: string) => new Date(s).toLocaleString('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function Historial({ path, cerrar }: { path: string; cerrar: () => void }) {
  const [vs, setVs] = useState<Version[] | null>(null);
  const [fallo, setFallo] = useState('');
  const [cual, setCual] = useState<Version | null>(null);
  const [texto, setTexto] = useState<string | null>(null);
  const publicado = almacen.movidas.get(path) ?? path;
  useEffect(() => {
    if (!almacen.base.has(publicado)) return setVs([]);
    pedir<{ versiones: Version[] }>(`/api/editor/historial?path=${encodeURIComponent(publicado)}`).then((r) => {
      setVs(r.versiones);
      setCual(r.versiones[0] ?? null);
    }, (e: Error) => setFallo(e.message));
  }, [publicado]);
  useEffect(() => {
    if (!cual) return;
    let vale = true;
    setTexto(null);
    pedir<{ texto: string }>(`/api/editor/historial?path=${encodeURIComponent(publicado)}&version=${cual.version}&en=${encodeURIComponent(cual.en)}`).then((r) => vale && setTexto(r.texto), (e: Error) => vale && setFallo(e.message));
    return () => { vale = false; };
  }, [cual, publicado]);
  const dif = useMemo(() => (texto === null ? [] : diferencias(mesa.texto, texto)), [texto]);
  return (
    <Dialogo titulo="Versiones anteriores" cerrar={cerrar} ancho={900} clase="alto"
      pie={texto !== null && dif.length > 0 && <><span className="nota">Lo verde es lo que recuperas.</span><span className="hueco-flex" /><button type="button" className="principal" onClick={() => {
        mesa.reemplazar(texto);
        cerrar();
        avisar('Versión recuperada.', { titulo: 'Deshacer', hacer: mesa.deshacer });
      }}>Volver a esta</button></>}>
      {fallo ? <p>{fallo}</p> : !vs ? <p>Buscando…</p> : !vs.length ? <p>Es nueva: todavía no se ha publicado ninguna versión.</p> : (
        <div className="historial">
          <ul>{vs.map((v) => <li key={v.version}><button type="button" aria-current={v === cual || undefined} onClick={() => setCual(v)}><span className="tit">{fecha(v.fecha)}<small>{v.asunto}</small></span></button></li>)}</ul>
          <pre className="dif">{texto === null ? 'Abriendo…' : dif.length ? dif.map((l, i) => <div key={i} className={l.tipo}>{l.tipo === 'corte' ? '…' : l.texto || ' '}</div>) : 'Es igual que la de ahora.'}</pre>
        </div>
      )}
    </Dialogo>
  );
}
