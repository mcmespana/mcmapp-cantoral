/** Quien entra con el usuario de todos puede crearse el suyo. O no, y sigue. */
import { Eye, EyeOff } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { apuntar } from '../../almacen';
import { recordarDestino } from '../../navegar';
import { ahoraNo, crearElMio, pasar, type Sesion, usuarioDe } from '../../sesion';
import { Xilofono } from './Xilofono';
import './portada.css';

const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Bienvenida({ sesion }: { sesion: Sesion }) {
  const [nombre, setNombre] = useState('');
  const [clave, setClave] = useState('');
  const [ver, setVer] = useState(false);
  const [va, setVa] = useState<'' | 'mirando' | 'mal' | 'bien'>('');
  const [dicho, setDicho] = useState('');
  const uno = useRef<HTMLInputElement>(null);
  const dos = useRef<HTMLInputElement>(null);
  const usuario = usuarioDe(nombre);
  useEffect(() => { if (matchMedia('(pointer: fine)').matches) uno.current?.focus(); }, []);

  const fuera = (hacer: () => void) => { setVa('bien'); setTimeout(hacer, quieto() ? 0 : 700); };
  const manda = (e: FormEvent) => {
    e.preventDefault();
    if (va === 'mirando' || va === 'bien') return;
    if (usuario.length < 2) return uno.current?.focus();
    if (clave.length < 8) {
      setDicho('La contraseña, de ocho letras o más.');
      return dos.current?.focus();
    }
    setVa('mirando');
    setDicho('');
    crearElMio(nombre.trim(), clave).then((yo) => { apuntar('usuario', yo.usuario); fuera(() => pasar(yo)); }, (x: Error) => {
      setVa('mal');
      setDicho(x.message);
      setTimeout(() => setVa((v) => (v === 'mal' ? '' : v)), 700);
    });
  };
  return (
    <main className="portada" data-va={va}>
      <Xilofono />
      <form className="pf bienvenida" onSubmit={manda} data-va={va}>
        <h1>¿Cómo te llamas?</h1>
        <p className="pf-nota">Crea tu usuario y se sabrá qué has hecho tú. La próxima vez entras con él.</p>
        <label>
          <span>Tu nombre corto</span>
          <input ref={uno} type="text" name="username" value={nombre} maxLength={30} onChange={(x) => { setNombre(x.target.value); setDicho(''); }} autoComplete="username" autoCorrect="off" spellCheck={false} enterKeyHint="next" />
          {usuario.length > 1 && usuario !== nombre && <small>Entrarás como <b>{usuario}</b></small>}
        </label>
        <div className="pf-clave">
          <label>
            <span>Una contraseña, de ocho letras o más</span>
            <input ref={dos} type={ver ? 'text' : 'password'} name="password" aria-describedby="pf-dicho" value={clave} onChange={(x) => { setClave(x.target.value); setDicho(''); }} autoComplete="new-password" autoCapitalize="none" spellCheck={false} enterKeyHint="go" />
          </label>
          <button type="button" aria-label="Ver la contraseña" aria-pressed={ver} onClick={() => { setVer(!ver); dos.current?.focus(); }}>{ver ? <EyeOff size={20} /> : <Eye size={20} />}</button>
        </div>
        <p id="pf-dicho" role="alert">{dicho}</p>
        <button type="submit" className="pf-entra" aria-busy={va === 'mirando'}>{va === 'mirando' ? 'Creándolo…' : 'Crear y entrar'}</button>
        {sesion.google && <a href={`/api/acceso/google/ir?${new URLSearchParams({ nombre: nombre.trim() })}`} onClick={recordarDestino}>Mejor con mi cuenta de Google</a>}
        <button type="button" className="pf-luego" onClick={() => fuera(ahoraNo)}>Ahora no, seguir como {sesion.yo?.nombre}</button>
      </form>
    </main>
  );
}
