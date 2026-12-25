#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""API del editor nuevo (`editor/`), enganchada al Flask de server.py.

El editor nuevo tiene todo el cantoral en el navegador y hace allí los cambios
(renumerar, mover, etiquetar, repertorios…). El servidor solo hace tres cosas:

  GET  /api/editor/estado     todos los archivos editables, con su texto
  GET  /api/editor/fuentes    lo que se puede traer (Word, LaTeX, villancicos,
                              cantoral de 2008, índice de doceacordes), convertido
  POST /api/editor/publicar   escribe un lote de cambios, hace commit y push
  GET  /api/editor/historial  versiones de un archivo (`?path=`), o el texto de
                              una (`?path=&version=`)
  GET  /api/editor/playlist/<código>  una playlist compartida desde la app

Publicar es todo o nada: si algún archivo ya no es como lo tenía el navegador,
no se escribe ninguno y se devuelven los que chocan.

Con CANTORAL_PRUEBA=1 (la prueba pública) solo responde lo que no escribe ni
gasta: el resto se corta en `puerta_de_prueba`.
"""
from __future__ import annotations

import json
import os
import re
import signal
import threading
import urllib.parse
from pathlib import Path
from typing import Dict, List, Optional

from flask import Response, abort, jsonify, request

import chordpro as cp
import packs as pk
import villancicos_docx as vd

# Lo único que el editor puede escribir.
EDITABLE_RX = re.compile(
    r"^(?:songs/[A-Z][^/\\]*/[^/\\]+\.cho"
    r"|songs/(?:indice|tags)\.json"
    r"|packs/[a-z0-9][a-z0-9-]*\.json"
    r"|scripts/admin/import-ignored\.json)$"
)
MAX_CAMBIOS = 800
MAX_TEXTO = 400_000

PRUEBA_LIBRES = {
    "/api/health", "/api/editor/estado", "/api/editor/fuentes",
    "/api/song/import/preview", "/api/song/fetch-url", "/api/doce/preview",
    "/api/abc/musicxml", "/api/ai/status", "/api/acceso",
}
PRUEBA_WEBS = ("lacuerda.net", "ultimate-guitar.com", "cifraclub.com", "doceacordes.es")

_escribir = threading.Lock()


def en_prueba() -> bool:
    return os.environ.get("CANTORAL_PRUEBA") == "1"


def recargar_si_cambia_el_codigo(archivos: List[str]) -> bool:
    """Tras bajar código nuevo, pide a gunicorn que renueve sus procesos.

    Así un `git pull` desde la web basta y no hay que entrar en el NAS. Si han
    cambiado las dependencias o el Dockerfile, no vale: hay que rehacer la imagen.
    """
    codigo = [a for a in archivos if a.startswith("scripts/") and a.endswith(".py")]
    if not codigo or "gunicorn" not in (os.environ.get("SERVER_SOFTWARE") or ""):
        return False
    # Un momento después: que esta respuesta llegue antes.
    t = threading.Timer(1.5, os.kill, (os.getppid(), signal.SIGHUP))
    t.daemon = True
    t.start()
    return True


def valida_ruta(repo: Path, ruta) -> Path:
    if not isinstance(ruta, str) or not EDITABLE_RX.match(ruta) or ".." in ruta:
        abort(400, f"Este archivo no se edita desde aquí: {ruta}")
    p = repo / ruta
    if not str(p.resolve()).startswith(str(repo.resolve()) + os.sep):
        abort(400, f"Este archivo no se edita desde aquí: {ruta}")
    return p


def register(app, srv) -> None:  # noqa: C901 — un sitio para todas las rutas
    repo: Path = srv.REPO_DIR

    def archivos() -> Dict[str, str]:
        rutas = [*srv.SONGS_DIR.glob("*/*.cho"), srv.SONGS_DIR / "indice.json", srv.SONGS_DIR / "tags.json",
                 *(repo / "packs").glob("*.json"), srv.IGNORED_FILE]
        out = {}
        for p in rutas:
            rel = p.relative_to(repo).as_posix()
            if p.is_file() and EDITABLE_RX.match(rel):
                out[rel] = p.read_text(encoding="utf-8")
        return out

    @app.before_request
    def puerta_de_prueba():
        if not en_prueba() or not request.path.startswith("/api/"):
            return None
        libre = request.path in PRUEBA_LIBRES or re.match(r"^/api/villancicos/pdf/page/\d+$", request.path)
        if not libre:
            return jsonify({"error": "En la prueba esto no está activado.", "prueba": True}), 403
        if request.path == "/api/song/fetch-url":
            url = str((request.get_json(silent=True) or {}).get("url") or "")
            host = urllib.parse.urlsplit(url if "//" in url else "https://" + url).hostname or ""
            if not any(host == w or host.endswith("." + w) for w in PRUEBA_WEBS):
                return jsonify({"error": "En la prueba solo leo enlaces de LaCuerda, Ultimate Guitar, "
                                         "Cifra Club y doceacordes.", "prueba": True}), 403
        return None

    @app.route("/api/editor/estado")
    def editor_estado():
        import ai_review
        return jsonify({"modo": "prueba" if en_prueba() else "servidor",
                        "ia": ai_review.is_configured(), "archivos": archivos()})

    # ─────────── Lo que se puede traer ─────────── #

    memo: Dict[str, object] = {"huella": None, "datos": None}

    def huella() -> str:
        partes = [srv._docx_snapshot(), srv._latex_snapshot()]
        for p in (vd.find_docx(), vd.VILLANCICOS_DIR / "cantoral-2008.json"):
            if p and p.exists():
                partes.append(f"{p.name}:{p.stat().st_mtime}")
        return "|".join(partes)

    def fuentes() -> dict:
        word = []
        for s in srv.load_docx_songs():
            conv = srv.convert_docx_song(s)
            word.append({
                "id": s["title_raw"], "titulo": conv["title"], "autor": conv.get("artist") or "",
                "letra": s["section_letter"] or "", "seccion": s["section"] or "",
                "posicion": s.get("position_in_section"), "archivo": s.get("source") or "",
                "avisos": conv.get("warnings") or [], "cho": srv.render_cho_with_todo(conv),
            })
        latex = []
        for it in srv.load_latex_items():
            tex = srv.lx.resolve_tex_path(it["id"])
            latex.append({
                "id": it["id"], "titulo": it["title"], "letra": it.get("category_letter") or "",
                "carpeta": tex.parent.name, "original": tex.read_text(encoding="utf-8", errors="replace"),
                "cho": srv.lx.render_latex_cho(srv.lx.parse_latex_song(tex)),
            })
        villancicos = []
        try:
            for s in vd.load_songs():
                conv = vd.converted(s)
                villancicos.append({
                    "id": s.id, "numero": s.number, "titulo": s.title, "autor": s.artist or "",
                    "avisos": conv["warnings"], "cho": conv["cho"], "original": vd.layout_text(s),
                })
        except Exception as e:  # noqa: BLE001 — un Word ilegible no tumba el resto
            print(f"   (Word de villancicos: {e})")
        indice = vd.VILLANCICOS_DIR / "cantoral-2008.json"
        c2008 = json.loads(indice.read_text(encoding="utf-8")) if indice.exists() else {"pages": []}
        doce = [{"id": str(d["id"]), "titulo": d.get("title") or "", "autor": d.get("artist") or "",
                 "url": d.get("url") or ""} for d in srv.da.doce_items()]
        return {"word": word, "latex": latex, "villancicos": villancicos, "c2008": c2008, "doce": doce}

    @app.route("/api/editor/fuentes")
    def editor_fuentes():
        h = huella()
        if memo["huella"] != h:
            memo["datos"] = json.dumps(fuentes(), ensure_ascii=False)
            memo["huella"] = h
        return Response(memo["datos"], mimetype="application/json")

    # ─────────── Publicar ─────────── #

    @app.route("/api/editor/publicar", methods=["POST"])
    def editor_publicar():
        """Body: {mensaje, cambios: [{path, antes: texto|null, texto: texto|null}]}.

        `antes` es lo que el navegador creía que había (null = no existía) y
        `texto` lo que tiene que quedar (null = borrarlo).
        """
        body = request.get_json(silent=True) or {}
        cambios = body.get("cambios")
        if not isinstance(cambios, list) or not cambios:
            abort(400, "No hay nada que publicar")
        if len(cambios) > MAX_CAMBIOS:
            abort(413, "Son demasiados cambios de una vez")
        plan: Dict[str, dict] = {}
        for c in cambios:
            if not isinstance(c, dict):
                abort(400, "Cambio no válido")
            for campo in ("antes", "texto"):
                if c.get(campo) is not None and not isinstance(c[campo], str):
                    abort(400, f"«{campo}» tiene que ser un texto")
            texto = c.get("texto")
            p = valida_ruta(repo, c.get("path"))
            if texto is not None:
                if len(texto) > MAX_TEXTO:
                    abort(413, f"{p.name} es demasiado grande")
                if p.suffix == ".json":
                    try:
                        json.loads(texto)
                    except ValueError as e:
                        abort(400, f"{p.name} no es un JSON válido: {e}")
                elif not cp.parse_basic_meta(texto)["title"]:
                    abort(400, f"{p.name} no tiene título")
            plan[c["path"]] = c

        with _escribir:
            choques = []
            for ruta, c in plan.items():
                p = repo / ruta
                hay = p.read_text(encoding="utf-8") if p.exists() else None
                if hay != c.get("antes") and hay != c.get("texto"):
                    choques.append({"path": ruta, "texto": hay})
            if choques:
                return jsonify({"error": "Alguien ha cambiado lo mismo mientras tanto.", "conflictos": choques}), 409
            # Todo o nada: si falla a medias, se deja como estaba.
            hechos: List[tuple] = []
            try:
                for ruta, c in plan.items():
                    p = repo / ruta
                    hay = p.read_bytes() if p.exists() else None
                    hechos.append((p, hay))
                    if c.get("texto") is None:
                        if hay is not None:
                            p.unlink()
                        continue
                    p.parent.mkdir(parents=True, exist_ok=True)
                    tmp = p.with_name("." + p.name + ".tmp")
                    tmp.write_text(c["texto"], encoding="utf-8", newline="")
                    os.replace(tmp, p)
            except OSError as e:
                for p, hay in reversed(hechos):
                    if hay is None:
                        p.unlink(missing_ok=True)
                    else:
                        p.write_bytes(hay)
                abort(500, f"No se ha podido escribir: {e.strerror}")
            mensaje = srv._one_line(body.get("mensaje")) or "Cambios del editor"
            quien = (request.authorization.username or "") if request.authorization else ""
            git = _subir(mensaje + (f" ({srv._one_line(quien)})" if quien else ""), list(plan))
        return jsonify({"ok": True, **git, "archivos": archivos() if git.get("bajados") else None})

    def _subir(mensaje: str, rutas: List[str]) -> Dict[str, object]:
        """Commit solo de esas rutas + push. Nunca lanza: ya está todo escrito."""
        out: Dict[str, object] = {"commit": False, "subido": False}
        luego = " Está guardado en el servidor y se subirá con lo próximo que publiques."
        # Tal cual: que un paréntesis o un asterisco en el nombre no se lea como patrón.
        def git(*args: str) -> List[str]:
            return ["--literal-pathspecs", *args]
        try:
            # Las que ni existen ni están en git (nueva y ya borrada) harían fallar el `add`.
            en_git = set(srv._run_git(git("ls-files", "-z", "--", *rutas)).stdout.split("\0"))
            rutas = [r for r in rutas if r in en_git or (repo / r).exists()]
            if not rutas:
                return {**out, "subido": True}
            add = srv._git_retry_lock(git("add", "-A", "--", *rutas))
            if add.returncode != 0:
                return {**out, "aviso": f"No he podido hacer el commit ({srv._git_detail(add)})." + luego}
            pendiente = srv._run_git(git("status", "--porcelain", "--", *rutas)).stdout.strip()
            if pendiente:
                com = srv._git_retry_lock(git("commit", "-m", mensaje, "--", *rutas))
                if com.returncode != 0:
                    return {**out, "aviso": f"No he podido hacer el commit ({srv._git_detail(com)})." + luego}
                out["commit"] = True
            res = srv._push_with_rebase(lambda _n, proc: proc.returncode == 0)
            if res["ok"]:
                out["subido"] = True
                out["bajados"] = res.get("pulled") or []
                out["reinicia"] = recargar_si_cambia_el_codigo(out["bajados"])
            else:
                por = ("alguien ha tocado las mismas líneas" if res.get("rebase_failed")
                       else srv._one_line(res.get("error")))
                out["aviso"] = f"Todavía no se ha podido subir a GitHub ({por})." + luego
        except Exception as e:  # noqa: BLE001 — git que no responde, que no está…
            out["aviso"] = f"No se ha podido subir a GitHub ({srv._one_line(e)})." + luego
        return out

    # ─────────── Playlists de la app ─────────── #

    @app.route("/api/editor/playlist/<codigo>")
    def editor_playlist(codigo: str):
        """La playlist tal cual está en Firebase: el editor la convierte en repertorio."""
        srv._load_env_once()
        try:
            datos = pk.fetch_cloud_playlist(codigo, os.environ.get("FIREBASE_URL", "").strip(),
                                            os.environ.get("FIREBASE_TOKEN", "").strip())
        except ValueError as e:
            abort(400, str(e))
        except OSError as e:
            abort(502, f"No he podido leer la playlist: {e}")
        if datos is None:
            abort(404, "No hay ninguna playlist con ese código. Puede que ya haya caducado.")
        return jsonify({"playlist": datos})

    # ─────────── Historial ─────────── #

    @app.route("/api/editor/historial")
    def editor_historial():
        ruta = request.args.get("path") or ""
        valida_ruta(repo, ruta)
        version: Optional[str] = request.args.get("version")
        if version:
            en = request.args.get("en") or ruta
            valida_ruta(repo, en)
            if not re.fullmatch(r"[0-9a-f]{7,40}", version):
                abort(400, "Versión no válida")
            r = srv._run_git(["show", f"{version}:{en}"])
            if r.returncode != 0:
                abort(404, "Esa versión no está")
            return jsonify({"texto": r.stdout})
        # --follow: aunque la canción haya cambiado de número o de categoría.
        r = srv._run_git(["-c", "core.quotepath=off", "log", "--follow", "-n", "60", "--name-status",
                          "--format=%x01%h%x02%cI%x02%an%x02%s", "--", ruta], timeout=60)
        out = []
        for trozo in r.stdout.split("\x01")[1:]:
            cab, _, resto = trozo.partition("\n")
            sha, fecha, autor, asunto = (cab.split("\x02") + ["", "", "", ""])[:4]
            donde = next((ln for ln in resto.split("\n") if ln.strip()), "")
            campos = donde.split("\t")
            if campos[0].startswith("D"):
                continue
            out.append({"version": sha, "fecha": fecha, "autor": autor, "asunto": asunto, "en": campos[-1] or ruta})
        return jsonify({"versiones": out})
