/** Lo que se toca de higos a brevas: la IA, las copias, el repositorio. */
import { Download, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { cargarFuentes, ignoradas, useFuentes } from '../fuentes';
import type { Notacion } from '../motor/acordes';
import { avisar, avisarFallo, enlace, useAjuste } from '../navegar';
import { archivar } from './Importar';
import { cuantas, Pestanas } from './piezas';

interface Ia {
  enabled: boolean;
  missing: string;
  model: string;
  effort: string;
  auto: boolean;
  efforts: string[];
}
interface Copias {
  sessions: { id: string; files?: number; file_count?: number; size_bytes: number }[];
  total_size_bytes: number;
}
interface Git {
  ok: boolean;
  branch?: string;
  ahead?: number;
  behind?: number;
  changed_count?: number;
  changed_files?: { path?: string; status?: string }[] | string[];
}
const mb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const ESFUERZO: Record<string, string> = { low: 'Rápido', medium: 'Normal', high: 'A fondo', xhigh: 'Muy a fondo', max: 'Todo lo que pueda' };

export function Ajustes() {
  const { modo, cat } = useAlmacen();
  useFuentes();
  const [notacion, setNotacion] = useAjuste<Notacion>('notacion', 'ES');
  const [oscuro, setOscuro] = useAjuste('oscuro', false);
  const servidor = modo === 'servidor';
  const fuera = Object.entries(ignoradas());
  const bajarTodo = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.fromEntries(cat.archivos), null, 1)], { type: 'application/json' }));
    a.download = `cantoral-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="pagina">
      <header className="barra"><h1>Ajustes</h1></header>
      <div className="rollo con-margen ajustes">
        <section>
          <h2>Cómo se ve</h2>
          <div className="ajuste"><span>Acordes</span><Pestanas nombre="Acordes" valor={notacion} cambiar={setNotacion} opciones={[['ES', 'Do Re Mi'], ['EN', 'C D E']]} /></div>
          <div className="ajuste"><span>Tema</span><Pestanas nombre="Tema" valor={oscuro ? 'o' : 'c'} cambiar={(v) => setOscuro(v === 'o')} opciones={[['c', 'Claro'], ['o', 'Oscuro']]} /></div>
        </section>
        {servidor && <AjustesIa />}
        {servidor && <Repositorio />}
        <section>
          <h2>Copias</h2>
          <div className="ajuste"><span>Todo el cantoral en un archivo, con lo que no hayas publicado</span><button type="button" onClick={bajarTodo}><Download size={17} />Descargar</button></div>
          {servidor && <CopiasViejas />}
        </section>
        {fuera.length > 0 && (
          <section>
            <h2>Canciones que no quisiste</h2>
            <ul>{fuera.map(([k, v]) => <li key={k} className="ajuste"><span>{v.title || k}</span><button type="button" onClick={() => archivar([{ clave: k, titulo: v.title || k }], false)}>Volver a ponerla</button></li>)}</ul>
          </section>
        )}
        <section>
          <h2>Atajos</h2>
          <dl className="atajos">
            {[['Ctrl K o /', 'Ir a cualquier canción o sitio'], ['Ctrl Z', 'Deshacer, lo que sea'], ['Ctrl S', 'Publicar'], ['Alt RePág y AvPág', 'Canción anterior y siguiente'], ['Mayús y clic', 'Elegir varias seguidas'], ['Alt ↑ ↓', 'Subir o bajar un verso, o una canción en un repertorio'], ['Alt ← →', 'Mover un acorde de sílaba (con Mayús, de letra)'], ['Ctrl D', 'Duplicar los versos marcados'], ['Ctrl Intro', 'Línea en blanco debajo'], ['Ctrl C y Ctrl V', 'Copiar y pegar versos, también de otra web']].map(([t, q]) => <div key={t}><dt>{t}</dt><dd>{q}</dd></div>)}
          </dl>
        </section>
        <section>
          <h2>Qué pasa al publicar</h2>
          <p>Tus cambios se quedan en este navegador hasta que pulsas Publicar. Entonces se guardan en GitHub, y en un par de minutos las apps bajan el cantoral nuevo solas.</p>
          {servidor && <p><a href="/">Abrir el gestor de antes</a></p>}
          {!servidor && <p>Esto es una prueba: puedes tocarlo todo, pero no se publica nada. <a href={enlace('canciones')}>Volver a las canciones</a></p>}
        </section>
      </div>
    </div>
  );
}

function AjustesIa() {
  const [ia, setIa] = useState<Ia | null>(null);
  const [modelos, setModelos] = useState<{ id: string; name?: string; display_name?: string }[]>([]);
  useEffect(() => {
    pedir<Ia>('/api/ai/status').then((r) => {
      setIa(r);
      if (r.enabled) pedir<{ models: typeof modelos }>('/api/ai/models').then((m) => setModelos(m.models), () => {});
    }, () => {});
  }, []);
  const pon = (x: Partial<Pick<Ia, 'model' | 'effort' | 'auto'>>) => pedir<Ia>('/api/ai/settings', x).then(setIa, avisarFallo);
  if (!ia) return null;
  return (
    <section>
      <h2>Inteligencia artificial</h2>
      {!ia.enabled ? <p>{ia.missing === 'key' ? 'Falta la clave de Claude en el servidor (ANTHROPIC_API_KEY). Con ella se leen fotos y PDF y se corrigen los acordes.' : 'Falta un paquete en el servidor: hay que rehacer la imagen del contenedor.'}</p> : (
        <>
          <label className="ajuste"><span>Modelo</span><select value={ia.model} onChange={(e) => pon({ model: e.target.value })}>{!modelos.some((m) => m.id === ia.model) && <option value={ia.model}>{ia.model}</option>}{modelos.map((m) => <option key={m.id} value={m.id}>{m.display_name ?? m.name ?? m.id}</option>)}</select></label>
          <label className="ajuste"><span>Cuánto se lo piensa</span><select value={ia.effort} onChange={(e) => pon({ effort: e.target.value })}>{ia.efforts.map((x) => <option key={x} value={x}>{ESFUERZO[x] ?? x}</option>)}</select></label>
          <label className="ajuste"><span>Corregir sola lo que pegues en Añadir</span><input type="checkbox" checked={ia.auto} onChange={(e) => pon({ auto: e.target.checked })} /></label>
        </>
      )}
    </section>
  );
}

function Repositorio() {
  const [g, setG] = useState<Git | null>(null);
  const [va, setVa] = useState('');
  const mira = () => pedir<Git>('/api/git/status?fetch=1').then(setG, () => {});
  useEffect(() => { void mira(); }, []);
  const traer = () => {
    setVa('Trayendo…');
    pedir<{ changed?: boolean; reloading?: boolean; error?: string }>('/api/git/pull', {}).then(async (r) => {
      if (r.changed) {
        await almacen.abrir();
        await cargarFuentes(true);
      }
      avisar(r.reloading ? 'Hay una versión nueva del editor: recarga en unos segundos.' : r.changed ? 'Cantoral al día.' : 'Ya estaba al día.');
      await mira();
    }).catch(avisarFallo).finally(() => setVa(''));
  };
  const json = () => {
    setVa('Generando…');
    pedir<{ ok: boolean; stderr?: string }>('/api/build-json', {}).then((r) => (r.ok ? avisar('songs.json generado.') : avisar(r.stderr?.trim().split('\n').at(-1) || 'No se ha podido generar.', undefined, true)), avisarFallo).finally(() => setVa(''));
  };
  return (
    <section>
      <h2>El servidor y GitHub</h2>
      <div className="ajuste"><span>{!g ? 'Mirando…' : !g.ok ? 'No he podido mirar GitHub.' : [g.behind ? `Le faltan ${cuantas(g.behind, 'cambio', 'cambios')} de GitHub` : g.ahead ? `${cuantas(g.ahead, 'cambio', 'cambios')} sin subir` : 'Al día con GitHub', g.changed_count ? `${cuantas(g.changed_count, 'archivo', 'archivos')} a medias en el servidor` : ''].filter(Boolean).join(', ')}{g?.branch && g.branch !== 'main' && <small> (rama {g.branch})</small>}</span><button type="button" disabled={!!va} onClick={traer}><RefreshCw size={17} />{va || 'Traer lo último'}</button></div>
      <div className="ajuste"><span>El archivo de las apps se genera solo al publicar. Aquí, a mano.</span><button type="button" disabled={!!va} onClick={json}>Generar songs.json</button></div>
    </section>
  );
}

function CopiasViejas() {
  const [c, setC] = useState<Copias | null>(null);
  const mira = () => pedir<Copias>('/api/backups').then(setC, () => {});
  useEffect(() => { void mira(); }, []);
  if (!c?.sessions.length) return null;
  return (
    <>
      <div className="ajuste"><span>El gestor de antes guardó {cuantas(c.sessions.length, 'copia', 'copias')} en el servidor ({mb(c.total_size_bytes)}). Lo publicado ya tiene su historial en cada canción.</span>
        {c.sessions.length > 5 && <button type="button" className="peligro" onClick={() => pedir<{ deleted: string[] }>('/api/backups/cleanup', { keep_last: 5 }).then((r) => { avisar(`${cuantas(r.deleted.length, 'copia borrada', 'copias borradas')}.`); void mira(); }, avisarFallo)}><Trash2 size={17} />Dejar las 5 últimas</button>}</div>
      <details><summary>Ver las copias</summary><ul>{c.sessions.map((s) => <li key={s.id} className="ajuste"><span>{s.id.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d).*/, '$3/$2/$1 a las $4:$5')} <small>{mb(s.size_bytes)}</small></span><button type="button" className="icono" aria-label="Borrar esta copia" onClick={() => pedir(`/api/backups/${s.id}`, undefined, 'DELETE').then(mira, avisarFallo)}><Trash2 size={17} /></button></li>)}</ul></details>
    </>
  );
}
