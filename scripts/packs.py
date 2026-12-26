#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Packs de canciones (playlists): bloques de ~1 hora para los Villancicos
Solidarios, o cualquier otra lista ordenada que haga falta.

Viven en el repo, un JSON por pack en `packs/<slug>.json` (fuera de `songs/`,
para no disparar el CI que regenera el cantoral cada vez que se toca uno):

    {
      "title": "Mañana 1",
      "event": "Villancicos Solidarios 2025 · Edificio Hucha",
      "eventId": "villancicos-solidarios",
      "eventTitle": "Villancicos Solidarios",
      "year": 2025,
      "place": "Edificio Hucha",
      "choir": {"name": "Coro Consolación Castellón"},
      "order": 1,
      "date": "2025-12-20",
      "targetMinutes": 60,
      "notes": "",
      "items": [
        {"song": "navidad/hoy_ha_nacido", "title": "Hoy ha Nacido",
         "key": "D", "capo": 3, "notes": "🎻🎺", "page": "B15"},
        {"type": "break", "title": "Presentación de la hucha", "minutes": 3}
      ]
    }

- `song` es `categoría/slug`: la clave de la categoría en indice.json y el
  nombre del .cho sin el número ni la extensión. Renumerar no lo rompe; si la
  canción se cambia de categoría se encuentra igual (por el slug) y al guardar
  se corrige. `null` = todavía no está en el cantoral (se busca por título).
- `key`/`capo`/`notes` son de ESE día (tono y cejilla con que se toca en el
  pack, instrumentos…); no tocan la canción.
- `duration` (m:ss) en un ítem manda sobre la de la canción ({duracion:}); si
  no hay ninguna se cuenta la `defaultDuration` del pack (o DEFAULT_SECONDS) y
  el total sale con «≈».

- Los campos del evento (`eventId`, `eventTitle`, `year`, `place`, `choir`,
  `order`) son opcionales: la app agrupa los packs en Evento → Edición (año) →
  Repertorios y cada evento es de un coro. Los eventos conocidos y sus ediciones
  están en `packs/eventos.json` (no es un pack). `event` (texto) se mantiene para
  MCM App y las versiones viejas: con `eventTitle` + `year` se compone solo
  («{eventTitle} {year}» y « · {place}» si hay sitio). `start` (HH:MM) es la hora
  de inicio, si se sabe.

Ver docs/VILLANCICOS_SOLIDARIOS.md.
"""
from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import chordpro as cp

REPO_DIR = Path(__file__).resolve().parent.parent
PACKS_DIR = REPO_DIR / "packs"
DEFAULT_SECONDS = 150          # 2:30 si ni la canción ni el pack dicen otra cosa
                               # (en los Villancicos Solidarios caben ~24 por hora)
DEFAULT_TARGET = 60
_SLUG_RX = re.compile(r"^[a-z0-9][a-z0-9-]{0,60}$")
EVENTS_STEM = "eventos"        # packs/eventos.json: catálogo de eventos, NO es un pack
_EVENT_ID_RX = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
YEAR_MIN, YEAR_MAX = 2000, 2100


# ─────────────────────────── Identificadores ─────────────────────────── #

def pack_slug(title: str) -> str:
    return cp.slugify_tag(title)[:60] or "pack"


def song_slug(filename: str) -> str:
    """«19.hoy_ha_nacido.cho» / «01. Somos Consolacion.cho» → «hoy_ha_nacido» /
    «somos_consolacion». El número no forma parte: renumerar no lo cambia."""
    stem = re.sub(r"\.cho$", "", filename, flags=re.IGNORECASE)
    stem = re.sub(r"^\d+\s*\.\s*", "", stem)
    s = unicodedata.normalize("NFKD", stem)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")


def title_key(title: str) -> str:
    s = unicodedata.normalize("NFKD", title or "")
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r"\([^)]*\)|[¿?¡!]", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


# ─────────────────────────── Leer / guardar ─────────────────────────── #

def _path(slug: str) -> Path:
    if not _SLUG_RX.match(slug or ""):
        raise ValueError(f"Nombre de pack no válido: «{slug}»")
    if slug == EVENTS_STEM:
        raise ValueError(f"«{slug}» está reservado para el catálogo de eventos: elige otro nombre de pack.")
    return PACKS_DIR / f"{slug}.json"


def _clean(v) -> str:
    return re.sub(r"\s+", " ", str(v if v is not None else "")).strip()


def _int_field(v, label: str, lo: int, hi: Optional[int] = None) -> Optional[int]:
    """Entero opcional: vacío/None → None; «2026» y 2026.0 valen; lo demás, error."""
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    if isinstance(v, bool):
        raise ValueError(f"{label} tiene que ser un número.")
    try:
        if isinstance(v, float) and not v.is_integer():
            raise ValueError
        n = int(str(v).strip()) if isinstance(v, str) else int(v)
    except (TypeError, ValueError):
        raise ValueError(f"{label} tiene que ser un número entero.") from None
    if n < lo or (hi is not None and n > hi):
        raise ValueError(f"{label} tiene que estar entre {lo} y {hi}." if hi is not None
                         else f"{label} no puede ser menor que {lo}.")
    return n


def parse_year(v) -> Optional[int]:
    return _int_field(v, "El año", YEAR_MIN, YEAR_MAX)


def parse_choir(v) -> Optional[Dict[str, str]]:
    """`{id?, name}` → forma canónica. Vacío → None; con id pero sin nombre, error."""
    if v is None or v == "" or v == {}:
        return None
    if not isinstance(v, dict):
        raise ValueError("El coro va como {\"id\": …, \"name\": …}.")
    name, cid = _clean(v.get("name")), _clean(v.get("id"))
    if not name:
        if not cid:
            return None
        raise ValueError("El coro necesita un nombre («name»).")
    return {"id": cid, "name": name} if cid else {"name": name}


def parse_event_id(v) -> Optional[str]:
    v = _clean(v)
    if not v:
        return None
    if not _EVENT_ID_RX.match(v):
        raise ValueError(f"El id del evento va en minúsculas, números y guiones: «{v}».")
    return v


def parse_start(v) -> Optional[str]:
    """Hora de inicio «H:MM» / «HH:MM» → «HH:MM»."""
    v = _clean(v)
    if not v:
        return None
    m = re.fullmatch(r"(\d{1,2}):(\d{2})", v)
    if not m or int(m.group(1)) > 23 or int(m.group(2)) > 59:
        raise ValueError("La hora de inicio va como HH:MM.")
    return f"{int(m.group(1)):02d}:{m.group(2)}"


def compose_event(event_title: str, year, place: str = "") -> str:
    """«Villancicos Solidarios» + 2026 (+ «Edificio Hucha») → «Villancicos
    Solidarios 2026 · Edificio Hucha». Sin título o sin año no se compone: ''."""
    event_title, place = _clean(event_title), _clean(place)
    if not event_title or not year:
        return ""
    return f"{event_title} {year}" + (f" · {place}" if place else "")


# Orden de los campos del evento en el JSON (y en lo publicado).
EVENT_FIELDS = ("eventId", "eventTitle", "year", "place", "choir", "order")


def normalize(data: dict) -> dict:
    """Pack tal y como llega (del admin o de un fichero) → forma canónica."""
    if not isinstance(data, dict):
        raise ValueError("El pack tiene que ser un objeto JSON.")
    title = re.sub(r"\s+", " ", str(data.get("title") or "")).strip()
    if not title:
        raise ValueError("El pack necesita un título.")
    out: Dict[str, object] = {"title": title}
    event = str(data.get("event") or "").strip()
    # Evento estructurado (opcional). Con eventTitle + year el texto `event` se
    # compone solo: la estructura manda sobre lo que se haya escrito a mano.
    event_id = parse_event_id(data.get("eventId"))
    event_title = _clean(data.get("eventTitle"))
    year = parse_year(data.get("year"))
    place = _clean(data.get("place"))
    choir = parse_choir(data.get("choir"))
    order = _int_field(data.get("order"), "El orden", 0)
    event = compose_event(event_title, year, place) or event
    if event:
        out["event"] = event
    for k, v in (("eventId", event_id), ("eventTitle", event_title or None), ("year", year),
                 ("place", place or None), ("choir", choir), ("order", order)):
        if v is not None:
            out[k] = v
    notes = str(data.get("notes") or "").strip()
    if notes:
        out["notes"] = notes
    # ¿Es un ensayo? Solo para el admin: al montar un pack, los ensayos no cuentan
    # en «cuántas veces se ha cantado cada canción». Sin el campo se deduce del
    # título («Ensayo 2»); se guarda solo si se marca a mano (también `false`).
    if isinstance(data.get("rehearsal"), bool):
        out["rehearsal"] = data["rehearsal"]
    # El listado general de la edición (la «hoja» con todas, su tono, página e
    # instrumentos). Sus canciones con `off` están desactivadas ese año.
    if data.get("listado") is True:
        out["listado"] = True
    date = str(data.get("date") or "").strip()
    if date:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
            raise ValueError("La fecha va como AAAA-MM-DD.")
        out["date"] = date
    start = parse_start(data.get("start"))
    if start:
        out["start"] = start
    try:
        target = int(data.get("targetMinutes") or DEFAULT_TARGET)
    except (TypeError, ValueError):
        target = DEFAULT_TARGET
    out["targetMinutes"] = max(1, min(target, 600))
    dd = cp.format_duration(cp.parse_duration(data.get("defaultDuration") or ""))
    if dd:
        out["defaultDuration"] = dd
    items = []
    for raw in data.get("items") or []:
        if not isinstance(raw, dict):
            continue
        if raw.get("type") == "break":
            it = {"type": "break", "title": str(raw.get("title") or "Pausa").strip() or "Pausa"}
            try:
                it["minutes"] = max(0, min(int(raw.get("minutes") or 0), 240))
            except (TypeError, ValueError):
                it["minutes"] = 0
            items.append(it)
            continue
        song = str(raw.get("song") or "").strip().strip("/") or None
        if song and not re.fullmatch(r"[a-z0-9-]+/[a-z0-9_]+", song):
            raise ValueError(f"Referencia de canción rara: «{song}»")
        it = {"song": song, "title": str(raw.get("title") or "").strip()}
        if not it["title"] and not song:
            continue
        key = str(raw.get("key") or "").strip()
        if key:
            it["key"] = key
        capo = raw.get("capo")
        if isinstance(capo, str) and capo.strip().isdigit():
            capo = int(capo)
        if isinstance(capo, int) and 0 <= capo <= 12 and raw.get("capo") not in (None, ""):
            it["capo"] = capo
        dur = cp.format_duration(cp.parse_duration(raw.get("duration") or ""))
        if dur:
            it["duration"] = dur
        for k in ("notes", "page"):
            v = str(raw.get(k) or "").strip()
            if v:
                it[k] = v
        n = raw.get("n")
        if isinstance(n, str) and n.strip().isdigit():
            n = int(n)
        if isinstance(n, int) and not isinstance(n, bool) and 0 <= n <= 999:
            it["n"] = n                # su número en el listado (si aún no está en el cantoral)
        if raw.get("off") is True:
            it["off"] = True           # desactivada: este año no se canta
        items.append(it)
    out["items"] = items
    return out


def list_slugs(packs_dir: Optional[Path] = None) -> List[str]:
    packs_dir = packs_dir or PACKS_DIR
    if not packs_dir.exists():
        return []
    return sorted(p.stem for p in packs_dir.glob("*.json")
                  if _SLUG_RX.match(p.stem) and p.stem != EVENTS_STEM)


def load(slug: str, packs_dir: Optional[Path] = None) -> dict:
    path = _path(slug)
    if packs_dir:
        path = packs_dir / path.name
    if not path.exists():
        raise FileNotFoundError(slug)
    return normalize(json.loads(path.read_text(encoding="utf-8")))


def save(slug: str, data: dict) -> dict:
    pack = normalize(data)
    PACKS_DIR.mkdir(exist_ok=True)
    _path(slug).write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return pack


def delete(slug: str) -> None:
    _path(slug).unlink(missing_ok=True)


# ─────────────────────────── Catálogo de eventos ─────────────────────────── #
#
# `packs/eventos.json`: los eventos conocidos, el coro de cada uno y sus
# ediciones (años). No es un pack: list_slugs() / load() / save() no lo tocan.
#
#     {"villancicos-solidarios": {
#         "title": "Villancicos Solidarios",
#         "choir": {"name": "Coro Consolación Castellón"},
#         "color": "#dc2b23", "category": "navidad",
#         "editions": {"2025": {"place": "Edificio Hucha"},
#                      "2026": {"date": "2026-12-19"}}}}

def events_path() -> Path:
    return PACKS_DIR / f"{EVENTS_STEM}.json"


def normalize_events(data: dict) -> dict:
    """Catálogo tal y como llega → forma canónica (ediciones por año)."""
    if not isinstance(data, dict):
        raise ValueError("El catálogo de eventos tiene que ser un objeto JSON.")
    out: Dict[str, dict] = {}
    for raw_id, ev in data.items():
        eid = parse_event_id(raw_id)
        if not eid:
            raise ValueError("Hay un evento sin id.")
        if not isinstance(ev, dict):
            raise ValueError(f"El evento «{eid}» tiene que ser un objeto.")
        title = _clean(ev.get("title"))
        if not title:
            raise ValueError(f"El evento «{eid}» necesita un título.")
        item: Dict[str, object] = {"title": title}
        choir = parse_choir(ev.get("choir"))
        if choir:
            item["choir"] = choir
        # Solo para el editor: con qué color se reconoce y de qué categoría salen
        # sus canciones («» = de todo el cantoral). No van en lo publicado.
        color = _clean(ev.get("color")).lower()
        if re.fullmatch(r"#[0-9a-f]{6}", color):
            item["color"] = color
        if isinstance(ev.get("category"), str) and re.fullmatch(r"[a-z0-9-]*", ev["category"]):
            item["category"] = ev["category"]
        editions: Dict[str, dict] = {}
        raw_eds = ev.get("editions") or {}
        if not isinstance(raw_eds, dict):
            raise ValueError(f"Las ediciones de «{eid}» van como {{\"2026\": {{…}}}}.")
        for raw_year in sorted(raw_eds, key=lambda y: str(y)):
            year = parse_year(raw_year)
            if year is None:
                raise ValueError(f"Una edición de «{eid}» no tiene año.")
            ed = raw_eds[raw_year] or {}
            if not isinstance(ed, dict):
                raise ValueError(f"La edición {year} de «{eid}» tiene que ser un objeto.")
            clean_ed: Dict[str, str] = {}
            place = _clean(ed.get("place"))
            if place:
                clean_ed["place"] = place
            date = _clean(ed.get("date"))
            if date:
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
                    raise ValueError(f"La fecha de la edición {year} va como AAAA-MM-DD.")
                clean_ed["date"] = date
            editions[str(year)] = clean_ed
        item["editions"] = editions
        out[eid] = item
    return out


def load_events() -> dict:
    path = events_path()
    if not path.exists():
        return {}
    return normalize_events(json.loads(path.read_text(encoding="utf-8")))


def save_events(data: dict) -> dict:
    events = normalize_events(data)
    PACKS_DIR.mkdir(exist_ok=True)
    events_path().write_text(json.dumps(events, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return events


def add_event(title: str, choir_name: str = "", choir_id: str = "", event_id: str = "") -> Tuple[str, dict]:
    """«+ Nuevo evento»: lo añade al catálogo → (id, evento). El id sale del
    título si no se da."""
    title = _clean(title)
    if not title:
        raise ValueError("El evento necesita un título.")
    eid = parse_event_id(event_id) or cp.slugify_tag(title)[:60]
    if not eid or not _EVENT_ID_RX.match(eid):
        raise ValueError(f"No puedo sacar un id del título «{title}»: pon uno a mano.")
    events = load_events()
    if eid in events:
        raise ValueError(f"Ya hay un evento «{eid}».")
    ev: Dict[str, object] = {"title": title, "editions": {}}
    choir = parse_choir({"name": choir_name, "id": choir_id}) if _clean(choir_name) else None
    if choir:
        ev["choir"] = choir
    events[eid] = ev
    return eid, save_events(events)[eid]


def add_edition(event_id: str, year, place: str = "", date: str = "") -> dict:
    """«+ Nueva edición» de un evento. Si ya existe, completa lo que falte (el
    sitio y la fecha que se den) sin borrar nada → la edición."""
    events = load_events()
    eid = parse_event_id(event_id)
    if eid not in events:
        raise ValueError(f"No existe el evento «{event_id}».")
    y = parse_year(year)
    if y is None:
        raise ValueError("La edición necesita un año.")
    ed = dict(events[eid]["editions"].get(str(y)) or {})
    if _clean(place):
        ed["place"] = _clean(place)
    if _clean(date):
        ed["date"] = _clean(date)
    events[eid]["editions"][str(y)] = ed
    return save_events(events)[eid]["editions"][str(y)]


def event_defaults(event_id: str, year=None) -> dict:
    """Lo que un pack nuevo hereda de su evento y edición (sin `order`)."""
    events = load_events()
    eid = parse_event_id(event_id)
    if eid not in events:
        raise ValueError(f"No existe el evento «{event_id}».")
    ev = events[eid]
    out: Dict[str, object] = {"eventId": eid, "eventTitle": ev["title"]}
    if ev.get("choir"):
        out["choir"] = dict(ev["choir"])
    y = parse_year(year)
    if y is not None:
        ed = ev["editions"].get(str(y)) or {}
        out["year"] = y
        if ed.get("place"):
            out["place"] = ed["place"]
        if ed.get("date"):
            out["date"] = ed["date"]
    event = compose_event(ev["title"], y, str(out.get("place") or ""))
    if event:
        out["event"] = event
    return out


def next_order(event_id: str, year, exclude: str = "") -> int:
    """El siguiente `order` libre en una edición (los packs empiezan en 1)."""
    eid, y = parse_event_id(event_id), parse_year(year)
    top = 0
    for slug in list_slugs():
        if slug == exclude:
            continue
        try:
            p = load(slug)
        except (ValueError, OSError):
            continue
        if p.get("eventId") == eid and p.get("year") == y and isinstance(p.get("order"), int):
            top = max(top, p["order"])
    return top + 1


# ─────────── 🚫 Las que una edición no canta (en su listado general) ─────────── #

def listado_slug(event_id: str, year) -> Optional[str]:
    """El pack «listado general» (`listado: true`) de una edición, si lo hay."""
    eid, y = parse_event_id(event_id), parse_year(year)
    for slug in list_slugs():
        try:
            p = load(slug)
        except (ValueError, OSError):
            continue
        if p.get("listado") and p.get("eventId") == eid and p.get("year") == y:
            return slug
    return None


def _number_of(filename: str) -> Optional[int]:
    m = re.match(r"(\d+)\.", filename or "")
    return int(m.group(1)) if m else None


def new_listado(event_id: str, year, index: SongIndex) -> dict:
    """Un listado general nuevo para la edición: todas las de Navidad, por número."""
    rows = sorted((r for r in index.by_ref.values() if r.get("category_key") == "navidad"),
                  key=lambda r: (_number_of(r["filename"]) is None, _number_of(r["filename"]) or 0,
                                 title_key(r.get("title") or "")))
    items = []
    for r in rows:
        it = {"song": r["ref"], "title": r.get("title") or ""}
        n = _number_of(r["filename"])
        if n is not None:
            it["n"] = n
        items.append(it)
    return normalize(dict(event_defaults(event_id, year), title="Listado general", listado=True,
                          notes="Todas las canciones de la edición. Las grises (🚫) no se cantan este año.",
                          items=items))


def set_song_off(event_id: str, year, ref: Optional[str], title: str, off: bool,
                 index: SongIndex) -> Tuple[str, dict]:
    """Marca (o desmarca) una canción como «este año no se canta» en el listado
    general de la edición; si la edición no tiene listado, se crea con todas
    las de Navidad. → (slug, pack guardado).

    La canción se busca por su canción enlazada (`ref`) o, si no tiene, por el
    título. Si no está en el listado y se desactiva, se añade al final.
    """
    if parse_event_id(event_id) is None or parse_year(year) is None:
        raise ValueError("El pack no tiene evento y año: no se sabe de qué edición es.")
    slug = listado_slug(event_id, year)
    if slug:
        pack = load(slug)
    else:
        pack = new_listado(event_id, year, index)
        slug = pack_slug(f"{event_id} {year} listado")
    want = title_key(title)
    hit = None
    for it in pack.get("items", []):
        if it.get("type") == "break":
            continue
        row, _ = index.find(it.get("song"), it.get("title", ""))
        same = (ref and row and row["ref"] == ref) or (not ref and title_key(it.get("title", "")) == want)
        if same:
            hit = it
            break
    if hit is None:
        if not off:
            return slug, save(slug, pack)
        hit = {"song": ref, "title": title}
        n = _number_of((index.by_ref.get(ref) or {}).get("filename", "")) if ref else None
        if n is not None:
            hit["n"] = n
        pack["items"].append(hit)
    if off:
        hit["off"] = True
    else:
        hit.pop("off", None)
    return slug, save(slug, relink(pack, index))


# ─────────────────────────── Resolver canciones ─────────────────────────── #

def in_navidad(row: dict) -> bool:
    return row.get("category_key") == "navidad" or any(
        a.get("category") == "navidad" for a in row.get("alsoIn") or [])


class SongIndex:
    """Índice de las canciones del repo para resolver los `song` de un pack.

    `rows` son filas como las de admin/server.list_repo_songs (path, filename,
    title, key, capo, duration, category_key…).
    """

    def __init__(self, rows: List[dict]):
        self.by_ref: Dict[str, dict] = {}
        self.by_slug: Dict[str, List[dict]] = {}
        self.by_title: Dict[str, List[dict]] = {}
        self.by_filename: Dict[str, List[dict]] = {}
        for r in rows:
            slug = song_slug(r["filename"])
            r = dict(r, ref=f"{r.get('category_key') or ''}/{slug}")
            self.by_ref[r["ref"]] = r
            self.by_slug.setdefault(slug, []).append(r)
            self.by_filename.setdefault(r["filename"], []).append(r)
            self.by_title.setdefault(title_key(r.get("title") or ""), []).append(r)

    def _fuzzy(self, title: str) -> List[dict]:
        """«Hecho con tus sueños 2014» ↔ «Hecho con tus sueños'14», «Ande la
        Marimorena» ↔ «Ande ande la Marimorena»: parecido de verdad (≥ 0,82)."""
        import difflib
        key = title_key(title)
        best, score = [], 0.0
        for k, rows in self.by_title.items():
            if not k:
                continue
            r = difflib.SequenceMatcher(None, key, k).ratio()
            if r > score:
                best, score = rows, r
        return best if score >= 0.82 else []

    def find(self, ref: Optional[str], title: str = "") -> Tuple[Optional[dict], str]:
        """→ (fila, estado). Estado: ok | moved | by_title | elsewhere | missing.
        Con «elsewhere» la fila es solo una sugerencia: no se enlaza."""
        if ref:
            if ref in self.by_ref:
                return self.by_ref[ref], "ok"
            slug = ref.split("/", 1)[-1]
            cands = self.by_slug.get(slug, [])
            if len(cands) == 1:
                return cands[0], "moved"
        cands = self.by_title.get(title_key(title), []) if title else []
        if not cands and title:
            cands = self._fuzzy(title)
        # Por el título solo se enlaza sola una canción de Navidad (propia o
        # traída con {tambien_en: navidad}): «Hallelujah» del pack es la versión
        # navideña, no la de Aleluya. Si solo hay una parecida en otra categoría,
        # se sugiere («elsewhere») pero no se enlaza.
        nav = [r for r in cands if in_navidad(r)]
        if nav:
            nav.sort(key=lambda r: r.get("category_key") != "navidad")
            return nav[0], "by_title"
        if cands:
            return cands[0], "elsewhere"
        return None, "missing"

    def by_file(self, filename: str, category: str = "") -> Optional[dict]:
        """La canción de un fichero tal y como lo nombra la app («06.el_chiquirritin.cho»,
        con su categoría o sin ella). Con varias del mismo nombre: la de esa categoría,
        si no la de Navidad; si sigue habiendo dudas, ninguna."""
        cands = self.by_filename.get(filename or "", [])
        if category:
            cands = [r for r in cands if r.get("category_key") == category] or cands
        if len(cands) > 1:
            cands = [r for r in cands if r.get("category_key") == "navidad"] or cands
        return cands[0] if len(cands) == 1 else None


def resolve(pack: dict, index: SongIndex) -> dict:
    """Pack + canciones del repo → lo que pinta el admin: cada ítem con su
    canción (si la hay), duración que cuenta y minuto en que empieza."""
    t = 0
    estimated = False
    items = []
    default = cp.parse_duration(pack.get("defaultDuration") or "") or DEFAULT_SECONDS
    for it in pack.get("items", []):
        it = dict(it)
        if it.get("type") == "break":
            secs = int(it.get("minutes") or 0) * 60
            it.update(start=t, seconds=secs)
            t += secs
            items.append(it)
            continue
        row, status = index.find(it.get("song"), it.get("title", ""))
        if status == "elsewhere":
            it["suggestion"] = {"path": row["path"], "title": row.get("title") or "",
                                "category_key": row.get("category_key") or ""}
            row, status = None, "missing"
        it["status"] = status
        if row:
            it["ref"] = row["ref"]
            it["path"] = row["path"]
            it["songTitle"] = row.get("title") or ""
            it["songKey"] = row.get("key") or ""
            it["songCapo"] = row.get("capo") or 0
            it["songDuration"] = row.get("duration") or ""
            it["artist"] = row.get("artist") or ""
            it["subcategory"] = row.get("subcategory") or ""
            it["hasTodo"] = bool(row.get("has_todo"))
            if not it.get("title"):
                it["title"] = row.get("title") or ""
        secs = cp.parse_duration(it.get("duration") or it.get("songDuration") or "")
        if not secs:
            secs = default
            estimated = True
        it.update(start=t, seconds=secs, estimated=not (it.get("duration") or it.get("songDuration")))
        t += secs
        items.append(it)
    return dict(pack, items=items, totalSeconds=t, estimated=estimated)


def relink(pack: dict, index: SongIndex) -> dict:
    """Fija en el pack las canciones encontradas por título o movidas, para que
    la próxima vez no haya que adivinar."""
    out = dict(pack, items=[])
    for it in pack.get("items", []):
        it = dict(it)
        if it.get("type") != "break":
            row, status = index.find(it.get("song"), it.get("title", ""))
            if row and status in ("moved", "by_title"):
                it["song"] = row["ref"]
        out["items"].append(it)
    return out


# ─────────────────── Desde una playlist de la app (código) ─────────────────── #
# Las playlists que se comparten en las apps viven en Firebase
# `playlistShares/<código de 4 cifras>` (mcmcantoral: services/cloudPlaylistService.ts):
# `songs` (MCM App: filename + transpose) y, en MCM Cantoral, además `items`
# (con categoría, tono, cejilla, notas y pausas). Ver docs/VILLANCICOS_SOLIDARIOS.md §3.

_NOTES_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
_NOTE_INDEX = {n: i for i, n in enumerate(_NOTES_SHARP)}
_NOTE_INDEX.update({"Db": 1, "Eb": 3, "Gb": 6, "Ab": 8, "Bb": 10, "Cb": 11, "Fb": 4, "E#": 5, "B#": 0})
_FLAT_KEYS = {"F", "Bb", "Eb", "Ab", "Db", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm"}


def transpose_key(key: str, semitones: int) -> str:
    """«G» +2 → «A», «Am» −2 → «Gm», «Bb» +1 → «B». Lo que no se entienda, igual."""
    m = re.match(r"^\s*([A-G][#b]?)(.*)$", key or "")
    if not m or not semitones or m.group(1) not in _NOTE_INDEX:
        return key or ""
    root = _NOTES_SHARP[(_NOTE_INDEX[m.group(1)] + int(semitones)) % 12]
    flat = {"C#": "Db", "D#": "Eb", "F#": "Gb", "G#": "Ab", "A#": "Bb"}
    if root in flat and (flat[root] + m.group(2).strip()) in _FLAT_KEYS:
        root = flat[root]
    return root + m.group(2)


def playlist_code(code: str) -> str:
    code = str(code or "").strip()
    if not re.fullmatch(r"\d{4}", code):
        raise ValueError("El código de una playlist son 4 cifras.")
    return code


def fetch_cloud_playlist(code: str, firebase_url: str, token: str = "") -> Optional[dict]:
    """GET `playlistShares/<código>` → la playlist, o None si no existe."""
    import urllib.parse
    import urllib.request
    code = playlist_code(code)
    if not firebase_url:
        raise ValueError("Falta FIREBASE_URL en el .env de la raíz del repo.")
    url = f"{firebase_url.rstrip('/')}/playlistShares/{code}.json"
    if token and not token.startswith("AIza"):
        url += "?auth=" + urllib.parse.quote(token, safe="")
    with urllib.request.urlopen(urllib.request.Request(url), timeout=25) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data if isinstance(data, dict) else None


def items_from_playlist(raw: dict, index: SongIndex) -> Tuple[List[dict], List[str]]:
    """Playlist compartida → ítems de pack, y los ficheros que no están en el repo.
    Usa `items` (MCM Cantoral) si los trae; si no, `songs` (MCM App). El tono del
    día sale de `key` o, si solo viene `transpose`, del de la canción movido."""
    if isinstance(raw.get("items"), list) and raw["items"]:
        songs = [s for s in raw["items"] if isinstance(s, dict)]
    else:
        songs = sorted((s for s in raw.get("songs") or [] if isinstance(s, dict)),
                       key=lambda s: s.get("order") or 0)
    items, missing = [], []
    for s in songs:
        if s.get("type") == "break":
            items.append({"type": "break", "title": str(s.get("title") or "Pausa"),
                          "minutes": int(s.get("minutes") or 0)})
            continue
        filename = str(s.get("filename") or "")
        row = index.by_file(filename, str(s.get("category") or ""))
        if row is None:
            title = str(s.get("title") or "") or re.sub(r"^\d+\.|\.cho$", "", filename).replace("_", " ").strip()
            missing.append(filename or title)
            items.append({"title": title})
            continue
        it: Dict[str, object] = {"song": row["ref"], "title": str(s.get("title") or row.get("title") or "")}
        key = str(s.get("key") or "").strip()
        if not key and int(s.get("transpose") or 0) and row.get("key"):
            key = transpose_key(row["key"], int(s["transpose"]))
        if key and key != row.get("key"):
            it["key"] = key
        if isinstance(s.get("capo"), int) and s["capo"] > 0:
            it["capo"] = s["capo"]
        for k in ("notes", "duration"):
            if s.get(k):
                it[k] = str(s[k])
        items.append(it)
    return items, missing


def pack_from_playlist(code: str, raw: Optional[dict], index: SongIndex,
                       event_id: str = "", year=None, title: str = "") -> Tuple[dict, List[str]]:
    """Un pack nuevo (sin guardar) con las canciones de la playlist `code`, en la
    edición `event_id`/`year` si se da (evento, sitio, coro y el siguiente orden)."""
    code = playlist_code(code)
    if not raw:
        raise LookupError(f"No hay ninguna playlist con el código {code} (o ha caducado).")
    items, missing = items_from_playlist(raw, index)
    if not items:
        raise ValueError(f"La playlist {code} está vacía.")
    pack: Dict[str, object] = {"title": (title or str(raw.get("name") or "") or f"Playlist {code}").strip(),
                               "items": items,
                               "notes": f"Desde la playlist {code}" + (f" («{raw['name']}»)" if raw.get("name") else "") + "."}
    if raw.get("date"):
        pack["date"] = str(raw["date"])
    if event_id:
        d = event_defaults(event_id, year)
        d.pop("date", None)        # la fecha de la edición es la del evento, no la de este pack
        pack.update(d)
        pack["order"] = next_order(event_id, year)
    elif raw.get("event"):
        pack["event"] = str(raw["event"])
    return pack, missing


# ─────────────────────────── Exportar ─────────────────────────── #

def clock(secs: int) -> str:
    secs = int(secs or 0)
    h, m = divmod(secs // 60, 60)
    return f"{h}:{m:02d}" if h else f"{m}′"


def _tone(it: dict) -> str:
    key = it.get("key") or it.get("songKey") or ""
    capo = it["capo"] if "capo" in it else it.get("songCapo") or 0
    parts = [key] if key else []
    if capo:
        parts.append(f"C/{capo}")
    return " ".join(parts)


def export_text(rp: dict) -> str:
    """Para mandar por WhatsApp: una línea por canción."""
    head = f"🎄 *{rp['title']}*"
    if rp.get("event"):
        head += f" — {rp['event']}"
    if rp.get("date"):
        y, m, d = rp["date"].split("-")
        head += f" ({d}/{m})"
    lines = [head, f"⏱ {'≈ ' if rp.get('estimated') else ''}{clock(rp['totalSeconds'])} "
                   f"(objetivo {rp['targetMinutes']}′)", ""]
    n = 0
    for it in rp["items"]:
        if it.get("type") == "break":
            lines.append(f"   ⏸ {it['title']}" + (f" ({it['minutes']}′)" if it.get("minutes") else ""))
            continue
        n += 1
        extra = " · ".join(x for x in (_tone(it), it.get("notes", "")) if x)
        lines.append(f"{n}. {it.get('title') or it.get('songTitle')}" + (f" — {extra}" if extra else ""))
    if rp.get("notes"):
        lines += ["", rp["notes"]]
    return "\n".join(lines) + "\n"


def export_markdown(rp: dict) -> str:
    """Tabla para pegar en un documento o en un issue."""
    out = [f"# {rp['title']}", ""]
    meta = [x for x in (rp.get("event"), rp.get("date")) if x]
    if meta:
        out += [" · ".join(meta), ""]
    out += [f"Duración: {'≈ ' if rp.get('estimated') else ''}{clock(rp['totalSeconds'])} "
            f"(objetivo {rp['targetMinutes']}′)", "",
            "| # | Empieza | Canción | Tono | Notas | Pág. |", "|---|---|---|---|---|---|"]
    n = 0
    for it in rp["items"]:
        if it.get("type") == "break":
            out.append(f"|  | {clock(it['start'])} | ⏸ *{it['title']}* ({it.get('minutes', 0)}′) |  |  |  |")
            continue
        n += 1
        title = (it.get("title") or it.get("songTitle") or "").replace("|", "/")
        out.append(f"| {n} | {clock(it['start'])} | {title} | {_tone(it)} | "
                   f"{(it.get('notes') or '').replace('|', '/')} | {it.get('page', '')} |")
    if rp.get("notes"):
        out += ["", rp["notes"]]
    return "\n".join(out) + "\n"


# ─────────────────────────── Listado del Edificio Hucha ─────────────────────────── #

def parse_tone(raw: str) -> Dict[str, object]:
    """«Do C/7 = SOL» → {key: C, capo: 7, notes: '= SOL'}. Lo que no se entiende
    se queda en notes, tal cual."""
    import villancicos_docx as vd
    raw = re.sub(r"\s+", " ", raw or "").strip()
    out: Dict[str, object] = {}
    if not raw:
        return out
    m = re.match(r"^(\S+)\s*(?:[Cc]\s*/\s*(\d*))?\s*(.*)$", raw)
    rest = raw
    if m:
        tr = vd.translate_token(m.group(1))
        if tr and len(tr) == 1:
            out["key"] = tr[0]
            rest = ""
            if m.group(2):
                out["capo"] = int(m.group(2))
            if m.group(3):
                rest = m.group(3)
        elif tr:
            rest = raw
    if rest:
        out["notes"] = rest
    return out


def packs_from_listado(docx_path: Path) -> List[dict]:
    """Los «PACK DE CANCIONES …» del Word del listado (tablas de dos en dos:
    nombre del pack en una fila y sus canciones debajo) → packs sin canciones
    enlazadas todavía (se enlazan por título según se vayan importando). El
    listado general (N. / Canción / Tono / Pág / Cosas) sale como el pack
    «Repertorio», con los instrumentos de cada una en las notas."""
    import zipfile
    from xml.etree import ElementTree as ET
    W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

    def txt(el):
        return re.sub(r"\s+", " ", "".join(t.text or "" for t in el.iter(W + "t"))).strip()

    def gray(tc) -> bool:
        """Texto en gris claro (todas las letras): en el listado, desactivada."""
        cols = []
        for r in tc.iter(W + "r"):
            if not "".join(t.text or "" for t in r.iter(W + "t")).strip():
                continue
            c = r.find(f"{W}rPr/{W}color")
            v = (c.get(W + "val") if c is not None else "") or ""
            cols.append(v)
        def light(v):
            return bool(re.fullmatch(r"[0-9a-fA-F]{6}", v)) and min(int(v[i:i + 2], 16) for i in (0, 2, 4)) >= 0xB0
        return bool(cols) and all(light(v) for v in cols)

    with zipfile.ZipFile(docx_path) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    trs = [tr.findall(W + "tc") for tr in root.iter(W + "tr")]
    rows = [[txt(tc) for tc in tcs] for tcs in trs]
    grays = [[gray(tc) for tc in tcs] for tcs in trs]

    packs: List[dict] = []
    repertorio: List[dict] = []
    derecha: List[dict] = []           # la columna de la derecha del listado (va detrás)
    current: List[Optional[dict]] = [None, None]
    for cells, grey in zip(rows, grays):
        joined = " ".join(cells)
        if "PACK DE CANCIONES" in joined.upper():
            names = [c for c in cells if c.upper().startswith("PACK DE CANCIONES")]
            current = []
            for name in names:
                title = re.sub(r"(?i)^pack de canciones\s*", "", name).strip()
                if not title:
                    title = f"Pack antiguo {sum(1 for p in packs if p['title'].startswith('Pack antiguo')) + 1}"
                pack = {"title": title, "items": []}
                if title.startswith("Pack antiguo"):
                    pack["notes"] = "De otra edición: las páginas (A7, B13…) son de otro cantoral en papel."
                if re.search(r"(?i)extra|secundario", title):
                    pack["notes"] = "Extra, secundario"
                    pack["title"] = re.sub(r"\s*\[.*\]\s*", "", title).strip()
                if pack["title"].isupper():
                    pack["title"] = pack["title"].capitalize()
                packs.append(pack)
                current.append(pack)
            continue
        if cells and cells[0] == "Orden" and len(current) == 2 and all(current) \
                and any(c["items"] for c in current):
            # Otra tabla «Orden | N | NOMBRE» bajo la misma cabecera: otros dos packs.
            current = []
            for _ in range(2):
                pack = {"title": f"Pack antiguo {sum(1 for p in packs if p['title'].startswith('Pack antiguo')) + 1}",
                        "notes": "De otra edición: las páginas (A7, B13…) son de otro cantoral en papel.",
                        "items": []}
                packs.append(pack)
                current.append(pack)
            continue
        if cells and cells[0] in ("#", "Orden", "N."):
            continue
        # Listado general: N. | Canción | Tono | Pág | Cosas | (vacío) | N. | Canción | Tono | Pág | Veces
        if len(cells) >= 11 and not current[0]:
            for col, (n, title, tone, page, notes, off) in (
                    (repertorio, (cells[0], cells[1], cells[2], cells[3], cells[4], grey[1])),
                    (derecha, (cells[6], cells[7], cells[8], cells[9], cells[10], grey[7]))):
                if title:
                    it = {"song": None, "title": title.strip("¿? ")}
                    it.update(parse_tone(tone))
                    if page:
                        it["page"] = page
                    if notes:
                        it["notes"] = (it.get("notes", "") + " " + notes).strip()
                    if n.isdigit():
                        it["n"] = int(n)
                    if off:
                        it["off"] = True
                    col.append(it)
            continue
        # Filas de los packs con nombre: # | Canción | Tono | Pág | (vacío) | # | Canción | Tono | Pág
        if len(cells) >= 9 and len(current) == 2 and all(current):
            for pack, (title, tone, page) in zip(current, ((cells[1], cells[2], cells[3]),
                                                           (cells[6], cells[7], cells[8]))):
                if title:
                    it = {"song": None, "title": title.strip("¿? ")}
                    it.update(parse_tone(tone))
                    if page:
                        it["page"] = page
                    pack["items"].append(it)
            continue
        # Los «PACK DE CANCIONES» viejos: Orden | N | NOMBRE | (vacío) | Orden | N | NOMBRE
        if len(cells) >= 7 and len(current) == 2 and all(current):
            for pack, (page, title) in zip(current, ((cells[1], cells[2]), (cells[5], cells[6]))):
                if title:
                    t = title.capitalize() if title.isupper() else title
                    pack["items"].append({"song": None, "title": t, "page": page})
    repertorio += derecha              # como se lee la hoja: primero una columna y luego la otra
    if repertorio:
        packs.insert(0, {"title": "Repertorio", "listado": True,
                         "notes": "Todas las del listado, con tono, página del cantoral en papel e "
                                  "instrumentos. Las grises (🚫) no se cantan este año.",
                         "items": repertorio})
    return [p for p in packs if p["items"]]


# ─────────────────────────── Publicar en Firebase ─────────────────────────── #
#
# La app (MCM Cantoral) lee los bloques de `songs/packs` con el formato de
# siempre `{data, updatedAt}`. Cada canción va RESUELTA a su categoría y su
# fichero de ahora (los números cambian al reordenar; por eso en el repo se
# guarda `categoría/slug` y se resuelve al publicar). La app descarta una
# canción sin fichero: las que aún no están en el cantoral se publican como
# una línea de aviso (pausa de 0 min con el título) para que no desaparezcan
# del bloque sin que nadie se entere.

MISSING_PREFIX = "🎵 "
MISSING_SUFFIX = " (aún no está en la app)"


def publishable(pack: dict, index: SongIndex) -> Tuple[dict, List[str]]:
    """Pack del repo → lo que se publica, y los títulos que no se encontraron."""
    out: Dict[str, object] = {}
    # Los campos opcionales solo salen si el pack los tiene (`order` 0 vale).
    for k in ("title", "event") + EVENT_FIELDS + ("date", "start", "targetMinutes", "notes"):
        if pack.get(k) not in (None, "", {}):
            out[k] = pack[k]
    if not out.get("event"):          # pack con eventTitle + year pero sin texto
        event = compose_event(pack.get("eventTitle") or "", pack.get("year"), pack.get("place") or "")
        if event:
            out["event"] = event
    items, missing = [], []
    total = 0
    default = cp.parse_duration(pack.get("defaultDuration") or "") or DEFAULT_SECONDS
    for it in pack.get("items", []):
        if it.get("off"):
            continue                   # desactivada: este año no se canta
        if it.get("type") == "break":
            items.append({"type": "break", "title": it.get("title") or "Pausa",
                          "minutes": int(it.get("minutes") or 0)})
            total += int(it.get("minutes") or 0) * 60
            continue
        row, status = index.find(it.get("song"), it.get("title", ""))
        if row is None or status == "elsewhere":
            title = it.get("title") or (it.get("song") or "").split("/")[-1]
            missing.append(title)
            items.append({"type": "break", "title": f"{MISSING_PREFIX}{title}{MISSING_SUFFIX}", "minutes": 0})
            continue
        dur = it.get("duration") or row.get("duration") or ""
        entry = {"category": row["category_key"], "filename": row["filename"],
                 "title": it.get("title") or row.get("title") or ""}
        for k in ("key", "notes"):
            if it.get(k):
                entry[k] = it[k]
        if isinstance(it.get("capo"), int) and it["capo"] > 0:
            entry["capo"] = it["capo"]
        if dur:
            entry["duration"] = dur
        items.append(entry)
        total += cp.parse_duration(dur) or default
    out["items"] = items
    out["totalSeconds"] = total
    return out, missing


def publish_payload(index: SongIndex, packs_dir: Optional[Path] = None) -> Tuple[dict, Dict[str, List[str]]]:
    """Todos los packs del repo → `songs/packs/data`, y lo que falta en cada uno."""
    data, report = {}, {}
    for slug in list_slugs(packs_dir):
        data[slug], report[slug] = publishable(load(slug, packs_dir), index)
    return data, report


def publish(data: dict, firebase_url: str, token: str = "") -> None:
    """Sube `songs/packs/{data, updatedAt}` (PUT: lo que no está en el repo se va)."""
    import time
    import urllib.request
    base = firebase_url.rstrip("/")
    auth = f"?auth={token}" if token else ""

    def put(path: str, body: bytes) -> None:
        req = urllib.request.Request(f"{base}/{path}.json{auth}", data=body, method="PUT",
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            if not 200 <= resp.status < 300:
                raise RuntimeError(f"Firebase contestó {resp.status} en {path}")
            resp.read()
    put("songs/packs/data", json.dumps(data, ensure_ascii=False).encode("utf-8"))
    put("songs/packs/updatedAt", json.dumps(str(int(time.time()))).encode("utf-8"))


# ─────────────────────────── Sin el admin ─────────────────────────── #

def repo_rows(songs_dir: Path = REPO_DIR / "songs") -> List[dict]:
    """Las canciones del repo leídas directamente (para usar esto sin el admin)."""
    indice = json.loads((songs_dir / "indice.json").read_text(encoding="utf-8"))
    by_letter = {}
    for key, info in indice.items():
        m = re.match(r"\s*([A-Z])\.", info.get("categoryTitle", ""))
        if m:
            by_letter[m.group(1)] = key
    rows = []
    for folder in sorted(p for p in songs_dir.iterdir() if p.is_dir()):
        m = re.match(r"([A-Z])\.", folder.name)
        if not m:
            continue
        for cho in sorted(folder.glob("*.cho")):
            text = cho.read_text(encoding="utf-8")
            meta, extra = cp.parse_basic_meta(text), cp.parse_media(text)
            rows.append({
                "path": str(cho.relative_to(songs_dir.parent)), "filename": cho.name,
                "category_key": by_letter.get(m.group(1), ""), "title": meta["title"],
                "artist": meta["author"], "key": meta["key"], "capo": meta["capo"],
                "duration": extra["duration"], "subcategory": extra["subcategory"],
                "alsoIn": extra["alsoIn"],
                "has_todo": bool(re.search(r"\bTO\s+DO\b", text)),
            })
    return rows


def main(argv=None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description="Packs de canciones (playlists) del repo.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list", help="los packs y su duración")
    ex = sub.add_parser("export", help="un pack en texto (WhatsApp) o Markdown")
    ex.add_argument("slug")
    ex.add_argument("--md", action="store_true")
    pb = sub.add_parser("publish", help="sube los packs a Firebase (songs/packs) para la app")
    pb.add_argument("--dry-run", action="store_true", help="enseña lo que subiría, sin subir nada")
    im = sub.add_parser("importar-listado", help="crea packs desde un Word de listado")
    im.add_argument("docx", type=Path)
    im.add_argument("--evento", default="", help="texto libre del evento (si no hay --evento-id)")
    im.add_argument("--evento-id", default="", help="evento de packs/eventos.json (rellena título, coro y sitio)")
    im.add_argument("--año", "--anio", dest="anio", default="", help="edición (año) del evento")
    im.add_argument("--prefijo", default="")
    im.add_argument("--solo-listado", action="store_true",
                    help="solo el listado general (la primera hoja), sin los packs de mañana/tarde")
    ip = sub.add_parser("importar-playlist", help="crea un pack desde una playlist de la app (código de 4 cifras)")
    ip.add_argument("codigo")
    ip.add_argument("--evento-id", default="", help="evento de packs/eventos.json")
    ip.add_argument("--año", "--anio", dest="anio", default="", help="edición (año) del evento")
    ip.add_argument("--titulo", default="", help="título del pack (si no, el nombre de la playlist)")
    ip.add_argument("--fecha", default="", help="AAAA-MM-DD")
    ip.add_argument("--ensayo", action="store_true", help="es un ensayo (no cuenta en «veces cantada»)")
    ip.add_argument("--slug", default="", help="nombre del fichero (si no, sale del título)")
    args = ap.parse_args(argv)
    index = SongIndex(repo_rows())
    if args.cmd == "importar-playlist":
        import os
        try:
            raw = fetch_cloud_playlist(args.codigo, os.environ.get("FIREBASE_URL", "").strip(),
                                       os.environ.get("FIREBASE_TOKEN", "").strip())
            pack, missing = pack_from_playlist(args.codigo, raw, index, args.evento_id, args.anio or None,
                                               args.titulo)
        except (ValueError, LookupError) as e:
            print(f"✗ {e}")
            return 2
        if args.fecha:
            pack["date"] = args.fecha
        if args.ensayo:
            pack["rehearsal"] = True
        slug = args.slug or pack_slug(str(pack["title"]))
        if (PACKS_DIR / f"{slug}.json").exists():
            print(f"✗ packs/{slug}.json ya existe: usa --slug para otro nombre.")
            return 2
        saved = save(slug, relink(pack, index))
        print(f"+ packs/{slug}.json ({len(saved['items'])} ítems)"
              + (f"  → {saved.get('event')} · nº {saved.get('order')}" if saved.get("eventId") else ""))
        if missing:
            print(f"⚠ {len(missing)} no están en el repo: " + ", ".join(missing))
        return 0
    if args.cmd == "list":
        for slug in list_slugs():
            rp = resolve(load(slug), index)
            faltan = sum(1 for it in rp["items"] if it.get("status") == "missing")
            print(f"{slug:<32} {rp['title']:<24} {clock(rp['totalSeconds']):>6} / "
                  f"{rp['targetMinutes']}′  {len(rp['items'])} ítems"
                  + (f"  ({faltan} sin canción)" if faltan else ""))
        return 0
    if args.cmd == "publish":
        import os
        data, report = publish_payload(index)
        for slug, missing in report.items():
            n = sum(1 for it in data[slug]["items"] if it.get("filename"))
            print(f"{slug:<32} {n:>3} canciones" + (f"  ⚠ {len(missing)} aún no están: "
                  + ", ".join(missing[:6]) + ("…" if len(missing) > 6 else "") if missing else ""))
        if args.dry_run:
            print(json.dumps(data, ensure_ascii=False, indent=2)[:3000])
            return 0
        url = os.environ.get("FIREBASE_URL", "").strip()
        if not url:
            print("Falta FIREBASE_URL (y FIREBASE_TOKEN si la base lo pide). Con --dry-run se ve "
                  "lo que se subiría.")
            return 2
        publish(data, url, os.environ.get("FIREBASE_TOKEN", "").strip())
        print(f"✅ {len(data)} packs publicados en songs/packs")
        return 0
    if args.cmd == "export":
        rp = resolve(load(args.slug), index)
        print(export_markdown(rp) if args.md else export_text(rp), end="")
        return 0
    base = {}
    if args.evento_id:
        try:
            if not args.anio:
                raise ValueError("Con --evento-id hace falta --año.")
            base = event_defaults(args.evento_id, args.anio)
        except ValueError as e:
            ev = ", ".join(load_events()) or "(ninguno: packs/eventos.json no existe)"
            print(f"✗ {e} Eventos conocidos: {ev}")
            return 2
        if "place" not in base:
            print(f"⚠ La edición {args.anio} de «{args.evento_id}» no tiene sitio en packs/eventos.json.")
    elif args.anio:
        print("✗ --año va con --evento-id.")
        return 2
    packs = packs_from_listado(args.docx)
    if args.solo_listado:
        packs = [p for p in packs if p.get("listado")]
    # `order` sigue el orden del Word; el listado general («Repertorio») va el
    # último: no es un bloque más, es el resumen de todos.
    packs.sort(key=lambda p: bool(p.get("listado")))
    order = next_order(args.evento_id, args.anio) if base else 0
    for pack in packs:
        if base:
            pack.update({k: v for k, v in base.items() if k != "date"})
            pack["order"] = order
        elif args.evento:
            pack["event"] = args.evento
        order += 1
        slug = pack_slug(f"{args.prefijo} {pack['title']}")
        if (PACKS_DIR / f"{slug}.json").exists():
            print(f"= {slug} ya existe, no lo toco")
            continue
        saved = save(slug, pack)
        print(f"+ packs/{slug}.json ({len(pack['items'])})" + (f"  → {saved['event']} · nº {saved['order']}" if base else ""))
    return 0


if __name__ == "__main__":
    import sys
    sys.exit(main())
