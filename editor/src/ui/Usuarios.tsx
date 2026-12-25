/** Mi cuenta, y quién más entra. */
import { Check, Copy, KeyRound, Link2, LogOut, MoreHorizontal, Share2, Trash2, UserPlus, UserX } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { avisar, avisarFallo, recordarDestino } from '../navegar';
import { borrarUsuario, cambiarMiClave, cambiarUsuario, darAcceso, enlaceInvitacion, invitar, ofrecer, ponerGoogle, type Rol, salir, useSesion, type Usuario, usuarioDe, verUsuarios, vueltaDeGoogle } from '../sesion';
import { Dialogo, Menu, Opcion, Pestanas } from './piezas';

const HACE: Record<Rol, string> = { admin: 'administra', editor: 'edita', colaborador: 'propone' };
const PUEDE: Record<Rol, string> = {
  colaborador: 'Cambia lo que quiera, pero no publica: te lo propone y tú lo miras en el Buzón.',
  editor: 'Todo el cantoral, y publicar. No ve los usuarios ni las claves.',
  admin: 'Todo, también dar y quitar accesos.',
};

const hace = (s: number | null) => {
  if (!s) return '';
  const dias = Math.floor((Date.now() / 1000 - s) / 86400);
  return dias < 1 ? 'Ha entrado hoy' : dias < 2 ? 'Entró ayer' : dias < 60 ? `Entró hace ${dias} días` : 'Hace meses que no entra';
};

export function MiCuenta() {
  const { yo, prueba, google } = useSesion();
  const [cambia, setCambia] = useState(false);
  if (!yo && !prueba) return null;
  return (
    <section>
      <h2>Tu cuenta</h2>
      <div className="ajuste"><span>{yo ? <>{yo.nombre}{yo.correo && <small> {yo.correo}</small>}</> : 'Estás en la prueba, sin cuenta'}</span>
        <span className="botones">{yo && !yo.deServidor && !yo.comun && <button type="button" onClick={() => setCambia(true)}><KeyRound size={17} />{yo.clave ? 'Cambiar contraseña' : 'Poner contraseña'}</button>}
          <button type="button" onClick={() => void salir().catch(avisarFallo)}><LogOut size={17} />{yo ? 'Salir' : 'Ver la portada'}</button></span></div>
      {yo?.comun && <div className="ajuste"><span>Este usuario es de todos<small className="debajo">Con el tuyo se sabe qué has hecho tú, y te pueden dejar publicar.</small></span><button type="button" className="principal" onClick={ofrecer}><UserPlus size={17} />Crear el mío</button></div>}
      {yo && google && !yo.deServidor && !yo.comun && !yo.correo && <div className="ajuste"><span>Entrar también con Google<small className="debajo">Así no tienes que acordarte de la contraseña.</small></span><a className="boton" href="/api/acceso/google/ir?enlaza=1" onClick={recordarDestino}><Link2 size={17} />Vincular mi cuenta</a></div>}
      {cambia && yo && <MiClave conActual={yo.clave} cerrar={() => setCambia(false)} />}
    </section>
  );
}

function MiClave({ conActual, cerrar }: { conActual: boolean; cerrar: () => void }) {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const manda = (e: FormEvent) => {
    e.preventDefault();
    cambiarMiClave(actual, nueva).then(() => { avisar('Contraseña cambiada. En los demás aparatos tendrás que volver a entrar.'); cerrar(); }, avisarFallo);
  };
  return (
    <Dialogo titulo="Cambiar contraseña" cerrar={cerrar} ancho={420} pie={<button type="submit" form="mi-clave" className="principal" disabled={nueva.length < 8 || (conActual && !actual)}>Cambiar</button>}>
      <form id="mi-clave" className="campos-dialogo una" onSubmit={manda}>
        {conActual && <label><span>La de ahora</span><input type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} /></label>}
        <label><span>La nueva, de ocho letras o más</span><input type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} /></label>
      </form>
    </Dialogo>
  );
}

export function Usuarios() {
  const sesion = useSesion();
  const [d, setD] = useState<{ usuarios: Usuario[]; google: string } | null>(null);
  const [abre, setAbre] = useState<'alta' | 'google' | 'comun' | { enlace: string; de: Usuario } | { clave: Usuario } | null>(null);
  const mira = () => verUsuarios().then(setD, avisarFallo);
  useEffect(() => { void mira(); }, [sesion.yo?.id]);
  if (!d) return null;
  const cambia = (u: Usuario, x: Parameters<typeof cambiarUsuario>[1], dicho: string, deshacer?: Parameters<typeof cambiarUsuario>[1]) => cambiarUsuario(u.id, x).then(() => {
    avisar(dicho, deshacer && { titulo: 'Deshacer', hacer: () => void cambiarUsuario(u.id, deshacer).then(mira, avisarFallo) });
    void mira();
  }, (e) => { avisarFallo(e); void mira(); });
  const enlaza = (u: Usuario) => invitar(u.id).then((c) => setAbre({ enlace: enlaceInvitacion(c), de: u }), avisarFallo);
  const comun = d.usuarios.find((u) => u.comun);
  return (
    <section>
      <div className="titulo-con"><h2>Quién entra</h2><button type="button" className="principal" onClick={() => setAbre('alta')}><UserPlus size={17} />Dar acceso</button></div>
      {sesion.prueba && <p>En la prueba puedes tocar esto, pero lo que hagas se borra al recargar.</p>}
      {sesion.abierto && !sesion.prueba && <p>Ahora mismo entra cualquiera que tenga la dirección. En cuanto des de alta a la primera persona, que eres tú, se pedirá usuario y contraseña.</p>}
      <ul>{d.usuarios.filter((u) => !u.comun).sort((a, b) => Number(b.nueva) - Number(a.nueva)).map((u) => {
        const yo = u.id === sesion.yo?.id;
        return (
          <li key={u.id} className={`ajuste usuario${u.activo ? '' : ' fuera'}`}>
            <span>{u.nombre}{yo && <small> (tú)</small>}{u.nueva && <b className="nueva">Nueva</b>}<small className="debajo">{[u.usuario !== u.nombre && u.usuario, u.correo, !u.activo ? 'Sin acceso' : u.deServidor ? 'Puesto en el servidor' : !u.clave && !u.correo ? 'Todavía no ha abierto su enlace' : hace(u.ultimo)].filter(Boolean).join(', ')}</small></span>
            {u.deServidor ? <small>Administra</small> : (
              <span className="botones">
                <select aria-label={`Qué puede hacer ${u.nombre}`} value={u.rol} disabled={yo} onChange={(e) => void cambia(u, { rol: e.target.value as Rol }, `${u.nombre} ${HACE[e.target.value as Rol]}.`, { rol: u.rol })}><option value="colaborador">Propone</option><option value="editor">Edita</option><option value="admin">Administra</option></select>
                <Menu clase="icono" boton={<MoreHorizontal size={19} />} etiqueta={`Más de ${u.nombre}`}>
                  {(cerrar) => (
                    <>
                      <Opcion icono={<Link2 size={17} />} nota="Para que elija su contraseña o entre con Google" disabled={!u.activo} onClick={() => { cerrar(); void enlaza(u); }}>Enlace para entrar</Opcion>
                      <Opcion icono={<KeyRound size={17} />} onClick={() => { cerrar(); setAbre({ clave: u }); }}>Ponerle otra contraseña</Opcion>
                      {!yo && <><hr />
                        <Opcion icono={u.activo ? <UserX size={17} /> : <Check size={17} />} onClick={() => { cerrar(); void cambia(u, { activo: !u.activo }, u.activo ? `${u.nombre} ya no entra.` : `${u.nombre} vuelve a entrar.`, { activo: u.activo }); }}>{u.activo ? 'Quitarle el acceso' : 'Devolverle el acceso'}</Opcion>
                        <Opcion icono={<Trash2 size={17} />} peligro onClick={() => { cerrar(); if (confirm(`¿Borrar a ${u.nombre}? Para volver tendrás que darle acceso otra vez.`)) void borrarUsuario(u.id).then(mira, avisarFallo); }}>Borrar</Opcion></>}
                    </>
                  )}
                </Menu>
              </span>
            )}
          </li>
        );
      })}</ul>
      {!sesion.abierto && <div className="ajuste"><span>Usuario para repartir{comun && <small> {comun.usuario}</small>}<small className="debajo">{comun ? (comun.activo ? 'Quien entra con él propone cambios, y se le ofrece crearse el suyo.' : 'Apagado: con él no entra nadie.') : 'Uno para dárselo a quien quieras: al entrar, el editor le ofrece crearse el suyo.'}</small></span>
        <span className="botones">{comun && <button type="button" onClick={() => void cambia(comun, { activo: !comun.activo }, comun.activo ? 'Apagado. Las cuentas que se hayan creado siguen.' : 'Encendido otra vez.', { activo: comun.activo })}>{comun.activo ? 'Apagar' : 'Encender'}</button>}<button type="button" onClick={() => setAbre('comun')}>{comun ? 'Invitar o cambiar' : 'Crear'}</button></span></div>}
      <div className="ajuste"><span>Entrar con Google<small className="debajo">{d.google ? 'Puesto. Entra quien tenga aquí su correo, o quien abra un enlace.' : 'Sin poner. Hace falta una clave de Google, y se pide una sola vez.'}</small></span><button type="button" onClick={() => setAbre('google')}>{d.google ? 'Cambiar' : 'Poner'}</button></div>
      {abre === 'alta' && <DarAcceso google={!!d.google} primero={sesion.abierto && !sesion.prueba} cerrar={() => setAbre(null)} hecho={(u, codigo) => { void mira(); if (codigo) setAbre({ enlace: enlaceInvitacion(codigo), de: u }); else { setAbre(null); avisar(`${u.nombre} ya puede entrar.`); } }} />}
      {abre === 'comun' && <Comun hay={comun} cerrar={() => { setAbre(null); void mira(); }} />}
      {abre === 'google' && <Google id={d.google} cerrar={() => { setAbre(null); void mira(); }} />}
      {abre && typeof abre === 'object' && 'enlace' in abre && <Enlace {...abre} cerrar={() => setAbre(null)} />}
      {abre && typeof abre === 'object' && 'clave' in abre && <OtraClave de={abre.clave} cerrar={() => { setAbre(null); void mira(); }} />}
    </section>
  );
}

function DarAcceso({ google, primero, cerrar, hecho }: { google: boolean; primero: boolean; cerrar: () => void; hecho: (u: Usuario, codigo: string) => void }) {
  const [nombre, setNombre] = useState('');
  const [suyo, setSuyo] = useState<string | null>(null);
  const [correo, setCorreo] = useState('');
  const [rol, setRol] = useState<Rol>(primero ? 'admin' : 'editor');
  const [como, setComo] = useState<'enlace' | 'clave'>(primero ? 'clave' : 'enlace');
  const [clave, setClave] = useState('');
  const [va, setVa] = useState(false);
  const usuario = suyo ?? usuarioDe(nombre);
  const manda = (e: FormEvent) => {
    e.preventDefault();
    setVa(true);
    darAcceso({ nombre: nombre.trim(), usuario, correo: correo.trim(), rol, ...(como === 'clave' ? { clave } : {}) }).then((r) => hecho(r.usuario, r.codigo), avisarFallo).finally(() => setVa(false));
  };
  return (
    <Dialogo titulo={primero ? 'Tu usuario' : 'Dar acceso'} cerrar={cerrar} ancho={480} pie={<button type="submit" form="alta" className="principal" disabled={va || usuario.length < 2 || (como === 'clave' && clave.length < 8)}>{como === 'enlace' ? 'Crear su enlace' : primero ? 'Crear y entrar' : 'Dar acceso'}</button>}>
      <form id="alta" className="campos-dialogo una" onSubmit={manda}>
        <label><span>Nombre</span><input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" /></label>
        <label><span>Usuario</span><input value={usuario} onChange={(e) => setSuyo(e.target.value.toLowerCase().replace(/\s/g, ''))} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
        <label><span>Correo{google ? ', para entrar con Google' : ', si quieres que valga como usuario'}</span><input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="off" /></label>
        {!primero && (
          <>
            <div className="campo"><span>Qué puede hacer</span><Pestanas nombre="Qué puede hacer" valor={rol} cambiar={setRol} opciones={[['colaborador', 'Proponer'], ['editor', 'Editar'], ['admin', 'Administrar']]} /><small className="nota">{PUEDE[rol]}</small></div>
            <div className="campo"><span>Cómo entra la primera vez</span><Pestanas nombre="Cómo entra la primera vez" valor={como} cambiar={setComo} opciones={[['enlace', 'Con un enlace'], ['clave', 'Le pongo contraseña']]} />{como === 'enlace' && <small className="nota">Se lo mandas por WhatsApp y elige su contraseña{google ? ' o entra con Google' : ''}.</small>}</div>
          </>
        )}
        {como === 'clave' && <label><span>Contraseña, de ocho letras o más</span><input type={primero ? 'password' : 'text'} value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" autoCapitalize="none" spellCheck={false} /></label>}
      </form>
    </Dialogo>
  );
}

const copiar = (t: string) => navigator.clipboard.writeText(t).then(() => avisar('Copiado.'), () => avisar('No he podido copiar. Selecciónalo y cópialo a mano.', undefined, true));

function Enlace({ enlace, de, cerrar }: { enlace: string; de: Usuario; cerrar: () => void }) {
  return (
    <Dialogo titulo={`El enlace de ${de.nombre}`} cerrar={cerrar} ancho={480} pie={<>{'share' in navigator && <button type="button" onClick={() => void navigator.share({ title: 'Editor del cantoral', text: 'Tu enlace para entrar en el editor del cantoral:', url: enlace }).catch(() => {})}><Share2 size={17} />Compartir</button>}<button type="button" className="principal" onClick={() => void copiar(enlace)}><Copy size={17} />Copiar</button></>}>
      <div className="campos-dialogo una"><input readOnly value={enlace} aria-label="Enlace" onFocus={(e) => e.target.select()} /><p className="nota">Vale una vez y durante siete días. Mándaselo solo a {de.nombre}: quien lo abra, entra.</p></div>
    </Dialogo>
  );
}

/** El de repartir: se pone una vez, y sale el mensaje para mandarlo. */
function Comun({ hay, cerrar }: { hay?: Usuario; cerrar: () => void }) {
  const [usuario, setUsuario] = useState(hay?.usuario ?? 'cantoral');
  const [clave, setClave] = useState('');
  const [puesta, setPuesta] = useState('');
  const [va, setVa] = useState(false);
  const web = `${location.origin}${location.pathname}`;
  const mensaje = `Entra en el editor del cantoral: ${web}\nUsuario: ${usuario}\n${puesta ? `Contraseña: ${puesta}\n` : ''}Al entrar te ofrece crearte tu propio usuario.`;
  const manda = (e: FormEvent) => {
    e.preventDefault();
    setVa(true);
    (hay ? cambiarUsuario(hay.id, { clave, activo: true }) : darAcceso({ nombre: usuario, usuario, correo: '', rol: 'colaborador', clave, comun: true })).then(() => setPuesta(clave), avisarFallo).finally(() => setVa(false));
  };
  const listo = !!puesta || (!!hay && !clave);
  return (
    <Dialogo titulo="Usuario para repartir" cerrar={cerrar} ancho={480} pie={listo
      ? <>{'share' in navigator && <button type="button" onClick={() => void navigator.share({ text: mensaje }).catch(() => {})}><Share2 size={17} />Compartir</button>}<button type="button" className="principal" onClick={() => void copiar(mensaje)}><Copy size={17} />Copiar el mensaje</button></>
      : <button type="submit" form="comun" className="principal" disabled={va || usuario.length < 2 || clave.length < 8}>{hay ? 'Cambiar la contraseña' : 'Crearlo'}</button>}>
      <form id="comun" className="campos-dialogo una" onSubmit={manda}>
        {!puesta && <>
          {!hay && <label><span>Usuario</span><input value={usuario} onChange={(e) => setUsuario(e.target.value.toLowerCase().replace(/\s/g, ''))} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>}
          <label><span>{hay ? 'Otra contraseña, si quieres cambiarla' : 'Contraseña, de ocho letras o más'}</span><input data-foco value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
        </>}
        {listo && <div className="campo"><span>El mensaje para mandar</span><p className="mensaje">{mensaje}</p>{!puesta && <small className="nota">La contraseña no se guarda a la vista: dísela tú, o pon otra aquí.</small>}</div>}
        {!listo && <p className="nota">{hay ? 'Al cambiarla sale quien esté dentro con él. Las cuentas propias siguen igual.' : 'Solo sirve para proponer cambios. Las cuentas que se creen con él empiezan igual, y tú decides quién edita.'}</p>}
      </form>
    </Dialogo>
  );
}

function OtraClave({ de, cerrar }: { de: Usuario; cerrar: () => void }) {
  const [clave, setClave] = useState('');
  return (
    <Dialogo titulo={`Otra contraseña para ${de.nombre}`} cerrar={cerrar} ancho={420} pie={<button type="submit" form="otra" className="principal" disabled={clave.length < 8}>Ponerla</button>}>
      <form id="otra" className="campos-dialogo una" onSubmit={(e) => { e.preventDefault(); cambiarUsuario(de.id, { clave }).then(() => { avisar(`Contraseña puesta. ${de.nombre} tendrá que volver a entrar.`); cerrar(); }, avisarFallo); }}>
        <label><span>De ocho letras o más</span><input value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" autoCapitalize="none" spellCheck={false} /></label>
      </form>
    </Dialogo>
  );
}

function Google({ id, cerrar }: { id: string; cerrar: () => void }) {
  const [gid, setGid] = useState(id);
  const [secreto, setSecreto] = useState('');
  return (
    <Dialogo titulo="Entrar con Google" cerrar={cerrar} ancho={560} pie={<>{id && <button type="button" className="peligro" onClick={() => void ponerGoogle('', '').then(() => { avisar('Ya no se entra con Google.'); cerrar(); }, avisarFallo)}>Quitar</button>}<button type="submit" form="google" className="principal" disabled={!gid.trim() || (!secreto.trim() && gid !== id)}>Guardar</button></>}>
      <form id="google" className="campos-dialogo una" onSubmit={(e) => { e.preventDefault(); ponerGoogle(gid.trim(), secreto.trim()).then(() => { avisar('Hecho. Prueba a entrar con Google en otra ventana antes de cerrar esta.'); cerrar(); }, avisarFallo); }}>
        <ol className="pasos">
          <li>Abre las <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">credenciales de Google Cloud</a>, en el proyecto de MCM App.</li>
          <li>Crea un «ID de cliente de OAuth» de tipo aplicación web.</li>
          <li>En «URI de redireccionamiento autorizados» pega esta dirección: <span className="copia"><code>{vueltaDeGoogle()}</code><button type="button" className="icono" aria-label="Copiar la dirección" onClick={() => void copiar(vueltaDeGoogle())}><Copy size={17} /></button></span></li>
          <li>Trae aquí el ID y el secreto que te da.</li>
        </ol>
        <label><span>ID de cliente</span><input value={gid} onChange={(e) => setGid(e.target.value)} autoComplete="off" spellCheck={false} placeholder="….apps.googleusercontent.com" /></label>
        <label><span>Secreto</span><input type="password" value={secreto} onChange={(e) => setSecreto(e.target.value)} autoComplete="off" placeholder={id ? 'El que ya está puesto' : ''} /></label>
      </form>
    </Dialogo>
  );
}
