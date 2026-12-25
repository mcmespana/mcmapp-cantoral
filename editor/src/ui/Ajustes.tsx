/** Lo que se toca de higos a brevas: la IA, las copias, el repositorio. */
import { Download, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { cargarFuentes, ignoradas, useFuentes } from '../fuentes';
import type { Notacion } from '../motor/acordes';
import { avisar, avisarFallo, enlace, useAjuste } from '../navegar';
import { archivar } from './Importar';
import { mandaAqui, useSesion } from '../sesion';
import { cuantas, Pestanas } from './piezas';
import { MiCuenta, Usuarios } from './Usuarios';

interface Ia {
  enabled: boolean;
  missing: string;
  model: string;
  effort: string;
  auto: boolean;
  efforts: string[];
  /** De dónde sale la clave y en qué acaba. */
  key?: { where: '' | 'server' | 'settings'; end: string };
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
  const { modo, cat, nube } = useAlmacen();
  const sesion = useSesion();
  useFuentes();
  const [notacion, setNotacion] = useAjuste<Notacion>('notacion', 'ES');
  const [oscuro, setOscuro] = useAjuste('oscuro', false);
  const servidor = modo === 'servidor' && !nube;
  const propone = sesion.yo?.rol === 'colaborador';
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
        <MiCuenta />
        <section>
          <h2>Cómo se ve</h2>
          <div className="ajuste"><span>Acordes</span><Pestanas nombre="Acordes" valor={notacion} cambiar={setNotacion} opciones={[['ES', 'Do Re Mi'], ['EN', 'C D E']]} /></div>
          <div className="ajuste"><span>Tema</span><Pestanas nombre="Tema" valor={oscuro ? 'o' : 'c'} cambiar={(v) => setOscuro(v === 'o')} opciones={[['c', 'Claro'], ['o', 'Oscuro']]} /></div>
        </section>
        {mandaAqui(sesion) && <Usuarios />}
        {!propone && <AjustesIa manda={mandaAqui(sesion)} prueba={sesion.prueba} />}
        {nube && !propone && <BaseDeDatos />}
        {servidor && !propone && <Repositorio />}
        <section>
          <h2>Copias</h2>
          <div className="ajuste"><span>Todo el cantoral en un archivo, con lo que no hayas publicado</span><button type="button" onClick={bajarTodo}><Download size={17} />Descargar</button></div>
          {servidor && !propone && <CopiasViejas />}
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
            {[['Ctrl K o /', 'Ir a cualquier canción o sitio'], ['Ctrl Z', 'Deshacer, lo que sea'], ['Ctrl S', 'Publicar'], ['Alt RePág y AvPág', 'Canción anterior y siguiente'], ['Mayús y clic', 'Elegir varias seguidas'], ['Alt ↑ ↓', 'Subir o bajar un verso, o una canción en un repertorio'], ['Alt ← →', 'Mover un acorde de sílaba (con Mayús, de letra)'], ['1 a 9', 'Poner en la sílaba ese acorde de los de abajo'], ['Ctrl D', 'Duplicar los versos marcados'], ['Ctrl Intro', 'Línea en blanco debajo'], ['Ctrl C y Ctrl V', 'Copiar y pegar versos, también de otra web']].map(([t, q]) => <div key={t}><dt>{t}</dt><dd>{q}</dd></div>)}
          </dl>
        </section>
        <section>
          <h2>Qué pasa al publicar</h2>
          <p>{propone ? 'Tus cambios se quedan en este navegador hasta que pulsas Proponer. Alguien los mira, y si están bien los publica con tu nombre.'
            : `Tus cambios se quedan en este navegador hasta que pulsas Publicar. ${nube ? 'Entonces los ve todo el que esté en el editor, y en unos minutos los tienen las apps.' : 'Entonces se guardan en GitHub, y en un par de minutos las apps bajan el cantoral nuevo solas.'}`}</p>
          <p>Podéis editar varios a la vez. Lo que publique otra persona te llega solo y se junta con lo tuyo; si habéis cambiado lo mismo, se te pregunta.</p>
          {servidor && !propone && <p><a href="/">Abrir el gestor de antes</a></p>}
          {modo === 'prueba' && <p>Esto es una prueba: puedes tocarlo todo, pero no se publica nada. <a href={enlace('canciones')}>Volver a las canciones</a></p>}
        </section>
      </div>
    </div>
  );
}

function AjustesIa({ manda, prueba }: { manda: boolean; prueba: boolean }) {
  const [ia, setIa] = useState<Ia | null>(null);
  const [modelos, setModelos] = useState<{ id: string; name: string; structured: boolean; efforts: string[] }[]>([]);
  const [clave, setClave] = useState('');
  const [estado, setEstado] = useState<{ bien: boolean; texto: string } | null>(null);
  const llega = (r: Ia) => {
    setIa(r);
    almacen.ia = r.enabled;
  };
  /** Pedir los modelos no gasta nada, y dice si la clave vale. */
  const comprobar = (deVerdad: boolean) => pedir<{ models: typeof modelos }>(`/api/ai/models${deVerdad ? '?force=1' : ''}`).then((m) => {
    setModelos(m.models.filter((x) => x.structured));
    if (deVerdad) setEstado({ bien: true, texto: 'Funciona.' });
  }, (e: Error) => setEstado({ bien: false, texto: e.message }));
  useEffect(() => {
    pedir<Ia>('/api/ai/status').then((r) => {
      llega(r);
      if (r.enabled && !prueba) void comprobar(false);
    }, () => {});
  }, []);
  const pon = (x: Partial<Pick<Ia, 'model' | 'effort' | 'auto'>> & { key?: string }) => {
    if (prueba) return Promise.resolve(avisar('En la prueba esto se ve, pero no se guarda.'));
    return pedir<Ia>('/api/ai/settings', x).then((r) => {
      llega(r);
      if (x.key === undefined) return;
      setClave('');
      setEstado(null);
      setModelos([]);
      if (r.enabled) return comprobar(true);
    }, avisarFallo);
  };
  if (!ia) return null;
  const esfuerzos = modelos.find((m) => m.id === ia.model)?.efforts;
  return (
    <section>
      <h2>Inteligencia artificial</h2>
      <p>Lee canciones de una foto o de un PDF, y repasa acordes, estribillos y erratas. Siempre te enseña los cambios antes. Cada uso se paga en la cuenta de Claude de la clave.</p>
      {ia.missing === 'package' && <p className="aviso-malo">La clave está, pero al servidor le falta un paquete: hay que rehacer la imagen del contenedor.</p>}
      {manda && (
        <form className="ajuste" onSubmit={(e) => { e.preventDefault(); void pon({ key: clave.trim() }); }}>
          <label htmlFor="clave-ia">Clave de Claude<small className="debajo">{ia.key?.end ? `Puesta${ia.key.where === 'server' ? ' en el servidor' : ''}, acaba en ${ia.key.end}` : <>Se saca de la <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">consola de Claude</a>. Ponle allí un tope de gasto al mes.</>}</small></label>
          <span className="botones"><input id="clave-ia" type="password" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} placeholder={ia.key?.end ? 'Cambiarla' : 'sk-ant-…'} />
            {clave.trim() ? <button type="submit" className="principal">Guardar</button> : ia.key?.where === 'settings' ? <button type="button" onClick={() => void pon({ key: '' })}>Quitar</button> : null}</span>
        </form>
      )}
      {!manda && !ia.enabled && <p>Todavía no está puesta. La pone quien administra.</p>}
      {(ia.enabled || prueba) && (
        <>
          <div className="ajuste"><label htmlFor="modelo-ia">Modelo</label><select id="modelo-ia" value={ia.model} onChange={(e) => void pon({ model: e.target.value })}>{!modelos.some((m) => m.id === ia.model) && <option value={ia.model}>{ia.model}</option>}{modelos.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
          <div className="ajuste"><label htmlFor="esfuerzo-ia">Cuánto se lo piensa<small className="debajo">Más a fondo acierta más, tarda más y cuesta más.</small></label><select id="esfuerzo-ia" value={ia.effort} onChange={(e) => void pon({ effort: e.target.value })}>{ia.efforts.filter((x) => !esfuerzos?.length || esfuerzos.includes(x) || x === ia.effort).map((x) => <option key={x} value={x}>{ESFUERZO[x] ?? x}</option>)}</select></div>
          <label className="ajuste"><span>Corregir sola lo que pegues en Añadir</span><input type="checkbox" checked={ia.auto} onChange={(e) => void pon({ auto: e.target.checked })} /></label>
          {!prueba && <div className="ajuste"><span role="status">{estado ? <span className={estado.bien ? 'dice-bien' : 'dice-mal'}>{estado.texto}</span> : 'Comprobar que la clave funciona, sin gastar'}</span><button type="button" onClick={() => { setEstado(null); void comprobar(true); }}>Comprobar</button></div>}
        </>
      )}
    </section>
  );
}

function BaseDeDatos() {
  const [b, setB] = useState<{ pendientes: number; puente: { cuando?: number } } | null>(null);
  useEffect(() => { pedir<{ pendientes: number; puente: { cuando?: number } }>('/api/editor/base').then(setB, () => {}); }, []);
  const hace = b?.puente.cuando ? Math.round((Date.now() / 1000 - b.puente.cuando) / 60) : null;
  return (
    <section>
      <h2>De camino a las apps</h2>
      <div className="ajuste"><span>{!b ? 'Mirando…' : b.pendientes ? `${cuantas(b.pendientes, 'archivo publicado que todavía no ha llegado', 'archivos publicados que todavía no han llegado')} a las apps` : 'Las apps tienen todo lo publicado'}
        {hace !== null && <small className="debajo">{hace < 2 ? 'Comprobado ahora mismo' : hace < 90 ? `Comprobado hace ${hace} minutos` : `Sin comprobar desde hace ${Math.round(hace / 60)} horas`}. Se mira solo cada pocos minutos.</small>}</span>
        <a className="boton" href="https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/editor.yml" target="_blank" rel="noreferrer">Ver en GitHub</a></div>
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
