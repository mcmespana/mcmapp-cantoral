import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Lo que hay sin publicar: qué cambia y quién lo ha tocado, quitar lo que no,
 * decidir lo que choca, y publicarlo (todo o una parte) o proponerlo.
 */
import { CloudUpload, Send, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { almacen, claveDe, COMO_VA, HayChoques, useAlmacen } from '../almacen';
import { ponerEnvio, useCompaneros } from '../companeros';
import { trozos } from '../motor/juntar';
import { arrastran } from '../motor/publicar';
import { abrirCancion, avisar, avisarFallo, deshacer, enlace, ir } from '../navegar';
import { proponer, verPropuestas } from '../propuestas';
import { useSesion } from '../sesion';
import { LineaCambio, nombreDe, QUE } from './Cambios';
import { cuantas, Dialogo } from './piezas';
function resumen(ps) {
    const canciones = ps.filter((p) => p.path.endsWith('.cho'));
    if (canciones.length === 1 && ps.length === 1)
        return `${QUE[canciones[0].tipo]}: ${nombreDe(canciones[0])}`;
    const n = (t) => canciones.filter((p) => t.includes(p.tipo)).length;
    const packs = ps.filter((p) => p.path.startsWith('packs/')).length;
    const partes = [
        [n(['nueva']), 'nuevas'], [n(['cambiada']), 'cambiadas'], [n(['movida']), 'recolocadas'], [n(['borrada']), 'borradas'],
    ].filter(([k]) => k).map(([k, t]) => `${k} ${t}`);
    return [partes.length ? `Canciones: ${partes.join(', ')}` : '', packs ? 'repertorios' : '', ps.some((p) => p.path === 'songs/tags.json') ? 'etiquetas' : ''].filter(Boolean).join('; ') || 'Cambios del editor';
}
/** Lo que hemos cambiado los dos: se elige trozo a trozo. */
function Decidir({ p }) {
    if (!p.choque)
        return null;
    const elige = (i, q) => almacen.decidir(p.path, i, q);
    if (p.choque.suyo === null) {
        return _jsxs("div", { className: "decide", children: [_jsx("p", { children: "Otra persona la ha borrado mientras la cambiabas." }), _jsxs("div", { className: "decide-botones", children: [_jsx("button", { type: "button", onClick: () => elige(0, 'mio'), children: "Que se quede" }), _jsx("button", { type: "button", className: "peligro", onClick: () => elige(0, 'suyo'), children: "Borrarla" })] })] });
    }
    const lineas = (ls) => (ls.join('').trim() ? ls.map((l, i) => _jsx("div", { children: l || ' ' }, i)) : _jsx("em", { children: "Lo quita" }));
    return trozos(p.choque, p.despues ?? '').map((t, i) => (_jsxs("div", { className: "decide", role: "group", "aria-label": `Decidir en ${nombreDe(p)}`, children: [_jsxs("div", { className: "decide-lados", children: [_jsxs("div", { children: [_jsx("strong", { children: "Lo tuyo" }), _jsx("pre", { children: lineas(t.mio) }), _jsx("button", { type: "button", onClick: () => elige(i, 'mio'), children: "Lo m\u00EDo" })] }), _jsxs("div", { children: [_jsx("strong", { children: almacen.comparte ? 'Lo de la otra persona' : 'Lo que ya está publicado' }), _jsx("pre", { children: lineas(t.suyo) }), _jsx("button", { type: "button", onClick: () => elige(i, 'suyo'), children: almacen.comparte ? 'Lo suyo' : 'Lo publicado' })] })] }), p.path.endsWith('.cho') && t.mio.join('').trim() && t.suyo.join('').trim() && _jsx("button", { type: "button", onClick: () => elige(i, 'los dos'), children: "Dejar los dos, uno detr\u00E1s de otro" })] }, i)));
}
function Uno({ p, cerrar, va, quien }) {
    return (_jsx(LineaCambio, { p: p, malo: !!p.choque, nota: p.choque ? 'Lo habéis cambiado los dos. Elige.' : undefined, quien: va?.con ? `Va con «${nombreDe(va.con)}»` : quien, antes: va && _jsx("label", { className: "va", children: _jsx("input", { type: "checkbox", checked: va.va, disabled: !!va.con, "aria-label": `Publicar ${nombreDe(p)}`, onChange: va.cambiar }) }), botones: (_jsxs(_Fragment, { children: [p.path.endsWith('.cho') && p.despues !== null && _jsx("button", { type: "button", onClick: () => { cerrar(); abrirCancion(p.path); }, children: "Abrir" }), _jsx("button", { type: "button", className: "icono", "aria-label": `Quitar el cambio de ${nombreDe(p)}`, title: "Dejarla como est\u00E1 publicada", onClick: () => {
                        if (!almacen.descartar([p]))
                            avisar(`${nombreDe(p)}: como está publicada`, { titulo: 'Deshacer', hacer: deshacer });
                        else
                            avisar('Su sitio de antes lo tiene ahora otra canción. Quita antes el cambio de esa.', undefined, true);
                    }, children: _jsx(Undo2, { size: 17 }) })] })), children: _jsx(Decidir, { p: p }) }));
}
/** Las propuestas que van con lo mío: al publicar quedan hechas. */
function Incluye({ ids }) {
    const [ps, setPs] = useState([]);
    useEffect(() => { void verPropuestas().then(setPs, () => { }); }, []);
    return ids.map((id) => {
        const p = ps.find((x) => x.id === id);
        return p && _jsxs("p", { className: "incluye", children: [_jsxs("span", { children: ["Va la propuesta de ", p.de.nombre, ": \u00AB", p.mensaje, "\u00BB"] }), _jsx("button", { type: "button", className: "icono", "aria-label": "No darla por hecha", title: "No darla por hecha al publicar", onClick: () => almacen.sinPropuesta(id), children: _jsx(X, { size: 16 }) })] }, id);
    });
}
export function Publicar({ cerrar }) {
    const a = useAlmacen();
    const { yo } = useSesion();
    const propone = yo?.rol === 'colaborador';
    const { gente, envio } = useCompaneros();
    const ps = a.pendientes();
    const [mensaje, setMensaje] = useState('');
    const [yendo, setYendo] = useState(false);
    // Un intercambio de números son muchas líneas iguales: lo que solo cambia de sitio va aparte.
    const mueven = ps.filter((p) => p.de && p.antes === p.despues);
    const resto = ps.filter((p) => !mueven.includes(p)).sort((x, y) => Number(!!y.choque) - Number(!!x.choque));
    const chocan = resto.filter((p) => p.choque).length;
    // Lo que otra persona está tocando ahora mismo no va, si no se marca.
    const [marcas, setMarcas] = useState(new Map());
    const elige = a.comparte && ps.length > 1;
    const ajenos = (p) => p.quienes.filter((q) => q.id !== yo?.id);
    const aMedias = (p) => gente.find((g) => g.usuario !== yo?.id && g.sitio === p.path && ajenos(p).some((q) => q.id === g.usuario));
    const elegidas = elige ? ps.filter((p) => marcas.get(claveDe(p)) ?? !aMedias(p)) : ps;
    const cat = a.cat;
    const detras = useMemo(() => arrastran(a.publicado, ps, elegidas, (path) => cat.porPath.get(path)?.ref), 
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- las elegidas salen de estas tres
    [ps, marcas, gente]);
    const van = ps.filter((p) => elegidas.includes(p) || detras.has(p));
    const marcar = (cuales, si) => setMarcas(new Map([...marcas, ...cuales.map((p) => [claveDe(p), si])]));
    const delUno = (p) => (elige ? { va: van.includes(p), con: detras.get(p), cambiar: () => marcar([p], !van.includes(p)) } : undefined);
    const deQuien = (p) => {
        const otros = ajenos(p);
        if (!a.comparte || !otros.length)
            return undefined;
        const de = [...(otros.length < p.quienes.length ? ['tuyo'] : []), ...otros.map((q) => `de ${q.nombre}`)];
        const todos = de.length > 1 ? `${de.slice(0, -1).join(', ')} y ${de.at(-1)}` : de[0];
        return `${todos[0].toUpperCase()}${todos.slice(1)}${aMedias(p) ? ', que está en ella ahora' : ''}`;
    };
    const deOtros = a.comparte && ps.some((p) => ajenos(p).length);
    const mios = ps.filter((p) => !ajenos(p).length);
    const chocanVan = van.filter((p) => p.choque).length;
    const propuesto = resumen(van);
    const publicar = async () => {
        setYendo(true);
        try {
            if (propone) {
                await proponer(mensaje.trim() || propuesto);
                avisar('Propuesto. Cuando lo miren, lo verás en el Buzón.');
            }
            else if (a.comparte) {
                const e = await a.publicarGuardado(mensaje.trim() || propuesto, van.map(claveDe));
                ponerEnvio(e);
                const bien = e?.estado !== 'espera';
                avisar(bien ? 'Publicado. Va de camino a las apps.' : 'Publicado, pero no he podido avisar a GitHub.', { titulo: 'Ver cómo va', hacer: () => ir('publicaciones') }, !bien);
            }
            else {
                const r = await a.publicar(mensaje.trim() || propuesto);
                avisar(r.aviso ?? (r.subido ? 'Publicado. En unos minutos lo tiene todo el mundo.' : 'Guardado.'), undefined, !!r.aviso);
            }
            cerrar();
        }
        catch (e) {
            // Lo que hay que decidir se ve aquí mismo.
            if (!(e instanceof HayChoques))
                avisarFallo(e);
        }
        setYendo(false);
    };
    return (_jsxs(Dialogo, { titulo: ps.length ? `${ps.length} ${ps.length === 1 ? 'cambio' : 'cambios'} sin ${propone ? 'proponer' : 'publicar'}` : 'Todo publicado', cerrar: cerrar, ancho: 680, pie: ps.length > 0 && (_jsxs(_Fragment, { children: [deOtros ? mios.length > 0 && _jsx("button", { type: "button", onClick: () => { a.descartar(mios, 'Lo tuyo, como está publicado'); avisar('Lo tuyo, como está publicado.', { titulo: 'Deshacer', hacer: deshacer }); }, children: "Quitar los m\u00EDos" })
                    : _jsx("button", { type: "button", onClick: () => { a.descartarTodo(); avisar('Todo como está publicado.', { titulo: 'Deshacer', hacer: deshacer }); }, children: "Quitar todos" }), _jsx("span", { className: "hueco-flex" }), a.modo === 'prueba'
                    ? _jsx("p", { className: "nota", children: "En la prueba no se publica. Los cambios se quedan en este navegador." })
                    : _jsxs("button", { type: "button", className: "principal", disabled: yendo || chocanVan > 0 || !van.length, onClick: publicar, children: [propone ? _jsx(Send, { size: 18 }) : _jsx(CloudUpload, { size: 18 }), yendo ? (propone ? 'Mandando…' : 'Publicando…') : propone ? 'Proponer' : van.length < ps.length ? `Publicar ${van.length}` : 'Publicar'] })] })), children: [a.comparte && envio && _jsxs("p", { className: "como-va", children: [_jsx("a", { href: enlace('publicaciones'), onClick: cerrar, children: "Publicaciones" }), " ", _jsx("span", { className: envio.estado === 'fallo' || envio.estado === 'parado' || envio.estado === 'espera' ? 'dice-mal' : '', children: COMO_VA[envio.estado] })] }), ps.length === 0 ? _jsx("p", { children: "No hay nada pendiente." }) : (_jsxs(_Fragment, { children: [chocan > 0 && _jsxs("p", { className: "aviso-malo", role: "status", children: [chocan === 1 ? 'Alguien ha cambiado lo mismo que tú.' : `Alguien ha cambiado lo mismo que tú en ${chocan} sitios.`, " Elige con qu\u00E9 te quedas y podr\u00E1s ", propone ? 'proponerlo' : 'publicar', ". Lo dem\u00E1s ya est\u00E1 juntado."] }), !propone && a.propuestas.size > 0 && _jsx(Incluye, { ids: [...a.propuestas] }), deOtros && _jsx("p", { className: "nota", children: "Est\u00E1 lo de todos. Lo que no marques se queda guardado, para otro momento." }), _jsx("ul", { className: "cambios", children: resto.map((p) => _jsx(Uno, { p: p, cerrar: cerrar, va: delUno(p), quien: deQuien(p) }, `${p.tipo}${p.path}`)) }), mueven.length > 0 && (_jsxs("details", { className: "mueven", open: resto.length === 0 && mueven.length < 12, children: [_jsx("summary", { children: mueven.length === 1 ? 'Una solo cambia de sitio' : `${mueven.length} solo cambian de sitio` }), elige && _jsxs("div", { className: "botones", children: [_jsxs("button", { type: "button", onClick: () => marcar(mueven, true), children: ["Marcar ", cuantas(mueven.length, 'esta', 'todas')] }), _jsx("button", { type: "button", onClick: () => marcar(mueven, false), children: "Ninguna" })] }), _jsx("ul", { className: "cambios", children: mueven.map((p) => _jsx(Uno, { p: p, cerrar: cerrar, va: delUno(p), quien: deQuien(p) }, `${p.tipo}${p.path}`)) })] })), a.modo === 'servidor' && _jsxs("label", { className: "campo", children: [_jsx("span", { children: propone ? 'Cuéntale a quien lo mire qué has hecho' : 'Qué has hecho' }), _jsx("input", { value: mensaje, placeholder: propuesto, onChange: (e) => setMensaje(e.target.value), onKeyDown: (e) => e.key === 'Enter' && !yendo && !chocanVan && van.length > 0 && publicar() })] })] }))] }));
}
