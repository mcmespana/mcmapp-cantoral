#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""API del editor nuevo (`editor/`), enganchada al Flask de server.py.

El editor nuevo tiene todo el cantoral en el navegador y hace allí los cambios
(renumerar, mover, etiquetar, repertorios…). El servidor lo guarda, en git
(`EnDisco`, el NAS) o en la base de datos (`base.Cantoral`):

  GET  /api/editor/estado     todos los archivos editables, con su texto
  GET  /api/editor/fuentes    lo que se puede traer (Word, LaTeX, villancicos,
                              cantoral de 2008, índice de doceacordes), convertido
  POST /api/editor/publicar   escribe un lote de cambios, hace commit y push
  GET  /api/editor/historial  versiones de un archivo (`?path=`), o el texto de
                              una (`?path=&version=`)
  GET  /api/editor/playlist/<código>  una playlist compartida desde la app
  POST /api/editor/latido     sigo aquí: devuelve quién más está y lo que haya nuevo
  *    /api/editor/propuestas[/<id>]  lo que proponen los colaboradores
  *    /api/editor/lecturas, /word    de dónde se traen villancicos (`fuentes_api.py`)

Y solo con base de datos, donde lo que se edita se comparte al momento (`mesa.py`):

  POST /api/editor/guardar    lo que alguien está cambiando, sin publicarlo
  GET  /api/editor/envios     lo publicado y por dónde va hasta las apps
  POST /api/editor/envios/reintentar
  *    /api/editor/github     la clave para avisar a GitHub al publicar
  POST /api/editor/puente     lo llama GitHub (`scripts/puente_editor.py`) para
                              ponerse de acuerdo con la base de datos
  POST /api/editor/puente/paso  y esto, para decir que ya está en las apps

Publicar es todo o nada: si algún archivo ya no es como lo tenía el navegador,
no se escribe ninguno y se devuelve cómo está todo ahora, para que lo junte.

Hay sitios donde no vale todo, y lo corta `puerta_de_sitio`: en la prueba
pública (CANTORAL_PRUEBA=1), lo que escribe o gasta; en la nube
(CANTORAL_NUBE=1), lo que necesita el repositorio en el disco; y a un
colaborador, lo que no sea mirar y proponer.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import signal
import threading
import time
import urllib.parse
from pathlib import Path
from typing import Dict, List, Optional

from flask import Response, abort, g, jsonify, redirect, request

import base
import catalogo as cat
import chordpro as cp
import fuentes_api
import github
import mesa as ms
import packs as pk
import villancicos_docx as vd
from taller import Taller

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
    "/api/health", "/api/editor/estado", "/api/editor/fuentes", "/api/editor/latido", "/api/editor/adios",
    "/api/song/import/preview", "/api/song/fetch-url", "/api/doce/preview",
    "/api/abc/musicxml", "/api/ai/status", "/api/acceso", "/api/grabaciones", cat.RUTA,
}
PDF_RX = r"/api/villancicos/pdf/page/\d+"
COLABORADOR_RX = re.compile(rf"^(?:/api/acceso(?:/(?!usuarios|google$).*)?|/api/editor/(?:historial|playlist/.*|propuestas(?:/.*)?)|/api/grabaciones(?:/buscar)?|{PDF_RX})$")
NUBE_RX = re.compile(rf"^(?:/api/(?:acceso|editor|catalogo|coros|listas|app|ai|correo|grabaciones|peticiones|avisos|upload)(?:/.*)?|/api/song/(?:ai-correct|read)|{PDF_RX})$")
PRUEBA_WEBS = ("lacuerda.net", "ultimate-guitar.com", "cifraclub.com", "doceacordes.es")

_escribir = threading.Lock()


def en_prueba() -> bool:
    return os.environ.get("CANTORAL_PRUEBA") == "1"


def en_la_nube() -> bool:
    return os.environ.get("CANTORAL_NUBE") == "1"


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


class EnDisco:
    """Lo editable, en el repositorio de este servidor. Gemelo de `base.Cantoral`."""

    def __init__(self, srv):
        self.srv, self.repo = srv, srv.REPO_DIR

    def _rutas(self) -> Dict[str, Path]:
        rutas = [*self.srv.SONGS_DIR.glob("*/*.cho"), self.srv.SONGS_DIR / "indice.json", self.srv.SONGS_DIR / "tags.json",
                 *(self.repo / "packs").glob("*.json"), self.srv.IGNORED_FILE]
        con = {p.relative_to(self.repo).as_posix(): p for p in rutas if p.is_file()}
        return {r: p for r, p in sorted(con.items()) if EDITABLE_RX.match(r)}

    def foto(self) -> str:
        h = hashlib.md5()
        for r, p in self._rutas().items():
            try:
                x = p.stat()
            except OSError:
                continue  # se acaba de borrar
            h.update(f"{r}\0{x.st_mtime_ns}\0{x.st_size}\0".encode())
        return h.hexdigest()

    def estado(self) -> tuple:
        # La versión, antes: si cambia algo a medias, se volverá a pedir.
        return self.foto(), {r: p.read_text(encoding="utf-8") for r, p in self._rutas().items()}

    def cuando(self, _foto: str) -> int:
        """De cuándo es lo último que ha cambiado, en milisegundos."""
        return max((p.stat().st_mtime_ns // 1_000_000 for p in self._rutas().values()), default=0)

    def ultima(self) -> Optional[dict]:
        return _ultima.leer() or None

    def publicar(self, plan: Dict[str, dict], quien: str, mensaje: str) -> dict:
        with _escribir:
            antes = self.foto()
            choques = []
            for ruta, c in plan.items():
                p = self.repo / ruta
                hay = p.read_text(encoding="utf-8") if p.exists() else None
                if hay not in (c.get("antes"), c.get("texto")):
                    choques.append(ruta)
            if choques:
                return {"choques": choques}
            # Todo o nada: si falla a medias, se deja como estaba.
            hechos: List[tuple] = []
            try:
                for ruta, c in plan.items():
                    p = self.repo / ruta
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
            despues = self.foto()
            with _ultima.cambiar() as u:
                u.update(id=despues, quien=quien, mensaje=mensaje)
            git = self._subir(mensaje + (f" ({quien})" if quien else ""), list(plan))
            return {**git, "antes": antes, "foto": self.foto()}

    def _subir(self, mensaje: str, rutas: List[str]) -> Dict[str, object]:
        """Commit solo de esas rutas + push. Nunca lanza: ya está todo escrito."""
        srv, repo = self.srv, self.repo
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

    def historial(self, ruta: str) -> List[dict]:
        # --follow: aunque la canción haya cambiado de número o de categoría.
        r = self.srv._run_git(["-c", "core.quotepath=off", "log", "--follow", "-n", "60", "--name-status",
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
        return out

    def version(self, ruta: str, version: str) -> Optional[str]:
        if not re.fullmatch(r"[0-9a-f]{7,40}", version):
            return None
        r = self.srv._run_git(["show", f"{version}:{ruta}"])
        return r.stdout if r.returncode == 0 else None


# Quién ha publicado lo último, para decirlo a quien esté dentro.
_ultima = base.Documento("ultima", lambda: base.temporal("ultima.json"))
_propuestas = base.Documento("propuestas", lambda: PROPUESTAS)
PROPUESTAS = Path(os.environ.get("CANTORAL_PROPUESTAS") or Path(__file__).resolve().parent / ".propuestas.json")
PROPUESTAS_GUARDADAS = 100  # de las ya resueltas


def register(app, srv) -> None:  # noqa: C901 — un sitio para todas las rutas
    repo: Path = srv.REPO_DIR

    cantoral = base.Cantoral() if base.hay() else EnDisco(srv)
    mesa = ms.Mesa(cantoral) if base.hay() else None
    presencia = base.Presencia(str(repo))
    catalogo = app.extensions["catalogo"] = cat.register(app, cantoral)

    def publicado() -> None:
        """Hay cosas nuevas en la base de datos: que se enteren las apps, y GitHub
        para las versiones que todavía leen de Firebase."""
        catalogo.renueva()
        mesa.avisado(github.avisar())

    if base.hay():
        app.extensions["publicado"] = publicado
        app.extensions["taller"] = lambda: Taller(cantoral)

    def soy() -> dict:
        return g.get("yo") or {}

    def propone() -> bool:
        return soy().get("rol") == "colaborador"

    def comparte() -> bool:
        """¿Ve y toca lo que los demás tienen a medias? Quien propone parte de lo publicado."""
        return mesa is not None and not propone() and not en_prueba()

    @app.before_request
    def puerta_de_sitio():
        ruta = request.path
        if propone() and not ruta.startswith("/nuevo"):
            if ruta == "/":
                return redirect("/nuevo/")
            mira = request.method == "GET" and (ruta + "/").startswith("/api/editor/coros/")
            if ruta not in PRUEBA_LIBRES and not COLABORADOR_RX.match(ruta) and not mira:
                return jsonify({"error": "Tú propones cambios, y los publica quien edita."}), 403
        if not ruta.startswith("/api/"):
            return None
        if en_la_nube() and ruta not in PRUEBA_LIBRES and not NUBE_RX.match(ruta):
            return jsonify({"error": "Esto solo se hace en el servidor de casa."}), 404
        if not en_prueba():
            return None
        if ruta not in PRUEBA_LIBRES and not re.fullmatch(PDF_RX, ruta) and not ruta.startswith(cat.RUTA + "/"):
            return jsonify({"error": "En la prueba esto no está activado.", "prueba": True}), 403
        if ruta == "/api/song/fetch-url":
            url = str((request.get_json(silent=True) or {}).get("url") or "")
            host = urllib.parse.urlsplit(url if "//" in url else "https://" + url).hostname or ""
            if not any(host == w or host.endswith("." + w) for w in PRUEBA_WEBS):
                return jsonify({"error": "En la prueba solo leo enlaces de LaCuerda, Ultimate Guitar, "
                                         "Cifra Club y doceacordes.", "prueba": True}), 403
        return None

    if base.hay():
        import psycopg
        import psycopg_pool

        @app.errorhandler(psycopg.OperationalError)
        @app.errorhandler(psycopg_pool.PoolTimeout)
        def sin_base(e):
            print(f"   (base de datos: {type(e).__name__})")  # el mensaje puede llevar la dirección
            return jsonify({"error": "Ahora mismo no llego a la base de datos. Tus cambios siguen aquí: prueba en un minuto."}), 503

    @app.route("/api/editor/estado")
    def editor_estado():
        import ai_review
        if comparte():
            todo = {**mesa.novedades(), "comparte": True}
        else:
            foto, archivos = cantoral.estado()
            todo = {"foto": foto, "archivos": archivos}
        return jsonify({"modo": "prueba" if en_prueba() else "servidor", "nube": en_la_nube(),
                        "ia": ai_review.is_configured(), **todo})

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
        if en_la_nube() and base.hay():
            fuentes_api.trae_word()
        h = huella()
        if memo["huella"] != h:
            memo["datos"] = json.dumps(fuentes(), ensure_ascii=False)
            memo["huella"] = h
        return Response(memo["datos"], mimetype="application/json")

    fuentes_api.register(app, srv)

    # ─────────── Publicar ─────────── #

    def revisa(ruta: str, texto: str) -> None:
        """Lo que no se puede publicar: un JSON roto o una canción sin título."""
        nombre = ruta.rsplit("/", 1)[-1]
        if ruta.endswith(".json"):
            try:
                json.loads(texto)
            except ValueError as e:
                abort(400, f"{nombre} no es un JSON válido: {e}")
        elif not cp.parse_basic_meta(texto)["title"]:
            abort(400, f"{nombre} no tiene título")

    def cambios_buenos(cambios, claves=("antes", "texto"), a_medias=False) -> List[dict]:
        """Los que manda el navegador, comprobados. Vale lo mismo publicar que proponer;
        `a_medias`, solo guardar."""
        antes, despues = claves
        if not isinstance(cambios, list) or not cambios:
            abort(400, "No hay nada que publicar")
        if len(cambios) > MAX_CAMBIOS:
            abort(413, "Son demasiados cambios de una vez")
        for c in cambios:
            if not isinstance(c, dict):
                abort(400, "Cambio no válido")
            for campo in claves:
                if c.get(campo) is not None and not isinstance(c[campo], str):
                    abort(400, f"«{campo}» tiene que ser un texto")
            texto = c.get(despues)
            p = valida_ruta(repo, c.get("path"))
            if len(texto or "") > MAX_TEXTO or len(c.get(antes) or "") > MAX_TEXTO:
                abort(413, f"{p.name} es demasiado grande")
            if texto is not None and not a_medias:
                revisa(c["path"], texto)
        return cambios

    def quien_soy() -> dict:
        return {"id": soy().get("id") or "", "nombre": soy().get("nombre") or "Alguien"}

    def ids(xs) -> List[str]:
        return [str(x)[:400] for x in xs[:MAX_CAMBIOS * 2]] if isinstance(xs, list) else []

    def tarde(r: dict):
        return jsonify({"error": "Alguien ha cambiado algo mientras tanto.", "novedades": r["tarde"]}), 409

    def rev_de(b: dict) -> int:
        return b["rev"] if isinstance(b.get("rev"), int) else -1

    @app.route("/api/editor/guardar", methods=["POST"])
    def editor_guardar():
        """Body: {foto, rev, pon: [{path, de, antes, despues}], quita: [clave], propuestas: [id]}.

        Solo lo que cambia respecto a lo que ya hay guardado. Si no partía de lo
        último, no se guarda nada y se le manda lo que le falta.
        """
        if not comparte():
            abort(404, "Aquí los cambios se quedan en el navegador hasta publicarlos.")
        b = request.get_json(silent=True) or {}
        pon = cambios_buenos(b["pon"], ("antes", "despues"), a_medias=True) if b.get("pon") else []
        for c in pon:
            if c.get("de") is not None:
                valida_ruta(repo, c["de"])
        r = mesa.guardar(str(b.get("foto") or ""), rev_de(b), [
            {"path": c["path"], "de": c.get("de"), "antes": c.get("antes"), "texto": c.get("despues")} for c in pon
        ], ids(b.get("quita")), ids(b.get("propuestas")), quien_soy())
        return tarde(r) if "tarde" in r else jsonify(r)

    def publica_la_mesa(b: dict):
        """Body: {mensaje, foto, rev, claves: [clave]}: qué borradores se publican."""
        if "claves" not in b:
            abort(409, "Hay una versión nueva del editor. Recarga la página: lo tuyo no se pierde.")
        dicho = srv._one_line(b.get("mensaje")) or "Cambios del editor"

        def cierra(propuestas: List[str], quedan) -> tuple:
            hechas = [p for p in _propuestas.leer().get("lista", []) if p["id"] in propuestas and p["estado"] == "abierta"
                      and not any(r in quedan for c in p["cambios"] for r in (c["path"], c.get("de")) if r)]
            de = sorted({p["de"]["nombre"] for p in hechas})
            return [p["id"] for p in hechas], dicho + (f" (de {', '.join(de)})" if de else "")
        r = mesa.publicar(str(b.get("foto") or ""), rev_de(b), ids(b.get("claves")), srv._one_line(soy().get("nombre")), cierra, revisa)
        if "tarde" in r:
            return tarde(r)
        if "choques" in r:
            return jsonify({"error": f"Ha cambiado lo que hay publicado de {r['choques'][0].rsplit('/', 1)[-1]}. Prueba otra vez."}), 409
        if "falta" in r:
            return jsonify({"error": "Alguna va al sitio de otra que no has marcado. Publícalas juntas.", "falta": r["falta"]}), 400
        if r["propuestas"]:
            resuelve(r["propuestas"], "publicada")
        if "archivos" in r["novedades"]:
            publicado()
        return jsonify({"ok": True, "novedades": r["novedades"], "envio": mesa.ultimo_envio()})

    @app.route("/api/editor/publicar", methods=["POST"])
    def editor_publicar():
        """Sin base de datos. Body: {mensaje, foto, cambios: [{path, antes: texto|null, texto: texto|null}], propuestas: [id]}.

        `antes` es lo que el navegador creía que había (null = no existía) y
        `texto` lo que tiene que quedar (null = borrarlo). `foto` es la versión
        de la que partía: si ya no es la última, se le manda todo lo de ahora.
        """
        body = request.get_json(silent=True) or {}
        if mesa:
            return publica_la_mesa(body)
        plan: Dict[str, dict] = {c["path"]: c for c in cambios_buenos(body.get("cambios"))}
        mensaje = srv._one_line(body.get("mensaje")) or "Cambios del editor"
        aceptadas = [str(i) for i in body.get("propuestas") or []] if isinstance(body.get("propuestas"), list) else []
        de = sorted({p["de"]["nombre"] for p in _propuestas.leer().get("lista", [])
                     if p["id"] in aceptadas and p["estado"] == "abierta"}) if aceptadas else []
        if de:
            mensaje += f" (de {', '.join(de)})"
        r = cantoral.publicar(plan, srv._one_line(soy().get("nombre")), mensaje)
        if "choques" in r:
            foto, todo = cantoral.estado()
            return jsonify({"error": "Alguien ha cambiado lo mismo mientras tanto.", "choques": r["choques"],
                            "foto": foto, "archivos": todo}), 409
        if de:
            resuelve(aceptadas, "publicada")
        nuevo = r.pop("antes") != body.get("foto") or bool(r.get("bajados"))
        if nuevo:
            r["foto"], todo = cantoral.estado()
        return jsonify({"ok": True, **r, "archivos": todo if nuevo else None})

    # ─────────── Quién está ─────────── #

    @app.route("/api/editor/latido", methods=["POST"])
    def editor_latido():
        """Body: {id, sitio, toca: [rutas], foto, rev}. `id` es la pestaña; `toca`, lo que tiene
        sin publicar; `foto` y `rev`, lo último que conoce de lo que se comparte."""
        b = request.get_json(silent=True) or {}
        uno = str(b.get("id") or "")
        if not re.fullmatch(r"[a-z0-9]{8,32}", uno):
            abort(400, "Falta quién eres")
        toca = b.get("toca") if isinstance(b.get("toca"), list) else []
        datos = {"nombre": soy().get("nombre") or "", "usuario": soy().get("id") or "",
                 "sitio": str(b.get("sitio") or "")[:300], "toca": [str(x)[:300] for x in toca[:60]]}
        nuevo = {"novedades": mesa.novedades(str(b.get("foto") or ""), rev_de(b)), "envio": mesa.ultimo_envio()} if comparte() and "rev" in b else {}
        return jsonify({**nuevo, "foto": cantoral.foto(), "gente": presencia.late(uno, datos), "ultima": cantoral.ultima(),
                        "propuestas": 0 if propone() or en_prueba() else sum(
                            1 for p in _propuestas.leer().get("lista", []) if p["estado"] == "abierta")})

    @app.route("/api/editor/adios", methods=["POST"])
    def editor_adios():
        uno = request.get_data(as_text=True)[:40]
        if re.fullmatch(r"[a-z0-9]{8,32}", uno):
            presencia.adios(uno)
        return jsonify({"ok": True})

    # ─────────── Propuestas ─────────── #

    def resuelve(ids: List[str], estado: str, nota: str = "") -> List[dict]:
        with _propuestas.cambiar() as d:
            tocadas = [p for p in d.get("lista", []) if p["id"] in ids and p["estado"] == "abierta"]
            for p in tocadas:
                p.update(estado=estado, nota=nota, por=soy().get("nombre") or "", resuelta=int(time.time()))
            cerradas = [p for p in d.get("lista", []) if p["estado"] != "abierta"]
            sobran = {p["id"] for p in sorted(cerradas, key=lambda p: p["resuelta"])[:-PROPUESTAS_GUARDADAS]}
            d["lista"] = [p for p in d.get("lista", []) if p["id"] not in sobran]
        return tocadas

    @app.route("/api/editor/propuestas")
    def ver_propuestas():
        """Todas para quien publica; las suyas para quien propone. Lo último, primero."""
        lista = _propuestas.leer().get("lista", [])
        if propone():
            lista = [p for p in lista if p["de"]["id"] == soy()["id"]]
        return jsonify({"propuestas": lista[::-1]})

    @app.route("/api/editor/propuestas", methods=["POST"])
    def proponer():
        """Body: {mensaje, cambios: [{path, de, antes, despues}]}: lo pendiente, como lo tiene el navegador."""
        b = request.get_json(silent=True) or {}
        cambios = cambios_buenos(b.get("cambios"), ("antes", "despues"))
        for c in cambios:
            if c.get("de") is not None:
                valida_ruta(repo, c["de"])
        p = {"id": secrets.token_hex(6), "de": {"id": soy().get("id") or "", "nombre": soy().get("nombre") or "Alguien"},
             "cuando": int(time.time()), "mensaje": srv._one_line(b.get("mensaje"), 400) or "Cambios", "estado": "abierta",
             "cambios": [{k: c.get(k) for k in ("path", "de", "antes", "despues")} for c in cambios]}
        with _propuestas.cambiar() as d:
            abiertas = sum(1 for x in d.get("lista", []) if x["estado"] == "abierta" and x["de"]["id"] == p["de"]["id"])
            if abiertas >= 50:
                abort(429, "Tienes muchas propuestas sin mirar. Espera a que te las revisen.")
            d.setdefault("lista", []).append(p)
        return jsonify({"propuesta": p})

    @app.route("/api/editor/propuestas/<pid>", methods=["PUT"])
    def resolver_propuesta(pid: str):
        """Body: {estado: rechazada|retirada, nota}. Aceptarla es publicarla (ver `publicar`)."""
        b = request.get_json(silent=True) or {}
        estado = b.get("estado")
        p = next((x for x in _propuestas.leer().get("lista", []) if x["id"] == pid), None)
        suya = bool(p) and p["de"]["id"] == soy().get("id", "")
        if not p or (propone() and not suya):
            abort(404, "Esa propuesta ya no está.")
        if not (estado == "retirada" and suya or estado == "rechazada" and not propone()):
            abort(403, "Eso no lo puedes hacer con esta propuesta.")
        if not resuelve([pid], estado, srv._one_line(b.get("nota"), 400)):
            abort(409, "Esa propuesta ya estaba resuelta.")
        return jsonify({"ok": True})

    # ─────────── El puente con GitHub ─────────── #

    @app.route("/api/editor/envios")
    def editor_envios():
        """Lo que se ha ido publicando y por dónde va. `avisa`: si GitHub se entera solo."""
        if not comparte():
            abort(404, "Aquí se publica directamente en GitHub.")
        return jsonify({"envios": mesa.envios(), "avisa": bool(github.token())})

    @app.route("/api/editor/envios/reintentar", methods=["POST"])
    def reintentar_envios():
        if not comparte():
            abort(404, "Aquí se publica directamente en GitHub.")
        mesa.avisado(github.avisar())
        return jsonify({"envios": mesa.envios(), "avisa": bool(github.token())})

    @app.route("/api/editor/github", methods=["PUT"])
    def poner_github():
        """Body: {token}. Se prueba poniendo en marcha el envío, que es para lo único que sirve."""
        if mesa is None:
            abort(404, "Aquí no hace falta.")
        app.extensions["solo_admin"]()
        nueva = str((request.get_json(silent=True) or {}).get("token") or "").strip()
        if not re.fullmatch(r"[A-Za-z0-9_]{20,300}", nueva):
            abort(400, "Eso no parece una clave de GitHub. Empieza por github_pat_.")
        fallo = github.avisar(nueva)
        if fallo:
            abort(400, fallo)
        github.guardar_token(nueva)
        mesa.avisado("")
        return jsonify({"avisa": True})

    @app.route("/api/editor/puente", methods=["POST"])
    def editor_puente():
        """Body: {archivos: {ruta: texto}, sha, url}: todo lo editable de `main`, en qué commit y
        desde qué ejecución. Devuelve lo que hay que subir y hasta qué envío llega."""
        if not base.hay():
            abort(404, "Aquí no hay base de datos.")
        if not github.es_nuestro(request.headers.get("Authorization") or ""):
            app.extensions["solo_admin"]()
        b = request.get_json(silent=True) or {}
        alli = b.get("archivos")
        if not isinstance(alli, dict) or not alli or not all(isinstance(t, str) for t in alli.values()):
            abort(400, "Faltan los archivos")
        for r in alli:
            valida_ruta(repo, r)
        # Un `main` a medio leer borraría canciones: eso no se cree.
        hay = len(cantoral.estado()[1])
        if hay > 20 and len(alli) < hay * 0.7:
            abort(409, f"Llegan {len(alli)} archivos y aquí hay {hay}: no me lo creo.")
        hasta = mesa.hasta()  # antes de mirar: lo que se publique mientras tanto va en la siguiente
        r = cantoral.juntar_con_github(alli)
        if r["entran"]:
            catalogo.renueva()
        if hasta and not r["bajar"]:
            mesa.marcar(hasta, "github", sha_de(b), url_de(b))
        return jsonify({**r, "hasta": hasta})

    def sha_de(b: dict) -> str:
        return b["sha"] if re.fullmatch(r"[0-9a-f]{40}", str(b.get("sha") or "")) else ""

    def url_de(b: dict) -> str:
        return b["url"] if str(b.get("url") or "").startswith(f"https://github.com/{github.REPO}/") else ""

    @app.route("/api/editor/puente/paso", methods=["POST"])
    def editor_puente_paso():
        """Body: {estado: listo|fallo, hasta, url, nota}. Cómo ha acabado de subirlo a las apps."""
        if mesa is None:
            abort(404, "Aquí no hay base de datos.")
        if not github.es_nuestro(request.headers.get("Authorization") or ""):
            app.extensions["solo_admin"]()
        b = request.get_json(silent=True) or {}
        if b.get("estado") not in ("listo", "fallo") or not isinstance(b.get("hasta"), int):
            abort(400, "¿Cómo ha ido?")
        # Si ha fallado antes de saber hasta dónde llegaba, es lo que hubiera de camino.
        mesa.marcar(b["hasta"] or mesa.hasta(), b["estado"], url=url_de(b), nota=str(b.get("nota") or "")[:300])
        return jsonify({"ok": True})

    @app.route("/api/editor/historia", methods=["POST"])
    def editor_historia():
        """El historial de git, una vez, al estrenar la base de datos."""
        if not base.hay():
            abort(404, "Aquí no hay base de datos.")
        app.extensions["solo_admin"]()
        try:
            return jsonify({"metidos": cantoral.meter_historia((request.get_json(silent=True) or {}).get("commits") or [])})
        except ValueError as e:
            abort(409, str(e))

    # ─────────── Playlists de la app ─────────── #

    @app.route("/api/editor/playlist/<codigo>")
    def editor_playlist(codigo: str):
        """La playlist tal cual la guardó la app: el editor la convierte en repertorio."""
        coros = app.extensions.get("coros")
        if coros is not None and re.fullmatch(r"\d{4}", codigo):
            suya = coros.lista(codigo)
            return jsonify({"playlist": suya}) if suya else abort(404, "No hay ninguna playlist con ese código. Puede que ya haya caducado.")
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
        version = request.args.get("version")
        if not version:
            return jsonify({"versiones": cantoral.historial(ruta)})
        en = request.args.get("en") or ruta
        valida_ruta(repo, en)
        texto = cantoral.version(en, version)
        if texto is None:
            abort(404, "Esa versión no está")
        return jsonify({"texto": texto})
