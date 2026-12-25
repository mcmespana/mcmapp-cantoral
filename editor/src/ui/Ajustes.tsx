/** Los ajustes, cada cosa en su sitio: `#/ajustes/<parte>`. */
import { Archive, ArrowLeft, CloudUpload, Download, Headphones, Keyboard, type LucideIcon, Mail, MonitorDown, Palette, RefreshCw, Sparkles, Trash2, UserRound, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { cargarFuentes, ignoradas, useFuentes } from '../fuentes';
import { cargarGrabaciones, useGrabaciones } from '../grabaciones';
import type { Notacion } from '../motor/acordes';
import { tinte } from '../colores';
import { avisar, avisarFallo, enlace, ir, type Tema, useAjuste, useAncho } from '../navegar';
import { SECCIONES } from '../secciones';
import { archivar } from './Importar';
import { mandaAqui, useSesion } from '../sesion';
import { Aplicacion } from './Instalada';
import { Cabecera, cuantas, Pestanas } from './piezas';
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

type Parte = 'cuenta' | 'aspecto' | 'aplicacion' | 'gente' | 'ia' | 'grabaciones' | 'correo' | 'publicar' | 'copias' | 'atajos';
const PARTES: Record<Parte, { nombre: string; de: string; Icono: LucideIcon }> = {
  cuenta: { nombre: 'Tu cuenta', de: 'Contraseña y salir', Icono: UserRound },
  aspecto: { nombre: 'Aspecto', de: 'Tema, acordes y tamaño', Icono: Palette },
  aplicacion: { nombre: 'Aplicación', de: 'Instalar y sin conexión', Icono: MonitorDown },
  gente: { nombre: 'Quién entra', de: 'Usuarios, permisos y Google', Icono: Users },
  ia: { nombre: 'Inteligencia artificial', de: 'Clave de Claude y modelo', Icono: Sparkles },
  grabaciones: { nombre: 'Grabaciones', de: 'Clave de YouTube', Icono: Headphones },
  correo: { nombre: 'Correo', de: 'La dirección del buzón', Icono: Mail },
  publicar: { nombre: 'Publicar', de: 'Cómo llega a las apps', Icono: CloudUpload },
  copias: { nombre: 'Copias', de: 'Descargar y recuperar', Icono: Archive },
  atajos: { nombre: 'Atajos', de: 'Para ir más rápido', Icono: Keyboard },
};

/** A la izquierda, de qué va cada parte; en el móvil, primero la lista y luego la parte. */
export function Ajustes({ parte }: { parte: string }) {
  const sesion = useSesion();
  const movil = useAncho() < 760;
  const propone = sesion.yo?.rol === 'colaborador';
  const manda = mandaAqui(sesion);
  const hay = (Object.keys(PARTES) as Parte[]).filter((k) => (k === 'gente' || k === 'correo' || k === 'grabaciones' ? manda : k === 'ia' ? !propone : k === 'cuenta' ? !!sesion.yo || sesion.prueba : k !== 'atajos' || !movil));
  const pedida = hay.find((k) => k === parte);
  const cual = pedida ?? (movil ? undefined : hay[0]);
  return (
    <div className="pagina">
      <Cabecera seccion="ajustes" antes={movil && cual && <a className="boton icono" href={enlace('ajustes')} aria-label="Todos los ajustes"><ArrowLeft size={20} /></a>} />
      <div className="con-indice">
        {(!movil || !cual) && (
          <nav className="indice tinte" style={tinte(SECCIONES.ajustes.color)} aria-label="Ajustes">
            {hay.map((k) => { const { nombre, de, Icono } = PARTES[k]; return <a key={k} href={enlace('ajustes', k)} aria-current={k === cual ? 'page' : undefined}><Icono size={20} /><span>{nombre}<small>{de}</small></span></a>; })}
          </nav>
        )}
        {cual && (
          <div className="rollo ajustes" key={cual}>
            {cual === 'cuenta' ? <MiCuenta /> : cual === 'aspecto' ? <Aspecto /> : cual === 'aplicacion' ? <Aplicacion /> : cual === 'gente' ? <Usuarios /> : cual === 'ia' ? <AjustesIa manda={manda} prueba={sesion.prueba} /> : cual === 'grabaciones' ? <Youtube prueba={sesion.prueba} />
              : cual === 'correo' ? <Correo prueba={sesion.prueba} /> : cual === 'publicar' ? <AlPublicar propone={propone} /> : cual === 'copias' ? <LasCopias propone={propone} /> : <Atajos />}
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

function AlPublicar({ propone }: { propone: boolean }) {
  const { modo, nube, comparte } = useAlmacen();
  const servidor = modo === 'servidor' && !nube;
  return (
    <>
      <section>
        <h2>Qué pasa al publicar</h2>
        <p>{propone ? 'Tus cambios se quedan en este navegador hasta que pulsas Proponer. Alguien los mira, y si están bien los publica con tu nombre.'
          : comparte ? 'Lo que cambias se guarda solo y lo ve al momento todo el que esté en el editor. A las apps no llega nada hasta que alguien pulsa Publicar; entonces sale en segundo plano, y en un par de minutos lo tienen.'
            : 'Tus cambios se quedan en este navegador hasta que pulsas Publicar. Entonces se guardan en GitHub, y en un par de minutos las apps bajan el cantoral nuevo solas.'}</p>
        <p>Podéis editar varios a la vez. Lo {comparte ? 'de los demás' : 'que publique otra persona'} te llega solo y se junta con lo tuyo; si habéis cambiado lo mismo, se te pregunta.</p>
        {servidor && !propone && <p><a href="/">Abrir el gestor de antes</a></p>}
        {modo === 'prueba' && <p>Esto es una prueba: puedes tocarlo todo, pero no se publica nada. <a href={enlace('canciones')}>Volver a las canciones</a></p>}
      </section>
      {comparte && <GitHub />}
      {servidor && !propone && <Repositorio />}
    </>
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

/** La cuenta de Gmail que se lee en el Buzón. */
function Correo({ prueba }: { prueba: boolean }) {
  const [puesto, setPuesto] = useState<string | null>(prueba ? '' : null);
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [va, setVa] = useState(false);
  useEffect(() => { if (!prueba) pedir<{ correo: string }>('/api/correo/ajustes').then((r) => setPuesto(r.correo), avisarFallo); }, [prueba]);
  const pon = (x: { correo: string; clave?: string }) => {
    if (prueba) return avisar('En la prueba esto se ve, pero no se guarda.');
    setVa(true);
    pedir<{ correo: string }>('/api/correo/ajustes', x).then((r) => {
      setPuesto(r.correo);
      setClave('');
      avisar(r.correo ? 'Funciona. Lo que llegue sale en el Buzón.' : 'Ya no se lee ese correo.');
    }, avisarFallo).finally(() => setVa(false));
  };
  if (puesto === null) return null;
  return (
    <section>
      <h2>Correo</h2>
      <p>Una dirección a la que mandar canciones, fotos y PDF. Lo que llega se queda en el Buzón, y de ahí lo añades con un toque.</p>
      {puesto ? (
        <div className="ajuste"><span>{puesto}<small className="debajo">Puesto. En Gmail no se borra ni se marca nada.</small></span>
          <span className="botones"><a className="boton" href={enlace('buzon', 'correo')}>Ver el Buzón</a><button type="button" disabled={va} onClick={() => pon({ correo: '' })}>Quitar</button></span></div>
      ) : (
        <form className="campos-dialogo una" onSubmit={(e) => { e.preventDefault(); pon({ correo: correo.trim(), clave }); }}>
          <ol className="pasos">
            <li>Crea una <a href="https://accounts.google.com/signup" target="_blank" rel="noreferrer">cuenta de Gmail</a> solo para esto. Las cuentas de una organización no suelen dejar.</li>
            <li>Actívale la <a href="https://myaccount.google.com/signinoptions/twosv" target="_blank" rel="noreferrer">verificación en dos pasos</a>.</li>
            <li>Crea una <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">contraseña de aplicación</a> y pégala aquí.</li>
          </ol>
          <label><span>Correo</span><input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="off" placeholder="cancionesmcm@gmail.com" /></label>
          <label><span>Contraseña de aplicación, 16 letras</span><input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" /></label>
          <div><button type="submit" className="principal" disabled={va || !correo.trim() || clave.replace(/\s/g, '').length !== 16}>{va ? 'Probando…' : 'Probar y guardar'}</button></div>
        </form>
      )}
    </section>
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

const CLAVE_GITHUB = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
  name: 'Editor del cantoral', description: 'Avisar a GitHub al publicar', target_name: 'mcmespana', expires_in: '366', actions: 'write',
})}`;

/** La clave con la que se buscan solas las grabaciones que faltan. */
function Youtube({ prueba }: { prueba: boolean }) {
  const g = useGrabaciones();
  const [cambia, setCambia] = useState(false);
  const [clave, setClave] = useState('');
  const [va, setVa] = useState(false);
  const pon = (nueva: string) => {
    setVa(true);
    pedir('/api/grabaciones/clave', { clave: nueva }, 'PUT').then(async () => {
      await cargarGrabaciones(true);
      setCambia(false);
      setClave('');
      avisar(nueva ? 'Funciona. Ya se pueden buscar las que faltan.' : 'Clave quitada.', nueva ? { titulo: 'Buscarlas', hacer: () => ir('grabaciones') } : undefined);
    }).catch(avisarFallo).finally(() => setVa(false));
  };
  return (
    <section>
      <h2>Buscar las grabaciones que faltan</h2>
      <div className="ajuste"><span>{!g.cargado ? 'Mirando…' : g.clave ? 'YouTube está conectado' : 'Falta la clave de YouTube'}<small className="debajo">{g.clave ? 'Busca hasta 100 canciones al día, sin pagar nada.' : 'Sin ella solo salen las que ya vienen buscadas.'}</small></span>
        <span className="botones">{g.clave && !cambia && <button type="button" onClick={() => setCambia(true)}>Cambiar la clave</button>}<a className="boton" href={enlace('grabaciones')}>Ver las que faltan</a></span></div>
      {prueba ? <p className="nota">En la prueba no se puede poner.</p> : g.cargado && (!g.clave || cambia) && (
        <form className="campos-dialogo una" onSubmit={(e) => { e.preventDefault(); pon(clave); }}>
          <ol className="pasos">
            <li><a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">Abre esta página de Google</a> y pulsa «Habilitar». Si te pide un proyecto, crea uno con cualquier nombre.</li>
            <li><a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Abre las credenciales</a>, pulsa «Crear credenciales» y elige «Clave de API».</li>
            <li>Cópiala y pégala aquí.</li>
          </ol>
          <label><span>Clave de Google</span><input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" placeholder="AIza…" /></label>
          <p className="nota">Es gratis y no pide tarjeta. Solo se usa para buscar vídeos.</p>
          <div className="botones"><button type="submit" className="principal" disabled={va || clave.trim().length < 20}>{va ? 'Probando…' : 'Probar y guardar'}</button>{cambia && <><button type="button" onClick={() => setCambia(false)}>Dejar la que hay</button><button type="button" className="peligro" disabled={va} onClick={() => pon('')}>Quitarla</button></>}</div>
        </form>
      )}
    </section>
  );
}

/** La clave con la que Publicar pone en marcha el envío a las apps. */
function GitHub() {
  const manda = mandaAqui(useSesion());
  const [avisa, setAvisa] = useState<boolean | null>(null);
  const [cambia, setCambia] = useState(false);
  const [clave, setClave] = useState('');
  const [va, setVa] = useState(false);
  useEffect(() => { pedir<{ avisa: boolean }>('/api/editor/envios').then((r) => setAvisa(r.avisa), () => {}); }, []);
  const pon = () => {
    setVa(true);
    pedir('/api/editor/github', { token: clave.trim() }, 'PUT').then(() => {
      setAvisa(true);
      setCambia(false);
      setClave('');
      avisar('Funciona. Lo que publiques sale en el momento.');
    }, avisarFallo).finally(() => setVa(false));
  };
  return (
    <section>
      <h2>De camino a las apps</h2>
      <div className="ajuste"><span>{avisa === false ? 'Falta la clave de GitHub' : 'Publicar avisa a GitHub'}<small className="debajo">{avisa === false ? 'Sin ella lo publicado se queda guardado aquí, pero no llega a las apps.' : 'Él lo lleva al repositorio y a las apps, en segundo plano.'}</small></span>
        <span className="botones">{manda && avisa && !cambia && <button type="button" onClick={() => setCambia(true)}>Cambiar la clave</button>}<a className="boton" href={enlace('publicaciones')}>Ver publicaciones</a></span></div>
      {avisa === false && !manda && <p>La pone quien administra.</p>}
      {manda && (avisa === false || cambia) && (
        <form className="campos-dialogo una" onSubmit={(e) => { e.preventDefault(); pon(); }}>
          <ol className="pasos">
            <li><a href={CLAVE_GITHUB} target="_blank" rel="noreferrer">Abre GitHub</a>: ya va casi todo relleno.</li>
            <li>En «Repository access» elige «Only select repositories» y marca <strong>mcmapp-cantoral</strong>.</li>
            <li>Pulsa «Generate token», cópiala y pégala aquí.</li>
          </ol>
          <label><span>Clave de GitHub</span><input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" placeholder="github_pat_…" /></label>
          <p className="nota">Solo sirve para poner en marcha el envío. Dura un año.</p>
          <div className="botones"><button type="submit" className="principal" disabled={va || clave.trim().length < 20}>{va ? 'Probando…' : 'Probar y guardar'}</button>{cambia && <button type="button" onClick={() => setCambia(false)}>Dejar la que hay</button>}</div>
        </form>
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
