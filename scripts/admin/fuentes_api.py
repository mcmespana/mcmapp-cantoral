#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""De dónde se traen villancicos: el Word al día y las páginas de 2008 leídas con IA.

  GET  /api/editor/lecturas        lo que ha leído la IA y lo que está leyendo
  POST /api/editor/lecturas        {paginas: [{pagina, titulos}]}: las lee y lo apunta
  POST /api/editor/lecturas/quita  {claves}: para volver a leerlas
  POST /api/editor/word            {url}: el Word de villancicos, en la nube

Acaba aunque se cierre el navegador: lo leído queda apuntado y sale al volver. En
el NAS lee un hilo, página a página. En la nube no hay dónde dejarlo corriendo,
así que el navegador manda una petición por página, y cada una llega al final.
"""
from __future__ import annotations

import base64
import hashlib
import json
import threading
import time
from pathlib import Path

from flask import abort, jsonify, request

import base
import villancicos_api as va
import villancicos_docx as vd

# Lo que puede durar una petición en Vercel (vercel.json), y un poco más.
CORTE = 330
# Un lote entero, en el NAS: si pasa de aquí es que se ha reiniciado a medias.
CORTE_ESPERA = 2 * 3600

_lecturas = base.Documento("lecturas", lambda: base.temporal("lecturas.json"))
# El Word va aparte de su marca: pesa, y solo hay que bajarlo si ha cambiado.
_marca = base.Documento("word", lambda: base.temporal("word.json"))
_word = base.Documento("word-datos", lambda: base.temporal("word-datos.json"))


def _del_repo() -> str:
    """Qué Word hay en el repositorio: si allí cambia, manda ese."""
    p = next(iter(sorted(vd.VILLANCICOS_DIR.glob(vd.DOCX_GLOB))), None)
    return hashlib.md5(p.read_bytes()).hexdigest() if p else ""


def trae_word() -> None:
    """Deja en la carpeta temporal el último Word que se haya bajado, si lo hay."""
    m = _marca.leer()
    if not m or m.get("sobre") != _del_repo():
        vd.NUEVO = None
        return
    p = base.temporal(f"villancicos-{m['huella']}.docx")
    if not p.exists():
        datos = base64.b64decode(_word.leer().get("docx") or "")
        if hashlib.md5(datos).hexdigest() != m["huella"]:
            return  # lo están cambiando ahora mismo: la próxima vez
        tmp = p.with_suffix(".tmp")
        tmp.write_bytes(datos)
        tmp.replace(p)
    vd.NUEVO = p


def register(app, srv) -> None:

    @app.route("/api/editor/word", methods=["POST"])
    def editor_word():
        if not base.hay():
            abort(404, "Aquí el Word se guarda en el repositorio.")
        datos = va.baja_google_doc(str((request.get_json(silent=True) or {}).get("url") or ""))
        nueva = hashlib.md5(datos).hexdigest()
        if nueva in (_del_repo(), _marca.leer().get("huella")):
            return jsonify({"unchanged": True})
        p = base.temporal(f"villancicos-{nueva}.docx")
        p.write_bytes(datos)
        try:
            n = len(vd.split_songs(vd.read_paragraphs(p)))
        except Exception as e:  # noqa: BLE001 — cualquier .docx raro
            n = 0
            print(f"   (Word que no se entiende: {type(e).__name__})")
        if not n:
            p.unlink(missing_ok=True)
            abort(400, "En ese documento no encuentro ningún villancico. ¿Es el enlace bueno?")
        with _word.cambiar() as d:
            d["docx"] = base64.b64encode(datos).decode()
        with _marca.cambiar() as d:
            d.update(huella=nueva, sobre=_del_repo())
        return jsonify({"songs": n})

    # ─────────── El cantoral de 2008, leído con IA ─────────── #

    def lecturas() -> dict:
        ahora = time.time()
        topes = {"leyendo": CORTE, "espera": CORTE_ESPERA}
        return {k: {**v, "estado": "fallo", "nota": "Se cortó a medias. Prueba otra vez."}
                if ahora - v["cuando"] > topes.get(v["estado"], float("inf")) else v
                for k, v in _lecturas.leer().items()}

    def apunta(pagina: int, que: dict) -> None:
        with _lecturas.cambiar() as d:
            for t, x in que.items():
                d[f"{pagina}|{t}"] = {**x, "cuando": time.time()}

    def lee(pagina: int, titulos: list) -> None:
        import song_import as si
        apunta(pagina, {t: {"estado": "leyendo"} for t in titulos})
        try:
            salen = [{"estado": "fallo", "nota": x["error"]} if "error" in x else
                     {"estado": "lista", "cho": si.import_text(x["song"]["text"]).cho, "dudas": x["song"].get("doubts") or []}
                     for x in va.read_page(srv, pagina, titulos, app.extensions["pagina_2008"])]
        except Exception as e:  # noqa: BLE001 — que no se quede «leyendo»
            print(f"   (lectura de la página {pagina}: {type(e).__name__}: {e})")
            salen = [{"estado": "fallo", "nota": "No la he podido leer. Prueba otra vez."}] * len(titulos)
        apunta(pagina, dict(zip(titulos, salen)))

    def del_indice(pagina, titulos) -> list:
        p: Path = vd.VILLANCICOS_DIR / "cantoral-2008.json"
        hojas = json.loads(p.read_text(encoding="utf-8"))["pages"] if p.exists() else []
        hay = {s["title"] for h in hojas if h["page"] == pagina for s in h["songs"]}
        if not isinstance(titulos, list) or not titulos or not all(t in hay for t in titulos):
            abort(400, "Esas canciones no están en esa página.")
        return list(dict.fromkeys(titulos))

    @app.route("/api/editor/lecturas")
    def editor_lecturas():
        return jsonify({"lecturas": lecturas()})

    @app.route("/api/editor/lecturas", methods=["POST"])
    def leer_paginas():
        import ai_review
        if not ai_review.is_configured():
            abort(503, ai_review.not_configured_message())
        paginas = (request.get_json(silent=True) or {}).get("paginas")
        if not isinstance(paginas, list) or not paginas or not all(isinstance(p, dict) for p in paginas):
            abort(400, "¿Qué páginas?")
        pedidas = [(p.get("pagina"), del_indice(p.get("pagina"), p.get("titulos"))) for p in paginas]
        van = []
        with _lecturas.cambiar() as d:
            # Las que ya se están leyendo, o ya están, no se pagan dos veces.
            hay = lecturas()
            for n, titulos in pedidas:
                faltan = [t for t in titulos if hay.get(f"{n}|{t}", {}).get("estado") in (None, "fallo")]
                if faltan:
                    van.append((n, faltan))
                    d.update({f"{n}|{t}": {"estado": "espera", "cuando": time.time()} for t in faltan})

        def todas():
            for n, titulos in van:
                lee(n, titulos)
        if srv.editor_api.en_la_nube():
            todas()
        elif van:
            threading.Thread(target=todas, daemon=True).start()
        return jsonify({"lecturas": lecturas()})

    @app.route("/api/editor/lecturas/quita", methods=["POST"])
    def quitar_lecturas():
        claves = (request.get_json(silent=True) or {}).get("claves")
        with _lecturas.cambiar() as d:
            for k in claves if isinstance(claves, list) else []:
                d.pop(str(k), None)
        return jsonify({"lecturas": lecturas()})
