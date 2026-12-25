#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""API de la sección 🎄 Villancicos Solidarios del admin.

Se engancha al Flask de server.py con `register(app, srv)` (srv = el propio
módulo server, para reutilizar sus utilidades: listado del repo, backups,
cabecera de metadatos…). Va aparte para no engordar más server.py.

  GET  /api/villancicos/overview          canciones de Navidad (propias y
                                          prestadas) por subcategoría, y el
                                          `nextNumber` de los villancicos nuevos
  GET  /api/villancicos/next-number       el número del final de Navidad
  (el número de cada canción se cambia con POST /api/song/renumber, en server.py)
  POST /api/villancicos/subcategory       {paths, subcategory}
  POST /api/song/also-in                  {path, category, subcategory?, remove?}
  GET  /api/villancicos/word/list         canciones del Word y si ya están
  GET  /api/villancicos/word/preview?id=  conversión + vista «como en el papel»
  POST /api/villancicos/word/import       {id, number, subcategory, content?}
  POST /api/villancicos/word/refresh      {url}: baja el Google Doc como .docx
  GET  /api/villancicos/pdf/index         cantoral de 2008: canciones por página
  GET  /api/villancicos/pdf/page/<n>      una página suelta del PDF
  POST /api/villancicos/pdf/bulk          {songs: [{page, title}]}: las lee con IA
                                          en el servidor, una página tras otra, y
                                          las crea en borrador (TO DO)
  GET  /api/villancicos/pdf/bulk          cómo va el último lote
  POST /api/villancicos/mark              {path, source, subcategory}
  GET  /api/packs                         packs resueltos + catálogo de eventos (packs/eventos.json)
  PUT  /api/packs/<slug>                  guarda (y renombra con {oldSlug})
  POST /api/pack-events                   «+ Nuevo evento» {title, choirName?, choirId?, id?}
  POST /api/pack-events/<id>/editions     «+ Nueva edición» {year, place?, date?}
  GET  /api/pack-events/<id>/editions/<año>/new-pack
                                          lo que hereda un pack nuevo de esa edición (+ siguiente order)
  POST /api/packs/song-off               🚫/↺ una canción en el listado general de la edición
  DELETE /api/packs/<slug>
  GET  /api/packs/<slug>/songs            .cho de cada canción (para imprimir)
  GET  /api/packs/<slug>/export?format=txt|md
"""
from __future__ import annotations

import os
import re
import shutil
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from flask import abort, jsonify, request

import chordpro as cp
import packs as pk
import villancicos_docx as vd

NAVIDAD = "navidad"
# El cantoral de 2008 en papel ocupa del 1 al 18: los villancicos nuevos no lo pisan.
CANTORAL_2008_MAX = 18


def _word_songs() -> list:
    try:
        return vd.load_songs()
    except Exception:  # noqa: BLE001 — sin Word legible, valen los del 2008
        return []


def _index_2008() -> List[dict]:
    """Las canciones del índice del cantoral de 2008 (fuentes/villancicos/cantoral-2008.json)."""
    import json
    try:
        data = json.loads((vd.VILLANCICOS_DIR / "cantoral-2008.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [s for pg in data.get("pages") or [] for s in pg.get("songs") or []]


def owners() -> Dict[int, dict]:
    """{número: {title, source}} de TODO lo apalabrado en Navidad, esté o no ocupado:
    del 1 al 18 el cantoral de 2008 (con el título si el índice lo sabe) y cada
    número del Word de villancicos. El 0 no es de nadie: es el de las especiales."""
    out: Dict[int, dict] = {n: {"title": "", "source": "2008"} for n in range(1, CANTORAL_2008_MAX + 1)}
    for s in _index_2008():
        n = s.get("n")
        if isinstance(n, int) and 1 <= n <= CANTORAL_2008_MAX:
            out[n] = {"title": s.get("title") or "", "source": "2008"}
    for s in _word_songs():
        if s.number:
            out[s.number] = {"title": s.title, "source": "word"}
    return out


def owner_label(o: dict) -> str:
    where = "del cantoral de 2008" if o["source"] == "2008" else "del Word de villancicos"
    return f"«{o['title']}» ({where[4:]})" if o["title"] else where[4:].capitalize()


def misplaced(number, title: str, source: str, own: Dict[int, dict]) -> str:
    """Si una canción de Navidad está en un número que es de otra, de quién es
    ("" si está bien). Bien = el 0 (especiales), un número que no es de nadie, o
    el suyo: del 2008 si su {fuente:} es el de 2008; del Word si su {fuente:}
    lleva ese «(nº N)» o se llama como la del Word."""
    o = own.get(number) if isinstance(number, int) else None
    if not number or o is None:
        return ""
    if o["source"] == "2008" and "2008" in (source or ""):
        return ""
    if o["source"] == "word":
        m = re.search(r"\(nº\s*(\d+)\)", source or "")
        if (m and int(m.group(1)) == number) or pk.title_key(title) == pk.title_key(o["title"]):
            return ""
    return owner_label(o)


def reserved_numbers(srv, folder: Path) -> Dict[int, str]:
    """{número: de quién es} de lo apalabrado en Navidad y aún libre en disco:
    el cantoral de 2008 (1-18 en el papel) y las canciones del Word (cada una
    trae su número) que todavía no se han importado."""
    used = srv.used_numbers(folder)
    return {n: owner_label(o) for n, o in owners().items() if n not in used}


def end_number(srv, folder: Path) -> int:
    """Número de un villancico nuevo: SIEMPRE detrás de todo.

    En Navidad los números bajos no son «huecos» libres: son del cantoral de 2008
    y de las canciones del Word por importar (reserved_numbers). Así que, a
    diferencia de las demás categorías (primer hueco libre), un villancico nuevo
    va al final: el mayor número en uso o apalabrado, más uno.
    """
    return max([CANTORAL_2008_MAX, *srv.used_numbers(folder), *reserved_numbers(srv, folder)]) + 1


# ─────────── Cantoral de 2008: emparejar títulos ─────────── #
#
# Los títulos del índice son cortos y se parecen mucho («Navidad (Mientras haya
# en la tierra un niño feliz)», «Es Navidad», «Mi Navidad», «Ya es Navidad»).
# El parecido de los packs (≥ 0,82) las confunde: aquí, por parecido solo
# cuando los dos títulos tienen al menos 3 palabras.

SOURCE_2008 = "Cantoral Villancicos Solidarios 2008 (p. {page})"
_FUZZY_MIN_WORDS = 3


def title_variants(title: str) -> List[str]:
    """«Navidad (Mientras haya en la tierra…)» → ["navidad", "mientras haya en la tierra…"]."""
    out = [pk.title_key(title)]
    out += [pk.title_key(p) for p in re.findall(r"\(([^)]*)\)", title or "")]
    return [v for v in dict.fromkeys(out) if v]


def title_score(wanted: str, title: str, text: str = "", lenient: bool = False) -> float:
    """Cuánto se parece `title` (y su letra, `text`) a la canción `wanted` del
    índice: 1 = mismo título; un primer verso entre paréntesis que sale en la
    letra también vale casi 1. `lenient`: parecido también con títulos cortos
    (solo entre pocas candidatas, p. ej. las de una misma página)."""
    import difflib
    key = pk.title_key(title)
    body = pk.title_key(re.sub(r"\[[^\]]*\]|\{[^}]*\}", " ", text or ""))[:600]
    best = 0.0
    for v in title_variants(wanted):
        if v == key:
            return 1.0
        if body and len(v.split()) >= 4 and v in body:
            best = max(best, 0.95)
        if key and (lenient or min(len(v.split()), len(key.split())) >= _FUZZY_MIN_WORDS):
            best = max(best, difflib.SequenceMatcher(None, v, key).ratio())
    return best


def match_2008(title: str, rows: List[dict]) -> Tuple[Optional[dict], str]:
    """La canción del repo que es `title` del cantoral de 2008 → (fila, estado).

    Estado como en el índice: imported (en Navidad) · linked (traída a Navidad
    con {tambien_en}) · elsewhere (solo en otra categoría: se sugiere) · "".
    Exacto por título; parecido solo si los dos tienen ≥ 3 palabras.
    """
    best, score = None, 0.0
    for r in rows:
        sc = title_score(title, r.get("title") or "")
        if sc > score:
            best, score = r, sc
    if best is None or score < 0.82:
        return None, ""
    if best.get("category_key") == NAVIDAD:
        return best, "imported"
    return best, ("linked" if pk.in_navidad(best) else "elsewhere")


def pair_page_songs(wanted: List[str], rows: List[dict]) -> Dict[int, int]:
    """Canciones del índice de UNA página ↔ las del repo con esa página en su
    {fuente:}: {i del índice: j fila}. Con parecido aunque el título sea corto
    (la IA pudo imprimir «Blanca Navidad» por «Oh, Blanca Navidad»), las mejores
    primero y cada fila para una sola canción."""
    scored = sorted(((title_score(w, r.get("title") or "", lenient=True), i, j)
                     for i, w in enumerate(wanted) for j, r in enumerate(rows)), reverse=True)
    out: Dict[int, int] = {}
    used = set()
    for sc, i, j in scored:
        if sc < 0.7 or i in out or j in used:
            continue
        out[i] = j
        used.add(j)
    return out


def pair_read_songs(wanted: List[str], read: List[dict]) -> Dict[int, int]:
    """Canciones pedidas de una página ↔ las que ha leído la IA: {i pedida: j leída}.

    Por parecido de título (y del primer verso, si va entre paréntesis), las
    mejores primero. Si se pidió una y la IA trajo una, es esa.
    """
    if len(wanted) == 1 and len(read) == 1:
        return {0: 0}
    scored = sorted(((title_score(w, s.get("title") or "", s.get("text") or ""), i, j)
                     for i, w in enumerate(wanted) for j, s in enumerate(read)), reverse=True)
    out: Dict[int, int] = {}
    used = set()
    for sc, i, j in scored:
        if sc < 0.6 or i in out or j in used:
            continue
        out[i] = j
        used.add(j)
    return out


def write_meta(srv, path: Path, **changes) -> bool:
    """Cambia campos meta de un .cho (con backup). True si cambió algo."""
    content = path.read_text(encoding="utf-8")
    meta = srv.parse_cho_metadata(content)
    meta.update(changes)
    new = srv._replace_meta_block(content, srv._render_meta_directive_lines(meta))
    if new == content:
        return False
    srv.backup_file(path)
    path.write_text(new, encoding="utf-8")
    return True


def create_2008_song(srv, want: dict, read: dict, uploads: List[str], *,
                     category_key: str = NAVIDAD, source: str = SOURCE_2008) -> dict:
    """Una canción leída de una página del cantoral de 2008 → su .cho en
    Navidad, en borrador (TO DO), igual que ✨ Añadir canción: el conversor de
    siempre, su número del papel (si está libre), su subcategoría y su
    {fuente:} con la página. Devuelve lo que pinta el admin.

    `category_key` (clave de songs/indice.json) y `source` («… (p. {page})»):
    para otro cantoral escaneado (ver docs/IMPORTAR_CANTORAL_ESCANEADO.md)."""
    import song_import as si
    from werkzeug.exceptions import HTTPException

    conv = si.import_text(read["text"])
    meta = conv.meta
    title = (meta.get("title") or read.get("title") or re.sub(r"\s*\([^)]*\)", "", want["title"])).strip()
    cat = next((c for c in srv.list_categories() if c.get("indice_key") == category_key), None)
    if cat is None:
        raise ValueError(f"No existe la categoría «{category_key}» en songs/indice.json")
    folder = srv.SONGS_DIR / cat["folder"]
    notes = []
    n = want.get("n")
    number = n if isinstance(n, int) and n > 0 else None
    if number is not None and number in srv.used_numbers(folder):
        notes.append(f"El nº {number} ya lo tiene {srv.used_numbers(folder)[number]}: "
                     "va al final (cámbialo con Nº ✎).")
        number = None
    try:
        path = srv._create_song({
            "category": cat["letter"], "title": title, "artist": meta.get("artist") or "",
            "key": meta.get("key") or "", "capo": meta.get("capo") or 0, "number": number,
            "mode": "import", "content": conv.cho, "subcategory": want.get("sub") or "",
        })
    except HTTPException as e:
        raise ValueError(e.description or str(e)) from e
    write_meta(srv, path, source=source.format(page=want["page"]))
    notes += [x.msg for x in conv.notes if x.level != "info"]
    return {
        "path": str(path.relative_to(srv.REPO_DIR)), "filename": path.name, "title": title,
        "doubts": read.get("doubts") or [], "notes": (read.get("notes") or []) + notes,
        "text": read["text"], "uploads": uploads,
    }


def bulk_wanted_from_index(pairs) -> List[dict]:
    """[(página, canción del índice)] → lo que pide read_2008_batch (sin repetidas)."""
    out, seen = [], set()
    for page, song in pairs:
        if (page, song["title"]) in seen:
            continue
        seen.add((page, song["title"]))
        out.append({"page": int(page), "title": song["title"], "n": song.get("n"), "sub": song.get("sub") or ""})
    return out


def read_page(srv, page: int, titles: List[str], page_pdf, *, client=None, retries: int = 1,
              file_label: str = "cantoral-2008") -> List[dict]:
    """Una página leída con IA, pidiendo solo esos títulos. Para cada uno, en
    su orden, {song, uploads} o {error}. No escribe nada."""
    import ai_review
    import song_reader as sr

    err = ""
    for _attempt in range(retries + 1):
        try:
            data, mt = sr.prepare_upload(page_pdf(page), "application/pdf", f"{file_label}-p{page}.pdf")
            res = sr.read_files([(data, mt)], categories=[c["title"] for c in srv.list_categories()],
                                client=client, only=titles)
            break
        except (sr.ReadError, ai_review.ReviewError, OSError, ValueError) as e:
            err = str(e)
    else:
        return [{"error": f"No se pudo leer la página {page}: {err}"} for _ in titles]
    pairs = pair_read_songs(titles, res["songs"])
    why = "; ".join(res.get("ignored") or [])
    return [{"song": res["songs"][pairs[i]], "uploads": res.get("uploads") or []} if i in pairs else
            {"error": "La IA no la ha encontrado en la página" + (f" ({why})" if why else "") + "."}
            for i in range(len(titles))]


def baja_google_doc(url: str) -> bytes:
    """El .docx de un Google Doc compartido con «cualquiera con el enlace»."""
    import web_import as wi
    m = re.search(r"docs\.google\.com/document/d/([\w-]{10,})", url)
    if not m:
        abort(400, "Pega el enlace del Google Doc (docs.google.com/document/d/…).")
    try:
        data = wi.fetch(f"https://docs.google.com/document/d/{m.group(1)}/export?format=docx")["data"]
    except wi.FetchError as e:
        abort(502, str(e))
    if not data.startswith(b"PK"):
        abort(502, "Google no ha devuelto un .docx: ¿está compartido como «cualquier persona con el enlace»?")
    return data


def read_2008_batch(srv, wanted: List[dict], page_pdf, *, client=None, on_update=None,
                    retries: int = 1, category_key: str = NAVIDAD, source: str = SOURCE_2008,
                    file_label: str = "cantoral-2008") -> List[dict]:
    """Lee con IA unas canciones del cantoral de 2008 y las crea en borrador.

    `wanted`: [{page, title, n?, sub?}] (las del índice). `page_pdf(n)` → los
    bytes de la página n en PDF. Va página a página, de una en una (cada
    página una sola petición, aunque traiga dos de las pedidas, y pidiendo
    solo esas: sr.only_hint). Devuelve los ítems con su estado: waiting →
    reading → done | error; `on_update(items)` se llama en cada cambio.
    Cada petición va con la clave del servidor (ANTHROPIC_API_KEY).

    Vale para cualquier cantoral escaneado: `category_key` (dónde se crean),
    `source` (su {fuente:}, con «{page}») y `file_label` (nombre del PDF que ve
    la IA). Receta en docs/IMPORTAR_CANTORAL_ESCANEADO.md.
    """
    items = [dict(w, status="waiting", error="") for w in wanted]
    notify = on_update or (lambda _items: None)
    pages: Dict[int, List[dict]] = {}
    for it in items:
        pages.setdefault(int(it["page"]), []).append(it)
    notify(items)
    for page, group in pages.items():
        for it in group:
            it["status"] = "reading"
        notify(items)
        read = read_page(srv, page, [it["title"] for it in group], page_pdf, client=client,
                         retries=retries, file_label=file_label)
        for it, got in zip(group, read):
            if "error" in got:
                it.update(status="error", error=got["error"])
                continue
            try:
                it.update(create_2008_song(srv, it, got["song"], got["uploads"],
                                           category_key=category_key, source=source),
                          status="done")
            except (ValueError, OSError) as e:
                it.update(status="error", error=f"No se pudo crear: {e}")
        notify(items)
    return items


def register(app, srv) -> None:  # noqa: C901 — un sitio para todas las rutas

    # ─────────── Utilidades ─────────── #

    def categories() -> List[dict]:
        return srv.list_categories()

    def cat_by_key(key: str) -> dict:
        for c in categories():
            if c.get("indice_key") == key:
                return c
        abort(404, f"No existe la categoría «{key}»")

    def rows_with_keys() -> List[dict]:
        keys = {c["letter"]: c.get("indice_key") or "" for c in categories()}
        rows = srv.list_repo_songs()
        for r in rows:
            r["category_key"] = keys.get(r["category_letter"], "")
        return rows

    def song_view(r: dict, home: bool, own: Dict[int, dict]) -> dict:
        also = next((a for a in r.get("alsoIn") or [] if a["category"] == NAVIDAD), None)
        wrong = ""
        if home:
            src = srv.parse_cho_metadata((srv.REPO_DIR / r["path"]).read_text(encoding="utf-8")).get("source") or ""
            wrong = misplaced(r["number"], r["title"], src, own)
        return {
            "path": r["path"], "filename": r["filename"], "number": r["number"],
            "title": r["title"], "artist": r.get("artist", ""), "key": r.get("key", ""),
            "capo": r.get("capo", 0), "duration": r.get("duration", ""),
            "has_todo": r.get("has_todo", False), "has_chord_review": r.get("has_chord_review", False),
            "category_letter": r["category_letter"], "category_title": r["category_title"],
            "category_key": r.get("category_key", ""),
            "home": home,
            "subcategory": (r.get("subcategory") if home else (also or {}).get("subcategory")) or "",
            "alsoIn": r.get("alsoIn") or [],
            # Su número es de otra (del cantoral de 2008 o del Word): «Es de …».
            "misplaced": wrong,
        }

    # ─────────── Resumen ─────────── #

    @app.route("/api/villancicos/overview")
    def vill_overview():
        nav = cat_by_key(NAVIDAD)
        subs = nav.get("subcategories") or {}
        songs = []
        own = owners()
        for r in rows_with_keys():
            if r["category_key"] == NAVIDAD:
                songs.append(song_view(r, True, own))
            elif any(a["category"] == NAVIDAD for a in r.get("alsoIn") or []):
                songs.append(song_view(r, False, own))
        counts: Dict[str, int] = {}
        for s in songs:
            k = s["subcategory"] if s["subcategory"] in subs else ""
            counts[k] = counts.get(k, 0) + 1
        return jsonify({
            "category": {"letter": nav["letter"], "title": nav["title"], "folder": nav["folder"]},
            "subcategories": [dict(v, slug=k) for k, v in sorted(subs.items(), key=lambda kv: kv[1]["order"])],
            "songs": songs,
            "counts": counts,
            "nextNumber": end_number(srv, srv.SONGS_DIR / nav["folder"]),
        })

    @app.route("/api/villancicos/next-number")
    def vill_next_number():
        """El número que le toca a un villancico nuevo (el del final)."""
        nav = cat_by_key(NAVIDAD)
        return jsonify({"letter": nav["letter"], "number": end_number(srv, srv.SONGS_DIR / nav["folder"])})

    @app.route("/api/villancicos/subcategory", methods=["POST"])
    def vill_subcategory():
        """Pone la subcategoría. A las de Navidad, {subcategoria:}; a las que
        vienen de otra categoría, la de su {tambien_en: navidad/…}."""
        body = request.get_json(silent=True) or {}
        sub = cp.slugify_tag(body.get("subcategory") or "")
        nav_folder = cat_by_key(NAVIDAD)["folder"]
        changed = 0
        for path_str in body.get("paths") or []:
            p = srv.safe_relpath(path_str)
            if not p.exists():
                continue
            if p.parent.name == nav_folder:
                changed += write_meta(srv, p, subcategory=sub)
            else:
                meta = srv.parse_cho_metadata(p.read_text(encoding="utf-8"))
                also = [a for a in meta.get("alsoIn") or [] if a["category"] != NAVIDAD]
                also.append({"category": NAVIDAD, **({"subcategory": sub} if sub else {})})
                changed += write_meta(srv, p, alsoIn=also)
        return jsonify({"ok": True, "changed": changed})

    @app.route("/api/song/also-in", methods=["POST"])
    def song_also_in():
        """«También en»: añade o quita una categoría prestada. Sirve para traer
        una canción del cantoral normal a Navidad y para llevar una de Navidad
        a otra categoría, sin mover ni duplicar el .cho."""
        body = request.get_json(silent=True) or {}
        p = srv.safe_relpath(body.get("path") or "")
        if not p.exists():
            abort(404, "No existe")
        cat = cp.slugify_tag(body.get("category") or "")
        if not cat:
            abort(400, "Falta la categoría")
        target = cat_by_key(cat)
        if p.parent.name == target["folder"]:
            abort(400, "La canción ya es de esa categoría.")
        sub = cp.slugify_tag(body.get("subcategory") or "")
        meta = srv.parse_cho_metadata(p.read_text(encoding="utf-8"))
        also = [a for a in meta.get("alsoIn") or [] if a["category"] != cat]
        if not body.get("remove"):
            also.append({"category": cat, **({"subcategory": sub} if sub else {})})
        changed = write_meta(srv, p, alsoIn=also)
        return jsonify({"ok": True, "changed": changed,
                        "meta": srv.parse_cho_metadata(p.read_text(encoding="utf-8"))})

    # ─────────── El Word de canciones nuevas ─────────── #

    def word_songs() -> List[vd.Song]:
        return vd.load_songs()

    def word_status(songs: List[vd.Song]) -> Dict[int, dict]:
        """Cada canción del Word: ¿ya está en el repo? Las de Navidad se
        reconocen por su {fuente: … (nº 19)} (aunque se cambie el título al
        revisarlas); el resto, por el título."""
        rows = rows_with_keys()
        by_num: Dict[int, dict] = {}
        for r in rows:
            if r["category_key"] != NAVIDAD:
                continue
            src = srv.parse_cho_metadata(Path(srv.REPO_DIR / r["path"]).read_text(encoding="utf-8")).get("source") or ""
            m = re.search(r"Villancicos Solidarios.*\(nº\s*(\d+)\)", src)
            if m:
                by_num[int(m.group(1))] = r
        index = pk.SongIndex(rows)
        out = {}
        for s in songs:
            r = by_num.get(s.number) if s.number is not None else None
            how = "fuente" if r else ""
            if r is None:
                cand, st = index.find(None, s.title)
                if cand is not None and st == "by_title":
                    r, how = cand, "titulo"
            if r is None:
                out[s.id] = {"status": "pending"}
            elif r["category_key"] == NAVIDAD:
                out[s.id] = {"status": "imported", "path": r["path"], "how": how}
            else:
                linked = any(a["category"] == NAVIDAD for a in r.get("alsoIn") or [])
                out[s.id] = {"status": "linked" if linked else "elsewhere", "path": r["path"],
                             "category_title": r["category_title"], "how": how}
        return out

    def suggest_number(s: vd.Song, pending_nums: set) -> int:
        folder = srv.SONGS_DIR / cat_by_key(NAVIDAD)["folder"]
        used = srv.used_numbers(folder)
        if s.number is not None and s.number not in used:
            return s.number
        # Sin número: detrás de todo, sin pisar las del Word que faltan ni las
        # del cantoral de 2008 (1-18 en el papel).
        reserved = set(range(1, CANTORAL_2008_MAX + 1)) | pending_nums
        n = 1
        while n in used or n in reserved:
            n += 1
        return n

    @app.route("/api/villancicos/word/list")
    def word_list():
        path = vd.find_docx()
        if path is None:
            return jsonify({"available": False, "songs": []})
        songs = word_songs()
        status = word_status(songs)
        pending_nums = {s.number for s in songs if s.number is not None and status[s.id]["status"] == "pending"}
        out = []
        for s in songs:
            conv = vd.converted(s)
            st = status[s.id]
            out.append({
                "id": s.id, "number": s.number, "title": s.title, "artist": s.artist,
                "key": conv["key"], "capo": conv["capo"], "warnings": conv["warnings"],
                **st,
                "suggested_number": suggest_number(s, pending_nums - {s.number}) if st["status"] == "pending" else None,
            })
        out.sort(key=lambda x: (x["number"] is None, x["number"] or 0, x["title"]))
        return jsonify({
            "available": True,
            "file": path.name,
            "modified": datetime.fromtimestamp(path.stat().st_mtime).isoformat(timespec="minutes"),
            "songs": out,
        })

    @app.route("/api/villancicos/word/preview")
    def word_preview():
        try:
            sid = int(request.args.get("id", ""))
        except ValueError:
            abort(400, "id")
        songs = {s.id: s for s in word_songs()}
        if sid not in songs:
            abort(404, "No está en el Word")
        s = songs[sid]
        conv = vd.converted(s)
        return jsonify(dict(conv, layout=vd.layout_text(s)))

    @app.route("/api/villancicos/word/import", methods=["POST"])
    def word_import():
        body = request.get_json(silent=True) or {}
        songs = {s.id: s for s in word_songs()}
        sid = body.get("id")
        if sid not in songs:
            abort(404, "No está en el Word")
        s = songs[sid]
        content = body.get("content") or vd.converted(s)["cho"]
        sub = cp.slugify_tag(body.get("subcategory") or "")
        try:
            num = int(body.get("number"))
        except (TypeError, ValueError):
            abort(400, "Falta el número")
        if not 0 <= num <= 999:
            abort(400, "Número fuera de rango")
        cat = cat_by_key(NAVIDAD)
        folder = srv.SONGS_DIR / cat["folder"]
        folder.mkdir(exist_ok=True)
        title = cp.get_directive(content, "title") or s.title
        fname = f"{num:02d}.{vd.d2c.slugify(title)}.cho"
        used = srv.used_numbers(folder)
        if num in used:
            abort(409, f"El {num:02d} ya lo tiene {used[num]}. Elige otro número.")
        meta = srv.parse_cho_metadata(content)
        meta["subcategory"] = sub
        content = srv._replace_meta_block(content, srv._render_meta_directive_lines(meta))
        if not srv.TODO_REGEX.search(content):
            content = srv.TODO_COMMENT_LINE + "\n" + content
        fpath = folder / fname
        fpath.write_text(content if content.endswith("\n") else content + "\n", encoding="utf-8")
        return jsonify({"ok": True, "path": str(fpath.relative_to(srv.REPO_DIR)), "filename": fname,
                        "layout": vd.layout_text(s)})

    @app.route("/api/villancicos/word/refresh", methods=["POST"])
    def word_refresh():
        """Baja la última versión del Google Doc (compartido «cualquiera con el
        enlace») como .docx y sustituye la del repo (la vieja va a backup)."""
        data = baja_google_doc((request.get_json(silent=True) or {}).get("url") or "")
        current = vd.find_docx()
        target = current or (vd.VILLANCICOS_DIR / "Cantoral Villancicos Solidarios - Canciones Nuevas.docx")
        if current is not None and current.read_bytes() == data:
            return jsonify({"ok": True, "unchanged": True})
        if current is not None:
            bdir = srv.BACKUP_DIR / datetime.now().strftime("%Y%m%d-%H%M%S") / "villancicos"
            bdir.mkdir(parents=True, exist_ok=True)
            shutil.copy2(current, bdir / current.name)
        target.parent.mkdir(exist_ok=True)
        target.write_bytes(data)
        return jsonify({"ok": True, "songs": len(vd.load_songs())})

    # ─────────── El cantoral de 2008 (PDF escaneado) ─────────── #
    #
    # No se convierte solo: cada página se lee con Claude en ✨ Añadir canción.
    # Aquí está el índice (fuentes/villancicos/cantoral-2008.json, hecho a mano)
    # con el estado de cada canción, y cada página como un PDF suelto para
    # mandarla al lector sin las otras 27.

    PDF_INDEX = vd.VILLANCICOS_DIR / "cantoral-2008.json"
    pdf_cache: Dict[int, bytes] = {}

    def pdf_path() -> Path:
        import json
        data = json.loads(PDF_INDEX.read_text(encoding="utf-8"))
        return vd.VILLANCICOS_DIR / data["file"]

    @app.route("/api/villancicos/pdf/index")
    def pdf_index():
        import json
        if not PDF_INDEX.exists():
            return jsonify({"available": False, "pages": []})
        data = json.loads(PDF_INDEX.read_text(encoding="utf-8"))
        rows = rows_with_keys()
        by_page: Dict[int, List[dict]] = {}
        for r in rows:
            if r["category_key"] != NAVIDAD:
                continue
            src = srv.parse_cho_metadata((srv.REPO_DIR / r["path"]).read_text(encoding="utf-8")).get("source") or ""
            m = re.search(r"2008.*\(p\.\s*(\d+)\)", src)
            if m:
                by_page.setdefault(int(m.group(1)), []).append(r)
        pages = []
        for pg in data["pages"]:
            songs = []
            here = by_page.get(pg["page"], [])
            # Primero las que llevan esta página en su {fuente:} (parecido
            # aunque el título sea corto); si no, por título (estricto: match_2008).
            on_page = pair_page_songs([s["title"] for s in pg["songs"]], here)
            for i, song in enumerate(pg["songs"]):
                out = dict(song)
                cand, status = (here[on_page[i]], "imported") if i in on_page else (None, "")
                if cand is None:
                    cand, status = match_2008(song["title"], rows)
                out["status"] = status or "pending"
                if cand is not None:
                    out.update(path=cand["path"], category_title=cand["category_title"])
                songs.append(out)
            pages.append(dict(pg, songs=songs))
        return jsonify({"available": pdf_path().exists(), "file": data["file"], "pages": pages})

    def page_bytes(n: int) -> bytes:
        """La página n del PDF como un PDF suelto (ValueError si no se puede)."""
        if n not in pdf_cache:
            try:
                from pypdf import PdfReader, PdfWriter
            except ImportError:
                raise ValueError("Falta el paquete «pypdf» en el servidor (requirements.txt del admin): "
                                 "pip install pypdf, o reconstruir la imagen de Docker.")
            reader = PdfReader(str(pdf_path()))
            if not 1 <= n <= len(reader.pages):
                raise LookupError("Esa página no existe")
            w = PdfWriter()
            w.add_page(reader.pages[n - 1])
            import io
            buf = io.BytesIO()
            w.write(buf)
            pdf_cache[n] = buf.getvalue()
        return pdf_cache[n]

    app.extensions["pagina_2008"] = page_bytes  # para el editor nuevo (fuentes_api.py)

    @app.route("/api/villancicos/pdf/page/<int:n>")
    def pdf_page(n):
        from flask import Response
        try:
            data = page_bytes(n)
        except LookupError as e:
            abort(404, str(e))
        except ValueError as e:
            abort(500, str(e))
        return Response(data, mimetype="application/pdf",
                        headers={"Content-Disposition": f'inline; filename="cantoral-2008-p{n}.pdf"'})

    # ✨ En lote: las canciones marcadas se leen en el servidor, una página tras
    # otra, con la clave de la API del admin, y se crean en borrador (TO DO).
    # Un lote cada vez; el navegador pregunta cómo va (y puede cerrarse: el
    # lote sigue y al volver se ve cómo acabó).
    import threading
    bulk = {"job": None}
    bulk_lock = threading.Lock()

    def bulk_wanted(songs: list) -> List[dict]:
        """[{page, title}] del navegador → las del índice (con su nº y subcategoría)."""
        import json
        data = json.loads(PDF_INDEX.read_text(encoding="utf-8"))
        pairs = []
        for want in songs or []:
            try:
                page = int(want.get("page"))
            except (TypeError, ValueError, AttributeError):
                abort(400, "Cada canción va como {page, title}")
            pg = next((x for x in data["pages"] if x["page"] == page), None)
            song = next((x for x in (pg or {}).get("songs") or [] if x["title"] == want.get("title")), None)
            if song is None:
                abort(400, f"No está en el índice: «{want.get('title')}» (p. {page})")
            pairs.append((page, song))
        return bulk_wanted_from_index(pairs)

    @app.route("/api/villancicos/pdf/bulk", methods=["GET"])
    def pdf_bulk_status():
        return jsonify({"job": bulk["job"]})

    @app.route("/api/villancicos/pdf/bulk", methods=["POST"])
    def pdf_bulk_start():
        import ai_review
        import uuid
        if not ai_review.is_configured():
            abort(503, ai_review.not_configured_message())
        wanted = bulk_wanted((request.get_json(silent=True) or {}).get("songs"))
        if not wanted:
            abort(400, "No hay ninguna canción marcada.")
        if len(wanted) > 60:
            abort(400, "Como mucho 60 canciones por lote.")
        with bulk_lock:
            job = bulk["job"]
            if job and not job["finished"]:
                abort(409, "Ya hay un lote leyéndose: espera a que acabe.")
            job = {"id": uuid.uuid4().hex[:12], "started": datetime.now().isoformat(timespec="seconds"),
                   "finished": None, "items": [dict(w, status="waiting", error="") for w in wanted]}
            bulk["job"] = job

        def update(items):
            job["items"] = [dict(it) for it in items]

        def run():
            try:
                read_2008_batch(srv, wanted, page_bytes, on_update=update)
            except Exception as e:  # noqa: BLE001 — que el lote no se quede «leyendo» para siempre
                for it in job["items"]:
                    if it["status"] in ("waiting", "reading"):
                        it.update(status="error", error=f"El lote se ha parado: {e}")
            finally:
                job["finished"] = datetime.now().isoformat(timespec="seconds")

        threading.Thread(target=run, daemon=True).start()
        return jsonify({"job": job})

    @app.route("/api/villancicos/mark", methods=["POST"])
    def vill_mark():
        """Tras crear con ✨ una canción del cantoral de 2008: su fuente (con la
        página, para saber que ya está) y su subcategoría."""
        body = request.get_json(silent=True) or {}
        p = srv.safe_relpath(body.get("path") or "")
        if not p.exists():
            abort(404, "No existe")
        changes = {}
        if body.get("source"):
            changes["source"] = srv._sanitize_directive_value(body["source"])
        if "subcategory" in body:
            changes["subcategory"] = cp.slugify_tag(body.get("subcategory") or "")
        return jsonify({"ok": True, "changed": write_meta(srv, p, **changes) if changes else False})

    # ─────────── Packs ─────────── #

    def pack_index() -> pk.SongIndex:
        return pk.SongIndex(rows_with_keys())

    @app.route("/api/packs")
    def packs_list():
        index = pack_index()
        out = []
        for slug in pk.list_slugs():
            try:
                rp = pk.resolve(pk.load(slug), index)
            except (ValueError, OSError) as e:
                out.append({"slug": slug, "title": slug, "error": str(e), "items": []})
                continue
            out.append(dict(rp, slug=slug))
        events, events_error = {}, ""
        try:
            events = pk.load_events()
        except (ValueError, OSError) as e:
            events_error = f"packs/eventos.json no se puede leer: {e}"
        return jsonify({"packs": out, "defaultSeconds": pk.DEFAULT_SECONDS,
                        "events": events, "eventsError": events_error})

    @app.route("/api/packs/<slug>", methods=["PUT"])
    def packs_put(slug):
        body = request.get_json(silent=True) or {}
        old = body.pop("oldSlug", None)
        try:
            if old:
                pk._path(old)          # «eventos» (y lo no válido) ni se renombra ni se borra
            pack = pk.relink(pk.normalize(body), pack_index())
            slug = cp.slugify_tag(slug)[:60]
            if old and old != slug and (pk.PACKS_DIR / f"{slug}.json").exists():
                abort(409, "Ya hay un pack con ese nombre.")
            saved = pk.save(slug, pack)
            if old and old != slug:
                pk.delete(old)
        except ValueError as e:
            abort(400, str(e))
        return jsonify({"ok": True, "slug": slug, "pack": dict(pk.resolve(saved, pack_index()), slug=slug)})

    @app.route("/api/packs/song-off", methods=["POST"])
    def packs_song_off():
        """🚫 desde el montador: esta canción no se canta en la edición (o ↺ sí).
        Body: {eventId, year, ref?, title, off}. Toca el listado general de la
        edición (lo crea si no hay) y lo devuelve resuelto."""
        body = request.get_json(silent=True) or {}
        index = pack_index()
        try:
            slug, saved = pk.set_song_off(body.get("eventId") or "", body.get("year"),
                                          body.get("ref") or None, str(body.get("title") or ""),
                                          bool(body.get("off")), index)
        except ValueError as e:
            abort(400, str(e))
        return jsonify({"ok": True, "slug": slug, "pack": dict(pk.resolve(saved, index), slug=slug)})

    @app.route("/api/packs/from-playlist/<code>")
    def packs_from_playlist(code):
        """📥 Un pack nuevo (sin guardar) con una playlist de la app, por su código
        de 4 cifras (Firebase `playlistShares/<código>`). Query: eventId, year."""
        index = pack_index()
        try:
            code = pk.playlist_code(code)
            getattr(srv, "_load_env_once", lambda: None)()
            raw = pk.fetch_cloud_playlist(code, os.environ.get("FIREBASE_URL", "").strip(),
                                 os.environ.get("FIREBASE_TOKEN", "").strip())
            pack, missing = pk.pack_from_playlist(code, raw, index, request.args.get("eventId") or "",
                                                  request.args.get("year") or None)
        except LookupError as e:
            abort(404, str(e))
        except ValueError as e:
            abort(400, str(e))
        except OSError as e:
            abort(502, f"No pude leer la playlist de Firebase: {e}")
        return jsonify({"pack": pk.resolve(pk.relink(pack, index), index), "missing": missing,
                        "name": (raw or {}).get("name") or ""})

    # Eventos (Evento → Edición → Repertorios): el catálogo vive en packs/eventos.json.

    @app.route("/api/pack-events", methods=["POST"])
    def pack_events_add():
        body = request.get_json(silent=True) or {}
        try:
            eid, ev = pk.add_event(body.get("title") or "", body.get("choirName") or "",
                                   body.get("choirId") or "", body.get("id") or "")
        except ValueError as e:
            abort(400, str(e))
        return jsonify({"ok": True, "id": eid, "event": ev, "events": pk.load_events()})

    @app.route("/api/pack-events/<event_id>/editions", methods=["POST"])
    def pack_events_add_edition(event_id):
        body = request.get_json(silent=True) or {}
        try:
            ed = pk.add_edition(event_id, body.get("year"), body.get("place") or "", body.get("date") or "")
        except ValueError as e:
            abort(404 if str(e).startswith("No existe") else 400, str(e))
        return jsonify({"ok": True, "edition": ed, "events": pk.load_events()})

    @app.route("/api/pack-events/<event_id>/editions/<int:year>/new-pack")
    def pack_events_new_pack(event_id, year):
        try:
            d = pk.event_defaults(event_id, year)
            d["order"] = pk.next_order(event_id, year, exclude=request.args.get("exclude", ""))
        except ValueError as e:
            abort(404 if str(e).startswith("No existe") else 400, str(e))
        return jsonify(d)

    @app.route("/api/packs/<slug>", methods=["DELETE"])
    def packs_delete(slug):
        try:
            pk.delete(slug)
        except ValueError as e:
            abort(400, str(e))
        return jsonify({"ok": True})

    @app.route("/api/packs/<slug>/songs")
    def packs_songs(slug):
        """Las canciones del pack con su .cho, para imprimir el cancionero."""
        try:
            rp = pk.resolve(pk.load(slug), pack_index())
        except FileNotFoundError:
            abort(404, "No existe ese pack")
        out = []
        for it in rp["items"]:
            if it.get("path"):
                it = dict(it, content=(srv.REPO_DIR / it["path"]).read_text(encoding="utf-8"))
            out.append(it)
        return jsonify(dict(rp, slug=slug, items=out))

    @app.route("/api/packs/<slug>/export")
    def packs_export(slug):
        try:
            rp = pk.resolve(pk.load(slug), pack_index())
        except FileNotFoundError:
            abort(404, "No existe ese pack")
        fmt = request.args.get("format", "txt")
        text = pk.export_markdown(rp) if fmt == "md" else pk.export_text(rp)
        return jsonify({"text": text, "filename": f"{slug}.{'md' if fmt == 'md' else 'txt'}"})
