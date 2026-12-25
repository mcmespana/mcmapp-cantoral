/**
 * La entrada. Es un verso con dos huecos («soy…, con…, entro») y nada más.
 * «entro» es el botón: empieza en un hilo y engorda según se rellena el verso.
 * El papel es del color litúrgico de hoy.
 */
import '@fontsource-variable/archivo/wdth.css';
import { type CSSProperties, type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apuntar, type ErrorServidor, pedir } from '../almacen';
import { type Color, tiempoLiturgico } from '../motor/liturgia';
import { useRuta } from '../navegar';
import { entrar, estrenar, pasar, type Sesion, ultimoUsuario, type Usuario } from '../sesion';
import './portada.css';

const FALLOS: Record<string, string> = {
  'sin-cuenta': 'Ese correo no tiene acceso. Pídeselo a quien lleve el cantoral.',
  google: 'Google no ha contestado bien. Prueba otra vez.',
  cancelado: 'Has cerrado la ventana de Google.',
};
const COLORES: Color[] = ['blanco', 'verde', 'morado', 'rojo'];
const NOMBRES: Record<Color, string> = { blanco: 'Navidad y Pascua', verde: 'Tiempo ordinario', morado: 'Adviento y Cuaresma', rojo: 'Pentecostés' };
const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Portada({ sesion }: { sesion: Sesion }) {
  const { sitio, resto } = useRuta();
  const codigo = sitio === 'invitacion' ? resto : '';
  const [invitado, setInvitado] = useState<{ nombre: string; usuario: string } | null>(null);
  const [usuario, setUsuario] = useState(ultimoUsuario);
  const [clave, setClave] = useState('');
  const [ver, setVer] = useState(false);
  const [va, setVa] = useState<'' | 'mirando' | 'mal' | 'bien'>('');
  const [dicho, setDicho] = useState(() => FALLOS[new URLSearchParams(location.search).get('fallo') ?? ''] ?? '');
  const hoy = tiempoLiturgico(new Date());
  const [otro, setOtro] = useState<Color | null>(null);
  const color = otro ?? hoy.color;
  const quien = useRef<HTMLInputElement>(null);
  const con = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!codigo || sesion.prueba) return;
    pedir<{ nombre: string; usuario: string }>(`/api/acceso/invitacion?c=${encodeURIComponent(codigo)}`).then((r) => { setInvitado(r); setUsuario(r.usuario); }, (e: Error) => setDicho(e.message));
  }, [codigo, sesion.prueba]);
  // En el móvil no se abre el teclado sin pedirlo: taparía media portada.
  useEffect(() => { if (matchMedia('(pointer: fine)').matches) (usuario ? con : quien).current?.focus(); }, [invitado]);
  useEffect(() => {
    const m = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
    const antes = m?.content;
    if (m) m.content = getComputedStyle(document.querySelector('.portada') as Element).backgroundColor;
    return () => { if (m && antes) m.content = antes; };
  }, [color]);

  const lleno = va === 'bien' ? 1 : (Math.min(usuario.length, 3) / 3 + Math.min(clave.length, 8) / 8) / 2;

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
    }, quieto() ? 0 : 520);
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
  const fecha = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

  return (
    <main className="portada" data-color={color} data-va={va}>
      <header>
        <h1>Editor del cantoral</h1>
        <button type="button" onClick={() => setOtro(COLORES[(COLORES.indexOf(color) + 1) % 4] ?? null)} title="El papel es del color litúrgico del día. Toca para ver los otros.">
          {otro && otro !== hoy.color ? NOMBRES[otro] : `${fecha}, ${hoy.nombre}`}
        </button>
      </header>
      <form onSubmit={manda}>
        <Verso acorde="Sol" palabra={invitado ? 'hola' : 'soy'} largo={usuario.length}>
          {invitado ? <><output>{invitado.nombre}</output><input type="text" name="username" autoComplete="username" value={usuario} readOnly hidden /></> : (
            <input ref={quien} type="text" name="username" aria-label="Usuario o correo" placeholder="usuario" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" />
          )}
        </Verso>
        <Verso acorde="Re" palabra="con" largo={clave.length}>
          <input ref={con} type={ver ? 'text' : 'password'} name="password" aria-label={invitado ? 'Elige una contraseña' : 'Contraseña'} aria-describedby="dicho-portada" placeholder={invitado ? 'clave nueva' : 'clave'} value={clave} onChange={(e) => { setClave(e.target.value); if (!codigo || invitado) setDicho(''); }} autoComplete={invitado ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} enterKeyHint="go" />
          {clave && <button type="button" className="p-ver" aria-pressed={ver} onClick={() => { setVer(!ver); con.current?.focus(); }}>{ver ? 'tapar' : 'ver'}</button>}
        </Verso>
        <div className="p-entre">
          <p id="dicho-portada" role="alert">{dicho}</p>
          {sesion.google && <a href={google}>o con Google</a>}
          {sesion.prueba && !dicho && <p className="p-flojo">Es una prueba: escribe lo que quieras, o nada.</p>}
          {invitado && !dicho && <p className="p-flojo">Ocho letras o más. Tu usuario es {invitado.usuario}.</p>}
        </div>
        <Entro lleno={lleno} mal={va === 'mal'} />
      </form>
    </main>
  );
}

function Verso({ acorde, palabra, largo, children }: { acorde: string; palabra: string; largo: number; children: React.ReactNode }) {
  return <div className="p-verso" style={{ '--n': Math.max(largo, 7) } as CSSProperties}><b aria-hidden="true">{acorde}</b><span aria-hidden="true">{palabra}</span><div className="p-hueco">{children}</div></div>;
}

/** Llena lo que queda de pantalla, y su peso y su anchura son lo que llevas escrito. */
function Entro({ lleno, mal }: { lleno: number; mal: boolean }) {
  const el = useRef<HTMLButtonElement>(null);
  const molde = useRef<HTMLSpanElement>(null);
  const [talla, setTalla] = useState({ cuerpo: 0, estira: '' });
  useLayoutEffect(() => {
    const mide = () => {
      if (!el.current || !molde.current) return;
      const ancho = molde.current.getBoundingClientRect().width / 100;
      const hay = el.current.clientHeight - 34;
      const cuerpo = Math.floor(Math.min(el.current.clientWidth / ancho, hay / 0.72));
      // Lo que sobre de alto o de ancho, estirando la palabra.
      setTalla({ cuerpo, estira: `scale(${Math.min(1.35, el.current.clientWidth / ancho / cuerpo)}, ${Math.min(2.6, Math.max(1, hay / cuerpo / 0.72))})` });
    };
    mide();
    void document.fonts.ready.then(mide);
    const o = new ResizeObserver(mide);
    if (el.current) o.observe(el.current);
    document.fonts.addEventListener('loadingdone', mide);
    return () => { o.disconnect(); document.fonts.removeEventListener('loadingdone', mide); };
  }, []);
  const p = mal ? 0 : lleno;
  return (
    <button ref={el} type="submit" className="p-entro" aria-label="Entrar">
      <b aria-hidden="true">{mal ? 'Fa#dim' : 'Do'}</b>
      <span aria-hidden="true" style={{ fontSize: talla.cuerpo, transform: talla.estira, fontVariationSettings: `'wght' ${100 + 800 * p}, 'wdth' ${62 + 63 * p}` }}>entro</span>
      <span ref={molde} className="p-molde" aria-hidden="true">entro</span>
    </button>
  );
}
