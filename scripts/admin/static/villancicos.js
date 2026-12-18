// 🎄 Villancicos Solidarios — sección del admin.
//
// Se mezcla con el app() de Alpine (ver el final de app.js): todo lo de aquí
// vive en `this` igual que el resto del admin. API en scripts/admin/villancicos_api.py
// y contrato de datos en docs/CAMPOS_CANCIONES.md §5 y docs/VILLANCICOS_SOLIDARIOS.md.
//
// Tres pestañas:
//   🎶 Canciones  — lo de Navidad (propias y traídas de otras categorías) por
//                   subcategoría; traer del cantoral normal y llevar al normal.
//   📄 Importar   — el Word de canciones nuevas, una a una, con el original al lado.
//   🎼 Packs      — bloques de ~1 hora: ordenar, tono del día, duración, exportar.

const VILL_DEFAULT_SECS = 150;

// «3:30», «3'30», «210» → segundos (espejo de chordpro.parse_duration).
function villParseDuration(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{1,3})\s*(?::|'|’|m(?:in)?\.?)\s*(\d{1,2})?\s*(?:"|”|s(?:eg)?\.?)?$/i);
  if (m) {
    const sec = parseInt(m[2] || '0', 10);
    return sec < 60 ? parseInt(m[1], 10) * 60 + sec : 0;
  }
  m = s.match(/^(\d{1,4})\s*(?:"|”|s(?:eg)?\.?)?$/i);
  return m ? parseInt(m[1], 10) : 0;
}
function villClock(secs) {
  secs = Math.max(0, Math.round(secs || 0));
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
// «19.hoy_ha_nacido.cho» → «hoy_ha_nacido» (espejo de packs.song_slug).
function villSongSlug(filename) {
  let s = String(filename || '').replace(/\.cho$/i, '').replace(/^\d+\s*\.\s*/, '');
  s = s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return s.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}
function villNorm(s) {
  return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
// Espejo de packs.title_key: para contar juntas las del listado que aún no
// están en el cantoral («Ande la Marimorena» = «ande la marimorena»).
function villTitleKey(t) {
  return villNorm(t).replace(/\([^)]*\)|[¿?¡!]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
}
// Color de cada subcategoría al montar un pack (se puede fijar con `color` en
// songs/indice.json → navidad.subcategories). Clásicos en verde y actuales en
// rosa: de un vistazo se ve si van dos rosas seguidas.
const VILL_SUB_COLORS = { clasicos: '#16a34a', actuales: '#db2777', versiones: '#7c3aed', otras: '#d97706' };
const VILL_SUB_FALLBACK = ['#0891b2', '#ca8a04', '#4f46e5', '#be123c'];
// Cachés fuera de Alpine (que vuelve a llamar a los métodos en cada fila).
let villCountCache = { sig: '', map: null };
let villNavCache = { src: null, map: {} };
let villPacksVersion = 0;      // sube cada vez que se releen los packs
// «Am» + 1 → «lam C/1», «C» + 2 → «Do C/2»: como en la hoja del listado.
function villToneEs(key, capo) {
  const names = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  const m = String(key || '').trim().match(/^([A-G])([#b♯♭]?)(m(?!aj))?(.*)$/);
  let t = String(key || '').trim();
  if (m) {
    const acc = { '#': '#', '♯': '#', b: 'b', '♭': 'b' }[m[2]] || '';
    t = (m[3] ? names[m[1]].toLowerCase() + acc + 'm' : names[m[1]] + acc) + (m[4] || '');
  }
  const c = parseInt(capo, 10);
  return (t + (c > 0 ? ` C/${c}` : '')).trim();
}

function villancicosMixin() {
  return {
    vill: {
      tab: 'songs',
      loading: false,
      data: null,              // /api/villancicos/overview
      subFilter: null,         // null = todas · '' = sin clasificar · slug
      search: '',
      selected: [],
      bulkSub: '',
      bring: { open: false, search: '', sub: 'otras' },
      sendTo: {},              // path → categoría elegida en «llevar también a…»
      // Word
      word: null,
      wordFilter: 'pending',
      wordSel: null,
      wordPreview: null,
      wordContent: '',
      wordNumber: null,
      wordSub: (() => { try { return localStorage.getItem('vill.wordSub') || ''; } catch (e) { return ''; } })(),
      wordView: 'app',
      wordBusy: false,
      wordUrl: (() => { try { return localStorage.getItem('vill.docUrl') || ''; } catch (e) { return ''; } })(),
      // Cantoral de 2008 (PDF escaneado): se lee página a página con ✨
      importSrc: 'word',       // word | pdf
      pdf: null,               // /api/villancicos/pdf/index
      pdfPage: null,
      pdfFilter: 'pending',
      pdfSel: {},              // «página|título» marcadas para ✨ en lote
      bulk: null,              // /api/villancicos/pdf/bulk → {id, items, finished}
      bulkSaved: {},           // rutas cuyo 📄 Original ya se guardó
      // Packs
      packs: [],
      events: {},              // packs/eventos.json: evento → {title, choir, editions: {año: {place, date}}}
      eventsError: '',
      packFold: {},            // «evento|año» → plegado a mano (true = abierto)
      packSlug: null,          // slug guardado del pack abierto (null = nuevo)
      pack: null,              // copia en edición
      packDirty: false,
      packSaving: false,
      packAdd: '',             // buscador para añadir
      packLinkIdx: null,       // ítem al que se busca canción
      dragIdx: null,
      overIdx: null,
      defaultSecs: VILL_DEFAULT_SECS,
      // 🧩 Montar el pack: con qué packs se compara, meta de veces, dónde se añade…
      packList: false,         // la lista de packs a la izquierda mientras se edita uno
      metaOpen: false,         // ⚙ datos del pack (evento, año, fecha…)
      cmpEdition: '',          // «evento|año» cuyos packs salen para comparar
      cmpOver: {},             // slug → true/false marcado a mano (si no: todos menos ensayos)
      goal: (() => { try { const g = localStorage.getItem('vill.goal'); return g === null ? 1 : Number(g) || 0; } catch (e) { return 1; } })(),
      onlyBelow: false,        // en el repertorio, solo las que no llegan a la meta
      packEdit: (() => { try { return localStorage.getItem('vill.packEdit') === '1'; } catch (e) { return false; } })(),
      packIns: null,           // índice tras el que se añade (null = al final)
      side: 'rep',             // columna derecha: 'rep' (repertorio) | 'ref' (otro pack al lado)
      refSlug: '',             // el pack que se ve al lado
      showOff: false,          // en el repertorio, desplegar las que este año no se cantan
      offBusy: '',             // la canción que se está marcando 🚫/↺
    },

    // ─────────── Navegación ─────────── #
    async goVillancicos(tab) {
      this.view = 'villancicos';
      if (tab) this.vill.tab = tab;
      await this.villLoad();
      if (this.vill.tab === 'word' && !this.vill.word) this.villLoadWord();
      if (this.vill.tab === 'packs' || !this.vill.packs.length) this.villLoadPacks();
    },
    villTab(tab) {
      if (this.vill.tab === 'packs' && tab !== 'packs' && this.vill.packDirty &&
          !confirm('El pack tiene cambios sin guardar. ¿Salir igualmente?')) return;
      this.vill.tab = tab;
      if (tab === 'word' && this.vill.importSrc === 'word' && !this.vill.word) this.villLoadWord();
      if (tab === 'word' && this.vill.importSrc === 'pdf' && !this.vill.pdf) this.villLoadPdf();
      if (tab === 'packs' && !this.vill.packs.length) this.villLoadPacks();
    },
    async villLoad() {
      this.vill.loading = true;
      try {
        const r = await fetch('/api/villancicos/overview');
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
        this.vill.data = await r.json();
      } catch (e) {
        alert('No pude cargar Navidad: ' + e.message);
      } finally {
        this.vill.loading = false;
      }
    },
    villSubs() { return this.vill.data ? this.vill.data.subcategories : []; },
    villSub(slug) { return this.villSubs().find(s => s.slug === slug) || null; },
    villSubLabel(slug) {
      const s = this.villSub(slug);
      return s ? `${s.emoji || ''} ${s.title}`.trim() : (slug ? slug : 'Sin clasificar');
    },
    villCount(slug) { return (this.vill.data && this.vill.data.counts[slug || '']) || 0; },

    // ─────────── ✨ Añadir un villancico ─────────── #
    // Las mismas vías que ✨ Añadir canción (pegar letra, enlace o captura, foto
    // o PDF) y ➕ En blanco, pero ya en N. Navidad, con el número del final
    // (villancicos_api.end_number) y la subcategoría que se esté mirando.
    //   route: 'paste' (portapapeles) · 'photo' (selector de foto/PDF) · 'text' (a mano)
    villAddSong(route) {
      this.openAddSong();
      const a = this.addSong;
      a.category = this.vill.data?.category.letter || 'N';
      if (this.vill.subFilter) a.subcategory = this.vill.subFilter;
      this.addSongSuggestEnd();
      if (route === 'photo') this.$refs.addSongFile?.click();   // sin esperar: el navegador exige el clic
      else if (route === 'paste') this.pasteIntoAddSong();
    },
    villAddBlank() {
      this.openNewSongModal(this.vill.data?.category.letter || 'N');
      if (this.vill.subFilter) this.newSong.subcategory = this.vill.subFilter;
    },

    // ─────────── 🎶 Canciones ─────────── #
    villFiltered() {
      const d = this.vill.data;
      if (!d) return [];
      const q = villNorm(this.vill.search).trim();
      const known = new Set(this.villSubs().map(s => s.slug));
      return d.songs.filter(s => {
        const sub = known.has(s.subcategory) ? s.subcategory : '';
        if (this.vill.subFilter !== null && sub !== this.vill.subFilter) return false;
        if (q && !villNorm(`${s.title} ${s.artist} ${s.category_title}`).includes(q)) return false;
        return true;
      });
    },
    // Filas de la tabla: cabecera de cada subcategoría y sus canciones.
    villRows() {
      const songs = this.villFiltered();
      const known = new Set(this.villSubs().map(s => s.slug));
      const groups = [...this.villSubs().map(s => s.slug), ''];
      const rows = [];
      for (const g of groups) {
        const list = songs.filter(s => (known.has(s.subcategory) ? s.subcategory : '') === g)
          .sort((a, b) => (b.home - a.home) || ((a.number ?? 999) - (b.number ?? 999)) ||
                          a.title.localeCompare(b.title, 'es'));
        if (!list.length) continue;
        rows.push({ head: true, key: 'h:' + g, slug: g, label: this.villSubLabel(g), n: list.length });
        list.forEach(s => rows.push({ head: false, key: s.path, s }));
      }
      // 🚫 Las que la edición en curso no canta: al final, todas juntas.
      const off = this.villSongsOffKeys();
      if (off.size) {
        const offRows = rows.filter(r => !r.head && off.has(r.s.path));
        const keep = rows.filter(r => r.head || !off.has(r.s.path));
        const out = keep.filter((r, i) => !r.head || (keep[i + 1] && !keep[i + 1].head))
          .map(r => r.head ? { ...r, n: keep.filter(x => !x.head && (known.has(x.s.subcategory) ? x.s.subcategory : '') === r.slug).length } : r);
        if (offRows.length) {
          const ed = this.villSongsEdition();
          out.push({ head: true, key: 'h:off', slug: 'off', off: true, n: offRows.length,
                     label: '🚫 No se cantan en ' + (ed ? ed.year : 'esta edición') });
          offRows.forEach(r => out.push({ ...r, off: true }));
        }
        return out;
      }
      return rows;
    },
    // ── 🚫 Este año no se canta (en el listado general de la edición) ──
    // La edición de la que se habla en 🎄: la del último año de Villancicos Solidarios
    // (o del primer evento que haya).
    villSongsEdition() {
      const evs = this.vill.events || {};
      const id = evs['villancicos-solidarios'] ? 'villancicos-solidarios' : Object.keys(evs)[0];
      if (!id) return null;
      const years = Object.keys(evs[id].editions || {}).map(Number).filter(Boolean);
      for (const p of this.vill.packs) if (p.eventId === id && p.year) years.push(Number(p.year));
      if (!years.length) return null;
      const year = Math.max(...years);
      return { eventId: id, year, key: `${id}|${year}`, title: `${evs[id].title} ${year}` };
    },
    villEditionListado(key) {
      return key ? this.vill.packs.find(p => p.listado && this.villEditionKey(p) === key) || null : null;
    },
    villSongsOffKeys() {
      const ed = this.villSongsEdition();
      const l = ed && this.villEditionListado(ed.key);
      return new Set((l?.items || []).filter(i => i.off && i.type !== 'break').map(i => this.villItemKey(i)));
    },
    // s: canción de Navidad (o una fila con título). ed: {eventId, year}.
    async villSetOff(s, off, ed = this.villSongsEdition()) {
      if (!ed) { alert('No hay ninguna edición: crea primero el evento y su año en 🎼 Packs.'); return; }
      const ref = s.filename ? this.villRefOf(s) : (s.ref || null);
      this.vill.offBusy = s.path || s.title;
      try {
        const r = await fetch('/api/packs/song-off', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: ed.eventId, year: ed.year, ref, title: s.title, off }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        const i = this.vill.packs.findIndex(p => p.slug === j.slug);
        if (i >= 0) this.vill.packs.splice(i, 1, j.pack); else this.vill.packs.push(j.pack);
        villPacksVersion++;
        // Si ese listado está abierto y sin tocar, se pone al día.
        if (this.vill.packSlug === j.slug && !this.vill.packDirty) {
          this.vill.pack = Object.assign(this.vill.pack, JSON.parse(JSON.stringify(j.pack)));
        }
        this.loadGitStatus && this.loadGitStatus(true);
      } catch (e) {
        alert('No se pudo: ' + e.message);
      } finally {
        this.vill.offBusy = '';
      }
    },
    villToggle(path) {
      const sel = new Set(this.vill.selected);
      sel.has(path) ? sel.delete(path) : sel.add(path);
      this.vill.selected = [...sel];
    },
    async villSetSub(paths, sub) {
      try {
        const r = await fetch('/api/villancicos/subcategory', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paths, subcategory: sub }),
        });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
        await this.villLoad();
        this.loadGitStatus && this.loadGitStatus(true);
      } catch (e) { alert('No se pudo: ' + e.message); }
    },
    async villApplyBulk() {
      if (!this.vill.selected.length) return;
      await this.villSetSub(this.vill.selected, this.vill.bulkSub);
      this.vill.selected = [];
    },
    async villAlsoIn(path, category, subcategory, remove) {
      try {
        const r = await fetch('/api/song/also-in', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, category, subcategory: subcategory || '', remove: !!remove }),
        });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
        await this.villLoad();
        if (this.vill.word) this.villLoadWord(true);
        if (this.vill.pdf) this.villLoadPdf();
        this.loadGitStatus && this.loadGitStatus(true);
        return true;
      } catch (e) { alert('No se pudo: ' + e.message); return false; }
    },
    // ─────────── Nº: ponerle un número y ya ─────────── #
    // Se escribe en la columna Nº. Libre → va ahí; ocupado → se ofrece
    // intercambiarlas; el 0 es de las especiales (himno, Feliz Navidad…) y lo
    // comparten. "end" = al final (villancicos_api.end_number).
    async villRenumber(s, value, input) {
      const num = value === 'end' ? 'end' : parseInt(value, 10);
      const reset = () => { if (input) input.value = s.number ?? ''; };
      if (num !== 'end' && (isNaN(num) || num < 0 || num > 999)) { reset(); return; }
      if (num === s.number) return;
      const send = (swap) => fetch('/api/song/renumber', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: s.path, number: num, swap }),
      });
      try {
        let r = await send(false);
        let j = await r.json().catch(() => ({}));
        if (r.status === 409 && j.occupied) {
          const other = j.occupied;
          const back = s.number != null ? `al ${String(s.number).padStart(2, '0')}` : 'su número';
          if (!confirm(`El ${String(other.number).padStart(2, '0')} ya es «${other.title}».

` +
                       `¿Las intercambio? «${other.title}» pasaría ${back}.`)) { reset(); return; }
          r = await send(true);
          j = await r.json().catch(() => ({}));
        }
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        await this.villAfterRenumber();
      } catch (e) {
        reset();
        alert('No se pudo cambiar el número: ' + e.message);
      }
    },
    async villAfterRenumber() {
      await this.villLoad();
      if (this.vill.word) this.villLoadWord(true);
      if (this.vill.pdf) this.villLoadPdf();
      this.loadCatalog && this.loadCatalog();
      this.loadGitStatus && this.loadGitStatus(true);
    },
    villMisplaced() { return (this.vill.data?.songs || []).filter(s => s.home && s.misplaced); },
    // Todas las que están en un número apalabrado, al final (una a una: cada una
    // coge el siguiente).
    async villMisplacedToEnd() {
      const list = this.villMisplaced();
      if (!list.length) return;
      if (!confirm(`¿Llevar al final ${list.length === 1 ? '«' + list[0].title + '»' : 'estas ' + list.length + ' canciones'}?`)) return;
      try {
        for (const s of list) {
          const r = await fetch('/api/song/renumber', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: s.path, number: 'end' }),
          });
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
        }
      } catch (e) { alert('No se pudo: ' + e.message); }
      await this.villAfterRenumber();
    },

    // Canciones del cantoral normal que se pueden traer (las que no son ya de Navidad).
    villBringResults() {
      const q = villNorm(this.vill.bring.search).trim();
      if (!q || !this.data) return [];
      const inNav = new Set((this.vill.data?.songs || []).map(s => s.path));
      const navLetter = this.vill.data?.category.letter;
      return this.data.repo_songs
        .filter(s => s.category_letter !== navLetter && !inNav.has(s.path))
        .filter(s => villNorm(`${s.title} ${s.artist || ''}`).includes(q))
        .slice(0, 12);
    },
    // Categorías del cantoral normal donde se puede «llevar» una de Navidad.
    villOtherCategories() {
      const navLetter = this.vill.data?.category.letter;
      return (this.data?.categories || []).filter(c => c.letter !== navLetter && c.indice_key);
    },
    villCategoryTitle(key) {
      const c = (this.data?.categories || []).find(x => x.indice_key === key);
      return c ? c.title.replace(/^[A-Z+\d]+\.\s*/, '') : key;
    },

    // ─────────── 📄 Importar del Word ─────────── #
    async villLoadWord(keepSel) {
      try {
        const r = await fetch('/api/villancicos/word/list');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        this.vill.word = await r.json();
        if (!keepSel) this.vill.wordSel = null;
      } catch (e) { alert('No pude leer el Word: ' + e.message); }
    },
    villWordSongs() {
      const w = this.vill.word;
      if (!w) return [];
      const f = this.vill.wordFilter;
      return w.songs.filter(s => f === 'all' || s.status === f ||
                                 (f === 'elsewhere' && s.status === 'linked'));
    },
    villWordCount(status) {
      return (this.vill.word?.songs || []).filter(s => s.status === status ||
        (status === 'elsewhere' && s.status === 'linked')).length;
    },
    villWordStatusText(s) {
      return { pending: '⏳ Falta', imported: '✅ Importada', elsewhere: '↪ Ya en ' + (s.category_title || ''),
               linked: '🔗 Traída de ' + (s.category_title || '') }[s.status] || s.status;
    },
    async villWordOpen(s) {
      if (this.vill.wordPreview && this.vill.wordContent !== this.vill.wordPreview.cho &&
          !confirm('Has tocado el ChordPro de la canción abierta. ¿Cambiar de canción y perderlo?')) return;
      this.vill.wordSel = s.id;
      this.vill.wordPreview = null;
      try {
        const r = await fetch('/api/villancicos/word/preview?id=' + s.id);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const p = await r.json();
        this.vill.wordPreview = p;
        this.vill.wordContent = p.cho;
        this.vill.wordNumber = s.suggested_number ?? s.number ?? null;
        this.vill.wordSub = '';   // se elige en cada una: no se arrastra la anterior
      } catch (e) { alert('No pude convertirla: ' + e.message); }
    },
    villWordCurrent() {
      return (this.vill.word?.songs || []).find(s => s.id === this.vill.wordSel) || null;
    },
    villWordNext() {
      const list = this.vill.word?.songs.filter(s => s.status === 'pending') || [];
      const cur = this.villWordCurrent();
      const next = list.find(s => !cur || (s.number ?? 999) > (cur.number ?? -1) && s.id !== cur.id) || list[0];
      if (next) this.villWordOpen(next);
    },
    async villWordImport() {
      const cur = this.villWordCurrent();
      if (!cur || this.vill.wordBusy) return;
      if (this.vill.wordNumber === null || this.vill.wordNumber === '') { alert('Pon el número'); return; }
      if (!this.vill.wordSub) { alert('Elige la subcategoría (clásico, actual, versión u otra).'); return; }
      this.vill.wordBusy = true;
      try {
        try { localStorage.setItem('vill.wordSub', this.vill.wordSub); } catch (e) { /* privado */ }
        const r = await fetch('/api/villancicos/word/import', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: cur.id, number: Number(this.vill.wordNumber),
                                 subcategory: this.vill.wordSub, content: this.vill.wordContent }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        try {
          // Para la pestaña 📄 Original del editor: la canción tal y como está en el Word.
          localStorage.setItem('cantoral.original:' + j.path, JSON.stringify({
            text: j.layout, files: [], url: '', at: Date.now() }));
        } catch (e) { /* sin localStorage: no pasa nada */ }
        this.vill.wordPreview = null;
        await Promise.all([this.villLoadWord(true), this.villLoad(), this.loadCatalog(true)]);
        this.loadGitStatus && this.loadGitStatus(true);
        await this.openEditor(j.path);
      } catch (e) {
        alert('No se pudo crear: ' + e.message);
      } finally {
        this.vill.wordBusy = false;
      }
    },
    async villWordBringExisting() {
      const cur = this.villWordCurrent();
      if (!cur || !cur.path) return;
      if (await this.villAlsoIn(cur.path, 'navidad', this.vill.wordSub || 'otras')) {
        this.vill.wordPreview = null;
      }
    },
    async villWordRefresh() {
      const url = (this.vill.wordUrl || '').trim();
      if (!url) { alert('Pega el enlace del Google Doc (compartido como «cualquier persona con el enlace»).'); return; }
      try { localStorage.setItem('vill.docUrl', url); } catch (e) { /* privado */ }
      this.vill.wordBusy = true;
      try {
        const r = await fetch('/api/villancicos/word/refresh', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        alert(j.unchanged ? 'El Google Doc no ha cambiado desde la última vez.'
                          : `Word actualizado: ${j.songs} canciones. Haz commit para guardarlo en el repo.`);
        await this.villLoadWord();
        this.loadGitStatus && this.loadGitStatus(true);
      } catch (e) {
        alert('No pude traerlo: ' + e.message);
      } finally {
        this.vill.wordBusy = false;
      }
    },

    // ─────────── Subcategoría en el editor ─────────── #
    // Una canción de una categoría con subcategorías (Navidad) y sin ninguna:
    // el editor lo avisa arriba y se pone con un toque.
    editorNeedsSubcategory() {
      const cat = this.editorCategory && this.editorCategory();
      return !!(cat && this.subcategoriesOf(cat.indice_key).length && !this.editor.meta?.subcategory);
    },
    editorSubcats() {
      const cat = this.editorCategory && this.editorCategory();
      return cat ? this.subcategoriesOf(cat.indice_key) : [];
    },
    async editorSetSubcategory(slug) {
      if (this.editor.dirty) { alert('Guarda antes la canción (💾) y luego elige la subcategoría.'); return; }
      try {
        const r = await fetch('/api/villancicos/subcategory', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paths: [this.editor.path], subcategory: slug }),
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await (await fetch('/api/song?path=' + encodeURIComponent(this.editor.path))).json();
        this.editor.content = j.content;
        this.editor.originalContent = j.content;
        this.editor.meta = j.meta;
        this.editor.parsed = parseCho(j.content);
        this.loadMediaForm && this.loadMediaForm();
        if (this.vill.data) this.villLoad();
        this.loadGitStatus && this.loadGitStatus(true);
      } catch (e) { alert('No se pudo: ' + e.message); }
    },

    // ─────────── 📕 Cantoral 2008 (PDF) ─────────── #
    async villLoadPdf() {
      try {
        const r = await fetch('/api/villancicos/pdf/index');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        this.vill.pdf = await r.json();
        if (this.vill.pdfPage === null) {
          const first = this.vill.pdf.pages.find(pg => pg.songs.some(s => s.status === 'pending'));
          this.vill.pdfPage = first ? first.page : 2;
        }
      } catch (e) { alert('No pude leer el índice del cantoral de 2008: ' + e.message); }
      if (!this.vill.bulk) this.villBulkPoll();   // ¿hay un lote de antes (o en marcha)?
    },
    villSetImportSrc(src) {
      this.vill.importSrc = src;
      if (src === 'pdf' && !this.vill.pdf) this.villLoadPdf();
      if (src === 'word' && !this.vill.word) this.villLoadWord();
    },
    villPdfPages() {
      const f = this.vill.pdfFilter;
      return (this.vill.pdf?.pages || []).filter(pg => pg.songs.length &&
        (f === 'all' || pg.songs.some(s => s.status === f || (f === 'elsewhere' && s.status === 'linked'))));
    },
    villPdfCurrent() { return (this.vill.pdf?.pages || []).find(pg => pg.page === this.vill.pdfPage) || null; },
    villPdfCount(status) {
      return (this.vill.pdf?.pages || []).flatMap(pg => pg.songs)
        .filter(s => !s.repeat && (s.status === status || (status === 'elsewhere' && s.status === 'linked'))).length;
    },
    // Manda la página a ✨ Añadir canción, que la lee con Claude (como una foto).
    async villRead2008(pg, song) {
      if (!this.aiStatus?.enabled) { alert(this.aiMissingText ? this.aiMissingText() : 'La IA no está activada (⚙️ Ajustes).'); return; }
      let blob;
      try {
        const r = await fetch('/api/villancicos/pdf/page/' + pg.page);
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
        blob = await r.blob();
      } catch (e) { alert('No pude sacar la página: ' + e.message); return; }
      this.openAddSong();
      this.addSong.category = this.vill.data?.category.letter || 'N';
      // Solo la pedida: la IA no transcribe las vecinas de página (más rápido y no se confunde).
      await this.readAddSongFiles([new File([blob], `cantoral-2008-p${pg.page}.pdf`, { type: 'application/pdf' })],
                                  { only: [song.title] });
      // Una página trae varias: se elige la que se pidió.
      const want = villNorm(song.title).replace(/\([^)]*\)|[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      const songs = this.addSong.read?.songs || [];
      const idx = songs.findIndex(s => {
        const t = villNorm(s.title).replace(/\([^)]*\)|[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
        return t && (t.includes(want) || want.includes(t));
      });
      if (idx > 0) this.pickReadSong(idx);
      if (song.n !== undefined && song.n !== null && song.n > 0) this.addSong.number = song.n;
      this.addSong.subcategory = song.sub || '';
    },
    // ─── ✨ En lote: las marcadas se leen en el servidor, con la clave de la API ───
    villPdfKey(pg, s) { return pg.page + '|' + s.title; },
    villPdfCanMark(s) { return !s.repeat && ['pending', 'elsewhere'].includes(s.status); },
    villPdfMarked(pg, s) { return !!this.vill.pdfSel[this.villPdfKey(pg, s)]; },
    villPdfToggle(pg, s) {
      const k = this.villPdfKey(pg, s);
      const sel = { ...this.vill.pdfSel };
      if (sel[k]) delete sel[k]; else sel[k] = { page: pg.page, title: s.title };
      this.vill.pdfSel = sel;
    },
    villPdfMarkedList() { return Object.values(this.vill.pdfSel); },
    // Marca de golpe las que faltan: todas, o solo las que tienen número (1–18 del papel).
    villPdfMarkPending(numbered) {
      const sel = {};
      for (const pg of this.vill.pdf?.pages || []) {
        for (const s of pg.songs) {
          if (s.status === 'pending' && !s.repeat && (!numbered || (s.n != null && s.n > 0))) {
            sel[this.villPdfKey(pg, s)] = { page: pg.page, title: s.title };
          }
        }
      }
      this.vill.pdfSel = sel;
    },
    villBulkRunning() { return !!(this.vill.bulk && !this.vill.bulk.finished); },
    villBulkCount(status) { return (this.vill.bulk?.items || []).filter(it => it.status === status).length; },
    async villBulkStart() {
      if (!this.aiStatus?.enabled) { alert(this.aiMissingText ? this.aiMissingText() : 'La IA no está activada (⚙️ Ajustes).'); return; }
      const songs = this.villPdfMarkedList();
      if (!songs.length) return;
      const pages = new Set(songs.map(s => s.page)).size;
      if (!confirm(`Se van a leer ${songs.length} canción${songs.length > 1 ? 'es' : ''} (${pages} página${pages > 1 ? 's' : ''}) `
                   + 'en el servidor, una página tras otra, con la clave de la API del admin.\n\n'
                   + 'Se crean en borrador (TO DO) con su número del papel, su subcategoría y la página en la fuente. '
                   + 'Puedes seguir trabajando (o cerrar): el lote sigue solo.')) return;
      try {
        const r = await fetch('/api/villancicos/pdf/bulk', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ songs }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
        this.vill.bulk = j.job;
        this.vill.pdfSel = {};
        this.villBulkSchedule();
      } catch (e) { alert('No se pudo empezar el lote: ' + e.message); }
    },
    villBulkSchedule() {
      clearTimeout(this.vill._bulkTimer);
      this.vill._bulkTimer = setTimeout(() => this.villBulkPoll(), 4000);
    },
    async villBulkPoll() {
      let job;
      try {
        const r = await fetch('/api/villancicos/pdf/bulk');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        job = (await r.json()).job;
      } catch (e) { if (this.villBulkRunning()) this.villBulkSchedule(); return; }
      if (!job) return;
      const before = (this.vill.bulk?.id === job.id ? this.vill.bulk.items : []).filter(it => it.status === 'done').length;
      this.vill.bulk = job;
      // 📄 Original de cada una (lo que leyó la IA, con sus dudas, y la página),
      // como al crear con ✨ Añadir canción: para revisarla en el editor.
      for (const it of job.items) {
        if (it.status !== 'done' || !it.path || this.vill.bulkSaved[it.path]) continue;
        const doubts = (it.doubts || []).length ? '❓ Dudas de la IA:\n' + it.doubts.map(d => '· ' + d).join('\n') + '\n\n' : '';
        try {
          localStorage.setItem('cantoral.original:' + it.path, JSON.stringify({
            text: doubts + (it.text || ''), files: it.uploads || [], url: '', at: Date.now() }));
        } catch (e) { /* sin localStorage: no pasa nada */ }
        this.vill.bulkSaved[it.path] = true;
      }
      const done = job.items.filter(it => it.status === 'done').length;
      if (done !== before || job.finished) {
        this.vill.pdf = null;
        await this.villLoadPdf();
        if (this.vill.data) this.villLoad();
      }
      if (!job.finished) this.villBulkSchedule();
      else if (done && this.loadCatalog && before !== done) this.loadCatalog();
    },
    villBulkIcon(it) {
      return { waiting: '⏳', reading: '✨', done: '✅', error: '⚠️' }[it.status] || '·';
    },

    // Tras crear con ✨ una canción leída de una página del cantoral de 2008:
    // su {fuente:} con la página (así se sabe que ya está) y la subcategoría.
    async villAfterAddSong(path, a) {
      const m = /^cantoral-2008-p(\d+)\.pdf$/.exec(a?.photos?.[0]?.name || '');
      if (!m) { if (this.vill.data) this.villLoad(); return; }   // 🎄 al día con el villancico nuevo
      const page = Number(m[1]);
      if (!this.vill.pdf) await this.villLoadPdf();
      const pg = (this.vill.pdf?.pages || []).find(x => x.page === page);
      const t = villNorm(a.title || '');
      const hit = pg?.songs.find(s => villNorm(s.title).includes(t) || t.includes(villNorm(s.title))) || null;
      try {
        await fetch('/api/villancicos/mark', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, source: `Cantoral Villancicos Solidarios 2008 (p. ${page})`,
                                 subcategory: a.subcategory || hit?.sub || '' }),
        });
      } catch (e) { /* no es grave: se pone a mano */ }
      this.vill.pdf = null;
      this.villLoadPdf();
      this.villLoad();
    },

    // ─────────── 🎼 Packs ─────────── #
    async villLoadPacks() {
      try {
        const r = await fetch('/api/packs');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        this.vill.packs = j.packs;
        villPacksVersion++;
        this.vill.events = j.events || {};
        this.vill.eventsError = j.eventsError || '';
        this.vill.defaultSecs = j.defaultSeconds || VILL_DEFAULT_SECS;
      } catch (e) { alert('No pude leer los packs: ' + e.message); }
    },
    // → true si se abrió (false: había cambios sin guardar y se dijo que no).
    villOpenPack(p) {
      if (this.vill.packDirty && !confirm('El pack abierto tiene cambios sin guardar. ¿Abrir otro?')) return false;
      this.vill.packSlug = p ? p.slug : null;
      this.vill.pack = Object.assign({
        title: '', event: '', eventId: '', eventTitle: '', year: '', place: '', choir: null, order: '',
        date: '', start: '', targetMinutes: 60, defaultDuration: '', notes: '', items: [],
      }, p ? JSON.parse(JSON.stringify(p)) : {});
      this.vill.packDirty = !p;
      this.vill.packLinkIdx = null;
      this.vill.packIns = null;
      this.vill.packList = false;
      this.vill.metaOpen = !p;
      this.villCmpLoad();
      return true;
    },
    villClosePack() {
      if (this.vill.packDirty && !confirm('El pack tiene cambios sin guardar. ¿Salir igualmente?')) return;
      this.vill.pack = null;
      this.vill.packSlug = null;
      this.vill.packDirty = false;
    },
    // «＋ Nuevo pack»: en la edición del pack abierto o, si no, en la del año en curso.
    async villNewPack() {
      const open = this.vill.pack;
      let id = open?.eventId || '', year = open?.year || '';
      if (!id || !year) [id, year] = this.villDefaultEdition();
      if (id && year) return this.villNewPackIn(id, year);
      if (!this.villOpenPack(null)) return;
      this.vill.pack.title = 'Pack nuevo';
      this.$nextTick(() => { const el = document.querySelector('.vill-pack-title'); el && el.select(); });
    },
    // «📥 Desde playlist»: las canciones de una playlist de la app (su código de
    // 4 cifras) en un pack nuevo de la edición abierta (o la de este año). Queda
    // sin guardar, para revisarlo y ponerle nombre (/api/packs/from-playlist).
    async villPackFromPlaylist() {
      const code = (prompt('Código de la playlist (4 cifras, el que sale al compartirla en la app):') || '').trim();
      if (!code) return;
      if (!/^\d{4}$/.test(code)) { alert('El código son 4 cifras.'); return; }
      const open = this.vill.pack;
      let id = open?.eventId || '', year = open?.year || '';
      if (!id || !year) [id, year] = this.villDefaultEdition();
      let j;
      try {
        const q = id && year ? `?eventId=${encodeURIComponent(id)}&year=${year}` : '';
        const r = await fetch(`/api/packs/from-playlist/${code}${q}`);
        j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
      } catch (e) { alert('No pude traer la playlist: ' + e.message); return; }
      if (!this.villOpenPack(null)) return;
      Object.assign(this.vill.pack, j.pack);
      this.villCmpLoad({ edition: this.villEditionKey(this.vill.pack), over: {} });
      if (j.missing?.length) alert(`${j.missing.length} canciones de la playlist no están en el repo: ${j.missing.join(', ')}. Quedan como hueco para enlazar.`);
      this.$nextTick(() => { const el = document.querySelector('.vill-pack-title'); el && el.select(); });
    },
    // La edición por defecto: la del año en curso de algún evento, o la última que haya.
    villDefaultEdition() {
      const cur = new Date().getFullYear();
      const evs = Object.entries(this.vill.events || {});
      const hit = evs.find(([, e]) => e.editions && e.editions[cur]) || evs.find(([, e]) => Object.keys(e.editions || {}).length);
      if (!hit) return ['', ''];
      return [hit[0], hit[1].editions[cur] ? cur : Math.max(...Object.keys(hit[1].editions).map(Number))];
    },
    // «＋» de una edición: trae evento, año, sitio, coro y el siguiente orden.
    async villNewPackIn(eventId, year) {
      if (!this.villOpenPack(null)) return;
      const p = this.vill.pack;
      p.title = 'Pack nuevo';
      try {
        const r = await fetch(`/api/pack-events/${encodeURIComponent(eventId)}/editions/${year}/new-pack`);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        Object.assign(p, { eventId: j.eventId, eventTitle: j.eventTitle, year: j.year, place: j.place || '',
                           choir: j.choir || null, order: j.order, event: j.event || '' });
      } catch (e) { alert('No pude preparar el pack de esa edición: ' + e.message); }
      this.villCmpLoad({ edition: this.villEditionKey(p), over: {} });
      this.$nextTick(() => { const el = document.querySelector('.vill-pack-title'); el && el.select(); });
    },
    async villDuplicatePack() {
      const p = this.vill.pack;
      if (!p) return;
      const copy = { ...JSON.parse(JSON.stringify(p)), title: p.title + ' (copia)' };
      if (!this.villOpenPack(null)) return;
      this.vill.pack = copy;
      this.vill.packDirty = true;
      this.villCmpLoad();
      if (copy.eventId && copy.year) await this.villApplyEdition({ orderOnly: true });
    },
    villTouch() { this.vill.packDirty = true; },

    // ─────────── 🎪 Eventos → ediciones (año) → packs ─────────── #
    // Espejo de packs.compose_event: «Villancicos Solidarios 2026 · Edificio Hucha».
    villComposeEvent(title, year, place) {
      title = (title || '').trim(); place = (place || '').trim();
      return title && year ? `${title} ${year}` + (place ? ` · ${place}` : '') : '';
    },
    // Lo que se publicará como texto `event` (lo ve MCM App y la app vieja).
    villEventPreview() {
      const p = this.vill.pack;
      if (!p) return '';
      return this.villComposeEvent(p.eventTitle, p.year, p.place) || (p.event || '').trim();
    },
    // El catálogo, más los eventos que algún pack nombra y el catálogo no conoce.
    villEventList() {
      const list = Object.entries(this.vill.events || {}).map(([id, e]) => ({ id, title: e.title, choir: e.choir?.name || '' }));
      const seen = new Set(list.map(e => e.id));
      for (const p of [...this.vill.packs, this.vill.pack || {}]) {
        if (p.eventId && !seen.has(p.eventId)) {
          seen.add(p.eventId);
          list.push({ id: p.eventId, title: p.eventTitle || p.eventId, choir: p.choir?.name || '' });
        }
      }
      return list;
    },
    // Años de un evento: sus ediciones, los de sus packs y el del pack abierto; el más nuevo primero.
    villEditionYears(eventId) {
      const years = new Set(Object.keys(this.vill.events?.[eventId]?.editions || {}).map(Number));
      for (const p of [...this.vill.packs, this.vill.pack || {}]) {
        if (p.eventId === eventId && p.year) years.add(Number(p.year));
      }
      return [...years].sort((a, b) => b - a);
    },
    // La lista de la izquierda: evento → año → packs. El año en curso va primero y
    // abierto; los anteriores, plegados.
    villPackGroups() {
      const cur = new Date().getFullYear();
      const groups = new Map();
      const group = (id, title, choir) => {
        if (!groups.has(id)) groups.set(id, { id, title, choir, years: new Map() });
        return groups.get(id);
      };
      const yearOf = (g, year) => {
        if (!g.years.has(year)) {
          const place = this.vill.events?.[g.id]?.editions?.[year]?.place || '';
          g.years.set(year, { key: `${g.id}|${year}`, year, place, packs: [], current: year === cur });
        }
        return g.years.get(year);
      };
      for (const [id, e] of Object.entries(this.vill.events || {})) {
        const g = group(id, e.title, e.choir?.name || '');
        for (const y of Object.keys(e.editions || {})) yearOf(g, Number(y));
      }
      for (const p of this.vill.packs) {
        const id = p.eventId || '';
        const g = group(id, id ? (p.eventTitle || id) : 'Sin evento', p.choir?.name || '');
        const y = yearOf(g, Number(p.year) || 0);
        // El listado general no es un repertorio: va aparte, como «📋 Listado y hoja».
        if (p.listado && !y.listado) y.listado = p; else y.packs.push(p);
      }
      const byOrder = (a, b) => ((a.order ?? 1e9) - (b.order ?? 1e9)) || (a.title || '').localeCompare(b.title || '', 'es');
      const out = [...groups.values()].map(g => ({
        ...g,
        years: [...g.years.values()].map(y => ({ ...y, packs: y.packs.sort(byOrder) }))
          .sort((a, b) => (b.current - a.current) || ((a.year === 0) - (b.year === 0)) || (b.year - a.year)),
      }));
      return out.sort((a, b) => (a.id === '') - (b.id === ''));      // «Sin evento» al final
    },
    villYearOpen(y) {
      const f = this.vill.packFold[y.key];
      return f !== undefined ? f : (y.current || y.packs.some(p => p.slug === this.vill.packSlug)
                                    || y.listado?.slug === this.vill.packSlug);
    },
    // Al cambiar de evento o de año, el pack hereda sitio, coro y el siguiente orden de la edición.
    async villApplyEdition(opts = {}) {
      const p = this.vill.pack;
      if (!p?.eventId || !p.year) { p.order = ''; this.villTouch(); return; }
      try {
        const q = this.vill.packSlug ? `?exclude=${encodeURIComponent(this.vill.packSlug)}` : '';
        const r = await fetch(`/api/pack-events/${encodeURIComponent(p.eventId)}/editions/${p.year}/new-pack${q}`);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        p.order = j.order;
        if (!opts.orderOnly) {
          p.place = j.place || '';
          if (j.choir) p.choir = j.choir;
          if (j.eventTitle) p.eventTitle = j.eventTitle;
        }
      } catch (e) { alert('No pude leer la edición: ' + e.message); }
      if (!opts.orderOnly && this.villEditionKey(p) !== this.vill.cmpEdition) {
        this.villCmpLoad({ edition: this.villEditionKey(p), over: {} });
      }
      this.villTouch();
    },
    async villPackSetEvent(id) {
      const p = this.vill.pack;
      if (!id) {
        Object.assign(p, { eventId: '', eventTitle: '', year: '', place: '', choir: null, order: '' });
        this.villTouch();
        return;
      }
      const ev = this.vill.events?.[id] || {};
      p.eventId = id;
      p.eventTitle = ev.title || this.villEventList().find(e => e.id === id)?.title || '';
      p.choir = ev.choir ? { ...ev.choir } : null;
      const years = this.villEditionYears(id), cur = new Date().getFullYear();
      p.year = years.includes(cur) ? cur : (years[0] || '');
      await this.villApplyEdition();
    },
    async villPackSetYear(sel) {
      const p = this.vill.pack;
      if (sel.value === '__new__') {
        const y = await this.villNewEdition(p.eventId);
        if (!y) { sel.value = String(p.year || ''); return; }
        p.year = y;
      } else {
        p.year = sel.value ? Number(sel.value) : '';
      }
      await this.villApplyEdition();
    },
    // «＋ Nuevo evento»: título y coro; lo añade a packs/eventos.json. Con `forPack`, lo elige en el
    // pack abierto. Enlaza con la primera edición para no dejarlo a medias.
    async villNewEvent(forPack = false) {
      const title = (prompt('Título del evento (sin el año):', '') || '').trim();
      if (!title) return;
      const known = Object.values(this.vill.events || {}).find(e => e.choir?.name);
      const choirName = (prompt('¿De qué coro es? (como se llama, p. ej. «Coro Consolación Castellón»):',
                                known?.choir?.name || '') || '').trim();
      try {
        const r = await fetch('/api/pack-events', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, choirName }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.vill.events = j.events;
        this.loadGitStatus && this.loadGitStatus(true);
        const year = await this.villNewEdition(j.id);
        if (forPack && this.vill.pack) {
          await this.villPackSetEvent(j.id);
          if (year) { this.vill.pack.year = year; await this.villApplyEdition(); }
        }
      } catch (e) { alert('No se pudo crear el evento: ' + e.message); }
    },
    // «＋ Nueva edición»: pregunta año y sitio y la añade a packs/eventos.json → el año, o null.
    async villNewEdition(eventId) {
      if (!eventId) return null;
      const years = this.villEditionYears(eventId), cur = new Date().getFullYear();
      const suggest = years.includes(cur) ? Math.max(...years) + 1 : cur;
      const year = parseInt(prompt('Año de la edición:', String(suggest)) || '', 10);
      if (!year) return null;
      const place = (prompt('Lugar de esa edición (opcional):', '') || '').trim();
      try {
        const r = await fetch(`/api/pack-events/${encodeURIComponent(eventId)}/editions`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ year, place }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.vill.events = j.events;
        this.loadGitStatus && this.loadGitStatus(true);
        return year;
      } catch (e) { alert('No se pudo crear la edición: ' + e.message); return null; }
    },
    // ─────────── 🧩 Montar el pack: el repertorio entero y cuántas veces se ha cantado ─────────── #
    // A la izquierda, el pack (con el color de fondo de su subcategoría); a la
    // derecha, todas las de Navidad por subcategoría, cada una con las veces que
    // se ha cantado en los packs marcados arriba + las de este. Un clic la añade.
    villNavByPath() {
      const songs = this.vill.data?.songs;
      if (!songs) return {};
      if (villNavCache.src !== songs) villNavCache = { src: songs, map: Object.fromEntries(songs.map(s => [s.path, s])) };
      return villNavCache.map;
    },
    villSubColor(slug) {
      const subs = this.villSubs();
      const s = subs.find(x => x.slug === slug);
      if (!s) return '#9ca3af';
      return s.color || VILL_SUB_COLORS[slug] || VILL_SUB_FALLBACK[subs.indexOf(s) % VILL_SUB_FALLBACK.length];
    },
    villItemSub(it) {
      if (!it || it.type === 'break') return '';
      return this.villNavByPath()[it.path]?.subcategory || it.subcategory || '';
    },
    // Las del 0 (himno, Feliz Navidad) van en todos: no cuentan para la mezcla.
    villIsSpecial(it) { return !!it?.path && this.villNavByPath()[it.path]?.number === 0; },
    villItemStyle(it) {
      const sub = this.villItemSub(it);
      return sub ? `--sub:${this.villSubColor(sub)}` : '';
    },
    // ¿Ensayo? Marcado a mano (`rehearsal`) o, si no, por el título.
    villIsRehearsal(p) {
      if (!p) return false;
      return typeof p.rehearsal === 'boolean' ? p.rehearsal : /\bensayo/.test(villNorm(p.title));
    },
    villSetRehearsal(v) { this.vill.pack.rehearsal = !!v; this.villTouch(); },
    // 📋 El listado general de la edición (la hoja): no es un bloque que se cante.
    villIsListado(p) { return !!p?.listado; },
    villSetListado(v) { this.vill.pack.listado = !!v; this.villTouch(); },
    // ¿Cuenta por defecto al sumar las veces? Ni ensayos ni el listado.
    villCounts1(p) { return !this.villIsRehearsal(p) && !this.villIsListado(p); },

    // ── Con qué packs se compara ──
    villEditionKey(p) {
      if (!p) return '';
      if (p.eventId && p.year) return `${p.eventId}|${p.year}`;
      return p.event ? 'e:' + p.event : '';
    },
    villEditionLabel(key) {
      if (key.startsWith('e:')) return key.slice(2);
      const [id, y] = key.split('|');
      return `${this.vill.events?.[id]?.title || id} ${y}`;
    },
    villCmpEditions() {
      const keys = new Set(this.vill.packs.map(p => this.villEditionKey(p)).filter(Boolean));
      const own = this.villEditionKey(this.vill.pack);
      if (own) keys.add(own);
      return [...keys].sort((a, b) => b.localeCompare(a, 'es', { numeric: true }))
        .map(k => ({ key: k, label: this.villEditionLabel(k) }));
    },
    villCmpPacks() {
      const ed = this.vill.cmpEdition;
      const byOrder = (a, b) => ((a.order ?? 1e9) - (b.order ?? 1e9)) || (a.title || '').localeCompare(b.title || '', 'es');
      return this.vill.packs.filter(p => p.slug !== this.vill.packSlug && this.villEditionKey(p) === ed).sort(byOrder);
    },
    // Por defecto cuentan todos los de la edición menos los ensayos; lo que se
    // toque a mano se recuerda por pack (localStorage), y un pack nuevo entra solo.
    villCmpOn(p) {
      const o = this.vill.cmpOver[p.slug];
      return o !== undefined ? o : this.villCounts1(p);
    },
    villCmpSelected() { return this.villCmpPacks().filter(p => this.villCmpOn(p)); },
    villCmpStoreKey() { return 'vill.cmp:' + (this.vill.packSlug || '_nuevo'); },
    villCmpSave() {
      try {
        localStorage.setItem(this.villCmpStoreKey(), JSON.stringify({ edition: this.vill.cmpEdition, over: this.vill.cmpOver }));
      } catch (e) { /* privado */ }
    },
    villCmpLoad(keep) {
      let saved = keep || null;
      if (!saved) { try { saved = JSON.parse(localStorage.getItem(this.villCmpStoreKey()) || 'null'); } catch (e) { saved = null; } }
      const own = this.villEditionKey(this.vill.pack);
      const editions = this.villCmpEditions().map(e => e.key);
      this.vill.cmpEdition = (saved?.edition && editions.includes(saved.edition)) ? saved.edition : (own || editions[0] || '');
      this.vill.cmpOver = (saved && saved.edition === this.vill.cmpEdition && saved.over) ? { ...saved.over } : {};
      if (keep) this.villCmpSave();
      this.vill.refSlug = this.villRefDefault();
    },
    villCmpToggle(p) {
      this.vill.cmpOver = { ...this.vill.cmpOver, [p.slug]: !this.villCmpOn(p) };
      this.villCmpSave();
    },
    villCmpOnly(pred) {
      const o = {};
      for (const p of this.villCmpPacks()) o[p.slug] = !!pred(p);
      this.vill.cmpOver = o;
      this.villCmpSave();
    },
    villCmpSetEdition(key) {
      this.vill.cmpEdition = key;
      this.vill.cmpOver = {};
      this.villCmpSave();
    },
    // Atajos por la primera palabra del título: «Mañana», «Tarde»…
    villCmpGroups() {
      const by = new Map();
      for (const p of this.villCmpPacks()) {
        if (!this.villCounts1(p)) continue;
        const w = (p.title || '').trim().split(/\s+/)[0].replace(/\d+$/, '');
        if (!w || /^\d*$/.test(w)) continue;
        if (!by.has(w)) by.set(w, []);
        by.get(w).push(p.slug);
      }
      const groups = [...by.entries()].filter(([, slugs]) => slugs.length > 1);
      return groups.length > 1 || (groups.length === 1 && by.size > 1) ? groups.map(([label, slugs]) => ({ label, slugs })) : [];
    },
    villCmpGroupOn(g) {
      const on = new Set(this.villCmpSelected().map(p => p.slug));
      return on.size === g.slugs.length && g.slugs.every(s => on.has(s));
    },
    // Los que van antes que este en la edición (por su orden).
    villCmpHasBefore() {
      const o = Number(this.vill.pack?.order);
      return !!o && this.villCmpPacks().some(p => p.order != null && p.order < o && this.villCounts1(p));
    },
    villCmpBefore() {
      const o = Number(this.vill.pack?.order);
      this.villCmpOnly(p => p.order != null && p.order < o && this.villCounts1(p));
    },
    villCmpPackSongs(p) { return (p.items || []).filter(i => i.type !== 'break').length; },

    // ── Recuento ──
    villItemKey(it) { return it.path || ('t:' + villTitleKey(it.title || it.songTitle)); },
    villCounts() {
      const sel = this.villCmpSelected();
      const items = this.vill.pack?.items || [];
      const sig = villPacksVersion + '#' + sel.map(p => p.slug).join(',') + '#' +
                  items.map(it => it.type === 'break' ? '' : this.villItemKey(it)).join('|');
      if (villCountCache.sig === sig && villCountCache.map) return villCountCache.map;
      const map = {};
      const bump = (it, field, label) => {
        if (it.type === 'break') return;
        const k = this.villItemKey(it);
        const e = map[k] || (map[k] = { prev: 0, here: 0, packs: [], title: it.songTitle || it.title || '',
                                        sub: this.villItemSub(it), path: it.path || '' });
        e[field]++;
        if (label) e.packs.push(label);
      };
      for (const p of sel) for (const it of p.items || []) bump(it, 'prev', p.title);
      for (const it of items) bump(it, 'here');
      villCountCache = { sig, map };
      return map;
    },
    villItemCount(it) {
      const c = this.villCounts()[this.villItemKey(it)];
      return c ? c.prev + c.here : 0;
    },
    villCountClass(total) {
      const g = Number(this.vill.goal) || 0;
      return total === 0 ? 'zero' : (total < g ? 'low' : 'ok');
    },
    villSetGoal(v) {
      this.vill.goal = Math.max(0, Math.min(20, parseInt(v, 10) || 0));
      try { localStorage.setItem('vill.goal', String(this.vill.goal)); } catch (e) { /* privado */ }
    },
    villTogglePackEdit() {
      this.vill.packEdit = !this.vill.packEdit;
      try { localStorage.setItem('vill.packEdit', this.vill.packEdit ? '1' : '0'); } catch (e) { /* privado */ }
    },

    // ── 🚫 Desactivadas: las grises del listado de la edición ──
    villListadoOf(edition) {
      if (!edition) return null;
      const p = this.vill.pack;
      if (p?.listado && this.villEditionKey(p) === edition) return p;     // el que se está editando, al día
      return this.vill.packs.find(x => x.listado && x.slug !== this.vill.packSlug && this.villEditionKey(x) === edition) || null;
    },
    villOffItems() {
      return (this.villListadoOf(this.villEditionKey(this.vill.pack))?.items || []).filter(i => i.off && i.type !== 'break');
    },
    villOffKeys() { return new Set(this.villOffItems().map(i => this.villItemKey(i))); },
    villItemOff(it) {
      if (!it || it.type === 'break') return false;
      return this.vill.pack?.listado ? !!it.off : this.villOffKeys().has(this.villItemKey(it));
    },
    villToggleOff(i) {
      const it = this.vill.pack.items[i];
      if (!it || it.type === 'break') return;
      if (it.off) delete it.off; else it.off = true;
      this.vill.pack.items.splice(i, 1, { ...it });    // que Alpine lo repinte
      this.villTouch();
    },
    villItemNumber(it) {
      const n = this.villNavByPath()[it.path]?.number;
      return n ?? (Number.isInteger(it.n) ? it.n : null);
    },
    villSortByNumber() {
      const items = this.vill.pack.items;
      const keyed = items.map((it, i) => ({ it, i, n: it.type === 'break' ? null : this.villItemNumber(it) }));
      keyed.sort((a, b) => ((a.n ?? 1e6) - (b.n ?? 1e6)) || (a.i - b.i));
      this.vill.pack.items = keyed.map(k => k.it);
      this.vill.packIns = null;
      this.villTouch();
    },
    // Las de Navidad que aún no están en el listado, y se ordena por número.
    villListadoMissing() {
      const have = new Set((this.vill.pack?.items || []).map(i => i.path).filter(Boolean));
      return (this.vill.data?.songs || []).filter(s => !have.has(s.path));
    },
    villAddMissingToListado() {
      const list = this.villListadoMissing();
      if (!list.length) return;
      if (!confirm(`Añadir al listado ${list.length} canción${list.length > 1 ? 'es' : ''} de Navidad que no está${list.length > 1 ? 'n' : ''}:\n\n` +
                   list.slice(0, 20).map(s => `${s.number ?? '–'} · ${s.title}`).join('\n') + (list.length > 20 ? '\n…' : ''))) return;
      for (const s of list) this.vill.pack.items.push(this.villItemFromSong({ ...s, ref: this.villRefOf(s) }));
      this.villSortByNumber();
    },

    // ── El repertorio de la derecha ──
    villRepRows() {
      const d = this.vill.data;
      if (!d) return [];
      const counts = this.villCounts();
      const goal = Number(this.vill.goal) || 0;
      const known = new Set(this.villSubs().map(s => s.slug));
      const off = this.villOffKeys();
      const mk = (s) => {
        const c = counts[s.path] || { prev: 0, here: 0, packs: [] };
        return { key: s.path, s, title: s.title, number: s.number, dur: s.duration || '',
                 sub: known.has(s.subcategory) ? s.subcategory : '', todo: !!s.has_todo, home: s.home,
                 prev: c.prev, here: c.here, total: c.prev + c.here, packs: c.packs, off: off.has(s.path) };
      };
      const byNum = (a, b) => ((a.number ?? 999) - (b.number ?? 999)) || a.title.localeCompare(b.title, 'es');
      const every = d.songs.map(mk);
      const all = every.filter(r => !r.off);
      const rows = [];
      const push = (id, label, color, list, noGoal) => {
        if (!list.length) return;
        const below = noGoal ? 0 : list.filter(r => r.total < goal).length;
        const shown = list.sort(byNum).filter(r => noGoal || !this.vill.onlyBelow || r.total < goal);
        rows.push({ head: true, key: 'h:' + id, label, color, n: list.length, below, noGoal, empty: !shown.length });
        shown.forEach(r => rows.push(r));
      };
      push('especiales', 'Himno y Feliz Navidad', '#9ca3af', all.filter(r => r.number === 0), true);
      const rest = all.filter(r => r.number !== 0);
      for (const sub of this.villSubs()) {
        push(sub.slug, `${sub.emoji || ''} ${sub.title}`.trim(), this.villSubColor(sub.slug), rest.filter(r => r.sub === sub.slug));
      }
      push('sin', 'Sin clasificar', '#9ca3af', rest.filter(r => !r.sub));
      // Lo que está en los packs y no en Navidad (aún sin importar, o de otra categoría).
      const nav = this.villNavByPath();
      const extra = Object.entries(counts).filter(([k]) => !nav[k]).map(([k, c]) => ({
        key: k, s: null, title: c.title, number: null, dur: '', sub: '', extra: true, path: c.path,
        prev: c.prev, here: c.here, total: c.prev + c.here, packs: c.packs, off: off.has(k) }));
      push('fuera', '❓ En los packs, pero no en Navidad', '#9ca3af', extra.filter(r => !r.off), true);
      // 🚫 Las grises del listado de la edición: al final, por si acaso.
      const offRows = [...every.filter(r => r.off), ...extra.filter(r => r.off)];
      const seen = new Set(offRows.map(r => r.key));
      for (const it of this.villOffItems()) {
        const k = this.villItemKey(it);
        if (seen.has(k)) continue;
        seen.add(k);
        offRows.push({ key: k, s: null, title: it.title || it.songTitle, number: Number.isInteger(it.n) ? it.n : null, dur: '',
                       sub: '', extra: true, path: it.path || '', prev: 0, here: 0, total: 0, packs: [], off: true });
      }
      const year = this.vill.pack?.year;
      // Plegadas: que no molesten al montar (se despliegan con un clic en su cabecera).
      if (offRows.length) {
        rows.push({ head: true, fold: true, key: 'h:off', color: '#9ca3af', n: offRows.length, noGoal: true,
                    label: '🚫 No se cantan' + (year ? ' en ' + year : '') });
        if (this.vill.showOff) offRows.sort(byNum).forEach(r => rows.push(r));
      }
      return rows;
    },
    villRepStats() {
      const off = this.villOffKeys();
      const songs = (this.vill.data?.songs || []).filter(s => s.number !== 0 && !off.has(s.path));
      const counts = this.villCounts();
      const goal = Number(this.vill.goal) || 0;
      const below = songs.filter(s => ((counts[s.path]?.prev || 0) + (counts[s.path]?.here || 0)) < goal).length;
      return { n: songs.length, below, ok: songs.length - below };
    },
    villRepTitle(r) {
      const lines = [r.title];
      lines.push(r.prev ? `Cantada ${r.prev}× en los packs marcados: ${[...new Set(r.packs)].join(', ')}`
                        : 'No se ha cantado en los packs marcados');
      if (r.here) lines.push(`${r.here}× en este pack`);
      if (r.off) lines.push('🚫 Desactivada este año (gris en el listado de la edición)');
      if (r.extra) lines.push(r.path ? 'Está en otra categoría (no en Navidad)' : 'Aún no está en el cantoral');
      lines.push(this.vill.packIns === null ? 'Clic: añadirla al final' : 'Clic: añadirla donde está la marca');
      return lines.join('\n');
    },
    villRefOf(s) {
      const key = s.category_key ||
        ((this.data?.categories || []).find(c => c.letter === s.category_letter)?.indice_key || '');
      return `${key}/${villSongSlug(s.filename)}`;
    },
    villRepAdd(r) {
      let it;
      if (r.s) {
        it = this.villItemFromSong({ ...r.s, ref: this.villRefOf(r.s) });
      } else if (r.path) {
        const s = (this.data?.repo_songs || []).find(x => x.path === r.path);
        it = s ? this.villItemFromSong({ ...s, ref: this.villRefOf(s) }) : { song: null, title: r.title, status: 'missing' };
      } else {
        it = { song: null, title: r.title, status: 'missing' };
      }
      this.villInsertItem(it);
    },
    villInsertItem(it) {
      const items = this.vill.pack.items;
      const ins = this.vill.packIns;
      if (ins === null || ins >= items.length - 1) {
        items.push(it);
        if (ins !== null) this.vill.packIns = items.length - 1;
      } else {
        items.splice(ins + 1, 0, it);
        this.vill.packIns = ins + 1;
      }
      this.villTouch();
    },
    // Clic en una fila del pack: lo siguiente que se añada va detrás de ella.
    villSetIns(i, ev) {
      if (ev && ev.target.closest('input, button, a, select, textarea')) return;
      this.vill.packIns = this.vill.packIns === i ? null : i;
    },

    // ── 📜 Otro pack al lado (p. ej. el mismo del año anterior) ──
    // En la columna de la derecha, en vez del repertorio: se ve entero, con sus
    // tonos, y se copia una a una (clic) o todo de golpe («partir de este»).
    villRefDefault() {
      const p = this.vill.pack;
      if (!p) return '';
      const others = this.vill.packs.filter(x => x.slug !== this.vill.packSlug);
      const prev = others.filter(x => x.eventId && x.eventId === p.eventId && Number(x.year) < Number(p.year || 9999));
      const last = Math.max(...prev.map(x => Number(x.year)));
      const pool = prev.filter(x => Number(x.year) === last);
      const t = villTitleKey(p.title);
      const hit = pool.find(x => villTitleKey(x.title) === t) ||
                  pool.find(x => x.order != null && p.order !== '' && p.order != null && x.order === Number(p.order)) ||
                  pool[0] || others[0];
      return hit ? hit.slug : '';
    },
    villRefGroups() {
      const by = new Map();
      for (const p of this.vill.packs) {
        if (p.slug === this.vill.packSlug) continue;
        const k = this.villEditionKey(p) || '_';
        if (!by.has(k)) by.set(k, []);
        by.get(k).push(p);
      }
      const byOrder = (a, b) => ((a.order ?? 1e9) - (b.order ?? 1e9)) || (a.title || '').localeCompare(b.title || '', 'es');
      return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0], 'es', { numeric: true }))
        .map(([k, packs]) => ({ key: k, label: k === '_' ? 'Sin evento' : this.villEditionLabel(k), packs: packs.sort(byOrder) }));
    },
    villRefPack() { return this.vill.packs.find(p => p.slug === this.vill.refSlug) || null; },
    villSetSide(side) {
      this.vill.side = side;
      if (side === 'ref' && !this.villRefPack()) this.vill.refSlug = this.villRefDefault();
    },
    villRefRows() {
      const ref = this.villRefPack();
      if (!ref) return [];
      const counts = this.villCounts();
      let n = 0;
      return (ref.items || []).map((it, i) => {
        if (it.type === 'break') return { i, it, brk: true };
        const c = counts[this.villItemKey(it)];
        return { i, it, n: ++n, sub: this.villItemSub(it), total: c ? c.prev + c.here : 0, here: c ? c.here : 0 };
      });
    },
    // Copia de un ítem de otro pack: con su tono, cejilla y notas de aquel día,
    // y enlazado a la canción si aquel lo estaba (aunque fuera por el título).
    villRefItem(it) {
      const c = JSON.parse(JSON.stringify(it));
      for (const k of ['start', 'seconds', 'estimated', 'suggestion']) delete c[k];
      if (c.type !== 'break' && !c.song && c.ref && c.path) c.song = c.ref;
      return c;
    },
    villRefAdd(row) { this.villInsertItem(this.villRefItem(row.it)); },
    villRefCopyAll() {
      const ref = this.villRefPack();
      if (!ref || !(ref.items || []).length) return;
      const songs = ref.items.filter(i => i.type !== 'break').length;
      if (this.vill.pack.items.length &&
          !confirm(`Este pack ya tiene canciones. ¿Añadir también las ${songs} de «${ref.title}» ` +
                   (this.vill.packIns === null ? 'al final?' : 'detrás de la fila marcada?'))) return;
      for (const it of ref.items) this.villInsertItem(this.villRefItem(it));
    },
    villRefLabel(p) {
      return p ? `${p.title} · ${this.villEditionLabel(this.villEditionKey(p) || 'e:')}`.replace(/ · $/, '') : '';
    },

    // ── La mezcla del pack ──
    villMix() {
      const out = {};
      let n = 0;
      for (const it of this.vill.pack?.items || []) {
        if (it.type === 'break' || this.villIsSpecial(it)) continue;
        const sub = this.villItemSub(it) || '';
        out[sub] = (out[sub] || 0) + 1;
        n++;
      }
      const list = [...this.villSubs().map(s => s.slug), ''].filter(k => out[k]).map(k => ({
        slug: k, n: out[k], pct: Math.round(100 * out[k] / n),
        color: k ? this.villSubColor(k) : '#9ca3af',
        label: k ? this.villSubLabel(k) : 'Sin clasificar o sin canción' }));
      return { n, list };
    },
    // Las del mismo tipo seguidas justo antes de donde se va a añadir.
    villStreak() {
      const items = this.vill.pack?.items || [];
      let sub = null, n = 0;
      for (let i = this.vill.packIns === null ? items.length - 1 : this.vill.packIns; i >= 0; i--) {
        const it = items[i];
        if (it.type === 'break') continue;
        const s = this.villItemSub(it);
        if (this.villIsSpecial(it) || !s || (sub !== null && s !== sub)) break;
        sub = s;
        n++;
      }
      return n >= 2 ? { n, color: this.villSubColor(sub), label: this.villSubLabel(sub) } : null;
    },
    villItemTitle(it) {
      if (it.type === 'break') return '';
      const sub = this.villItemSub(it);
      const c = this.villCounts()[this.villItemKey(it)];
      return [sub ? this.villSubLabel(sub) : 'Sin subcategoría',
              c ? `cantada ${c.prev}× en los packs marcados` + (c.here > 1 ? ` y ${c.here}× en este` : '') : '',
              'clic en la fila: añadir detrás de esta'].filter(Boolean).join(' · ');
    },
    villItemSecs(it) {
      if (it.type === 'break') return (parseInt(it.minutes, 10) || 0) * 60;
      return villParseDuration(it.duration) || villParseDuration(it.songDuration) ||
             villParseDuration(this.vill.pack?.defaultDuration) || this.vill.defaultSecs;
    },
    villItemEstimated(it) {
      return it.type !== 'break' && !villParseDuration(it.duration) && !villParseDuration(it.songDuration);
    },
    villPackTimeline() {
      let t = 0;
      return (this.vill.pack?.items || []).map(it => { const start = t; t += this.villItemSecs(it); return start; });
    },
    villPackTotal(p) {
      p = p || this.vill.pack;
      if (!p) return 0;
      if (p !== this.vill.pack && typeof p.totalSeconds === 'number') return p.totalSeconds;
      return (p.items || []).reduce((acc, it) => acc + this.villItemSecs(it), 0);
    },
    villPackEstimated() { return (this.vill.pack?.items || []).some(it => this.villItemEstimated(it)); },
    villPackPct(p) {
      p = p || this.vill.pack;
      const target = (p?.targetMinutes || 60) * 60;
      return Math.min(100, Math.round(100 * this.villPackTotal(p) / target));
    },
    villPackOver(p) {
      p = p || this.vill.pack;
      return this.villPackTotal(p) > (p?.targetMinutes || 60) * 60;
    },
    villSongNumber(items, idx) {
      let n = 0;
      for (let i = 0; i <= idx; i++) if (items[i] && items[i].type !== 'break') n++;   // (la fila vieja puede pedir un índice que ya no existe)
      return n;
    },
    // Canciones para añadir: primero las de Navidad (y prestadas), luego el resto.
    villPackCandidates() {
      const q = villNorm(this.vill.packAdd).trim();
      if (!q || !this.data) return [];
      const keyOf = Object.fromEntries((this.data.categories || []).map(c => [c.letter, c.indice_key || '']));
      const nav = new Set((this.vill.data?.songs || []).map(s => s.path));
      return this.data.repo_songs
        .filter(s => villNorm(`${s.title} ${s.artist || ''}`).includes(q))
        .map(s => ({ ...s, ref: `${keyOf[s.category_letter]}/${villSongSlug(s.filename)}`, nav: nav.has(s.path) }))
        .sort((a, b) => (b.nav - a.nav) || a.title.localeCompare(b.title, 'es'))
        .slice(0, 10);
    },
    villItemFromSong(s) {
      const nav = this.villNavByPath()[s.path];
      return { song: s.ref, title: s.title, path: s.path, status: 'ok', songTitle: s.title,
               songKey: s.key || '', songCapo: s.capo || 0, songDuration: s.duration || '',
               subcategory: nav?.subcategory || '', hasTodo: !!s.has_todo };
    },
    villPickSong(s) {
      const items = this.vill.pack.items;
      if (this.vill.packLinkIdx !== null) {
        const it = items[this.vill.packLinkIdx];
        Object.assign(it, this.villItemFromSong(s), { title: it.title || s.title });
        this.vill.packLinkIdx = null;
      } else {
        this.villInsertItem(this.villItemFromSong(s));
      }
      this.vill.packAdd = '';
      this.villTouch();
    },
    villAddBreak() {
      this.vill.pack.items.push({ type: 'break', title: 'Pausa', minutes: 3 });
      this.villTouch();
    },
    // Cada pack empieza y acaba con el himno y «Feliz Navidad».
    villAddBookends() {
      const find = (re) => (this.vill.data?.songs || []).find(s => re.test(villNorm(s.title)));
      const keyOf = Object.fromEntries((this.data?.categories || []).map(c => [c.letter, c.indice_key || '']));
      const mk = (s, fallback) => s
        ? this.villItemFromSong({ ...s, ref: `${keyOf[s.category_letter]}/${villSongSlug(s.filename)}` })
        : { song: null, title: fallback, status: 'missing' };
      const himno = find(/himno/), feliz = find(/feliz navidad/);
      const items = this.vill.pack.items;
      items.unshift(mk(himno, 'Himno Villancicos Solidarios'), mk(feliz, 'Feliz Navidad'));
      items.push(mk(himno, 'Himno Villancicos Solidarios'), mk(feliz, 'Feliz Navidad'));
      this.villTouch();
    },
    villRemoveItem(i) {
      this.vill.pack.items.splice(i, 1);
      const ins = this.vill.packIns;
      if (ins !== null && i <= ins) this.vill.packIns = ins - 1 < 0 ? null : ins - 1;
      this.villTouch();
    },
    villMoveItem(i, d) {
      const items = this.vill.pack.items, j = i + d;
      if (j < 0 || j >= items.length) return;
      [items[i], items[j]] = [items[j], items[i]];
      if (this.vill.packIns === i) this.vill.packIns = j;
      else if (this.vill.packIns === j) this.vill.packIns = i;
      this.villTouch();
    },
    villDragStart(i, ev) { this.vill.dragIdx = i; ev.dataTransfer.effectAllowed = 'move'; },
    villDragOver(i, ev) { ev.preventDefault(); this.vill.overIdx = i; },
    villDrop(i) {
      const from = this.vill.dragIdx;
      this.vill.dragIdx = this.vill.overIdx = null;
      if (from === null || from === i) return;
      const items = this.vill.pack.items;
      const [it] = items.splice(from, 1);
      items.splice(i, 0, it);
      this.vill.packIns = null;
      this.villTouch();
    },
    villPackPayload() {
      const p = this.vill.pack;
      const num = v => (v === '' || v == null || Number.isNaN(Number(v))) ? undefined : Number(v);
      return {
        title: p.title, date: p.date, start: p.start, targetMinutes: p.targetMinutes,
        defaultDuration: p.defaultDuration, notes: p.notes,
        rehearsal: typeof p.rehearsal === 'boolean' ? p.rehearsal : undefined,
        listado: p.listado ? true : undefined,
        // El evento va con estructura; `event` (texto) lo compone el servidor con título + año + lugar.
        event: p.event,
        eventId: p.eventId || undefined, eventTitle: p.eventTitle || undefined, year: num(p.year),
        place: p.place || undefined, choir: p.choir?.name ? p.choir : undefined, order: num(p.order),
        items: p.items.map(it => it.type === 'break'
          ? { type: 'break', title: it.title, minutes: it.minutes }
          : { song: it.song || null, title: it.title, key: it.key, capo: it.capo === '' ? undefined : it.capo,
              duration: it.duration, notes: it.notes, page: it.page,
              n: Number.isInteger(it.n) ? it.n : undefined, off: it.off ? true : undefined }),
      };
    },
    async villSavePack() {
      const p = this.vill.pack;
      if (!p || !p.title.trim()) { alert('Ponle un título al pack'); return; }
      this.vill.packSaving = true;
      try {
        // El nombre del fichero no cambia aunque cambie el título: solo un pack
        // nuevo lo saca del título (sin pisar ninguno que ya exista).
        let slug = this.vill.packSlug;
        if (!slug) {
          const base = slugifyTag(p.title) || 'pack';
          slug = base;
          for (let n = 2; this.vill.packs.some(x => x.slug === slug); n++) slug = `${base}-${n}`;
        }
        const body = this.villPackPayload();
        const r = await fetch('/api/packs/' + encodeURIComponent(slug), {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.vill.packDirty = false;
        const keep = { edition: this.vill.cmpEdition, over: this.vill.cmpOver };
        const ins = this.vill.packIns, meta = this.vill.metaOpen, ref = this.vill.refSlug;
        await this.villLoadPacks();
        this.villOpenPack(this.vill.packs.find(x => x.slug === j.slug) || j.pack);
        this.villCmpLoad(keep);
        this.vill.packIns = ins;
        this.vill.metaOpen = meta;
        if (this.vill.packs.some(x => x.slug === ref && x.slug !== this.vill.packSlug)) this.vill.refSlug = ref;
        this.loadGitStatus && this.loadGitStatus(true);
      } catch (e) {
        alert('No se pudo guardar: ' + e.message);
      } finally {
        this.vill.packSaving = false;
      }
    },
    async villDeletePack() {
      if (!this.vill.packSlug) { this.vill.pack = null; this.vill.packDirty = false; return; }
      if (!confirm(`¿Borrar el pack «${this.vill.pack.title}»? (Queda en el historial de git)`)) return;
      await fetch('/api/packs/' + encodeURIComponent(this.vill.packSlug), { method: 'DELETE' });
      this.vill.pack = null;
      this.vill.packSlug = null;
      this.vill.packDirty = false;
      await this.villLoadPacks();
      this.loadGitStatus && this.loadGitStatus(true);
    },
    async villExport(format) {
      if (!this.vill.packSlug || this.vill.packDirty) { alert('Guarda primero el pack.'); return; }
      const r = await fetch(`/api/packs/${encodeURIComponent(this.vill.packSlug)}/export?format=${format}`);
      const j = await r.json();
      if (format === 'md') {
        const blob = new Blob([j.text], { type: 'text/markdown' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = j.filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        return;
      }
      try {
        await navigator.clipboard.writeText(j.text);
        alert('Copiado. Pégalo en WhatsApp:\n\n' + j.text.slice(0, 400) + (j.text.length > 400 ? '…' : ''));
      } catch (e) {
        prompt('Copia el texto:', j.text);
      }
    },
    villEsc(s) {
      return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    },
    // Hoja para imprimir: la lista con la hora a la que empieza cada una.
    villPrintList() {
      const p = this.vill.pack;
      if (!p) return;
      const starts = this.villPackTimeline();
      const rows = p.items.map((it, i) => it.type === 'break'
        ? `<tr class="br"><td></td><td>${villClock(starts[i])}</td><td colspan="4">⏸ ${this.villEsc(it.title)} (${it.minutes || 0}′)</td></tr>`
        : `<tr><td>${this.villSongNumber(p.items, i)}</td><td>${villClock(starts[i])}</td>
             <td><b>${this.villEsc(it.title || it.songTitle)}</b></td>
             <td>${this.villEsc(it.key || it.songKey || '')}${(it.capo ?? it.songCapo) ? ' · C/' + (it.capo ?? it.songCapo) : ''}</td>
             <td>${this.villEsc(it.notes || '')}</td><td>${this.villEsc(it.page || '')}</td></tr>`).join('');
      const w = window.open('', '_blank');
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${this.villEsc(p.title)}</title>
        <style>body{font:14px system-ui,sans-serif;margin:24px}h1{margin:0}p{color:#555;margin:4px 0 16px}
        table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left}
        th{font-size:12px;color:#666}tr.br td{color:#777;font-style:italic;background:#f6f6f6}</style></head><body>
        <h1>🎄 ${this.villEsc(p.title)}</h1>
        <p>${this.villEsc([p.event, p.date].filter(Boolean).join(' · '))} — ⏱ ${this.villPackEstimated() ? '≈ ' : ''}${villClock(this.villPackTotal())} (objetivo ${p.targetMinutes}′)</p>
        <table><tr><th>#</th><th>Empieza</th><th>Canción</th><th>Tono</th><th>Notas</th><th>Pág.</th></tr>${rows}</table>
        ${p.notes ? `<p>${this.villEsc(p.notes)}</p>` : ''}
        <script>setTimeout(() => print(), 300)<\/script></body></html>`);
      w.document.close();
    },
    // 🖨 La hoja del listado general, como la del Drive: dos columnas por página
    // (N. · Canción · Tono · Pág · Cosas), cabecera negra, el número en gris
    // oscuro y las desactivadas en gris claro.
    villPrintSheet() {
      const p = this.vill.pack;
      if (!p) return;
      const e = (x) => this.villEsc(x);
      const rows = p.items.filter(it => it.type !== 'break').map(it => ({
        n: this.villItemNumber(it), title: it.title || it.songTitle || '',
        tone: villToneEs(it.key || it.songKey, it.capo ?? it.songCapo), page: it.page || '',
        notes: it.notes || '', off: !!it.off }));
      const table = (list) => `<table><colgroup><col class="cn"><col><col class="ct"><col class="cp"><col class="cc"></colgroup>
        <thead><tr><th>N.</th><th>Canción</th><th>Tono</th><th>Pág</th><th>Cosas</th></tr></thead><tbody>${
        list.map(r => `<tr class="${r.off ? 'off' : ''}"><td class="n">${r.n ?? ''}</td>
          <td class="t${r.title.length > 22 ? ' long' : ''}">${e(r.title)}</td>
          <td class="${r.tone.length > 8 ? 'long' : ''}">${e(r.tone)}</td><td>${e(r.page)}</td>
          <td class="c${r.notes.length > 6 ? ' long' : ''}">${e(r.notes)}</td></tr>`).join('')}</tbody></table>`;
      const PER = 50;
      const pages = [];
      for (let i = 0; i < rows.length; i += PER) {
        const chunk = rows.slice(i, i + PER), half = Math.ceil(chunk.length / 2);
        pages.push(`<div class="cols">${table(chunk.slice(0, half))}${table(chunk.slice(half))}</div>`);
      }
      const ev = p.eventTitle || (p.event || '').replace(/\s+\d{4}.*$/, '') || 'Villancicos Solidarios';
      const sub = [p.year, p.place].filter(Boolean).join(' · ');
      const hasAB = rows.some(r => /^[AB]\d/.test(r.page));
      const month = new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
      const off = rows.filter(r => r.off).length;
      const w = window.open('', '_blank');
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Listado · ${e(ev)} ${e(p.year || '')}</title>
        <style>
        @page { size: A4; margin: 11mm 10mm; }
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
        body { font-family: "Helvetica Neue", Arial, sans-serif; color: #111; margin: 0; padding: 14px; }
        .page { page-break-after: always; }
        .page:last-child { page-break-after: auto; }
        header { display: flex; justify-content: space-between; align-items: flex-end; margin: 0 0 14px; }
        h1 { font-weight: 300; font-size: 27px; line-height: 1.12; margin: 0; letter-spacing: .2px; }
        h1 span { display: block; color: #555; }
        .meta { text-align: right; font-size: 13px; color: #555; }
        .cols { display: flex; gap: 18px; align-items: flex-start; }
        table { border-collapse: collapse; width: 50%; table-layout: fixed; font-size: 13px; }
        col.cn { width: 34px; } col.ct { width: 66px; } col.cp { width: 40px; } col.cc { width: 58px; }
        th { background: #000; color: #fff; font-weight: 600; padding: 8px 2px; font-size: 13.5px; }
        td { border: 1px solid #222; height: 31px; padding: 0 3px; text-align: center; vertical-align: middle;
             overflow: hidden; }
        td.n { background: #434343; color: #fff; font-weight: 700; }
        td.long { font-size: 10.5px; }
        td.c { font-size: 12px; }
        tr.off td:not(.n) { color: #d4d4d4; }
        footer { display: flex; justify-content: space-between; margin-top: 12px; font-size: 13px; }
        footer .v { color: #555; }
        </style></head><body>
        ${pages.map((pg, i) => `<div class="page">${i === 0 ? `<header><h1>Listado de Canciones<span>${e(ev)}</span></h1>
          <div class="meta">${e(sub)}${off ? `<br><span style="color:#aaa">En gris: ${off} que este año no se cantan</span>` : ''}</div></header>` : ''}
          ${pg}
          ${i === pages.length - 1 ? `<footer><span>${hasAB ? '<b>Leyenda:</b> A&lt;X&gt; = Cantoral Clásico - Parte 1 &nbsp;|&nbsp; B&lt;X&gt; = Cantoral “Nuevo” a 2 columnas' : ''}</span>
            <span class="v">Versión ${e(month.charAt(0).toUpperCase() + month.slice(1))}</span></footer>` : ''}</div>`).join('')}
        <script>setTimeout(() => print(), 400)<\/script></body></html>`);
      w.document.close();
    },
    // El cancionero del pack: cada canción con acordes, en el tono del pack y
    // pintada con la hoja de la app. Una por página.
    async villPrintSongbook() {
      if (!this.vill.packSlug || this.vill.packDirty) { alert('Guarda primero el pack.'); return; }
      if (!this.appPreviewOn()) { alert('Falta static/mcm-sheet.js (la hoja de la app).'); return; }
      const r = await fetch(`/api/packs/${encodeURIComponent(this.vill.packSlug)}/songs`);
      const p = await r.json();
      let head = '', bodyClass = '';
      const pages = [];
      for (const it of p.items) {
        if (it.type === 'break' || !it.content) continue;
        let cho = it.content;
        const from = it.songKey, to = it.key;
        if (to && from && normalizeKey(to) !== normalizeKey(from)) {
          try { cho = transposeChoToKey(cho, from, to); } catch (e) { /* se queda en su tono */ }
          cho = cho.replace(/^\s*\{\s*key\s*:[^}]*\}/im, `{key: ${to}}`);
        }
        if (it.capo !== undefined && it.capo !== null && it.capo !== '') {
          cho = /\{\s*capo\s*:/i.test(cho) ? cho.replace(/\{\s*capo\s*:[^}]*\}/i, `{capo: ${it.capo}}`)
                                          : cho.replace(/(\{\s*title\s*:[^}]*\})/i, `$1\n{capo: ${it.capo}}`);
        }
        // DOMParser y no expresiones regulares: el CSS de la hoja lleva «<body>»
        // dentro de un comentario.
        const doc = new DOMParser().parseFromString(this.appPreviewHtml(cho), 'text/html');
        doc.querySelectorAll('script').forEach(el => el.remove());
        if (!head) { head = doc.head.innerHTML; bodyClass = doc.body.className; }
        const body = doc.body.innerHTML;
        pages.push(`<div class="pk-page">${it.notes ? `<div class="pk-note">${this.villEsc(it.notes)}</div>` : ''}${body}</div>`);
      }
      if (!pages.length) { alert('Ninguna canción del pack está todavía en el cantoral.'); return; }
      const w = window.open('', '_blank');
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${this.villEsc(p.title)}</title>${head}
        <style>.pk-page{page-break-after:always}.pk-note{float:right;font-size:13px;color:#888}
        @media print{body{padding:0 8px}}</style></head><body class="${this.villEsc(bodyClass)}">
        <h1 style="text-align:center">🎄 ${this.villEsc(p.title)}</h1>${pages.join('')}
        <script>setTimeout(() => print(), 600)<\/script></body></html>`);
      w.document.close();
    },
  };
}
