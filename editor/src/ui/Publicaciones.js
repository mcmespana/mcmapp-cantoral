import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Lo que se ha ido publicando, y por dónde va cada cosa hasta las apps. */
import { Check, CloudUpload, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { almacen, COMO_VA, pedir, useAlmacen } from '../almacen';
import { ponerEnvio, useCompaneros } from '../companeros';
import { cargarFuentes } from '../fuentes';
import { avisar, avisarFallo, enlace, publicarSe, useAncho } from '../navegar';
import { mandaAqui, useSesion } from '../sesion';
import { Cabecera, cuantas, Vacio } from './piezas';
const PASOS = ['Guardado', 'GitHub avisado', 'En GitHub', 'En las apps'];
/** Cuántos pasos lleva. De lo que se para, solo se sabe seguro si llegó a GitHub. */
const LLEVA = { espera: 1, lanzado: 2, github: 3, listo: 4, fallo: 2, parado: 2 };
const REPO = 'https://github.com/mcmespana/mcmapp-cantoral';
const hora = (s) => new Date(s * 1000).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const nombre = (path) => almacen.cat.porPath.get(path)?.titulo
    ?? { 'songs/tags.json': 'Etiquetas', 'songs/indice.json': 'Categorías', 'packs/eventos.json': 'Eventos y ediciones', 'scripts/admin/import-ignored.json': 'Archivadas al traer' }[path]
    ?? `${path.startsWith('packs/') ? 'Repertorio ' : ''}${path.split('/').pop()?.replace(/\.(cho|json)$/, '').replace(/^\d+\s*\.\s*/, '')}`;
function Una({ e, reintentar }) {
    const mal = e.estado === 'espera' || e.estado === 'fallo' || e.estado === 'parado';
    const lleva = e.sha ? Math.max(3, LLEVA[e.estado]) : LLEVA[e.estado];
    const minutos = Math.max(1, Math.round((e.cambiado - e.cuando) / 60));
    return (_jsxs("li", { className: "envio", children: [_jsxs("header", { children: [_jsxs("div", { className: "tit", children: [_jsx("strong", { children: e.mensaje }), _jsx("small", { children: [e.quien, hora(e.cuando)].filter(Boolean).join(', ') })] }), e.estado === 'listo' && _jsxs("span", { className: "dice-bien", children: [_jsx(Check, { size: 17 }), "En las apps", _jsx("small", { children: minutos < 60 ? ` en ${cuantas(minutos, 'minuto', 'minutos')}` : '' })] })] }), e.estado !== 'listo' && (_jsxs(_Fragment, { children: [_jsx("ol", { className: mal ? 'camino mal' : 'camino', children: PASOS.map((p, i) => _jsx("li", { className: i < lleva ? 'hecho' : i === lleva ? 'toca' : '', "aria-current": i === lleva ? 'step' : undefined, children: _jsx("span", { children: p }) }, p)) }), mal && _jsx("p", { className: "dice-mal", role: "status", children: e.nota || (e.estado === 'parado' ? 'Hace más de diez minutos que GitHub no dice nada.' : COMO_VA[e.estado]) })] })), _jsxs("div", { className: "envio-pie", children: [_jsxs("details", { children: [_jsx("summary", { children: cuantas(e.archivos.length, 'cambio', 'cambios') }), _jsx("ul", { children: e.archivos.map((a) => _jsxs("li", { children: [a.borrada || !almacen.cat.porPath.has(a.path) ? nombre(a.path) : _jsx("a", { href: enlace('cancion', a.path.replace(/^songs\//, '')), children: nombre(a.path) }), a.borrada ? _jsx("small", { children: " borrada" }) : a.de && _jsx("small", { children: " cambia de sitio" })] }, a.path)) })] }), mal && _jsxs("button", { type: "button", className: "principal", onClick: reintentar, children: [_jsx(RefreshCw, { size: 17 }), "Volver a intentarlo"] }), (e.sha || e.url) && _jsx("a", { href: e.estado !== 'listo' && e.url ? e.url : e.sha ? `${REPO}/commit/${e.sha}` : e.url, target: "_blank", rel: "noreferrer", children: "Ver en GitHub" })] })] }));
}
export function Publicaciones() {
    const a = useAlmacen();
    const { envio } = useCompaneros();
    const manda = mandaAqui(useSesion());
    const [d, setD] = useState(null);
    const [fallo, setFallo] = useState('');
    const mira = useCallback(() => { if (a.comparte)
        pedir('/api/editor/envios').then((r) => { setD(r); setFallo(''); }, (e) => setFallo(e.message)); }, [a.comparte]);
    // El latido dice cuándo ha cambiado algo; aquí solo se vuelve a leer.
    useEffect(mira, [mira, envio?.id, envio?.estado]);
    const reintentar = () => {
        pedir('/api/editor/envios/reintentar', {}).then((r) => {
            setD(r);
            const malo = r.envios.find((e) => e.estado === 'espera');
            avisar(malo ? malo.nota : 'Allá va otra vez.', undefined, !!malo);
            ponerEnvio(envio);
        }, avisarFallo);
    };
    const pendientes = a.pendientes().length;
    const movil = useAncho() < 760; // Con sitio, el botón ya está arriba.
    return (_jsxs("div", { className: "pagina", children: [_jsxs(Cabecera, { seccion: "publicaciones", children: [_jsx("span", { className: "hueco-flex" }), movil && _jsxs("button", { type: "button", className: pendientes ? 'principal' : undefined, onClick: publicarSe, children: [_jsx(CloudUpload, { size: 18 }), pendientes ? `Publicar ${cuantas(pendientes, 'cambio', 'cambios')}` : 'Todo publicado'] })] }), _jsx("div", { className: "rollo envios", children: !a.comparte && a.modo === 'servidor' && !a.nube ? _jsx(Repositorio, {}) : !a.comparte ? _jsx(Vacio, { titulo: "Aqu\u00ED se publica directamente", children: _jsx("p", { children: "Lo que publicas sale en el momento, sin pasos por medio." }) }) : fallo ? _jsx("p", { className: "dice-mal", children: fallo }) : !d ? _jsx("p", { className: "nota", children: "Mirando\u2026" }) : (_jsxs(_Fragment, { children: [!d.avisa && _jsxs("p", { className: "aviso-malo", children: ["Falta la clave de GitHub: lo que publiques se guarda, pero no llega a las apps. ", manda ? _jsx("a", { href: enlace('ajustes', 'sistema/github'), children: "Ponerla" }) : 'La pone quien administra.'] }), d.envios.length ? _jsx("ul", { children: d.envios.map((e) => _jsx(Una, { e: e, reintentar: reintentar }, e.id)) })
                            : _jsx(Vacio, { titulo: "Todav\u00EDa no hay publicaciones", children: _jsx("p", { children: "Cuando pulses Publicar, aqu\u00ED ver\u00E1s por d\u00F3nde va hasta que est\u00E9 en las apps." }) })] })) })] }));
}
/** En el NAS se publica directamente: lo que hay que mirar es si va a la par con GitHub. */
function Repositorio() {
    const [g, setG] = useState(null);
    const [va, setVa] = useState('');
    const mira = () => pedir('/api/git/status?fetch=1').then(setG, () => { });
    useEffect(() => { void mira(); }, []);
    const traer = () => {
        setVa('Trayendo…');
        pedir('/api/git/pull', {}).then(async (r) => {
            if (r.changed) {
                await almacen.abrir();
                await cargarFuentes(true);
            }
            avisar(r.reloading ? 'Hay una versión nueva del editor: recarga en unos segundos.' : r.changed ? 'Cantoral al día.' : 'Ya estaba al día.');
            await mira();
        }).catch(avisarFallo).finally(() => setVa(''));
    };
    const json = () => {
        setVa('Generando…');
        pedir('/api/build-json', {}).then((r) => (r.ok ? avisar('songs.json generado.') : avisar(r.stderr?.trim().split('\n').at(-1) || 'No se ha podido generar.', undefined, true)), avisarFallo).finally(() => setVa(''));
    };
    return (_jsxs("section", { className: "ajustes", children: [_jsxs("div", { className: "ajuste", children: [_jsxs("span", { children: [!g ? 'Mirando…' : !g.ok ? 'No he podido mirar GitHub.' : [g.behind ? `Le faltan ${cuantas(g.behind, 'cambio', 'cambios')} de GitHub` : g.ahead ? `${cuantas(g.ahead, 'cambio', 'cambios')} sin subir` : 'Al día con GitHub', g.changed_count ? `${cuantas(g.changed_count, 'archivo', 'archivos')} a medias en el servidor` : ''].filter(Boolean).join(', '), g?.branch && g.branch !== 'main' && _jsxs("small", { children: [" (rama ", g.branch, ")"] })] }), _jsxs("button", { type: "button", disabled: !!va, onClick: traer, children: [_jsx(RefreshCw, { size: 17 }), va || 'Traer lo último'] })] }), _jsxs("div", { className: "ajuste", children: [_jsx("span", { children: "El archivo de las apps se genera solo al publicar. Aqu\u00ED, a mano." }), _jsx("button", { type: "button", disabled: !!va, onClick: json, children: "Generar songs.json" })] }), _jsxs("div", { className: "ajuste", children: [_jsx("span", { children: "El gestor de antes" }), _jsx("a", { className: "boton", href: "/", children: "Abrirlo" })] })] }));
}
