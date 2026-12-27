/** Los ajustes, cada cosa en su sitio: `#/ajustes/<parte>`. */
import { Archive, ArrowLeft, Download, KeyRound, Keyboard, type LucideIcon, MonitorDown, Palette, Smartphone, Sparkles, Trash2, UserRound, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { ignoradas, useFuentes } from '../fuentes';
import type { Notacion } from '../motor/acordes';
import { tinte } from '../colores';
import { hayCoros } from '../coros';
import { avisar, avisarFallo, enlace, ir, type Tema, useAjuste, useAncho } from '../navegar';
import { SECCIONES } from '../secciones';
import { archivar } from './Importar';
import { mandaAqui, useSesion } from '../sesion';
import { AppCantoral } from './AppCantoral';
import { Aplicacion } from './Instalada';
import { Cabecera, cuantas, Pestanas } from './piezas';
import { ClaveClaude, FilaClave, type Ia, Sistema } from './Sistema';
import { MiCuenta, Usuarios } from './Usuarios';

interface Copias {
  sessions: { id: string; files?: number; file_count?: number; size_bytes: number }[];
  total_size_bytes: number;
}
const mb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const ESFUERZO: Record<string, string> = { low: 'Rápido', medium: 'Normal', high: 'A fondo', xhigh: 'Muy a fondo', max: 'Todo lo que pueda' };

type Parte = 'cuenta' | 'aspecto' | 'aplicacion' | 'gente' | 'app' | 'ia' | 'sistema' | 'publicaciones' | 'copias' | 'atajos';
const PARTES: Record<Parte, { nombre: string; de: string; Icono: LucideIcon }> = {
  cuenta: { nombre: 'Tu cuenta', de: 'Contraseña y salir', Icono: UserRound },
  aspecto: { nombre: 'Aspecto', de: 'Tema, acordes y tamaño', Icono: Palette },
  aplicacion: { nombre: 'Aplicación', de: 'Instalar y sin conexión', Icono: MonitorDown },
  gente: { nombre: 'Quién entra', de: 'Usuarios y permisos', Icono: Users },
  app: { nombre: 'App MCM Cantoral', de: 'Navidad, tiendas y contraseñas', Icono: Smartphone },
  ia: { nombre: 'Inteligencia artificial', de: 'Modelo y clave de Claude', Icono: Sparkles },
  sistema: { nombre: 'Configuración del sistema', de: 'Google, GitHub, correo y claves', Icono: KeyRound },
  publicaciones: { nombre: 'Publicaciones', de: 'Por dónde va lo publicado', Icono: SECCIONES.publicaciones.Icono },
  copias: { nombre: 'Copias', de: 'Descargar y recuperar', Icono: Archive },
  atajos: { nombre: 'Atajos', de: 'Para ir más rápido', Icono: Keyboard },
};

/** Las partes que ya no están, y dónde ha quedado lo suyo. */
const ANTES: Record<string, [string, string]> = { publicar: ['publicaciones', ''], publicaciones: ['publicaciones', ''], correo: ['ajustes', 'sistema/correo'], grabaciones: ['ajustes', 'sistema/youtube'] };

/** A la izquierda, de qué va cada parte; en el móvil, primero la lista y luego la parte. */
export function Ajustes({ parte: pedido }: { parte: string }) {
  const [parte, dentro = ''] = pedido.split('/');
  useEffect(() => { const a = ANTES[parte]; if (a) ir(a[0], a[1], true); }, [parte]);
  const sesion = useSesion();
  const movil = useAncho() < 760;
  const propone = sesion.yo?.rol === 'colaborador';
  const manda = mandaAqui(sesion);
  const hay = (Object.keys(PARTES) as Parte[]).filter((k) => (k === 'gente' || k === 'sistema' ? manda : k === 'app' ? manda && hayCoros(sesion) : k === 'ia' || k === 'publicaciones' ? !propone : k === 'cuenta' ? !!sesion.yo || sesion.prueba : k !== 'atajos' || !movil));
  const pedida = hay.find((k) => k === parte && k !== 'publicaciones');
  const cual = pedida ?? (movil ? undefined : hay[0]);
  return (
    <div className="pagina">
      <Cabecera seccion="ajustes" antes={movil && cual && <a className="boton icono" href={enlace('ajustes')} aria-label="Todos los ajustes"><ArrowLeft size={20} /></a>} />
      <div className="con-indice">
        {(!movil || !cual) && (
          <nav className="indice tinte" style={tinte(SECCIONES.ajustes.color)} aria-label="Ajustes">
            {hay.map((k) => { const { nombre, de, Icono } = PARTES[k]; return <a key={k} href={k === 'publicaciones' ? enlace(k) : enlace('ajustes', k)} aria-current={k === cual ? 'page' : undefined}><Icono size={20} /><span>{nombre}<small>{de}</small></span></a>; })}
          </nav>
        )}
        {cual && (
          <div className="rollo ajustes" key={cual}>
            {cual === 'cuenta' ? <MiCuenta /> : cual === 'aspecto' ? <Aspecto /> : cual === 'aplicacion' ? <Aplicacion /> : cual === 'gente' ? <Usuarios /> : cual === 'app' ? <AppCantoral /> : cual === 'ia' ? <AjustesIa manda={manda} prueba={sesion.prueba} abierta={dentro === 'clave'} />
              : cual === 'sistema' ? <Sistema abierta={dentro} /> : cual === 'copias' ? <LasCopias propone={propone} /> : <Atajos />}
          </div>
        )}
      </div>
    </div>
  );
}

function Aspecto() {
  const [notacion, setNotacion] = useAjuste<Notacion>('notacion', 'ES');
  const [tema, setTema] = useAjuste<Tema>('tema', 'aparato');
  const [letra, setLetra] = useAjuste<'normal' | 'grande'>('letra', 'normal');
  const [junta, setJunta] = useAjuste('junta', false);
  const [oir, setOir] = useAjuste('oir-acordes', true);
  const [melodia, setMelodia] = useAjuste('melodia', true);
  return (
    <section>
      <h2>Aspecto</h2>
      <p>Solo cambia en este navegador.</p>
      <div className="ajuste"><span>Tema</span><Pestanas nombre="Tema" valor={tema} cambiar={setTema} opciones={[['aparato', 'Como el aparato'], ['claro', 'Claro'], ['oscuro', 'Oscuro']]} /></div>
      <div className="ajuste"><span>Acordes</span><Pestanas nombre="Acordes" valor={notacion} cambiar={setNotacion} opciones={[['ES', 'Do Re Mi'], ['EN', 'C D E']]} /></div>
      <div className="ajuste"><span>Letra de la canción</span><Pestanas nombre="Letra de la canción" valor={letra} cambiar={setLetra} opciones={[['normal', 'Normal'], ['grande', 'Grande']]} /></div>
      <label className="ajuste"><span>Líneas más juntas<small className="debajo">Para ver más canción de una vez al editar.</small></span><input type="checkbox" checked={junta} onChange={(e) => setJunta(e.target.checked)} /></label>
      <label className="ajuste"><span>Que suenen los acordes al ponerlos<small className="debajo">Mientras corriges con la grabación.</small></span><input type="checkbox" checked={oir} onChange={(e) => setOir(e.target.checked)} /></label>
      <label className="ajuste"><span>Melodía al entrar<small className="debajo">La del xilófono, después de la contraseña.</small></span><input type="checkbox" checked={melodia} onChange={(e) => setMelodia(e.target.checked)} /></label>
    </section>
  );
}

function LasCopias({ propone }: { propone: boolean }) {
  const { modo, cat, nube } = useAlmacen();
  useFuentes();
  const fuera = Object.entries(ignoradas());
  const bajarTodo = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.fromEntries(cat.archivos), null, 1)], { type: 'application/json' }));
    a.download = `cantoral-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <>
      <section>
        <h2>Copias</h2>
        <div className="ajuste"><span>Todo el cantoral en un archivo<small className="debajo">Con lo que no hayas publicado.</small></span><button type="button" onClick={bajarTodo}><Download size={17} />Descargar</button></div>
        {modo === 'servidor' && !nube && !propone && <CopiasViejas />}
      </section>
      {fuera.length > 0 && (
        <section>
          <h2>Canciones que no quisiste</h2>
          <ul>{fuera.map(([k, v]) => <li key={k} className="ajuste"><span>{v.title || k}</span><button type="button" onClick={() => archivar([{ clave: k, titulo: v.title || k }], false)}>Volver a ponerla</button></li>)}</ul>
        </section>
      )}
    </>
  );
}

const Atajos = () => (
  <section>
    <h2>Atajos</h2>
    <dl className="atajos">
      {[['Ctrl K o /', 'Ir a cualquier canción o sitio'], ['Ctrl Z', 'Deshacer, lo que sea'], ['Ctrl S', 'Publicar'], ['Alt RePág y AvPág', 'Canción anterior y siguiente'], ['Mayús y clic', 'Elegir varias seguidas'], ['Alt ↑ ↓', 'Subir o bajar un verso, o una canción en un repertorio'], ['Alt ← →', 'Mover un acorde de sílaba (con Mayús, de letra), o todos los de lo marcado'], ['1 a 9', 'Poner en la sílaba ese acorde de los de abajo'], ['Ctrl D', 'Duplicar los versos marcados'], ['Ctrl Intro', 'Línea en blanco debajo'], ['Ctrl C, X y V', 'Copiar, cortar y pegar versos, secciones o un acorde, también de otra web'], ['Mayús ↑ ↓', 'Marcar versos (Ctrl A, todos)'], ['Mayús Intro', 'Escribiendo la letra, partir el verso'], ['Retroceso al principio', 'Escribiendo la letra, juntarlo con el de arriba']].map(([t, q]) => <div key={t}><dt>{t}</dt><dd>{q}</dd></div>)}
    </dl>
  </section>
);

interface Modelo { id: string; line: string; name: string; structured: boolean; efforts: string[] }
/** Los que se siguen solos: siempre el último que haya. */
const SIGUE: Record<string, string> = { sonnet: 'Sonnet, el último', opus: 'Opus, el último' };

function AjustesIa({ manda, prueba, abierta }: { manda: boolean; prueba: boolean; abierta: boolean }) {
  const [ia, setIa] = useState<Ia | null>(null);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [estado, setEstado] = useState<{ bien: boolean; texto: string } | null>(null);
  /** Pedir los modelos no gasta nada, y dice si la clave vale. */
  const comprobar = (deVerdad: boolean) => pedir<{ models: Modelo[] }>(`/api/ai/models${deVerdad ? '?force=1' : ''}`).then((m) => {
    setModelos(m.models.filter((x) => x.structured));
    if (deVerdad) setEstado({ bien: true, texto: 'Funciona.' });
  }, (e: Error) => setEstado({ bien: false, texto: e.message }));
  const llega = (r: Ia) => {
    setIa(r);
    setEstado(null);
    almacen.ia = r.enabled;
    if (r.enabled && !prueba) void comprobar(false);
  };
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { pedir<Ia>('/api/ai/status').then(llega, avisarFallo); }, []);
  const pon = (x: Partial<Pick<Ia, 'model' | 'effort' | 'auto'>>) => {
    if (prueba) return avisar('En la prueba esto se ve, pero no se guarda.');
    pedir<Ia>('/api/ai/settings', x).then(setIa, avisarFallo);
  };
  if (!ia) return null;
  const cerrar = () => ir('ajustes', 'ia', true);
  // Vienen de más nuevo a más viejo.
  const ahora = modelos.find((m) => (SIGUE[ia.model] ? m.line === ia.model : m.id === ia.model));
  return (
    <section>
      <h2>Inteligencia artificial</h2>
      <p>Lee canciones de una foto o un PDF, y repasa acordes, estribillos y erratas. Siempre te enseña los cambios.</p>
      {ia.missing === 'package' && <p className="aviso-malo">La clave está, pero al servidor le falta un paquete: hay que rehacer la imagen del contenedor.</p>}
      {manda && <ul><FilaClave cual="claude" puesta={ia.key?.end ? `Acaba en ${ia.key.end}` : ''} abre={enlace('ajustes', 'ia/clave')} /></ul>}
      {manda && abierta && <ClaveClaude ia={ia} prueba={prueba} cerrar={cerrar} hecho={(r) => { llega(r); cerrar(); }} />}
      {!manda && !ia.enabled && <p>Todavía no está puesta. La pone quien administra.</p>}
      {(ia.enabled || prueba) && (
        <>
          <div className="ajuste"><label htmlFor="modelo-ia">Modelo<small className="debajo">{SIGUE[ia.model] && ahora ? `Ahora, ${ahora.name}. ` : ''}Opus es más fuerte y cuesta el doble.</small></label>
            <select id="modelo-ia" value={ia.model} onChange={(e) => pon({ model: e.target.value })}>
              {Object.entries(SIGUE).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              {!SIGUE[ia.model] && !modelos.some((m) => m.id === ia.model) && <option value={ia.model}>{ia.model}</option>}
              {modelos.map((m) => <option key={m.id} value={m.id}>{m.name}, fijo</option>)}
            </select></div>
          <div className="ajuste"><label htmlFor="esfuerzo-ia">Cuánto se lo piensa</label><select id="esfuerzo-ia" value={ia.effort} onChange={(e) => pon({ effort: e.target.value })}>{ia.efforts.filter((x) => !ahora?.efforts.length || ahora.efforts.includes(x) || x === ia.effort).map((x) => <option key={x} value={x}>{ESFUERZO[x] ?? x}</option>)}</select></div>
          <label className="ajuste"><span>Corregir sola lo que pegues en Añadir</span><input type="checkbox" checked={ia.auto} onChange={(e) => pon({ auto: e.target.checked })} /></label>
          {!prueba && <div className="ajuste"><span role="status">{estado ? <span className={estado.bien ? 'dice-bien' : 'dice-mal'}>{estado.texto}</span> : 'Comprobar que funciona, sin gastar'}</span><button type="button" onClick={() => { setEstado(null); void comprobar(true); }}>Comprobar</button></div>}
        </>
      )}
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
