import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Montar un repertorio: la lista a un lado y de dónde escoger al otro. */
import { ArrowLeft, BookOpen, ChevronDown, Clock, Copy, Eye, EyeOff, ExternalLink, FileDown, GripVertical, Link2, ListOrdered, MessageCircle, MoreHorizontal, Pause, Plus, Printer, Search, Settings2, Trash2, X, } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { almacen, useAlmacen } from '../almacen';
import { colorCategoria, colorEvento, tinte } from '../colores';
import { aIngles, mostrar, transportarTono } from '../motor/acordes';
import { lote, NAVIDAD, ponerCampo } from '../motor/catalogo';
import { cancionero, empiezaEn, hojaListado, hojaLista } from '../motor/imprimir';
import { apagadas, Buscador, claveEdicion, claveItem, conFijas, deReferencia, ediciones, enlazar, escribirDuracion, esEnsayo, esFijo, eventos, faltanEnListado, guardarPack, leerDuracion, letraDe, mezcla, numeroItem, packDeNavidad, porNumero, racha, reloj, repertorios, rutaPack, seCanta, slugLibre, subDe, tandas, temaDe, textoMarkdown, textoWhatsApp, tiempos, veces, } from '../motor/repertorios';
import { llano } from '../motor/titulos';
import { abrirCancion, avisar, avisarFallo, enlace, hacer, ir, copiarEnlace, useAjuste, useAncho, useEnRuta } from '../navegar';
import { LetraColor } from './Categorias';
import { rutaEdicion } from './Eventos';
import { cargarHoja, pintarHoja } from './Hoja';
import { cuantas, Dialogo, Menu, Opcion, Pestanas, Vacio } from './piezas';
/** Abre una ventana para imprimir. Va antes de esperar nada, o el navegador la bloquea. */
async function imprimir(html) {
    const w = window.open('', '_blank');
    if (!w)
        return avisar('El navegador ha bloqueado la ventana de imprimir.', undefined, true);
    w.document.write('<p style="font:16px system-ui;padding:24px">Preparándolo…</p>');
    try {
        const h = await html();
        if (!h) {
            w.close();
            return avisar('Ninguna de sus canciones está todavía en el cantoral.', undefined, true);
        }
        w.document.open();
        w.document.write(h);
        w.document.close();
        setTimeout(() => w.print(), 500);
    }
    catch (e) {
        w.close();
        avisarFallo(e);
    }
}
export function Repertorio({ slug }) {
    const { cat } = useAlmacen();
    const ancho = useAncho();
    const estrecho = ancho < 900;
    const [notacion] = useAjuste('notacion', 'ES');
    const b = useMemo(() => new Buscador(cat), [cat]);
    const todos = useMemo(() => repertorios(cat.archivos), [cat]);
    const p = todos.find((x) => x.slug === slug);
    /** La fila abierta. Lo que se añade va detrás; sin ninguna, al final. */
    const [abierta, setAbierta] = useState(null);
    const [parte, setParte] = useEnRuta('ver', 'lista');
    const [datos, setDatos] = useState(false);
    const [enlaza, setEnlaza] = useState(null);
    const lista = useRef(null);
    const nav = cat.porClave.get(NAVIDAD);
    const vivo = useRef(p);
    vivo.current = p;
    const guarda = useCallback((x, titulo) => {
        const q = vivo.current;
        if (!q)
            return false;
        const nuevo = enlazar(new Buscador(almacen.cat), { ...q, ...x });
        vivo.current = nuevo;
        return almacen.aplicar(guardarPack(nuevo, titulo));
    }, []);
    const items = p?.items ?? [];
    const mete = (nuevas, que) => {
        const l = vivo.current?.items ?? [];
        const en = abierta === null ? l.length : abierta + 1;
        guarda({ items: [...l.slice(0, en), ...nuevas, ...l.slice(en)] }, que);
        if (abierta !== null)
            setAbierta(abierta + nuevas.length);
        avisar(que, { titulo: 'Deshacer', hacer: () => { almacen.deshacer(); setAbierta(null); } });
        requestAnimationFrame(() => lista.current?.querySelector(`[data-i="${en + nuevas.length - 1}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    };
    const mueve = (de, a) => {
        const l = [...(vivo.current?.items ?? [])];
        if (de === a || a < 0 || a >= l.length)
            return;
        const [x] = l.splice(de, 1);
        l.splice(a, 0, x);
        guarda({ items: l }, `«${x.title}» ${a < de ? 'antes' : 'después'}`);
        setAbierta((k) => (k === de ? a : k === null ? null : k > de && k <= a ? k - 1 : k < de && k >= a ? k + 1 : k));
    };
    const cambia = (i, x, que) => guarda({ items: (vivo.current?.items ?? []).map((y, k) => (k === i ? { ...y, ...x } : y)) }, que);
    const quita = (i) => {
        const x = vivo.current?.items[i];
        guarda({ items: (vivo.current?.items ?? []).filter((_, k) => k !== i) }, `«${x?.title}» fuera`);
        setAbierta(null);
        avisar(`«${x?.title}» fuera`, { titulo: 'Deshacer', hacer: () => almacen.deshacer() });
    };
    // ── Arrastrar ──
    const [cae, setCae] = useState(null);
    const coger = (e, de) => {
        if (e.button !== 0)
            return;
        e.preventDefault();
        let y = e.clientY;
        let a = de;
        let cuadro = 0;
        const mira = () => {
            const c = lista.current;
            if (!c)
                return;
            const m = c.getBoundingClientRect();
            const v = y < m.top + 50 ? -(m.top + 50 - y) / 4 : y > m.bottom - 50 ? (y - m.bottom + 50) / 4 : 0;
            if (v)
                c.scrollTop += Math.max(-20, Math.min(20, v));
            const filas = [...c.querySelectorAll('[data-i]')];
            a = filas.filter((f) => { const r = f.getBoundingClientRect(); return y > r.top + r.height / 2; }).length;
            setCae({ de, a, y });
            cuadro = requestAnimationFrame(mira);
        };
        cuadro = requestAnimationFrame(mira);
        const sigue = (ev) => { y = ev.clientY; };
        const fin = (ev) => {
            cancelAnimationFrame(cuadro);
            window.removeEventListener('pointermove', sigue);
            for (const t of ['pointerup', 'pointercancel'])
                window.removeEventListener(t, fin);
            window.removeEventListener('keydown', tecla);
            setCae(null);
            if (ev.type === 'pointerup')
                mueve(de, a > de ? a - 1 : a);
        };
        const tecla = (ev) => { if (ev.key === 'Escape')
            fin(ev); };
        window.addEventListener('pointermove', sigue);
        for (const t of ['pointerup', 'pointercancel'])
            window.addEventListener(t, fin);
        window.addEventListener('keydown', tecla);
    };
    if (!p)
        return _jsx(Vacio, { titulo: "Este repertorio ya no est\u00E1", children: _jsx("a", { className: "boton", href: enlace('eventos'), children: "Ver los eventos" }) });
    const t = tiempos(b, p);
    const obj = p.targetMinutes * 60;
    // Lo de Navidad se reparte por tipos; lo demás, por categorías.
    const nv = packDeNavidad(cat.archivos, p);
    const tipoDe = nv ? subDe : letraDe;
    const mz = mezcla(b, items, tipoDe);
    const vuelta = rutaEdicion(p.eventId, p.year);
    const color = colorEvento(cat.archivos, p.eventId);
    const nmz = [...mz.values()].reduce((x, y) => x + y, 0);
    const tipos = nv ? (nav?.subs ?? []).map((s) => ({ slug: s.slug, titulo: s.titulo, color: s.color })) : cat.categorias.map((c) => ({ slug: c.letra, titulo: c.nombre, color: colorCategoria(cat, c.letra) }));
    const colores = new Map(tipos.map((s) => [s.slug, s]));
    const rc = racha(b, items, abierta ?? items.length - 1, tipoDe);
    const ed = ediciones(cat.archivos).find((e) => e.clave === claveEdicion(p));
    const off = p.listado ? new Set() : apagadas(b, ed?.listado ?? null);
    const faltan = p.listado ? faltanEnListado(b, items) : [];
    let n = 0;
    const copiar = (texto, que) => navigator.clipboard.writeText(texto).then(() => avisar(que), () => avisar('El navegador no ha dejado copiar.', undefined, true));
    return (_jsxs("div", { className: "editor", children: [_jsxs("header", { className: "cabecera tinte", style: tinte(color), children: [_jsx("button", { type: "button", className: "icono", "aria-label": "Volver a los repertorios", onClick: () => ir('eventos', vuelta), children: _jsx(ArrowLeft, { size: 20 }) }), _jsxs("div", { className: "titulo", children: [_jsx("h1", { className: "solo-voz", children: p.title }), _jsx("input", { className: "titulo-campo", defaultValue: p.title, "aria-label": "Nombre del repertorio", onBlur: (e) => { const v = e.target.value.trim(); if (v && v !== p.title)
                                    guarda({ title: v }, `Ahora se llama «${v}»`);
                                else
                                    e.target.value = p.title; }, onKeyDown: (e) => e.key === 'Enter' && e.currentTarget.blur() }, p.title), _jsxs("button", { type: "button", className: "sitio", onClick: () => setDatos(true), children: [_jsxs("span", { children: [p.event || 'Sin evento', esEnsayo(p) && ', ensayo', p.listado && ', listado general'] }), _jsx(Settings2, { size: 14 })] })] }), _jsxs("div", { className: "tiempo-total", title: `Objetivo: ${p.targetMinutes} min`, children: [_jsxs("strong", { className: t.total > obj ? 'pasa' : '', children: [t.aprox && 'Sobre ', reloj(t.total)] }), _jsx("span", { children: Math.abs(t.total - obj) < 60 ? 'justo lo previsto' : t.total > obj ? `${reloj(t.total - obj)} de más` : `quedan ${reloj(obj - t.total)}` }), _jsx("span", { className: "barra-tiempo", children: _jsx("i", { style: { width: `${Math.min(100, (100 * t.total) / obj)}%` }, className: t.total > obj ? 'pasa' : '' }) })] }), _jsx(Menu, { boton: _jsxs(_Fragment, { children: [_jsx(Printer, { size: 18 }), _jsx("span", { children: "Sacar" })] }), clase: "con-texto", etiqueta: "Imprimir o compartir", ancho: 300, children: (cerrar) => {
                            const y = (g) => () => { cerrar(); g(); };
                            return (_jsxs(_Fragment, { children: [_jsx(Opcion, { icono: _jsx(MessageCircle, { size: 17 }), onClick: y(() => copiar(textoWhatsApp(b, p, nv ? '🎄' : '🎵'), 'Copiado. Ya lo puedes pegar en WhatsApp.')), children: "Copiar para WhatsApp" }), _jsx(Opcion, { icono: _jsx(Printer, { size: 17 }), nota: "Con la hora de cada una", onClick: y(() => imprimir(() => hojaLista(b, p))), children: "Imprimir la lista" }), _jsx(Opcion, { icono: _jsx(ListOrdered, { size: 17 }), nota: "A dos columnas, para el coro", onClick: y(() => imprimir(() => hojaListado(b, p))), children: "Imprimir el listado" }), _jsx(Opcion, { icono: _jsx(BookOpen, { size: 17 }), nota: "Todas con acordes, en su tono", onClick: y(() => imprimir(async () => { await cargarHoja(); return cancionero(b, p, (c) => pintarHoja(c, 'cantoral', { notation: notacion, dark: false }).html); })), children: "Imprimir el cancionero" }), _jsx(Opcion, { icono: _jsx(FileDown, { size: 17 }), onClick: y(() => {
                                            const a = document.createElement('a');
                                            a.href = URL.createObjectURL(new Blob([textoMarkdown(b, p)], { type: 'text/markdown' }));
                                            a.download = `${p.slug}.md`;
                                            a.click();
                                            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                                        }), children: "Descargar en Markdown" })] }));
                        } }), _jsx(Menu, { clase: "icono", etiqueta: "M\u00E1s", boton: _jsx(MoreHorizontal, { size: 20 }), children: (cerrar) => (_jsxs(_Fragment, { children: [_jsx(Opcion, { icono: _jsx(Settings2, { size: 17 }), onClick: () => { cerrar(); setDatos(true); }, children: "Datos del repertorio" }), _jsx(Opcion, { icono: _jsx(Link2, { size: 17 }), nota: "Para otro editor", onClick: () => { cerrar(); void copiarEnlace(); }, children: "Copiar el enlace" }), _jsx(Opcion, { icono: _jsx(BookOpen, { size: 17 }), onClick: () => { cerrar(); const ps = items.flatMap((i) => b.fila(i)?.path ?? []); if (ps[0])
                                        abrirCancion(ps[0], [...new Set(ps)]); }, children: "Repasar sus canciones" }), _jsx(Opcion, { icono: _jsx(Copy, { size: 17 }), onClick: () => {
                                        cerrar();
                                        const s = slugLibre(cat.archivos, `${p.title} copia`);
                                        if (hacer(guardarPack({ ...p, slug: s, title: `${p.title} (copia)`, order: undefined }, `Copia de «${p.title}»`)))
                                            ir('repertorio', s);
                                    }, children: "Duplicar" }), _jsx("hr", {}), _jsx(Opcion, { icono: _jsx(Trash2, { size: 17 }), peligro: true, onClick: () => {
                                        cerrar();
                                        const l = lote(`Repertorio «${p.title}» borrado`);
                                        l.pon.set(rutaPack(p.slug), null);
                                        ir('eventos', vuelta);
                                        hacer(l);
                                    }, children: "Borrar el repertorio" })] })) })] }), estrecho && _jsx("div", { className: "barra-panel", children: _jsx(Pestanas, { nombre: "Ver", valor: parte, cambiar: setParte, opciones: [['lista', `Repertorio (${items.filter((i) => i.tipo === 'cancion').length})`], ['escoger', 'Añadir canciones']] }) }), _jsxs("div", { className: "cuerpo", children: [(!estrecho || parte === 'lista') && (_jsxs("section", { className: "montaje", "aria-label": "Las canciones", children: [nmz > 0 && !p.listado && (_jsxs("div", { className: "mezcla", children: [_jsx("div", { className: "mezcla-barra", children: [...tipos.map((s) => s.slug), ''].filter((s) => mz.get(s)).map((s) => _jsx("i", { style: { flexGrow: mz.get(s), background: colores.get(s)?.color } }, s)) }), _jsx("p", { children: [...tipos.map((s) => s.slug), ''].filter((s) => mz.get(s)).map((s) => _jsxs("span", { children: [_jsx("i", { className: "punto-tipo", style: { background: colores.get(s)?.color } }), colores.get(s)?.titulo ?? (nv ? 'Sin tipo' : 'Fuera del cantoral'), " ", mz.get(s)] }, s)) })] })), _jsxs("div", { className: "rollo", ref: lista, children: [!items.length && _jsx(Vacio, { titulo: "Empieza a llenarlo", children: _jsx("p", { children: estrecho ? 'Escoge las canciones en «Añadir canciones».' : 'Toca las canciones de la derecha para añadirlas.' }) }), _jsx("ol", { className: "temas", children: items.map((i, k) => {
                                            const f = b.fila(i);
                                            const cl = ['tema', abierta === k && 'abierta', cae?.de === k && 'llevada', cae && cae.a === k && 'cae-antes', cae && cae.a === items.length && k === items.length - 1 && 'cae-despues', i.tipo === 'pausa' && 'pausa', i.tipo === 'cancion' && (i.off || off.has(claveItem(b, i))) && 'apagada'].filter(Boolean).join(' ');
                                            if (i.tipo === 'cancion')
                                                n++;
                                            const sub = colores.get(tipoDe(b, i));
                                            const h = i.tipo === 'cancion' ? b.buscar(i) : null;
                                            return (_jsxs("li", { "data-i": k, className: cl, children: [_jsxs("div", { className: "tema-fila", children: [_jsx("span", { className: "agarre", onPointerDown: (e) => coger(e, k), "aria-hidden": true, children: _jsx(GripVertical, { size: 16 }) }), _jsx("span", { className: "num", children: i.tipo === 'pausa' ? _jsx(Pause, { size: 15 }) : p.listado ? (numeroItem(b, i) ?? '') : n }), _jsxs("button", { type: "button", className: "abre", "aria-expanded": abierta === k, onClick: () => setAbierta(abierta === k ? null : k), onKeyDown: (e) => {
                                                                    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                                                                        e.preventDefault();
                                                                        const a = k + (e.key === 'ArrowUp' ? -1 : 1);
                                                                        mueve(k, a);
                                                                        requestAnimationFrame(() => lista.current?.querySelector(`[data-i="${a}"] .abre`)?.focus());
                                                                    }
                                                                    else if (e.key === 'Delete' || e.key === 'Backspace')
                                                                        quita(k);
                                                                }, children: [sub && _jsx("i", { className: "punto-tipo", style: { background: sub.color } }), _jsxs("span", { className: "tit", children: [i.title || f?.titulo, i.tipo === 'pausa' ? _jsxs("small", { children: [i.minutes, " min"] }) : (i.notes || !f) && _jsx("small", { className: f ? '' : 'malo-texto', children: f ? i.notes : h?.como === 'sugerida' ? `¿Es «${h.fila.titulo}»?` : 'No está en el cantoral' })] })] }), i.tipo === 'cancion' && _jsxs("span", { className: i.key && i.key !== f?.tono ? 'tono-fila otro' : 'tono-fila', children: [mostrar(i.key || f?.tono || '', notacion), (i.capo ?? f?.capo ?? 0) > 0 && _jsxs("small", { children: ["C", i.capo ?? f?.capo] })] }), !p.listado && _jsx("span", { className: "empieza", children: empiezaEn(p, t.empieza[k]) }), p.listado && i.tipo === 'cancion' && _jsx("button", { type: "button", className: "icono", "aria-pressed": !!i.off, "aria-label": i.off ? 'Que se cante' : 'No cantarla', onClick: () => cambia(k, { off: i.off ? undefined : true }, `«${i.title}» ${i.off ? 'sí' : 'no'} se canta`), children: i.off ? _jsx(EyeOff, { size: 17 }) : _jsx(Eye, { size: 17 }) }), _jsx("button", { type: "button", className: "icono quita", "aria-label": `Quitar ${i.title}`, onClick: () => quita(k), children: _jsx(X, { size: 17 }) })] }), abierta === k && (i.tipo === 'pausa' ? (_jsxs("div", { className: "fila-campos", children: [_jsxs("label", { children: [_jsx("span", { children: "Qu\u00E9 es" }), _jsx(Campo, { valor: i.title, poner: (v) => cambia(k, { title: v || 'Pausa' }, 'Pausa cambiada') })] }), _jsxs("label", { className: "corto", children: [_jsx("span", { children: "Minutos" }), _jsx(Campo, { valor: String(i.minutes), numerico: true, poner: (v) => cambia(k, { minutes: Number.parseInt(v, 10) || 0 }, 'Pausa cambiada') })] })] })) : (_jsx(DatosTema, { i: i, f: f, notacion: notacion, cambia: (x) => cambia(k, x, `«${i.title}»: cambiada`), sugerida: h?.como === 'sugerida' ? h.fila : null, enlazar: () => { setEnlaza(k); setParte('escoger'); } })))] }, k));
                                        }) }), cae && _jsx("div", { className: "fantasma-fila", style: { top: cae.y }, children: items[cae.de]?.title }), _jsxs("div", { className: "fila-mandos con-aire", children: [_jsxs("button", { type: "button", onClick: () => mete([{ tipo: 'pausa', title: 'Pausa', minutes: 3 }], 'Pausa añadida'), children: [_jsx(Pause, { size: 17 }), "Pausa"] }), nv && !p.listado && !items.some((i) => esFijo(b, i)) && _jsxs("button", { type: "button", onClick: () => { guarda({ items: conFijas(b, vivo.current?.items ?? []) }, 'Himno y Feliz Navidad puestos'); avisar('Himno y Feliz Navidad, al principio y al final.', { titulo: 'Deshacer', hacer: () => almacen.deshacer() }); }, children: [_jsx(Plus, { size: 17 }), "Himno y Feliz Navidad"] }), p.listado && _jsxs("button", { type: "button", onClick: () => { if (!guarda({ items: porNumero(b, vivo.current?.items ?? []) }, 'Listado por número'))
                                                    avisar('Ya estaba por número.'); }, children: [_jsx(ListOrdered, { size: 17 }), "Ordenar por n\u00FAmero"] }), faltan.length > 0 && _jsxs("button", { type: "button", onClick: () => guarda({ items: porNumero(b, [...(vivo.current?.items ?? []), ...faltan.map((f) => ({ ...temaDe(f), ...(f.numero !== null && f.categoria === nav ? { n: f.numero } : {}) }))]) }, `${cuantas(faltan.length)} al listado`), children: [_jsx(Plus, { size: 17 }), "A\u00F1adir ", faltan.length === 1 ? 'la que falta' : `las ${faltan.length} que faltan`] })] }), p.notes && _jsx("p", { className: "notas-pack", children: p.notes })] })] })), (!estrecho || parte === 'escoger') && (_jsx(Escoger, { nv: nv, p: p, b: b, todos: todos, off: off, notacion: notacion, detras: abierta === null ? '' : (items[abierta]?.title ?? ''), alFinal: () => setAbierta(null), racha: rc.n >= (nv ? 2 : 3) && !p.listado ? `Llevas ${rc.n} seguidas de ${colores.get(rc.sub)?.titulo.toLowerCase()}.` : '', enlazando: enlaza === null ? '' : (items[enlaza]?.title ?? ''), dejar: () => setEnlaza(null), anadir: (nuevas, que) => {
                            const x = nuevas[0];
                            if (enlaza !== null && x?.tipo === 'cancion') {
                                cambia(enlaza, { song: x.song }, `«${items[enlaza]?.title}» enlazada`);
                                setEnlaza(null);
                                if (estrecho)
                                    setParte('lista');
                            }
                            else
                                mete(nuevas, que);
                        } }))] }), datos && _jsx(DatosPack, { p: p, guarda: guarda, cerrar: () => setDatos(false) })] }));
}
function Campo({ valor, poner, numerico, ej, tipo }) {
    return _jsx("input", { type: tipo, defaultValue: valor, placeholder: ej, inputMode: numerico ? 'numeric' : undefined, onBlur: (e) => { if (e.target.value.trim() !== valor)
            poner(e.target.value.trim()); }, onKeyDown: (e) => { e.stopPropagation(); if (e.key === 'Enter')
            e.currentTarget.blur(); } }, valor);
}
function DatosTema({ i, f, notacion, cambia, sugerida, enlazar: enlaza }) {
    const tonos = f?.tono ? [...new Set([f.tono, ...Array.from({ length: 11 }, (_, k) => transportarTono(f.tono, k < 6 ? k + 1 : k - 11).tono), ...(i.key ? [i.key] : [])])] : [];
    return (_jsxs("div", { className: "tema-datos", children: [!f && _jsxs("div", { className: "fila-mandos", children: [sugerida && _jsxs("button", { type: "button", className: "principal", onClick: () => cambia({ song: sugerida.ref }), children: ["Es \u00AB", sugerida.titulo, "\u00BB"] }), _jsxs("button", { type: "button", onClick: enlaza, children: [_jsx(Search, { size: 17 }), "Buscar cu\u00E1l es"] }), _jsxs("a", { className: "boton", href: enlace('traer'), children: [_jsx(Plus, { size: 17 }), "A\u00F1adirla al cantoral"] })] }), _jsxs("div", { className: "fila-campos", children: [_jsxs("label", { children: [_jsx("span", { children: "C\u00F3mo sale en la lista" }), _jsx(Campo, { valor: i.title, poner: (v) => cambia({ title: v || (f?.titulo ?? i.title) }) })] }), _jsxs("label", { className: "corto", children: [_jsx("span", { children: "Tono" }), tonos.length ? _jsx("select", { value: i.key || f?.tono, onChange: (e) => cambia({ key: e.target.value === f?.tono ? undefined : e.target.value }), children: tonos.map((x) => _jsxs("option", { value: x, children: [mostrar(x, notacion), x === f?.tono ? ' (el suyo)' : ''] }, x)) })
                                : _jsx(Campo, { valor: mostrar(i.key ?? '', notacion), poner: (v) => cambia({ key: v ? aIngles(v) : undefined }) })] }), _jsxs("label", { className: "corto", children: [_jsx("span", { children: "Cejilla" }), _jsxs("select", { value: i.capo ?? '', onChange: (e) => cambia({ capo: e.target.value === '' ? undefined : Number(e.target.value) }), children: [_jsx("option", { value: "", children: f?.capo ? `La suya (${f.capo})` : 'Sin cambiar' }), Array.from({ length: 12 }, (_, k) => _jsx("option", { value: k, children: k || 'Sin cejilla' }, k))] })] }), _jsxs("label", { className: "corto", children: [_jsx("span", { children: "Dura" }), _jsx(Campo, { valor: i.duration ?? '', ej: f?.duracion || '2:30', poner: (v) => cambia({ duration: escribirDuracion(leerDuracion(v)) || undefined }) })] }), _jsxs("label", { className: "corto", children: [_jsx("span", { children: "P\u00E1gina" }), _jsx(Campo, { valor: i.page ?? '', poner: (v) => cambia({ page: v || undefined }) })] }), _jsxs("label", { className: "entero", children: [_jsx("span", { children: "Notas" }), _jsx(Campo, { valor: i.notes ?? '', ej: "Entra solo la guitarra\u2026", poner: (v) => cambia({ notes: v || undefined }) })] })] }), f && _jsxs("div", { className: "fila-mandos", children: [_jsxs("a", { className: "boton", href: enlace('cancion', f.path.replace(/^songs\//, '')), children: [_jsx(ExternalLink, { size: 17 }), "Abrir la canci\u00F3n"] }), i.duration && i.duration !== f.duracion && _jsxs("button", { type: "button", onClick: () => { hacer(ponerCampo(almacen.cat, f.path, 'duration', [i.duration], `«${f.titulo}» dura ${i.duration}`)); }, children: [_jsx(Clock, { size: 17 }), "Que dure siempre ", i.duration] })] })] }));
}
// ── De dónde escoger ──
function Escoger({ nv, p, b, todos, off, notacion, anadir, detras, alFinal, racha: aviso, enlazando, dejar }) {
    const { cat } = useAlmacen();
    const [cual, setCual] = useState('cantoral');
    const [q, setQ] = useState('');
    const [meta, setMeta] = useAjuste('metaVeces', 3);
    const [solo, setSolo] = useAjuste('soloFaltan', false);
    const [cmp, setCmp] = useAjuste(`cmp:${p.slug}`, { ed: '', mano: {} });
    const eds = useMemo(() => ediciones(cat.archivos), [cat]);
    const [otro, setOtro] = useState(() => deReferencia(todos, p)?.slug ?? '');
    const [verOff, setVerOff] = useState(false);
    const caja = useRef(null);
    useEffect(() => { if (enlazando) {
        setCual('cantoral');
        caja.current?.focus();
    } }, [enlazando]);
    const ed = eds.find((e) => e.clave === (cmp.ed || claveEdicion(p))) ?? eds[0];
    const rivales = (ed?.packs ?? []).filter((x) => x.slug !== p.slug);
    const cuenta = (x) => cmp.mano[x.slug] ?? seCanta(x);
    const elegidos = rivales.filter(cuenta);
    const antes = useMemo(() => veces(b, elegidos), [b, elegidos.map((x) => x.slug).join()]); // oxlint-disable-line react-hooks/exhaustive-deps
    const aqui = useMemo(() => veces(b, [p]), [b, p]);
    const nav = cat.porClave.get(NAVIDAD);
    const total = (k) => (antes.get(k)?.n ?? 0) + (aqui.get(k)?.n ?? 0);
    const poner = (x) => setCmp({ ed: ed.clave, mano: Object.fromEntries(rivales.map((y) => [y.slug, x(y)])) });
    const k = llano(q.trim());
    const deNavidad = (f) => f.categoria === nav || f.tambien.some((t) => t.categoria === NAVIDAD);
    const subF = (f) => (f.categoria === nav ? f.sub : (f.tambien.find((t) => t.categoria === NAVIDAD)?.sub ?? ''));
    // Lo que se ofrece: los villancicos, o el cantoral entero.
    const navidad = nv ? cat.filas.filter(deNavidad) : cat.filas;
    const encontradas = k ? cat.filas.filter((f) => llano(`${f.titulo} ${f.autor}`).includes(k)).sort((x, y) => Number(nv && deNavidad(y)) - Number(nv && deNavidad(x)) || Number(llano(y.titulo).startsWith(k)) - Number(llano(x.titulo).startsWith(k))).slice(0, 60) : [];
    const pasa = (f) => !solo || total(f.path) < meta;
    const fijas = nv ? navidad.filter((f) => f.categoria === nav && f.numero === 0) : [];
    const vivas = navidad.filter((f) => !fijas.includes(f) && !off.has(f.path));
    const grupos = !nv ? cat.categorias.map((c) => {
        const l = vivas.filter((f) => f.categoria === c);
        return { t: c.nombre, c: '', letra: c.letra, filas: l.filter(pasa), faltan: 0 };
    }).filter((g) => g.filas.length) : [
        { t: 'Himno y Feliz Navidad', c: '', filas: fijas, faltan: 0 },
        ...[...(nav?.subs ?? []).map((s) => ({ s: s.slug, t: s.titulo, c: s.color })), { s: '', t: 'Sin tipo', c: '' }].map((g) => {
            const l = vivas.filter((f) => (nav?.subs.some((s) => s.slug === subF(f)) ? subF(f) : '') === g.s);
            return { t: g.t, c: g.c, filas: l.filter(pasa), faltan: l.filter((f) => total(f.path) < meta).length };
        }),
    ].filter((g) => g.filas.length);
    const deFuera = [...antes].filter(([x]) => !navidad.some((f) => f.path === x) && !off.has(x)).map(([x, v]) => ({ x, v, f: cat.porPath.get(x) }));
    const apagadasF = navidad.filter((f) => off.has(f.path));
    const boton = (f) => {
        const v = antes.get(f.path);
        const n = total(f.path);
        const ya = aqui.get(f.path)?.n ?? 0;
        return (_jsx("li", { children: _jsxs("button", { type: "button", className: `escoge${ya ? ' ya' : ''}`, title: v ? `En ${v.en.join(', ')}` : undefined, onClick: () => { anadir([temaDe(f)], `«${f.titulo}» añadida`); if (q) {
                    setQ('');
                    caja.current?.focus();
                } }, children: [nv && deNavidad(f) ? _jsx("span", { className: "num", children: f.categoria === nav ? f.numero : '' }) : _jsx(LetraColor, { letra: f.letra, titulo: f.categoria.nombre }), _jsxs("span", { className: "tit", children: [f.titulo, ya > 0 && _jsxs("small", { children: ["Ya est\u00E1 aqu\u00ED", ya > 1 && ` ${ya} veces`] })] }), _jsx("span", { className: "tono-fila", children: f.tono && mostrar(f.tono, notacion) }), !p.listado && (nv ? deNavidad(f) && f.numero !== 0 : n > 0) && _jsx("span", { className: `cuantas-veces ${!nv ? '' : n === 0 ? 'cero' : n < meta ? 'poco' : 'bien'}`, "aria-label": `${n} veces`, children: n }), _jsx(Plus, { size: 16, "aria-hidden": true })] }) }, f.path));
    };
    const ref = todos.find((x) => x.slug === otro);
    return (_jsxs("section", { className: "escoger", "aria-label": "A\u00F1adir canciones", children: [_jsxs("div", { className: "filtros", children: [_jsx(Pestanas, { nombre: "De d\u00F3nde", valor: cual, cambiar: setCual, opciones: [['cantoral', 'Cantoral'], ['otro', 'Otro repertorio']] }), cual === 'cantoral' && _jsxs("label", { className: "buscar", children: [_jsx(Search, { size: 18, "aria-hidden": true }), _jsx("input", { ref: caja, type: "search", value: q, placeholder: "Cualquier canci\u00F3n", "aria-label": "Buscar canci\u00F3n", onChange: (e) => setQ(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && encontradas[0]) {
                                    anadir([temaDe(encontradas[0])], `«${encontradas[0].titulo}» añadida`);
                                    setQ('');
                                } } })] })] }), (detras || aviso || enlazando) && _jsx("p", { className: "detras", children: enlazando ? _jsxs(_Fragment, { children: ["\u00BFCu\u00E1l es \u00AB", enlazando, "\u00BB? ", _jsx("button", { type: "button", onClick: dejar, children: "Dejarlo" })] }) : _jsxs(_Fragment, { children: [detras && _jsxs(_Fragment, { children: ["Ir\u00E1n detr\u00E1s de \u00AB", detras, "\u00BB. ", _jsx("button", { type: "button", onClick: alFinal, children: "Al final" })] }), " ", aviso] }) }), cual === 'cantoral' ? (_jsxs(_Fragment, { children: [!k && !p.listado && nv && (_jsxs("div", { className: "filtros", children: [_jsx("button", { type: "button", className: "pildora", "aria-pressed": solo, onClick: () => setSolo(!solo), children: "Cantadas menos de" }), _jsx("input", { className: "numero", inputMode: "numeric", "aria-label": "Cu\u00E1ntas veces cantar cada una", defaultValue: meta, onBlur: (e) => setMeta(Math.max(0, Math.min(20, Number.parseInt(e.target.value, 10) || 0))), onKeyDown: (e) => e.key === 'Enter' && e.currentTarget.blur() }, meta), _jsx(Menu, { clase: "pildora", ancho: 320, boton: _jsxs(_Fragment, { children: ["Contando ", elegidos.length === rivales.length ? 'todos' : cuantas(elegidos.length, 'repertorio', 'repertorios'), _jsx(ChevronDown, { size: 14 })] }), children: () => (_jsxs(_Fragment, { children: [_jsx("div", { className: "menu-campos", children: _jsxs("label", { children: [_jsx("span", { children: "De qu\u00E9 edici\u00F3n" }), _jsx("select", { value: ed?.clave, onChange: (e) => setCmp({ ed: e.target.value, mano: {} }), children: eds.filter((e) => e.packs.length).map((e) => _jsx("option", { value: e.clave, children: e.titulo }, e.clave)) })] }) }), _jsxs("div", { className: "pildoras", children: [tandas(rivales).map((g) => _jsx("button", { type: "button", className: "pildora", onClick: () => poner((x) => g.slugs.includes(x.slug)), children: g.nombre }, g.nombre)), p.order && rivales.some((x) => x.order && x.order < p.order) && _jsx("button", { type: "button", className: "pildora", onClick: () => poner((x) => !!x.order && x.order < p.order && seCanta(x)), children: "Los anteriores" }), _jsx("button", { type: "button", className: "pildora", onClick: () => poner(seCanta), children: "Todos" }), _jsx("button", { type: "button", className: "pildora", onClick: () => poner(() => false), children: "Ninguno" })] }), rivales.map((x) => _jsxs("button", { type: "button", className: "opcion", role: "menuitemcheckbox", "aria-checked": cuenta(x), onClick: () => setCmp({ ed: ed.clave, mano: { ...cmp.mano, [x.slug]: !cuenta(x) } }), children: [_jsx("span", { className: "casilla" }), _jsx("span", { children: x.title }), _jsx("small", { children: x.items.filter((i) => i.tipo === 'cancion').length })] }, x.slug))] })) })] })), _jsx("div", { className: "rollo", children: k ? (encontradas.length ? _jsx("ul", { children: encontradas.map(boton) }) : _jsx(Vacio, { titulo: "No est\u00E1 en el cantoral", children: _jsxs("button", { type: "button", onClick: () => { anadir([{ tipo: 'cancion', song: null, title: q.trim() }], `«${q.trim()}» apuntada`); setQ(''); }, children: ["Apuntar \u00AB", q.trim(), "\u00BB igualmente"] }) })) : (_jsxs(_Fragment, { children: [grupos.map((g) => _jsxs("section", { className: 'letra' in g ? 'grupo-cat tinte' : 'grupo-cat', style: 'letra' in g ? tinte(colorCategoria(cat, g.letra)) : undefined, children: [_jsxs("header", { children: ['letra' in g && _jsx(LetraColor, { letra: g.letra }), _jsxs("h2", { children: [g.c && _jsx("i", { className: "punto-tipo", style: { background: g.c } }), g.t] }), g.faltan > 0 && !p.listado && _jsxs("span", { className: "tenue", children: ["faltan ", g.faltan] })] }), _jsx("ul", { children: g.filas.map(boton) })] }, g.t)), !grupos.length && _jsx(Vacio, { titulo: "Todas llegan" }), deFuera.length > 0 && _jsxs("section", { className: "grupo-cat", children: [_jsx("header", { children: _jsx("h2", { children: "En otros repertorios, fuera de Navidad" }) }), _jsx("ul", { children: deFuera.map(({ x, v, f }) => f ? boton(f) : _jsx("li", { children: _jsxs("button", { type: "button", className: "escoge", onClick: () => anadir([{ tipo: 'cancion', song: null, title: v.titulo }], `«${v.titulo}» añadida`), children: [_jsx("span", { className: "num" }), _jsxs("span", { className: "tit", children: [v.titulo, _jsx("small", { children: "No est\u00E1 en el cantoral" })] }), _jsx(Plus, { size: 16, "aria-hidden": true })] }) }, x)) })] }), apagadasF.length > 0 && _jsxs("section", { className: "grupo-cat", children: [_jsx("header", { children: _jsxs("button", { type: "button", "aria-expanded": verOff, onClick: () => setVerOff(!verOff), children: ["No se cantan este a\u00F1o (", apagadasF.length, ")", _jsx(ChevronDown, { size: 15 })] }) }), verOff && _jsx("ul", { className: "apagadas", children: apagadasF.map(boton) })] })] })) })] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "filtros", children: [_jsx("select", { "aria-label": "Qu\u00E9 repertorio", value: otro, onChange: (e) => setOtro(e.target.value), children: eds.map((e) => _jsx("optgroup", { label: e.titulo, children: [...e.packs, ...(e.listado ? [e.listado] : [])].filter((x) => x.slug !== p.slug).map((x) => _jsx("option", { value: x.slug, children: x.title }, x.slug)) }, e.clave)) }), ref && ref.items.length > 0 && _jsxs("button", { type: "button", onClick: () => anadir(ref.items.map((i) => copia(b, i)), `${cuantas(ref.items.filter((i) => i.tipo === 'cancion').length)} de «${ref.title}»`), children: [_jsx(Copy, { size: 16 }), "Copiarlas todas"] })] }), _jsx("div", { className: "rollo", children: _jsx("ul", { children: ref?.items.map((i, x) => {
                                const ya = i.tipo === 'cancion' && (aqui.get(claveItem(b, i))?.n ?? 0) > 0;
                                const f = b.fila(i);
                                return (_jsx("li", { children: _jsxs("button", { type: "button", className: `escoge${ya ? ' ya' : ''}`, onClick: () => anadir([copia(b, i)], `«${i.title}» añadida`), children: [_jsx("span", { className: "num", children: i.tipo === 'pausa' ? _jsx(Pause, { size: 15 }) : x + 1 }), _jsxs("span", { className: "tit", children: [i.title, (ya || (i.tipo === 'cancion' && i.notes)) && _jsx("small", { children: ya ? 'Ya está aquí' : i.tipo === 'cancion' && i.notes })] }), i.tipo === 'cancion' && _jsxs("span", { className: "tono-fila", children: [mostrar(i.key || f?.tono || '', notacion), (i.capo ?? f?.capo ?? 0) > 0 && _jsxs("small", { children: ["C", i.capo ?? f?.capo] })] }), _jsx(Plus, { size: 16, "aria-hidden": true })] }) }, x));
                            }) }) })] }))] }));
}
/** Con su tono, cejilla y notas de aquel día; sin lo de «este año no se canta». */
const copia = (b, i) => {
    if (i.tipo === 'pausa')
        return { ...i };
    const { off: _, ...x } = i;
    return { ...x, song: b.fila(i)?.ref ?? i.song };
};
function DatosPack({ p, guarda, cerrar }) {
    const evs = eventos(almacen.actual);
    const pon = (x) => guarda(x, `Datos de «${p.title}»`);
    const evento = (id, year) => {
        if (!id)
            return pon({ eventId: undefined, eventTitle: undefined, event: undefined, year: undefined });
        const ev = evs[id];
        const y = year ?? p.year ?? new Date().getFullYear();
        pon({ eventId: id, eventTitle: ev.title, year: y, choir: ev.choir ?? p.choir, place: ev.editions?.[String(y)]?.place ?? p.place });
    };
    return (_jsx(Dialogo, { titulo: "Datos del repertorio", cerrar: cerrar, pie: _jsxs(_Fragment, { children: [_jsx("span", { className: "hueco-flex" }), _jsx("button", { type: "button", className: "principal", onClick: cerrar, children: "Hecho" })] }), children: _jsxs("div", { className: "campos-dialogo", children: [_jsxs("label", { children: [_jsx("span", { children: "Evento" }), _jsxs("select", { value: p.eventId ?? '', onChange: (e) => evento(e.target.value), children: [_jsx("option", { value: "", children: "Sin evento" }), Object.entries(evs).map(([k, v]) => _jsx("option", { value: k, children: v.title }, k))] })] }), _jsxs("label", { children: [_jsx("span", { children: "A\u00F1o" }), _jsx(Campo, { valor: String(p.year ?? ''), numerico: true, poner: (v) => (p.eventId ? evento(p.eventId, Number(v) || undefined) : pon({ year: Number(v) || undefined })) })] }), _jsxs("label", { children: [_jsx("span", { children: "Lugar" }), _jsx(Campo, { valor: p.place ?? '', poner: (v) => pon({ place: v || undefined }) })] }), _jsxs("label", { children: [_jsx("span", { children: "Coro" }), _jsx(Campo, { valor: p.choir?.name ?? '', poner: (v) => pon({ choir: v ? { ...p.choir, name: v } : undefined }) })] }), _jsxs("label", { children: [_jsx("span", { children: "D\u00EDa" }), _jsx("input", { type: "date", defaultValue: p.date ?? '', onBlur: (e) => { if (e.target.value !== (p.date ?? ''))
                                pon({ date: e.target.value || undefined }); } }, p.date)] }), _jsxs("label", { children: [_jsx("span", { children: "Empieza a las" }), _jsx("input", { type: "time", defaultValue: p.start ?? '', onBlur: (e) => { if (e.target.value !== (p.start ?? ''))
                                pon({ start: e.target.value || undefined }); } }, p.start)] }), _jsxs("label", { children: [_jsx("span", { children: "Minutos que tiene que durar" }), _jsx(Campo, { valor: String(p.targetMinutes), numerico: true, poner: (v) => pon({ targetMinutes: Number.parseInt(v, 10) || 60 }) })] }), _jsxs("label", { children: [_jsx("span", { children: "Si no se sabe, cada una dura" }), _jsx(Campo, { valor: p.defaultDuration ?? '', ej: "2:30", poner: (v) => pon({ defaultDuration: escribirDuracion(leerDuracion(v)) || undefined }) })] }), _jsxs("label", { children: [_jsx("span", { children: "Orden en la edici\u00F3n" }), _jsx(Campo, { valor: String(p.order ?? ''), numerico: true, poner: (v) => pon({ order: Number.parseInt(v, 10) || undefined }) })] }), _jsxs("label", { className: "linea", children: [_jsx("input", { type: "checkbox", checked: esEnsayo(p), onChange: (e) => pon({ rehearsal: e.target.checked }) }), _jsx("span", { children: "Es un ensayo: no cuenta en las veces que se canta" })] }), _jsxs("label", { className: "linea", children: [_jsx("input", { type: "checkbox", checked: !!p.listado, onChange: (e) => pon({ listado: e.target.checked || undefined }) }), _jsx("span", { children: "Es el listado general: todas las de la edici\u00F3n" })] }), _jsxs("label", { className: "entero", children: [_jsx("span", { children: "Notas" }), _jsx("textarea", { defaultValue: p.notes ?? '', rows: 3, onBlur: (e) => { if (e.target.value.trim() !== (p.notes ?? ''))
                                pon({ notes: e.target.value.trim() || undefined }); } }, p.notes)] })] }) }));
}
