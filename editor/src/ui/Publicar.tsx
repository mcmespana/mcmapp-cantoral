/** Lo que hay sin publicar: qué cambia, quitar lo que no, y publicarlo. */
import { ChevronRight, CloudUpload, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { almacen, type Pendiente, useAlmacen } from '../almacen';
import { leerDatos } from '../motor/cancion';
import { diferencias } from '../motor/diferencias';
import { leerPack } from '../motor/repertorios';
import { abrirCancion, avisar, avisarFallo, deshacer } from '../navegar';
import { Dialogo } from './piezas';

const nombre = (p: Pendiente) => {
  if (p.path.endsWith('.cho')) return leerDatos(p.despues ?? p.antes ?? '').title?.[0] ?? p.path.split('/').pop() ?? '';
  if (p.path.startsWith('packs/')) {
    if (p.path === 'packs/eventos.json') return 'Eventos y ediciones';
    try {
      return `Repertorio «${JSON.parse(p.despues ?? p.antes ?? '{}').title}»`;
    } catch {
      return p.path;
    }
  }
  return { 'songs/tags.json': 'Catálogo de etiquetas', 'songs/indice.json': 'Categorías', 'scripts/admin/import-ignored.json': 'Archivadas al traer' }[p.path] ?? p.path;
};
const sitio = (path: string) => {
  const m = /^songs\/([A-Z](?:\+\d+)?)\.[^/]*\/(\d+)?/.exec(path);
  return m ? `${m[1]}${m[2] ? ` ${Number(m[2])}` : ''}` : '';
};
const QUE: Record<Pendiente['tipo'], string> = { nueva: 'Nueva', borrada: 'Se borra', cambiada: 'Cambia', movida: 'Cambia de sitio' };

/** Un repertorio se lee como lista de canciones, no como archivo. */
function leible(path: string, texto: string | null): string {
  const pack = texto && /^packs\/(.+)\.json$/.exec(path);
  if (!pack || pack[1] === 'eventos') return texto ?? '';
  const r = leerPack(pack[1], texto);
  return [
    `Nombre: ${r.title}`, r.date && `Día: ${r.date}`, r.start && `Empieza: ${r.start}`, r.place && `Sitio: ${r.place}`, `Duración: ${r.targetMinutes} min`, r.notes && `Notas: ${r.notes}`,
    ...r.items.map((i) => i.tipo === 'pausa' ? `${i.title || 'Pausa'}, ${i.minutes} min` : [i.title, i.off && 'no se canta', i.key, i.capo !== undefined && `cejilla ${i.capo}`, i.duration, i.notes].filter(Boolean).join(', ')),
  ].filter(Boolean).join('\n');
}

function resumen(ps: Pendiente[]): string {
  const canciones = ps.filter((p) => p.path.endsWith('.cho'));
  if (canciones.length === 1 && ps.length === 1) return `${QUE[canciones[0].tipo]}: ${nombre(canciones[0])}`;
  const n = (t: Pendiente['tipo'][]) => canciones.filter((p) => t.includes(p.tipo)).length;
  const packs = ps.filter((p) => p.path.startsWith('packs/')).length;
  const partes = [
    [n(['nueva']), 'nuevas'], [n(['cambiada']), 'cambiadas'], [n(['movida']), 'recolocadas'], [n(['borrada']), 'borradas'],
  ].filter(([k]) => k).map(([k, t]) => `${k} ${t}`);
  return [partes.length ? `Canciones: ${partes.join(', ')}` : '', packs ? 'repertorios' : '', ps.some((p) => p.path === 'songs/tags.json') ? 'etiquetas' : ''].filter(Boolean).join('; ') || 'Cambios del editor';
}

function Cambio({ p, cerrar }: { p: Pendiente; cerrar: () => void }) {
  const [ver, setVer] = useState(false);
  const dif = useMemo(() => (ver ? diferencias(leible(p.path, p.antes), leible(p.path, p.despues)) : []), [ver, p]);
  const soloSitio = p.de && p.antes === p.despues;
  return (
    <li className={p.choque ? 'choque' : ''}>
      <div className="cambio">
        <button type="button" className="cambio-abre" aria-expanded={ver} disabled={!!soloSitio} onClick={() => setVer(!ver)}>
          <ChevronRight size={17} className={ver ? 'gira' : ''} style={soloSitio ? { visibility: 'hidden' } : undefined} />
          <span className="tit">{nombre(p)}<small>{p.choque ? 'También ha cambiado en el cantoral: mira qué te quedas' : p.de ? `De ${sitio(p.de)} a ${sitio(p.path)}` : `${QUE[p.tipo]}${sitio(p.path) ? ` en ${sitio(p.path)}` : ''}`}</small></span>
        </button>
        {p.path.endsWith('.cho') && p.despues !== null && <button type="button" onClick={() => { cerrar(); abrirCancion(p.path); }}>Abrir</button>}
        <button type="button" className="icono" aria-label={`Quitar el cambio de ${nombre(p)}`} title="Dejarla como está publicada" onClick={() => {
          if (almacen.descartar(p)) avisar(`${nombre(p)}: como está publicada`, { titulo: 'Deshacer', hacer: deshacer });
          else avisar('Su sitio de antes lo tiene ahora otra canción. Quita antes el cambio de esa.', undefined, true);
        }}><Undo2 size={17} /></button>
      </div>
      {ver && <pre className="dif">{dif.map((l, i) => <div key={i} className={l.tipo}>{l.tipo === 'corte' ? '…' : l.texto || ' '}</div>)}</pre>}
    </li>
  );
}

export function Publicar({ cerrar }: { cerrar: () => void }) {
  const a = useAlmacen();
  const ps = a.pendientes();
  const [mensaje, setMensaje] = useState('');
  const [yendo, setYendo] = useState(false);
  // Un intercambio de números son muchas líneas iguales: lo que solo cambia de sitio va aparte.
  const mueven = ps.filter((p) => p.de && p.antes === p.despues);
  const resto = ps.filter((p) => !mueven.includes(p));
  const propuesto = resumen(ps);
  const publicar = async () => {
    setYendo(true);
    try {
      const r = await a.publicar(mensaje.trim() || propuesto);
      cerrar();
      avisar(r.aviso ?? (r.subido ? 'Publicado. En unos minutos lo tiene todo el mundo.' : 'Guardado.'), undefined, !!r.aviso);
    } catch (e) {
      avisarFallo(e);
    }
    setYendo(false);
  };
  return (
    <Dialogo titulo={ps.length ? `${ps.length} ${ps.length === 1 ? 'cambio' : 'cambios'} sin publicar` : 'Todo publicado'} cerrar={cerrar} ancho={680}
      pie={ps.length > 0 && (
        <>
          <button type="button" onClick={() => { a.descartarTodo(); avisar('Todo como está publicado.', { titulo: 'Deshacer', hacer: deshacer }); }}>Quitar todos</button>
          <span className="hueco-flex" />
          {a.modo === 'prueba'
            ? <p className="nota">En la prueba no se publica. Los cambios se quedan en este navegador.</p>
            : <button type="button" className="principal" disabled={yendo} onClick={publicar}><CloudUpload size={18} />{yendo ? 'Publicando…' : 'Publicar'}</button>}
        </>
      )}>
      {ps.length === 0 ? <p>No tienes nada pendiente.</p> : (
        <>
          <ul className="cambios">{resto.map((p) => <Cambio key={`${p.tipo}${p.path}`} p={p} cerrar={cerrar} />)}</ul>
          {mueven.length > 0 && (
            <details className="mueven" open={resto.length === 0 && mueven.length < 12}>
              <summary>{mueven.length === 1 ? 'Una solo cambia de sitio' : `${mueven.length} solo cambian de sitio`}</summary>
              <ul className="cambios">{mueven.map((p) => <Cambio key={`${p.tipo}${p.path}`} p={p} cerrar={cerrar} />)}</ul>
            </details>
          )}
          {a.modo === 'servidor' && <label className="campo"><span>Qué has hecho</span><input value={mensaje} placeholder={propuesto} onChange={(e) => setMensaje(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !yendo && publicar()} /></label>}
        </>
      )}
    </Dialogo>
  );
}
