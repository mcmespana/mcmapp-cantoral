#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Sync ediciones de Firebase RTDB -> ficheros .cho locales.

Reglas:
- Si hay contentNew != contentOld -> reescribe TODO el .cho con contentNew.
- Después SIEMPRE revisa/actualiza tags {title,artist,key,capo,info} con valores *New.
- Backups en ./songs-backup-edits/<timestamp>/<Carpeta>/<archivo>.bak
- Al terminar cada edición aplicada, elimina el nodo en Firebase (si no --dry-run).
- Output bonito con Rich (si está instalado).

Reqs recomendadas: requests, python-dotenv, rich, google-auth
"""

import os, re, json, argparse
from dataclasses import dataclass
from pathlib import Path
from datetime import datetime, timezone

import chordpro as cp  # módulo común: mapeo campos ↔ directivas + parseo

# ── Opcional: .env ─────────────────────────────────────────────────────────────
try:
    from dotenv import load_dotenv  # pip install python-dotenv
except Exception:
    load_dotenv = None

# ── Consola bonita (fallback si no está) ───────────────────────────────────────
try:
    from rich.console import Console
    from rich.table import Table
    from rich.progress import Progress, BarColumn, TextColumn, TimeElapsedColumn
    from rich.markup import escape as esc
    RICH = True
    console = Console()
except Exception:
    RICH = False
    class _C:
        def print(self, *a, **k): print(*a)
    console = _C()

# ── HTTP ───────────────────────────────────────────────────────────────────────
# El admin importa este módulo solo por `apply_edition` (que no toca la red) y en
# local puede no tener `requests`: que falte no debe tumbar el import.
try:
    import requests
except ImportError:
    requests = None

# ── Utilidades texto/ChordPro ─────────────────────────────────────────────────
TAG_MAP = {
    "title":  "title",
    "author": "artist",
    "key":    "key",
    "capo":   "capo",
    "info":   "info",
}

def _nl(s: str) -> str:
    return cp.nl(s)

def replace_or_insert_tag(text: str, tag: str, value: str) -> str:
    """
    Reemplaza {tag: ...} si existe; si no, lo inserta.
    - capo/info: debajo de {key}; si no hay key, debajo de {artist}, si no, de {title}.
    - title/artist/key: al inicio (antes del contenido).
    """
    text = _nl(text)
    pat = re.compile(r"^\{\s*"+re.escape(tag)+r"\s*:\s*.*?\}\s*$", re.I | re.M)
    repl = f"{{{tag}: {value}}}"
    if pat.search(text):
        return pat.sub(repl, text, count=1)

    lines = text.split("\n")
    def find_tag(t):
        p = re.compile(r"^\{\s*"+re.escape(t)+r"\s*:\s*.*?\}\s*$", re.I)
        for i, ln in enumerate(lines):
            if p.match(ln.strip()):
                return i
        return None

    insert_after = -1
    if tag in ("capo","info"):
        for anchor in ("key","artist","title"):
            idx = find_tag(anchor)
            if idx is not None:
                insert_after = idx
                break

    lines.insert(insert_after + 1, repl)
    if lines and lines[-1] != "":
        lines.append("")
    return "\n".join(lines)

def apply_tag_updates(text: str, edition: dict) -> str:
    new_text = text
    for ed_field, cho_tag in TAG_MAP.items():
        newv = edition.get(f"{ed_field}New")
        oldv = edition.get(f"{ed_field}Old")
        if newv is not None and newv != oldv:
            new_text = replace_or_insert_tag(new_text, cho_tag, str(newv))
    return new_text

# ── Multimedia / meta extra ────────────────────────────────────────────────────
# El mapeo «campo de edición ↔ directiva» y el parseo viven en `chordpro` (cp).
# Aquí solo está la lógica específica del sync: resolver/inyectar/comparar.

def resolve_media(edition: dict, original_text: str) -> dict:
    """
    Valor final de cada campo multimedia:
    - si la edición trae '<campo>New' -> ese valor (aunque sea vacío, para borrar).
    - si no -> se conserva lo que ya había en el .cho original.
    """
    media = cp.parse_media(original_text)
    for field in cp.SCALAR_FIELDS:
        nk = f"{field}New"
        if nk in edition:
            media[field] = (edition[nk] or "")
    for field in cp.LIST_FIELDS:
        nk = f"{field}New"
        if nk in edition:
            media[field] = cp.normalize_links(edition[nk])
    for field in cp.TAG_FIELDS:
        nk = f"{field}New"
        if nk in edition:
            media[field] = cp.normalize_tags(edition[nk])
    for field in cp.ALSO_IN_FIELDS:
        nk = f"{field}New"
        if nk in edition:
            media[field] = cp.normalize_also_in(edition[nk] or [])
    return media

def build_media_lines(media: dict) -> list:
    """Construye las líneas de directiva multimedia en orden estable."""
    lines = []
    for field, directive in cp.SCALAR_FIELDS.items():
        if field == "comment":
            continue  # comentario al final
        val = media.get(field)
        val = val.strip() if isinstance(val, str) else val
        if val:
            lines += cp.meta_lines(directive, val)
    for field, directive in cp.LIST_FIELDS.items():
        for it in (media.get(field) or []):
            v = cp.format_label_url(it)
            if v:
                lines += cp.meta_lines(directive, v)
    lines += cp.meta_lines("tags", media.get("tags") or [])
    lines += cp.meta_lines("tambien_en", cp.format_also_in(media.get("alsoIn") or []))
    comment = media.get("comment")
    if isinstance(comment, str) and comment.strip():
        lines += cp.meta_lines("comentario", comment)
    return lines

def inject_media(body: str, media: dict) -> str:
    """Inserta las directivas multimedia en la cabecera (tras title/artist/key/capo)."""
    body = _nl(body)
    media_lines = build_media_lines(media)
    if not media_lines:
        return body
    lines = body.split("\n")
    anchor = re.compile(r"^\{\s*(?:title|artist|composer|author|key|capo)\s*:\s*.*?\}\s*$", re.I)
    insert_after = -1
    for i, ln in enumerate(lines):
        if anchor.match(ln.strip()):
            insert_after = i
    for k, ml in enumerate(media_lines):
        lines.insert(insert_after + 1 + k, ml)
    return "\n".join(lines)

def media_changed(edition: dict) -> bool:
    """¿La edición trae algún cambio multimedia?"""
    for field in (list(cp.SCALAR_FIELDS) + list(cp.LIST_FIELDS) + list(cp.TAG_FIELDS)
                  + list(cp.ALSO_IN_FIELDS)):
        nk = f"{field}New"
        if nk in edition and edition.get(nk) != edition.get(f"{field}Old"):
            return True
    return False

def _norm_body(text: str) -> str:
    """Normaliza para comparar cuerpos: sin multimedia, sin espacios al final
    de línea y sin líneas en blanco sobrantes al final."""
    t = cp.review_to_app(cp.strip_media(cp.nl(text)))
    if not cp.APP_MARKUP:
        # La app recibió el cuerpo sin <i>/<b>/<u>: comparar sin ellos, o
        # cualquier edición de una canción con marcado saldría como conflicto.
        t = cp.strip_markup(t)
    if not cp.APP_ABC:
        # Igual con las partituras (van solo en `contentMarkup`).
        t = cp.strip_abc(t)
    lines = [ln.rstrip() for ln in t.split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)

def content_conflict(edition: dict, original_text: str) -> bool:
    """
    Detecta si el .cho del repo cambió desde que la app leyó la canción.
    Compara el cuerpo que la app vio (contentOld) con el cuerpo actual del .cho.
    Si difieren, aplicar contentNew machacaría un cambio ajeno -> conflicto.
    Solo aplica cuando la edición trae cambio de contenido y un contentOld fiable.
    """
    old = edition.get("contentOld")
    if old is None:
        return False  # sin referencia: no podemos detectar, no bloqueamos
    return _norm_body(old) != _norm_body(original_text)

# ── Tiempo ISO ────────────────────────────────────────────────────────────────
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

# ── Auth helpers (token o service account) ─────────────────────────────────────
def _get_bearer_from_service_account() -> str | None:
    """
    Intenta generar un Bearer automático desde GOOGLE_APPLICATION_CREDENTIALS.
    Devuelve 'Bearer <token>' o None si no está disponible.
    """
    try:
        sa_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
        if not sa_path or not os.path.exists(sa_path):
            return None
        # Import aquí para no romper si no está instalado
        from google.oauth2 import service_account  # pip install google-auth
        from google.auth.transport.requests import Request
        scopes = [
            "https://www.googleapis.com/auth/firebase.database",
            "https://www.googleapis.com/auth/userinfo.email",
        ]
        creds = service_account.Credentials.from_service_account_file(sa_path, scopes=scopes)
        creds.refresh(Request())
        return f"Bearer {creds.token}"
    except Exception:
        return None

def _auth_headers_and_params() -> tuple[dict, dict]:
    """
    Prioridad:
      1) FIREBASE_TOKEN que empieza por 'Bearer ' -> Authorization
      2) Si no hay FIREBASE_TOKEN pero hay service account -> Bearer automático
      3) FIREBASE_TOKEN normal -> ?auth=TOKEN
    Además: si el token empieza por 'AIza' (API key), avisa y no usa nada.
    """
    token = (os.environ.get("FIREBASE_TOKEN") or "").strip()
    if token.startswith("AIza"):
        console.print("❌ Has puesto una API key como FIREBASE_TOKEN. Eso NO vale. Usa idToken o Service Account.")
        token = ""

    if token.startswith("Bearer "):
        return {"Authorization": token}, {}

    if not token:
        bearer = _get_bearer_from_service_account()
        if bearer:
            return {"Authorization": bearer}, {}

    return {}, ({"auth": token} if token else {})

# ── Firebase REST ─────────────────────────────────────────────────────────────
def fb_get(base_url: str, path: str):
    headers, params = _auth_headers_and_params()
    url = f"{base_url.rstrip('/')}/{path}.json"
    r = requests.get(url, headers=headers, params=params, timeout=25)
    r.raise_for_status()
    return r.json()

def fb_delete(base_url: str, path: str):
    headers, params = _auth_headers_and_params()
    url = f"{base_url.rstrip('/')}/{path}.json"
    r = requests.delete(url, headers=headers, params=params, timeout=25)
    r.raise_for_status()
    return True

# ── Category ↔ carpeta ────────────────────────────────────────────────────────
def load_category_letter_map(indice_path: Path) -> dict:
    """
    Espera songs/indice.json con claves de categoría y {categoryTitle: "..."}.
    Devuelve dict: 'ofertorio' -> 'E' (por ejemplo).
    """
    data = json.loads(indice_path.read_text(encoding="utf-8"))
    mapping = {}
    for cat_key, obj in data.items():
        title = (obj or {}).get("categoryTitle","").strip()
        if title:
            mapping[cat_key.lower()] = title[:1].upper()
    return mapping

def find_category_folder(songs_dir: Path, letter: str) -> Path | None:
    # Busca carpeta que empiece por "E." (case-insensitive)
    target = f"{letter.lower()}."
    for p in songs_dir.iterdir():
        if p.is_dir() and p.name.lower().startswith(target):
            return p
    return None

# ── Aplicar UNA edición a su .cho ──────────────────────────────────────────────
@dataclass
class EditionResult:
    """Qué pasó al aplicar una edición.

    status:
      - "ok":        el .cho cambia (escrito ya, salvo en dry_run).
      - "skipped":   la edición no produce ningún cambio (ya estaba aplicada).
      - "conflict":  el cuerpo del .cho cambió desde que la app lo leyó; no se toca.
      - "not_found": categoría, carpeta o archivo que no existen.
    """
    status: str
    message: str = ""
    path: Path | None = None      # el .cho (None si no se llegó a localizar)
    new_text: str | None = None   # cómo queda (o quedaría) el .cho
    original: str | None = None   # cómo estaba

def apply_edition(ed: dict, songs_dir: Path, cat_letter_map: dict,
                  backup_dir: Path | None = None, dry_run: bool = False,
                  force: bool = False) -> EditionResult:
    """
    Aplica una edición (un nodo de `songs/ediciones`) a su .cho.

    Es la única implementación de «edición → .cho»: la usan el bucle de `main()`
    y el admin (`/api/app/song/save`, el editor de la app), para que una canción
    editada en directo quede igual que una sincronizada desde Firebase.

    - backup_dir: si viene, antes de escribir deja ahí una copia espejo del
      original (<backup_dir>/<Carpeta>/<archivo>).
    - dry_run: calcula el resultado pero no escribe nada.
    - force: aplica aunque haya conflicto de contenido (quien edita ya lo ha
      visto y decide machacar).
    No toca Firebase: borrar el nodo es cosa de quien llama.
    """
    category_raw = str(ed.get("category","")).strip()
    filename = str(ed.get("filename","")).strip()

    letter = cat_letter_map.get(category_raw.lower()) or (category_raw[:1].upper() if category_raw else None)
    if not letter:
        return EditionResult("not_found", f"Categoría no mapeada: '{category_raw}'")

    cat_folder = find_category_folder(songs_dir, letter)
    if not cat_folder:
        return EditionResult("not_found", f"No encuentro carpeta para letra '{letter}'")

    cho_path = cat_folder / filename
    if not cho_path.exists():
        return EditionResult("not_found", f"No existe {filename} en {cat_folder.name}")

    original = cho_path.read_text(encoding="utf-8")
    new_text = original

    content_changed = (ed.get("contentNew") is not None
                       and ed.get("contentNew") != ed.get("contentOld"))
    media_edit = media_changed(ed)

    # 0) Conflicto: si el cuerpo del .cho cambió en el repo desde que la
    #    app leyó la canción, NO machacamos. Dejamos el nodo intacto para
    #    revisarlo a mano (el plan B de "tirar de git" necesita que te
    #    enteres; esto es el chivato).
    if content_changed and not force and content_conflict(ed, original):
        return EditionResult("conflict",
            f"CONFLICTO: {filename} cambió en el repo desde la edición. "
            f"No aplicado; nodo conservado para revisión manual.",
            cho_path, None, original)

    # 1) Cuerpo: contentNew manda si difiere. El cuerpo viaja SIN multimedia,
    #    así que partimos de un cuerpo sin esas directivas y las reinyectamos
    #    luego (conservando las del .cho original si la edición no las toca).
    if content_changed or media_edit:
        base = _nl(ed["contentNew"]) if content_changed else original
        # La app manda la marca de revisión como {comment:}; al .cho va con su
        # directiva propia (cp.REVIEW_DIRECTIVE).
        base_body = cp.review_from_app(cp.strip_media(base))
        media = resolve_media(ed, original)
        new_text = inject_media(base_body, media)

    # 2) SIEMPRE revisar tags de cabecera después
    new_text = apply_tag_updates(new_text, ed)

    if new_text == original:
        return EditionResult("skipped", f"Sin cambios → {filename}", cho_path, new_text, original)

    if not dry_run:
        if backup_dir is not None:
            # Backup espejo: ./songs-backup-edits/<ts>/<Carpeta>/<archivo>
            dest_folder = Path(backup_dir) / cat_folder.name
            dest_folder.mkdir(parents=True, exist_ok=True)
            (dest_folder / (filename)).write_text(original, encoding="utf-8")
        cho_path.write_text(new_text, encoding="utf-8")

    return EditionResult("ok", f"Actualizado {filename}", cho_path, new_text, original)

# ── Main ──────────────────────────────────────────────────────────────────────
def main():
    parser = argparse.ArgumentParser(description="Sync Firebase ediciones -> .cho (con backups y borrado de nodo)")
    parser.add_argument("--dry-run", action="store_true", help="No escribe ni borra en Firebase")
    parser.add_argument("--defer-deletes", metavar="PATH",
                        help="No borra en Firebase durante el apply; escribe los IDs procesados en PATH "
                             "para borrarlos después (p.ej. tras un push correcto en CI).")
    parser.add_argument("--delete-only", metavar="PATH",
                        help="Lee PATH (lista JSON de IDs de edición) y borra esos nodos en Firebase. "
                             "No procesa ficheros. Pensado para ejecutarse tras un push correcto.")
    args = parser.parse_args()

    if load_dotenv: load_dotenv()

    base_url = (os.environ.get("FIREBASE_URL") or "").strip()
    if not base_url:
        console.print("❌ Falta FIREBASE_URL en .env")
        return
    if requests is None:
        console.print("❌ Falta el paquete 'requests' (pip install -r scripts/requirements.txt)")
        return

    # ── Modo borrado diferido: solo borra los nodos ya sincronizados y confirmados ──
    if args.delete_only:
        del_path = Path(args.delete_only)
        if not del_path.exists():
            console.print(f"ℹ️ No hay fichero de borrados ({del_path}). Nada que borrar.")
            return
        try:
            ids = json.loads(del_path.read_text(encoding="utf-8")) or []
        except Exception as e:
            console.print(f"🚨 No pude leer la lista de borrados: {e}")
            return
        if not ids:
            console.print("ℹ️ Lista de borrados vacía. Nada que borrar.")
            return
        console.print(f"🗑️  Borrando {len(ids)} nodo(s) ya sincronizado(s) en Firebase…")
        for ed_id in ids:
            try:
                fb_delete(base_url, f"songs/ediciones/{ed_id}")
                console.print(f"   ✅ Borrado nodo {ed_id}")
            except Exception as e:
                console.print(f"   💥 No pude borrar {ed_id}: {e}")
        console.print("🏁 Borrado de nodos confirmados completado.")
        return

    repo_root = Path(__file__).resolve().parent.parent
    songs_dir = repo_root / "songs"
    indice = songs_dir / "indice.json"
    backup_root = repo_root / "songs-backup-edits"
    ts_folder = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup_dir = backup_root / ts_folder

    if not songs_dir.exists() or not indice.exists():
        console.print(f"❌ No encuentro 'songs' o 'songs/indice.json' en {repo_root}")
        return

    console.print(f"🔌 Probando conexión a Firebase… [bold]{base_url}[/]")
    try:
        ediciones = fb_get(base_url, "songs/ediciones") or {}
    except Exception as e:
        console.print(f"🚨 Error conectando/leyendo RTDB: {e}")
        return
    total = len(ediciones) if isinstance(ediciones, dict) else 0
    console.print(f"✅ Conectado. Nodos en 'songs/ediciones': [bold]{total}[/]")

    cat_letter = load_category_letter_map(indice)

    # Selecciona las ediciones que realmente tienen cambios
    to_process = []
    if isinstance(ediciones, dict):
        for ed_id, ed in ediciones.items():
            if not isinstance(ed, dict): continue
            if not ed.get("filename") or not ed.get("category"): continue
            changed = False
            if ed.get("contentNew") is not None and ed.get("contentNew") != ed.get("contentOld"):
                changed = True
            elif media_changed(ed):
                changed = True
            else:
                for f in ("title","author","key","capo","info"):
                    if ed.get(f"{f}New") is not None and ed.get(f"{f}New") != ed.get(f"{f}Old"):
                        changed = True; break
            if changed:
                to_process.append((ed_id, ed))

    if not to_process:
        console.print("🫡 No hay ediciones con cambios. Nada que hacer.")
        return

    # Progreso
    if RICH:
        progress = Progress(
            TextColumn("[bold blue]⏳[/]"),
            BarColumn(),
            TextColumn("{task.description}"),
            TimeElapsedColumn(),
            console=console,
        )
        task = progress.add_task("Procesando ediciones…", total=len(to_process))
        progress.start()
    else:
        progress = None

    results = []
    deferred_deletes = []  # IDs aplicados a ficheros; se borran en Firebase tras confirmar el push
    if not args.dry_run:
        backup_dir.mkdir(parents=True, exist_ok=True)

    for ed_id, ed in to_process:
        try:
            filename = str(ed.get("filename","")).strip()
            res = apply_edition(ed, songs_dir, cat_letter,
                                backup_dir=backup_dir, dry_run=args.dry_run)

            if res.status in ("not_found", "conflict"):
                # El nodo se conserva en Firebase: hay que mirarlo a mano.
                results.append((ed_id,"⚠️",res.message))
                continue

            if res.status == "skipped":
                # No produce cambios (ya estaba aplicado o es redundante): consumimos
                # el nodo igualmente para no reprocesarlo en cada ejecución.
                if args.dry_run:
                    results.append((ed_id,"😴",f"Sin cambios → {filename} (se borraría el nodo)"))
                elif args.defer_deletes:
                    deferred_deletes.append(ed_id)
                    results.append((ed_id,"😴",f"Sin cambios → {filename} (nodo a borrar)"))
                else:
                    fb_delete(base_url, f"songs/ediciones/{ed_id}")
                    results.append((ed_id,"😴",f"Sin cambios → {filename} (nodo eliminado)"))
                continue

            if args.dry_run:
                results.append((ed_id,"📝",f"[dry-run] Cambiaría {filename} (backup en {backup_dir})"))
            elif args.defer_deletes:
                # No borramos aún: el nodo se borra después, solo si el push tiene éxito.
                deferred_deletes.append(ed_id)
                results.append((ed_id,"✨",f"Actualizado {filename} (borrado de nodo diferido)"))
            else:
                # Borrar nodo procesado
                fb_delete(base_url, f"songs/ediciones/{ed_id}")
                results.append((ed_id,"✨",f"Actualizado {filename} + nodo Firebase eliminado"))

        except Exception as e:
            results.append((ed_id,"💥",f"Error: {e}"))
        finally:
            if progress: progress.advance(task)

    if progress: progress.stop()

    # Persistir IDs a borrar (modo diferido): se borrarán tras un push correcto.
    if args.defer_deletes:
        out = Path(args.defer_deletes)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(deferred_deletes, ensure_ascii=False, indent=2), encoding="utf-8")
        console.print(f"📝 {len(deferred_deletes)} nodo(s) pendientes de borrar escritos en [bold]{out}[/]")

    # Resumen
    if RICH:
        table = Table(title="Resumen de sincronización 🎵")
        table.add_column("Edición ID", style="dim", overflow="fold")
        table.add_column("Estado")
        table.add_column("Detalle", overflow="fold")
        for ed_id, ico, det in results:
            table.add_row(esc(ed_id), ico, esc(det))
        console.print(table)
    else:
        console.print("Resumen:")
        for r in results:
            console.print(" - ", r)

    console.print("🏁 Listo. ¡Coro afinado y a volar! 🇮🇹🎶")

if __name__ == "__main__":
    main()