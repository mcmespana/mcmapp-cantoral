/** Lo que hace la entrada, sin nada de cómo se ve. */
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { apuntar, type ErrorServidor, pedir } from '../../almacen';
import { useRuta } from '../../navegar';
import { entrar, estrenar, pasar, type Sesion, ultimoUsuario, type Usuario } from '../../sesion';

const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const FALLOS: Record<string, string> = {
  'sin-cuenta': 'Ese correo no tiene acceso. Pídeselo a quien lleve el cantoral.',
  google: 'Google no ha contestado bien. Prueba otra vez.',
  cancelado: 'Has cerrado la ventana de Google.',
};
export type Paso = '' | 'mirando' | 'mal' | 'bien';

/** `salida` son los milisegundos que tarda en irse la escena cuando se entra. */
export function usePortada(sesion: Sesion, salida: number) {
  const { sitio, resto } = useRuta();
  const codigo = sitio === 'invitacion' ? resto : '';
  const [invitado, setInvitado] = useState<{ nombre: string; usuario: string } | null>(null);
  const [usuario, setUsuario] = useState(ultimoUsuario);
  const [clave, setClave] = useState('');
  const [va, setVa] = useState<Paso>('');
  const [dicho, setDicho] = useState(() => FALLOS[new URLSearchParams(location.search).get('fallo') ?? ''] ?? '');
  const quien = useRef<HTMLInputElement>(null);
  const con = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!codigo || sesion.prueba) return;
    pedir<{ nombre: string; usuario: string }>(`/api/acceso/invitacion?c=${encodeURIComponent(codigo)}`).then((r) => { setInvitado(r); setUsuario(r.usuario); }, (e: Error) => setDicho(e.message));
  }, [codigo, sesion.prueba]);
  // En el móvil no se abre el teclado sin pedirlo: taparía media portada.
  useEffect(() => { if (matchMedia('(pointer: fine)').matches) (usuario ? con : quien).current?.focus(); }, [invitado]);

  const dentro = (yo: Usuario | null) => {
    if (yo) apuntar('usuario', yo.usuario);
    setVa('bien');
    setTimeout(() => {
      const ir = new URLSearchParams(location.search).get('ir');
      if (ir === '/' && yo) location.href = '/';
      else {
        if (location.search || codigo) history.replaceState(null, '', location.pathname + (codigo ? '' : location.hash));
        if (codigo) dispatchEvent(new HashChangeEvent('hashchange'));
        pasar(yo);
      }
    }, quieto() ? 0 : salida);
  };
  const manda = (e: FormEvent) => {
    e.preventDefault();
    if (va === 'mirando' || va === 'bien') return;
    if (sesion.prueba) return dentro(null);
    if (!usuario.trim()) return quien.current?.focus();
    if (!clave) return con.current?.focus();
    setVa('mirando');
    setDicho('');
    (codigo && invitado ? estrenar(codigo, clave) : entrar(usuario, clave)).then(dentro, (x: ErrorServidor) => {
      setVa('mal');
      setDicho(x.message);
      con.current?.select();
      setTimeout(() => setVa((v) => (v === 'mal' ? '' : v)), 700);
    });
  };
  const google = `/api/acceso/google/ir?${new URLSearchParams({ ...(codigo && invitado ? { c: codigo } : {}), ...(new URLSearchParams(location.search).get('ir') === '/' ? { ir: '/' } : {}) })}`;
  const escribe = (v: string) => { setClave(v); if (!codigo || invitado) setDicho(''); };
  /** De 0 a 1, cuánto del formulario está puesto. */
  const lleno = va === 'bien' ? 1 : (Math.min(usuario.length, 3) / 3 + Math.min(clave.length, 8) / 8) / 2;
  return { sesion, invitado, usuario, setUsuario, clave, escribe, va, dicho, quien, con, manda, google, lleno };
}
export type Entrada = ReturnType<typeof usePortada>;
