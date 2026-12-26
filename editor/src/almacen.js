/**
 * Todo el cantoral en memoria, en tres capas:
 *
 *   `publicado`  lo que tienen las apps
 *   `base`       lo mismo con lo que hay guardado en el servidor sin publicar, de todos
 *   `actual`     lo que se ve aquí
 *
 * Con base de datos (`comparte`) lo que va de `base` a `actual` se guarda solo a
 * los pocos segundos, y publicar es pasar lo guardado a publicado. Sin ella (el
 * NAS, la prueba, quien propone) `base` es lo publicado, y los cambios se quedan
 * en este navegador hasta entonces.
 *
 * Cualquier cosa que toque ficheros pasa por `aplicar` y se puede deshacer,
 * también las de muchas canciones a la vez.
 */
import { useSyncExternalStore } from 'react';
import { leerCatalogo, lote, slugDe } from './motor/catalogo';
import { guardarCopia, leerCopia } from './copia';
import { elegir, juntar, replantar, trozos } from './motor/juntar';
const CLAVE = 'cantoral:';
export const leer = (k) => {
    try {
        return localStorage.getItem(CLAVE + k);
    }
    catch {
        return null;
    }
};
export const guardar = (k, v) => {
    try {
        if (v === null)
            localStorage.removeItem(CLAVE + k);
        else
            localStorage.setItem(CLAVE + k, v);
        return true;
    }
    catch {
        return false;
    }
};
export const recordar = (k, serie) => {
    try {
        const v = leer(`ajuste:${k}`);
        return v === null ? serie : JSON.parse(v);
    }
    catch {
        return serie;
    }
};
export const apuntar = (k, v) => guardar(`ajuste:${k}`, JSON.stringify(v));
export class ErrorServidor extends Error {
    codigo;
    datos;
    constructor(mensaje, codigo, datos) {
        super(mensaje);
        this.codigo = codigo;
        this.datos = datos;
    }
}
/** Si la última vez que se llamó al servidor no se llegó a él. */
export const red = {
    cortada: false,
    alCambiar: () => { },
    pon(cortada) {
        if (cortada === red.cortada)
            return;
        red.cortada = cortada;
        red.alCambiar();
    },
};
/** Llama al servidor. Los errores llegan con un texto que se puede enseñar. `tope`, en segundos. */
export async function pedir(ruta, cuerpo, metodo, tope, sigue = false) {
    let r;
    try {
        const signal = tope ? AbortSignal.timeout(tope * 1000) : undefined;
        r = await fetch(ruta, cuerpo === undefined
            ? { method: metodo ?? 'GET', signal }
            : cuerpo instanceof FormData
                ? { method: metodo ?? 'POST', body: cuerpo, signal }
                : { method: metodo ?? 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal, keepalive: sigue });
    }
    catch (e) {
        // Que algo tarde demasiado no quiere decir que no haya conexión.
        if (e.name !== 'TimeoutError' || !navigator.onLine)
            red.pon(true);
        throw new ErrorServidor('No llego al servidor. Mira la conexión y prueba otra vez.', 0, {});
    }
    red.pon(false);
    const j = await r.json().catch(() => null);
    if (r.status === 401 && j?.entrar)
        window.dispatchEvent(new Event('sin-sesion'));
    if (!r.ok || !j)
        throw new ErrorServidor(j?.error || `El servidor ha fallado (${r.status}).`, r.status, j ?? {});
    return j;
}
/** Con qué se reconoce un borrador: la ruta publicada, o `+ruta` si es nueva (`mesa.py`). */
export const claveDe = (c) => (c.antes === null ? `+${c.path}` : c.de ?? c.path);
const igualCambio = (a, b) => a.path === b.path && (a.de ?? null) === (b.de ?? null) && a.antes === b.antes && a.despues === b.despues;
/** Dónde guarda cada pestaña lo que aún no está en el servidor. */
export const claveTrabajo = (hueco) => (hueco ? `trabajo:${hueco}` : 'trabajo');
/** Los sitios que tienen algo dentro. */
export function huecosConAlgo() {
    try {
        return Object.keys(localStorage).flatMap((k) => (k === `${CLAVE}trabajo` ? [''] : k.startsWith(`${CLAVE}trabajo:`) ? [k.slice(CLAVE.length + 8)] : []));
    }
    catch {
        return [];
    }
}
/** Lo que había a medias en este navegador, también como se guardaba antes. */
function aMedias(k) {
    const g = JSON.parse(leer(k) ?? 'null');
    if (!g?.cambios)
        return { pend: g?.pend ?? [], choques: g?.choques ?? [], propuestas: g?.propuestas ?? [], enviado: g?.enviado };
    const de = new Map(g.movidas);
    const origenes = new Set(de.values());
    const pend = [];
    for (const [path, [antes, despues]] of Object.entries(g.cambios)) {
        const d = de.get(path);
        if (d)
            pend.push({ path, de: d, antes: g.cambios[d]?.[0] ?? null, despues });
        if (origenes.has(path) ? !d && despues !== null : !d)
            pend.push({ path, antes: origenes.has(path) ? null : antes, despues });
        else if (d && antes !== null && !origenes.has(path))
            pend.push({ path, antes, despues: null });
    }
    return { pend, choques: [], propuestas: [] };
}
export const COMO_VA = {
    espera: 'Sin salir todavía', lanzado: 'De camino a GitHub', github: 'En GitHub, subiendo a las apps', listo: 'En las apps', fallo: 'No ha llegado a las apps', parado: 'Se ha quedado parado',
};
/** Sigue cada archivo de `encima` por dos capas. Solo salen los que cambian de sitio. */
function componer(actual, encima, base, debajo, fondo) {
    const [idasE, idasD] = [new Set(encima.values()), new Set(debajo.values())];
    const out = new Map();
    for (const path of actual.keys()) {
        const medio = encima.get(path) ?? (base.has(path) && !idasE.has(path) ? path : undefined);
        if (medio === undefined)
            continue;
        const de = debajo.get(medio) ?? (fondo.has(medio) && !idasD.has(medio) ? medio : undefined);
        if (de !== undefined && de !== path)
            out.set(path, de);
    }
    return out;
}
/** Lo que cambia de un cantoral a otro. */
function cambiosEntre(antes, ahora, movidas) {
    const out = [];
    const origenes = new Set(movidas.values());
    for (const [path, texto] of ahora) {
        const de = movidas.get(path);
        // Si la que estaba aquí se ha ido a otro sitio, esta es nueva aunque el archivo ya existiera.
        const habia = !de && origenes.has(path) ? null : antes.get(de ?? path) ?? null;
        if (de || habia !== texto)
            out.push({ path, de, antes: habia, despues: texto });
    }
    for (const [path, habia] of antes) {
        if ((!ahora.has(path) || movidas.has(path)) && !origenes.has(path))
            out.push({ path, antes: habia, despues: null });
    }
    return out;
}
/** Hay algo que decidir antes de publicar. */
export class HayChoques extends Error {
}
export class Almacen {
    publicado = new Map();
    base = new Map();
    actual = new Map();
    modo = 'prueba';
    /** El de la nube: guarda en una base de datos y no tiene el repositorio al lado. */
    nube = false;
    ia = false;
    /** La versión publicada de la que se parte. */
    foto = '';
    cargado = false;
    /** El sitio de esta pestaña en el navegador. */
    hueco = '';
    sinSitio = false;
    publicando = false;
    /** Para no hacer caso a una respuesta más vieja que lo último que se sabe. */
    vez = 0;
    /** Lo que se edita se guarda solo en el servidor y lo ven los demás. */
    comparte = false;
    /** Cómo va lo de guardar, cuando se comparte. */
    guardado = 'si';
    /** Por qué no se ha podido guardar. */
    porque = '';
    /** Dónde está ahora → dónde está en `base`. */
    movidas = new Map();
    /** Dónde está en `base` → dónde está publicada. */
    vivas = new Map();
    borradores = new Map();
    rev = -1;
    /** Mientras se guarda: a dónde volver si falla. */
    vuelo = null;
    fila = Promise.resolve();
    relojGuardar;
    relojCopia;
    /** Se ha abierto sin conexión, con la copia de este día. En milisegundos. */
    deCopia = null;
    /** Desde cuándo hay algo sin guardar. */
    espera = 0;
    choques = new Map();
    /** Propuestas de colaboradores aceptadas que van con lo pendiente. */
    propuestas = new Set();
    /** Las que ya sabe el servidor. */
    propuestasAlli = [];
    hechos = [];
    deshechos = [];
    oyentes = new Set();
    vuelta = 0;
    catalogo = null;
    pend = null;
    deDonde = null;
    reloj;
    /** El editor de la canción abierta se entera por aquí de lo que cambia fuera. */
    alMover = () => { };
    alCambiar = () => { };
    suscribir = (f) => {
        this.oyentes.add(f);
        return () => this.oyentes.delete(f);
    };
    version = () => this.vuelta;
    avisa() {
        this.vuelta++;
        this.catalogo = null;
        this.pend = null;
        this.deDonde = null;
        if (this.comparte && this.guardado === 'si' && !this.vuelo && this.algoMio())
            this.guardado = 'guardando';
        for (const f of this.oyentes)
            f();
        clearTimeout(this.reloj);
        this.reloj = setTimeout(this.persistir, 250);
        this.guardarPronto();
    }
    algoMio() {
        if (this.movidas.size || this.actual.size !== this.base.size)
            return true;
        for (const [p, t] of this.actual)
            if (this.base.get(p) !== t)
                return true;
        return false;
    }
    repinta() {
        this.vuelta++;
        for (const f of this.oyentes)
            f();
    }
    get cat() {
        this.catalogo ??= leerCatalogo(this.actual);
        return this.catalogo;
    }
    leer = (path) => this.actual.get(path) ?? null;
    /** De cada una que no está donde está publicada, dónde lo está. */
    get origenes() {
        this.deDonde ??= this.comparte ? componer(this.actual, this.movidas, this.base, this.vivas, this.publicado) : this.movidas;
        return this.deDonde;
    }
    /** Dónde está publicada, o null si es nueva. */
    origen(path) {
        const de = this.origenes.get(path);
        if (de)
            return de;
        return this.publicado.has(path) && ![...this.origenes.values()].includes(path) ? path : null;
    }
    /** Lo publicado de una, o null si es nueva. */
    publicada(path) {
        const de = this.origen(path);
        return de === null ? null : this.publicado.get(de) ?? null;
    }
    /** Pone lo publicado y, encima, lo que había a medias en este navegador. */
    cargar(archivos) {
        this.publicado = new Map(Object.entries(archivos));
        return this.asentar(this.publicado);
    }
    /** Pone otra base debajo de lo mío. */
    asentar(base, vivas = new Map()) {
        const g = this.cargado ? this.aGuardar() : aMedias(claveTrabajo(this.hueco));
        // Si llegó, lo mío parte de ahí: no es que otra persona haya cambiado lo mismo.
        const enviado = new Map(g.enviado);
        const pend = g.pend.map((c) => (enviado.has(c.path) && base.get(c.path) === enviado.get(c.path) ? { path: c.path, antes: enviado.get(c.path), despues: c.despues } : c));
        const r = replantar(base, pend, new Map(g.choques), this.cargado ? this.base : undefined);
        const antes = this.actual;
        this.base = base;
        this.vivas = vivas;
        this.actual = r.actual;
        this.movidas = r.movidas;
        this.choques = r.choques;
        this.propuestas = new Set(g.propuestas);
        // Lo abierto sigue a su canción aunque otra persona le haya cambiado el número.
        const mueve = [];
        const nuevas = [...r.actual.keys()].filter((p) => p.endsWith('.cho') && !antes.has(p));
        for (const p of antes.keys()) {
            if (!p.endsWith('.cho') || r.actual.has(p))
                continue;
            const mismas = nuevas.filter((q) => slugDe(q.split('/').pop()) === slugDe(p.split('/').pop()));
            const a = mismas.find((q) => r.actual.get(q) === antes.get(p)) ?? mismas[0];
            if (a)
                mueve.push([p, a]);
        }
        if (mueve.length)
            this.alMover(mueve);
        const cambian = this.cargado ? [...new Set([...antes.keys(), ...r.actual.keys()])].filter((p) => antes.get(p) !== r.actual.get(p)) : [];
        this.cargado = true;
        this.avisa();
        for (const p of cambian)
            this.alCambiar(p, true);
        return r;
    }
    poner(path, texto) {
        if (texto === null)
            this.actual.delete(path);
        else
            this.actual.set(path, texto);
    }
    /** Lo que solo está en este navegador. */
    aGuardar() {
        // Lo que va de camino al servidor cuenta como sin guardar hasta que contesta.
        const v = this.vuelo;
        const base = v?.base ?? this.base;
        const pend = cambiosEntre(base, this.actual, v ? componer(this.actual, this.movidas, this.base, v.movidas, base) : this.movidas);
        return {
            pend,
            choques: pend.flatMap(({ path, despues }) => {
                const c = despues === null ? null : this.sinDecidir(path, despues);
                return c ? [[path, c]] : [];
            }),
            propuestas: pend.length || this.comparte ? [...this.propuestas] : [],
            ...(v && { enviado: pend.flatMap(({ path }) => { const t = this.base.get(path); return t === undefined ? [] : [[path, t]]; }) }),
        };
    }
    persistir = () => {
        clearTimeout(this.reloj);
        // Sin abrir no hay nada que guardar, y se borraría lo que hubiera.
        if (!this.cargado)
            return;
        const g = this.aGuardar();
        const sinSitio = !guardar(claveTrabajo(this.hueco), g.pend.length ? JSON.stringify(g) : null);
        if (sinSitio !== this.sinSitio) {
            this.sinSitio = sinSitio;
            this.repinta();
        }
    };
    /** Lo escribe el editor de la canción: su deshacer es el suyo. */
    escribir(path, texto) {
        if (!this.actual.has(path) || this.actual.get(path) === texto)
            return;
        this.actual.set(path, texto);
        this.avisa();
    }
    seguir(mueve) {
        // De una vez: en un intercambio, el destino de una es el origen de otra.
        const origen = mueve.map(([de]) => this.movidas.get(de) ?? de);
        const choques = mueve.map(([de]) => this.choques.get(de));
        for (const [de] of mueve) {
            this.movidas.delete(de);
            this.choques.delete(de);
        }
        mueve.forEach(([, a], i) => {
            if (origen[i] !== a && this.base.has(origen[i]))
                this.movidas.set(a, origen[i]);
            const ch = choques[i];
            if (ch)
                this.choques.set(a, ch);
        });
        this.alMover(mueve);
    }
    /** Hace un cambio. Devuelve si ha cambiado algo. */
    aplicar(l, propuesta = '') {
        const cambios = [...l.pon]
            .map(([path, despues]) => ({ path, antes: this.actual.get(path) ?? null, despues }))
            .filter((c) => c.antes !== c.despues);
        if (!cambios.length)
            return false;
        this.hechos.push({ titulo: l.titulo, mueve: l.mueve, cambios, propuesta: propuesta || undefined });
        if (propuesta)
            this.propuestas.add(propuesta);
        if (this.hechos.length > 200)
            this.hechos.shift();
        this.deshechos = [];
        for (const c of cambios)
            this.poner(c.path, c.despues);
        this.seguir(l.mueve);
        this.avisa();
        for (const c of cambios)
            this.alCambiar(c.path);
        return true;
    }
    get ultimo() {
        return this.hechos.at(-1)?.titulo ?? null;
    }
    get siguiente() {
        return this.deshechos.at(-1)?.titulo ?? null;
    }
    /**
     * Vuelve atrás el último cambio de ficheros. Si después se ha escrito en una
     * canción que solo cambió de sitio, vuelve a su sitio con lo escrito.
     */
    revertir(p, atras) {
        const mueve = atras ? p.mueve.map(([de, a]) => [a, de]) : p.mueve;
        const viejo = new Map(p.cambios.map((c) => [c.path, atras ? c.despues : c.antes]));
        const nuevo = new Map(p.cambios.map((c) => [c.path, atras ? c.antes : c.despues]));
        const pon = new Map(nuevo);
        const llega = new Map(mueve);
        for (const [path, esperado] of viejo) {
            const hay = this.actual.get(path) ?? null;
            if (hay === esperado || (nuevo.has(path) && hay === nuevo.get(path)))
                continue;
            const a = llega.get(path);
            if (hay === null || a === undefined || nuevo.get(a) !== esperado)
                return null;
            pon.set(a, hay);
        }
        const cambios = [...pon].map(([path, despues]) => ({ path, antes: this.actual.get(path) ?? null, despues }));
        for (const c of cambios)
            this.poner(c.path, c.despues);
        if (p.propuesta)
            this.propuestas[atras ? 'delete' : 'add'](p.propuesta);
        this.seguir(mueve);
        this.avisa();
        for (const c of cambios)
            this.alCambiar(c.path);
        return p;
    }
    deshacer = () => {
        const p = this.hechos.pop();
        if (!p)
            return null;
        if (!this.revertir(p, true))
            return `No puedo deshacer «${p.titulo}»: después se ha cambiado algo de lo mismo.`;
        this.deshechos.push(p);
        return `Deshecho: ${p.titulo}`;
    };
    rehacer = () => {
        const p = this.deshechos.pop();
        if (!p)
            return null;
        if (!this.revertir(p, false))
            return `No puedo rehacer «${p.titulo}».`;
        this.hechos.push(p);
        return p.titulo;
    };
    sinDecidir(path, texto) {
        const c = this.choques.get(path);
        return c && (c.suyo === null || trozos(c, texto).length) ? c : null;
    }
    /** Decide un trozo de los que también ha cambiado otra persona. */
    decidir(path, cual, que) {
        const c = this.choques.get(path);
        const mio = this.actual.get(path);
        if (!c || mio === undefined)
            return;
        if (c.suyo === null) {
            this.choques.delete(path);
            if (que === 'suyo')
                this.actual.delete(path);
        }
        else {
            const r = elegir(path, c, mio, cual, que);
            if (r.choque)
                this.choques.set(path, r.choque);
            else
                this.choques.delete(path);
            this.actual.set(path, r.texto);
        }
        this.avisa();
        this.alCambiar(path);
    }
    /** Todo lo que hay sin publicar. Si se comparte, también lo de los demás. */
    pendientes() {
        this.pend ??= cambiosEntre(this.publicado, this.actual, this.origenes).map((c) => ({
            ...c,
            tipo: c.de ? 'movida' : c.antes === null ? 'nueva' : c.despues === null ? 'borrada' : 'cambiada',
            choque: c.despues === null ? null : this.sinDecidir(c.path, c.despues),
            quienes: this.borradores.get(claveDe(c))?.quienes ?? [],
        })).sort((a, b) => a.path.localeCompare(b.path, 'es', { numeric: true }));
        return this.pend;
    }
    /** Deja como están publicadas las que se pueda, y dice cuántas no. Se puede deshacer. */
    descartar(ps, titulo = 'Cambio descartado') {
        const l = lote(titulo);
        let van = ps;
        // Su sitio de antes puede ser ya de otra que se queda.
        for (;;) {
            const libres = new Set(van.map((p) => p.path));
            const caben = van.filter((p) => { const a = p.de ?? p.path; return !this.actual.has(a) || libres.has(a); });
            if (caben.length === van.length)
                break;
            van = caben;
        }
        for (const p of van) {
            if (p.de)
                l.mueve.push([p.path, p.de]);
            if (p.despues !== null)
                l.pon.set(p.path, null);
        }
        for (const p of van)
            if (p.antes !== null)
                l.pon.set(p.de ?? p.path, p.antes);
        if (van.length)
            this.aplicar(l);
        return ps.length - van.length;
    }
    descartarTodo() {
        this.descartar(this.pendientes(), 'Todo como está publicado');
        this.propuestas.clear();
    }
    /**
     * Lo que propone otra persona, con lo mío. Se puede deshacer. Devuelve en
     * cuántas canciones hay algo que decidir, o null si ya no cambia nada.
     */
    incorporar(id, titulo, cambios) {
        const r = replantar(this.publicado, cambios);
        const mia = new Map([...this.origenes].map(([a, de]) => [de, a]));
        const l = lote(titulo);
        const choques = [];
        const origenes = new Set(r.movidas.values());
        for (const path of new Set([...r.actual.keys(), ...this.publicado.keys()])) {
            const texto = r.actual.get(path);
            const de = r.movidas.get(path) ?? path;
            const nueva = !r.movidas.has(path) && origenes.has(path);
            const antes = nueva ? null : this.publicado.get(de) ?? null;
            if (texto === undefined) {
                if (!origenes.has(path) && this.actual.has(mia.get(path) ?? path))
                    l.pon.set(mia.get(path) ?? path, null);
                continue;
            }
            if (de === path && antes === texto)
                continue;
            const aqui = antes === null ? path : mia.get(de) ?? de;
            const a = aqui === de ? path : aqui;
            const hay = this.actual.get(aqui);
            const j = hay === undefined ? { texto, choque: null } : juntar(path, antes, hay, texto);
            if (a !== aqui && hay !== undefined) {
                l.mueve.push([aqui, a]);
                if (!l.pon.has(aqui))
                    l.pon.set(aqui, null);
            }
            l.pon.set(a, j.texto);
            const ch = j.choque ?? r.choques.get(path);
            if (ch)
                choques.push([a, ch]);
        }
        if (!this.aplicar(l, id) && !choques.length)
            return null;
        for (const [p, c] of choques)
            this.choques.set(p, c);
        this.avisa();
        return choques.length;
    }
    sinPropuesta(id) {
        this.propuestas.delete(id);
        this.avisa();
    }
    // ── Con el servidor ──
    abrir() {
        return this.enFila(() => this.leerTodo());
    }
    async leerTodo() {
        const vez = ++this.vez;
        let r;
        try {
            r = await pedir('/api/editor/estado');
        }
        catch (e) {
            // Con el cantoral ya abierto, se sigue con lo que hay.
            const c = !this.cargado && e instanceof ErrorServidor && e.codigo === 0 ? await leerCopia() : undefined;
            if (!c)
                throw e;
            if (vez !== this.vez)
                return null;
            this.deCopia = c.cuando;
            r = { ...c, ...c.todo };
        }
        if (vez !== this.vez)
            return null;
        this.modo = r.modo;
        this.nube = !!r.nube;
        this.ia = r.ia;
        this.comparte = !!r.comparte;
        if (!this.comparte) {
            this.foto = r.foto;
            const j = this.cargar(r.archivos);
            this.copiarPronto();
            return j;
        }
        return this.recibir(r, true);
    }
    // ── La copia para abrir sin conexión (`copia.ts`) ──
    /** Lo que se sabe del servidor, como lo mandaría él entero. */
    retrato() {
        return {
            foto: this.foto, rev: this.rev, archivos: Object.fromEntries(this.publicado), propuestas: [...this.propuestasAlli],
            borradores: [...this.borradores].map(([clave, b]) => ({ clave, path: b.path, de: b.de ?? null, antes: b.antes, texto: b.despues, quienes: b.quienes })),
        };
    }
    copiarPronto() {
        // La copia que se acaba de abrir no es noticia, ni se le cambia la fecha.
        if (red.cortada)
            return;
        clearTimeout(this.relojCopia);
        this.relojCopia = setTimeout(this.copiar, 3000);
    }
    copiar = () => {
        if (this.relojCopia === undefined || !this.cargado)
            return;
        clearTimeout(this.relojCopia);
        this.relojCopia = undefined;
        void guardarCopia({ cuando: Date.now(), modo: this.modo, nube: this.nube, ia: this.ia, comparte: this.comparte, todo: this.retrato() });
    };
    /** Al salir de la cuenta no se queda nada por copiar. */
    sinCopia() {
        clearTimeout(this.relojCopia);
        this.relojCopia = undefined;
    }
    /** Una detrás de otra, para que `foto` y `rev` sean siempre las de verdad. */
    enFila(f) {
        const r = this.fila.then(f);
        this.fila = r.catch(() => { });
        return r;
    }
    /** La versión de la que se parte, para que el servidor conteste solo lo nuevo. */
    get desde() {
        return { foto: this.foto, rev: this.rev };
    }
    /** Lo nuevo del servidor, con lo mío encima. Devuelve null si no había nada. `todo`: no es lo nuevo, es todo. */
    recibir(n, todo = false) {
        if (!todo && n.foto === this.foto && n.rev === this.rev)
            return null;
        // Lo de los demás que ya se veía no es una sorpresa cuando lo publican.
        const conocido = this.cargado ? new Map([...this.publicado, ...this.base]) : null;
        this.foto = n.foto;
        this.rev = n.rev;
        this.publicado = new Map(todo ? [] : this.publicado);
        if (todo)
            this.borradores.clear();
        for (const [path, t] of Object.entries(n.archivos ?? {})) {
            if (t === null)
                this.publicado.delete(path);
            else
                this.publicado.set(path, t);
        }
        for (const b of n.borradores ?? []) {
            const antes = b.antes === undefined ? this.publicado.get(b.clave) ?? null : b.antes;
            this.borradores.set(b.clave, { path: b.path, de: b.de ?? undefined, antes, despues: b.igual ? antes : b.texto ?? null, quienes: b.quienes });
        }
        if (n.hay) {
            const hay = new Set(n.hay);
            for (const k of this.borradores.keys())
                if (!hay.has(k))
                    this.borradores.delete(k);
        }
        const bs = [...this.borradores.values()];
        // Si alguno partía de otra cosa es que ha cambiado en GitHub: se busca dónde está, y manda el borrador.
        const alDia = bs.every((b) => b.antes === null || this.publicado.get(b.de ?? b.path) === b.antes);
        const viva = replantar(this.publicado, bs, undefined, conocido ?? (alDia ? this.publicado : undefined));
        const r = this.asentar(viva.actual, viva.movidas);
        if (n.propuestas) {
            const quitadas = conocido ? this.propuestasAlli.filter((p) => !this.propuestas.has(p)) : [];
            const mias = [...this.propuestas].filter((p) => !this.propuestasAlli.includes(p));
            this.propuestas = new Set([...n.propuestas.filter((p) => !quitadas.includes(p)), ...mias]);
            this.propuestasAlli = n.propuestas;
        }
        this.copiarPronto();
        return r;
    }
    /** Lo que tiene que haber guardado y no hay. `decide`: queda algo que elegir y se deja fuera. */
    porGuardar() {
        const decide = new Set();
        const quiero = new Map();
        for (const p of this.pendientes()) {
            if (!p.choque) {
                quiero.set(claveDe(p), p);
                continue;
            }
            // Si además cambia de sitio, lo que venga detrás depende de ella.
            if (this.movidas.has(p.path))
                return null;
            decide.add(p.path);
        }
        // De lo que hay que decidir, se queda lo que haya allí.
        for (const path of decide) {
            const k = claveDe({ path, antes: this.publicada(path), despues: null, de: this.origenes.get(path) });
            const b = this.borradores.get(k);
            if (b)
                quiero.set(k, b);
        }
        const pon = [...quiero].filter(([k, c]) => { const b = this.borradores.get(k); return !b || !igualCambio(b, c); }).map(([, { path, de, antes, despues }]) => ({ path, de, antes, despues }));
        const quita = [...this.borradores.keys()].filter((k) => !quiero.has(k));
        return { pon, quita, decide, propuestas: [...this.propuestas].sort().join() !== [...this.propuestasAlli].sort().join() };
    }
    guardarPronto(en = 1200) {
        if (!this.comparte || !this.cargado || this.vuelo)
            return;
        clearTimeout(this.relojGuardar);
        this.espera ||= Date.now();
        this.relojGuardar = setTimeout(this.alReloj, Math.max(0, Math.min(en, this.espera + 5000 - Date.now())));
    }
    marca(g, porque = '') {
        if (this.guardado === g && this.porque === porque)
            return;
        this.guardado = g;
        this.porque = porque;
        this.repinta();
    }
    /** Sin esperar: al irse de la página. */
    guardarYa = () => this.guardarPronto(0);
    alReloj = () => void this.enFila(() => this.guardar()).catch(() => { });
    /** Guarda en el servidor lo que falte. Si otra persona se ha adelantado, junta lo suyo y
     * vuelve. Con `todo`, también lo que se escriba mientras tanto. */
    async guardar(todo = false) {
        clearTimeout(this.relojGuardar);
        this.espera = 0;
        for (let intento = 0; intento < 6 && this.comparte && this.cargado; intento++) {
            const g = this.porGuardar();
            if (!g || (!g.pon.length && !g.quita.length && !g.propuestas)) {
                return !g || g.decide.size ? this.marca('no', 'Otra persona ha cambiado lo mismo que tú. Elige con qué te quedas y se guarda.') : this.marca('si');
            }
            this.marca('guardando');
            const propuestas = [...this.propuestas];
            // Se da por guardado ya: lo que se escriba mientras tanto parte de aquí.
            const base = new Map(this.actual);
            for (const p of g.decide) {
                const habia = this.base.get(p);
                if (habia === undefined)
                    base.delete(p);
                else
                    base.set(p, habia);
            }
            const atras = { base: this.base, vivas: this.vivas, movidas: this.movidas };
            const vivas = new Map(this.origenes);
            this.vuelo = atras;
            this.base = base;
            this.vivas = vivas;
            this.movidas = new Map();
            this.deDonde = null;
            try {
                const r = await pedir('/api/editor/guardar', { ...this.desde, pon: g.pon, quita: g.quita, propuestas }, 'POST', 25);
                this.vuelo = null;
                this.rev = r.rev;
                for (const k of g.quita)
                    this.borradores.delete(k);
                for (const c of g.pon)
                    this.borradores.set(claveDe(c), { ...c, quienes: r.quienes[claveDe(c)] ?? [] });
                this.propuestasAlli = propuestas;
                this.guardado = this.algoMio() ? 'guardando' : 'si';
                this.alGuardar();
                this.porque = '';
                this.copiarPronto();
                this.avisa();
                if (!todo && !g.decide.size)
                    return;
            }
            catch (e) {
                this.movidas = componer(this.actual, this.movidas, this.base, atras.movidas, atras.base);
                this.base = atras.base;
                this.vivas = atras.vivas;
                this.vuelo = null;
                this.deDonde = this.pend = null;
                if (!(e instanceof ErrorServidor) || !e.datos.novedades) {
                    this.marca('no', e.message);
                    clearTimeout(this.relojGuardar);
                    this.relojGuardar = setTimeout(this.alReloj, 6000);
                    throw e;
                }
                const j = this.recibir(e.datos.novedades);
                if (j)
                    this.alJuntar(j);
            }
        }
    }
    alGuardar = () => { };
    /** Ha llegado algo de otra persona al ir a guardar. */
    alJuntar = () => { };
    /** Pasa a publicado lo elegido de lo que hay guardado, y lo manda a las apps. */
    publicarGuardado(mensaje, claves) {
        this.publicando = true;
        return this.enFila(async () => {
            for (let intento = 0;; intento++) {
                await this.guardar(true);
                if (!this.porGuardar() || this.pendientes().some((p) => p.choque && claves.includes(claveDe(p))))
                    throw new HayChoques('Antes de publicar, elige con qué te quedas.');
                try {
                    const r = await pedir('/api/editor/publicar', { ...this.desde, mensaje, claves });
                    this.recibir(r.novedades);
                    return r.envio;
                }
                catch (e) {
                    if (!(e instanceof ErrorServidor) || !e.datos.novedades || intento >= 3)
                        throw e;
                    const j = this.recibir(e.datos.novedades);
                    if (j)
                        this.alJuntar(j);
                }
            }
        }).finally(() => { this.publicando = false; });
    }
    /** Sin compartir. Si otra persona ha publicado mientras tanto, lo junta y vuelve a probar. */
    async publicar(mensaje) {
        this.publicando = true;
        this.vez++;
        try {
            return await this.mandar(mensaje, 0);
        }
        finally {
            this.publicando = false;
        }
    }
    async mandar(mensaje, intento) {
        if (this.pendientes().some((p) => p.choque))
            throw new HayChoques('Antes de publicar, elige con qué te quedas.');
        const enviados = new Map();
        const cambios = [];
        for (const path of new Set([...this.base.keys(), ...this.actual.keys()])) {
            const antes = this.base.get(path) ?? null;
            const texto = this.actual.get(path) ?? null;
            if (antes === texto)
                continue;
            enviados.set(path, texto);
            cambios.push({ path, antes, texto });
        }
        const movidas = this.movidas;
        try {
            const r = await pedir('/api/editor/publicar', { mensaje, foto: this.foto, cambios, propuestas: [...this.propuestas] });
            // Lo que se haya escrito mientras se publicaba sigue pendiente.
            const base = new Map(this.base);
            for (const [path, t] of enviados) {
                if (t === null)
                    base.delete(path);
                else
                    base.set(path, t);
            }
            this.hechos = [];
            this.deshechos = [];
            this.movidas = new Map([...this.movidas].filter(([a, de]) => movidas.get(a) !== de));
            this.choques = new Map();
            this.propuestas = new Set();
            this.base = this.publicado = base;
            this.foto = r.foto;
            if (r.archivos)
                this.cargar(r.archivos);
            else
                this.avisa();
            this.persistir();
            return r;
        }
        catch (e) {
            if (!(e instanceof ErrorServidor) || e.codigo !== 409 || !e.datos.archivos)
                throw e;
            this.foto = String(e.datos.foto);
            this.cargar(e.datos.archivos);
            if (!this.pendientes().length)
                return { subido: true, foto: this.foto, archivos: null };
            if (intento >= 3)
                throw e;
            return this.mandar(mensaje, intento + 1);
        }
    }
}
export const almacen = new Almacen();
red.alCambiar = () => almacen.repinta();
export function useAlmacen() {
    useSyncExternalStore(almacen.suscribir, almacen.version);
    return almacen;
}
