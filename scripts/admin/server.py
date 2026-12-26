#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Admin local del Cantoral MCM.

Servidor Flask que lee directamente el filesystem (no DB):
  - /songs/<categoría>/*.cho   → canciones del repo
  - /songs/indice.json         → orden y títulos amigables
  - Cantoral Castellón v2.0.4.docx → fuente para importar

Endpoints (ver /api/health para listado):
  GET  /api/catalog                 → estado completo (categorías, canciones, status)
  GET  /api/song?path=...           → contenido + metadata de un .cho
  PUT  /api/song?path=...           → guarda contenido (body JSON: {content})
  DELETE /api/song?path=...         → elimina archivo (con backup)
  GET  /api/docx/list               → 225 canciones del docx con estado vs repo
  GET  /api/docx/preview?id=N       → conversión sin guardar
  POST /api/docx/import             → body: {ids: [N,...]} importa con TO DO
  POST /api/reorder                 → body: {category, order: [filename,...]}
  POST /api/build-json              → ejecuta crear_songs_json.py
  /api/app/*                        → API para el editor de canciones de la app
                                      (token de Firebase en vez de Basic auth;
                                      ver «API para la app» más abajo)
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from flask import Flask, Response, g, jsonify, request, send_from_directory, abort
from werkzeug.exceptions import HTTPException

# Importar el conversor docx como módulo (mismo paquete scripts/)
SCRIPT_DIR = Path(__file__).resolve().parent
SCRIPTS_DIR = SCRIPT_DIR.parent
REPO_DIR = SCRIPTS_DIR.parent
SONGS_DIR = REPO_DIR / "songs"
BACKUP_DIR = REPO_DIR / "songs-backup-edits"
INDICE_JSON = SONGS_DIR / "indice.json"
IGNORED_FILE = SCRIPT_DIR / "import-ignored.json"

# Peticiones de la gente (solicitudes de canciones + reportes de fallitos) que la
# app móvil guarda en Firebase. Se consultan bajo demanda y se persisten en el
# repo para tener histórico y poder hacer commit.
PETICIONES_DIR = REPO_DIR / "peticiones"
PETICIONES_FILE = PETICIONES_DIR / "peticiones.json"

sys.path.insert(0, str(SCRIPTS_DIR))
import docx2chordpro as d2c  # noqa: E402
import docx_extra as dx  # noqa: E402  (Words sueltos de fuentes/word/)
import latex_import as lx  # noqa: E402
import doceacordes_import as da  # noqa: E402
import chordpro as cp  # noqa: E402  (módulo común: parseo campos ↔ directivas)
import song_import as si  # noqa: E402  (canciones sueltas: texto pegado → .cho)
import base  # noqa: E402  (la base de datos, si la hay)
import nube  # noqa: E402  (Firebase)
import ai_review  # noqa: E402  (segunda mirada con Claude: señala, no reescribe)
import musicxml_import as mxi  # noqa: E402  (🎼 MusicXML de MuseScore, Finale… → ABC)
import tonos_abc  # noqa: E402  (🎼 revisión de tono de las partituras)
import song_reader as sr  # noqa: E402  (foto/PDF → canción, leída con Claude)
import web_import as wi  # noqa: E402  (enlace → canción)
import sincronizaCambiosDeFirebase as sync  # noqa: E402  (edición de la app → .cho)

# Marca para canciones pendientes de revisar acordes (TO DO con espacio entre TO y DO)
TODO_COMMENT_LINE = "{x_mcm_revisar: TO DO: PENDIENTE REVISIÓN ACORDES}"
TODO_REGEX = re.compile(r"\bTO\s+DO\b", re.IGNORECASE)

# Marca específica para revisión de acordes
CHORD_REVIEW_COMMENT_LINE = "{x_mcm_revisar: ♩ REVISAR ACORDES}"
CHORD_REVIEW_REGEX = re.compile(r"♩\s*REVISAR\s*ACORDES", re.IGNORECASE)

app = Flask(__name__, static_folder=str(SCRIPT_DIR / "static"), static_url_path="")
# Fotos y PDF de «✨ Añadir canción»: el navegador ya las reduce, pero un PDF
# escaneado o varias fotos juntas pesan. Por encima de esto, 413.
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024 * 1024


def _load_admin_users() -> Dict[str, str]:
    """Usuarios válidos desde CANTORAL_ADMIN_USERS="user1:pass1,user2:pass2".

    Si la variable no está definida, no se exige autenticación (uso local).
    """
    raw = (os.environ.get("CANTORAL_ADMIN_USERS") or "").strip()
    users = {}
    for pair in raw.split(","):
        pair = pair.strip()
        if not pair or ":" not in pair:
            continue
        user, _, pw = pair.partition(":")
        if user and pw:
            users[user] = pw
    return users


_ADMIN_USERS = _load_admin_users()

# Rutas del editor de canciones de la app: no llevan la Basic auth del admin (la
# app no puede guardar una contraseña) sino el ID token de Firebase del usuario.
# Su control de acceso está en «API para la app», más abajo.
APP_API_PREFIX = "/api/app/"


# Quién entra: contraseña, Google o la Basic auth de siempre (ver su docstring).
# Va antes que nada: su puerta tiene que ser la primera en mirar cada petición.
import acceso  # noqa: E402
acceso.register(app, sys.modules[__name__])


@app.errorhandler(HTTPException)
def _json_errors(e):
    """Devuelve los errores de la API como JSON {error: ...} para que el frontend
    pueda mostrar el mensaje (p. ej. número ya ocupado al mover de categoría)."""
    if request.path.startswith("/api/"):
        return jsonify({"error": e.description}), e.code
    return e


# ─────────── Utilidades ─────────── #

def repo_dir() -> Path:
    """Donde está el cantoral con el que trabaja esta petición: el repositorio o,
    si lo guarda la base de datos, la carpeta de `taller.py`."""
    taller = g.get("taller") if g else None
    return taller.raiz if taller else REPO_DIR


def songs_dir() -> Path:
    taller = g.get("taller") if g else None
    return taller.raiz / "songs" if taller else SONGS_DIR


def indice_json() -> Path:
    taller = g.get("taller") if g else None
    return taller.raiz / "songs" / "indice.json" if taller else INDICE_JSON


def safe_relpath(path_str: str) -> Path:
    """Convierte un path relativo del cliente a absoluto, validando que esté bajo /songs."""
    p = (repo_dir() / path_str).resolve()
    try:
        p.relative_to(songs_dir().resolve())
    except ValueError:
        abort(400, "Path fuera de /songs")
    return p


# Parseo delegado al módulo común `chordpro` (única fuente del mapeo
# campos ↔ directivas). El render/sanitización sí es propio del admin (más abajo).
_parse_label_url = cp.parse_label_url
parse_extra_meta = cp.parse_media


def parse_cho_metadata(content: str) -> Dict[str, object]:
    """Extrae metadata básica + flags multimedia de un .cho."""
    def get(key: str) -> str:
        m = re.search(r"\{\s*" + key + r"\s*:\s*(.*?)\s*\}", content, re.IGNORECASE)
        return m.group(1).strip() if m else ""

    capo_raw = get("capo")
    extra = parse_extra_meta(content)
    return {
        "title": get("title"),
        "artist": get("artist") or get("composer") or get("author"),
        "key": get("key"),
        "capo": int(capo_raw) if capo_raw.isdigit() else 0,
        "has_todo": bool(TODO_REGEX.search(content)),
        "has_chord_review": bool(CHORD_REVIEW_REGEX.search(content)),
        "has_video": bool(extra["videoEmbed"]),
        "youtube_count": len(extra["youtubeLinks"]),
        "audio_count": len(extra["audioLinks"]),
        "spotify_count": len(extra["spotifyLinks"]),
        "drive_count": len(extra["driveLinks"]),
        "other_count": len(extra["otherLinks"]),
        "rhythm": extra["rhythm"],
        "album": extra["album"],
        "liturgicalTime": extra["liturgicalTime"],
        "source": extra["source"],
        "videoEmbed": extra["videoEmbed"],
        "youtubeLinks": extra["youtubeLinks"],
        "audioLinks": extra["audioLinks"],
        "spotifyLinks": extra["spotifyLinks"],
        "driveLinks": extra["driveLinks"],
        "otherLinks": extra["otherLinks"],
        "comment": extra["comment"],
        "tags": extra["tags"],
        "subcategory": extra["subcategory"],
        "duration": extra["duration"],
        "alsoIn": extra["alsoIn"],
    }


def number_prefix(filename: str) -> Optional[int]:
    m = re.match(r"(\d+)\.", filename)
    return int(m.group(1)) if m else None


def normalize_title_for_match(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower()
    # Quitar paréntesis y su contenido (suelen ser autor)
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return s.strip()


def title_keys(s: str) -> List[str]:
    """Devuelve varias variantes del título normalizadas para matching difuso."""
    base = normalize_title_for_match(s)
    keys = {base}
    # quitar "c/N" final (info de cejilla en algunos títulos del docx)
    keys.add(re.sub(r"\s+c\s+\d+\s*$", "", base).strip())
    # primera palabra significativa eliminada (para casos como "el senor es...")
    return [k for k in keys if k]


def best_match(target_keys: List[str], index: Dict[str, "object"]) -> Optional["object"]:
    for k in target_keys:
        if k in index:
            return index[k]
    # Substring fallback
    for tk in target_keys:
        if not tk:
            continue
        for ik, v in index.items():
            if tk in ik or ik in tk:
                return v
    return None


def load_indice() -> Dict[str, dict]:
    if indice_json().exists():
        with open(indice_json(), encoding="utf-8") as f:
            return json.load(f)
    return {}


def list_categories() -> List[dict]:
    """Devuelve lista de carpetas-categoría del repo, mezclando con indice.json."""
    indice = load_indice()
    # indice.json key → categoryTitle ("A. Canciones Entrada 🎉")
    by_letter: Dict[str, dict] = {}
    for key, info in indice.items():
        title = info.get("categoryTitle", "")
        m = re.match(r"\s*([A-Z](?:\+\d+)?)\.", title)
        if m:
            by_letter[m.group(1)] = {
                "key": key,
                "title": title,
                "order": info.get("order", 999),
            }
    subcats = cp.load_subcategories(indice)
    folders = []
    for p in sorted(songs_dir().iterdir()):
        if not p.is_dir():
            continue
        m = re.match(r"\s*([A-Z](?:\+\d+)?)\.", p.name)
        if not m:
            continue
        letter = m.group(1)
        info = by_letter.get(letter, {})
        folders.append({
            "letter": letter,
            "folder": p.name,
            "title": info.get("title") or p.name,
            "indice_key": info.get("key"),
            "order": info.get("order", 999),
            "subcategories": subcats.get(info.get("key"), {}),
        })
    folders.sort(key=lambda x: (x["order"], x["letter"]))
    return folders


def list_repo_songs(category_letter: Optional[str] = None) -> List[dict]:
    """Devuelve todas las canciones .cho del repo con metadata."""
    out: List[dict] = []
    for cat in list_categories():
        if category_letter and cat["letter"] != category_letter:
            continue
        folder = songs_dir() / cat["folder"]
        for cho in sorted(folder.glob("*.cho")):
            try:
                content = cho.read_text(encoding="utf-8")
            except Exception as e:
                content = ""
                meta_err = str(e)
            else:
                meta_err = None
            meta = parse_cho_metadata(content) if content else {}
            out.append({
                "path": str(cho.relative_to(repo_dir())),
                "filename": cho.name,
                "number": number_prefix(cho.name),
                "category_letter": cat["letter"],
                "category_folder": cat["folder"],
                "category_title": cat["title"],
                "title": meta.get("title", cho.stem),
                "artist": meta.get("artist", ""),
                "key": meta.get("key", ""),
                "capo": meta.get("capo", 0),
                "has_todo": meta.get("has_todo", False),
                "has_chord_review": meta.get("has_chord_review", False),
                "has_video": meta.get("has_video", False),
                "youtube_count": meta.get("youtube_count", 0),
                "audio_count": meta.get("audio_count", 0),
                "spotify_count": meta.get("spotify_count", 0),
                "drive_count": meta.get("drive_count", 0),
                "other_count": meta.get("other_count", 0),
                "rhythm": meta.get("rhythm", ""),
                "album": meta.get("album", ""),
                "tags": meta.get("tags", []),
                "subcategory": meta.get("subcategory", ""),
                "duration": meta.get("duration", ""),
                "alsoIn": meta.get("alsoIn", []),
                "error": meta_err,
            })
    return out


# ─────────── LaTeX (input/*.tex) ─────────── #

_latex_cache: Dict[str, object] = {"items": None, "snapshot": None}


def _latex_snapshot() -> str:
    """Devuelve una "huella" de los .tex (paths + mtimes) para invalidar cache."""
    if not lx.INPUT_DIR.exists():
        return ""
    parts: List[str] = []
    for cat in sorted(lx.INPUT_DIR.iterdir()):
        if not cat.is_dir() or cat.name == "processed":
            continue
        for tex in sorted(cat.glob("*.tex")):
            parts.append(f"{tex.name}:{int(tex.stat().st_mtime)}:{tex.stat().st_size}")
    return "|".join(parts)


def load_latex_items(force: bool = False) -> List[dict]:
    snap = _latex_snapshot()
    if not force and _latex_cache["items"] is not None and _latex_cache["snapshot"] == snap:
        return _latex_cache["items"]  # type: ignore
    items = lx.scan_latex_files(include_parsed=False)
    _latex_cache["items"] = items
    _latex_cache["snapshot"] = snap
    return items


def find_repo_match(title: str, repo_index: Dict[str, dict]) -> Optional[dict]:
    return best_match(title_keys(title), repo_index)


def build_repo_title_index(repo_songs: List[dict]) -> Dict[str, dict]:
    idx: Dict[str, dict] = {}
    for r in repo_songs:
        for k in title_keys(r["title"]):
            if k:
                idx.setdefault(k, r)
    return idx


# ─────────── Cantoral docx ─────────── #

_docx_cache: Dict[str, object] = {"songs": None, "mtime": 0}


def _docx_snapshot() -> str:
    """Huella (nombre + mtime + tamaño) del Word del cantoral y de los Words
    sueltos de fuentes/word/: si cambia cualquiera, se recarga."""
    parts = []
    for p in [d2c.find_docx(), *dx.list_extra_docx()]:
        st = p.stat()
        parts.append(f"{p.name}:{st.st_mtime}:{st.st_size}")
    return "|".join(parts)


def load_docx_songs(force: bool = False) -> List[dict]:
    """Lee y cachea las canciones del cantoral. Si algún Word cambia, recarga.

    Son las del Word grande del cantoral y, detrás, las de los Words sueltos de
    `fuentes/word/` (canciones del cantoral normal que llegan aparte). Las
    sueltas no traen sección (`section_letter` None): la categoría se elige al
    importar. Las del Word grande van primero para que sus ids no cambien.
    """
    docx_path = d2c.find_docx()
    mtime = _docx_snapshot()
    if not force and _docx_cache["songs"] is not None and _docx_cache["mtime"] == mtime:
        return _docx_cache["songs"]  # type: ignore
    paras = d2c.load_paragraphs(docx_path)
    raw_songs = d2c.split_into_songs(paras)
    raw_songs = raw_songs + dx.load_all()
    indexed = []
    # Contador por sección para asignar position_in_section (1-based) — usado
    # como sugerencia de número de archivo al importar.
    pos_by_section: Dict[str, int] = {}
    for i, s in enumerate(raw_songs):
        letter = d2c.section_letter(s["section"])
        pos_by_section[letter or ""] = pos_by_section.get(letter or "", 0) + 1
        indexed.append({
            "id": i,
            "title_raw": s["title_raw"],
            "section": s["section"],
            "section_letter": letter,
            "position_in_section": pos_by_section[letter or ""] if letter else None,
            # Word suelto del que viene (None = el Word grande del cantoral)
            "source": s.get("source"),
            "_song": s,
        })
    _docx_cache["songs"] = indexed
    _docx_cache["mtime"] = mtime
    _docx_conv_cache.clear()
    return indexed


# convert_song() es caro (~7 ms por canción, 225 canciones ≈ 1,6 s). El
# resultado sólo depende del docx, así que lo cacheamos por id de canción y lo
# invalidamos cuando load_docx_songs() detecta que el .docx cambió.
_docx_conv_cache: Dict[int, dict] = {}


def convert_docx_song(s: dict) -> dict:
    """convert_song() memoizado por id de canción del docx."""
    sid = s["id"]
    conv = _docx_conv_cache.get(sid)
    if conv is None:
        if s.get("source"):
            conv = dx.convert_song(s["_song"])
        else:
            conv = d2c.convert_song(s["_song"])
        _docx_conv_cache[sid] = conv
    return conv


def first_free_number(folder: Path, start: int = 1) -> int:
    """Devuelve el primer número de slot libre en la carpeta (busca huecos)."""
    used = set()
    if folder.exists():
        for f in folder.iterdir():
            m = re.match(r"(\d+)\.", f.name)
            if m:
                try:
                    used.add(int(m.group(1)))
                except ValueError:
                    pass
    n = start
    while n in used:
        n += 1
    return n


def used_numbers(folder: Path) -> Dict[int, str]:
    """{número: nombre de archivo} de los slots ocupados de una carpeta."""
    out: Dict[int, str] = {}
    if folder.exists():
        for f in sorted(folder.iterdir()):
            m = re.match(r"(\d+)\.", f.name)
            if m:
                try:
                    out.setdefault(int(m.group(1)), f.name)
                except ValueError:
                    pass
    return out


def preferred_number(folder: Path, hint: Optional[int] = None,
                     reserved: Optional[set] = None) -> int:
    """Si el número 'hint' está libre, lo usa. Si no, primer hueco libre desde 1.

    `reserved` son números que están libres en disco pero "apalabrados" por
    canciones del docx que aún no se han importado. Se saltan al buscar hueco
    para que una canción nueva no le robe el sitio a una del cantoral, pero NO
    bloquean un `hint` explícito (ahí el hint suele ser justo esa canción del
    docx reclamando su número).
    """
    used = used_numbers(folder)
    if isinstance(hint, int) and hint > 0 and hint not in used:
        return hint
    n = 1
    while n in used or (reserved and n in reserved):
        n += 1
    return n


def docx_pending_by_section() -> Dict[str, Dict[int, str]]:
    """{letra: {posición: título}} de canciones del docx que aún NO están en repo.

    Sirve para reservar su número: si quedan 20 canciones por integrar de una
    categoría, una canción nueva no debería colarse en el hueco de ninguna.
    """
    docx_songs = load_docx_songs()
    repo_songs = list_repo_songs()
    convs: Dict[int, dict] = {}
    docx_index: Dict[str, dict] = {}
    for s in docx_songs:
        if s.get("source"):
            continue  # Words sueltos: sin sección, no reservan números
        conv = convert_docx_song(s)
        convs[s["id"]] = conv
        for k in title_keys(conv["title"]):
            docx_index.setdefault(k, {"id": s["id"]})
    matched = set()
    for r in repo_songs:
        m = best_match(title_keys(r["title"]), docx_index)
        if m:
            matched.add(m["id"])
    ignored = load_ignored()
    out: Dict[str, Dict[int, str]] = {}
    for s in docx_songs:
        if s.get("source") or s["id"] in matched or s["title_raw"] in ignored:
            continue
        letter = s.get("section_letter") or ""
        pos = s.get("position_in_section")
        if not letter or not isinstance(pos, int) or pos <= 0:
            continue
        out.setdefault(letter, {})[pos] = convs[s["id"]]["title"]
    return out


def reserved_numbers_for(letter: str) -> Dict[int, str]:
    """Números apalabrados por el docx en esa categoría (sólo los que están libres)."""
    cat = next((c for c in list_categories() if c["letter"] == letter), None)
    if not cat:
        return {}
    pending = docx_pending_by_section().get(letter, {})
    used = used_numbers(songs_dir() / cat["folder"])
    return {n: t for n, t in pending.items() if n not in used}


def docx_song_to_dict(s: dict, conv: dict, include_body: bool = False) -> dict:
    out = {
        "id": s["id"],
        "title_raw": s["title_raw"],
        "title": conv["title"],
        "section": s["section"],
        "section_letter": s["section_letter"],
        "position_in_section": s.get("position_in_section"),
        "key": conv.get("key"),
        "capo": conv.get("capo"),
        "warnings": conv.get("warnings", []),
        "slug": conv.get("slug"),
        "artist": conv.get("artist"),
        "source": s.get("source"),
    }
    if include_body:
        out["content"] = render_cho_with_todo(conv)
    return out


# Notas españolas que el cantoral DOCX a veces dejó en MAYÚSCULAS porque
# se confundieron con acordes. Si aparecen como palabra suelta dentro de la
# letra (NO dentro de [acordes]), las pasamos a minúsculas.
_NOTE_WORDS_RE = re.compile(r"\b(DO|RE|MI|FA|SOL|LA|SI)\b")


def _downcase_note_words_in_lyrics(body: str) -> str:
    """Para cada línea, baja a minúsculas las palabras DO/RE/MI/FA/SOL/LA/SI
    SOLO en el texto fuera de los corchetes [acorde]. Si la línea entera
    está en MAYÚSCULAS (estilo estribillo), no la toca."""
    out = []
    for ln in body.split("\n"):
        # Extraer solo la parte de letra (fuera de corchetes) para decidir
        lyric_only = re.sub(r"\[[^\]]*\]", "", ln)
        # Letras (sin números/símbolos)
        letters = [ch for ch in lyric_only if ch.isalpha()]
        if not letters:
            out.append(ln)
            continue
        # Si TODO el texto de letra es mayúsculas → no tocar (es estilo intencional)
        if all(ch == ch.upper() for ch in letters):
            out.append(ln)
            continue
        # Reemplazar palabras-nota solo en el texto fuera de [...]
        parts = re.split(r"(\[[^\]]*\])", ln)
        for i, p in enumerate(parts):
            if p.startswith("["):
                continue
            parts[i] = _NOTE_WORDS_RE.sub(lambda m: m.group(1).lower(), p)
        out.append("".join(parts))
    return "\n".join(out)


def render_cho_with_todo(conv: dict) -> str:
    """Render del .cho con la línea TO DO al principio."""
    header_lines = [TODO_COMMENT_LINE, f"{{title: {conv['title']}}}"]
    if conv.get("artist"):
        header_lines.append(f"{{artist: {conv['artist']}}}")
    if conv.get("key"):
        header_lines.append(f"{{key: {conv['key']}}}")
    if conv.get("capo"):
        header_lines.append(f"{{capo: {conv['capo']}}}")
    body = _downcase_note_words_in_lyrics(conv["body"])
    return "\n".join(header_lines) + "\n\n" + body + "\n"


# ─────────── Ignorados (nunca importar) ─────────── #

def load_ignored() -> dict:
    """Devuelve {title_raw: {title, section, archived_at}} de las canciones archivadas."""
    if not IGNORED_FILE.exists():
        return {}
    try:
        return json.loads(IGNORED_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_ignored(ignored: dict) -> None:
    IGNORED_FILE.write_text(
        json.dumps(ignored, ensure_ascii=False, indent=2), encoding="utf-8"
    )


@app.route("/api/docx/ignore", methods=["POST"])
def api_docx_ignore():
    """Archiva una canción del docx (nunca mostrar para importar)."""
    data = request.get_json(silent=True) or {}
    docx_id = data.get("docx_id")
    if docx_id is None:
        abort(400, "Falta docx_id")
    songs = load_docx_songs()
    song = next((s for s in songs if s["id"] == int(docx_id)), None)
    if not song:
        abort(404, "Canción no encontrada en el docx")
    conv = convert_docx_song(song)
    ignored = load_ignored()
    ignored[song["title_raw"]] = {
        "title": conv["title"],
        "section": song["section"],
        "section_letter": song["section_letter"],
        "archived_at": datetime.now().isoformat(timespec="seconds"),
    }
    save_ignored(ignored)
    return jsonify({"ok": True, "title_raw": song["title_raw"]})


@app.route("/api/docx/ignore/<path:title_raw>", methods=["DELETE"])
def api_docx_ignore_delete(title_raw: str):
    """Restaura una canción archivada (vuelve a aparecer en la lista de importar)."""
    ignored = load_ignored()
    if title_raw not in ignored:
        abort(404, "No estaba archivada")
    del ignored[title_raw]
    save_ignored(ignored)
    return jsonify({"ok": True})


@app.route("/api/docx/ignored")
def api_docx_ignored_list():
    ignored = load_ignored()
    items = [{"title_raw": k, **v} for k, v in ignored.items()]
    items.sort(key=lambda x: x.get("section_letter", "") + x.get("title", ""))
    return jsonify({"ignored": items})


# ─────────── Backup ─────────── #


def backup_file(path: Path) -> Path:
    """Copia el .cho a /songs-backup-edits/<timestamp>/<rel_path>."""
    BACKUP_DIR.mkdir(exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d-%H%M%S")
    rel = path.relative_to(SONGS_DIR)
    dest = BACKUP_DIR / ts / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(path, dest)
    return dest


# ─────────── API: Catálogo ─────────── #


def build_catalog_indexes():
    """Índices por título de docx y LaTeX, más las conversiones del docx.

    Se comparten entre /api/catalog y /api/catalog/rows para que el enriquecido
    de una fila sea EXACTAMENTE el mismo por los dos caminos.
    """
    docx_convs: Dict[int, dict] = {}
    docx_index: Dict[str, dict] = {}
    for s in load_docx_songs():
        conv = convert_docx_song(s)
        docx_convs[s["id"]] = conv
        if s.get("source"):
            # Las de Words sueltos no entran en el emparejado difuso con el repo
            # (su «búsqueda por trozo» casaba «A tu modo» con «Tu modo»): se
            # comprueban por título exacto con `in_repo_exact()`.
            continue
        for k in title_keys(conv["title"]):
            docx_index.setdefault(k, {
                "id": s["id"],
                "title": conv["title"],
                "section_letter": s["section_letter"],
            })
    latex_index: Dict[str, dict] = {}
    for lt in load_latex_items():
        for k in title_keys(lt["title"]):
            latex_index.setdefault(k, lt)
    return docx_convs, docx_index, latex_index


def in_repo_exact(title: str, repo_songs: List[dict]) -> bool:
    """¿Hay en el repo una canción con este mismo título (normalizado)?"""
    keys = set(title_keys(title))
    return any(keys & set(title_keys(r["title"])) for r in repo_songs)


def enrich_repo_song(r: dict, docx_index: Dict[str, dict],
                     latex_index: Dict[str, dict]) -> dict:
    """Añade a una fila del repo si está en docx / LaTeX / doceacordes."""
    keys = title_keys(r["title"])
    match = best_match(keys, docx_index)
    r["in_docx"] = bool(match)
    r["docx_id"] = match["id"] if match else None
    lmatch = best_match(keys, latex_index)
    r["in_latex"] = bool(lmatch)
    r["latex_id"] = lmatch["id"] if lmatch else None
    if lmatch:
        r["latex_title"] = lmatch["title"]
    doce_id = da.find_best_id(r["title"], r.get("artist", ""))
    r["in_doce"] = bool(doce_id)
    r["doce_id"] = doce_id
    return r


@app.route("/api/catalog/rows")
def api_catalog_rows():
    """Filas del catálogo ya enriquecidas para unos paths concretos.

    Sirve para que, tras importar, el front pinte al momento las canciones
    nuevas sin esperar al /api/catalog completo (que recalcula el emparejado de
    todo el repo). La recarga completa se sigue haciendo después, en segundo
    plano, para cuadrar contadores y la lista de "faltan del cantoral".
    """
    wanted = [p for p in (request.args.get("paths") or "").split("|") if p.strip()]
    if not wanted:
        return jsonify({"rows": []})
    _, docx_index, latex_index = build_catalog_indexes()
    by_path = {r["path"]: r for r in list_repo_songs()}
    rows = []
    for path_str in wanted:
        r = by_path.get(path_str.strip())
        if r:
            rows.append(enrich_repo_song(r, docx_index, latex_index))
    return jsonify({"rows": rows})


@app.route("/api/catalog")
def api_catalog():
    repo_songs = list_repo_songs()
    docx_songs = load_docx_songs()
    latex_items = load_latex_items()
    docx_convs, docx_index, latex_index = build_catalog_indexes()

    # Marcar repo_songs con si está en docx / LaTeX / doceacordes
    matched_docx_ids: set = set()
    matched_latex_ids: set = set()
    matched_doce_ids: set = set()
    for r in repo_songs:
        enrich_repo_song(r, docx_index, latex_index)
        if r["docx_id"] is not None:
            matched_docx_ids.add(r["docx_id"])
        if r["latex_id"] is not None:
            matched_latex_ids.add(r["latex_id"])
        if r["doce_id"]:
            matched_doce_ids.add(r["doce_id"])
        # doceacordes (sólo el mejor match, alto score)
        doce_id = da.find_best_id(r["title"], r.get("artist", ""))
        if doce_id:
            r["in_doce"] = True
            r["doce_id"] = doce_id
            matched_doce_ids.add(doce_id)
        else:
            r["in_doce"] = False
            r["doce_id"] = None

    # Canciones del docx que NO están en repo (excluidas las archivadas)
    ignored = load_ignored()
    missing = []
    for s in docx_songs:
        if s.get("source"):
            if in_repo_exact(docx_convs[s["id"]]["title"], repo_songs):
                continue
        elif s["id"] in matched_docx_ids:
            continue
        if s["title_raw"] in ignored:
            continue
        conv = docx_convs[s["id"]]
        # ¿Está disponible esta misma canción en LaTeX? Si sí, avisamos y damos
        # prioridad a la versión LaTeX (el usuario debería importar de LaTeX, no de docx).
        latex_alt = best_match(title_keys(conv["title"]), latex_index)
        # Candidatos doceacordes (top 3 difuso)
        doce_cands = da.find_candidates(conv["title"], top=3)
        missing.append({
            "docx_id": s["id"],
            "title": conv["title"],
            "title_raw": s["title_raw"],
            "section_letter": s["section_letter"],
            "position_in_section": s.get("position_in_section"),
            "source": s.get("source"),
            "artist": conv.get("artist"),
            "key": conv.get("key"),
            "capo": conv.get("capo"),
            "warnings": conv.get("warnings", []),
            "latex_available": bool(latex_alt),
            "latex_id": latex_alt["id"] if latex_alt else None,
            "doce_available": bool(doce_cands),
            "doce_candidates": doce_cands,
        })

    # Contadores
    todo_count = sum(1 for r in repo_songs if r["has_todo"])
    chord_review_count = sum(1 for r in repo_songs if r["has_chord_review"])
    latex_total = len(latex_items)
    latex_only_new = sum(1 for lt in latex_items if lt["id"] not in matched_latex_ids)
    with_youtube = sum(1 for r in repo_songs if r.get("youtube_count", 0) > 0 or r.get("has_video"))
    with_audio = sum(1 for r in repo_songs if r.get("audio_count", 0) > 0)

    return jsonify({
        "categories": list_categories(),
        "repo_songs": repo_songs,
        "missing_from_repo": missing,
        "stats": {
            "repo_total": len(repo_songs),
            "docx_total": len(docx_songs),
            "todo_count": todo_count,
            "chord_review_count": chord_review_count,
            "missing_from_repo": len(missing),
            "only_in_repo": sum(1 for r in repo_songs if not r["in_docx"]),
            "latex_total": latex_total,
            "latex_new": latex_only_new,
            "latex_matches_repo": len(matched_latex_ids),
            "with_youtube": with_youtube,
            "with_audio": with_audio,
            "without_youtube": len(repo_songs) - with_youtube,
            "without_audio": len(repo_songs) - with_audio,
        },
    })


# ─────────── API: Canción individual ─────────── #


@app.route("/api/song", methods=["GET"])
def api_song_get():
    path_str = request.args.get("path", "")
    if not path_str:
        abort(400, "Falta 'path'")
    p = safe_relpath(path_str)
    if not p.exists():
        abort(404, "No existe")
    content = p.read_text(encoding="utf-8")
    meta = parse_cho_metadata(content)
    return jsonify({
        "path": str(p.relative_to(REPO_DIR)),
        "filename": p.name,
        "content": content,
        "meta": meta,
    })


@app.route("/api/song", methods=["PUT"])
def api_song_put():
    path_str = request.args.get("path", "")
    if not path_str:
        abort(400, "Falta 'path'")
    p = safe_relpath(path_str)
    if not p.exists():
        abort(404, "No existe")
    body = request.get_json(silent=True) or {}
    content = body.get("content")
    if not isinstance(content, str):
        abort(400, "Body debe ser {content: string}")
    backup_file(p)
    p.write_text(content, encoding="utf-8")
    meta = parse_cho_metadata(content)
    return jsonify({"ok": True, "path": str(p.relative_to(REPO_DIR)), "meta": meta})


def _sanitize_directive_value(s: str) -> str:
    """Limpia caracteres que romperían el parseo del .cho.
    '}' cierra la directive; lo reemplaza por ')'.
    '\\n' la divide en varias líneas; lo aplana a espacio.
    """
    if not s:
        return ""
    return str(s).replace("}", ")").replace("\n", " ").replace("\r", " ").strip()


def _sanitize_link_label(s: str) -> str:
    """Para labels: además del cleanup base, quitar '|' que es nuestro separador."""
    return _sanitize_directive_value(s).replace("|", "/").strip()


def _render_meta_directive_lines(meta: Dict[str, object]) -> List[str]:
    """Genera las líneas de custom directives a partir de un dict de meta."""
    lines: List[str] = []
    lines += cp.meta_lines("tags", meta.get("tags") or [])
    for field in ("rhythm", "album", "liturgicalTime", "source"):
        lines += cp.meta_lines(cp.SCALAR_FIELDS[field],
                               _sanitize_directive_value(meta.get(field) or ""))
    # Todo lo de YouTube se guarda en formato embed, que es lo que reproduce la
    # app. Da igual lo que pegue el usuario (watch, youtu.be, shorts…): en el
    # .cho acaba como /embed/<id>. En la interfaz se le muestra como link normal.
    if meta.get("videoEmbed"):
        video = cp.to_youtube_embed(_sanitize_directive_value(meta["videoEmbed"]))
        lines += cp.meta_lines("video", video)
    for yt in (meta.get("youtubeLinks") or []):
        label = _sanitize_link_label(yt.get("label") or "")
        url = cp.to_youtube_embed(_sanitize_directive_value(yt.get("url") or ""))
        if not url:
            continue
        lines += cp.meta_lines("youtube", f"{label} | {url}" if label else url)
    # audio / spotify / drive / otro comparten la misma convención "label | url"
    # (a diferencia de youtube, no se normaliza la url): se generan genéricamente
    # a partir de cp.LIST_FIELDS para que un campo nuevo no requiera tocar esto.
    for field, directive in cp.LIST_FIELDS.items():
        if field == "youtubeLinks":
            continue
        for it in (meta.get(field) or []):
            label = _sanitize_link_label(it.get("label") or "")
            url = _sanitize_directive_value(it.get("url") or "")
            if not url:
                continue
            lines += cp.meta_lines(directive, f"{label} | {url}" if label else url)
    sub = cp.slugify_tag(meta.get("subcategory") or "")
    lines += cp.meta_lines("subcategoria", sub)
    lines += cp.meta_lines("tambien_en", cp.format_also_in(meta.get("alsoIn") or []))
    lines += cp.meta_lines("duracion", cp.format_duration(cp.parse_duration(meta.get("duration") or "")))
    lines += cp.meta_lines("comentario", _sanitize_directive_value(meta.get("comment") or ""))
    return lines


def _replace_meta_block(content: str, new_lines: List[str]) -> str:
    """Borra todas las custom-meta directives existentes e inserta las nuevas
    justo después del último directive de cabecera (title/artist/key/capo/comment)."""
    stripped = cp.strip_media(content)  # mismo set de directivas que el módulo común
    if not new_lines:
        return stripped
    lines = stripped.split("\n")
    insert_at = 0
    for i, ln in enumerate(lines):
        if re.match(r"\s*\{\s*(title|artist|composer|author|key|capo|comment|x_mcm_revisar)\s*:", ln, re.IGNORECASE):
            insert_at = i + 1
        elif ln.strip() == "":
            break
        else:
            break
    new = lines[:insert_at] + new_lines + lines[insert_at:]
    return "\n".join(new)


@app.route("/api/song/meta", methods=["PUT"])
def api_song_meta_put():
    """Actualiza SOLO las custom directives multimedia/meta del .cho.

    Body: {rhythm, album, liturgicalTime, source, videoEmbed,
           youtubeLinks: [{label, url}], audioLinks: [{label, url}], comment}
    """
    path_str = request.args.get("path", "")
    if not path_str:
        abort(400, "Falta 'path'")
    p = safe_relpath(path_str)
    if not p.exists():
        abort(404, "No existe")
    body = request.get_json(silent=True) or {}
    original = p.read_text(encoding="utf-8")
    # Un cliente que no sepa de etiquetas (o de subcategorías, «también en» o
    # duración) no debe borrarlas por omisión.
    prev = parse_cho_metadata(original)
    for field in ("tags", "subcategory", "alsoIn", "duration"):
        if field not in body:
            body[field] = prev.get(field) or ([] if field in ("tags", "alsoIn") else "")
    new_lines = _render_meta_directive_lines(body)
    new_content = _replace_meta_block(original, new_lines)
    if new_content == original:
        return jsonify({"ok": True, "path": str(p.relative_to(REPO_DIR)),
                        "meta": parse_cho_metadata(new_content), "unchanged": True})
    backup_file(p)
    p.write_text(new_content, encoding="utf-8")
    return jsonify({"ok": True, "path": str(p.relative_to(REPO_DIR)),
                    "meta": parse_cho_metadata(new_content)})


_DIRECTIVE_TO_LIST_FIELD = {v: k for k, v in cp.LIST_FIELDS.items()}


@app.route("/api/song/meta/quick-add", methods=["POST"])
def api_song_meta_quick_add():
    """Atajo: añade UN link sin tener que mandar todo el meta.

    Body: {path, type: 'youtube'|'audio'|'spotify'|'drive'|'otro', label, url, prepend?: bool}
    """
    body = request.get_json(silent=True) or {}
    path_str = body.get("path", "")
    link_type = (body.get("type") or "").lower()
    label = (body.get("label") or "").strip()
    url = (body.get("url") or "").strip()
    key = _DIRECTIVE_TO_LIST_FIELD.get(link_type)
    if not path_str or key is None or not url:
        abort(400, "Faltan campos (path, type=" +
              "|".join(cp.LIST_FIELDS.values()) + ", url)")
    p = safe_relpath(path_str)
    if not p.exists():
        abort(404, "No existe")
    content = p.read_text(encoding="utf-8")
    meta = parse_cho_metadata(content)
    entry = {"label": label, "url": url}
    if body.get("prepend"):
        meta[key] = [entry] + list(meta.get(key) or [])
    else:
        meta[key] = list(meta.get(key) or []) + [entry]
    new_lines = _render_meta_directive_lines(meta)
    new_content = _replace_meta_block(content, new_lines)
    backup_file(p)
    p.write_text(new_content, encoding="utf-8")
    return jsonify({"ok": True, "meta": parse_cho_metadata(new_content)})


def _create_song(body: dict) -> Path:
    """Crea el .cho de una canción nueva y devuelve su ruta.

    Compartido por «➕ Nueva canción» / «✨ Añadir canción» del admin y por la
    API de la app, para que las dos pongan el TO DO y elijan número igual.
    `body` es el de /api/song/new: {category (letra), title, artist?, key?,
    capo?, number?, mode: blank|chordpro|import, content?}.
    """
    cat_letter = (body.get("category") or "").upper()
    title = (body.get("title") or "").strip()
    artist = (body.get("artist") or "").strip()
    key = (body.get("key") or "").strip()
    capo = body.get("capo") or 0
    mode = body.get("mode") or "blank"
    user_content = body.get("content") or ""
    if not cat_letter or not title:
        abort(400, "Falta category o title")
    cat = next((c for c in list_categories() if c["letter"] == cat_letter), None)
    if not cat:
        abort(404, "Categoría no encontrada")
    folder = songs_dir() / cat["folder"]
    folder.mkdir(exist_ok=True)
    # Número: el que pida el usuario, o el primer hueco libre saltándose los
    # que están apalabrados por canciones del docx sin importar todavía.
    num = body.get("number")
    if isinstance(num, str) and num.strip().isdigit():
        num = int(num)
    if not (isinstance(num, int) and num > 0):
        if cat.get("indice_key") == villancicos_api.NAVIDAD:
            # Navidad: los villancicos nuevos van al final (los huecos son del
            # cantoral de 2008 y del Word por importar).
            num = villancicos_api.end_number(sys.modules[__name__], folder)
        else:
            num = preferred_number(folder, None, set(reserved_numbers_for(cat_letter)))
    slug = d2c.slugify(d2c.pretty_title_case(title))
    fname = f"{num:02d}.{slug}.cho"
    fpath = folder / fname
    if fpath.exists():
        abort(409, f"Ya existe {fname}. Elige otro número.")

    if mode == "import" and user_content.strip():
        # Viene de «✨ Añadir canción»: el .cho ya está hecho por song_import;
        # se le pone la cabecera del formulario (por si se corrigió algo) y el TO DO.
        content = TODO_COMMENT_LINE + "\n" + si.with_meta(
            user_content, {"title": title, "artist": artist, "key": key, "capo": capo})
    elif mode == "chordpro" and user_content.strip():
        # Limpieza mínima: asegurar que tiene la línea TO DO al principio
        content = user_content
        if not TODO_REGEX.search(content):
            content = TODO_COMMENT_LINE + "\n" + content
        # Asegurar el title si no está
        if not re.search(r"\{\s*title", content, re.IGNORECASE):
            content = content.rstrip() + "\n"
            content = TODO_COMMENT_LINE + "\n" + f"{{title: {title}}}\n" + content.lstrip(TODO_COMMENT_LINE).lstrip("\n")
    else:
        # Modo blank
        header = [TODO_COMMENT_LINE, f"{{title: {title}}}"]
        if artist: header.append(f"{{artist: {artist}}}")
        if key: header.append(f"{{key: {key}}}")
        if capo: header.append(f"{{capo: {capo}}}")
        body_text = "" if mode == "blank" else user_content
        content = "\n".join(header) + "\n\n" + body_text

    # Subcategoría (en Navidad el admin la pide antes de crear).
    subcat = cp.slugify_tag(body.get("subcategory") or "")
    if subcat:
        meta = parse_cho_metadata(content)
        meta["subcategory"] = subcat
        content = _replace_meta_block(content, _render_meta_directive_lines(meta))
    fpath.write_text(content, encoding="utf-8")
    return fpath


@app.route("/api/song/new", methods=["POST"])
def api_song_new():
    fpath = _create_song(request.get_json(silent=True) or {})
    return jsonify({
        "ok": True,
        "path": str(fpath.relative_to(REPO_DIR)),
        "filename": fpath.name,
    })


@app.route("/api/app-preview/config")
def api_app_preview_config():
    """Lo que necesita la vista previa «como en la app» (static/mcm-sheet.js).

    `stripPattern`: expresión regular con las directivas que `crear_songs_json.py` saca del cuerpo antes de
    mandarlo a la app (multimedia, etiquetas y marcas del admin, ver
    cp.strip_media). La vista previa las quita igual para pintar lo mismo.
    """
    sheet = SCRIPT_DIR / "static" / "mcm-sheet.js"
    return jsonify({
        "stripPattern": cp.STRIP_PATTERN + r"|^[ \t]*\{\s*" + cp.DEDUCED_DIRECTIVE
                        + r"\s*(?::[^}]*)?\}[ \t]*\r?\n?",
        # <i>/<b>/<u> en la letra: la vista previa los quita si la app aún no
        # los pinta (cp.APP_MARKUP), igual que crear_songs_json.py.
        "markup": cp.APP_MARKUP,
        "markupTags": list(cp.MARKUP_TAGS),
        # Partituras ABC: mientras MCM App no las pinte (cp.APP_ABC), la vista
        # previa enseña en su sitio una línea «🎼 Violín · Intro» (las pinta la
        # pestaña 🎼 Partitura).
        "abc": cp.APP_ABC,
        "sheet": sheet.exists(),
    })


def _convert_pasted_text(body: dict) -> dict:
    """Texto pegado → lo de ImportResult.to_dict() + `duplicate` (canción del
    repo con el mismo título, si la hay). No escribe nada.

    Compartido por la vista previa de «✨ Añadir canción» y por la API de la app.
    Body: {text, format?}  (format: chordpro | chords_above | lyrics; si no
    viene se detecta).
    """
    text = body.get("text") or ""
    if not isinstance(text, str):
        abort(400, "text debe ser un texto")
    if len(text) > 60000:
        abort(413, "Texto demasiado largo para una canción")
    fmt = body.get("format") or None
    if fmt not in (None, "chordpro", "chords_above", "lyrics"):
        abort(400, "format no válido")
    res = si.import_text(text, fmt).to_dict()
    title = res["meta"].get("title") or ""
    res["duplicate"] = None
    if title:
        r = find_repo_match(title, build_repo_title_index(list_repo_songs()))
        if r:
            res["duplicate"] = {"path": r["path"], "title": r["title"],
                                "category_letter": r["category_letter"]}
    return res


@app.route("/api/song/import/preview", methods=["POST"])
def api_song_import_preview():
    """Texto pegado → .cho + avisos, sin escribir nada.

    Body: {text, format?}. Devuelve lo de _convert_pasted_text y además:
      - doce: candidatas de doceacordes por título (útil sobre todo cuando se
        pega letra sola: allí puede estar con acordes).
    """
    res = _convert_pasted_text(request.get_json(silent=True) or {})
    title = res["meta"].get("title") or ""
    res["doce"] = []
    if title:
        try:
            res["doce"] = [
                {"id": c["id"], "title": c.get("title", ""), "artist": c.get("artist", ""),
                 "score": c.get("_score", 0)}
                for c in da.find_candidates(title, res["meta"].get("artist") or "", top=3)
                if c.get("_score", 0) >= 60
            ]
        except Exception:  # el índice de doceacordes es opcional aquí
            res["doce"] = []
    return jsonify(res)


@app.route("/api/ai/status")
def api_ai_status():
    """Estado y ajustes de la IA: ¿hay clave?, modelo, esfuerzo, automático."""
    return jsonify(ai_review.status())


@app.route("/api/ai/settings", methods=["POST"])
def api_ai_settings():
    """Body: {model?, effort?, auto?, key?}. Se guarda en .admin-settings.json (fuera de git).

    `key` es la clave de la API de Claude; vacía, se quita. Solo la cambia un
    administrador y no se devuelve nunca.
    """
    body = request.get_json(silent=True) or {}
    if "key" in body:
        app.extensions["solo_admin"]()
    try:
        ai_review.save_settings({k: body[k] for k in ("model", "effort", "auto", "key") if k in body})
    except ValueError as e:
        abort(400, str(e))
    return jsonify(ai_review.status())


@app.route("/api/ai/models")
def api_ai_models():
    """Modelos de Claude disponibles en la cuenta (Models API), más nuevos primero."""
    if not ai_review.is_configured():
        abort(503, ai_review.not_configured_message())
    try:
        return jsonify({"models": ai_review.list_models(force=request.args.get("force") == "1")})
    except ai_review.ReviewError as e:
        abort(502, str(e))


@app.route("/api/song/ai-correct", methods=["POST"])
def api_song_ai_correct():
    """Claude corrige el .cho: devuelve cambios línea a línea (no toca archivos).

    Body: {cho, text?, notes?, categories?: bool, fondo?: bool}
      - text: el original pegado (si lo hay; en el editor puede no haberlo).
      - categories: true para que proponga también la categoría.
      - fondo: true para repasarla con el mejor modelo.
    """
    if not ai_review.is_configured():
        abort(503, ai_review.not_configured_message())
    body = request.get_json(silent=True) or {}
    text = body.get("text") or ""
    cho = body.get("cho") or ""
    if len(text) + len(cho) > 120000:
        abort(413, "Demasiado largo para una canción")
    notes = [str(n) for n in (body.get("notes") or [])][:40]
    cats = [c["title"] for c in list_categories()] if body.get("categories") else None
    try:
        return jsonify(ai_review.correct(text, cho, notes, cats, thorough=bool(body.get("fondo"))))
    except ai_review.ReviewError as e:
        abort(502, str(e))


def _category_titles() -> List[str]:
    return [c["title"] for c in list_categories()]


def _read_uploaded_songs() -> dict:
    """Los `files` de la petición (multipart) → canciones leídas con IA.

    Compartido por «📷 Foto o PDF» del admin y por la API de la app. Devuelve lo
    de song_reader.read_files: {songs: [{title, text, category, doubts, notes}],
    ignored, uploads, model}. No escribe en el repo.
    """
    if not ai_review.is_configured():
        abort(503, ai_review.not_configured_message())
    files = request.files.getlist("files")
    try:
        payload = [sr.prepare_upload(f.read(), f.mimetype or "", f.filename or "") for f in files]
        # `only`: de una página con varias, las que hacen falta (🎄 cantoral de 2008).
        return sr.read_files(payload, categories=_category_titles(),
                             only=request.form.getlist("only") or None,
                             thorough=request.form.get("fondo") == "1")
    except sr.ReadError as e:
        abort(400, str(e))
    except ai_review.ReviewError as e:
        abort(502, str(e))


@app.route("/api/abc/musicxml", methods=["POST"])
def api_abc_musicxml():
    """🎼 Partitura: un MusicXML (`.musicxml`, `.xml` o `.mxl`, lo que exportan
    MuseScore, Finale, Sibelius, Dorico…) → ABC para el bloque. No escribe nada.

    multipart/form-data con `file` y, opcionales, `part` (id de la parte),
    `first`/`last` (compases, desde 1) y `voice`. Devuelve {title, parts:
    [{id, name, measures, voices}], part, first, last, abc}.
    """
    f = request.files.get("file")
    if f is None:
        abort(400, "Falta el fichero (MusicXML).")

    def num(name):
        v = (request.form.get(name) or "").strip()
        return int(v) if v.isdigit() else None

    try:
        root = mxi.load(f.read(), f.filename or "")
        parts = mxi.parts(root)
        part = request.form.get("part") or (parts[0]["id"] if parts else None)
        info = next((p for p in parts if p["id"] == part), None)
        if info is None:
            abort(400, f"No hay ninguna parte «{part}».")
        first = num("first") or 1
        last = num("last") or info["measures"]
        last = max(1, min(last, info["measures"]))
        first = max(1, min(first, last))
        abc = mxi.to_abc(root, part, first, last, request.form.get("voice") or None)
    except mxi.MusicXmlError as e:
        abort(400, str(e))
    return jsonify({
        "title": mxi.title_of(root),
        "parts": parts,
        "part": part,
        "first": first,
        "last": last,
        "abc": abc,
    })


@app.route("/api/abc/tonos")
def api_abc_tonos():
    """🎼 Revisión de tono de las partituras de todo el cantoral
    (`scripts/tonos_abc.py`): las canciones con alguna partitura que no está
    en el tono de los acordes. `?todas=1`: también las que están bien. Solo
    lee; se arreglan en el editor (pestaña 🎼, −½ tono / +½ tono o «Arreglar»).
    """
    rows = tonos_abc.report(SONGS_DIR, all_too=request.args.get("todas") == "1")
    return jsonify({"songs": rows, "bad": sum(r["bad"] for r in rows)})


@app.route("/api/song/read", methods=["POST"])
def api_song_read():
    """Foto(s), escaneo o PDF → canciones leídas con IA (no escribe en el repo).

    multipart/form-data con `files` (hasta sr.MAX_FILES, páginas seguidas).
    Devuelve lo de song_reader.read_files: {songs: [{title, text, category,
    doubts, notes}], ignored, uploads, model}. El `text` de cada canción va a la
    caja de ✨ Añadir canción, que lo convierte igual que lo pegado a mano.
    """
    return jsonify(_read_uploaded_songs())


@app.route("/api/song/fetch-url", methods=["POST"])
def api_song_fetch_url():
    """Enlace → canción. Body: {url}. Según lo que haya (ver web_import.from_url):

      - {kind: "doce", id}: es de doceacordes → se abre en su pestaña.
      - {kind: "text", text, source, warn?}: a la caja, como si se pegara.
      - {kind: "songs", songs, ignored, uploads}: leída con IA (foto, PDF o una
        web sin formato conocido), igual que /api/song/read.
    """
    body = request.get_json(silent=True) or {}
    try:
        got = wi.from_url(str(body.get("url") or ""))
    except wi.FetchError as e:
        abort(400, str(e))
    if got["kind"] in ("doce", "text"):
        return jsonify(got)
    url = got["url"]
    if got["kind"] == "media":
        if not ai_review.is_configured():
            abort(503, "Es una foto o un PDF: para leerlo hace falta la IA. "
                       + ai_review.not_configured_message())
        try:
            res = sr.read_files([sr.prepare_upload(got["data"], got["content_type"], url)],
                                categories=_category_titles())
        except sr.ReadError as e:
            abort(400, str(e))
        except ai_review.ReviewError as e:
            abort(502, str(e))
        res.update(kind="songs", url=url)
        return jsonify(res)
    # Una web cualquiera: que la IA busque la canción. Sin IA (o si no la
    # encuentra), el texto de la página a la caja para recortarlo a mano.
    page_text = (got["title"] + "\n\n" if got.get("title") else "") + got["text"]
    fallback = {"kind": "text", "text": page_text, "source": urllib.parse.urlsplit(url).netloc,
                "url": url}
    if not ai_review.is_configured():
        fallback["warn"] = ("No reconozco el formato de esta web: te pongo su texto. "
                            "Deja solo la canción (o activa la IA y la buscará ella).")
        return jsonify(fallback)
    try:
        res = sr.read_page(got["text"], url, categories=_category_titles())
    except (sr.ReadError, ai_review.ReviewError) as e:
        abort(502, str(e))
    if not res["songs"]:
        why = "; ".join(res.get("ignored") or [])
        fallback["warn"] = ("La IA no ha encontrado ninguna canción en la página"
                            + (f" ({why})" if why else "") + ": te pongo su texto.")
        return jsonify(fallback)
    res.update(kind="songs", url=url)
    return jsonify(res)


@app.route("/api/upload/<uid>")
def api_upload_get(uid):
    """El original (foto o PDF) de una canción leída con IA: pestaña 📄 Original."""
    p = sr.upload_path(uid)
    if not p:
        abort(404, f"Ya no está: los originales se guardan {sr.UPLOAD_DAYS} días.")
    mimetype = "application/pdf" if p.suffix == ".pdf" else "image/jpeg"
    # El id es el hash del contenido: no cambia nunca, se puede cachear.
    return send_from_directory(str(p.parent), p.name, mimetype=mimetype, max_age=30 * 86400)


@app.route("/api/song", methods=["DELETE"])
def api_song_delete():
    path_str = request.args.get("path", "")
    if not path_str:
        abort(400, "Falta 'path'")
    p = safe_relpath(path_str)
    if not p.exists():
        abort(404, "No existe")
    backup_file(p)
    p.unlink()
    return jsonify({"ok": True})


@app.route("/api/song/move", methods=["POST"])
def api_song_move():
    """Mueve un .cho a otra categoría.

    Body: {path, category_letter, number?}
      - Si number no se indica (o no es válido), se usa el primer hueco libre.
      - Conserva el slug (la parte del nombre tras el prefijo numérico).
    """
    body = request.get_json(silent=True) or {}
    path_str = (body.get("path") or "").strip()
    cat_letter = (body.get("category_letter") or "").upper().strip()
    if not path_str:
        abort(400, "Falta 'path'")
    if not cat_letter:
        abort(400, "Falta 'category_letter'")
    src = safe_relpath(path_str)
    if not src.exists():
        abort(404, "No existe el archivo origen")
    cat = next((c for c in list_categories() if c["letter"] == cat_letter), None)
    if not cat:
        abort(404, f"Categoría {cat_letter} no encontrada")
    folder = SONGS_DIR / cat["folder"]
    folder.mkdir(exist_ok=True)
    # Slug = nombre sin el prefijo numérico "NN."
    slug_part = re.sub(r"^\d+\.", "", src.name)
    # Número destino
    num = body.get("number")
    if isinstance(num, str) and num.strip().isdigit():
        num = int(num)
    if not (isinstance(num, int) and num > 0):
        num = preferred_number(folder, None, set(reserved_numbers_for(cat_letter)))
    fname = f"{num:02d}.{slug_part}"
    dest = folder / fname
    if dest.exists():
        abort(409, f"Ya existe {fname} en la categoría destino. Elige otro número.")
    if dest.resolve() == src.resolve():
        return jsonify({"ok": True, "path": str(src.relative_to(REPO_DIR)), "unchanged": True})
    backup_file(src)
    src.rename(dest)
    return jsonify({
        "ok": True,
        "path": str(dest.relative_to(REPO_DIR)),
        "filename": fname,
        "number": num,
        "category_letter": cat_letter,
    })


def _num_of(name: str) -> Optional[int]:
    """Número del nombre de archivo («19.hoy.cho» → 19, «00.x.cho» → 0); None si no lleva."""
    m = re.match(r"(\d+)\.", name)
    return int(m.group(1)) if m else None


def _with_number(name: str, num: int) -> str:
    """El mismo nombre con otro número: «19.hoy.cho» → «05.hoy.cho» (y «01. Somos….cho»
    conserva su espacio); a uno sin número se le pone delante."""
    base = re.sub(r"^\d+\.", "", name) if _num_of(name) is not None else name
    return f"{num:02d}.{base}"


def _end_number(cat: dict, folder: Path) -> int:
    """El número «del final» de una categoría: en Navidad el de los villancicos
    nuevos (villancicos_api.end_number); en el resto, detrás del mayor usado o
    apalabrado por el docx."""
    if cat.get("indice_key") == villancicos_api.NAVIDAD:
        return villancicos_api.end_number(sys.modules[__name__], folder)
    taken = list(used_numbers(folder)) + list(reserved_numbers_for(cat["letter"]))
    return max([0, *taken]) + 1


def _renumber_song(p: Path, number, swap: bool = False):
    """Le pone otro número a una canción dentro de su categoría (renombra el .cho).

    - `number`: 0..999, o "end" para mandarla al final de la categoría.
    - El 0 es para las especiales (el himno, Feliz Navidad…): puede haber varias.
    - Si el número ya lo tiene otra canción: sin `swap` devuelve 409 con quién
      lo tiene (para preguntar); con `swap` las dos se intercambian el número.
    Devuelve (dict, código HTTP).
    """
    folder = p.parent
    cat = next((c for c in list_categories() if c["folder"] == folder.name), None)
    if cat is None:
        abort(400, "La canción no está en una carpeta de categoría")
    if number == "end":
        number = _end_number(cat, folder)
    if isinstance(number, str) and number.strip().isdigit():
        number = int(number)
    if not isinstance(number, int) or isinstance(number, bool) or not 0 <= number <= 999:
        abort(400, "Número no válido (de 0 a 999)")
    cur = _num_of(p.name)
    if cur == number:
        return {"ok": True, "unchanged": True, "path": str(p.relative_to(REPO_DIR)),
                "filename": p.name, "number": number, "swapped": None}, 200
    occupant = None
    if number != 0:
        occupant = next((f for f in sorted(folder.glob("*.cho"))
                         if f != p and _num_of(f.name) == number), None)
    if occupant is not None and not swap:
        title = parse_cho_metadata(occupant.read_text(encoding="utf-8")).get("title") or occupant.name
        return {"error": f"El {number:02d} ya lo tiene «{title}».",
                "occupied": {"path": str(occupant.relative_to(REPO_DIR)), "filename": occupant.name,
                             "title": title, "number": number},
                "current": cur}, 409
    if occupant is not None and cur is None:
        abort(409, "Esta canción no tiene número: no hay qué intercambiar. Elige uno libre.")
    moves = [(p, _with_number(p.name, number))]
    if occupant is not None:
        moves.append((occupant, _with_number(occupant.name, cur)))
    moving = {src for src, _ in moves}
    for _, name in moves:
        dest = folder / name
        if dest.exists() and dest not in moving:
            abort(409, f"Ya existe {name}.")
    for src, _ in moves:
        backup_file(src)
    stamp = f".renumber-{int(time.time() * 1000)}-"
    temps = []
    for i, (src, name) in enumerate(moves):
        tmp = folder / f"{stamp}{i}"
        src.rename(tmp)
        temps.append((tmp, folder / name))
    for tmp, dest in temps:
        tmp.rename(dest)
    new_p = temps[0][1]
    swapped = None
    if occupant is not None:
        o = temps[1][1]
        swapped = {"path": str(o.relative_to(REPO_DIR)), "filename": o.name, "number": cur}
    return {"ok": True, "path": str(new_p.relative_to(REPO_DIR)), "filename": new_p.name,
            "number": number, "swapped": swapped}, 200


@app.route("/api/song/renumber", methods=["POST"])
def api_song_renumber():
    """Cambia el número de una canción en su categoría: «ponerle un número y ya».

    Body: {path, number (0..999 | "end"), swap?}. Ver _renumber_song.
    """
    body = request.get_json(silent=True) or {}
    p = safe_relpath((body.get("path") or "").strip())
    if not p.exists() or p.suffix != ".cho":
        abort(404, "No existe")
    out, code = _renumber_song(p, body.get("number"), bool(body.get("swap")))
    return jsonify(out), code


@app.route("/api/songs/bulk-move", methods=["POST"])
def api_songs_bulk_move():
    """Mueve varias canciones a una categoría de golpe.

    Body: {paths: [...], category_letter}

    Los números se reparten sobre la marcha: cada canción coge el siguiente
    hueco libre teniendo en cuenta las que acaban de entrar en esta misma
    tanda, así que no se pisan entre ellas. Se saltan los números apalabrados
    por canciones del docx pendientes de importar.
    """
    body = request.get_json(silent=True) or {}
    paths = body.get("paths") or []
    cat_letter = (body.get("category_letter") or "").upper().strip()
    if not isinstance(paths, list) or not paths:
        abort(400, "Falta 'paths'")
    cat = next((c for c in list_categories() if c["letter"] == cat_letter), None)
    if not cat:
        abort(404, f"Categoría {cat_letter} no encontrada")
    folder = SONGS_DIR / cat["folder"]
    folder.mkdir(exist_ok=True)

    taken = set(used_numbers(folder))
    reserved = set(reserved_numbers_for(cat_letter))
    results = []
    for path_str in paths:
        try:
            src = safe_relpath(path_str)
            if not src.exists():
                raise FileNotFoundError("no existe")
            slug_part = re.sub(r"^\d+\.", "", src.name)
            # Si ya está en la categoría destino no la tocamos: mover una canción
            # "a donde ya está" sólo le cambiaría el número sin motivo.
            if src.parent.resolve() == folder.resolve():
                results.append({"path": path_str, "ok": True, "unchanged": True,
                                "new_path": path_str})
                m = re.match(r"(\d+)\.", src.name)
                if m:
                    taken.add(int(m.group(1)))
                continue
            num = 1
            while num in taken or num in reserved:
                num += 1
            fname = f"{num:02d}.{slug_part}"
            dest = folder / fname
            if dest.exists():
                raise FileExistsError(f"ya existe {fname}")
            backup_file(src)
            src.rename(dest)
            taken.add(num)
            results.append({"path": path_str, "ok": True, "number": num,
                            "new_path": str(dest.relative_to(REPO_DIR))})
        except Exception as e:
            results.append({"path": path_str, "ok": False, "error": str(e)})
    return jsonify({"ok": True, "category": cat_letter, "results": results})


# ─────────── API: docx ─────────── #


@app.route("/api/docx/list")
def api_docx_list():
    songs = load_docx_songs()
    out = []
    for s in songs:
        conv = convert_docx_song(s)
        out.append(docx_song_to_dict(s, conv, include_body=False))
    return jsonify(out)


@app.route("/api/docx/preview")
def api_docx_preview():
    try:
        i = int(request.args.get("id", "-1"))
    except ValueError:
        abort(400, "id inválido")
    songs = load_docx_songs()
    if not (0 <= i < len(songs)):
        abort(404, "id fuera de rango")
    s = songs[i]
    conv = convert_docx_song(s)
    return jsonify(docx_song_to_dict(s, conv, include_body=True))


@app.route("/api/docx/import", methods=["POST"])
def api_docx_import():
    body = request.get_json(silent=True) or {}
    ids = body.get("ids") or []
    if not isinstance(ids, list):
        abort(400, "ids debe ser lista")
    # Etiquetas: `tags` se aplica a TODAS las importadas; `tags_by_id` permite
    # aceptar la sugerencia concreta de cada fila.
    common_tags = cp.normalize_tags(body.get("tags") or [])
    tags_by_id = body.get("tags_by_id") or {}
    # Categoría elegida a mano: obligatoria para las de Words sueltos (no traen
    # sección) y opcional para las del Word grande (cambia la de su sección).
    letters_by_id = body.get("letters_by_id") or {}
    songs = load_docx_songs()
    repo_songs = list_repo_songs()
    repo_titles = {normalize_title_for_match(r["title"]) for r in repo_songs}

    results = []
    for i in ids:
        try:
            i = int(i)
        except (TypeError, ValueError):
            results.append({"id": i, "ok": False, "error": "id inválido"})
            continue
        if not (0 <= i < len(songs)):
            results.append({"id": i, "ok": False, "error": "fuera de rango"})
            continue
        s = songs[i]
        conv = convert_docx_song(s)
        if normalize_title_for_match(conv["title"]) in repo_titles:
            results.append({"id": i, "ok": False, "error": "ya existe en repo"})
            continue
        letter = str(letters_by_id.get(str(i)) or letters_by_id.get(i) or "").upper()
        if letter:
            cat = next((c for c in list_categories() if c["letter"] == letter), None)
            folder = SONGS_DIR / cat["folder"] if cat else None
        else:
            letter = s.get("section_letter") or ""
            folder = d2c.resolve_target_folder(s["section"])
        if folder is None:
            results.append({"id": i, "ok": False, "title": conv["title"],
                            "error": "elige la categoría" if not letter else "sin carpeta destino"})
            continue
        # Sugerencia de número: posición de la canción dentro de su sección
        # en el DOCX (si se importa a su propia sección). Si está libre se
        # respeta; si no, primer hueco libre que no esté apalabrado por otra
        # canción del docx pendiente de importar.
        hint = (s.get("position_in_section")
                if letter == (s.get("section_letter") or "") else None)
        num = preferred_number(folder, hint, set(reserved_numbers_for(letter)))
        fname = f"{num:02d}.{conv['slug']}.cho"
        fpath = folder / fname
        if fpath.exists():
            results.append({"id": i, "ok": False, "error": "el archivo ya existe", "path": str(fpath.relative_to(REPO_DIR))})
            continue
        fpath.write_text(render_cho_with_todo(conv), encoding="utf-8")
        song_tags = cp.normalize_tags(
            list(tags_by_id.get(str(i)) or tags_by_id.get(i) or []) + common_tags)
        if song_tags:
            _write_song_tags(fpath, song_tags)
        repo_titles.add(normalize_title_for_match(conv["title"]))
        results.append({
            "id": i,
            "ok": True,
            "tags": song_tags,
            "path": str(fpath.relative_to(REPO_DIR)),
            "title": conv["title"],
            "warnings": conv.get("warnings", []),
        })
    return jsonify({"results": results})


# ─────────── API: LaTeX (input/*.tex) ─────────── #


@app.route("/api/latex/list")
def api_latex_list():
    """Lista todos los .tex de fuentes/latex/ y los enriquece con la coincidencia
    en el repo (si la hay) para poder elegir entre crear nueva o sobrescribir.
    """
    force = request.args.get("force") == "1"
    latex_items = load_latex_items(force=force)
    repo_songs = list_repo_songs()
    repo_index = build_repo_title_index(repo_songs)

    out = []
    for lt in latex_items:
        match = find_repo_match(lt["title"], repo_index)
        target_letter = lt.get("category_letter")
        # Si no tenemos mapeo de carpeta pero hay match, usamos la categoría del match
        if not target_letter and match:
            target_letter = match["category_letter"]
        item = dict(lt)
        item["repo_match"] = None
        if match:
            item["repo_match"] = {
                "path": match["path"],
                "filename": match["filename"],
                "number": match["number"],
                "category_letter": match["category_letter"],
                "category_folder": match["category_folder"],
                "title": match["title"],
            }
        item["target_letter"] = target_letter
        out.append(item)
    # Categorías existentes para que el cliente sepa los nombres legibles
    cats = list_categories()
    return jsonify({"items": out, "categories": cats})


@app.route("/api/latex/preview")
def api_latex_preview():
    rel = request.args.get("id", "")
    if not rel:
        abort(400, "Falta id")
    try:
        p = lx.resolve_tex_path(rel)
    except (ValueError, FileNotFoundError) as e:
        abort(404, str(e))
    parsed = lx.parse_latex_song(p)
    raw_tex = p.read_text(encoding="utf-8")
    return jsonify({
        "id": rel,
        "filename": p.name,
        "latex_raw": raw_tex,
        "parsed": parsed,
        "content": lx.render_latex_cho(parsed),
    })


@app.route("/api/latex/import", methods=["POST"])
def api_latex_import():
    """Importa los .tex elegidos. Cada item puede ser:
      - { "id": "fuentes/latex/.../foo.tex", "mode": "new", "category_letter": "A", "slug": "..." }
      - { "id": "...", "mode": "overwrite", "repo_path": "songs/A. .../03.foo.cho" }
    """
    body = request.get_json(silent=True) or {}
    items = body.get("items") or []
    move_processed = body.get("move_to_processed", True)
    if not isinstance(items, list) or not items:
        abort(400, "Falta items")
    results = []
    for it in items:
        rel = it.get("id")
        mode = (it.get("mode") or "new").lower()
        try:
            tex_path = lx.resolve_tex_path(rel)
            parsed = lx.parse_latex_song(tex_path)
            content = lx.render_latex_cho(parsed)

            if mode == "overwrite":
                repo_path_str = it.get("repo_path")
                if not repo_path_str:
                    raise ValueError("Falta repo_path para overwrite")
                target = safe_relpath(repo_path_str)
                if not target.exists():
                    raise FileNotFoundError(f"No existe destino: {repo_path_str}")
                backup_file(target)
                target.write_text(content, encoding="utf-8")
                final_path = target
                action = "overwritten"
            else:
                cat_letter = (it.get("category_letter") or "").upper()
                if not cat_letter:
                    raise ValueError("Falta category_letter")
                cat = next((c for c in list_categories() if c["letter"] == cat_letter), None)
                if not cat:
                    raise ValueError(f"Categoría {cat_letter} no encontrada")
                folder = SONGS_DIR / cat["folder"]
                folder.mkdir(exist_ok=True)
                slug = it.get("slug") or parsed.get("suggested_slug") or lx.slugify(parsed["title"])
                slug = re.sub(r"[^a-z0-9_]+", "_", slug.lower()).strip("_") or "cancion"
                num = it.get("number")
                if not (isinstance(num, int) and num > 0):
                    num = d2c.next_song_number(folder)
                fname = f"{num:02d}.{slug}.cho"
                fpath = folder / fname
                if fpath.exists():
                    raise FileExistsError(f"Ya existe {fname}")
                fpath.write_text(content, encoding="utf-8")
                final_path = fpath
                action = "created"

            song_tags = cp.normalize_tags(
                list(it.get("tags") or []) + (body.get("tags") or []))
            if song_tags:
                _write_song_tags(final_path, song_tags)

            moved_to = None
            if move_processed:
                moved = lx.move_to_processed(tex_path)
                moved_to = str(moved.relative_to(REPO_DIR))
            results.append({
                "id": rel,
                "ok": True,
                "action": action,
                "path": str(final_path.relative_to(REPO_DIR)),
                "moved_to": moved_to,
                "warnings": parsed.get("unknown_chords", []),
            })
        except Exception as e:
            results.append({"id": rel, "ok": False, "error": str(e)})
    # Invalidar cache
    _latex_cache["snapshot"] = None
    return jsonify({"results": results})


@app.route("/api/latex/rescan", methods=["POST"])
def api_latex_rescan():
    _latex_cache["snapshot"] = None
    load_latex_items(force=True)
    return jsonify({"ok": True})


def _apply_status_to_content(content: str, status: Optional[str]) -> str:
    """Quita ambos markers de revisión e inserta el nuevo si procede."""
    lines = content.split('\n')
    # Strip ambos markers
    lines = [ln for ln in lines if not (
        re.search(r'\{\s*(?:comment|x_mcm_revisar)\s*:[^}]*\bTO\s+DO\b[^}]*\}', ln, re.IGNORECASE) or
        re.search(r'\{\s*(?:comment|x_mcm_revisar)\s*:[^}]*♩\s*REVISAR\s*ACORDES[^}]*\}', ln, re.IGNORECASE)
    )]
    if status in ("revisar", "revisar_acordes"):
        marker = TODO_COMMENT_LINE if status == "revisar" else CHORD_REVIEW_COMMENT_LINE
        # Insertar después del último metadato (title/artist/key/capo/comment al inicio)
        insert_at = 0
        for i, ln in enumerate(lines):
            if re.match(r'^\{(title|comment|x_mcm_revisar|artist|composer|author|key|capo)', ln, re.IGNORECASE):
                insert_at = i + 1
            elif ln.strip() == '' and insert_at > 0:
                break
        lines.insert(insert_at, marker)
    return '\n'.join(lines)


@app.route("/api/songs/bulk-status", methods=["POST"])
def api_songs_bulk_status():
    """Establece el estado de revisión de varias canciones de golpe."""
    data = request.get_json(silent=True) or {}
    paths = data.get("paths", [])
    status = data.get("status")  # "revisar" | "revisar_acordes" | None
    if status not in ("revisar", "revisar_acordes", None):
        abort(400, "status debe ser 'revisar', 'revisar_acordes' o null")
    results = []
    for path_str in paths:
        try:
            p = safe_relpath(path_str)
            content = p.read_text(encoding="utf-8")
            new_content = _apply_status_to_content(content, status)
            if new_content != content:
                backup_file(p)
                p.write_text(new_content, encoding="utf-8")
            results.append({"path": path_str, "ok": True})
        except Exception as e:
            results.append({"path": path_str, "ok": False, "error": str(e)})
    return jsonify({"ok": True, "results": results})


# ─────────── API: etiquetas del cantoral ─────────── #
#
# Las etiquetas viven en los .cho como `{tags: a, b, c}` — esa es la fuente de
# verdad. `songs/tags.json` es SOLO el catálogo de metadatos (label bonito,
# emoji, alias) y es opcional: una etiqueta sin declarar funciona igual.
#
# Por eso todo lo de aquí distingue dos operaciones que parecen la misma:
#   · tocar el CATÁLOGO  → escribe `songs/tags.json` (barato, reversible)
#   · tocar las CANCIONES → reescribe .cho (con backup de cada uno)


def _write_song_tags(path: Path, tags: List[str]) -> bool:
    """Reescribe las etiquetas ({tag:}) de un .cho. Devuelve si hubo cambio."""
    content = path.read_text(encoding="utf-8")
    meta = parse_cho_metadata(content)
    meta["tags"] = cp.normalize_tags(tags)
    new_content = _replace_meta_block(content, _render_meta_directive_lines(meta))
    if new_content == content:
        return False
    backup_file(path)
    path.write_text(new_content, encoding="utf-8")
    return True


def _tag_usage() -> Dict[str, List[dict]]:
    """slug → canciones que lo llevan (ya con los alias del catálogo aplicados)."""
    catalog = cp.load_tag_catalog(SONGS_DIR)
    aliases = cp.catalog_aliases(catalog)
    usage: Dict[str, List[dict]] = {}
    for song in list_repo_songs():
        for slug in cp.normalize_tags(song.get("tags") or [], aliases):
            usage.setdefault(slug, []).append(song)
    return usage


def _tag_rows() -> List[dict]:
    """Etiquetas para la pestaña 🏷: declaradas + descubiertas, por uso."""
    catalog = cp.load_tag_catalog(SONGS_DIR)
    usage = _tag_usage()
    slugs = set(catalog) | set(usage)
    rows = []
    for slug in slugs:
        entry = catalog.get(slug) or {}
        songs = usage.get(slug, [])
        rows.append({
            "slug": slug,
            "label": entry.get("label") or cp.pretty_tag_label(slug),
            "emoji": entry.get("emoji", ""),
            "destacada": bool(entry.get("destacada")),
            "orden": entry.get("orden"),
            "alias": entry.get("alias", []),
            "declared": slug in catalog,
            "count": len(songs),
            "categories": sorted({s["category_letter"] for s in songs}),
        })
    rows.sort(key=lambda r: (-r["count"], r["label"].lower()))
    return rows


@app.route("/api/tags")
def api_tags_list():
    return jsonify({"tags": _tag_rows()})


@app.route("/api/tags/songs")
def api_tags_songs():
    """Canciones de una etiqueta (para la vista de detalle de la pestaña 🏷)."""
    slug = cp.slugify_tag(request.args.get("slug", ""))
    if not slug:
        abort(400, "Falta 'slug'")
    songs = _tag_usage().get(slug, [])
    return jsonify({"slug": slug, "songs": [
        {"path": s["path"], "title": s["title"], "artist": s["artist"],
         "category_letter": s["category_letter"], "tags": s.get("tags") or []}
        for s in songs
    ]})


@app.route("/api/tags/<path:slug_raw>", methods=["PUT"])
def api_tag_put(slug_raw: str):
    """Crea o actualiza la entrada de catálogo de una etiqueta."""
    slug = cp.slugify_tag(slug_raw)
    if not slug:
        abort(400, "Slug inválido")
    body = request.get_json(silent=True) or {}
    catalog = cp.load_tag_catalog(SONGS_DIR)
    entry = dict(catalog.get(slug) or {})

    if "label" in body:
        entry["label"] = _sanitize_directive_value(body.get("label") or "")
    if "emoji" in body:
        entry["emoji"] = _sanitize_directive_value(body.get("emoji") or "")
    if "destacada" in body:
        entry["destacada"] = bool(body.get("destacada"))
    if "orden" in body:
        try:
            entry["orden"] = int(body["orden"])
        except (TypeError, ValueError):
            entry.pop("orden", None)
    if "alias" in body:
        entry["alias"] = [a for a in cp.normalize_tags(body.get("alias") or [])
                          if a != slug]

    catalog[slug] = entry
    cp.save_tag_catalog(SONGS_DIR, catalog)
    return jsonify({"ok": True, "tags": _tag_rows()})


@app.route("/api/tags/<path:slug_raw>", methods=["DELETE"])
def api_tag_delete(slug_raw: str):
    """Borra una etiqueta. Sin `?purge=1` solo la quita del catálogo (sigue
    funcionando, con el slug capitalizado); con purge la quita de los .cho."""
    slug = cp.slugify_tag(slug_raw)
    if not slug:
        abort(400, "Slug inválido")
    purge = request.args.get("purge") in ("1", "true", "yes")

    catalog = cp.load_tag_catalog(SONGS_DIR)
    if slug in catalog:
        catalog.pop(slug)
        cp.save_tag_catalog(SONGS_DIR, catalog)

    changed = 0
    if purge:
        for song in _tag_usage().get(slug, []):
            rest = [t for t in cp.normalize_tags(song.get("tags") or []) if t != slug]
            if _write_song_tags(safe_relpath(song["path"]), rest):
                changed += 1
    return jsonify({"ok": True, "purged": changed, "tags": _tag_rows()})


@app.route("/api/tags/rename", methods=["POST"])
def api_tag_rename():
    """Cambia el SLUG de una etiqueta reescribiendo los .cho que la usan.

    Renombrar solo el nombre visible NO necesita esto: para eso está el
    `label` del catálogo, que no toca ni un fichero.
    """
    body = request.get_json(silent=True) or {}
    old = cp.slugify_tag(body.get("slug") or "")
    new = cp.slugify_tag(body.get("new_slug") or "")
    if not old or not new:
        abort(400, "Faltan 'slug' y 'new_slug'")
    if old == new:
        return jsonify({"ok": True, "changed": 0, "tags": _tag_rows()})

    changed = 0
    for song in _tag_usage().get(old, []):
        tags = [new if t == old else t for t in cp.normalize_tags(song.get("tags") or [])]
        if _write_song_tags(safe_relpath(song["path"]), tags):
            changed += 1

    catalog = cp.load_tag_catalog(SONGS_DIR)
    entry = catalog.pop(old, None)
    if entry is not None:
        catalog[new] = {**catalog.get(new, {}), **entry}
        cp.save_tag_catalog(SONGS_DIR, catalog)
    return jsonify({"ok": True, "changed": changed, "tags": _tag_rows()})


@app.route("/api/tags/merge", methods=["POST"])
def api_tag_merge():
    """Funde varias etiquetas en una.

    - `mode: 'alias'`   → NO toca ficheros: declara las otras como alias en el
      catálogo. Reversible y es lo que hace falta el 90 % de las veces.
    - `mode: 'rewrite'` → reescribe los .cho. Definitivo pero deja el
      vocabulario limpio de verdad.
    """
    body = request.get_json(silent=True) or {}
    into = cp.slugify_tag(body.get("into") or "")
    sources = [s for s in cp.normalize_tags(body.get("from") or []) if s and s != into]
    mode = (body.get("mode") or "alias").lower()
    if not into or not sources:
        abort(400, "Faltan 'into' y 'from'")
    if mode not in ("alias", "rewrite"):
        abort(400, "mode debe ser 'alias' o 'rewrite'")

    catalog = cp.load_tag_catalog(SONGS_DIR)
    changed = 0
    if mode == "rewrite":
        usage = _tag_usage()
        # Una canción puede llevar varias de las fundidas: se toca una sola vez.
        by_path: Dict[str, dict] = {}
        for src in sources:
            for song in usage.get(src, []):
                by_path[song["path"]] = song
        for path_str, song in by_path.items():
            tags = [into if t in sources else t
                    for t in cp.normalize_tags(song.get("tags") or [])]
            if _write_song_tags(safe_relpath(path_str), cp.normalize_tags(tags)):
                changed += 1
        for src in sources:
            catalog.pop(src, None)
    else:
        entry = dict(catalog.get(into) or {})
        alias = set(entry.get("alias") or []) | set(sources)
        entry["alias"] = sorted(a for a in alias if a != into)
        entry.setdefault("label", cp.pretty_tag_label(into))
        catalog[into] = entry
        for src in sources:
            catalog.pop(src, None)

    cp.save_tag_catalog(SONGS_DIR, catalog)
    return jsonify({"ok": True, "changed": changed, "mode": mode, "tags": _tag_rows()})


@app.route("/api/songs/bulk-tags", methods=["POST"])
def api_songs_bulk_tags():
    """Añade y/o quita etiquetas en varias canciones de golpe.

    Body: {paths: [...], add: [...], remove: [...], replace?: bool}
    `replace` deja EXACTAMENTE las de `add` (para "reetiquetar" un bloque).
    """
    body = request.get_json(silent=True) or {}
    paths = body.get("paths") or []
    add = cp.normalize_tags(body.get("add") or [])
    remove = set(cp.normalize_tags(body.get("remove") or []))
    replace = bool(body.get("replace"))
    if not paths or (not add and not remove and not replace):
        abort(400, "Faltan 'paths' y algo que hacer ('add' / 'remove' / 'replace')")

    results = []
    for path_str in paths:
        try:
            p = safe_relpath(path_str)
            if replace:
                tags = list(add)
            else:
                current = parse_cho_metadata(p.read_text(encoding="utf-8")).get("tags") or []
                tags = [t for t in current if t not in remove]
                tags += [t for t in add if t not in tags]
            changed = _write_song_tags(p, tags)
            results.append({"path": path_str, "ok": True, "changed": changed, "tags": tags})
        except Exception as e:  # noqa: BLE001 — se reporta por fila
            results.append({"path": path_str, "ok": False, "error": str(e)})
    return jsonify({"ok": True, "results": results, "tags": _tag_rows()})


# Palabras que no dicen nada al emparejar un título con una etiqueta.
_TAG_STOPWORDS = {
    "de", "del", "la", "el", "los", "las", "un", "una", "y", "o", "a", "al",
    "en", "con", "por", "para", "que", "es", "mi", "tu", "su", "se", "no",
    "señor", "dios", "canto", "cancion",
}


def _tag_words(text: str) -> set:
    return {w for w in re.split(r"[^a-z0-9]+", cp.slugify_tag(text).replace("-", " "))
            if len(w) > 2 and w not in _TAG_STOPWORDS}


@app.route("/api/tags/suggest")
def api_tags_suggest():
    """Sugiere etiquetas para una canción que se está importando.

    Tres señales, de más a menos fiable:
      1. el nombre (o un alias) de una etiqueta aparece en el título
      2. la etiqueta es habitual en la categoría de destino
      3. el nombre de la etiqueta aparece en la letra

    Nunca inventa etiquetas nuevas: solo propone las que YA existen. Inventar
    vocabulario automáticamente es justo lo que degenera un sistema de
    etiquetas libres.
    """
    title = request.args.get("title", "")
    category = (request.args.get("category") or "").upper()[:1]
    content = request.args.get("content", "")[:4000]
    limit = min(int(request.args.get("limit") or 6), 20)

    rows = _tag_rows()
    if not rows:
        return jsonify({"suggestions": []})

    usage = _tag_usage()
    title_words = _tag_words(title)
    content_words = _tag_words(content) if content else set()

    suggestions = []
    for row in rows:
        if row["count"] == 0:
            continue
        names = [row["slug"], row["label"]] + list(row["alias"])
        name_words = set()
        for n in names:
            name_words |= _tag_words(n)
        if not name_words:
            continue

        score, reasons = 0.0, []
        if name_words & title_words:
            score += 10
            reasons.append("aparece en el título")
        if category:
            in_cat = sum(1 for s in usage.get(row["slug"], [])
                         if s["category_letter"] == category)
            if in_cat:
                # Cuánto de esta etiqueta vive en esta categoría (0..1).
                score += 4 * (in_cat / max(row["count"], 1)) + min(in_cat, 5) * 0.4
                reasons.append(f"habitual en {category} ({in_cat})")
        if content_words and (name_words & content_words):
            score += 2
            reasons.append("aparece en la letra")
        if score <= 0:
            continue
        suggestions.append({
            "slug": row["slug"], "label": row["label"], "emoji": row["emoji"],
            "count": row["count"], "score": round(score, 2),
            "reason": " · ".join(reasons),
        })

    suggestions.sort(key=lambda x: (-x["score"], -x["count"], x["label"].lower()))
    return jsonify({"suggestions": suggestions[:limit]})


# ─────────── API: doceacordes.es ─────────── #

# Pool para calentar la cache de doceacordes sin bloquear el request. Pocos
# workers a propósito: no queremos martillear el servidor de doceacordes.
_PREFETCH_POOL = ThreadPoolExecutor(max_workers=4, thread_name_prefix="doce-prefetch")
_prefetch_inflight: set = set()
_prefetch_lock = threading.Lock()


def _prefetch_quiet(doce_id: str) -> None:
    """Descarga a cache ignorando errores; evita duplicar descargas en curso."""
    with _prefetch_lock:
        if doce_id in _prefetch_inflight:
            return
        _prefetch_inflight.add(doce_id)
    try:
        da.prefetch(doce_id)
    except Exception:
        pass
    finally:
        with _prefetch_lock:
            _prefetch_inflight.discard(doce_id)


@app.route("/api/doce/list")
def api_doce_list():
    """Lista todas las canciones del índice JSON, enriquecidas con match en repo."""
    items = da.doce_items()
    repo_songs = list_repo_songs()
    # Índice repo por título normalizado para detectar duplicados rápido
    repo_by_norm: Dict[str, dict] = {}
    for r in repo_songs:
        for k in title_keys(r["title"]):
            repo_by_norm.setdefault(k, r)

    out = []
    for entry in items:
        r = best_match(title_keys(entry["title"]), repo_by_norm)
        out.append({
            "id": entry["id"],
            "title": entry.get("title", ""),
            "artist": entry.get("artist", ""),
            "subtitle": entry.get("subtitle", ""),
            "url": entry.get("url", ""),
            "in_repo": bool(r),
            "repo_path": r["path"] if r else None,
            "repo_category": r["category_letter"] if r else None,
        })
    return jsonify({"items": out, "categories": list_categories()})


@app.route("/api/doce/preview")
def api_doce_preview():
    doce_id = request.args.get("id", "").strip()
    if not doce_id:
        abort(400, "Falta id")
    force = request.args.get("force") == "1"
    include_meta = request.args.get("meta", "1") != "0"
    try:
        content, meta = da.fetch_and_adapt(
            doce_id, use_cache=not force, include_meta=include_meta,
        )
    except Exception as e:
        abort(502, f"Error descargando doceacordes id={doce_id}: {e}")
    entry = da.get_entry(doce_id) or {}
    # Sugerir slug y número
    suggested_slug = d2c.slugify(d2c.pretty_title_case(meta.get("title") or entry.get("title", "")))
    suggested_number = None
    cat_letter = request.args.get("category", "").upper().strip()
    hint_raw = request.args.get("position_hint", "").strip()
    hint = int(hint_raw) if hint_raw.isdigit() else None
    if cat_letter:
        cat = next((c for c in list_categories() if c["letter"] == cat_letter), None)
        if cat:
            suggested_number = preferred_number(SONGS_DIR / cat["folder"], hint,
                                                set(reserved_numbers_for(cat_letter)))
    extras = parse_extra_meta(content)
    return jsonify({
        "id": doce_id,
        "entry": entry,
        "content": content,
        "meta": meta,
        "extras": extras,
        "suggested_slug": suggested_slug,
        "suggested_number": suggested_number,
    })


@app.route("/api/doce/prefetch", methods=["POST"])
def api_doce_prefetch():
    """Calienta la cache de doceacordes para unos ids, en segundo plano.

    El front lo llama con los ids visibles de la lista, así que cuando el
    usuario pulsa "Ver" el .cho y el HTML ya están en disco y el preview es
    instantáneo en vez de esperar dos descargas.
    """
    body = request.get_json(silent=True) or {}
    ids = [str(i).strip() for i in (body.get("ids") or []) if str(i).strip()]
    if not ids:
        return jsonify({"ok": True, "queued": 0})
    ids = ids[:40]
    for doce_id in ids:
        _PREFETCH_POOL.submit(_prefetch_quiet, doce_id)
    return jsonify({"ok": True, "queued": len(ids)})


@app.route("/api/doce/suggest-number")
def api_doce_suggest_number():
    """Devuelve un número sugerido (primer hueco libre, o el hint si está libre)."""
    cat_letter = request.args.get("category", "").upper().strip()
    cat = next((c for c in list_categories() if c["letter"] == cat_letter), None)
    if not cat:
        abort(404, "Categoría no encontrada")
    folder = SONGS_DIR / cat["folder"]
    hint_raw = request.args.get("position_hint", "").strip()
    hint = int(hint_raw) if hint_raw.isdigit() else None
    reserved = reserved_numbers_for(cat_letter)
    num = preferred_number(folder, hint, set(reserved))
    return jsonify({"category": cat_letter, "next_number": num,
                    "reserved_count": len(reserved)})


@app.route("/api/doce/suggest-numbers", methods=["POST"])
def api_doce_suggest_numbers():
    """Reparte números libres a varias canciones de una misma categoría.

    Body: {category, items: [{doce_id, position_hint?}]}

    No vale llamar N veces a /suggest-number: todas verían el mismo primer
    hueco libre (ninguna se ha escrito todavía en disco) y al importar el lote
    chocarían entre ellas. Aquí se reservan a la vez, sin repetir.
    """
    body = request.get_json(silent=True) or {}
    cat_letter = (body.get("category") or "").upper().strip()
    cat = next((c for c in list_categories() if c["letter"] == cat_letter), None)
    if not cat:
        abort(404, "Categoría no encontrada")
    folder = SONGS_DIR / cat["folder"]
    used = set(used_numbers(folder))
    # Apalabrados por el docx: se saltan al buscar hueco, pero un hint explícito
    # sí puede reclamarlos (es la propia canción del cantoral pidiendo su sitio).
    reserved = set(reserved_numbers_for(cat_letter))

    numbers: Dict[str, int] = {}
    for it in (body.get("items") or []):
        doce_id = str(it.get("doce_id") or "").strip()
        if not doce_id:
            continue
        hint = it.get("position_hint")
        if isinstance(hint, int) and hint > 0 and hint not in used:
            num = hint
        else:
            num = 1
            while num in used or num in reserved:
                num += 1
        used.add(num)
        numbers[doce_id] = num
    return jsonify({"category": cat_letter, "numbers": numbers})


@app.route("/api/doce/import", methods=["POST"])
def api_doce_import():
    """Importa canciones desde doceacordes.es.

    Body: {items: [{doce_id, category_letter, number?, slug?, force_refresh?}]}
    """
    body = request.get_json(silent=True) or {}
    items = body.get("items") or []
    if not isinstance(items, list) or not items:
        abort(400, "Falta items")

    # Las descargas se calientan en paralelo antes de empezar; el bucle de abajo
    # sigue siendo secuencial (los números de archivo dependen de lo ya escrito),
    # pero ya encuentra todo en cache. Importar 10 canciones pasa de ~14 s a ~2 s.
    if len(items) > 1:
        to_warm = [
            str(it.get("doce_id")).strip() for it in items
            if it.get("doce_id") and not it.get("force_refresh") and not it.get("content")
        ]
        if len(to_warm) > 1:
            list(_PREFETCH_POOL.map(_prefetch_quiet, to_warm))

    results = []
    for it in items:
        doce_id = str(it.get("doce_id") or "").strip()
        cat_letter = (it.get("category_letter") or "").upper().strip()
        force = bool(it.get("force_refresh"))
        try:
            if not doce_id:
                raise ValueError("Falta doce_id")
            if not cat_letter:
                raise ValueError("Falta category_letter")
            cat = next((c for c in list_categories() if c["letter"] == cat_letter), None)
            if not cat:
                raise ValueError(f"Categoría {cat_letter} no encontrada")
            folder = SONGS_DIR / cat["folder"]
            folder.mkdir(exist_ok=True)

            include_meta = it.get("include_meta", True)
            content, meta = da.fetch_and_adapt(
                doce_id, use_cache=not force, include_meta=include_meta,
            )

            # Si el cliente resolvió un conflicto de tono (transponiendo el
            # contenido), respetamos el .cho que nos envía en lugar del original.
            override = it.get("content")
            if isinstance(override, str) and override.strip():
                content = override

            title = meta.get("title") or (da.get_entry(doce_id) or {}).get("title") or f"cancion-{doce_id}"
            slug = it.get("slug") or d2c.slugify(d2c.pretty_title_case(title))
            slug = re.sub(r"[^a-z0-9_]+", "_", slug.lower()).strip("_") or "cancion"

            num = it.get("number")
            if not (isinstance(num, int) and num > 0):
                hint = it.get("position_hint")
                hint_int = hint if (isinstance(hint, int) and hint > 0) else None
                num = preferred_number(folder, hint_int,
                                       set(reserved_numbers_for(cat_letter)))
            fname = f"{num:02d}.{slug}.cho"
            fpath = folder / fname
            if fpath.exists():
                raise FileExistsError(f"Ya existe {fname}")
            fpath.write_text(content, encoding="utf-8")
            song_tags = cp.normalize_tags(
                list(it.get("tags") or []) + (body.get("tags") or []))
            if song_tags:
                _write_song_tags(fpath, song_tags)
            results.append({
                "doce_id": doce_id,
                "ok": True,
                "tags": song_tags,
                "path": str(fpath.relative_to(REPO_DIR)),
                "title": title,
            })
        except Exception as e:
            results.append({"doce_id": doce_id, "ok": False, "error": str(e)})
    return jsonify({"results": results})


# ─────────── API: reordenar y build-json ─────────── #


@app.route("/api/category/slots")
def api_category_slots():
    """Devuelve la representación 'con huecos' de una categoría: lista de
    `{number, filename}` donde filename es null en los slots vacíos."""
    letter = request.args.get("category", "").upper().strip()
    cat = next((c for c in list_categories() if c["letter"] == letter), None)
    if not cat:
        abort(404, "Categoría no encontrada")
    folder = SONGS_DIR / cat["folder"]
    by_num: Dict[int, str] = {}
    zero: List[str] = []         # nº 0: las especiales (puede haber varias)
    unnumbered: List[str] = []
    duplicated: List[str] = []   # número repetido: van al final para darles uno
    for p in sorted(folder.glob("*.cho")):
        n = _num_of(p.name)
        if n is None:
            unnumbered.append(p.name)
        elif n == 0:
            zero.append(p.name)
        elif n in by_num:
            duplicated.append(p.name)
        else:
            by_num[n] = p.name
    slots: List[dict] = []
    if by_num:
        max_num = max(by_num)
        for n in range(1, max_num + 1):
            slots.append({"number": n, "filename": by_num.get(n)})
    # Repetidos y sin numerar, al final
    for fn in duplicated:
        slots.append({"number": None, "filename": fn, "dup": _num_of(fn)})
    for fn in unnumbered:
        slots.append({"number": None, "filename": fn})
    return jsonify({"category": letter, "slots": slots, "zero": zero})


@app.route("/api/category/number-map")
def api_category_number_map():
    """Mapa de números 1..N de una categoría para el selector visual.

    Cada entrada: {number, state, title}
      - state 'used'     → ya hay un .cho con ese número
      - state 'reserved' → libre en disco, pero es el sitio de una canción del
                           docx que todavía no se ha importado
      - state 'free'     → se puede usar
    Devuelve además `suggested`: el primer 'free'.
    """
    letter = request.args.get("category", "").upper().strip()
    cat = next((c for c in list_categories() if c["letter"] == letter), None)
    if not cat:
        abort(404, "Categoría no encontrada")
    try:
        upto = int(request.args.get("upto", "100"))
    except ValueError:
        upto = 100
    upto = max(20, min(upto, 300))

    folder = SONGS_DIR / cat["folder"]
    used = used_numbers(folder)
    at_end = cat.get("indice_key") == villancicos_api.NAVIDAD
    # Navidad: lo apalabrado es el cantoral de 2008 y el Word de villancicos.
    reserved = (villancicos_api.reserved_numbers(sys.modules[__name__], folder) if at_end
                else reserved_numbers_for(letter))
    titles = {r["number"]: r["title"] for r in list_repo_songs(letter) if r.get("number")}

    top = max([upto] + list(used) + list(reserved))
    entries = []
    for n in range(1, top + 1):
        if n in used:
            entries.append({"number": n, "state": "used",
                            "title": titles.get(n) or used[n]})
        elif n in reserved:
            entries.append({"number": n, "state": "reserved", "title": reserved[n]})
        else:
            entries.append({"number": n, "state": "free", "title": ""})

    suggested = next((e["number"] for e in entries if e["state"] == "free"), top + 1)
    if at_end:
        # Navidad: lo propuesto es el final, no el primer hueco (ver villancicos_api.end_number).
        suggested = villancicos_api.end_number(sys.modules[__name__], folder)
    return jsonify({
        "category": letter,
        "category_title": cat["title"],
        "numbers": entries,
        "suggested": suggested,
        "suggested_at_end": at_end,
        "used_count": len(used),
        "reserved_count": len(reserved),
    })


@app.route("/api/reorder", methods=["POST"])
def api_reorder():
    """Reordena una categoría aceptando huecos.

    Body: {category: "A", order: [<filename> | null, ...], zero?: [<filename>, ...]}
      - Cada índice i (1-based) es el número que tendrá esa canción.
      - `null` = slot vacío (no se asigna ningún archivo a ese número).
      - `zero`: las que van al 0 (las especiales; puede haber varias). Si no
        viene, las que ya están en el 0 se quedan ahí.
      - Compatible con el formato antiguo `order: [filename, ...]` (sin nulls).
    """
    body = request.get_json(silent=True) or {}
    letter = body.get("category", "").upper()
    order = body.get("order", [])
    zero = body.get("zero")
    if not letter or not isinstance(order, list) or not (zero is None or isinstance(zero, list)):
        abort(400, "Falta category u order")
    cat = next((c for c in list_categories() if c["letter"] == letter), None)
    if not cat:
        abort(404, "Categoría no encontrada")
    final_names = _reorder_category(cat, order, zero)
    return jsonify({"ok": True, "category": letter, "new_order": final_names})


def _reorder_category(cat: dict, order: list, zero: Optional[list] = None) -> list:
    """Renumera los .cho de una categoría según `order` (lo usan el admin y la app).

    `zero` son las que van al número 0 (las especiales); si es None, las que ya
    están en el 0 y no aparecen en `order` se quedan en el 0.
    """
    folder = songs_dir() / cat["folder"]
    current = {p.name: p for p in folder.glob("*.cho")}
    # Validar: todos los filenames no-null deben existir y ser únicos
    seen = set()

    def check(item):
        if not isinstance(item, str):
            abort(400, f"Item inválido: {item!r}")
        if item not in current:
            abort(400, f"Archivo no existe: {item}")
        if item in seen:
            abort(400, f"Archivo duplicado en order: {item}")
        seen.add(item)

    for item in order:
        if item is not None:
            check(item)
    if zero is None:
        zero = [fn for fn in sorted(current) if _num_of(fn) == 0 and fn not in seen]
    for item in zero:
        check(item)
    # Crítico: el order debe cubrir TODOS los .cho de la carpeta, si no
    # quedarían archivos con número duplicado tras el rename.
    missing = set(current.keys()) - seen
    if missing:
        abort(400, f"Faltan archivos en order: {sorted(missing)}")
    # Quitar trailing nulls (huecos al final no tienen sentido)
    while order and order[-1] is None:
        order.pop()
    if not order and not zero:
        abort(400, "order vacío")
    # Backup
    if not g.get("taller"):  # en la base de datos, las versiones se guardan solas
        ts = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup_folder = BACKUP_DIR / ts / cat["folder"]
        backup_folder.mkdir(parents=True, exist_ok=True)
        for p in folder.glob("*.cho"):
            shutil.copy2(p, backup_folder / p.name)
    # Paso 1: mover todo a temporales
    tmp_prefix = f".reorder-{int(time.time())}-"
    temp_pairs: List[tuple] = []  # (slot_number, tmp_path, final_name)
    targets = [(idx, fn) for idx, fn in enumerate(order, start=1) if fn is not None]
    targets += [(0, fn) for fn in zero]
    for i, (idx, fn) in enumerate(targets):
        tp = folder / f"{tmp_prefix}{i}"
        (folder / fn).rename(tp)
        temp_pairs.append((idx, tp, _with_number(fn, idx)))
    # Paso 2: renombrar al número final
    final_names: List[Optional[str]] = [None] * len(order)
    for slot, tp, final_name in temp_pairs:
        tp.rename(folder / final_name)
        if slot:
            final_names[slot - 1] = final_name
    return final_names


@app.route("/api/build-json", methods=["POST"])
def api_build_json():
    script = SCRIPTS_DIR / "crear_songs_json.py"
    if not script.exists():
        abort(404, "crear_songs_json.py no encontrado")
    proc = subprocess.run(
        [sys.executable, str(script)],
        capture_output=True, text=True, cwd=str(REPO_DIR),
    )
    return jsonify({
        "ok": proc.returncode == 0,
        "stdout": proc.stdout,
        "stderr": proc.stderr,
        "returncode": proc.returncode,
    })


# ─────────── API: git (estado / commit&push rápido) ─────────── #

def _run_git(args: List[str], timeout: int = 30) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["git", *args],
        capture_output=True, text=True, cwd=str(REPO_DIR), timeout=timeout,
    )


_CONFLICT_RE = re.compile(r"^(<<<<<<< |>>>>>>> )", re.M)


def _conflicted_files() -> List[str]:
    """Archivos con cambios que han quedado con marcas de conflicto de git
    (<<<<<<< / >>>>>>>): pasa cuando al bajarse lo de la nube no se pudieron
    volver a poner encima los cambios sin subir («autostash»). Subirlos tal
    cual metería las marcas en la canción, y de ahí a la app."""
    st = _run_git(["status", "--porcelain"]).stdout
    out = []
    for ln in st.split("\n"):
        if len(ln) < 4 or "D" in ln[:2]:
            continue
        rel = ln[3:].strip().strip('"')
        if " -> " in rel:
            rel = rel.split(" -> ", 1)[1].strip('"')
        if ln[:2] in ("UU", "AA", "DU", "UD"):
            out.append(rel)
            continue
        p = REPO_DIR / rel
        if p.is_file() and p.suffix in (".cho", ".json", ".md", ".txt") and p.stat().st_size < 2_000_000:
            try:
                if _CONFLICT_RE.search(p.read_text(encoding="utf-8", errors="replace")):
                    out.append(rel)
            except OSError:
                pass
    return out


def _git_detail(proc: subprocess.CompletedProcess) -> str:
    """Primera línea útil del error de git, para no tragarnos el motivo real."""
    txt = (proc.stderr or "") + "\n" + (proc.stdout or "")
    lines = [ln.strip() for ln in txt.split("\n")
             if ln.strip() and not ln.strip().startswith("hint:")]
    return lines[0] if lines else ""


# Cambios aquí obligan a reiniciar el contenedor: el código ya está cargado en
# memoria y un git pull no lo recarga solo.
_CODE_PREFIXES = ("scripts/", "Dockerfile", "deploy/")


def _needs_restart(files: List[str]) -> bool:
    return any(f.startswith(_CODE_PREFIXES) for f in files)


@app.route("/api/git/status")
def api_git_status():
    """Estado de git para el indicador de la barra lateral.

    ?fetch=1 → hace `git fetch` antes (para saber si la rama está desfasada).
    Devuelve rama, upstream, ahead/behind y archivos sin commitear.
    """
    try:
        fetched = False
        if request.args.get("fetch") == "1":
            f = _run_git(["fetch", "--quiet"], timeout=25)
            fetched = f.returncode == 0
        branch = _run_git(["rev-parse", "--abbrev-ref", "HEAD"]).stdout.strip()
        # Archivos modificados / nuevos (incluye sin trackear)
        st = _run_git(["status", "--porcelain"]).stdout.rstrip("\n")
        changed = [ln[3:] for ln in st.split("\n") if ln] if st else []
        # ahead / behind respecto al upstream (si lo hay)
        upstream = _run_git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
        ahead = behind = 0
        has_upstream = upstream.returncode == 0
        up_name = upstream.stdout.strip() if has_upstream else None
        if has_upstream:
            counts = _run_git(["rev-list", "--left-right", "--count", "@{u}...HEAD"]).stdout.split()
            if len(counts) == 2:
                behind, ahead = int(counts[0]), int(counts[1])
        return jsonify({
            "ok": True,
            "branch": branch,
            "upstream": up_name,
            "has_upstream": has_upstream,
            "ahead": ahead,
            "behind": behind,
            "dirty": len(changed) > 0,
            "conflicts": _conflicted_files() if changed else [],
            "changed_files": changed,
            "changed_count": len(changed),
            "fetched": fetched,
        })
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)})


def _push_with_rebase(step) -> Dict[str, object]:
    """`git push`; si lo rechazan porque alguien subió antes, se traen sus
    cambios, los nuestros se replantan encima y se reintenta.

    Compartido por «☁️ Subir» del admin y por la API de la app. `step(nombre,
    proc)` apunta cada paso y devuelve si fue bien. Devuelve {ok, branch} y,
    según el caso, `error` (si no ok) o `merged` + `pulled` (archivos que han
    llegado al juntar).
    """
    branch = _run_git(["rev-parse", "--abbrev-ref", "HEAD"]).stdout.strip()
    has_upstream = _run_git(["rev-parse", "--abbrev-ref", "@{u}"]).returncode == 0
    push_args = ["push"] if has_upstream else ["push", "-u", "origin", branch]
    push = _run_git(push_args, timeout=60)
    if step("push", push):
        return {"ok": True, "branch": branch}

    # El caso habitual con diferencia: alguien subió mientras tú editabas.
    # No es un error que deba ver el usuario: se traen sus cambios, los
    # nuestros se replantan encima y se reintenta. Sin esto el admin se
    # queda bloqueado (no puedes subir porque falta descargar, y no puedes
    # descargar porque tienes cambios sin subir).
    stderr = push.stderr or ""
    if not ("rejected" in stderr or "fetch first" in stderr):
        return {"ok": False, "branch": branch,
                "error": "Fallo en git push: " + _git_detail(push)}

    before = _run_git(["rev-parse", "HEAD"]).stdout.strip()
    pull = _run_git(["pull", "--rebase", "--autostash"], timeout=60)
    if not step("pull", pull):
        # Deja el repo como estaba: mejor pedir ayuda que dejarlo a medias.
        _run_git(["rebase", "--abort"])
        return {
            "ok": False, "branch": branch, "rebase_failed": True,
            "error": "Alguien ha tocado las mismas líneas que tú y no se "
                     "puede juntar automáticamente. Bájate el .cho con ⬇ "
                     "para no perder tu trabajo y avisa a David.",
        }
    after = _run_git(["rev-parse", "HEAD"]).stdout.strip()
    pulled = [f for f in _run_git(["diff", "--name-only", before, after]).stdout.split("\n")
              if f.strip()] if before != after else []

    push2 = _run_git(push_args, timeout=60)
    if not step("push2", push2):
        return {"ok": False, "branch": branch,
                "error": "Fallo en git push: " + _git_detail(push2)}
    return {"ok": True, "branch": branch, "merged": True, "pulled": pulled}


@app.route("/api/git/commit", methods=["POST"])
def api_git_commit():
    """Commit + push rápido de los cambios actuales.

    Body: {message}. Hace `git add -A`, commit y push al upstream (o a la rama
    actual en origin si no hay upstream configurado).
    """
    body = request.get_json(silent=True) or {}
    message = (body.get("message") or "").strip()
    if not message:
        abort(400, "Falta el mensaje del commit")
    steps = []

    def step(name, proc):
        steps.append({
            "step": name, "returncode": proc.returncode,
            "stdout": proc.stdout, "stderr": proc.stderr,
        })
        return proc.returncode == 0

    try:
        bad = _conflicted_files()
        if bad:
            return jsonify({"ok": False, "steps": steps, "conflicts": bad,
                            "error": "No se sube: " + ", ".join(Path(b).name for b in bad[:5])
                                     + (" y más" if len(bad) > 5 else "")
                                     + " tiene marcas de conflicto (<<<<<<< / >>>>>>>), de cuando se "
                                       "bajaron cambios de la nube encima de los tuyos. Ábrela, quédate "
                                       "con lo bueno, borra las líneas de las marcas y vuelve a subir."}), 409
        add = _run_git(["add", "-A"])
        if not step("add", add):
            return jsonify({"ok": False, "steps": steps,
                            "error": "Fallo en git add: " + _git_detail(add)}), 500
        commit = _run_git(["commit", "-m", message])
        # "nothing to commit" no es un error fatal que debamos esconder
        step("commit", commit)
        if commit.returncode != 0 and "nothing to commit" not in (commit.stdout + commit.stderr):
            return jsonify({"ok": False, "steps": steps,
                            "error": "Fallo en git commit: " + _git_detail(commit)}), 500
        res = _push_with_rebase(step)
        if not res["ok"]:
            return jsonify({"ok": False, "steps": steps, "error": res["error"]}), 500
        if not res.get("merged"):
            return jsonify({"ok": True, "steps": steps, "branch": res["branch"]})
        return jsonify({"ok": True, "steps": steps, "branch": res["branch"],
                        "merged": True, "pulled_count": len(res["pulled"]),
                        "needs_restart": _needs_restart(res["pulled"])})
    except Exception as e:
        return jsonify({"ok": False, "steps": steps, "error": str(e)}), 500


@app.route("/api/git/pull", methods=["POST"])
def api_git_pull():
    """Descarga las novedades de la nube.

    Con el árbol limpio es un fast-forward y ya. Si hay cambios locales no se
    hace por las buenas (podría confundir a quien esté editando), pero con
    `force` se apartan, se descarga y se vuelven a poner encima: así nadie se
    queda atascado sin poder ni subir ni bajar.
    """
    body = request.get_json(silent=True) or {}
    force = bool(body.get("force")) or request.args.get("force") == "1"
    try:
        dirty = bool(_run_git(["status", "--porcelain"]).stdout.strip())
        if dirty and not force:
            return jsonify({
                "ok": False,
                "dirty": True,
                "can_force": True,
                "error": "Tienes cambios sin subir a la nube.",
            }), 409
        before = _run_git(["rev-parse", "HEAD"]).stdout.strip()
        args = ["pull", "--rebase", "--autostash"] if dirty else ["pull", "--ff-only"]
        pull = _run_git(args, timeout=60)
        if pull.returncode != 0:
            _run_git(["rebase", "--abort"])
            return jsonify({"ok": False,
                            "error": "No se pudo descargar: " + _git_detail(pull)}), 500
        after = _run_git(["rev-parse", "HEAD"]).stdout.strip()
        files = []
        if before != after:
            diff = _run_git(["diff", "--name-only", before, after]).stdout
            files = [f for f in diff.split("\n") if f.strip()]
        reloading = editor_api.recargar_si_cambia_el_codigo(files)
        return jsonify({
            "ok": True,
            "changed": before != after,
            "files": files,
            "count": len(files),
            "needs_restart": _needs_restart(files) and not reloading,
            "reloading": reloading,
        })
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


# ─────────── 📱 API para la app (/api/app/*) ─────────── #
#
# El editor de canciones de la app habla con estas rutas. La app no guarda
# ningún secreto: manda el ID token de Firebase de quien ha iniciado sesión y
# aquí se comprueba que es administrador del cantoral (users/<uid>/isAdmin =
# true en la Realtime Database). Sin dependencias ni service account: la firma
# del token la valida Firebase al usarlo nosotros en la consulta.

_APP_UID_RX = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
_APP_TOKEN_TTL = 300          # segundos que vale un «sí, es admin»
_APP_TOKEN_MAX_CHARS = 8192   # un ID token ronda 1 kB; más que esto no lo es
_APP_FIREBASE_TIMEOUT = 8
_APP_MAX_JSON_BYTES = 2 * 1024 * 1024
_APP_MAX_SONG_CHARS = 120000  # como /api/song/ai-correct
_APP_CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
}
_GIT_LOCK_WAIT = 1.0          # espera antes de reintentar si git tiene el índice cogido

# sha256(token) → (caduca, usuario). Nunca el token: ni aquí ni en un log.
_app_token_cache: Dict[str, tuple] = {}
_app_token_lock = threading.Lock()
# Escribir el .cho y hacer su commit va de uno en uno (dentro de este proceso).
_app_write_lock = threading.Lock()


class AppAuthError(Exception):
    """El token no vale para la API de la app. `code` es el HTTP a devolver."""

    def __init__(self, code: int, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def _one_line(value, limit: int = 120) -> str:
    """Texto de fuera → una sola línea corta (para un mensaje de commit)."""
    return re.sub(r"\s+", " ", str(value or "")).strip()[:limit]


def _jwt_claims(token: str) -> dict:
    """Payload del JWT SIN verificar la firma: solo sirve para saber por quién
    preguntar. Lo que diga no vale nada hasta que Firebase acepte el token."""
    parts = token.split(".")
    try:
        if len(parts) != 3:
            raise ValueError("no es un JWT")
        raw = parts[1] + "=" * (-len(parts[1]) % 4)
        claims = json.loads(base64.urlsafe_b64decode(raw.encode("ascii")))
    except Exception:
        raise AppAuthError(401, "Sesión no válida") from None
    if not isinstance(claims, dict):
        raise AppAuthError(401, "Sesión no válida")
    return claims


def _http_get(url: str, timeout: float) -> tuple:
    """GET → (status, cuerpo). Un 4xx/5xx no lanza: se devuelve su status."""
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def verify_app_admin(token: str) -> Dict[str, object]:
    """ID token de Firebase → {uid, email, name, exp} si es admin del cantoral.

    Si no, AppAuthError. Se le pregunta a Firebase por users/<uid>/isAdmin
    usando el propio token (?auth=): si el token es falso o está caducado,
    Firebase contesta 401, y si es bueno pero la cuenta no es admin, el valor
    no es `true`. Los tests cambian esta función por una falsa (no hay red).
    """
    claims = _jwt_claims(token)
    uid = str(claims.get("user_id") or claims.get("sub") or "")
    if not _APP_UID_RX.match(uid):
        raise AppAuthError(401, "Sesión no válida")
    _load_env_once()
    base = (os.environ.get("FIREBASE_URL") or "").strip().rstrip("/")
    if not base:
        raise AppAuthError(503, "El servidor del cantoral no tiene FIREBASE_URL configurada "
                                "y no puede comprobar quién eres. Avisa a quien lo mantiene.")
    url = f"{base}/users/{uid}/isAdmin.json?auth=" + urllib.parse.quote(token, safe="")
    try:
        status, body = _http_get(url, _APP_FIREBASE_TIMEOUT)
    except Exception:
        # Sin el detalle del error: la URL lleva el token y no debe salir de aquí.
        raise AppAuthError(502, "No se ha podido comprobar la sesión con Firebase. "
                                "Inténtalo otra vez.") from None
    if status in (401, 403):
        raise AppAuthError(401, "Sesión no válida")
    if status != 200:
        raise AppAuthError(502, f"Firebase ha respondido {status} al comprobar la sesión.")
    try:
        is_admin = json.loads(body.decode("utf-8")) is True
    except Exception:
        is_admin = False
    if not is_admin:
        raise AppAuthError(403, "Tu cuenta no es administradora del cantoral")
    return {"uid": uid, "email": _one_line(claims.get("email")),
            "name": _one_line(claims.get("name")), "exp": claims.get("exp")}


def _app_user() -> Dict[str, object]:
    """Usuario (admin) de la petición, o corta con 401/403/502/503."""
    scheme, _, token = (request.headers.get("Authorization") or "").partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token:
        abort(401, "Falta la sesión: inicia sesión en la app")
    if len(token) > _APP_TOKEN_MAX_CHARS:
        abort(401, "Sesión no válida")
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.time()
    with _app_token_lock:
        hit = _app_token_cache.get(digest)
    if hit and hit[0] > now:
        return hit[1]
    try:
        user = dict(verify_app_admin(token))
    except AppAuthError as e:
        abort(e.code, e.message)
    # Solo se recuerdan los «sí», y nunca más allá de lo que dura el token.
    expires = now + _APP_TOKEN_TTL
    exp = user.pop("exp", None)
    if isinstance(exp, (int, float)) and not isinstance(exp, bool):
        expires = min(expires, float(exp))
    with _app_token_lock:
        for old in [k for k, v in _app_token_cache.items() if v[0] <= now]:
            del _app_token_cache[old]
        _app_token_cache[digest] = (expires, user)
    return user


@app.before_request
def _app_api_gate():
    if not request.path.startswith(APP_API_PREFIX):
        return None
    if request.method == "OPTIONS":
        # Preflight de CORS: el navegador lo manda sin el token.
        return Response(status=204)
    g.app_user = _app_user()
    # Preguntar por un trabajo no necesita el cantoral.
    if "taller" in app.extensions and not request.path.startswith(APP_API_PREFIX + "job/"):
        g.taller = app.extensions["taller"]()
    return None


@app.teardown_request
def _app_api_close(_exc):
    taller = g.pop("taller", None)
    if taller:
        taller.cierra()


@app.after_request
def _app_api_cors(resp):
    # La app también corre como web, desde otro origen. Va en todas las
    # respuestas de /api/app/ (también los errores) o el navegador no deja
    # leer ni el mensaje. No hay cookies de por medio: el «*» no abre nada.
    if request.path.startswith(APP_API_PREFIX):
        for name, value in _APP_CORS_HEADERS.items():
            resp.headers[name] = value
    return resp


def _app_json() -> dict:
    """Cuerpo JSON de una petición de la app (un objeto), con tope de tamaño."""
    if (request.content_length or 0) > _APP_MAX_JSON_BYTES:
        abort(413, "Petición demasiado grande")
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        abort(400, "El cuerpo debe ser un objeto JSON")
    return body


def _app_who() -> str:
    user = g.app_user
    return _one_line(user.get("email") or user.get("name") or user.get("uid") or "app")


def _app_category(value) -> Optional[dict]:
    """Categoría por su clave de Firebase («ofertorio») o por su letra («E»)."""
    raw = str(value or "").strip()
    if not raw:
        return None
    cats = list_categories()
    return (next((c for c in cats if (c["indice_key"] or "").lower() == raw.lower()), None)
            or next((c for c in cats if c["letter"] == raw.upper()), None))


def _git_retry_lock(args: List[str], timeout: int = 30) -> subprocess.CompletedProcess:
    """Como _run_git, pero si git tiene el índice cogido (index.lock) espera un
    momento y reintenta una vez. gunicorn lleva dos workers: el candado de
    arriba no los separa, y pueden coincidir dos git a la vez."""
    proc = _run_git(args, timeout=timeout)
    if proc.returncode != 0 and "index.lock" in ((proc.stderr or "") + (proc.stdout or "")):
        time.sleep(_GIT_LOCK_WAIT)
        proc = _run_git(args, timeout=timeout)
    return proc


def _app_commit_push(path: Path, message: str) -> Dict[str, object]:
    """Commit SOLO de ese archivo + push → {committed, pushed, warning?}.

    Nunca lanza: cuando se llama, el .cho ya está guardado en el servidor, y si
    git falla lo llevará el siguiente «☁️ Subir» del admin (que hace add -A).
    Para quien edita desde la app eso no es un error, es un aviso.
    """
    rel = str(path.relative_to(REPO_DIR))
    out: Dict[str, object] = {"committed": False, "pushed": False}
    later = " Está guardada en el servidor y se subirá con el próximo «☁️ Subir» del admin."
    try:
        add = _git_retry_lock(["add", "--", rel])
        if add.returncode != 0:
            out["warning"] = f"No se ha podido hacer el commit ({_git_detail(add)})." + later
            return out
        pending = _run_git(["status", "--porcelain", "--", rel])
        if pending.returncode == 0 and not pending.stdout.strip():
            return out  # el archivo ya está commiteado tal cual: nada que hacer
        # Con la ruta: aunque hubiera otras cosas preparadas, solo entra este archivo.
        commit = _git_retry_lock(["commit", "-m", message, "--", rel])
        if commit.returncode != 0:
            out["warning"] = f"No se ha podido hacer el commit ({_git_detail(commit)})." + later
            return out
        out["committed"] = True
        res = _push_with_rebase(lambda _name, proc: proc.returncode == 0)
        if res["ok"]:
            out["pushed"] = True
        else:
            # El mensaje de «☁️ Subir» habla de botones del admin; aquí, uno propio.
            why = ("lo que hay en la nube choca con lo del servidor" if res.get("rebase_failed")
                   else _one_line(res.get("error")))
            out["warning"] = f"Todavía no se ha podido subir a la nube ({why})." + later
    except Exception as e:  # git que no responde, que no está…
        out["warning"] = f"No se ha podido subir a la nube ({_one_line(e)})." + later
    return out


_APP_VERBOS = {"edita": "Cambia", "nueva": "Nueva", "reordena": "Reordena"}


def _app_publish(path: Path, verbo: str, que: str) -> Dict[str, object]:
    """Lo que se acaba de escribir en `path`, publicado → {committed, pushed, …}.

    En la base de datos, si no se puede no se ha guardado nada: es un error, y la
    app conserva lo suyo. `foto` es la versión en la que ya está: con ella la app
    pide el catálogo sin esperar a que caduque el que tiene la red de Vercel.
    """
    taller = g.get("taller")
    if not taller:
        return _app_commit_push(path, f"app: {verbo} «{que}» ({_app_who()})")
    # El nombre, no el correo: acaba en el historial público del repositorio.
    quien = _one_line(g.app_user.get("name"), 60) or "Desde la app"
    hecho = taller.publica(quien, f"{_APP_VERBOS[verbo]}: {que}")
    if hecho is False:
        abort(503, "Justo ahora alguien ha guardado otro cambio ahí. Prueba otra vez.")
    if hecho:
        app.extensions["publicado"]()
    return {"committed": bool(hecho), "pushed": True, "foto": taller.cantoral.foto()}


@app.route("/api/app/status")
def api_app_status():
    """¿Puede esta cuenta editar? + lo que el editor necesita para arrancar.

    `categories[].key` es la clave de la categoría en Firebase (songs/data,
    la de indice.json) y `letter` la de su carpeta: /api/app/song/* admiten las
    dos. Solo salen las categorías que tienen ambas.
    """
    user = g.app_user
    return jsonify({
        "ok": True,
        "ai": ai_review.is_configured(),
        "user": {"email": user.get("email") or "", "name": user.get("name") or ""},
        "categories": [{"letter": c["letter"], "title": c["title"], "key": c["indice_key"]}
                       for c in list_categories() if c["indice_key"]],
    })


def _apply_app_edition(ed: dict, force: bool):
    """sync.apply_edition sobre el repo, SIN escribir (dry_run): el cálculo es el
    del sync; el backup y la escritura los pone el admin. Una edición con campos
    que no se dejan aplicar (un enlace que no es ni texto ni {label, url}…) es
    culpa de quien la manda: 400, no un 500."""
    cat_map = sync.load_category_letter_map(indice_json()) if indice_json().exists() else {}
    try:
        return sync.apply_edition(ed, songs_dir(), cat_map, dry_run=True, force=force)
    except Exception as e:
        abort(400, f"La edición no se puede aplicar ({_one_line(e)})")


# El catálogo de la app lleva el título con el número del fichero delante
# («03. Parenostre»: lo pone crear_songs_json.py). Si llega así desde la app,
# no es parte del título: en el .cho saldría y el JSON diría «03. 03. …».
_TITLE_NUMBER_RX = re.compile(r"^\s*\d+\s*\.\s*")
_TITLE_DIRECTIVE_RX = re.compile(r"^(\{\s*(?:title|t)\s*:\s*)\d+\s*\.\s*", re.I | re.M)


def _strip_app_title_number(ed: dict) -> None:
    for key in ("titleNew", "titleOld"):
        if isinstance(ed.get(key), str):
            ed[key] = _TITLE_NUMBER_RX.sub("", ed[key]).strip()
    for key in ("contentNew", "contentOld"):
        if isinstance(ed.get(key), str):
            ed[key] = _TITLE_DIRECTIVE_RX.sub(r"\1", ed[key])


@app.route("/api/app/song/save", methods=["POST"])
def api_app_song_save():
    """Guarda una canción editada en la app: .cho + commit + push.

    Body: una «edición» como las de Firebase `songs/ediciones` ({filename,
    category, titleOld/titleNew, contentOld/contentNew, …}) y, opcional,
    `force: true`. Se aplica con la MISMA función que el sync
    (sync.apply_edition), así que el .cho queda igual por los dos caminos.
    """
    ed = _app_json()
    filename = str(ed.get("filename") or "").strip()
    if not filename or not str(ed.get("category") or "").strip():
        abort(400, "Falta filename o category")
    # El nombre viene de fuera: un .cho suelto, nunca una ruta.
    if (Path(filename).name != filename or "\\" in filename
            or not filename.lower().endswith(".cho")):
        abort(400, "filename no válido")
    for field in ("contentOld", "contentNew"):
        value = ed.get(field)
        if value is not None and not isinstance(value, str):
            abort(400, f"{field} debe ser un texto")
        if value and len(value) > _APP_MAX_SONG_CHARS:
            abort(413, "Demasiado largo para una canción")
    force = ed.get("force") is True
    _strip_app_title_number(ed)

    with _app_write_lock:
        res = _apply_app_edition(ed, force)
        if res.status == "conflict":
            # ¿Un reintento (se perdió la respuesta, no la petición)? Entonces el
            # .cho ya está como la app lo quiere dejar: forzar no cambiaría nada,
            # así que no hay conflicto que enseñar ni cambio ajeno que machacar.
            forced = _apply_app_edition(ed, True)
            if forced.status == "skipped":
                res = forced
        if res.status == "not_found":
            abort(404, res.message)
        if res.status == "conflict":
            return jsonify({
                "error": "La canción ha cambiado en el servidor desde que la abriste. "
                         "Vuelve a cargarla, o guarda de todas formas para quedarte con tu versión.",
                "conflict": True,
            }), 409
        path = safe_relpath(str(res.path.relative_to(repo_dir())))
        if res.status == "ok":
            if not g.get("taller"):
                backup_file(path)
            path.write_text(res.new_text, encoding="utf-8")
        title = _one_line(cp.parse_basic_meta(res.new_text)["title"] or path.stem)
        # También si no cambia nada: puede quedar un guardado anterior sin commitear.
        git = _app_publish(path, "edita", title)
    return jsonify({"ok": True, "path": str(path.relative_to(repo_dir())),
                    "filename": path.name, "unchanged": res.status == "skipped", **git})


@app.route("/api/app/category/reorder", methods=["POST"])
def api_app_category_reorder():
    """Reordena una categoría desde la app: renumera los .cho + commit + push.

    Body: {category (clave o letra), order: [filename, …]} con TODAS las
    canciones de la categoría en el orden nuevo. Devuelve `new_order` (los
    nombres ya renumerados).
    """
    body = _app_json()
    order = body.get("order")
    if not isinstance(order, list) or not order:
        abort(400, "Falta order")
    cat = _app_category(body.get("category"))
    if not cat:
        abort(404, "Categoría no encontrada")
    with _app_write_lock:
        final_names = _reorder_category(cat, list(order))
        git = _app_publish(songs_dir() / cat["folder"], "reordena", _one_line(cat["title"]))
    return jsonify({"ok": True, "category": cat["letter"], "new_order": final_names, **git})


@app.route("/api/app/song/convert", methods=["POST"])
def api_app_song_convert():
    """Texto pegado (acordes encima, ChordPro o letra sola) → ChordPro.

    Body: {text, format?}. Lo mismo que la vista previa de «✨ Añadir canción»
    ({format, meta, cho, notes, stats, duplicate}), sin escribir nada.
    """
    return jsonify(_convert_pasted_text(_app_json()))


@app.route("/api/app/song/fetch-url", methods=["POST"])
def api_app_song_fetch_url():
    """Enlace → canción en ChordPro, lista para el editor de la app.

    Body: {url}. Responde {source, title, cho, meta, notes}:
      - doceacordes (`doceacordes.es/cancion/<id>`): con su conversor propio,
        el mismo de la pestaña 🎵 del admin. Sin IA.
      - una web con formato conocido (texto con acordes): el conversor de
        «✨ Añadir canción». Sin IA.
      - lo demás (foto, PDF o web cualquiera): lo lee la IA, si está.
    """
    body = _app_json()
    try:
        got = wi.from_url(str(body.get("url") or ""))
    except wi.FetchError as e:
        abort(400, str(e))
    if got["kind"] == "doce":
        try:
            content, meta = da.fetch_and_adapt(got["id"], use_cache=True, include_meta=True)
        except Exception as e:  # red, id que no existe…
            abort(502, f"No se ha podido traer la canción de doceacordes: {_one_line(e)}")
        return jsonify({"source": "doceacordes", "id": got["id"],
                        "title": meta.get("title") or cp.parse_basic_meta(content)["title"],
                        "cho": content, "meta": meta, "notes": []})
    if got["kind"] == "text":
        res = si.import_text(got["text"]).to_dict()
        return jsonify({"source": got.get("source") or "web", "title": res["meta"].get("title") or "",
                        "cho": res["cho"], "meta": res["meta"], "notes": res.get("notes") or []})
    if not ai_review.is_configured():
        abort(503, "Ese enlace no es de doceacordes ni de una web conocida: "
                   "para leerlo hace falta la IA. " + ai_review.not_configured_message())
    categories = _category_titles()

    def work():
        try:
            if got["kind"] == "media":
                read = sr.read_files([sr.prepare_upload(got["data"], got["content_type"], got["url"])],
                                     categories=categories)
            else:
                read = sr.read_page(got["text"], got["url"], categories=categories)
        except sr.ReadError as e:
            abort(400, str(e))
        except ai_review.ReviewError as e:
            abort(502, str(e))
        songs = read.get("songs") or []
        if not songs:
            abort(404, "No he encontrado ninguna canción en ese enlace")
        res = si.import_text(songs[0].get("text") or "").to_dict()
        return {"source": "ia", "title": songs[0].get("title") or res["meta"].get("title") or "",
                "cho": res["cho"], "meta": res["meta"], "notes": res.get("notes") or [],
                "category": songs[0].get("category")}

    # Con IA puede pasar del minuto: en segundo plano si la app lo pide.
    if body.get("async") is True:
        return _app_long(work)
    return jsonify(work())


# ─────────── Trabajos largos para la app ───────────
#
# Leer una foto con la IA tarda a menudo más de un minuto, y en el iPhone una
# petición se corta a los 60 s (lo decide el sistema, no la app). Así que lo
# largo va en segundo plano: la app recibe un `job` y pregunta cada pocos
# segundos por /api/app/job/<id>. El estado vive en ficheros (gunicorn tiene
# dos workers: la pregunta puede caer en el que no lanzó el trabajo).
_APP_JOBS_DIR = sr.UPLOADS_DIR / "jobs"
_APP_JOB_ID_RX = re.compile(r"^[0-9a-f]{32}$")
_APP_JOB_TTL_S = 3600


def _app_job_path(job_id: str) -> Path:
    return _APP_JOBS_DIR / f"{job_id}.json"


def _app_job_write(job_id: str, data: dict) -> None:
    _APP_JOBS_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _app_job_path(job_id).with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(_app_job_path(job_id))


def _app_jobs_prune() -> None:
    limit = time.time() - _APP_JOB_TTL_S
    try:
        for p in _APP_JOBS_DIR.glob("*.json"):
            if p.stat().st_mtime < limit:
                p.unlink(missing_ok=True)
    except OSError:
        pass


def _app_job_run(fn) -> dict:
    try:
        return {"status": "done", "result": fn()}
    except HTTPException as e:
        return {"status": "error", "code": e.code, "error": e.description}
    except Exception as e:  # que la app no se quede esperando para siempre
        return {"status": "error", "code": 500, "error": _one_line(e)}


def _start_app_job(fn) -> str:
    """Lanza `fn()` en un hilo y devuelve el id del trabajo. `fn` no puede
    tocar `request`: lo que necesite de la petición se lee antes."""
    _app_jobs_prune()
    job_id = secrets.token_hex(16)
    _app_job_write(job_id, {"status": "pending", "started": time.time()})
    threading.Thread(target=lambda: _app_job_write(job_id, _app_job_run(fn)), daemon=True).start()
    return job_id


_APP_LATIDO_S = 10


def _app_long(fn):
    """Un trabajo largo: 202 con `{job}` por el que preguntar. En Vercel lo que
    siga en marcha al contestar se para, y la pregunta puede caer en otra máquina:
    allí se contesta por la misma petición, con un espacio cada pocos segundos para
    que no se corte y, al final, lo mismo que daría /api/app/job/<id>."""
    if not editor_api.en_la_nube():
        return jsonify({"job": _start_app_job(fn)}), 202
    fin: Dict[str, dict] = {}
    hilo = threading.Thread(target=lambda: fin.update(r=_app_job_run(fn)), daemon=True)
    hilo.start()

    def cuerpo():
        while hilo.is_alive():
            yield " "
            hilo.join(_APP_LATIDO_S)
        yield json.dumps(fin["r"], ensure_ascii=False)

    return Response(cuerpo(), mimetype="application/json", headers={"Cache-Control": "no-store"})


@app.route("/api/app/job/<job_id>")
def api_app_job(job_id):
    """Estado de un trabajo: {status: pending|done|error, result?, error?, code?}."""
    if not _APP_JOB_ID_RX.match(job_id or ""):
        abort(400, "Trabajo no válido")
    p = _app_job_path(job_id)
    if not p.exists():
        abort(404, "Ese trabajo ya no existe")
    try:
        return jsonify(json.loads(p.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return jsonify({"status": "pending"})


def _songs_with_cho(res: dict) -> dict:
    """A cada canción leída, su ChordPro ya convertido (`cho`, `meta`, `warnings`)."""
    for song in res.get("songs") or []:
        conv = si.import_text(song.get("text") or "").to_dict()
        song["cho"] = conv["cho"]
        song["meta"] = conv["meta"]
        song["warnings"] = conv["notes"]
    return res


@app.route("/api/app/song/read", methods=["POST"])
def api_app_song_read():
    """Fotos o PDF → canciones leídas con IA, ya convertidas a ChordPro.

    multipart/form-data con `files`, como /api/song/read. Cada canción trae
    además `cho`, `meta` y `warnings`, para que la app lo ponga tal cual en su
    editor. Con `?async=1` responde al momento `{job}` (202) y el resultado se
    pide a /api/app/job/<id>: es lo que usa la app (ver «Trabajos largos»).
    """
    if not ai_review.is_configured():
        abort(503, ai_review.not_configured_message())
    files = request.files.getlist("files")
    try:
        payload = [sr.prepare_upload(f.read(), f.mimetype or "", f.filename or "") for f in files]
    except sr.ReadError as e:
        abort(400, str(e))
    categories = _category_titles()

    def work():
        try:
            return _songs_with_cho(sr.read_files(payload, categories=categories))
        except sr.ReadError as e:
            abort(400, str(e))
        except ai_review.ReviewError as e:
            abort(502, str(e))

    if request.args.get("async") == "1":
        return _app_long(work)
    return jsonify(work())


@app.route("/api/app/song/new", methods=["POST"])
def api_app_song_new():
    """Crea una canción nueva desde la app: .cho + commit + push.

    Body: {category (clave de Firebase o letra), title, artist?, key?, capo?,
    number?, content (ChordPro)}. Mismas reglas que «✨ Añadir canción» del
    admin (_create_song en modo import): lleva su TO DO y el primer número libre.
    """
    body = _app_json()
    content = body.get("content")
    if not isinstance(content, str) or not content.strip():
        abort(400, "Falta content (la canción en ChordPro)")
    if len(content) > _APP_MAX_SONG_CHARS:
        abort(413, "Demasiado largo para una canción")
    if not str(body.get("category") or "").strip():
        abort(400, "Falta category")
    cat = _app_category(body.get("category"))
    if not cat:
        abort(404, "Categoría no encontrada")
    # Lo que no venga en el formulario se toma de la cabecera del ChordPro, que
    # si no _create_song la dejaría vacía (pone la cabecera del formulario).
    head = cp.parse_basic_meta(content)
    title = _sanitize_directive_value(body.get("title") or head["title"])
    if not title:
        abort(400, "Falta title")
    with _app_write_lock:
        fpath = _create_song({
            "category": cat["letter"], "mode": "import", "content": content,
            "title": title,
            "artist": _sanitize_directive_value(body.get("artist", head["author"])),
            "key": _sanitize_directive_value(body.get("key", head["key"])),
            "capo": body.get("capo", head["capo"]),
            "number": body.get("number"),
        })
        git = _app_publish(fpath, "nueva", _one_line(title))
    return jsonify({"ok": True, "path": str(fpath.relative_to(repo_dir())),
                    "filename": fpath.name, **git})


# ─────────── Static + fallback ─────────── #


@app.route("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.route("/nuevo/")
def nuevo():
    """El editor nuevo (`editor/`), ya compilado con `npm run nas`."""
    return send_from_directory(Path(app.static_folder) / "nuevo", "index.html")


# ─────────── API: Backups ─────────── #

def _list_backup_sessions() -> list:
    """Devuelve lista de sesiones de backup ordenadas de más reciente a más antigua."""
    if not BACKUP_DIR.exists():
        return []
    sessions = []
    for session_dir in sorted(BACKUP_DIR.iterdir(), reverse=True):
        if not session_dir.is_dir():
            continue
        files = [str(f.relative_to(session_dir)) for f in session_dir.rglob("*") if f.is_file()]
        size = sum(f.stat().st_size for f in session_dir.rglob("*") if f.is_file())
        # Parsear timestamp del nombre: YYYYMMDD-HHMMSS
        ts = session_dir.name
        try:
            dt = datetime.strptime(ts, "%Y%m%d-%H%M%S")
            ts_display = dt.strftime("%d/%m/%Y %H:%M:%S")
        except ValueError:
            ts_display = ts
        sessions.append({
            "id": ts,
            "display": ts_display,
            "file_count": len(files),
            "files": sorted(files),
            "size_bytes": size,
        })
    return sessions


@app.route("/api/backups")
def api_backups_list():
    sessions = _list_backup_sessions()
    total = sum(s["size_bytes"] for s in sessions)
    return jsonify({"sessions": sessions, "total_size_bytes": total})


@app.route("/api/backups/<session_id>", methods=["DELETE"])
def api_backup_delete(session_id: str):
    # Validar que el ID solo tenga caracteres seguros
    if not re.match(r"^\d{8}-\d{6}$", session_id):
        abort(400, "ID de sesión no válido")
    target = BACKUP_DIR / session_id
    if not target.exists() or not target.is_dir():
        abort(404, "Sesión no encontrada")
    shutil.rmtree(target)
    return jsonify({"ok": True, "deleted": session_id})


@app.route("/api/backups/cleanup", methods=["POST"])
def api_backups_cleanup():
    """Elimina sesiones antiguas, conservando las N más recientes."""
    data = request.get_json(silent=True) or {}
    keep = int(data.get("keep_last", 5))
    sessions = _list_backup_sessions()  # ya vienen de más reciente a más antigua
    to_delete = sessions[keep:]
    deleted = []
    for s in to_delete:
        target = BACKUP_DIR / s["id"]
        if target.exists():
            shutil.rmtree(target)
            deleted.append(s["id"])
    return jsonify({"ok": True, "deleted": deleted, "kept": min(keep, len(sessions))})


# ─────────── Peticiones de la gente (Firebase) ─────────── #

_ENV_LOADED = False


def _load_env_once() -> None:
    """Carga el .env de la raíz del repo (FIREBASE_URL / FIREBASE_TOKEN) sin
    depender de python-dotenv. No pisa variables ya presentes en el entorno."""
    global _ENV_LOADED
    if _ENV_LOADED:
        return
    _ENV_LOADED = True
    env_path = REPO_DIR / ".env"
    if not env_path.exists():
        return
    try:
        for raw in env_path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, val = line.partition("=")
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except Exception:
        pass


def _fb_request(path: str, method: str = "GET", body=None):
    """Llama a Firebase RTDB vía REST usando solo la stdlib (urllib).

    Autenticación, igual que los scripts de sync:
      - FIREBASE_TOKEN que empieza por 'Bearer ' → cabecera Authorization
      - token normal → query param ?auth=TOKEN
      - una API key 'AIza…' NO sirve como token de DB → se ignora
    """
    _load_env_once()
    base = (os.environ.get("FIREBASE_URL") or "").strip().rstrip("/")
    token = (os.environ.get("FIREBASE_TOKEN") or "").strip()
    if not base:
        raise RuntimeError(
            "Al servidor le falta la dirección de Firebase (FIREBASE_URL), "
            "y sin ella no llegan los avisos de las apps."
        )
    if token.startswith("AIza"):
        token = ""  # una API key no es un token válido para la Realtime Database

    # Las claves llevan títulos de canciones: espacios, acentos, paréntesis…
    url = f"{base}/{urllib.parse.quote(path, safe='/')}.json"
    headers = {}
    if token.startswith("Bearer "):
        headers["Authorization"] = token
    elif token:
        url += "?auth=" + urllib.parse.quote(token, safe="")
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")

    req = urllib.request.Request(url, headers=headers, data=data, method=method)
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fb_get_json(path: str):
    return _fb_request(path)


def _fb_patch(path: str, body: dict):
    return _fb_request(path, "PATCH", body)


def _flatten_fallitos(raw) -> Dict[str, dict]:
    """Aplana la estructura (flexible) de fallitos a un dict id-compuesto → item.

    La app móvil guarda los fallitos con formas distintas; replicamos la lógica
    del MCM Panel (SongsSection.flattenFallitos):
      A) categoría → array de items
      B) categoría → id → item (mapa directo)
      C) categoría → nombreCanción → id → item (estructura del ejemplo)
      D) id → item: lo que avisa sola la app cuando no puede leer una canción

    La clave compuesta (categoría[/canción]/id) es estable entre consultas para
    poder fundir con el histórico sin duplicar.
    """
    out: Dict[str, dict] = {}
    if not isinstance(raw, dict):
        return out

    def cat_name(cat_key: str) -> str:
        return cat_key[3:] if cat_key.startswith("cat") else cat_key

    def add(cat_key, song_key, item_id, item):
        if not isinstance(item, dict):
            return
        parts = [cat_key] + ([song_key] if song_key else []) + [str(item_id)]
        key = "/".join(parts)
        entry = {**item, "categoryKey": cat_key, "categoryName": cat_name(cat_key)}
        if song_key and not entry.get("songTitle") and not entry.get("title"):
            entry["songTitle"] = song_key
        out[key] = entry

    for cat_key, level1 in raw.items():
        if not level1:
            continue
        # D) id → item
        if isinstance(level1, dict) and isinstance(level1.get("message"), str):
            linea = f" en la línea {level1['line']}" if isinstance(level1.get("line"), int) else ""
            out[cat_key] = {**level1, "songTitle": level1.get("title") or "Sin título", "songFilename": level1.get("filename"),
                            "description": f"La app no la puede leer: error{linea}. {level1['message']}"}
            continue
        # A) categoría → array
        if isinstance(level1, list):
            for idx, it in enumerate(level1):
                add(cat_key, None, idx, it)
            continue
        if not isinstance(level1, dict):
            continue
        # B) categoría → id → item (todos los hijos parecen items)
        if all(isinstance(v, dict) and ("status" in v or "songTitle" in v or "description" in v)
               for v in level1.values()):
            for item_id, it in level1.items():
                add(cat_key, None, item_id, it)
            continue
        # C) categoría → nombreCanción → id → item
        for song_key, id_map in level1.items():
            if isinstance(id_map, list):
                for idx, it in enumerate(id_map):
                    add(cat_key, song_key, idx, it)
            elif isinstance(id_map, dict):
                for item_id, it in id_map.items():
                    add(cat_key, song_key, item_id, it)
    return out


_peticiones_doc = base.Documento("peticiones", lambda: PETICIONES_FILE)


def _load_peticiones_file() -> dict:
    guardado = _peticiones_doc.leer() if base.hay() else None
    if guardado:
        return {"updatedAt": None, "solicitudes": {}, "fallitos": {}, **guardado}
    # Con base de datos, la primera vez parte de lo que hay en el repositorio.
    if PETICIONES_FILE.exists():
        try:
            data = json.loads(PETICIONES_FILE.read_text(encoding="utf-8"))
            data.setdefault("solicitudes", {})
            data.setdefault("fallitos", {})
            return data
        except Exception:
            pass
    return {"updatedAt": None, "solicitudes": {}, "fallitos": {}}


@contextmanager
def _cambia_peticiones():
    """Las peticiones para modificarlas, y se guardan al salir. Con base de datos,
    de uno en uno: mientras alguien mira el Buzón puede llegar un aviso."""
    if base.hay():
        with _peticiones_doc.cambiar() as d:
            if not d:
                d.update(_load_peticiones_file())
            yield d
        return
    data = _load_peticiones_file()
    yield data
    PETICIONES_DIR.mkdir(parents=True, exist_ok=True)
    PETICIONES_FILE.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def _merge_peticiones(store: Dict[str, dict], fetched: Dict[str, dict], now: str) -> int:
    """Funde lo descargado de Firebase con el histórico guardado en el repo.

    Acumula: las entradas que desaparecen de Firebase (porque ya se resolvieron
    o borraron) se conservan marcadas con _inFirebase=False. Devuelve cuántas
    entradas son nuevas en esta consulta.
    """
    for existing in store.values():
        existing["_inFirebase"] = False
    new_count = 0
    for fid, item in fetched.items():
        if fid in store:
            merged = {**store[fid], **item}
            merged["_firstSeen"] = store[fid].get("_firstSeen") or now
        else:
            merged = {**item, "_firstSeen": now}
            new_count += 1
        merged["_id"] = fid
        merged["_lastFetched"] = now
        merged["_inFirebase"] = True
        store[fid] = merged
    return new_count


def _peticiones_summary(data: dict) -> dict:
    sol = list((data.get("solicitudes") or {}).values())
    fal = list((data.get("fallitos") or {}).values())
    sol.sort(key=lambda x: x.get("timestamp") or 0, reverse=True)
    fal.sort(key=lambda x: x.get("timestamp") or 0, reverse=True)
    # Estados terminales (igual que el MCM Panel):
    #   solicitudes → pendiente | en progreso | hecho | cancelado
    #   fallitos    → pending | in progress | done
    done_sol = {"hecho", "done", "cancelado", "cancelled", "resuelto"}
    done_fal = {"done", "hecho", "resuelto"}
    return {
        "updatedAt": data.get("updatedAt"),
        "solicitudes": sol,
        "fallitos": fal,
        "counts": {
            "solicitudes_total": len(sol),
            "solicitudes_pendientes": sum(
                1 for x in sol if (x.get("status") or "pendiente").lower() not in done_sol
            ),
            "fallitos_total": len(fal),
            "fallitos_pendientes": sum(
                1 for x in fal if (x.get("status") or "pending").lower() not in done_fal
            ),
        },
    }


@app.route("/api/peticiones")
def api_peticiones_get():
    """Devuelve las peticiones ya guardadas en el repo (sin tocar Firebase)."""
    return jsonify({"ok": True, **_peticiones_summary(_load_peticiones_file())})


@app.route("/api/peticiones/refresh", methods=["POST"])
def api_peticiones_refresh():
    """Consulta Firebase (songs/solicitudes y songs/fallitos), funde con el
    histórico local y lo persiste en peticiones/peticiones.json."""
    try:
        sol_raw = _fb_get_json("songs/solicitudes")
        fal_raw = _fb_get_json("songs/fallitos")
    except urllib.error.HTTPError as e:
        return jsonify({
            "ok": False,
            "error": f"Firebase respondió {e.code}. Revisa FIREBASE_TOKEN y los permisos de lectura.",
        }), 502
    except urllib.error.URLError as e:
        return jsonify({"ok": False, "error": f"No pude conectar con Firebase: {e.reason}"}), 502
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500

    now = datetime.now().astimezone().isoformat(timespec="seconds")
    sol_fetched = sol_raw if isinstance(sol_raw, dict) else {}
    fal_fetched = _flatten_fallitos(fal_raw)
    with _cambia_peticiones() as data:
        new_sol = _merge_peticiones(data["solicitudes"], sol_fetched, now)
        new_fal = _merge_peticiones(data["fallitos"], fal_fetched, now)
        data["updatedAt"] = now
        summary = _peticiones_summary(data)
    summary["new_solicitudes"] = new_sol
    summary["new_fallitos"] = new_fal
    summary["fetched_solicitudes"] = len(sol_fetched)
    summary["fetched_fallitos"] = len(fal_fetched)
    summary["saved_to"] = str(PETICIONES_FILE.relative_to(REPO_DIR))
    return jsonify({"ok": True, **summary})


@app.route("/api/peticiones/estado", methods=["POST"])
def api_peticiones_estado():
    """Marca una petición como hecha (o pendiente) en Firebase y en el histórico.

    Body: {tipo: solicitudes|fallitos, id, hecho}. Solo toca su `status`.
    """
    body = request.get_json(silent=True) or {}
    tipo, pid = body.get("tipo"), body.get("id")
    data = _load_peticiones_file()
    if tipo not in ("solicitudes", "fallitos") or not isinstance(pid, str) or pid not in data[tipo]:
        abort(404, "Esa petición no está")
    pendiente = ("pendiente", "hecho") if tipo == "solicitudes" else ("pending", "done")
    status = pendiente[1 if body.get("hecho") else 0]
    if data[tipo][pid].get("_inFirebase"):
        try:
            _fb_patch(f"songs/{tipo}/{pid}", {"status": status})
        except (OSError, RuntimeError) as e:
            abort(502, f"No he podido apuntarlo en Firebase: {e}")
    with _cambia_peticiones() as data:
        data[tipo][pid]["status"] = status
        return jsonify({"ok": True, **_peticiones_summary(data)})


_AVISO_ID_RX = re.compile(r"^-[A-Za-z0-9_-]{19}$")  # las claves que da Firebase, que se hacen en el móvil
_AVISOS_MAX = 4000


@app.route("/api/avisos", methods=["POST"])
def api_avisos():
    """Un fallo o una canción que piden desde una app (MCM App 2.8, MCM Cantoral 1.2).

    Body: {ruta, datos}. `ruta` es la que tendría en Firebase dentro de `songs/`, donde lo
    dejan las versiones de antes y también se copia: `solicitudes/<id>`, `fallitos/<id>` o
    `fallitos/<categoría>/<título>/<id>`. Con el mismo `id` es el mismo aviso, así que si la
    app no se entera de que ha llegado y lo deja en Firebase, no sale dos veces. Es público,
    como aquello.
    """
    if not base.hay():
        abort(404)
    if len(request.get_data()) > 60_000:
        abort(413, "Es demasiado largo.")
    body = request.get_json(silent=True)
    body = body if isinstance(body, dict) else {}
    datos, partes = body.get("datos"), str(body.get("ruta") or "").split("/")
    if (partes[0], len(partes)) not in (("solicitudes", 2), ("fallitos", 2), ("fallitos", 4)) or not _AVISO_ID_RX.match(partes[-1]) \
            or not isinstance(datos, dict) or not nube.limpio(datos) or not coros.vale({p: datos for p in partes}):
        abort(400, "Ese aviso no se entiende.")
    tipo, dentro = partes[0], nube.limpio(datos)
    for p in reversed(partes[1:]):
        dentro = {p: dentro}
    llega = _flatten_fallitos(dentro) if tipo == "fallitos" else dentro
    if not llega:
        abort(400, "Ese aviso no se entiende.")
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    (pid, item), = llega.items()
    with _cambia_peticiones() as data:
        if pid not in data[tipo]:
            if len(data[tipo]) >= _AVISOS_MAX:
                abort(503)
            data[tipo][pid] = {**item, "_id": pid, "_firstSeen": now, "_lastFetched": now, "_inFirebase": False}
    firebase = nube.de_entorno()
    try:
        # Con `null_etag` solo se pone si no está.
        if firebase and firebase.pon("songs/" + "/".join(partes), datos, "null_etag"):
            with _cambia_peticiones() as data:
                if pid in data[tipo]:
                    data[tipo][pid]["_inFirebase"] = True
    except nube.SinNube as e:
        print(f"   (aviso sin copiar: {e})")
    return jsonify({"ok": True, "copia": firebase is not None})


@app.route("/api/peticiones/commit", methods=["POST"])
def api_peticiones_commit():
    """Hace git add/commit/push SOLO de la carpeta peticiones/ (no toca otras
    ediciones .cho que tengas en curso)."""
    if base.hay():  # ya están guardadas, y llevan nombres: no van a un repositorio público
        return jsonify({"ok": True, "nothing": True})
    data = _load_peticiones_file()
    counts = _peticiones_summary(data)["counts"]
    message = (
        f"chore: actualizar peticiones de la gente "
        f"({counts['solicitudes_total']} solicitudes, {counts['fallitos_total']} fallitos)"
    )
    steps = []

    def step(name, proc):
        steps.append({
            "step": name, "returncode": proc.returncode,
            "stdout": proc.stdout, "stderr": proc.stderr,
        })
        return proc.returncode == 0

    try:
        rel = str(PETICIONES_DIR.relative_to(REPO_DIR))
        if not step("add", _run_git(["add", rel])):
            return jsonify({"ok": False, "steps": steps, "error": "Fallo en git add"}), 500
        commit = _run_git(["commit", "-m", message])
        step("commit", commit)
        nothing = "nothing to commit" in (commit.stdout + commit.stderr)
        if commit.returncode != 0 and not nothing:
            return jsonify({"ok": False, "steps": steps, "error": "Fallo en git commit"}), 500
        if nothing:
            return jsonify({"ok": True, "nothing": True, "steps": steps,
                            "message": "No hay cambios nuevos que guardar (ya estaba todo commiteado)."})
        branch = _run_git(["rev-parse", "--abbrev-ref", "HEAD"]).stdout.strip()
        has_upstream = _run_git(["rev-parse", "--abbrev-ref", "@{u}"]).returncode == 0
        push_args = ["push"] if has_upstream else ["push", "-u", "origin", branch]
        if not step("push", _run_git(push_args, timeout=60)):
            return jsonify({"ok": False, "steps": steps,
                            "error": "Commit hecho, pero falló el push (¿conexión?)."}), 500
        return jsonify({"ok": True, "branch": branch, "steps": steps,
                        "message": f"Guardado y subido a la rama {branch}."})
    except Exception as e:
        return jsonify({"ok": False, "steps": steps, "error": str(e)}), 500


@app.route("/api/health")
def api_health():
    try:
        docx = d2c.find_docx()
        docx_ok = docx.exists()
    except SystemExit:
        docx_ok = False
    return jsonify({
        "ok": True,
        "songs_dir": str(SONGS_DIR),
        "docx_ok": docx_ok,
        "endpoints": [
            "GET  /api/catalog",
            "GET  /api/song?path=...",
            "PUT  /api/song?path=...",
            "DELETE /api/song?path=...",
            "GET  /api/docx/list",
            "GET  /api/docx/preview?id=N",
            "POST /api/docx/import",
            "POST /api/reorder",
            "POST /api/build-json",
        ],
    })


# 🎄 Villancicos Solidarios: subcategorías de Navidad, «también en», importar
# del Word de villancicos y packs. Va en su propio módulo (ver su docstring).
import villancicos_api  # noqa: E402
villancicos_api.register(app, sys.modules[__name__])

# Editor nuevo (editor/ del repo, servido en /nuevo/): todo el cantoral de una
# vez, publicar un lote de cambios e historial.
import editor_api  # noqa: E402
editor_api.register(app, sys.modules[__name__])

# El correo del cantoral, que sale en el Buzón.
import correo  # noqa: E402
correo.register(app, app.extensions["solo_admin"])

# Buscar sola la grabación de cada canción.
import grabaciones  # noqa: E402
grabaciones.register(app, app.extensions["solo_admin"])

# Los coros y sus playlists, para las apps y para el editor.
import coros  # noqa: E402
import coros_editor  # noqa: E402
_coros = coros.register(app, sys.modules[__name__])
coros_editor.register(app, _coros)

# Los ajustes de MCM Cantoral: Navidad, revisión de tiendas y contraseñas.
import app_cantoral  # noqa: E402
app_cantoral.register(app, _coros, app.extensions["catalogo"], app.extensions["solo_admin"])


def _prewarm() -> None:
    """Prepara en segundo plano las cachés caras antes del primer request.

    Parsear el .docx y convertir sus ~225 canciones cuesta ~1,5 s. Hacerlo al
    arrancar (mientras el usuario abre el navegador) hace que el primer
    /api/catalog llegue ya con todo caliente.
    """
    try:
        for s in load_docx_songs():
            convert_docx_song(s)
        load_latex_items()
        da.doce_items()
        list_repo_songs()
    except Exception as e:  # nunca debe tumbar el arranque
        print(f"   (prewarm incompleto: {e})")


def main():
    port = int(os.environ.get("CANTORAL_ADMIN_PORT", "8765"))
    host = os.environ.get("CANTORAL_ADMIN_HOST", "127.0.0.1")
    print(f"\n🎵  Cantoral Admin\n   Abre  http://{host}:{port}/\n   Ctrl+C para parar\n")
    # El reloader de Flask relanza el proceso; sin debug=True no aplica, pero
    # dejamos la guarda por si alguien lo activa.
    if not os.environ.get("WERKZEUG_RUN_MAIN"):
        threading.Thread(target=_prewarm, daemon=True).start()
    app.run(host=host, port=port, debug=False)


if __name__ == "__main__":
    main()
