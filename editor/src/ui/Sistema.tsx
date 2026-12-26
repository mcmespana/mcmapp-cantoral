/** Lo que conecta el editor con lo de fuera: una fila por clave, y al tocarla, su ventana (`#/ajustes/sistema/<clave>`). */
import { Check, Copy } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { cargarGrabaciones, useGrabaciones } from '../grabaciones';
import { avisar, avisarFallo, copiar, enlace, ir } from '../navegar';
import { ponerGoogle, useSesion, verUsuarios, vueltaDeGoogle } from '../sesion';
import { Dialogo } from './piezas';

/** De la IA, lo que contesta el servidor. La clave no vuelve: solo dónde está y en qué acaba. */
export interface Ia {
  enabled: boolean;
  missing: string;
  model: string;
  effort: string;
  auto: boolean;
  efforts: string[];
  key?: { where: '' | 'server' | 'settings'; end: string };
}

const CUALES = ['claude', 'google', 'github', 'youtube', 'correo'] as const;
type Cual = (typeof CUALES)[number];
const NOMBRES: Record<Cual, [string, string]> = {
  claude: ['Claude', 'Lee fotos y repasa canciones.'],
  google: ['Entrar con Google', 'Para no usar contraseña.'],
  github: ['GitHub', 'Lleva a las apps lo que publicas.'],
  youtube: ['YouTube', 'Busca las grabaciones que faltan.'],
  correo: ['Correo del buzón', 'Lo que le manden sale en el Buzón.'],
};
const enPrueba = () => avisar('En la prueba esto se ve, pero no se guarda.');

/** Una fila: qué es, si está puesta, y el botón que abre su ventana. */
export function FilaClave({ cual, puesta, abre }: { cual: Cual; puesta?: string; abre: string }) {
  const [nombre, para] = NOMBRES[cual];
  return (
    <li className="ajuste clave">
      <span>{nombre}<small className="debajo">{para}</small></span>
      <span className="botones">
        {puesta !== undefined && (puesta ? <span className="dice-bien"><Check size={17} />{puesta}</span> : <span className="falta">Falta</span>)}
        {puesta !== undefined && <a className="boton" href={abre} aria-label={`${puesta ? 'Cambiar' : 'Poner'}: ${nombre}`}>{puesta ? 'Cambiar' : 'Poner'}</a>}
      </span>
    </li>
  );
}

export function Sistema({ abierta }: { abierta: string }) {
  const { prueba, google } = useSesion();
  const { comparte } = useAlmacen();
  const g = useGrabaciones();
  const [ia, setIa] = useState<Ia | null>(null);
  const [github, setGithub] = useState<boolean>();
  const [correo, setCorreo] = useState<string>();
  const mira = useCallback(() => {
    pedir<Ia>('/api/ai/status').then(setIa, avisarFallo);
    if (comparte) pedir<{ avisa: boolean }>('/api/editor/envios').then((r) => setGithub(r.avisa), avisarFallo);
    if (prueba) setCorreo('');
    else pedir<{ correo: string }>('/api/correo/ajustes').then((r) => setCorreo(r.correo), avisarFallo);
  }, [comparte, prueba]);
  useEffect(mira, [mira]);
  const cerrar = () => ir('ajustes', 'sistema', true);
  const hecho = () => { mira(); cerrar(); };
  const puesta: Record<Cual, string | undefined> = {
    claude: ia ? (ia.key?.end ? `Acaba en ${ia.key.end}` : '') : undefined,
    google: google ? 'Puesto' : '',
    github: github === undefined ? undefined : github ? 'Puesta' : '',
    youtube: g.cargado ? (g.clave ? 'Puesta' : '') : undefined,
    correo,
  };
  const hay = CUALES.filter((k) => k !== 'github' || comparte);
  return (
    <section>
      <h2>Configuración del sistema</h2>
      <p>Las claves se guardan en el servidor y no se vuelven a enseñar.</p>
      <ul>{hay.map((k) => <FilaClave key={k} cual={k} puesta={puesta[k]} abre={enlace('ajustes', `sistema/${k}`)} />)}</ul>
      {abierta === 'claude' && ia && <ClaveClaude ia={ia} prueba={prueba} cerrar={cerrar} hecho={hecho} />}
      {abierta === 'google' && <Google puesto={google} cerrar={cerrar} />}
      {abierta === 'github' && comparte && <GitHub puesta={!!github} cerrar={cerrar} hecho={hecho} />}
      {abierta === 'youtube' && g.cargado && <Youtube puesta={g.clave} prueba={prueba} cerrar={cerrar} />}
      {abierta === 'correo' && correo !== undefined && <Correo puesto={correo} prueba={prueba} cerrar={cerrar} hecho={hecho} />}
    </section>
  );
}

/** Lo que tienen todas igual: los pasos, los campos, probar y guardar, y quitar. */
function Ventana({ titulo, pasos, children, vale, va, guardar, quitar, cerrar }: { titulo: string; pasos: ReactNode; children: ReactNode; vale: boolean; va: boolean; guardar: () => void; quitar?: () => void; cerrar: () => void }) {
  return (
    <Dialogo titulo={titulo} cerrar={cerrar} ancho={540} pie={<>{quitar && <button type="button" className="peligro" disabled={va} onClick={quitar}>Quitar</button>}<button type="submit" form="una-clave" className="principal" disabled={va || !vale}>{va ? 'Probando…' : 'Guardar'}</button></>}>
      <form id="una-clave" className="campos-dialogo una" onSubmit={(e) => { e.preventDefault(); guardar(); }}>
        <ol className="pasos">{pasos}</ol>
        {children}
      </form>
    </Dialogo>
  );
}
const Fuera = ({ a, children }: { a: string; children: ReactNode }) => <a href={a} target="_blank" rel="noreferrer">{children}</a>;

export function ClaveClaude({ ia, prueba, cerrar, hecho }: { ia: Ia; prueba: boolean; cerrar: () => void; hecho: (r: Ia) => void }) {
  const [clave, setClave] = useState('');
  const [va, setVa] = useState(false);
  const pon = async (key: string) => {
    if (prueba) return enPrueba();
    setVa(true);
    try {
      const r = await pedir<Ia>('/api/ai/settings', { key });
      almacen.ia = r.enabled;
      // Pedir los modelos no gasta nada, y dice si la clave vale.
      const mal = key && r.enabled ? await pedir('/api/ai/models?force=1').then(() => '', (e: Error) => e.message) : '';
      avisar(mal ? `Guardada, pero no funciona: ${mal}` : key ? 'Funciona.' : 'Clave quitada.', undefined, !!mal);
      hecho(r);
    } catch (e) {
      avisarFallo(e);
    } finally {
      setVa(false);
    }
  };
  return (
    <Ventana titulo="Clave de Claude" cerrar={cerrar} va={va} vale={!!clave.trim()} guardar={() => void pon(clave.trim())} quitar={ia.key?.where === 'settings' ? () => void pon('') : undefined}
      pasos={<>
        <li>Crea una clave en la <Fuera a="https://platform.claude.com/settings/keys">consola de Claude</Fuera>.</li>
        <li>Ponle allí un tope de gasto al mes.</li>
        <li>Pégala aquí.</li>
      </>}>
      <label><span>Clave</span><input data-foco type="password" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="sk-ant-…" /></label>
    </Ventana>
  );
}

function Google({ puesto, cerrar }: { puesto: boolean; cerrar: () => void }) {
  const [antes, setAntes] = useState('');
  const [gid, setGid] = useState('');
  const [secreto, setSecreto] = useState('');
  const [va, setVa] = useState(false);
  useEffect(() => { if (puesto) verUsuarios().then((r) => { setAntes(r.google); setGid((x) => x || r.google); }, avisarFallo); }, [puesto]);
  const pon = (id: string, s: string, dicho: string) => {
    setVa(true);
    ponerGoogle(id, s).then(() => { avisar(dicho); cerrar(); }, avisarFallo).finally(() => setVa(false));
  };
  return (
    <Ventana titulo="Entrar con Google" cerrar={cerrar} va={va} vale={!!gid.trim() && (!!secreto.trim() || (!!antes && gid.trim() !== antes))}
      guardar={() => pon(gid.trim(), secreto.trim(), 'Hecho. Pruébalo en otra ventana antes de cerrar esta.')} quitar={antes ? () => { if (confirm('¿Quitar la entrada con Google? Quien entra así necesitará una contraseña.')) pon('', '', 'Ya no se entra con Google.'); } : undefined}
      pasos={<>
        <li>En las <Fuera a="https://console.cloud.google.com/apis/credentials">credenciales de Google Cloud</Fuera>, crea un «ID de cliente de OAuth» de aplicación web.</li>
        <li>En «URI de redireccionamiento» pega esto: <span className="copia"><code>{vueltaDeGoogle()}</code><button type="button" className="icono" aria-label="Copiar la dirección" onClick={() => void copiar(vueltaDeGoogle())}><Copy size={17} /></button></span></li>
        <li>Trae aquí el ID y el secreto.</li>
      </>}>
      <label><span>ID de cliente</span><input value={gid} onChange={(e) => setGid(e.target.value)} autoComplete="off" spellCheck={false} placeholder="….apps.googleusercontent.com" /></label>
      <label><span>Secreto</span><input type="password" value={secreto} onChange={(e) => setSecreto(e.target.value)} autoComplete="off" placeholder={antes ? 'El que ya está puesto' : ''} /></label>
    </Ventana>
  );
}

const CLAVE_GITHUB = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
  name: 'Editor del cantoral', description: 'Avisar a GitHub al publicar', target_name: 'mcmespana', expires_in: '366', actions: 'write',
})}`;

function GitHub({ puesta, cerrar, hecho }: { puesta: boolean; cerrar: () => void; hecho: () => void }) {
  const [clave, setClave] = useState('');
  const [va, setVa] = useState(false);
  const pon = () => {
    setVa(true);
    pedir('/api/editor/github', { token: clave.trim() }, 'PUT').then(() => {
      avisar('Funciona.', { titulo: 'Ver publicaciones', hacer: () => ir('publicaciones') });
      hecho();
    }, avisarFallo).finally(() => setVa(false));
  };
  return (
    <Ventana titulo="Clave de GitHub" cerrar={cerrar} va={va} vale={clave.trim().length >= 20} guardar={pon}
      pasos={<>
        <li><Fuera a={CLAVE_GITHUB}>Abre GitHub</Fuera>: ya va casi todo relleno.</li>
        <li>En «Repository access», «Only select repositories», marca <strong>mcmapp-cantoral</strong>.</li>
        <li>Pulsa «Generate token» y pégala aquí. Dura un año.</li>
      </>}>
      <label><span>Clave</span><input data-foco type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" placeholder={puesta ? 'Otra, para cambiarla' : 'github_pat_…'} /></label>
    </Ventana>
  );
}

/** La clave con la que se buscan solas las grabaciones que faltan. */
function Youtube({ puesta, prueba, cerrar }: { puesta: boolean; prueba: boolean; cerrar: () => void }) {
  const [clave, setClave] = useState('');
  const [va, setVa] = useState(false);
  const pon = (nueva: string) => {
    if (prueba) return enPrueba();
    setVa(true);
    pedir('/api/grabaciones/clave', { clave: nueva }, 'PUT').then(async () => {
      await cargarGrabaciones(true);
      avisar(nueva ? 'Funciona. Ya se pueden buscar las que faltan.' : 'Clave quitada.', nueva ? { titulo: 'Buscarlas', hacer: () => ir('grabaciones') } : undefined);
      cerrar();
    }).catch(avisarFallo).finally(() => setVa(false));
  };
  return (
    <Ventana titulo="Clave de YouTube" cerrar={cerrar} va={va} vale={clave.trim().length >= 20} guardar={() => pon(clave)} quitar={puesta ? () => pon('') : undefined}
      pasos={<>
        <li><Fuera a="https://console.cloud.google.com/apis/library/youtube.googleapis.com">Abre esta página de Google</Fuera> y pulsa «Habilitar».</li>
        <li>En las <Fuera a="https://console.cloud.google.com/apis/credentials">credenciales</Fuera>, crea una «Clave de API».</li>
        <li>Pégala aquí. Es gratis.</li>
      </>}>
      <label><span>Clave</span><input data-foco type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" placeholder="AIza…" /></label>
    </Ventana>
  );
}

/** La cuenta que se lee en el Buzón: una de la casa, con contraseña de aplicación. */
function Correo({ puesto, prueba, cerrar, hecho }: { puesto: string; prueba: boolean; cerrar: () => void; hecho: () => void }) {
  const [correo, setCorreo] = useState(puesto);
  const [clave, setClave] = useState('');
  const [va, setVa] = useState(false);
  const pon = (x: { correo: string; clave?: string }) => {
    if (prueba) return enPrueba();
    setVa(true);
    pedir<{ correo: string }>('/api/correo/ajustes', x).then((r) => {
      avisar(r.correo ? 'Funciona. Lo que llegue sale en el Buzón.' : 'Ya no se lee ese correo.', r.correo ? { titulo: 'Ver el Buzón', hacer: () => ir('buzon', 'correo') } : undefined);
      hecho();
    }, avisarFallo).finally(() => setVa(false));
  };
  return (
    <Ventana titulo="Correo del buzón" cerrar={cerrar} va={va} vale={!!correo.trim() && clave.replace(/\s/g, '').length === 16} guardar={() => pon({ correo: correo.trim(), clave })} quitar={puesto ? () => pon({ correo: '' }) : undefined}
      pasos={<>
        <li>En la <Fuera a="https://admin.google.com/ac/users">consola de Google</Fuera>, crea la cuenta si no está. Que sea un usuario, no un alias ni un grupo.</li>
        <li>Entra con ella y activa la <Fuera a="https://myaccount.google.com/signinoptions/twosv">verificación en dos pasos</Fuera>.</li>
        <li>Crea una <Fuera a="https://myaccount.google.com/apppasswords">contraseña de aplicación</Fuera> y pégala aquí.</li>
      </>}>
      <label><span>Correo</span><input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="off" placeholder="nombre@movimientoconsolacion.com" /></label>
      <label><span>Contraseña de aplicación, 16 letras</span><input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" /></label>
    </Ventana>
  );
}
