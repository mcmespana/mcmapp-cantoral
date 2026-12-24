import { autocompletion, closeBrackets, type CompletionContext, completionKeymap, snippetCompletion } from '@codemirror/autocomplete';
import { defaultKeymap, historyKeymap } from '@codemirror/commands';
import { type Diagnostic, linter, lintKeymap } from '@codemirror/lint';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { EditorState, RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, drawSelection, EditorView, highlightActiveLine, keymap, lineNumbers, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { useEffect, useRef } from 'react';
import { mesa, useMesa } from '../estado';
import { acordesDelTono, esAcorde, esNota } from '../motor/acordes';
import { acordesUsados, clasificar, dato } from '../motor/cancion';
import { revisar } from '../motor/revisar';

const marca = (c: string) => Decoration.mark({ class: c });
const M = {
  acorde: marca('t-acorde'), raro: marca('t-raro'), nota: marca('t-nota'), seccion: marca('t-seccion'),
  rotulo: marca('t-rotulo'), arreglo: marca('t-arreglo'), dato: marca('t-dato'), verbatim: marca('t-verbatim'), marcado: marca('t-dato'),
};

function pintar(view: EditorView): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc;
  const lineas = doc.toString().split('\n');
  clasificar(lineas).forEach((t, i) => {
    const { from, to } = doc.line(i + 1);
    if (from === to) return;
    if (t.tipo === 'letra') {
      for (const m of lineas[i].matchAll(/\[([^\]]*)\]|<\/?[iub]>/gi)) {
        const d = m[1] === undefined ? M.marcado : esNota(m[1]) ? M.nota : esAcorde(m[1]) ? M.acorde : M.raro;
        b.add(from + m.index, from + m.index + m[0].length, d);
      }
      return;
    }
    const d = { abre: M.seccion, cierra: M.seccion, repite: M.seccion, rotulo: M.rotulo, arreglo: M.arreglo, verbatim: M.verbatim }[t.tipo as string];
    b.add(from, to, d ?? M.dato);
  });
  return b.finish();
}

const colores = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(v: EditorView) {
      this.decorations = pintar(v);
    }
    update(u: ViewUpdate) {
      if (u.docChanged) this.decorations = pintar(u.view);
    }
  },
  { decorations: (v) => v.decorations },
);

const DIRECTIVAS = [
  ['{soc}\n${letra}\n{eoc}', 'Estribillo'], ['{chorus}', 'Repetir el estribillo'], ['{start_of_bridge}\n${letra}\n{end_of_bridge}', 'Puente'],
  ['{start_of_verse: label="${Otras estrofas}"}\n{x_mcm_collapsed}\n${letra}\n{end_of_verse}', 'Estrofas plegadas'],
  ['{c: ${texto}}', 'Rótulo'], ['{arr: ${texto}}', 'Arreglo'], ['{title: ${título}}', 'Título'], ['{artist: ${autor}}', 'Autor'],
  ['{key: ${G}}', 'Tono'], ['{capo: ${2}}', 'Cejilla'], ['{duration: ${3:30}}', 'Duración'], ['{tag: ${etiqueta}}', 'Etiqueta'],
  ['{start_of_abc: ${Violín} · ${Intro}}\nX:1\nM:4/4\nL:1/8\nK:${G}\n${notas}\n{end_of_abc}', 'Partitura'],
].map(([s, detail]) => snippetCompletion(s, { label: s.split(/[:\n}]/)[0], detail, type: 'keyword' }));

function completar(c: CompletionContext) {
  const dir = c.matchBefore(/^\s*\{\w*/);
  if (dir) return { from: dir.from, options: DIRECTIVAS };
  const ac = c.matchBefore(/\[[^\]\s]*/);
  if (!ac) return null;
  const texto = c.state.doc.toString();
  const lista = [...new Set([...acordesUsados(texto), ...acordesDelTono(dato(texto, 'key'))])];
  return { from: ac.from + 1, options: lista.map((label, i) => ({ label, type: 'constant', boost: -i })), validFor: /^[^\]\s]*$/ };
}

const avisos = linter(
  (view) =>
    revisar(view.state.doc.toString()).map((a): Diagnostic => ({
      from: a.from, to: a.to, severity: a.grave ? 'error' : 'info', message: a.texto,
      actions: a.arreglo && [{ name: a.arreglo.titulo, apply: () => {
        // Se recalcula: el texto puede haber cambiado desde el aviso.
        const x = revisar(mesa.texto).find((y) => y.from === a.from && y.texto === a.texto);
        if (x?.arreglo) mesa.cambiar(x.arreglo.cambios);
      } }],
    })),
  { delay: 300 },
);

mesa.extensiones = [
  lineNumbers(), highlightActiveLine(), drawSelection(), highlightSelectionMatches(), search({ top: true }),
  EditorView.lineWrapping, EditorState.allowMultipleSelections.of(true),
  EditorState.phrases.of({
    Find: 'Buscar', Replace: 'Cambiar por', next: 'siguiente', previous: 'anterior', all: 'todas', 'match case': 'mayúsculas', 'by word': 'palabra', regexp: 'patrón', replace: 'cambiar', 'replace all': 'cambiar todas', close: 'cerrar',
  }),
  closeBrackets(), autocompletion({ override: [completar] }), colores, avisos,
  keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, ...completionKeymap, ...lintKeymap]),
  EditorView.contentAttributes.of({ 'aria-label': 'ChordPro de la canción', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false' }),
];

export function VistaTexto() {
  const caja = useRef<HTMLDivElement>(null);
  const { linea, quien } = useMesa();

  useEffect(() => {
    if (!caja.current) return;
    const view = new EditorView({
      state: mesa.state,
      parent: caja.current,
      dispatchTransactions(trs, v) {
        v.update(trs);
        if (trs.some((t) => t.selection) && v.hasFocus) {
          mesa.linea = v.state.doc.lineAt(v.state.selection.main.head).number - 1;
          mesa.quien = 'texto';
        }
        mesa.tras(v.state, trs.some((t) => t.docChanged));
      },
    });
    mesa.view = view;
    return () => {
      mesa.view = null;
      view.destroy();
    };
  }, []);

  useEffect(() => {
    const v = mesa.view;
    if (!v || quien === 'texto' || quien === '') return;
    const l = v.state.doc.line(Math.min(linea + 1, v.state.doc.lines));
    v.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'nearest', yMargin: 80 }) });
  }, [linea, quien]);

  return <div className="texto" ref={caja} />;
}
