import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Lo que conecta el editor con lo de fuera: una fila por clave, y al tocarla, su ventana (`#/ajustes/sistema/<clave>`). */
import { Check, Copy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { cargarGrabaciones, useGrabaciones } from '../grabaciones';
import { avisar, avisarFallo, copiar, enlace, ir } from '../navegar';
import { ponerGoogle, useSesion, verUsuarios, vueltaDeGoogle } from '../sesion';
import { Dialogo } from './piezas';
const CUALES = ['claude', 'google', 'github', 'youtube', 'correo'];
const NOMBRES = {
    claude: ['Claude', 'Lee fotos y repasa canciones.'],
    google: ['Entrar con Google', 'Para no usar contraseña.'],
    github: ['GitHub', 'Lleva a las apps lo que publicas.'],
    youtube: ['YouTube', 'Busca las grabaciones que faltan.'],
    correo: ['Correo del buzón', 'Lo que le manden sale en el Buzón.'],
};
const enPrueba = () => avisar('En la prueba esto se ve, pero no se guarda.');
/** Una fila: qué es, si está puesta, y el botón que abre su ventana. */
export function FilaClave({ cual, puesta, abre }) {
    const [nombre, para] = NOMBRES[cual];
    return (_jsxs("li", { className: "ajuste clave", children: [_jsxs("span", { children: [nombre, _jsx("small", { className: "debajo", children: para })] }), _jsxs("span", { className: "botones", children: [puesta !== undefined && (puesta ? _jsxs("span", { className: "dice-bien", children: [_jsx(Check, { size: 17 }), puesta] }) : _jsx("span", { className: "falta", children: "Falta" })), puesta !== undefined && _jsx("a", { className: "boton", href: abre, "aria-label": `${puesta ? 'Cambiar' : 'Poner'}: ${nombre}`, children: puesta ? 'Cambiar' : 'Poner' })] })] }));
}
export function Sistema({ abierta }) {
    const { prueba, google } = useSesion();
    const { comparte } = useAlmacen();
    const g = useGrabaciones();
    const [ia, setIa] = useState(null);
    const [github, setGithub] = useState();
    const [correo, setCorreo] = useState();
    const mira = useCallback(() => {
        pedir('/api/ai/status').then(setIa, avisarFallo);
        if (comparte)
            pedir('/api/editor/envios').then((r) => setGithub(r.avisa), avisarFallo);
        if (prueba)
            setCorreo({ correo: '', reenvio: '' });
        else
            pedir('/api/correo/ajustes').then(setCorreo, avisarFallo);
    }, [comparte, prueba]);
    useEffect(mira, [mira]);
    const cerrar = () => ir('ajustes', 'sistema', true);
    const hecho = () => { mira(); cerrar(); };
    const puesta = {
        claude: ia ? (ia.key?.end ? `Acaba en ${ia.key.end}` : '') : undefined,
        google: google ? 'Puesto' : '',
        github: github === undefined ? undefined : github ? 'Puesta' : '',
        youtube: g.cargado ? (g.clave ? 'Puesta' : '') : undefined,
        correo: correo?.correo,
    };
    const hay = CUALES.filter((k) => k !== 'github' || comparte);
    return (_jsxs("section", { children: [_jsx("h2", { children: "Configuraci\u00F3n del sistema" }), _jsx("p", { children: "Las claves se guardan en el servidor y no se vuelven a ense\u00F1ar." }), _jsx("ul", { children: hay.map((k) => _jsx(FilaClave, { cual: k, puesta: puesta[k], abre: enlace('ajustes', `sistema/${k}`) }, k)) }), abierta === 'claude' && ia && _jsx(ClaveClaude, { ia: ia, prueba: prueba, cerrar: cerrar, hecho: hecho }), abierta === 'google' && _jsx(Google, { puesto: google, cerrar: cerrar }), abierta === 'github' && comparte && _jsx(GitHub, { puesta: !!github, cerrar: cerrar, hecho: hecho }), abierta === 'youtube' && g.cargado && _jsx(Youtube, { puesta: g.clave, prueba: prueba, cerrar: cerrar }), abierta === 'correo' && correo !== undefined && _jsx(Correo, { puesto: correo, prueba: prueba, cerrar: cerrar, hecho: mira })] }));
}
/** Lo que tienen todas igual: los pasos, los campos, probar y guardar, y quitar. */
function Ventana({ titulo, pasos, children, vale, va, guardar, quitar, cerrar }) {
    return (_jsx(Dialogo, { titulo: titulo, cerrar: cerrar, ancho: 540, pie: _jsxs(_Fragment, { children: [quitar && _jsx("button", { type: "button", className: "peligro", disabled: va, onClick: quitar, children: "Quitar" }), _jsx("button", { type: "submit", form: "una-clave", className: "principal", disabled: va || !vale, children: va ? 'Probando…' : 'Guardar' })] }), children: _jsxs("form", { id: "una-clave", className: "campos-dialogo una", onSubmit: (e) => { e.preventDefault(); guardar(); }, children: [_jsx("ol", { className: "pasos", children: pasos }), children] }) }));
}
const Fuera = ({ a, children }) => _jsx("a", { href: a, target: "_blank", rel: "noreferrer", children: children });
export function ClaveClaude({ ia, prueba, cerrar, hecho }) {
    const [clave, setClave] = useState('');
    const [va, setVa] = useState(false);
    const pon = async (key) => {
        if (prueba)
            return enPrueba();
        setVa(true);
        try {
            const r = await pedir('/api/ai/settings', { key });
            almacen.ia = r.enabled;
            // Pedir los modelos no gasta nada, y dice si la clave vale.
            const mal = key && r.enabled ? await pedir('/api/ai/models?force=1').then(() => '', (e) => e.message) : '';
            avisar(mal ? `Guardada, pero no funciona: ${mal}` : key ? 'Funciona.' : 'Clave quitada.', undefined, !!mal);
            hecho(r);
        }
        catch (e) {
            avisarFallo(e);
        }
        finally {
            setVa(false);
        }
    };
    return (_jsx(Ventana, { titulo: "Clave de Claude", cerrar: cerrar, va: va, vale: !!clave.trim(), guardar: () => void pon(clave.trim()), quitar: ia.key?.where === 'settings' ? () => void pon('') : undefined, pasos: _jsxs(_Fragment, { children: [_jsxs("li", { children: ["Crea una clave en la ", _jsx(Fuera, { a: "https://platform.claude.com/settings/keys", children: "consola de Claude" }), "."] }), _jsx("li", { children: "Ponle all\u00ED un tope de gasto al mes." }), _jsx("li", { children: "P\u00E9gala aqu\u00ED." })] }), children: _jsxs("label", { children: [_jsx("span", { children: "Clave" }), _jsx("input", { "data-foco": true, type: "password", autoComplete: "off", value: clave, onChange: (e) => setClave(e.target.value), placeholder: "sk-ant-\u2026" })] }) }));
}
function Google({ puesto, cerrar }) {
    const [antes, setAntes] = useState('');
    const [gid, setGid] = useState('');
    const [secreto, setSecreto] = useState('');
    const [va, setVa] = useState(false);
    useEffect(() => { if (puesto)
        verUsuarios().then((r) => { setAntes(r.google); setGid((x) => x || r.google); }, avisarFallo); }, [puesto]);
    const pon = (id, s, dicho) => {
        setVa(true);
        ponerGoogle(id, s).then(() => { avisar(dicho); cerrar(); }, avisarFallo).finally(() => setVa(false));
    };
    return (_jsxs(Ventana, { titulo: "Entrar con Google", cerrar: cerrar, va: va, vale: !!gid.trim() && (!!secreto.trim() || (!!antes && gid.trim() !== antes)), guardar: () => pon(gid.trim(), secreto.trim(), 'Hecho. Pruébalo en otra ventana antes de cerrar esta.'), quitar: antes ? () => { if (confirm('¿Quitar la entrada con Google? Quien entra así necesitará una contraseña.'))
            pon('', '', 'Ya no se entra con Google.'); } : undefined, pasos: _jsxs(_Fragment, { children: [_jsxs("li", { children: ["En las ", _jsx(Fuera, { a: "https://console.cloud.google.com/apis/credentials", children: "credenciales de Google Cloud" }), ", crea un \u00ABID de cliente de OAuth\u00BB de aplicaci\u00F3n web."] }), _jsxs("li", { children: ["En \u00ABURI de redireccionamiento\u00BB pega esto: ", _jsxs("span", { className: "copia", children: [_jsx("code", { children: vueltaDeGoogle() }), _jsx("button", { type: "button", className: "icono", "aria-label": "Copiar la direcci\u00F3n", onClick: () => void copiar(vueltaDeGoogle()), children: _jsx(Copy, { size: 17 }) })] })] }), _jsx("li", { children: "Trae aqu\u00ED el ID y el secreto." })] }), children: [_jsxs("label", { children: [_jsx("span", { children: "ID de cliente" }), _jsx("input", { value: gid, onChange: (e) => setGid(e.target.value), autoComplete: "off", spellCheck: false, placeholder: "\u2026.apps.googleusercontent.com" })] }), _jsxs("label", { children: [_jsx("span", { children: "Secreto" }), _jsx("input", { type: "password", value: secreto, onChange: (e) => setSecreto(e.target.value), autoComplete: "off", placeholder: antes ? 'El que ya está puesto' : '' })] })] }));
}
const CLAVE_GITHUB = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
    name: 'Editor del cantoral', description: 'Avisar a GitHub al publicar', target_name: 'mcmespana', expires_in: '366', actions: 'write',
})}`;
function GitHub({ puesta, cerrar, hecho }) {
    const [clave, setClave] = useState('');
    const [va, setVa] = useState(false);
    const pon = () => {
        setVa(true);
        pedir('/api/editor/github', { token: clave.trim() }, 'PUT').then(() => {
            avisar('Funciona.', { titulo: 'Ver publicaciones', hacer: () => ir('publicaciones') });
            hecho();
        }, avisarFallo).finally(() => setVa(false));
    };
    return (_jsx(Ventana, { titulo: "Clave de GitHub", cerrar: cerrar, va: va, vale: clave.trim().length >= 20, guardar: pon, pasos: _jsxs(_Fragment, { children: [_jsxs("li", { children: [_jsx(Fuera, { a: CLAVE_GITHUB, children: "Abre GitHub" }), ": ya va casi todo relleno."] }), _jsxs("li", { children: ["En \u00ABRepository access\u00BB, \u00ABOnly select repositories\u00BB, marca ", _jsx("strong", { children: "mcmapp-cantoral" }), "."] }), _jsx("li", { children: "Pulsa \u00ABGenerate token\u00BB y p\u00E9gala aqu\u00ED. Dura un a\u00F1o." })] }), children: _jsxs("label", { children: [_jsx("span", { children: "Clave" }), _jsx("input", { "data-foco": true, type: "password", value: clave, onChange: (e) => setClave(e.target.value), autoComplete: "off", placeholder: puesta ? 'Otra, para cambiarla' : 'github_pat_…' })] }) }));
}
/** La clave con la que se buscan solas las grabaciones que faltan. */
function Youtube({ puesta, prueba, cerrar }) {
    const [clave, setClave] = useState('');
    const [va, setVa] = useState(false);
    const pon = (nueva) => {
        if (prueba)
            return enPrueba();
        setVa(true);
        pedir('/api/grabaciones/clave', { clave: nueva }, 'PUT').then(async () => {
            await cargarGrabaciones(true);
            avisar(nueva ? 'Funciona. Ya se pueden buscar las que faltan.' : 'Clave quitada.', nueva ? { titulo: 'Buscarlas', hacer: () => ir('grabaciones') } : undefined);
            cerrar();
        }).catch(avisarFallo).finally(() => setVa(false));
    };
    return (_jsx(Ventana, { titulo: "Clave de YouTube", cerrar: cerrar, va: va, vale: clave.trim().length >= 20, guardar: () => pon(clave), quitar: puesta ? () => pon('') : undefined, pasos: _jsxs(_Fragment, { children: [_jsxs("li", { children: [_jsx(Fuera, { a: "https://console.cloud.google.com/apis/library/youtube.googleapis.com", children: "Abre esta p\u00E1gina de Google" }), " y pulsa \u00ABHabilitar\u00BB."] }), _jsxs("li", { children: ["En las ", _jsx(Fuera, { a: "https://console.cloud.google.com/apis/credentials", children: "credenciales" }), ", crea una \u00ABClave de API\u00BB."] }), _jsx("li", { children: "P\u00E9gala aqu\u00ED. Es gratis." })] }), children: _jsxs("label", { children: [_jsx("span", { children: "Clave" }), _jsx("input", { "data-foco": true, type: "password", value: clave, onChange: (e) => setClave(e.target.value), autoComplete: "off", placeholder: "AIza\u2026" })] }) }));
}
/** Lo que llega al correo de la casa se reenvía a Resend, y de ahí al Buzón. Primero la clave; luego, la redirección. */
function Correo({ puesto, prueba, cerrar, hecho }) {
    const [correo, setCorreo] = useState(puesto.correo || 'cantoral@movimientoconsolacion.com');
    const [reenvio, setReenvio] = useState(puesto.reenvio);
    const [clave, setClave] = useState('');
    const [va, setVa] = useState(false);
    const [cambia, setCambia] = useState(!puesto.correo);
    const pon = (x) => {
        if (prueba)
            return enPrueba();
        setVa(true);
        pedir('/api/correo/ajustes', x).then((r) => {
            avisar(r.correo ? 'Funciona. Falta la redirección.' : 'Ya no se lee ese correo.');
            hecho();
            if (r.correo)
                setCambia(false);
            else
                cerrar();
        }, avisarFallo).finally(() => setVa(false));
    };
    if (!cambia) {
        return (_jsx(Dialogo, { titulo: "Correo del buz\u00F3n", cerrar: cerrar, ancho: 540, pie: _jsxs(_Fragment, { children: [_jsx("button", { type: "button", onClick: () => setCambia(true), children: "Cambiar la clave" }), _jsx("button", { type: "button", className: "principal", onClick: () => ir('buzon', 'correo'), children: "Ver el Buz\u00F3n" })] }), children: _jsxs("div", { className: "campos-dialogo una", children: [_jsxs("p", { children: ["Resend ya est\u00E1. Queda reenviar ", _jsx("strong", { children: puesto.correo }), ", si no lo has hecho:"] }), _jsxs("ol", { className: "pasos", children: [_jsxs("li", { children: ["Entra en esa cuenta y abre ", _jsx(Fuera, { a: "https://mail.google.com/mail/#settings/fwdandpop", children: "su redirecci\u00F3n en Gmail" }), ". A\u00F1ade esta direcci\u00F3n: ", _jsxs("span", { className: "copia", children: [_jsx("code", { children: puesto.reenvio }), _jsx("button", { type: "button", className: "icono", "aria-label": "Copiar la direcci\u00F3n", onClick: () => void copiar(puesto.reenvio), children: _jsx(Copy, { size: 17 }) })] })] }), _jsx("li", { children: "En un minuto sale en el Buz\u00F3n un correo de Google. Pulsa \u00ABConfirmar la redirecci\u00F3n\u00BB." }), _jsx("li", { children: "Vuelve a Gmail, recarga, marca \u00ABReenviar una copia\u00BB y guarda." })] })] }) }));
    }
    return (_jsxs(Ventana, { titulo: "Correo del buz\u00F3n", cerrar: cerrar, va: va, vale: !!correo.trim() && !!reenvio.trim() && (!!puesto.correo || !!clave.trim()), guardar: () => pon({ correo: correo.trim(), reenvio: reenvio.trim(), clave: clave.trim() }), quitar: puesto.correo ? () => pon({ correo: '' }) : undefined, pasos: _jsxs(_Fragment, { children: [_jsxs("li", { children: ["En ", _jsx(Fuera, { a: "https://resend.com/api-keys", children: "Resend" }), ", crea una clave con \u00ABFull access\u00BB."] }), _jsxs("li", { children: ["En ", _jsx(Fuera, { a: "https://resend.com/emails/receiving", children: "Emails, Receiving" }), ", abre los tres puntos y copia \u00ABReceiving address\u00BB."] }), _jsx("li", { children: "Pega aqu\u00ED las dos cosas." })] }), children: [_jsxs("label", { children: [_jsx("span", { children: "Clave de Resend" }), _jsx("input", { "data-foco": true, type: "password", value: clave, onChange: (e) => setClave(e.target.value), autoComplete: "off", placeholder: puesto.correo ? 'La que ya está puesta' : 're_…' })] }), _jsxs("label", { children: [_jsx("span", { children: "Direcci\u00F3n de Resend" }), _jsx("input", { value: reenvio, onChange: (e) => setReenvio(e.target.value), autoComplete: "off", autoCapitalize: "none", spellCheck: false, placeholder: "\u2026.resend.app" })] }), _jsxs("label", { children: [_jsx("span", { children: "Correo al que escribe la gente" }), _jsx("input", { type: "email", value: correo, onChange: (e) => setCorreo(e.target.value), autoComplete: "off" })] })] }));
}
