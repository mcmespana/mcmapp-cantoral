/**
 * Un solo texto para todas las vistas. La vista de acordes, el ChordPro y la
 * ficha mandan sus cambios aquí, y comparten el mismo deshacer.
 */
import { history, isolateHistory, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { EditorState, type Extension, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { useSyncExternalStore } from 'react';
import type { Cambio } from './motor/linea';

export interface Cancion {
  path: string;
  categoria: string;
  numero: number;
  texto: string;
}

const CLAVE = 'editor-prueba:';
const leer = (k: string) => {
  try {
    return localStorage.getItem(CLAVE + k);
  } catch {
    return null;
  }
};
const guardar = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(CLAVE + k);
    else localStorage.setItem(CLAVE + k, v);
    return true;
  } catch {
    return false;
  }
};

export const recordar = <T,>(k: string, serie: T): T => {
  try {
    const v = leer(`ajuste:${k}`);
    return v === null ? serie : (JSON.parse(v) as T);
  } catch {
    return serie;
  }
};
export const apuntar = (k: string, v: unknown) => guardar(`ajuste:${k}`, JSON.stringify(v));

/** Lo que hay en este navegador para una canción, si se ha tocado. */
export const borrador = (path: string) => leer(`cancion:${path}`);

class Mesa {
  cancion: Cancion | null = null;
  state = EditorState.create();
  view: EditorView | null = null;
  /** La línea en la que se está trabajando (desde 0). La siguen las tres vistas. */
  linea = 0;
  /** Quién la ha movido: esa vista no se desplaza a sí misma. */
  quien = '';
  falloAlGuardar = false;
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
  get cambiada() {
    return !!this.cancion && this.texto !== this.cancion.texto;
  }
  get puedeDeshacer() {
    return undoDepth(this.state) > 0;
  }
  get puedeRehacer() {
    return redoDepth(this.state) > 0;
  }

  abrir(c: Cancion) {
    this.cancion = c;
    this.linea = 0;
    this.quien = '';
    this.state = EditorState.create({ doc: borrador(c.path) ?? c.texto, extensions: [history(), this.extensiones] });
    this.view?.setState(this.state);
    apuntar('ultima', c.path);
    this.avisa();
  }

  /** Lo llama la vista de texto cuando es ella la que cambia. */
  tras(state: EditorState, cambia: boolean) {
    this.state = state;
    if (cambia && this.cancion) {
      const t = this.texto;
      this.falloAlGuardar = !guardar(`cancion:${this.cancion.path}`, t === this.cancion.texto ? null : t);
    }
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

  descartar() {
    if (!this.cancion) return;
    this.cambiar([{ from: 0, to: this.state.doc.length, insert: this.cancion.texto }]);
  }
}

export const mesa = new Mesa();

/** Se vuelve a pintar con cada cambio del texto o de la línea activa. */
export function useMesa() {
  useSyncExternalStore(mesa.suscribir, mesa.version);
  return mesa;
}
