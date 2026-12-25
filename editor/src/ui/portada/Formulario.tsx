import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { recordarDestino } from '../../navegar';
import type { Sesion } from '../../sesion';
import { usePortada } from './usePortada';

export function Formulario({ sesion }: { sesion: Sesion }) {
  const e = usePortada(sesion);
  const [ver, setVer] = useState(false);
  const { invitado } = e;
  return (
    <form className="pf" onSubmit={e.manda} data-va={e.va}>
      <h1>{invitado ? `Hola, ${invitado.nombre}` : 'Editor del cantoral'}</h1>
      {invitado ? <input type="text" name="username" autoComplete="username" value={e.usuario} readOnly hidden /> : (
        <label>
          <span>Usuario o correo</span>
          <input ref={e.quien} type="text" name="username" value={e.usuario} onChange={(x) => e.setUsuario(x.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" />
        </label>
      )}
      <div className="pf-clave">
        <label>
          <span>{invitado ? 'Elige una contraseña' : 'Contraseña'}</span>
          <input ref={e.con} type={ver ? 'text' : 'password'} name="password" aria-describedby="pf-dicho" value={e.clave} onChange={(x) => e.escribe(x.target.value)} autoComplete={invitado ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} enterKeyHint="go" />
        </label>
        <button type="button" aria-label="Ver la contraseña" aria-pressed={ver} onClick={() => { setVer(!ver); e.con.current?.focus(); }}>{ver ? <EyeOff size={20} /> : <Eye size={20} />}</button>
      </div>
      <p id="pf-dicho" role="alert">{e.dicho}</p>
      <button type="submit" className="pf-entra" aria-busy={e.va === 'mirando'}>{e.va === 'mirando' ? 'Entrando…' : 'Entrar'}</button>
      {sesion.google && <a href={e.google} onClick={recordarDestino}>Entrar con Google</a>}
      {invitado && !e.dicho && <p className="pf-nota">Ocho letras o más. Tu usuario es {invitado.usuario}.</p>}
      {sesion.prueba && <p className="pf-nota">Es una prueba: entra con lo que quieras, o sin nada.</p>}
    </form>
  );
}
