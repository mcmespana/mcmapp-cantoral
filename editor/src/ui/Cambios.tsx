/** Un cambio de un archivo, contado para una persona: qué es, dónde está y qué líneas tocan. */
import { ChevronRight } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { leerDatos } from '../motor/cancion';
import { diferencias } from '../motor/diferencias';
import type { Cambio } from '../motor/juntar';
import { leerPack } from '../motor/repertorios';

export const nombreDe = (p: Cambio) => {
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
export type Tipo = 'nueva' | 'borrada' | 'cambiada' | 'movida';
export const tipoDe = (p: Cambio): Tipo => (p.de ? 'movida' : p.antes === null ? 'nueva' : p.despues === null ? 'borrada' : 'cambiada');
export const QUE: Record<Tipo, string> = { nueva: 'Nueva', borrada: 'Se borra', cambiada: 'Cambia', movida: 'Cambia de sitio' };
const donde = (p: Cambio) => (p.de ? `De ${sitio(p.de)} a ${sitio(p.path)}` : `${QUE[tipoDe(p)]}${sitio(p.path) ? ` en ${sitio(p.path)}` : ''}`);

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

/** `quien` va detrás de lo que cambia; `antes`, delante de todo. */
export function LineaCambio({ p, nota, quien, malo, abierto = false, antes, botones, children }: { p: Cambio; nota?: string; quien?: string; malo?: boolean; abierto?: boolean; antes?: ReactNode; botones?: ReactNode; children?: ReactNode }) {
  const [ver, setVer] = useState(abierto);
  const dif = useMemo(() => (ver ? diferencias(leible(p.path, p.antes), leible(p.path, p.despues)) : []), [ver, p]);
  const soloSitio = !!p.de && p.antes === p.despues;
  return (
    <li className={malo ? 'choque' : ''}>
      <div className="cambio">
        {antes}
        <button type="button" className="cambio-abre" aria-expanded={ver} disabled={soloSitio} onClick={() => setVer(!ver)}>
          <ChevronRight size={17} className={ver ? 'gira' : ''} style={soloSitio ? { visibility: 'hidden' } : undefined} />
          <span className="tit">{nombreDe(p)}<small>{nota ?? donde(p)}{quien && `. ${quien}`}</small></span>
        </button>
        {botones}
      </div>
      {children}
      {ver && <pre className="dif">{dif.map((l, i) => <div key={i} className={l.tipo}>{l.tipo === 'corte' ? '…' : l.texto || ' '}</div>)}</pre>}
    </li>
  );
}
