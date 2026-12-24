#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Utilidades compartidas de ChordPro para el cantoral MCM.

Fuente ÚNICA del mapeo «campo JSON ↔ directiva .cho» y del parseo/limpieza de
las directivas multimedia/meta. La usan:
  - crear_songs_json.py             (.cho → songs-vX.json)
  - sincronizaCambiosDeFirebase.py  (ediciones de Firebase → .cho)
  - admin/server.py                 (editor local)

Si cambian las directivas o sus nombres, se toca AQUÍ y vale para los tres.
Ver docs/CAMPOS_CANCIONES.md para la documentación del contrato.
"""
import json
import re
import unicodedata
from pathlib import Path

# Campo JSON (lo que viaja a la app) → nombre propio del dato en el .cho.
#
# OJO: es el NOMBRE del dato, no la línea que se escribe. Desde diciembre de
# 2026 los .cho usan la forma oficial de ChordPro (`{meta: ritmo 4x4}`,
# `{tag: hakuna}`, `{duration: 3:30}`…) para que sirvan en otros lectores.
# Para escribir una línea, siempre `meta_lines(nombre, valor)`. Al leer se
# aceptan las dos formas: la oficial y la antigua (`{ritmo: 4x4}`).
SCALAR_FIELDS = {
    "rhythm":         "ritmo",
    "album":          "album",
    "liturgicalTime": "tiempo",
    "source":         "fuente",
    "videoEmbed":     "video",
    # Subcategoría dentro de la categoría de la canción (slug declarado en
    # songs/indice.json → "subcategories"). Ver §5.1 de docs/CAMPOS_CANCIONES.md.
    "subcategory":    "subcategoria",
    # Duración aproximada, "m:ss". La usan los packs de villancicos para sumar
    # el tiempo de un bloque. Ver §5.3.
    "duration":       "duracion",
    "comment":        "comentario",
}
LIST_FIELDS = {
    "youtubeLinks": "youtube",
    "audioLinks":   "audio",
    # Enlaces "no-audio-embebido": la app los abre distinto a audioLinks (que
    # se escucha con reproductor flotante dentro de la app). Ver §3.1 de
    # docs/CAMPOS_CANCIONES.md para el porqué de cada uno:
    #   - spotify: abre la app/web de Spotify fuera de la nuestra (no hay embed).
    #   - drive:   documento de Drive (partitura, PDF, imagen) a pantalla
    #              completa dentro de la app. NO es audio (eso sigue siendo
    #              un {audio:} con enlace de Drive, que sí se reproduce embebido).
    #   - otro:    cualquier otro enlace (partitura en una web externa, etc.)
    #              a pantalla completa dentro de la app.
    "spotifyLinks": "spotify",
    "driveLinks":   "drive",
    "otherLinks":   "otro",
}
# Etiquetas: {tag: a} repetida (o {tags: a, b, c}, la antigua) → lista de slugs.
# Es su propia familia porque no es ni escalar ni «label | url»: es una lista
# separada por comas que además se normaliza a slug.
TAG_FIELDS = {
    "tags": "tags",
}
# «También en»: la canción vive en su carpeta (su categoría de siempre) pero se
# ve además en otras categorías: {tambien_en: navidad/otras, himnos}.
# Es lo que permite «traer» una canción del cantoral normal a Navidad sin
# duplicar el .cho (y al revés). Lista de {category, subcategory}. Ver §5.2.
ALSO_IN_FIELDS = {
    "alsoIn": "tambien_en",
}
# Todas las directivas multimedia/meta (las que se extraen del cuerpo al JSON).
MEDIA_DIRECTIVES = (list(SCALAR_FIELDS.values()) + list(LIST_FIELDS.values())
                    + list(TAG_FIELDS.values()) + list(ALSO_IN_FIELDS.values()))

_DIRECTIVE_TO_SCALAR = {v: k for k, v in SCALAR_FIELDS.items()}
_DIRECTIVE_TO_LIST = {v: k for k, v in LIST_FIELDS.items()}

# Nombre propio → directiva oficial con su propio nombre. Lo que no está aquí
# se escribe como `{meta: nombre valor}`, la vía oficial para datos libres
# (https://www.chordpro.org/chordpro/directives-meta/). Lo que solo ordena
# nuestras apps va con `x_mcm_`: los demás programas deben ignorarlo.
_OWN_DIRECTIVE = {
    "album":        "album",
    "duracion":     "duration",
    "tags":         "tag",
    "subcategoria": "x_mcm_subcategoria",
    "tambien_en":   "x_mcm_tambien_en",
}
_CANONICAL = {v: k for k, v in _OWN_DIRECTIVE.items()}

_META_NAMES = "|".join(MEDIA_DIRECTIVES + ["duration", "tag"])
_DIRECT_NAMES = "|".join(MEDIA_DIRECTIVES + [d for d in _CANONICAL if d != "album"])
_MEDIA_RX = re.compile(
    r"\{\s*(?:meta\s*:\s*(" + _META_NAMES + r")\s+|(" + _DIRECT_NAMES + r")\s*:\s*)(.*?)\s*\}",
    re.IGNORECASE)
# También vale tal cual en JavaScript: la usa la vista previa del admin.
STRIP_PATTERN = (r"^[ \t]*\{\s*(?:meta\s*:\s*(?:" + _META_NAMES + r")(?:\s[^}]*)?"
                 r"|(?:" + _DIRECT_NAMES + r")\s*:[^}]*)\}[ \t]*\r?\n?")
_STRIP_RX = re.compile(STRIP_PATTERN, re.IGNORECASE | re.MULTILINE)


def meta_lines(name: str, value) -> list:
    """Líneas ChordPro de un dato: ('ritmo', '4x4') → ['{meta: ritmo 4x4}'].

    Las etiquetas dan una línea por etiqueta ({tag: a}, {tag: b}). [] si no
    hay valor. `name` es el nombre propio (los de MEDIA_DIRECTIVES)."""
    if name == "tags":
        return [f"{{tag: {t}}}" for t in normalize_tags(value)]
    value = str(value or "").strip()
    if not value:
        return []
    own = _OWN_DIRECTIVE.get(name)
    return [f"{{{own}: {value}}}" if own else f"{{meta: {name} {value}}}"]


def meta_name(line: str) -> str:
    """Nombre propio del dato de una línea, en cualquiera de sus formas
    ('{tag: x}' → 'tags'), o '' si no es una de nuestras directivas."""
    m = _MEDIA_RX.match(line.strip())
    if not m:
        return ""
    name = (m.group(1) or m.group(2)).lower()
    return _CANONICAL.get(name, name)


def nl(s) -> str:
    """Normaliza saltos de línea (\\r\\n,\\r → \\n) y garantiza \\n final."""
    s = str(s).replace("\r\n", "\n").replace("\r", "\n")
    return s if s.endswith("\n") else s + "\n"


# ─────────── YouTube: guardamos siempre en formato embed ─────────── #

# Cualquier forma de enlazar un vídeo de YouTube → el id de 11 caracteres.
_YT_ID_RX = re.compile(
    r"(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|v/|shorts/|live/)"
    r"|youtu\.be/)"
    r"([A-Za-z0-9_-]{11})",
    re.IGNORECASE,
)
# Segundo de inicio, tanto ?t=90 / ?t=1m30s como ?start=90
_YT_START_RX = re.compile(r"[?&](?:start|t)=(\d+h)?(\d+m)?(\d+)s?(?:&|$)", re.IGNORECASE)


def youtube_id(url) -> str:
    """Devuelve el id del vídeo, o '' si la URL no es de YouTube."""
    m = _YT_ID_RX.search(str(url or ""))
    return m.group(1) if m else ""


def _youtube_start_seconds(url: str) -> int:
    m = _YT_START_RX.search(url)
    if not m:
        return 0
    h, mi, s = m.group(1), m.group(2), m.group(3)
    total = int(s or 0)
    if mi:
        total += int(mi[:-1]) * 60
    if h:
        total += int(h[:-1]) * 3600
    # '?t=90' cae en el grupo de segundos, que es lo que queremos.
    return total


def to_youtube_embed(url) -> str:
    """Normaliza cualquier URL de YouTube a la forma embed.

    La app móvil reproduce el vídeo embebido, así que en el .cho guardamos
    siempre `https://www.youtube.com/embed/<id>`. Lo que NO es de YouTube
    (Vimeo, un mp3, un Drive…) se devuelve tal cual: aquí no se inventa nada.
    """
    url = str(url or "").strip()
    vid = youtube_id(url)
    if not vid:
        return url
    out = f"https://www.youtube.com/embed/{vid}"
    start = _youtube_start_seconds(url)
    return f"{out}?start={start}" if start else out


def to_youtube_watch(url) -> str:
    """Inversa de `to_youtube_embed`: la forma normal para abrir y compartir."""
    url = str(url or "").strip()
    vid = youtube_id(url)
    if not vid:
        return url
    out = f"https://www.youtube.com/watch?v={vid}"
    start = _youtube_start_seconds(url)
    return f"{out}&t={start}" if start else out


def parse_label_url(value: str) -> dict:
    """'Etiqueta | https://url' → {label,url}. Sin '|' → label='' y url=value."""
    value = str(value)
    if "|" in value:
        label, _, url = value.partition("|")
        return {"label": label.strip(), "url": url.strip()}
    return {"label": "", "url": value.strip()}


def format_label_url(item):
    """{label,url} (o str) → 'Etiqueta | url' / 'url'. Devuelve None si no hay url."""
    if isinstance(item, dict):
        label = (item.get("label") or "").strip()
        url = (item.get("url") or "").strip()
        if not url:
            return None
        return f"{label} | {url}" if label else url
    s = str(item).strip()
    return s or None


def normalize_links(value) -> list:
    """Lista de enlaces (dicts o strings) → [{label,url}] (descarta los sin url)."""
    out = []
    if isinstance(value, list):
        for it in value:
            if isinstance(it, dict):
                url = (it.get("url") or "").strip()
                if url:
                    out.append({"label": (it.get("label") or "").strip(), "url": url})
            elif isinstance(it, str) and it.strip():
                out.append(parse_label_url(it.strip()))
    return out


def get_directive(text: str, name: str) -> str:
    """Valor de {name: ...} (primera aparición, case-insensitive) o ''."""
    m = re.search(r"\{\s*" + re.escape(name) + r"\s*:\s*(.*?)\s*\}", text, re.IGNORECASE)
    return m.group(1).strip() if m else ""


def parse_basic_meta(text: str) -> dict:
    """Extrae title/author/key/capo de un .cho (capo como int, 0 si no hay)."""
    capo_raw = get_directive(text, "capo")
    return {
        "title":  get_directive(text, "title"),
        "author": (get_directive(text, "artist") or get_directive(text, "composer")
                   or get_directive(text, "author")),
        "key":    get_directive(text, "key"),
        "capo":   int(capo_raw) if capo_raw.isdigit() else 0,
    }


def empty_media() -> dict:
    """Dict de multimedia vacío (escalares '' y listas [])."""
    d = {f: "" for f in SCALAR_FIELDS}
    for f in LIST_FIELDS:
        d[f] = []
    for f in TAG_FIELDS:
        d[f] = []
    for f in ALSO_IN_FIELDS:
        d[f] = []
    return d


def parse_media(text: str) -> dict:
    """Extrae las directivas multimedia/meta de un .cho → dict de campos JSON."""
    media = empty_media()
    for m in _MEDIA_RX.finditer(text):
        directive = (m.group(1) or m.group(2)).lower()
        directive = _CANONICAL.get(directive, directive)
        val = m.group(3).strip()
        if not val:
            continue
        if directive in _DIRECTIVE_TO_LIST:
            media[_DIRECTIVE_TO_LIST[directive]].append(parse_label_url(val))
        elif directive == "tags":
            # Repetible: {tag: a} y {tag: b} (o el {tags: a, b} antiguo) se
            # acumulan sin duplicar.
            media["tags"] = normalize_tags(media["tags"] + [val])
        elif directive == "tambien_en":
            media["alsoIn"] = normalize_also_in(media["alsoIn"] + parse_also_in(val))
        else:
            field = _DIRECTIVE_TO_SCALAR[directive]
            if field == "subcategory":
                val = slugify_tag(val)
            elif field == "duration":
                secs = parse_duration(val)
                val = format_duration(secs) if secs else val
            if val:
                media[field] = val
    return media


# ─────────── Subcategorías y «también en» ─────────── #
#
# Subcategoría = un nivel más dentro de UNA categoría (Navidad → Villancicos
# clásicos, actuales…). Se declaran en songs/indice.json, dentro de la
# categoría, con su título, siglas, emoji y orden. En el .cho va el slug:
# {subcategoria: clasicos}.
#
# «También en» = la misma canción listada además en OTRA categoría (y,
# opcionalmente, en una subcategoría de esa otra): {tambien_en: navidad/otras}.
# El .cho no se mueve ni se duplica; la app la enseña en los dos sitios.


def parse_also_in(value) -> list:
    """'navidad/otras, himnos' → [{category:'navidad', subcategory:'otras'},
    {category:'himnos'}]. Acepta también listas de strings o de dicts."""
    items = []
    if isinstance(value, str):
        raw = value.split(",")
    elif isinstance(value, (list, tuple)):
        raw = list(value)
    else:
        raw = []
    for it in raw:
        if isinstance(it, dict):
            cat = slugify_tag(it.get("category") or "")
            sub = slugify_tag(it.get("subcategory") or "")
        else:
            cat, _, sub = str(it).partition("/")
            cat, sub = slugify_tag(cat), slugify_tag(sub)
        if not cat:
            continue
        entry = {"category": cat}
        if sub:
            entry["subcategory"] = sub
        items.append(entry)
    return items


def normalize_also_in(value) -> list:
    """Lista de «también en» sin duplicados (una entrada por categoría: la
    última subcategoría manda)."""
    out: dict = {}
    for entry in parse_also_in(value):
        out[entry["category"]] = entry
    return list(out.values())


def format_also_in(value) -> str:
    """[{category, subcategory}] → 'navidad/otras, himnos' ('' si no hay)."""
    parts = []
    for e in normalize_also_in(value):
        parts.append(e["category"] + (f"/{e['subcategory']}" if e.get("subcategory") else ""))
    return ", ".join(parts)


def load_subcategories(indice: dict) -> dict:
    """{categoria: {slug: {title, short, emoji, order, description}}} desde
    indice.json. Las categorías sin subcategorías no aparecen."""
    out = {}
    for cat_key, info in (indice or {}).items():
        subs = (info or {}).get("subcategories")
        if not isinstance(subs, dict) or not subs:
            continue
        clean = {}
        for i, (raw_slug, sub) in enumerate(subs.items()):
            slug = slugify_tag(raw_slug)
            if not slug:
                continue
            sub = sub if isinstance(sub, dict) else {"title": str(sub)}
            entry = {"title": str(sub.get("title") or pretty_tag_label(slug)).strip()}
            for k in ("short", "emoji", "description"):
                v = str(sub.get(k) or "").strip()
                if v:
                    entry[k] = v
            entry["order"] = sub["order"] if isinstance(sub.get("order"), int) else i + 1
            clean[slug] = entry
        out[cat_key] = clean
    return out


# ─────────── Duración ("m:ss") ─────────── #

_DUR_RX = re.compile(
    r"^\s*(?:(\d{1,3})\s*(?::|'|’|m(?:in)?\.?)\s*(\d{1,2})?\s*(?:\"|”|s(?:eg)?\.?)?"
    r"|(\d{1,4})\s*(?:\"|”|s(?:eg)?\.?)?)\s*$", re.IGNORECASE)


def parse_duration(value) -> int:
    """'3:30' / "3'30" / '3m30s' / '3 min' → segundos. '210' o '210s' → 210.
    0 si no se entiende."""
    m = _DUR_RX.match(str(value or ""))
    if not m:
        return 0
    if m.group(3) is not None:          # solo segundos
        return int(m.group(3))
    mins, secs = int(m.group(1)), int(m.group(2) or 0)
    if secs >= 60:
        return 0
    return mins * 60 + secs


def format_duration(seconds) -> str:
    """210 → '3:30'. '' si no hay duración."""
    try:
        s = int(seconds or 0)
    except (TypeError, ValueError):
        return ""
    if s <= 0:
        return ""
    return f"{s // 60}:{s % 60:02d}"


# Marca de trabajo del admin: «esta estrofa trae acordes deducidos de otra,
# revísala». Va justo antes de la estrofa, la pone el importador
# (admin/song_import.py) y la quita el botón «✓ dar por buena» del editor.
# Es solo del admin: strip_media la elimina, así que no llega nunca a la app.
DEDUCED_DIRECTIVE = "x_acordes_deducidos"
_ADMIN_STRIP_RX = re.compile(
    r"^[ \t]*\{\s*" + DEDUCED_DIRECTIVE + r"\s*(?::[^}]*)?\}[ \t]*\r?\n?",
    re.IGNORECASE | re.MULTILINE)


def strip_media(text: str) -> str:
    """Quita del cuerpo las líneas de directivas multimedia/meta (y las marcas
    de trabajo del admin, que no son para la app)."""
    return _ADMIN_STRIP_RX.sub("", _STRIP_RX.sub("", text))


# ─────────── Marcado dentro de la letra: <i>, <b>, <u> ─────────── #
#
# ChordPro 6 admite marcado tipo Pango en la letra. Usamos solo tres etiquetas,
# para lo que el papel distingue con formato y tiene significado al cantar:
#   <i>…</i>  cursiva: 2ª voz, eco, la parte del otro grupo
#   <u>…</u>  subrayado: altas/bajas (lo dice la leyenda de la canción)
#   <b>…</b>  negrita dentro de una línea que NO es estribillo (énfasis)
# Nunca cruzan de una línea a otra. Ver docs/VILLANCICOS_SOLIDARIOS.md.
#
# APP_MARKUP dice si la app ya sabe pintarlo. Mientras sea False,
# crear_songs_json.py lo quita del `content` (si no, la app enseñaría «<i>» tal
# cual) y la vista previa del admin hace lo mismo. Los .cho lo guardan siempre:
# el día que la app lo pinte, se pone a True y aparece solo.
APP_MARKUP = False
MARKUP_TAGS = ("i", "b", "u")
_MARKUP_RX = re.compile(r"</?(?:" + "|".join(MARKUP_TAGS) + r")>", re.IGNORECASE)


def strip_markup(text: str) -> str:
    """Quita <i> <b> <u> (y sus cierres) dejando el texto."""
    return _MARKUP_RX.sub("", text)


# ─────────── Partituras: {start_of_abc: Violín · Intro} … {end_of_abc} ─────────── #
#
# Riffs, intros, puentes o la parte entera de un instrumento, en ABC (el
# «ChordPro de las partituras», ChordPro 6 lo admite tal cual). Se escriben en
# el admin, pestaña 🎼 Partitura. La etiqueta es «Instrumento · Dónde».
#
# APP_ABC dice si MCM App ya las pinta. Mientras sea False, `content` va sin
# ellas (MCM App enseñaría el ABC en crudo) y viajan en `contentMarkup`, que
# solo lee MCM Cantoral (que sí las pinta con abcjs). Igual que APP_MARKUP.
APP_ABC = False
ABC_BLOCK_RX = re.compile(
    r"^[ \t]*\{\s*(?:start_of_abc|soa)\b[^}]*\}[ \t]*\r?\n"
    r"(?:.*\r?\n)*?"
    r"[ \t]*\{\s*(?:end_of_abc|eoa)\s*\}[ \t]*(?:\r?\n|$)",
    re.IGNORECASE | re.MULTILINE)


def strip_abc(text: str) -> str:
    """Quita los bloques {start_of_abc} … {end_of_abc} enteros."""
    return ABC_BLOCK_RX.sub("", text)


def has_abc(text: str) -> bool:
    return bool(ABC_BLOCK_RX.search(text or ""))


# ─────────── Marca de revisión: {x_mcm_revisar: …} ─────────── #
#
# «♩ REVISAR ACORDES» y «TO DO: PENDIENTE…» son notas de trabajo nuestras. Como
# {comment:} se imprimían en cualquier otro lector, así que en el .cho van con
# `x_mcm_revisar`. Las apps siguen recibiendo el {comment:} de siempre, que es
# lo que saben convertir en su aviso «Acordes sin revisar».

REVIEW_DIRECTIVE = "x_mcm_revisar"
_REVIEW_RX = re.compile(r"\{\s*" + REVIEW_DIRECTIVE + r"\s*:\s*([^}]*?)\s*\}", re.IGNORECASE)
_REVIEW_COMMENT_RX = re.compile(
    r"\{\s*comment\s*:\s*([^}]*?(?:\bTO\s+DO\b|♩\s*REVISAR\s*ACORDES)[^}]*?)\s*\}", re.IGNORECASE)


def review_to_app(text: str) -> str:
    """{x_mcm_revisar: X} → {comment: X} (lo que entienden las apps)."""
    return _REVIEW_RX.sub(r"{comment: \1}", text)


def review_from_app(text: str) -> str:
    """El camino de vuelta, para lo que llega de la app al .cho."""
    return _REVIEW_COMMENT_RX.sub(r"{" + REVIEW_DIRECTIVE + r": \1}", text)


def content_for_app(text: str) -> str:
    """El cuerpo tal y como viaja a la app (songs/data → `content`)."""
    body = review_to_app(strip_media(text))
    if not APP_ABC:
        body = strip_abc(body)
    return body if APP_MARKUP else strip_markup(body)


def content_markup(text: str) -> str:
    """El cuerpo COMPLETO para `contentMarkup`, o '' si no hace falta.

    `content` lo leen las dos apps (MCM App y MCM Cantoral). Mientras MCM App
    no pinte el marcado (APP_MARKUP False) ni las partituras (APP_ABC False),
    `content` va sin ellos y las canciones que los tienen llevan además
    `contentMarkup`, que solo lee MCM Cantoral (que sí los pinta). Así el fork
    ve la 2ª voz y las partituras sin esperar a MCM App.
    """
    body = review_to_app(strip_media(text))
    need = (not APP_MARKUP and _MARKUP_RX.search(body)) or (
        not APP_ABC and has_abc(body))
    return body if need else ""


# ─────────── Etiquetas del cantoral: {tags: a, b, c} ─────────── #
#
# Las etiquetas son LIBRES: se inventan sobre la marcha en el .cho y no hace
# falta declararlas en ningún sitio. El catálogo (`songs/tags.json`) es solo
# metadato bonito y OPCIONAL — una etiqueta sin declarar funciona igual, se
# muestra con el slug capitalizado.
#
# El identificador estable es el SLUG; el label solo es presentación, así que
# renombrar una etiqueta es cambiar su label, sin tocar un solo .cho.

TAG_CATALOG_FILENAME = "tags.json"


def slugify_tag(raw) -> str:
    """'Domingo de Ramos' → 'domingo-de-ramos'. Sin acentos, minúsculas."""
    text = unicodedata.normalize("NFD", str(raw or ""))
    text = "".join(c for c in text if unicodedata.category(c) != "Mn").lower()
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")


def pretty_tag_label(slug: str) -> str:
    """Label de emergencia para una etiqueta que no está en el catálogo."""
    words = str(slug or "").replace("-", " ").strip()
    return words[:1].upper() + words[1:] if words else ""


def normalize_tags(value, aliases: dict = None) -> list:
    """Cualquier cosa (lista, string con comas, mezcla) → lista de slugs únicos.

    `aliases` colapsa los duplicados inevitables del vocabulario libre
    (`viejuna` → `viejunas`) sin tener que reescribir los .cho.
    """
    aliases = aliases or {}
    items = []
    if isinstance(value, str):
        items = value.split(",")
    elif isinstance(value, (list, tuple)):
        for it in value:
            if isinstance(it, str):
                items.extend(it.split(","))
    out = []
    for item in items:
        slug = slugify_tag(item)
        if not slug:
            continue
        # Alias con tope antibucles.
        for _ in range(5):
            nxt = aliases.get(slug)
            if not nxt or nxt == slug:
                break
            slug = nxt
        if slug not in out:
            out.append(slug)
    return out


def format_tags(tags) -> str:
    """['viejunas','envio'] → 'viejunas, envio' (vacío si no hay ninguna)."""
    return ", ".join(normalize_tags(tags))


# ─────────── Catálogo de etiquetas (songs/tags.json) ─────────── #

def tag_catalog_path(songs_dir) -> Path:
    return Path(songs_dir) / TAG_CATALOG_FILENAME


def load_tag_catalog(songs_dir) -> dict:
    """Lee `songs/tags.json`. Si no existe o está roto, devuelve {}.

    Un catálogo ausente es un estado PERFECTAMENTE VÁLIDO: las etiquetas son
    libres y el catálogo solo añade label/emoji/alias.
    """
    path = tag_catalog_path(songs_dir)
    if not path.exists():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return {}
    if not isinstance(raw, dict):
        return {}
    # Tolera el mapa envuelto {"tags": {...}}, igual que la app.
    if isinstance(raw.get("tags"), dict):
        raw = raw["tags"]

    catalog = {}
    for key, value in raw.items():
        slug = slugify_tag(key)
        if not slug:
            continue
        if isinstance(value, str):
            catalog[slug] = {"label": value.strip() or pretty_tag_label(slug)}
            continue
        if not isinstance(value, dict):
            continue
        entry = {}
        label = str(value.get("label") or "").strip()
        emoji = str(value.get("emoji") or "").strip()
        if label:
            entry["label"] = label
        if emoji:
            entry["emoji"] = emoji
        if isinstance(value.get("orden"), int):
            entry["orden"] = value["orden"]
        if value.get("destacada") is True:
            entry["destacada"] = True
        alias = [a for a in normalize_tags(value.get("alias") or []) if a != slug]
        if alias:
            entry["alias"] = alias
        catalog[slug] = entry
    return catalog


def save_tag_catalog(songs_dir, catalog: dict) -> Path:
    """Escribe `songs/tags.json` ordenado por slug (diffs legibles en git)."""
    path = tag_catalog_path(songs_dir)
    clean = {}
    for slug in sorted(catalog):
        entry = {k: v for k, v in (catalog[slug] or {}).items()
                 if v not in (None, "", [], False)}
        clean[slug] = entry
    path.write_text(json.dumps(clean, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8")
    return path


def catalog_aliases(catalog: dict) -> dict:
    """{alias: slug canónico}. Una etiqueta declarada nunca es alias de otra."""
    aliases = {}
    for slug, entry in (catalog or {}).items():
        for alias in (entry or {}).get("alias", []):
            if alias != slug:
                aliases[alias] = slug
    return {a: s for a, s in aliases.items() if a not in (catalog or {})}


def resolve_tag_catalog(songs_json: dict, catalog: dict) -> dict:
    """Catálogo RESUELTO que se publica en Firebase (`songs/tags`).

    Junta las etiquetas declaradas con las descubiertas en las canciones y les
    pone su recuento. Solo salen las que tienen al menos una canción: una
    etiqueta declarada pero sin usar no es descubrimiento, es ruido.
    """
    aliases = catalog_aliases(catalog)
    counts = {}
    for category in (songs_json or {}).values():
        for song in (category or {}).get("songs", []) or []:
            for slug in normalize_tags(song.get("tags") or [], aliases):
                counts[slug] = counts.get(slug, 0) + 1

    resolved = {}
    for slug, count in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        entry = dict(catalog.get(slug) or {})
        entry["label"] = entry.get("label") or pretty_tag_label(slug)
        entry["count"] = count
        resolved[slug] = entry
    return resolved
