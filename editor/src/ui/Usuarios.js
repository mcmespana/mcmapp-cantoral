import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Mi cuenta, y quién más entra. */
import { Check, Copy, KeyRound, Link2, LogOut, MoreHorizontal, Share2, Trash2, UserPlus, UserX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { avisar, avisarFallo, copiar, recordarDestino } from '../navegar';
import { borrarUsuario, cambiarMiClave, cambiarUsuario, darAcceso, enlaceInvitacion, invitar, ofrecer, salir, useSesion, usuarioDe, verUsuarios } from '../sesion';
import { Dialogo, Menu, Opcion, Pestanas } from './piezas';
const HACE = { admin: 'administra', editor: 'edita', colaborador: 'propone' };
const PUEDE = {
    colaborador: 'Cambia lo que quiera, pero no publica: te lo propone y tú lo miras en el Buzón.',
    editor: 'Todo el cantoral, y publicar. No ve los usuarios ni las claves.',
    admin: 'Todo, también dar y quitar accesos.',
};
const hace = (s) => {
    if (!s)
        return '';
    const dias = Math.floor((Date.now() / 1000 - s) / 86400);
    return dias < 1 ? 'Ha entrado hoy' : dias < 2 ? 'Entró ayer' : dias < 60 ? `Entró hace ${dias} días` : 'Hace meses que no entra';
};
export function MiCuenta() {
    const { yo, prueba, google } = useSesion();
    const [cambia, setCambia] = useState(false);
    if (!yo && !prueba)
        return null;
    return (_jsxs("section", { children: [_jsx("h2", { children: "Tu cuenta" }), _jsxs("div", { className: "ajuste", children: [_jsx("span", { children: yo ? _jsxs(_Fragment, { children: [yo.nombre, yo.correo && _jsxs("small", { children: [" ", yo.correo] })] }) : 'Estás en la prueba, sin cuenta' }), _jsxs("span", { className: "botones", children: [yo && !yo.deServidor && !yo.comun && _jsxs("button", { type: "button", onClick: () => setCambia(true), children: [_jsx(KeyRound, { size: 17 }), yo.clave ? 'Cambiar contraseña' : 'Poner contraseña'] }), _jsxs("button", { type: "button", onClick: () => void salir().catch(avisarFallo), children: [_jsx(LogOut, { size: 17 }), yo ? 'Salir' : 'Ver la portada'] })] })] }), yo?.comun && _jsxs("div", { className: "ajuste", children: [_jsxs("span", { children: ["Este usuario es de todos", _jsx("small", { className: "debajo", children: "Con el tuyo se sabe qu\u00E9 has hecho t\u00FA, y te pueden dejar publicar." })] }), _jsxs("button", { type: "button", className: "principal", onClick: ofrecer, children: [_jsx(UserPlus, { size: 17 }), "Crear el m\u00EDo"] })] }), yo && google && !yo.deServidor && !yo.comun && !yo.correo && _jsxs("div", { className: "ajuste", children: [_jsxs("span", { children: ["Entrar tambi\u00E9n con Google", _jsx("small", { className: "debajo", children: "As\u00ED no tienes que acordarte de la contrase\u00F1a." })] }), _jsxs("a", { className: "boton", href: "/api/acceso/google/ir?enlaza=1", onClick: recordarDestino, children: [_jsx(Link2, { size: 17 }), "Vincular mi cuenta"] })] }), cambia && yo && _jsx(MiClave, { conActual: yo.clave, cerrar: () => setCambia(false) })] }));
}
function MiClave({ conActual, cerrar }) {
    const [actual, setActual] = useState('');
    const [nueva, setNueva] = useState('');
    const manda = (e) => {
        e.preventDefault();
        cambiarMiClave(actual, nueva).then(() => { avisar('Contraseña cambiada. En los demás aparatos tendrás que volver a entrar.'); cerrar(); }, avisarFallo);
    };
    return (_jsx(Dialogo, { titulo: "Cambiar contrase\u00F1a", cerrar: cerrar, ancho: 420, pie: _jsx("button", { type: "submit", form: "mi-clave", className: "principal", disabled: nueva.length < 8 || (conActual && !actual), children: "Cambiar" }), children: _jsxs("form", { id: "mi-clave", className: "campos-dialogo una", onSubmit: manda, children: [conActual && _jsxs("label", { children: [_jsx("span", { children: "La de ahora" }), _jsx("input", { type: "password", autoComplete: "current-password", value: actual, onChange: (e) => setActual(e.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "La nueva, de ocho letras o m\u00E1s" }), _jsx("input", { type: "password", autoComplete: "new-password", value: nueva, onChange: (e) => setNueva(e.target.value) })] })] }) }));
}
export function Usuarios() {
    const sesion = useSesion();
    const [d, setD] = useState(null);
    const [abre, setAbre] = useState(null);
    const mira = () => verUsuarios().then(setD, avisarFallo);
    useEffect(() => { void mira(); }, [sesion.yo?.id]);
    if (!d)
        return null;
    const cambia = (u, x, dicho, deshacer) => cambiarUsuario(u.id, x).then(() => {
        avisar(dicho, deshacer && { titulo: 'Deshacer', hacer: () => void cambiarUsuario(u.id, deshacer).then(mira, avisarFallo) });
        void mira();
    }, (e) => { avisarFallo(e); void mira(); });
    const enlaza = (u) => invitar(u.id).then((c) => setAbre({ enlace: enlaceInvitacion(c), de: u }), avisarFallo);
    const comun = d.usuarios.find((u) => u.comun);
    return (_jsxs("section", { children: [_jsxs("div", { className: "titulo-con", children: [_jsx("h2", { children: "Qui\u00E9n entra" }), _jsxs("button", { type: "button", className: "principal", onClick: () => setAbre('alta'), children: [_jsx(UserPlus, { size: 17 }), "Dar acceso"] })] }), sesion.prueba && _jsx("p", { children: "En la prueba puedes tocar esto, pero lo que hagas se borra al recargar." }), sesion.abierto && !sesion.prueba && _jsx("p", { children: "Ahora mismo entra cualquiera que tenga la direcci\u00F3n. En cuanto des de alta a la primera persona, que eres t\u00FA, se pedir\u00E1 usuario y contrase\u00F1a." }), _jsx("ul", { children: d.usuarios.filter((u) => !u.comun).sort((a, b) => Number(b.nueva) - Number(a.nueva)).map((u) => {
                    const yo = u.id === sesion.yo?.id;
                    return (_jsxs("li", { className: `ajuste usuario${u.activo ? '' : ' fuera'}`, children: [_jsxs("span", { children: [u.nombre, yo && _jsx("small", { children: " (t\u00FA)" }), u.nueva && _jsx("b", { className: "nueva", children: "Nueva" }), _jsx("small", { className: "debajo", children: [u.usuario !== u.nombre && u.usuario, u.correo, !u.activo ? 'Sin acceso' : u.deServidor ? 'Puesto en el servidor' : !u.clave && !u.correo ? 'Todavía no ha abierto su enlace' : hace(u.ultimo)].filter(Boolean).join(', ') })] }), u.deServidor ? _jsx("small", { children: "Administra" }) : (_jsxs("span", { className: "botones", children: [_jsxs("select", { "aria-label": `Qué puede hacer ${u.nombre}`, value: u.rol, disabled: yo, onChange: (e) => void cambia(u, { rol: e.target.value }, `${u.nombre} ${HACE[e.target.value]}.`, { rol: u.rol }), children: [_jsx("option", { value: "colaborador", children: "Propone" }), _jsx("option", { value: "editor", children: "Edita" }), _jsx("option", { value: "admin", children: "Administra" })] }), _jsx(Menu, { clase: "icono", boton: _jsx(MoreHorizontal, { size: 19 }), etiqueta: `Más de ${u.nombre}`, children: (cerrar) => (_jsxs(_Fragment, { children: [_jsx(Opcion, { icono: _jsx(Link2, { size: 17 }), nota: "Para que elija su contrase\u00F1a o entre con Google", disabled: !u.activo, onClick: () => { cerrar(); void enlaza(u); }, children: "Enlace para entrar" }), _jsx(Opcion, { icono: _jsx(KeyRound, { size: 17 }), onClick: () => { cerrar(); setAbre({ clave: u }); }, children: "Ponerle otra contrase\u00F1a" }), !yo && _jsxs(_Fragment, { children: [_jsx("hr", {}), _jsx(Opcion, { icono: u.activo ? _jsx(UserX, { size: 17 }) : _jsx(Check, { size: 17 }), onClick: () => { cerrar(); void cambia(u, { activo: !u.activo }, u.activo ? `${u.nombre} ya no entra.` : `${u.nombre} vuelve a entrar.`, { activo: u.activo }); }, children: u.activo ? 'Quitarle el acceso' : 'Devolverle el acceso' }), _jsx(Opcion, { icono: _jsx(Trash2, { size: 17 }), peligro: true, onClick: () => { cerrar(); if (confirm(`¿Borrar a ${u.nombre}? Para volver tendrás que darle acceso otra vez.`))
                                                                void borrarUsuario(u.id).then(mira, avisarFallo); }, children: "Borrar" })] })] })) })] }))] }, u.id));
                }) }), !sesion.abierto && _jsxs("div", { className: "ajuste", children: [_jsxs("span", { children: ["Usuario para repartir", comun && _jsxs("small", { children: [" ", comun.usuario] }), _jsx("small", { className: "debajo", children: comun ? (comun.activo ? 'Quien entra con él propone cambios, y se le ofrece crearse el suyo.' : 'Apagado: con él no entra nadie.') : 'Uno para dárselo a quien quieras: al entrar, el editor le ofrece crearse el suyo.' })] }), _jsxs("span", { className: "botones", children: [comun && _jsx("button", { type: "button", onClick: () => void cambia(comun, { activo: !comun.activo }, comun.activo ? 'Apagado. Las cuentas que se hayan creado siguen.' : 'Encendido otra vez.', { activo: comun.activo }), children: comun.activo ? 'Apagar' : 'Encender' }), _jsx("button", { type: "button", onClick: () => setAbre('comun'), children: comun ? 'Invitar o cambiar' : 'Crear' })] })] }), abre === 'alta' && _jsx(DarAcceso, { google: !!d.google, primero: sesion.abierto && !sesion.prueba, cerrar: () => setAbre(null), hecho: (u, codigo) => { void mira(); if (codigo)
                    setAbre({ enlace: enlaceInvitacion(codigo), de: u });
                else {
                    setAbre(null);
                    avisar(`${u.nombre} ya puede entrar.`);
                } } }), abre === 'comun' && _jsx(Comun, { hay: comun, cerrar: () => { setAbre(null); void mira(); } }), abre && typeof abre === 'object' && 'enlace' in abre && _jsx(Enlace, { ...abre, cerrar: () => setAbre(null) }), abre && typeof abre === 'object' && 'clave' in abre && _jsx(OtraClave, { de: abre.clave, cerrar: () => { setAbre(null); void mira(); } })] }));
}
function DarAcceso({ google, primero, cerrar, hecho }) {
    const [nombre, setNombre] = useState('');
    const [suyo, setSuyo] = useState(null);
    const [correo, setCorreo] = useState('');
    const [rol, setRol] = useState(primero ? 'admin' : 'editor');
    const [como, setComo] = useState(primero ? 'clave' : 'enlace');
    const [clave, setClave] = useState('');
    const [va, setVa] = useState(false);
    const usuario = suyo ?? usuarioDe(nombre);
    const manda = (e) => {
        e.preventDefault();
        setVa(true);
        darAcceso({ nombre: nombre.trim(), usuario, correo: correo.trim(), rol, ...(como === 'clave' ? { clave } : {}) }).then((r) => hecho(r.usuario, r.codigo), avisarFallo).finally(() => setVa(false));
    };
    return (_jsx(Dialogo, { titulo: primero ? 'Tu usuario' : 'Dar acceso', cerrar: cerrar, ancho: 480, pie: _jsx("button", { type: "submit", form: "alta", className: "principal", disabled: va || usuario.length < 2 || (como === 'clave' && clave.length < 8), children: como === 'enlace' ? 'Crear su enlace' : primero ? 'Crear y entrar' : 'Dar acceso' }), children: _jsxs("form", { id: "alta", className: "campos-dialogo una", onSubmit: manda, children: [_jsxs("label", { children: [_jsx("span", { children: "Nombre" }), _jsx("input", { value: nombre, onChange: (e) => setNombre(e.target.value), autoComplete: "off" })] }), _jsxs("label", { children: [_jsx("span", { children: "Usuario" }), _jsx("input", { value: usuario, onChange: (e) => setSuyo(e.target.value.toLowerCase().replace(/\s/g, '')), autoComplete: "off", autoCapitalize: "none", spellCheck: false })] }), _jsxs("label", { children: [_jsxs("span", { children: ["Correo", google ? ', para entrar con Google' : ', si quieres que valga como usuario'] }), _jsx("input", { type: "email", value: correo, onChange: (e) => setCorreo(e.target.value), autoComplete: "off" })] }), !primero && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "campo", children: [_jsx("span", { children: "Qu\u00E9 puede hacer" }), _jsx(Pestanas, { nombre: "Qu\u00E9 puede hacer", valor: rol, cambiar: setRol, opciones: [['colaborador', 'Proponer'], ['editor', 'Editar'], ['admin', 'Administrar']] }), _jsx("small", { className: "nota", children: PUEDE[rol] })] }), _jsxs("div", { className: "campo", children: [_jsx("span", { children: "C\u00F3mo entra la primera vez" }), _jsx(Pestanas, { nombre: "C\u00F3mo entra la primera vez", valor: como, cambiar: setComo, opciones: [['enlace', 'Con un enlace'], ['clave', 'Le pongo contraseña']] }), como === 'enlace' && _jsxs("small", { className: "nota", children: ["Se lo mandas por WhatsApp y elige su contrase\u00F1a", google ? ' o entra con Google' : '', "."] })] })] })), como === 'clave' && _jsxs("label", { children: [_jsx("span", { children: "Contrase\u00F1a, de ocho letras o m\u00E1s" }), _jsx("input", { type: primero ? 'password' : 'text', value: clave, onChange: (e) => setClave(e.target.value), autoComplete: "new-password", autoCapitalize: "none", spellCheck: false })] })] }) }));
}
function Enlace({ enlace, de, cerrar }) {
    return (_jsx(Dialogo, { titulo: `El enlace de ${de.nombre}`, cerrar: cerrar, ancho: 480, pie: _jsxs(_Fragment, { children: ['share' in navigator && _jsxs("button", { type: "button", onClick: () => void navigator.share({ title: 'Editor del cantoral', text: 'Tu enlace para entrar en el editor del cantoral:', url: enlace }).catch(() => { }), children: [_jsx(Share2, { size: 17 }), "Compartir"] }), _jsxs("button", { type: "button", className: "principal", onClick: () => void copiar(enlace), children: [_jsx(Copy, { size: 17 }), "Copiar"] })] }), children: _jsxs("div", { className: "campos-dialogo una", children: [_jsx("input", { readOnly: true, value: enlace, "aria-label": "Enlace", onFocus: (e) => e.target.select() }), _jsxs("p", { className: "nota", children: ["Vale una vez y durante siete d\u00EDas. M\u00E1ndaselo solo a ", de.nombre, ": quien lo abra, entra."] })] }) }));
}
/** El de repartir: se pone una vez, y sale el mensaje para mandarlo. */
function Comun({ hay, cerrar }) {
    const [usuario, setUsuario] = useState(hay?.usuario ?? 'cantoral');
    const [clave, setClave] = useState('');
    const [puesta, setPuesta] = useState('');
    const [va, setVa] = useState(false);
    const web = `${location.origin}${location.pathname}`;
    const mensaje = `Entra en el editor del cantoral: ${web}\nUsuario: ${usuario}\n${puesta ? `Contraseña: ${puesta}\n` : ''}Al entrar te ofrece crearte tu propio usuario.`;
    const manda = (e) => {
        e.preventDefault();
        setVa(true);
        (hay ? cambiarUsuario(hay.id, { clave, activo: true }) : darAcceso({ nombre: usuario, usuario, correo: '', rol: 'colaborador', clave, comun: true })).then(() => setPuesta(clave), avisarFallo).finally(() => setVa(false));
    };
    const listo = !!puesta || (!!hay && !clave);
    return (_jsx(Dialogo, { titulo: "Usuario para repartir", cerrar: cerrar, ancho: 480, pie: listo
            ? _jsxs(_Fragment, { children: ['share' in navigator && _jsxs("button", { type: "button", onClick: () => void navigator.share({ text: mensaje }).catch(() => { }), children: [_jsx(Share2, { size: 17 }), "Compartir"] }), _jsxs("button", { type: "button", className: "principal", onClick: () => void copiar(mensaje), children: [_jsx(Copy, { size: 17 }), "Copiar el mensaje"] })] })
            : _jsx("button", { type: "submit", form: "comun", className: "principal", disabled: va || usuario.length < 2 || clave.length < 8, children: hay ? 'Cambiar la contraseña' : 'Crearlo' }), children: _jsxs("form", { id: "comun", className: "campos-dialogo una", onSubmit: manda, children: [!puesta && _jsxs(_Fragment, { children: [!hay && _jsxs("label", { children: [_jsx("span", { children: "Usuario" }), _jsx("input", { value: usuario, onChange: (e) => setUsuario(e.target.value.toLowerCase().replace(/\s/g, '')), autoComplete: "off", autoCapitalize: "none", spellCheck: false })] }), _jsxs("label", { children: [_jsx("span", { children: hay ? 'Otra contraseña, si quieres cambiarla' : 'Contraseña, de ocho letras o más' }), _jsx("input", { "data-foco": true, value: clave, onChange: (e) => setClave(e.target.value), autoComplete: "off", autoCapitalize: "none", spellCheck: false })] })] }), listo && _jsxs("div", { className: "campo", children: [_jsx("span", { children: "El mensaje para mandar" }), _jsx("p", { className: "mensaje", children: mensaje }), !puesta && _jsx("small", { className: "nota", children: "La contrase\u00F1a no se guarda a la vista: d\u00EDsela t\u00FA, o pon otra aqu\u00ED." })] }), !listo && _jsx("p", { className: "nota", children: hay ? 'Al cambiarla sale quien esté dentro con él. Las cuentas propias siguen igual.' : 'Solo sirve para proponer cambios. Las cuentas que se creen con él empiezan igual, y tú decides quién edita.' })] }) }));
}
function OtraClave({ de, cerrar }) {
    const [clave, setClave] = useState('');
    return (_jsx(Dialogo, { titulo: `Otra contraseña para ${de.nombre}`, cerrar: cerrar, ancho: 420, pie: _jsx("button", { type: "submit", form: "otra", className: "principal", disabled: clave.length < 8, children: "Ponerla" }), children: _jsx("form", { id: "otra", className: "campos-dialogo una", onSubmit: (e) => { e.preventDefault(); cambiarUsuario(de.id, { clave }).then(() => { avisar(`Contraseña puesta. ${de.nombre} tendrá que volver a entrar.`); cerrar(); }, avisarFallo); }, children: _jsxs("label", { children: [_jsx("span", { children: "De ocho letras o m\u00E1s" }), _jsx("input", { value: clave, onChange: (e) => setClave(e.target.value), autoComplete: "new-password", autoCapitalize: "none", spellCheck: false })] }) }) }));
}
