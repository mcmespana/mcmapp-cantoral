/**
 * Un solo texto para todas las vistas. La vista de acordes, el ChordPro y la
 * ficha mandan sus cambios aquí, y comparten el mismo deshacer.
 */
import { history, isolateHistory, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { EditorState, Transaction } from '@codemirror/state';
import { useSyncExternalStore } from 'react';
import { almacen, apuntar } from './almacen';
import { parejas } from './motor/diferencias';
class Mesa {
    /** El archivo abierto. Cambia si se renumera o se mueve; `apertura` no. */
    path = null;
    apertura = 0;
    state = EditorState.create();
    view = null;
    /** La línea en la que se está trabajando (desde 0). La siguen las tres vistas. */
    linea = 0;
    /** Quién la ha movido: esa vista no se desplaza a sí misma. */
    quien = '';
    extensiones = [];
    oyentes = new Set();
    foto = 0;
    suscribir = (f) => {
        this.oyentes.add(f);
        return () => this.oyentes.delete(f);
    };
    version = () => this.foto;
    avisa() {
        this.foto++;
        for (const f of this.oyentes)
            f();
    }
    get texto() {
        return this.state.doc.toString();
    }
    /** Lo publicado de esta canción, o null si es nueva. */
    get publicada() {
        return this.path ? almacen.publicada(this.path) : null;
    }
    get cambiada() {
        return this.path !== null && this.texto !== this.publicada;
    }
    get puedeDeshacer() {
        return undoDepth(this.state) > 0;
    }
    /** Cuántos pasos se pueden deshacer: apuntarlo sirve para volver justo a un momento. */
    get pasos() {
        return undoDepth(this.state);
    }
    get puedeRehacer() {
        return redoDepth(this.state) > 0;
    }
    abrir(path) {
        if (path === this.path || almacen.leer(path) === null)
            return;
        this.path = path;
        this.apertura++;
        this.linea = 0;
        this.quien = '';
        this.state = EditorState.create({ doc: almacen.leer(path) ?? '', extensions: [history(), this.extensiones] });
        this.view?.setState(this.state);
        apuntar('ultima', path);
        this.avisa();
    }
    /** Algo de fuera (etiquetas en bloque, deshacer…) ha cambiado el archivo abierto. */
    sincronizar(path, deFuera = false) {
        if (path !== this.path)
            return;
        const t = almacen.leer(path);
        if (t === null) {
            this.path = null;
            this.avisa();
        }
        else if (t !== this.texto) {
            // Lo que llega de otra persona no se mete en mi deshacer.
            if (deFuera)
                this.enviar({ changes: porLineas(this.texto, t), annotations: Transaction.addToHistory.of(false) });
            else
                this.cambiar(diferencia(this.texto, t));
        }
    }
    seguir(a) {
        this.path = a;
        apuntar('ultima', a);
        this.avisa();
    }
    /** Lo llama la vista de texto cuando es ella la que cambia. */
    tras(state, cambia) {
        this.state = state;
        if (cambia && this.path)
            almacen.escribir(this.path, this.texto);
        this.linea = Math.min(this.linea, state.doc.lines - 1);
        this.avisa();
    }
    enviar = (spec) => {
        if (this.view)
            this.view.dispatch(spec);
        else {
            const tr = this.state.update(spec);
            this.tras(tr.state, tr.docChanged);
        }
    };
    /** Un gesto = un paso de deshacer. */
    cambiar(cambios) {
        if (cambios.length)
            this.enviar({ changes: cambios, annotations: isolateHistory.of('full'), userEvent: 'input' });
    }
    cambiarLinea(i, cambios) {
        const at = this.state.doc.line(i + 1).from;
        this.cambiar(cambios.map((c) => ({ from: c.from + at, to: c.to + at, insert: c.insert })));
    }
    irA(linea, quien) {
        if (linea === this.linea && quien === this.quien)
            return;
        this.linea = Math.max(0, Math.min(linea, this.state.doc.lines - 1));
        this.quien = quien;
        this.avisa();
    }
    comando(c) {
        if (this.view)
            c(this.view);
        else
            c({ state: this.state, dispatch: (tr) => this.tras(tr.state, true) });
    }
    deshacer = () => this.comando(undo);
    rehacer = () => this.comando(redo);
    /** Deshace hasta quedarse como cuando había `n` pasos. */
    volverA(n) {
        for (let k = this.pasos; k > n; k--)
            this.deshacer();
    }
    /** Pone otro texto entero, cambiando solo lo distinto. */
    reemplazar(texto) {
        this.cambiar(diferencia(this.texto, texto));
    }
    descartar() {
        if (this.publicada !== null)
            this.cambiar(diferencia(this.texto, this.publicada));
    }
}
/** El trozo que cambia entre dos textos: así el cursor y el scroll no saltan. */
function diferencia(a, b) {
    if (a === b)
        return [];
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i])
        i++;
    let fa = a.length;
    let fb = b.length;
    while (fa > i && fb > i && a[fa - 1] === b[fb - 1]) {
        fa--;
        fb--;
    }
    return [{ from: i, to: fa, insert: b.slice(i, fb) }];
}
/** Un cambio por cada grupo de líneas distintas, para no mover el cursor de donde está. */
function porLineas(a, b) {
    const x = a.split('\n');
    const y = b.split('\n');
    const de = [0];
    for (const l of x)
        de.push(de.at(-1) + l.length + 1);
    const out = [];
    let [i, j] = [0, 0];
    for (const [p, q] of [...parejas(x, y), [x.length, y.length]]) {
        if (p > i && q > j)
            out.push({ from: de[i], to: de[p] - 1, insert: y.slice(j, q).join('\n') });
        else if (p > i)
            out.push(p < x.length ? { from: de[i], to: de[p], insert: '' } : { from: Math.max(0, de[i] - 1), to: a.length, insert: '' });
        else if (q > j)
            out.push(p < x.length ? { from: de[i], to: de[i], insert: `${y.slice(j, q).join('\n')}\n` } : { from: a.length, to: a.length, insert: `\n${y.slice(j, q).join('\n')}` });
        [i, j] = [p + 1, q + 1];
    }
    return out;
}
export const mesa = new Mesa();
almacen.alMover = (mueve) => {
    const m = mueve.find(([de]) => de === mesa.path);
    if (m)
        mesa.seguir(m[1]);
};
almacen.alCambiar = (path, deFuera) => mesa.sincronizar(path, deFuera);
/** Se vuelve a pintar con cada cambio del texto o de la línea activa. */
export function useMesa() {
    useSyncExternalStore(mesa.suscribir, mesa.version);
    return mesa;
}
