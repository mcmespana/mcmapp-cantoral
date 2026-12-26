import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowUp, ExternalLink, Play, Plus, Tag, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { almacen, useAlmacen } from '../almacen';
import { mesa, useMesa } from '../estado';
import { aIngles, mostrar } from '../motor/acordes';
import { leerDatos, ponerDato } from '../motor/cancion';
import { etiquetar, etiquetas, NAVIDAD, sugerirTags, tambienEn } from '../motor/catalogo';
import { adivinar, incrustar, leerEnlaces, TIPOS, valorEnlace } from '../motor/enlaces';
import { Buscador, repertorios } from '../motor/repertorios';
import { avisar, enlace, hacer, useAjuste } from '../navegar';
import { MenuNavidad, PanelEtiquetas } from './Acciones';
import { Menu, Opcion } from './piezas';
const CAMPOS = [
    ['title', 'Título'], ['artist', 'Autor o intérprete'], ['composer', 'Compositor'], ['key', 'Tono', 'SOL, lam…'], ['capo', 'Cejilla', '0'],
    ['duration', 'Duración', '3:30'], ['ritmo', 'Ritmo', '4x4'], ['album', 'Álbum'], ['tiempo', 'Tiempo litúrgico'], ['fuente', 'Fuente'], ['comentario', 'Comentario'],
];
const CORTOS = new Set(['key', 'capo', 'duration', 'ritmo']);
export function Ficha({ fila, cerrar, flota }) {
    const { cat, actual } = useAlmacen();
    const { texto, apertura } = useMesa();
    const datos = useMemo(() => leerDatos(texto), [texto]);
    const [notacion] = useAjuste('notacion', 'ES');
    const visto = (n) => (n === 'key' ? mostrar(datos.key?.[0] ?? '', notacion) : datos[n]?.[0] ?? '');
    const id = useId();
    const poner = (n, v) => mesa.cambiar(ponerDato(mesa.texto, n, v));
    useEffect(() => {
        if (!flota)
            return;
        const t = (e) => e.key === 'Escape' && !e.target.closest('.menu,dialog') && cerrar();
        window.addEventListener('keydown', t);
        return () => window.removeEventListener('keydown', t);
    }, [cerrar, flota]);
    const todas = useMemo(() => etiquetas(cat), [cat]);
    const de = useMemo(() => new Map(todas.flatMap((e) => [e.slug, ...e.alias].map((s) => [s, e]))), [todas]);
    const sugeridas = useMemo(() => sugerirTags(todas, fila.titulo, fila.letra, fila.texto, 4).filter((e) => !fila.tags.some((t) => de.get(t) === e)), [todas, fila, de]);
    const enPacks = useMemo(() => {
        const b = new Buscador(cat);
        return repertorios(actual).filter((p) => !p.listado && p.items.some((i) => b.fila(i)?.path === fila.path));
    }, [cat, actual, fila.path]);
    const etiqueta = (s, pon) => almacen.aplicar(etiquetar(almacen.cat, [fila.path], pon ? [s] : [], pon ? [] : [s]));
    const nav = cat.porClave.get(NAVIDAD);
    const enNav = fila.categoria === nav ? fila.sub : fila.tambien.find((t) => t.categoria === NAVIDAD)?.sub;
    return (_jsxs("aside", { className: flota ? 'ficha flota' : 'ficha', "aria-label": "Datos de la canci\u00F3n", children: [_jsxs("header", { children: [_jsx("h2", { children: "Datos" }), _jsx("button", { type: "button", className: "icono", "aria-label": "Cerrar", onClick: cerrar, children: _jsx(X, { size: 20 }) })] }), _jsxs("div", { className: "campos", children: [_jsxs("div", { className: "entero", children: [_jsx("span", { children: "Etiquetas" }), _jsxs("div", { className: "pildoras", children: [fila.tags.map((t) => _jsxs("span", { className: "pildora puesta", children: [_jsxs("a", { href: enlace('etiquetas', de.get(t)?.slug ?? t), children: [de.get(t)?.emoji, " ", de.get(t)?.label ?? t] }), _jsx("button", { type: "button", "aria-label": `Quitar ${de.get(t)?.label ?? t}`, onClick: () => etiqueta(t, false), children: _jsx(X, { size: 14 }) })] }, t)), _jsx(Menu, { clase: "pildora", etiqueta: "Poner etiquetas", ancho: 300, boton: _jsxs(_Fragment, { children: [_jsx(Tag, { size: 14 }), "Poner"] }), children: () => _jsx(PanelEtiquetas, { paths: [fila.path] }) })] }), sugeridas.length > 0 && _jsx("div", { className: "pildoras sugeridas", children: sugeridas.map((e) => _jsxs("button", { type: "button", className: "pildora", title: "Le puede ir bien", onClick: () => etiqueta(e.slug, true), children: [_jsx(Plus, { size: 14 }), e.label] }, e.slug)) })] }), CAMPOS.map(([n, nombre, ej]) => (_jsxs("label", { className: CORTOS.has(n) ? 'corto' : undefined, children: [_jsx("span", { children: nombre }), _jsx("input", { id: `${id}${n}`, defaultValue: visto(n), placeholder: ej, inputMode: n === 'capo' ? 'numeric' : undefined, onBlur: (e) => {
                                    const v = e.target.value.trim();
                                    if (v === visto(n))
                                        return;
                                    if (n === 'title' && !v) {
                                        e.target.value = datos.title?.[0] ?? '';
                                        return;
                                    }
                                    poner(n, [n === 'capo' ? String(Number.parseInt(v, 10) || '') : n === 'key' ? aIngles(v) : v, ...(datos[n]?.slice(1) ?? [])]);
                                }, onKeyDown: (e) => e.key === 'Enter' && e.currentTarget.blur() }, `${apertura}${visto(n)}`)] }, n))), _jsx(Enlaces, { datos: datos, poner: poner }), nav && (_jsxs("div", { className: "entero", children: [_jsx("span", { children: "Navidad" }), _jsx(MenuNavidad, { filas: [fila], clase: "como-campo", boton: _jsx(_Fragment, { children: enNav === undefined ? 'No sale en Navidad' : (nav.subs.find((s) => s.slug === enNav)?.titulo ?? 'Sin tipo') }) })] })), _jsxs("div", { className: "entero", children: [_jsx("span", { children: "Tambi\u00E9n sale en" }), _jsxs("div", { className: "pildoras", children: [fila.tambien.filter((t) => t.categoria !== NAVIDAD).map((t) => _jsxs("span", { className: "pildora puesta", children: [cat.porClave.get(t.categoria)?.nombre ?? t.categoria, _jsx("button", { type: "button", "aria-label": "Quitarla de ah\u00ED", onClick: () => hacer(tambienEn(almacen.cat, [fila.path], t.categoria, null)), children: _jsx(X, { size: 14 }) })] }, t.categoria)), _jsx(Menu, { clase: "pildora", boton: _jsxs(_Fragment, { children: [_jsx(Plus, { size: 14 }), "Otra categor\u00EDa"] }), children: (cerrar) => cat.categorias.filter((c) => c !== fila.categoria && c.clave !== NAVIDAD && !fila.tambien.some((t) => t.categoria === c.clave)).map((c) => _jsx(Opcion, { icono: _jsx("span", { className: "letra-cat", children: c.letra }), onClick: () => { cerrar(); hacer(tambienEn(almacen.cat, [fila.path], c.clave, '')); }, children: c.nombre }, c.clave)) })] })] }), enPacks.length > 0 && _jsxs("div", { className: "entero", children: [_jsx("span", { children: "Est\u00E1 en" }), _jsx("div", { className: "pildoras", children: enPacks.map((p) => _jsxs("a", { className: "pildora", href: enlace('repertorio', p.slug), children: [p.title, p.year ? ` (${p.year})` : ''] }, p.slug)) })] })] })] }));
}
export function Enlaces({ datos, poner }) {
    const lista = leerEnlaces(datos);
    const [suena, setSuena] = useState('');
    const campo = useRef(null);
    const guardar = (nuevos, tipos) => {
        for (const t of new Set(tipos))
            poner(t, nuevos.filter((e) => e.tipo === t).map(valorEnlace));
    };
    const anadir = (t) => {
        const e = adivinar(t);
        if (!e)
            return false;
        if (lista.some((x) => x.url === e.url))
            avisar('Ese enlace ya estaba.');
        else
            guardar([...lista, e], [e.tipo]);
        return true;
    };
    return (_jsxs("div", { className: "entero enlaces", children: [_jsx("span", { children: "V\u00EDdeos y audios" }), lista.map((e, i) => {
                const inc = incrustar(e);
                const cambia = (x) => guardar(lista.map((y, k) => (k === i ? { ...y, ...x } : y)), [e.tipo, x.tipo ?? e.tipo]);
                return (_jsxs("div", { className: "enlace", children: [_jsxs("div", { className: "enlace-fila", children: [inc ? _jsx("button", { type: "button", className: "icono", "aria-label": `Reproducir ${e.nombre || TIPOS[e.tipo]}`, "aria-pressed": suena === e.url, onClick: () => setSuena(suena === e.url ? '' : e.url), children: suena === e.url ? _jsx(X, { size: 17 }) : _jsx(Play, { size: 17 }) })
                                    : _jsx("a", { className: "boton icono", href: e.url, target: "_blank", rel: "noreferrer", "aria-label": "Abrir", children: _jsx(ExternalLink, { size: 17 }) }), e.tipo === 'video' ? _jsx("span", { className: "tit", children: TIPOS.video })
                                    : _jsx("input", { defaultValue: e.nombre, placeholder: "Sin nombre", "aria-label": "Nombre del enlace", onBlur: (x) => x.target.value !== e.nombre && cambia({ nombre: x.target.value }), onKeyDown: (x) => x.key === 'Enter' && x.currentTarget.blur() }, e.nombre), _jsx("select", { "aria-label": "Qu\u00E9 es", value: e.tipo, onChange: (x) => cambia({ tipo: x.target.value }), children: Object.entries(TIPOS).filter(([t]) => t !== 'video' || e.tipo === 'video' || !lista.some((y) => y.tipo === 'video')).map(([t, n]) => _jsx("option", { value: t, children: n }, t)) }), lista.findIndex((y) => y.tipo === e.tipo) < i && _jsx("button", { type: "button", className: "icono", "aria-label": "Que salga antes", title: "Que salga antes", onClick: () => guardar(lista.map((y, j) => (j === i - 1 ? e : j === i ? lista[i - 1] : y)), [e.tipo]), children: _jsx(ArrowUp, { size: 17 }) }), _jsx("button", { type: "button", className: "icono", "aria-label": "Quitar el enlace", onClick: () => guardar(lista.filter((_, k) => k !== i), [e.tipo]), children: _jsx(X, { size: 17 }) })] }), suena === e.url && inc && (inc.tipo === 'audio' ? _jsx("audio", { src: inc.url, controls: true, autoPlay: true }) : _jsx("iframe", { src: inc.url, title: e.nombre || TIPOS[e.tipo], allow: "autoplay; encrypted-media", allowFullScreen: true }))] }, `${e.tipo}${e.url}`));
            }), _jsx("input", { ref: campo, "data-foco": true, placeholder: "Pega aqu\u00ED un enlace", "aria-label": "A\u00F1adir un enlace", inputMode: "url", onPaste: (e) => { if (anadir(e.clipboardData.getData('text/plain')))
                    e.preventDefault(); }, onKeyDown: (e) => { if (e.key === 'Enter' && anadir(e.currentTarget.value))
                    e.currentTarget.value = ''; }, onBlur: (e) => { if (anadir(e.target.value))
                    e.target.value = ''; } })] }));
}
