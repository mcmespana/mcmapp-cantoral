import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Los ajustes, cada cosa en su sitio: `#/ajustes/<parte>`. */
import { Archive, ArrowLeft, Download, KeyRound, Keyboard, MonitorDown, Palette, Sparkles, Trash2, UserRound, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { almacen, pedir, useAlmacen } from '../almacen';
import { ignoradas, useFuentes } from '../fuentes';
import { tinte } from '../colores';
import { avisar, avisarFallo, enlace, ir, useAjuste, useAncho } from '../navegar';
import { SECCIONES } from '../secciones';
import { archivar } from './Importar';
import { mandaAqui, useSesion } from '../sesion';
import { Aplicacion } from './Instalada';
import { Cabecera, cuantas, Pestanas } from './piezas';
import { ClaveClaude, FilaClave, Sistema } from './Sistema';
import { MiCuenta, Usuarios } from './Usuarios';
const mb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const ESFUERZO = { low: 'Rápido', medium: 'Normal', high: 'A fondo', xhigh: 'Muy a fondo', max: 'Todo lo que pueda' };
const PARTES = {
    cuenta: { nombre: 'Tu cuenta', de: 'Contraseña y salir', Icono: UserRound },
    aspecto: { nombre: 'Aspecto', de: 'Tema, acordes y tamaño', Icono: Palette },
    aplicacion: { nombre: 'Aplicación', de: 'Instalar y sin conexión', Icono: MonitorDown },
    gente: { nombre: 'Quién entra', de: 'Usuarios y permisos', Icono: Users },
    ia: { nombre: 'Inteligencia artificial', de: 'Modelo y clave de Claude', Icono: Sparkles },
    sistema: { nombre: 'Configuración del sistema', de: 'Google, GitHub, correo y claves', Icono: KeyRound },
    publicaciones: { nombre: 'Publicaciones', de: 'Por dónde va lo publicado', Icono: SECCIONES.publicaciones.Icono },
    copias: { nombre: 'Copias', de: 'Descargar y recuperar', Icono: Archive },
    atajos: { nombre: 'Atajos', de: 'Para ir más rápido', Icono: Keyboard },
};
/** Las partes que ya no están, y dónde ha quedado lo suyo. */
const ANTES = { publicar: ['publicaciones', ''], publicaciones: ['publicaciones', ''], correo: ['ajustes', 'sistema/correo'], grabaciones: ['ajustes', 'sistema/youtube'] };
/** A la izquierda, de qué va cada parte; en el móvil, primero la lista y luego la parte. */
export function Ajustes({ parte: pedido }) {
    const [parte, dentro = ''] = pedido.split('/');
    useEffect(() => { const a = ANTES[parte]; if (a)
        ir(a[0], a[1], true); }, [parte]);
    const sesion = useSesion();
    const movil = useAncho() < 760;
    const propone = sesion.yo?.rol === 'colaborador';
    const manda = mandaAqui(sesion);
    const hay = Object.keys(PARTES).filter((k) => (k === 'gente' || k === 'sistema' ? manda : k === 'ia' || k === 'publicaciones' ? !propone : k === 'cuenta' ? !!sesion.yo || sesion.prueba : k !== 'atajos' || !movil));
    const pedida = hay.find((k) => k === parte && k !== 'publicaciones');
    const cual = pedida ?? (movil ? undefined : hay[0]);
    return (_jsxs("div", { className: "pagina", children: [_jsx(Cabecera, { seccion: "ajustes", antes: movil && cual && _jsx("a", { className: "boton icono", href: enlace('ajustes'), "aria-label": "Todos los ajustes", children: _jsx(ArrowLeft, { size: 20 }) }) }), _jsxs("div", { className: "con-indice", children: [(!movil || !cual) && (_jsx("nav", { className: "indice tinte", style: tinte(SECCIONES.ajustes.color), "aria-label": "Ajustes", children: hay.map((k) => { const { nombre, de, Icono } = PARTES[k]; return _jsxs("a", { href: k === 'publicaciones' ? enlace(k) : enlace('ajustes', k), "aria-current": k === cual ? 'page' : undefined, children: [_jsx(Icono, { size: 20 }), _jsxs("span", { children: [nombre, _jsx("small", { children: de })] })] }, k); }) })), cual && (_jsx("div", { className: "rollo ajustes", children: cual === 'cuenta' ? _jsx(MiCuenta, {}) : cual === 'aspecto' ? _jsx(Aspecto, {}) : cual === 'aplicacion' ? _jsx(Aplicacion, {}) : cual === 'gente' ? _jsx(Usuarios, {}) : cual === 'ia' ? _jsx(AjustesIa, { manda: manda, prueba: sesion.prueba, abierta: dentro === 'clave' })
                            : cual === 'sistema' ? _jsx(Sistema, { abierta: dentro }) : cual === 'copias' ? _jsx(LasCopias, { propone: propone }) : _jsx(Atajos, {}) }, cual))] })] }));
}
function Aspecto() {
    const [notacion, setNotacion] = useAjuste('notacion', 'ES');
    const [tema, setTema] = useAjuste('tema', 'aparato');
    const [letra, setLetra] = useAjuste('letra', 'normal');
    const [junta, setJunta] = useAjuste('junta', false);
    const [oir, setOir] = useAjuste('oir-acordes', true);
    const [melodia, setMelodia] = useAjuste('melodia', true);
    return (_jsxs("section", { children: [_jsx("h2", { children: "Aspecto" }), _jsx("p", { children: "Solo cambia en este navegador." }), _jsxs("div", { className: "ajuste", children: [_jsx("span", { children: "Tema" }), _jsx(Pestanas, { nombre: "Tema", valor: tema, cambiar: setTema, opciones: [['aparato', 'Como el aparato'], ['claro', 'Claro'], ['oscuro', 'Oscuro']] })] }), _jsxs("div", { className: "ajuste", children: [_jsx("span", { children: "Acordes" }), _jsx(Pestanas, { nombre: "Acordes", valor: notacion, cambiar: setNotacion, opciones: [['ES', 'Do Re Mi'], ['EN', 'C D E']] })] }), _jsxs("div", { className: "ajuste", children: [_jsx("span", { children: "Letra de la canci\u00F3n" }), _jsx(Pestanas, { nombre: "Letra de la canci\u00F3n", valor: letra, cambiar: setLetra, opciones: [['normal', 'Normal'], ['grande', 'Grande']] })] }), _jsxs("label", { className: "ajuste", children: [_jsxs("span", { children: ["L\u00EDneas m\u00E1s juntas", _jsx("small", { className: "debajo", children: "Para ver m\u00E1s canci\u00F3n de una vez al editar." })] }), _jsx("input", { type: "checkbox", checked: junta, onChange: (e) => setJunta(e.target.checked) })] }), _jsxs("label", { className: "ajuste", children: [_jsxs("span", { children: ["Que suenen los acordes al ponerlos", _jsx("small", { className: "debajo", children: "Mientras corriges con la grabaci\u00F3n." })] }), _jsx("input", { type: "checkbox", checked: oir, onChange: (e) => setOir(e.target.checked) })] }), _jsxs("label", { className: "ajuste", children: [_jsxs("span", { children: ["Melod\u00EDa al entrar", _jsx("small", { className: "debajo", children: "La del xil\u00F3fono, despu\u00E9s de la contrase\u00F1a." })] }), _jsx("input", { type: "checkbox", checked: melodia, onChange: (e) => setMelodia(e.target.checked) })] })] }));
}
function LasCopias({ propone }) {
    const { modo, cat, nube } = useAlmacen();
    useFuentes();
    const fuera = Object.entries(ignoradas());
    const bajarTodo = () => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.fromEntries(cat.archivos), null, 1)], { type: 'application/json' }));
        a.download = `cantoral-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    return (_jsxs(_Fragment, { children: [_jsxs("section", { children: [_jsx("h2", { children: "Copias" }), _jsxs("div", { className: "ajuste", children: [_jsxs("span", { children: ["Todo el cantoral en un archivo", _jsx("small", { className: "debajo", children: "Con lo que no hayas publicado." })] }), _jsxs("button", { type: "button", onClick: bajarTodo, children: [_jsx(Download, { size: 17 }), "Descargar"] })] }), modo === 'servidor' && !nube && !propone && _jsx(CopiasViejas, {})] }), fuera.length > 0 && (_jsxs("section", { children: [_jsx("h2", { children: "Canciones que no quisiste" }), _jsx("ul", { children: fuera.map(([k, v]) => _jsxs("li", { className: "ajuste", children: [_jsx("span", { children: v.title || k }), _jsx("button", { type: "button", onClick: () => archivar([{ clave: k, titulo: v.title || k }], false), children: "Volver a ponerla" })] }, k)) })] }))] }));
}
const Atajos = () => (_jsxs("section", { children: [_jsx("h2", { children: "Atajos" }), _jsx("dl", { className: "atajos", children: [['Ctrl K o /', 'Ir a cualquier canción o sitio'], ['Ctrl Z', 'Deshacer, lo que sea'], ['Ctrl S', 'Publicar'], ['Alt RePág y AvPág', 'Canción anterior y siguiente'], ['Mayús y clic', 'Elegir varias seguidas'], ['Alt ↑ ↓', 'Subir o bajar un verso, o una canción en un repertorio'], ['Alt ← →', 'Mover un acorde de sílaba (con Mayús, de letra), o todos los de lo marcado'], ['1 a 9', 'Poner en la sílaba ese acorde de los de abajo'], ['Ctrl D', 'Duplicar los versos marcados'], ['Ctrl Intro', 'Línea en blanco debajo'], ['Ctrl C, X y V', 'Copiar, cortar y pegar versos, secciones o un acorde, también de otra web'], ['Mayús ↑ ↓', 'Marcar versos (Ctrl A, todos)'], ['Mayús Intro', 'Escribiendo la letra, partir el verso'], ['Retroceso al principio', 'Escribiendo la letra, juntarlo con el de arriba']].map(([t, q]) => _jsxs("div", { children: [_jsx("dt", { children: t }), _jsx("dd", { children: q })] }, t)) })] }));
/** Los que se siguen solos: siempre el último que haya. */
const SIGUE = { sonnet: 'Sonnet, el último', opus: 'Opus, el último' };
function AjustesIa({ manda, prueba, abierta }) {
    const [ia, setIa] = useState(null);
    const [modelos, setModelos] = useState([]);
    const [estado, setEstado] = useState(null);
    /** Pedir los modelos no gasta nada, y dice si la clave vale. */
    const comprobar = (deVerdad) => pedir(`/api/ai/models${deVerdad ? '?force=1' : ''}`).then((m) => {
        setModelos(m.models.filter((x) => x.structured));
        if (deVerdad)
            setEstado({ bien: true, texto: 'Funciona.' });
    }, (e) => setEstado({ bien: false, texto: e.message }));
    const llega = (r) => {
        setIa(r);
        setEstado(null);
        almacen.ia = r.enabled;
        if (r.enabled && !prueba)
            void comprobar(false);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => { pedir('/api/ai/status').then(llega, avisarFallo); }, []);
    const pon = (x) => {
        if (prueba)
            return avisar('En la prueba esto se ve, pero no se guarda.');
        pedir('/api/ai/settings', x).then(setIa, avisarFallo);
    };
    if (!ia)
        return null;
    const cerrar = () => ir('ajustes', 'ia', true);
    // Vienen de más nuevo a más viejo.
    const ahora = modelos.find((m) => (SIGUE[ia.model] ? m.line === ia.model : m.id === ia.model));
    return (_jsxs("section", { children: [_jsx("h2", { children: "Inteligencia artificial" }), _jsx("p", { children: "Lee canciones de una foto o un PDF, y repasa acordes, estribillos y erratas. Siempre te ense\u00F1a los cambios." }), ia.missing === 'package' && _jsx("p", { className: "aviso-malo", children: "La clave est\u00E1, pero al servidor le falta un paquete: hay que rehacer la imagen del contenedor." }), manda && _jsx("ul", { children: _jsx(FilaClave, { cual: "claude", puesta: ia.key?.end ? `Acaba en ${ia.key.end}` : '', abre: enlace('ajustes', 'ia/clave') }) }), manda && abierta && _jsx(ClaveClaude, { ia: ia, prueba: prueba, cerrar: cerrar, hecho: (r) => { llega(r); cerrar(); } }), !manda && !ia.enabled && _jsx("p", { children: "Todav\u00EDa no est\u00E1 puesta. La pone quien administra." }), (ia.enabled || prueba) && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ajuste", children: [_jsxs("label", { htmlFor: "modelo-ia", children: ["Modelo", _jsxs("small", { className: "debajo", children: [SIGUE[ia.model] && ahora ? `Ahora, ${ahora.name}. ` : '', "Opus es m\u00E1s fuerte y cuesta el doble."] })] }), _jsxs("select", { id: "modelo-ia", value: ia.model, onChange: (e) => pon({ model: e.target.value }), children: [Object.entries(SIGUE).map(([k, n]) => _jsx("option", { value: k, children: n }, k)), !SIGUE[ia.model] && !modelos.some((m) => m.id === ia.model) && _jsx("option", { value: ia.model, children: ia.model }), modelos.map((m) => _jsxs("option", { value: m.id, children: [m.name, ", fijo"] }, m.id))] })] }), _jsxs("div", { className: "ajuste", children: [_jsx("label", { htmlFor: "esfuerzo-ia", children: "Cu\u00E1nto se lo piensa" }), _jsx("select", { id: "esfuerzo-ia", value: ia.effort, onChange: (e) => pon({ effort: e.target.value }), children: ia.efforts.filter((x) => !ahora?.efforts.length || ahora.efforts.includes(x) || x === ia.effort).map((x) => _jsx("option", { value: x, children: ESFUERZO[x] ?? x }, x)) })] }), _jsxs("label", { className: "ajuste", children: [_jsx("span", { children: "Corregir sola lo que pegues en A\u00F1adir" }), _jsx("input", { type: "checkbox", checked: ia.auto, onChange: (e) => pon({ auto: e.target.checked }) })] }), !prueba && _jsxs("div", { className: "ajuste", children: [_jsx("span", { role: "status", children: estado ? _jsx("span", { className: estado.bien ? 'dice-bien' : 'dice-mal', children: estado.texto }) : 'Comprobar que funciona, sin gastar' }), _jsx("button", { type: "button", onClick: () => { setEstado(null); void comprobar(true); }, children: "Comprobar" })] })] }))] }));
}
function CopiasViejas() {
    const [c, setC] = useState(null);
    const mira = () => pedir('/api/backups').then(setC, () => { });
    useEffect(() => { void mira(); }, []);
    if (!c?.sessions.length)
        return null;
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ajuste", children: [_jsxs("span", { children: ["El gestor de antes guard\u00F3 ", cuantas(c.sessions.length, 'copia', 'copias'), " en el servidor (", mb(c.total_size_bytes), "). Lo publicado ya tiene su historial en cada canci\u00F3n."] }), c.sessions.length > 5 && _jsxs("button", { type: "button", className: "peligro", onClick: () => pedir('/api/backups/cleanup', { keep_last: 5 }).then((r) => { avisar(`${cuantas(r.deleted.length, 'copia borrada', 'copias borradas')}.`); void mira(); }, avisarFallo), children: [_jsx(Trash2, { size: 17 }), "Dejar las 5 \u00FAltimas"] })] }), _jsxs("details", { children: [_jsx("summary", { children: "Ver las copias" }), _jsx("ul", { children: c.sessions.map((s) => _jsxs("li", { className: "ajuste", children: [_jsxs("span", { children: [s.id.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d).*/, '$3/$2/$1 a las $4:$5'), " ", _jsx("small", { children: mb(s.size_bytes) })] }), _jsx("button", { type: "button", className: "icono", "aria-label": "Borrar esta copia", onClick: () => pedir(`/api/backups/${s.id}`, undefined, 'DELETE').then(mira, avisarFallo), children: _jsx(Trash2, { size: 17 }) })] }, s.id)) })] })] }));
}
