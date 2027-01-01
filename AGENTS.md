# Repository Guidelines

## Lo esencial: el Cantoral Admin
- **El Cantoral Admin (`scripts/admin/`, lanzado con `lanzadores/C. Admin Cantoral - MAC.command` / `- WINDOWS.bat`) es lo principal de este repo**, junto con guardar las canciones. Cualquier cosa que se pida (importar canciones, una fuente nueva, un campo, un arreglo) tiene que **funcionar desde el admin**: un script suelto o un archivo dejado «por ahí» no cuenta como hecho. Si algo solo se puede usar desde la terminal, está a medias.
- Cantorales **escaneados** (PDF/fotos sin texto): se leen con IA en lote en el servidor del admin, con su clave de la API, y quedan en borrador. Receta reutilizable para el próximo (índice a mano, `read_2008_batch(category_key, source, file_label)`, lo aprendido y lo pendiente): `docs/IMPORTAR_CANTORAL_ESCANEADO.md`.
- **Editor nuevo** (`editor/`, ver su README): la web que sustituye a la interfaz del gestor. Usa el mismo servidor y se sirve en `/nuevo/`; la vieja sigue en `/` hasta que se retire. Qué función está dónde: `docs/FUNCIONES_EDITOR.md`. Lo nuevo de interfaz se hace en `editor/`; tras cambiarlo, `npm run nas` y el resultado va en el commit. La forma de `songs/data` y de `/api/catalogo` la leen las apps: se puede añadir, no quitar ni cambiar (`docs/BASE_DE_DATOS.md`).
- **Skills de diseño** (Emil Kowalski, para `editor/`): cuáles hay, cuándo usar cada una y cómo se actualizan, en [`.claude/skills/README.md`](.claude/skills/README.md). Asesoran: si chocan con las normas del editor (`editor/README.md`), mandan las del editor.
- **Quién entra**: `scripts/admin/acceso.py` (sesiones, roles, invitaciones, Google). `scripts/admin/.usuarios.json` y `.admin-settings.json` llevan huellas y claves: nunca van a git.
- Words sueltos con canciones del cantoral normal: se dejan en `fuentes/word/` y salen en el admin, en «📥 Importar del cantoral» (`scripts/docx_extra.py`; tests: `python scripts/test_docx_extra.py`).

## Project Structure & Module Organization
- `editor/`: the new web editor (React + TypeScript). Its build is committed in `scripts/admin/static/nuevo/`.
- `scripts/`: Python utilities to process songs, and the server in `scripts/admin/`. Key scripts: `crear_songs_json.py`, `tab2chordpro.py`, `sincronizaCambiosDeFirebase.py`.
- `songs/`: Source ChordPro files grouped by category folders (e.g., `A. Entrada/`). Also contains `indice.json` and versioned JSON outputs `songs-v<major>[.<minor>].json`.
- `fuentes/`: originals songs are imported from (Words, PDF, LaTeX, villancicos). See its README.
- `packs/`, `peticiones/`: setlists and song requests.
- `lanzadores/`: double-click launchers. `archivo/`: old things no program uses.
- `songs-backup-edits/`: backups the old admin leaves on the server. Not in git.
- `.github/`: CI or workflow configs (if used).
- Root files: `README.md`, `LICENSE`, `.env` (Firebase credentials), and a local `.venv/` for Python deps.

## Build, Test, and Development Commands
- Create virtualenv: `python3 -m venv .venv && source .venv/bin/activate`.
- Install deps: `pip install -r scripts/requirements.txt`.
- Generate songs JSON: `python scripts/crear_songs_json.py` (reads `songs/indice.json`, scans `songs/*/*.cho`, writes next `songs-vX[.Y].json`, and prints a tag report flagging tags not declared in `songs/tags.json`).
- Convert tabs → ChordPro: `python scripts/tab2chordpro.py <input.txt> > <output.cho>`.
- Admin preview = the app's own renderer: `scripts/admin/static/mcm-sheet.js` is GENERATED, since 2026-12-10 from the `mcmcantoral` repo (MCM Cantoral, the app the choir uses for the Villancicos: `npm run build:sheet-bundle` at its root, writes here when both repos are siblings). Its sheet is MCM App's plus the Cantoral's improvements (paged music-stand layout, ABC scores…): generating it from `mcmapp` (`cd mcm-app && npm run build:sheet-bundle`) would drop them. Regenerate and commit it when the app's song sheet changes; never edit it by hand. See `scripts/admin/README.md` («👁 Preview»).
- Review songs for app readability: `python scripts/revisar_cho.py [--todas|--md] [file.cho]` (read-only report: long lines, review markers, missing `{soc}`, `ESTRIBILLO` placeholders, manual numbering… Rules in `docs/CAMPOS_CANCIONES.md` §4.6). Tests: `python scripts/test_revisar_cho.py`.
- Auto-fix the mechanical part: `python scripts/arreglar_cho.py [--dry-run] [file.cho]` (`ESTRIBILLO` → `{chorus}`, drops manual verse numbers, intro comments with Spanish chords → real chord lines, joins PDF-wrapped stanzas, splits lines >70 chars by phrase). Idempotent; never changes words or chords. Tests: `python scripts/test_arreglar_cho.py`.
- Villancicos Solidarios (Navidad): `python scripts/villancicos_docx.py list|show N` converts the villancicos Word (`fuentes/villancicos/`; centred lyrics vs left-aligned chord lines measured in px with `scripts/fonts/`). Packs (playlists) live in `packs/*.json` and are grouped Event → Edition (year) → Repertorios (optional fields `eventId/eventTitle/year/place/choir/order/start`; `event` text is composed from `eventTitle`+`year`+`place`; catalog of events in `packs/eventos.json`, which is NOT a pack; see `docs/VILLANCICOS_SOLIDARIOS.md` §3.1): `python scripts/packs.py list|export|publish|importar-listado|importar-playlist` (`importar-playlist <código>` = 📥 Desde playlist in 🎼 Packs: a shared app playlist, Firebase `playlistShares/<code>`, becomes a pack) (CI publishes them to Firebase `songs/packs` on push to main: `.github/workflows/publicar-packs.yml`). New villancicos (✨ Añadir villancico in the 🎄 view: paste/link/photo/PDF/blank, Navidad preset) always take the END number (`villancicos_api.end_number`: max used or reserved by the Word/2008 + 1), not the first gap. Number 0 = special songs (himno + Feliz Navidad, several allowed). Renumber one song: `POST /api/song/renumber` (`number` 0..999 or `"end"`, `swap` to exchange; the 🎄 Nº column and 🔀 Reordenar's number box use it/its rules); `villancicos_api.misplaced` flags songs sitting on a number reserved for a 2008/Word song. Tests: `python scripts/admin/test_villancicos_api.py`. Cantoral de 2008 (PDF escaneado, 📕 in 📄 Importar): ✨ Leer con IA one song, or **✨ en lote** (mark several → the server reads them page by page with the admin's API key and creates them as TO DO drafts: `villancicos_api.read_2008_batch`, `/api/villancicos/pdf/bulk`; CLI `python scripts/admin/lote_2008.py 7 10 11`). Tests: `python scripts/test_villancicos_docx.py`, `python scripts/test_packs.py`. Guide: `docs/VILLANCICOS_SOLIDARIOS.md`; app-side prompt: `docs/PROMPT_APP_NAVIDAD.md`.
- Subcategories / cross-listing / duration: `{x_mcm_subcategoria:}`, `{x_mcm_tambien_en: cat/sub}`, `{duration: m:ss}` (catalog in `songs/indice.json` → `subcategories`; see `docs/CAMPOS_CANCIONES.md` §5). Lyrics markup `<i>/<u>/<b>` is kept in `.cho` but stripped from the JSON while `chordpro.APP_MARKUP` is False.
- Sync Firebase (receive/push changes): `python scripts/sincronizaCambiosDeFirebase.py` or `python scripts/update_firebase.py` as needed.
- macOS/Windows helpers: double-click the `*.command` or `*.bat` wrappers in `lanzadores/`.

## Coding Style & Naming Conventions
- Language: Python 3.11+ preferred; UTF-8 source and file I/O.
- Indentation: 4 spaces; keep functions small and single-purpose.
- File naming: snake_case for Python (`crear_songs_json.py`), kebab/space names only for user launchers.
- ChordPro files: numeric prefix when available (e.g., `01 Titulo.cho`). Metadata via `{title:}`, `{artist:}`, `{composer:}`, `{key:}`, `{capo:}`.
- ChordPro directives: prefer official ones; custom data goes in `{meta: name value}` and cantoral-only marks take the `x_mcm_` prefix. `{arr:}` stays as is. Old Spanish directives are still read. `python scripts/directivas_oficiales.py` converts files. See the table in `docs/CAMPOS_CANCIONES.md`.
- Song tags: `{tag: a}` `{tag: b}` in the header (one per line, free-form, slugified). Optional catalog in `songs/tags.json`; published to Firebase `songs/tags`. See `docs/CAMPOS_CANCIONES.md` §6 and the admin's 🏷 tab.
- Formatting/linting: run `ruff` and `black` if installed; otherwise keep PEP 8 style.

## Testing Guidelines
- Smoke-test generators: run `python scripts/crear_songs_json.py`; ensure a new `songs-v*.json` is created and valid JSON.
- Validate parsing: open random entries to confirm `title`, `author`, `key`, and `capo` populated.
- Shared ChordPro/sync logic has tests: `python scripts/test_sync.py` (no deps needed; also works under pytest). Extend it when touching `scripts/chordpro.py`.
- The admin song importer has tests: `python scripts/admin/test_song_import.py` (real songs in `scripts/admin/fixtures_import/`) and `python scripts/admin/test_ai_review.py` (fake client, no API calls). Extend them when touching `song_import.py` / `ai_review.py`.
- Photo/PDF reading and link import («✨ Añadir canción»): `python scripts/admin/test_song_reader.py` (fake client; a real cantoral page in `scripts/admin/fixtures_read/` with the JSON Claude should return) and `python scripts/admin/test_web_import.py` (no network). Extend them when touching `song_reader.py` / `web_import.py`. Don't put copyrighted lyrics in fixtures beyond what the repo already has: use traditional songs or invented lines.
- The app's song editor talks to the admin through `/api/app/*` (Firebase ID token instead of the admin's session; see `scripts/admin/README.md` «📱 API para la app»): `python scripts/admin/test_app_api.py` (Flask test client, fake token verifier and fake git; no network). Saving goes through `apply_edition` in `sincronizaCambiosDeFirebase.py`, shared with the Firebase sync (`python scripts/test_sync.py`): keep both paths on that one function.
- Building a pack (🎄 → 🎼 Packs: setlist left coloured by subcategory, whole Navidad repertoire right with how many times each song was sung in the compared packs — same edition minus rehearsals by default; `rehearsal` field, admin-only, not published; the edition's general list is a pack with `listado: true` (shown apart as «📋 Listado y hoja», not as a pack) whose gray songs are items with `off: true`, not published, folded at the end of the builder; they are marked with 🚫 in 🎄 Canciones via `POST /api/packs/song-off` / `packs.set_song_off`; 🖨 Hoja prints it like the Drive sheet). «📦 Subir» refuses files with git conflict markers (`_conflicted_files`, tested in `test_app_api.py`): `node scripts/admin/test_pack_builder.js`. Guide: `docs/VILLANCICOS_SOLIDARIOS.md` §3.
- Catalog sort (📋, `static/catalogo_orden.js`: by category, number, title or author): `node scripts/admin/test_catalogo_orden.js`.
- Partituras ABC (🎼 tab of the song editor, `static/partituras.js`; `chordpro.APP_ABC`/`content_markup`): `node scripts/admin/test_partituras.js` and `python scripts/test_sync.py`. Tone review (is each score in the chords' key, written at concert pitch? `K:` signature vs the lyrics' chords, then its notes before proposing a transposition): `scripts/tonos_abc.py` (CLI report + `/api/abc/tonos`, the 🎼 card on the dashboard; `python scripts/test_tonos_abc.py`), `abcToneCheck` in `static/partituras.js` (badge + «Arreglar» + −½/+½ tono per score) and `utils/abcToneCheck.ts` in `mcmcantoral`: three ports with the same test cases, change them together. MusicXML → ABC import (📥 in that tab, `musicxml_import.py`, `/api/abc/musicxml`): `python scripts/admin/test_musicxml_import.py`.
- Optional: add minimal unit tests under `scripts/` with `pytest` if present; name tests `test_*.py`.

## Commit & Pull Request Guidelines
- Commits: imperative mood, concise scope (e.g., `feat: generate songs JSON v3.1`). Group logical changes.
- PRs: include purpose, summary of changes, sample command output, and before/after examples. Link related issues.
- Screenshots: add when UI-facing artifacts change (e.g., JSON structure previews).

## Security & Configuration Tips
- Do not commit real credentials. `.env` and `acceso-firebase.json` should remain local or use redacted samples.
- Review diffs of generated `songs-v*.json` before pushing; these can be large.
