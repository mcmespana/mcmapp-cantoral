// 🎼 Partituras — pestaña del editor de canción.
//
// Riffs, intros, puentes o la parte entera de un instrumento, escritos en ABC
// (el «ChordPro de las partituras») dentro del propio .cho:
//
//   {start_of_abc: Violín · Intro}
//   X:1
//   L:1/8
//   K:G
//   d2 dB c2 cA | B4 G4 |]
//   {end_of_abc}
//
// MCM Cantoral los pinta en la hoja con abcjs, siguiendo el tono de cada uno.
// Mientras MCM App no los pinte, viajan solo en `contentMarkup`
// (chordpro.APP_ABC, ver scripts/chordpro.py).
//
// Se mezcla con el app() de Alpine como villancicos.js. Las funciones puras de
// arriba (sin `this`) se prueban con `node scripts/admin/test_partituras.js`.

const ABC_START_RX = /^\s*\{\s*(?:start_of_abc|soa)\b\s*(?::\s*(.*?))?\s*\}\s*$/i;
const ABC_END_RX = /^\s*\{\s*(?:end_of_abc|eoa)\s*\}\s*$/i;
const ABC_SEP = ' · ';

// Instrumentos de la lista (las palabras que reconoce MCM Cantoral).
const ABC_INSTRUMENTS = [
  { word: 'Violín', emoji: '🎻' },
  { word: 'Chelo', emoji: '🎻' },
  { word: 'Flauta', emoji: '🎺' },
  { word: 'Trompeta', emoji: '🎺' },
  { word: 'Saxo', emoji: '🎺' },
  { word: 'Clarinete', emoji: '🎺' },
  { word: 'Piano', emoji: '🎹' },
  { word: 'Guitarra', emoji: '🎸' },
  { word: 'Bajo', emoji: '' },
  { word: 'Voz', emoji: '🎤' },
];

// Dónde va: el nombre que sale en la etiqueta y dónde se coloca en el .cho.
const ABC_PLACES = [
  { v: 'intro', label: 'Intro', help: 'Antes de la letra' },
  { v: 'line', label: 'Puente', help: 'Justo antes de la línea que elijas' },
  { v: 'outro', label: 'Final', help: 'Al final de la canción' },
  { v: 'toda', label: 'Toda la canción', help: 'La parte entera, al final' },
];

// Los bloques ABC de una canción, con sus líneas (inclusive) y su etiqueta
// partida en «Instrumento · Sitio».
function parseAbcBlocks(content) {
  const lines = String(content || '').split('\n');
  const out = [];
  let open = null;
  lines.forEach((ln, i) => {
    if (!open) {
      const m = ln.match(ABC_START_RX);
      if (m) open = { start: i, label: (m[1] || '').trim(), body: [] };
      return;
    }
    if (ABC_END_RX.test(ln)) {
      const [inst, ...rest] = open.label.split(ABC_SEP);
      out.push({
        start: open.start,
        end: i,
        label: open.label,
        inst: (inst || '').trim(),
        place: rest.join(ABC_SEP).trim(),
        abc: open.body.join('\n'),
      });
      open = null;
      return;
    }
    open.body.push(ln);
  });
  return out;
}

// ¿Está la línea `i` dentro de un bloque ABC (con sus marcas)?
function abcLineSet(content) {
  const set = new Set();
  for (const b of parseAbcBlocks(content)) {
    for (let i = b.start; i <= b.end; i++) set.add(i);
  }
  return set;
}

// Para la vista previa «como en MCM App» mientras no pinte ABC: el bloque se
// queda en una línea «🎼 Violín · Intro (partitura)».
function abcToPlaceholders(content) {
  const blocks = parseAbcBlocks(content);
  if (!blocks.length) return content;
  const lines = String(content).split('\n');
  for (let k = blocks.length - 1; k >= 0; k--) {
    const b = blocks[k];
    const text = '🎼 ' + (b.label || 'Partitura') + ' (partitura)';
    lines.splice(b.start, b.end - b.start + 1, '{comment: ' + text + '}');
  }
  return lines.join('\n');
}

// Que el ABC tenga lo mínimo: X:1 delante, la unidad (L:) y la tonalidad (K:)
// al final de la cabecera. Si falta K:, la de la canción.
function normalizeAbc(src, songKey) {
  let lines = String(src || '').replace(/\r/g, '').split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return '';
  const isHeader = (l) => /^[A-Za-z]:/.test(l.trim());
  if (!/^X:/.test(lines[0].trim())) lines.unshift('X:1');
  // Fin de la cabecera: la primera línea que no es «Letra:valor».
  let h = 0;
  while (h < lines.length && isHeader(lines[h])) h++;
  const header = lines.slice(0, h);
  const music = lines.slice(h);
  if (!header.some((l) => /^L:/.test(l.trim()))) header.push('L:1/8');
  if (!header.some((l) => /^K:/.test(l.trim()))) {
    header.push('K:' + abcKeyFromSong(songKey));
  } else {
    // K: tiene que ser la última de la cabecera.
    const i = header.findIndex((l) => /^K:/.test(l.trim()));
    header.push(header.splice(i, 1)[0]);
  }
  return header.concat(music).join('\n');
}

// «Sol» / «G» / «Am» / «F#m» → tonalidad ABC («G», «Am», «F#m»).
function abcKeyFromSong(key) {
  const k = String(key || '').trim();
  const es = k.match(/^(do|re|mi|fa|sol|la|si)([#b♯♭]?)(m?)/i);
  if (es) {
    const map = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
    const acc = es[2] === '♯' ? '#' : es[2] === '♭' ? 'b' : es[2];
    return map[es[1].toLowerCase()] + acc + es[3].toLowerCase();
  }
  const en = k.match(/^([A-G])([#b♯♭]?)(m(?!aj))?/);
  if (en) {
    const acc = en[2] === '♯' ? '#' : en[2] === '♭' ? 'b' : en[2];
    return en[1] + acc + (en[3] ? 'm' : '');
  }
  return 'C';
}

function abcBlockLines(label, abc) {
  return ['{start_of_abc: ' + label + '}', ...String(abc).split('\n'), '{end_of_abc}'];
}

// ¿Dónde empieza la letra? (la primera línea que no es cabecera ni blanco).
function firstLyricIndex(lines) {
  const skip = new Set();
  for (const b of parseAbcBlocks(lines.join('\n'))) {
    for (let i = b.start; i <= b.end; i++) skip.add(i);
  }
  for (let i = 0; i < lines.length; i++) {
    if (skip.has(i)) continue;
    const t = lines[i].trim();
    if (!t) continue;
    if (/^\{\s*(title|t|subtitle|st|artist|author|key|capo|tempo|time|tags|subcategoria|tambien_en|duracion|comentario|youtube|audio|spotify|drive|link|ritmo|album|tiempo_liturgico|fuente)\s*:/i.test(t)) continue;
    return i;
  }
  return lines.length;
}

// Coloca un bloque en el .cho. `place`: intro | line | outro | toda; `line`:
// índice de la línea delante de la que va (con `line`).
function placeAbcBlock(content, label, abc, place, line) {
  const lines = String(content || '').split('\n');
  const block = abcBlockLines(label, abc);
  let at;
  if (place === 'intro') at = firstLyricIndex(lines);
  else if (place === 'line') at = Math.max(0, Math.min(Number(line) || 0, lines.length));
  else {
    // Al final, antes de las líneas en blanco del final y separado con una.
    at = lines.length;
    while (at > 0 && !lines[at - 1].trim()) at--;
    if (at > 0) block.unshift('');
  }
  lines.splice(at, 0, ...block);
  return lines.join('\n');
}

// Quita el bloque (por sus líneas) y la línea en blanco que lo separaba si
// queda doble.
function removeAbcBlock(content, block) {
  const lines = String(content || '').split('\n');
  lines.splice(block.start, block.end - block.start + 1);
  const i = block.start;
  if (i > 0 && i < lines.length && !lines[i - 1].trim() && !lines[i].trim()) {
    lines.splice(i, 1);
  }
  return lines.join('\n');
}

// Las líneas de letra (para «justo antes de esta línea»).
function abcLyricLines(content) {
  const lines = String(content || '').split('\n');
  const inAbc = abcLineSet(content);
  const out = [];
  lines.forEach((ln, i) => {
    const t = ln.trim();
    if (!t || inAbc.has(i) || /^\{.*\}$/.test(t)) return;
    const text = t.replace(/\[[^\]]*\]/g, '').trim();
    if (text) out.push({ idx: i, text: text.length > 60 ? text.slice(0, 57) + '…' : text });
  });
  return out;
}

// La chuleta de la pestaña (también la usa el test para que no se rompa).
const ABC_EXAMPLES = [
  {
    title: 'Intro de violín (4 compases)',
    abc: 'X:1\nL:1/8\nK:G\nB2 AG A2 GE | D4 G4 | B2 AG A2 Bc | d8 |]',
  },
  {
    title: 'Riff de trompeta con silencio',
    abc: 'X:1\nL:1/8\nK:D\nz2 FA d2 cB | A4 z4 | z2 FA d2 fe | d8 |]',
  },
  {
    title: 'Melodía con negras y blancas',
    abc: 'X:1\nL:1/4\nK:C\nE E F G | G F E D | C C D E | E3/2 D/ D2 |]',
  },
];

const ABCJS_URL = 'https://cdn.jsdelivr.net/npm/abcjs@6.7.3/dist/abcjs-basic-min.js';

function partiturasMixin() {
  return {
    abcInstruments: ABC_INSTRUMENTS,
    abcPlaces: ABC_PLACES,
    abcExamples: ABC_EXAMPLES,
    // El formulario: null = cerrado; si no, lo que se está escribiendo.
    abcForm: null,
    abcjsState: 'idle', // idle | loading | ready | error

    abcBlocks() {
      return parseAbcBlocks(this.editor.content);
    },
    abcLyricLines() {
      return abcLyricLines(this.editor.content);
    },
    abcNew(place) {
      this.abcForm = {
        edit: null,
        inst: 'Violín',
        place: place || 'intro',
        name: '',
        line: (this.abcLyricLines()[0] || { idx: 0 }).idx,
        src: 'X:1\nL:1/8\nK:' + abcKeyFromSong(this.editor.meta.key) + '\n',
        error: '',
      };
      this.ensureAbcjs();
    },
    abcEdit(i) {
      const b = this.abcBlocks()[i];
      if (!b) return;
      const known = ABC_PLACES.find((p) => p.label.toLowerCase() === b.place.toLowerCase());
      this.abcForm = {
        edit: i,
        inst: b.inst || 'Violín',
        // Al editar se queda donde está salvo que se elija otro sitio.
        place: 'keep',
        name: known ? '' : b.place,
        keepLabel: b.place,
        line: (this.abcLyricLines()[0] || { idx: 0 }).idx,
        src: b.abc,
        error: '',
      };
      this.ensureAbcjs();
    },
    abcCancel() {
      this.abcForm = null;
    },
    abcPlaceLabel(f) {
      if (f.name && f.name.trim()) return f.name.trim();
      if (f.place === 'keep') return f.keepLabel || '';
      const p = ABC_PLACES.find((x) => x.v === f.place);
      return p ? p.label : '';
    },
    abcSave() {
      const f = this.abcForm;
      if (!f) return;
      const src = normalizeAbc(f.src, this.editor.meta.key);
      if (!/^[^X]*?[A-Ga-gz]/m.test(src.split('\n').filter((l) => !/^[A-Za-z]:/.test(l)).join('\n'))) {
        f.error = 'Falta la música: escribe al menos una nota (mira los ejemplos de abajo).';
        return;
      }
      const inst = (f.inst || '').trim() || 'Partitura';
      const where = this.abcPlaceLabel(f);
      const label = where ? inst + ABC_SEP + where : inst;
      const before = this.editor.content;
      let next = before;
      if (f.edit !== null) {
        const b = this.abcBlocks()[f.edit];
        if (!b) return;
        if (f.place === 'keep') {
          const lines = next.split('\n');
          lines.splice(b.start, b.end - b.start + 1, ...abcBlockLines(label, src));
          next = lines.join('\n');
        } else {
          next = removeAbcBlock(next, b);
          next = placeAbcBlock(next, label, src, f.place, this.abcLineAfterRemoval(b, f.line));
        }
      } else {
        next = placeAbcBlock(next, label, src, f.place, f.line);
      }
      if (next === before) { this.abcForm = null; return; }
      this.recordUndo(before);
      this.applyEditorContent(next);
      this.abcForm = null;
      this.announce('🎼 Partitura guardada en el texto · pulsa 💾 para guardar la canción');
    },
    // Al mover un bloque, la línea elegida se desplaza si estaba por debajo.
    abcLineAfterRemoval(b, line) {
      const n = b.end - b.start + 1;
      return line > b.end ? line - n : line;
    },
    abcDelete(i) {
      const b = this.abcBlocks()[i];
      if (!b) return;
      if (!confirm('¿Borrar la partitura «' + (b.label || 'sin nombre') + '»?')) return;
      const before = this.editor.content;
      this.recordUndo(before);
      this.applyEditorContent(removeAbcBlock(before, b));
    },
    abcUseExample(ex) {
      if (!this.abcForm) this.abcNew();
      this.abcForm.src = ex.abc;
    },

    // abcjs se carga la primera vez que hace falta (como Alpine, del CDN).
    ensureAbcjs() {
      if (window.ABCJS) { this.abcjsState = 'ready'; return Promise.resolve(); }
      if (this._abcjsPromise) return this._abcjsPromise;
      this.abcjsState = 'loading';
      this._abcjsPromise = new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = ABCJS_URL;
        s.onload = () => { this.abcjsState = 'ready'; resolve(); };
        s.onerror = () => { this.abcjsState = 'error'; this._abcjsPromise = null; resolve(); };
        document.head.appendChild(s);
      });
      return this._abcjsPromise;
    },
    // <div x-effect="abcPaint($el, src)">: pinta el pentagrama (o el error).
    abcPaint(el, src) {
      const text = normalizeAbc(src, this.editor.meta.key);
      const go = () => {
        if (!window.ABCJS) {
          el.textContent = this.abcjsState === 'error'
            ? 'No se pudo cargar el pintor de partituras (¿sin internet?). El texto se guarda igual.'
            : 'Cargando…';
          return;
        }
        try {
          const out = window.ABCJS.renderAbc(el, text || 'X:1\nK:C\n', {
            responsive: 'resize',
            add_classes: true,
            paddingtop: 0,
            paddingbottom: 0,
          });
          const warn = out && out[0] && out[0].warnings;
          el.dataset.warn = warn && warn.length ? String(warn[0]).replace(/<[^>]+>/g, '') : '';
        } catch (e) {
          el.textContent = 'No se entiende el ABC: ' + String(e && e.message || e);
        }
      };
      if (window.ABCJS) go();
      else { go(); this.ensureAbcjs().then(go); }
    },
  };
}

if (typeof module !== 'undefined') {
  module.exports = {
    parseAbcBlocks,
    abcToPlaceholders,
    normalizeAbc,
    abcKeyFromSong,
    placeAbcBlock,
    removeAbcBlock,
    abcLyricLines,
    abcLineSet,
    ABC_EXAMPLES,
  };
}
