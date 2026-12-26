/** Quién ha entrado, y todo lo que se le pide al servidor sobre usuarios. */
import { useSyncExternalStore } from 'react';
import { almacen, ErrorServidor, pedir, recordar } from './almacen';
import { borrarCopia, guardarQuien, leerQuien } from './copia';
let sesion = { estado: 'mirando', abierto: false, prueba: false, google: false, base: false, yo: null };
const oyentes = new Set();
function pon(x) {
    sesion = { ...sesion, ...x };
    for (const f of oyentes)
        f();
}
export const useSesion = () => useSyncExternalStore((f) => {
    oyentes.add(f);
    return () => oyentes.delete(f);
}, () => sesion);
export const mandaAqui = (s) => s.abierto || s.yo?.rol === 'admin';
/** Lo que toca se guarda solo en el servidor, y lo ven los demás: caben varias pestañas. */
export const comparteAqui = (s) => s.base && !s.prueba && s.yo?.rol !== 'colaborador';
/** Con lo que vuelve el servidor en `?fallo=`. */
export const FALLOS_GOOGLE = {
    'sin-cuenta': 'Ese correo no tiene acceso. Pídeselo a quien lleve el cantoral.',
    'otra-cuenta': 'Con esa cuenta de Google ya entra otra persona.',
    google: 'Google no ha contestado bien. Prueba otra vez.',
    cancelado: 'Has cerrado la ventana de Google.',
};
const VISTA = 'portada-vista';
export async function mirarSesion() {
    const r = await pedir('/api/acceso', undefined, undefined, 30).catch(async (e) => {
        // Sin conexión, quien estaba dentro sigue dentro: al volver, el servidor dirá si aún vale.
        const antes = e.codigo === 0 ? await leerQuien() : undefined;
        if (antes)
            return antes;
        if (e.codigo === 404)
            return { abierto: true, prueba: false, google: false, base: false, yo: null };
        throw e;
    });
    const pasa = r.prueba ? !new URLSearchParams(location.search).has('portada') && sessionStorage.getItem(VISTA) : r.abierto || r.yo;
    if (pasa)
        void guardarQuien(r);
    else
        olvidar();
    pon({ ...r, estado: pasa ? 'dentro' : 'fuera' });
}
/** Lo guardado para trabajar sin conexión es de quien está dentro. */
function olvidar() {
    almacen.sinCopia();
    void borrarCopia();
}
/** El servidor ha dicho que la sesión ya no vale. */
export const quedarseFuera = () => {
    if (sesion.estado !== 'dentro')
        return;
    olvidar();
    pon({ estado: 'fuera', yo: null });
};
window.addEventListener('sin-sesion', quedarseFuera);
/** Cierra la portada. Se llama cuando su animación ha acabado. */
export const pasar = (yo) => {
    if (sesion.prueba)
        sessionStorage.setItem(VISTA, '1');
    pon({ estado: 'dentro', yo });
    const { estado: _, ...r } = sesion;
    void guardarQuien(r);
};
export const entrar = (usuario, clave) => pedir('/api/acceso/entrar', { usuario, clave }).then((r) => r.yo);
export const estrenar = (codigo, clave) => pedir('/api/acceso/estrenar', { codigo, clave }).then((r) => r.yo);
/** Del usuario de todos a uno propio. Lo que hubiera a medias se queda en este navegador. */
export const crearElMio = (nombre, clave) => pedir('/api/acceso/mio', { nombre, clave }).then((r) => r.yo);
const LUEGO = 'el-mio-luego';
/** Se le ofrece una vez cada vez que entra. */
export const seLeOfrece = (yo) => !!yo?.comun && !sessionStorage.getItem(LUEGO);
export const ahoraNo = () => { sessionStorage.setItem(LUEGO, '1'); pon({}); };
export const ofrecer = () => { sessionStorage.removeItem(LUEGO); pon({}); };
export async function salir() {
    if (sesion.prueba)
        sessionStorage.removeItem(VISTA);
    else
        await pedir('/api/acceso/salir', {});
    sessionStorage.removeItem(LUEGO);
    olvidar();
    pon({ estado: 'fuera', yo: null });
}
export const enlaceInvitacion = (codigo) => `${location.origin}${location.pathname}#/invitacion/${encodeURIComponent(codigo)}`;
export const vueltaDeGoogle = () => `${location.origin}/api/acceso/google/vuelta`;
/** En la prueba pública no hay dónde guardar: los usuarios son de este rato. */
const deMentira = [
    { id: 'ana', usuario: 'ana', nombre: 'Ana', correo: 'ana@example.org', rol: 'admin', clave: true, activo: true, ultimo: Date.now() / 1000 - 7200, deServidor: false, comun: false, nueva: false },
    { id: 'coro', usuario: 'coro', nombre: 'Coro de los domingos', correo: '', rol: 'editor', clave: false, activo: true, ultimo: null, deServidor: false, comun: false, nueva: false },
];
let googleDeMentira = '';
export async function verUsuarios() {
    return sesion.prueba ? { usuarios: [...deMentira], google: googleDeMentira } : pedir('/api/acceso/usuarios');
}
export async function darAcceso(x) {
    if (!sesion.prueba) {
        const r = await pedir('/api/acceso/usuarios', x);
        // El primero cierra la puerta, y quien lo crea se queda dentro.
        if (sesion.abierto)
            await mirarSesion();
        return r;
    }
    if (deMentira.some((u) => u.id === x.usuario))
        throw new ErrorServidor(`Ya hay alguien con el usuario «${x.usuario}».`, 409, {});
    const usuario = { ...x, id: x.usuario, clave: !!x.clave, activo: true, ultimo: null, deServidor: false, comun: !!x.comun, nueva: false };
    deMentira.push(usuario);
    return { usuario, codigo: x.clave ? '' : 'de-prueba' };
}
export async function cambiarUsuario(id, x) {
    if (!sesion.prueba)
        return pedir(`/api/acceso/usuarios/${id}`, x, 'PUT');
    const u = deMentira.find((y) => y.id === id);
    if (u)
        Object.assign(u, { ...x, clave: u.clave || !!x.clave });
}
export async function borrarUsuario(id) {
    if (!sesion.prueba)
        return pedir(`/api/acceso/usuarios/${id}`, undefined, 'DELETE');
    deMentira.splice(deMentira.findIndex((y) => y.id === id), 1);
}
export const invitar = async (id) => (sesion.prueba ? 'de-prueba' : (await pedir(`/api/acceso/usuarios/${id}/invitacion`, {})).codigo);
export async function ponerGoogle(id, secreto) {
    if (sesion.prueba)
        googleDeMentira = id;
    else
        await pedir('/api/acceso/google', { id, secreto, url: location.origin });
    pon({ google: !!id });
}
export const cambiarMiClave = (actual, nueva) => pedir('/api/acceso/clave', { actual, nueva });
export const usuarioDe = (nombre) => nombre.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 40);
export const ultimoUsuario = () => recordar('usuario', '');
