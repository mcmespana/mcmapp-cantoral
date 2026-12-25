/** Quién ha entrado, y todo lo que se le pide al servidor sobre usuarios. */
import { useSyncExternalStore } from 'react';
import { almacen, ErrorServidor, pedir, recordar } from './almacen';
import { borrarCopia, guardarQuien, leerQuien } from './copia';

/** Quien colabora propone cambios, y los publica quien edita. */
export type Rol = 'admin' | 'editor' | 'colaborador';
export interface Usuario {
  id: string;
  usuario: string;
  nombre: string;
  correo: string;
  rol: Rol;
  /** Tiene contraseña puesta. */
  clave: boolean;
  activo: boolean;
  /** La última vez que entró, en segundos. */
  ultimo: number | null;
  /** Está en la configuración del servidor: desde aquí no se toca. */
  deServidor: boolean;
  /** El que se reparte: es de todos, y a quien entra con él se le ofrece crearse el suyo. */
  comun: boolean;
  /** Se ha creado su cuenta hace poco, y solo propone. */
  nueva: boolean;
}
export interface Sesion {
  estado: 'mirando' | 'fuera' | 'dentro';
  /** Sin usuarios dados de alta no se pide nada. */
  abierto: boolean;
  prueba: boolean;
  google: boolean;
  /** Guarda en una base de datos. */
  base: boolean;
  yo: Usuario | null;
}

let sesion: Sesion = { estado: 'mirando', abierto: false, prueba: false, google: false, base: false, yo: null };
const oyentes = new Set<() => void>();
function pon(x: Partial<Sesion>) {
  sesion = { ...sesion, ...x };
  for (const f of oyentes) f();
}
export const useSesion = () => useSyncExternalStore((f) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
}, () => sesion);
export const mandaAqui = (s: Sesion) => s.abierto || s.yo?.rol === 'admin';

/** Lo que toca se guarda solo en el servidor, y lo ven los demás: caben varias pestañas. */
export const comparteAqui = (s: Sesion) => s.base && !s.prueba && s.yo?.rol !== 'colaborador';

/** Con lo que vuelve el servidor en `?fallo=`. */
export const FALLOS_GOOGLE: Record<string, string> = {
  'sin-cuenta': 'Ese correo no tiene acceso. Pídeselo a quien lleve el cantoral.',
  'otra-cuenta': 'Con esa cuenta de Google ya entra otra persona.',
  google: 'Google no ha contestado bien. Prueba otra vez.',
  cancelado: 'Has cerrado la ventana de Google.',
};

const VISTA = 'portada-vista';

export async function mirarSesion(): Promise<void> {
  const r = await pedir<Omit<Sesion, 'estado'>>('/api/acceso', undefined, undefined, 30).catch(async (e: ErrorServidor) => {
    // Sin conexión, quien estaba dentro sigue dentro: al volver, el servidor dirá si aún vale.
    const antes = e.codigo === 0 ? await leerQuien<Omit<Sesion, 'estado'>>() : undefined;
    if (antes) return antes;
    if (e.codigo === 404) return { abierto: true, prueba: false, google: false, base: false, yo: null };
    throw e;
  });
  const pasa = r.prueba ? !new URLSearchParams(location.search).has('portada') && sessionStorage.getItem(VISTA) : r.abierto || r.yo;
  if (pasa) void guardarQuien(r);
  else olvidar();
  pon({ ...r, estado: pasa ? 'dentro' : 'fuera' });
}
/** Lo guardado para trabajar sin conexión es de quien está dentro. */
function olvidar() {
  almacen.sinCopia();
  void borrarCopia();
}
/** El servidor ha dicho que la sesión ya no vale. */
export const quedarseFuera = () => {
  if (sesion.estado !== 'dentro') return;
  olvidar();
  pon({ estado: 'fuera', yo: null });
};
window.addEventListener('sin-sesion', quedarseFuera);

/** Cierra la portada. Se llama cuando su animación ha acabado. */
export const pasar = (yo: Usuario | null) => {
  if (sesion.prueba) sessionStorage.setItem(VISTA, '1');
  pon({ estado: 'dentro', yo });
  const { estado: _, ...r } = sesion;
  void guardarQuien(r);
};
export const entrar = (usuario: string, clave: string) => pedir<{ yo: Usuario }>('/api/acceso/entrar', { usuario, clave }).then((r) => r.yo);
export const estrenar = (codigo: string, clave: string) => pedir<{ yo: Usuario }>('/api/acceso/estrenar', { codigo, clave }).then((r) => r.yo);
/** Del usuario de todos a uno propio. Lo que hubiera a medias se queda en este navegador. */
export const crearElMio = (nombre: string, clave: string) => pedir<{ yo: Usuario }>('/api/acceso/mio', { nombre, clave }).then((r) => r.yo);
const LUEGO = 'el-mio-luego';
/** Se le ofrece una vez cada vez que entra. */
export const seLeOfrece = (yo: Usuario | null) => !!yo?.comun && !sessionStorage.getItem(LUEGO);
export const ahoraNo = () => { sessionStorage.setItem(LUEGO, '1'); pon({}); };
export const ofrecer = () => { sessionStorage.removeItem(LUEGO); pon({}); };
export async function salir() {
  if (sesion.prueba) sessionStorage.removeItem(VISTA);
  else await pedir('/api/acceso/salir', {});
  sessionStorage.removeItem(LUEGO);
  olvidar();
  pon({ estado: 'fuera', yo: null });
}

// ── El gestor ──

export interface Alta { nombre: string; usuario: string; correo: string; rol: Rol; clave?: string; comun?: boolean }
export const enlaceInvitacion = (codigo: string) => `${location.origin}${location.pathname}#/invitacion/${encodeURIComponent(codigo)}`;
export const vueltaDeGoogle = () => `${location.origin}/api/acceso/google/vuelta`;

/** En la prueba pública no hay dónde guardar: los usuarios son de este rato. */
const deMentira: Usuario[] = [
  { id: 'ana', usuario: 'ana', nombre: 'Ana', correo: 'ana@example.org', rol: 'admin', clave: true, activo: true, ultimo: Date.now() / 1000 - 7200, deServidor: false, comun: false, nueva: false },
  { id: 'coro', usuario: 'coro', nombre: 'Coro de los domingos', correo: '', rol: 'editor', clave: false, activo: true, ultimo: null, deServidor: false, comun: false, nueva: false },
];
let googleDeMentira = '';

export async function verUsuarios(): Promise<{ usuarios: Usuario[]; google: string }> {
  return sesion.prueba ? { usuarios: [...deMentira], google: googleDeMentira } : pedir('/api/acceso/usuarios');
}
export async function darAcceso(x: Alta): Promise<{ usuario: Usuario; codigo: string }> {
  if (!sesion.prueba) {
    const r = await pedir<{ usuario: Usuario; codigo: string }>('/api/acceso/usuarios', x);
    // El primero cierra la puerta, y quien lo crea se queda dentro.
    if (sesion.abierto) await mirarSesion();
    return r;
  }
  if (deMentira.some((u) => u.id === x.usuario)) throw new ErrorServidor(`Ya hay alguien con el usuario «${x.usuario}».`, 409, {});
  const usuario: Usuario = { ...x, id: x.usuario, clave: !!x.clave, activo: true, ultimo: null, deServidor: false, comun: !!x.comun, nueva: false };
  deMentira.push(usuario);
  return { usuario, codigo: x.clave ? '' : 'de-prueba' };
}
export async function cambiarUsuario(id: string, x: Partial<Alta & { activo: boolean }>): Promise<unknown> {
  if (!sesion.prueba) return pedir(`/api/acceso/usuarios/${id}`, x, 'PUT');
  const u = deMentira.find((y) => y.id === id);
  if (u) Object.assign(u, { ...x, clave: u.clave || !!x.clave });
}
export async function borrarUsuario(id: string): Promise<unknown> {
  if (!sesion.prueba) return pedir(`/api/acceso/usuarios/${id}`, undefined, 'DELETE');
  deMentira.splice(deMentira.findIndex((y) => y.id === id), 1);
}
export const invitar = async (id: string): Promise<string> => (sesion.prueba ? 'de-prueba' : (await pedir<{ codigo: string }>(`/api/acceso/usuarios/${id}/invitacion`, {})).codigo);
export async function ponerGoogle(id: string, secreto: string): Promise<void> {
  if (sesion.prueba) googleDeMentira = id;
  else await pedir('/api/acceso/google', { id, secreto, url: location.origin });
  pon({ google: !!id });
}
export const cambiarMiClave = (actual: string, nueva: string) => pedir('/api/acceso/clave', { actual, nueva });

export const usuarioDe = (nombre: string) => nombre.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 40);
export const ultimoUsuario = () => recordar('usuario', '');
