import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** El editor como aplicación: instalarlo, trabajar sin conexión y de qué versión es. */
import { MonitorDown, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { leerCopia } from '../copia';
import { actualizar, instalar, useInstalada } from '../instalada';
import { avisar } from '../navegar';
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const safari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
const firefox = /firefox/i.test(navigator.userAgent);
/** «hoy a las 17:20», «el 3 de enero a las 9:05». */
export function cuandoFue(ms, ahora = Date.now()) {
    const d = new Date(ms);
    const hora = d.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });
    const ayer = new Date(ahora);
    ayer.setDate(ayer.getDate() - 1);
    const dia = d.toDateString() === new Date(ahora).toDateString() ? 'hoy' : d.toDateString() === ayer.toDateString() ? 'ayer' : `el ${d.toLocaleDateString('es', { day: 'numeric', month: 'long' })}`;
    return `${dia} a las ${hora}`;
}
export const pedirInstalar = () => void instalar().then((si) => { if (si)
    avisar('Instalado. Ábrelo desde su icono cuando quieras.'); }).catch(() => { });
export function Aplicacion() {
    const { sePuede, instalada, nueva, lista } = useInstalada();
    const [copia, setCopia] = useState(null);
    useEffect(() => { void leerCopia().then((c) => setCopia(c ?? null)); }, []);
    const como = iOS ? _jsx(_Fragment, { children: "Pulsa el bot\u00F3n de compartir del navegador y elige \u00ABA\u00F1adir a pantalla de inicio\u00BB." })
        : safari ? _jsx(_Fragment, { children: "En el men\u00FA Archivo de Safari, elige \u00ABA\u00F1adir al Dock\u00BB." })
            : firefox ? _jsx(_Fragment, { children: "Firefox no siempre deja instalar webs. Con Chrome o Edge sale un bot\u00F3n aqu\u00ED." })
                : _jsx(_Fragment, { children: "B\u00FAscalo en el men\u00FA del navegador, como \u00ABInstalar\u00BB o \u00ABA\u00F1adir a pantalla de inicio\u00BB. Si ya lo tienes instalado, \u00E1brelo desde su icono." });
    return (_jsxs(_Fragment, { children: [_jsxs("section", { children: [_jsx("h2", { children: "El editor como aplicaci\u00F3n" }), _jsx("p", { children: "Con su icono y en su propia ventana, sin las barras del navegador. Es el mismo editor, siempre al d\u00EDa." }), _jsxs("div", { className: "ajuste", children: [_jsxs("span", { children: [instalada ? 'Lo estás usando instalado' : 'Instalarlo en este aparato', !instalada && !sePuede && _jsx("small", { className: "debajo", children: como })] }), sePuede && !instalada && _jsxs("button", { type: "button", className: "principal", onClick: pedirInstalar, children: [_jsx(MonitorDown, { size: 17 }), "Instalar"] })] }), nueva && _jsxs("div", { className: "ajuste", children: [_jsxs("span", { children: ["Hay una versi\u00F3n nueva del editor", _jsx("small", { className: "debajo", children: "Lo que tengas a medias sigue ah\u00ED." })] }), _jsxs("button", { type: "button", onClick: actualizar, children: [_jsx(RefreshCw, { size: 17 }), "Actualizar"] })] })] }), _jsxs("section", { children: [_jsx("h2", { children: "Sin conexi\u00F3n" }), _jsx("p", { children: "Puedes abrirlo y seguir corrigiendo. Lo que cambies se queda en este aparato, y al volver la conexi\u00F3n se junta solo con lo de los dem\u00E1s. Para publicar, leer fotos y las grabaciones s\u00ED hace falta conexi\u00F3n." }), _jsx("div", { className: "ajuste", children: _jsxs("span", { children: [lista && copia ? 'Preparado' : 'Todavía no está preparado', _jsx("small", { className: "debajo", children: lista && copia ? `Canciones guardadas ${cuandoFue(copia.cuando)}. Al salir de tu cuenta se borran de aquí.` : 'Se prepara solo al rato de abrir el editor.' })] }) })] })] }));
}
