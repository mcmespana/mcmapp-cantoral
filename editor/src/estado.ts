/**
 * Un solo texto para todas las vistas. La vista de acordes, el ChordPro y la
 * ficha mandan sus cambios aquí, y comparten el mismo deshacer.
 */
import { history, isolateHistory, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { EditorState, type Extension, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { useSyncExternalStore } from 'react';
import { almacen, apuntar } from './almacen';
import type { Cambio } from './motor/linea';

class Mesa {
  /** El archivo abierto. Cambia si se renumera o se mueve; `apertura` no. */
  path: string | null = null;
  apertura = 0;
  state = EditorState.create();
  view: EditorView | null = null;
  /** La línea en la que se está trabajando (desde 0). La siguen las tres vistas. */
  linea = 0;
  /** Quién la ha movido: esa vista no se desplaza a sí misma. */
  quien = '';
  extensiones: Extension = [];
  private oyentes = new Set<() => void>();
  private foto = 0;

  suscribir = (f: () => void) => {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  };
  version = () => this.foto;
  avisa() {
    this.foto++;
    for (const f of this.oyentes) f();
  }

  get texto() {
    return this.state.doc.toString();
  }
  /** Lo publicado de esta canción, o null si es nueva. */
  get publicada() {
    if (!this.path) return null;
    return almacen.base.get(almacen.movidas.get(this.path) ?? this.path) ?? null;
  }
  get cambiada() {
    return this.path !== null && this.texto !== this.publicada;
  }
  get puedeDeshacer() {
    return undoDepth(this.state) > 0;
  }
  get puedeRehacer() {
    return redoDepth(this.state) > 0;
  }

  abrir(path: string) {
    if (path === this.path || almacen.leer(path) === null) return;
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
  sincronizar(path: string) {
    if (path !== this.path) return;
    const t = almacen.leer(path);
    if (t === null) {
      this.path = null;
      this.avisa();
    } else if (t !== this.texto) this.cambiar(diferencia(this.texto, t));
  }
  seguir(a: string) {
    this.path = a;
    apuntar('ultima', a);
    this.avisa();
  }

  /** Lo llama la vista de texto cuando es ella la que cambia. */
  tras(state: EditorState, cambia: boolean) {
    this.state = state;
    if (cambia && this.path) almacen.escribir(this.path, this.texto);
    this.linea = Math.min(this.linea, state.doc.lines - 1);
    this.avisa();
  }

  enviar = (spec: TransactionSpec) => {
    if (this.view) this.view.dispatch(spec);
    else {
      const tr = this.state.update(spec);
      this.tras(tr.state, tr.docChanged);
    }
  };

  /** Un gesto = un paso de deshacer. */
  cambiar(cambios: Cambio[]) {
    if (cambios.length) this.enviar({ changes: cambios, annotations: isolateHistory.of('full'), userEvent: 'input' });
  }
  cambiarLinea(i: number, cambios: Cambio[]) {
    const at = this.state.doc.line(i + 1).from;
    this.cambiar(cambios.map((c) => ({ from: c.from + at, to: c.to + at, insert: c.insert })));
  }

  irA(linea: number, quien: string) {
    if (linea === this.linea && quien === this.quien) return;
    this.linea = Math.max(0, Math.min(linea, this.state.doc.lines - 1));
    this.quien = quien;
    this.avisa();
  }

  private comando(c: typeof undo) {
    if (this.view) c(this.view);
    else c({ state: this.state, dispatch: (tr) => this.tras(tr.state, true) });
  }
  deshacer = () => this.comando(undo);
  rehacer = () => this.comando(redo);

  /** Pone otro texto entero, cambiando solo lo distinto. */
  reemplazar(texto: string) {
    this.cambiar(diferencia(this.texto, texto));
  }

  descartar() {
    if (this.publicada !== null) this.cambiar(diferencia(this.texto, this.publicada));
  }
}

/** El trozo que cambia entre dos textos: así el cursor y el scroll no saltan. */
function diferencia(a: string, b: string): Cambio[] {
  if (a === b) return [];
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let fa = a.length;
  let fb = b.length;
  while (fa > i && fb > i && a[fa - 1] === b[fb - 1]) {
    fa--;
    fb--;
  }
  return [{ from: i, to: fa, insert: b.slice(i, fb) }];
}

export const mesa = new Mesa();
almacen.alMover = (mueve) => {
  const m = mueve.find(([de]) => de === mesa.path);
  if (m) mesa.seguir(m[1]);
};
almacen.alCambiar = (path) => mesa.sincronizar(path);

/** Se vuelve a pintar con cada cambio del texto o de la línea activa. */
export function useMesa() {
  useSyncExternalStore(mesa.suscribir, mesa.version);
  return mesa;
}
