#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de buscar la grabación (grabaciones.py), con LRCLIB y YouTube de juguete.

Corre con:  python scripts/admin/test_grabaciones.py   (también vale con pytest)
"""
import io
import json
import sys
import tempfile
import time
import urllib.error
import urllib.parse
from contextlib import contextmanager
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from flask import Flask, abort, jsonify  # noqa: E402

import grabaciones  # noqa: E402

LETRA = "Caminamos juntos hacia la mañana nueva que nos espera cantando con el corazón abierto y las manos llenas de pan"
OTRA = "Nada tiene que ver esta letra con la de arriba, porque habla de barcos y de peces en el mar profundo"
CLAVE = "AIza" + "x" * 35


def pista(artista="Los Caminantes", letra=LETRA, segundos=180.4, titulo="Caminamos juntos"):
    return {"trackName": titulo, "artistName": artista, "duration": segundos, "plainLyrics": letra}


def video(n, titulo, canal, iso="PT3M1S"):
    return {"id": f"video{n:06d}", "titulo": titulo, "canal": canal, "iso": iso}


class Red:
    """Hace de LRCLIB y de YouTube. `gastado` = ya no quedan búsquedas."""

    def __init__(self, pistas=(), videos=(), gastado=False, buena=CLAVE):
        self.pistas, self.videos, self.gastado, self.buena, self.pedido = list(pistas), list(videos), gastado, buena, []

    def __call__(self, req, timeout=0):
        u = urllib.parse.urlsplit(req.full_url)
        q = dict(urllib.parse.parse_qsl(u.query))
        self.pedido.append((u.netloc + u.path, q))
        assert self.buena not in req.full_url  # la clave no va nunca en la dirección
        if u.netloc == "lrclib.net":
            r = self.pistas
        else:
            if req.get_header("X-goog-api-key") != self.buena:
                self.falla(400, {"message": "API key not valid. Please pass a valid API key.", "errors": [{"reason": "badRequest"}]})
            if u.path.endswith("/search"):
                if self.gastado:
                    self.falla(403, {"errors": [{"reason": "quotaExceeded"}]})
                r = {"items": [{"id": {"videoId": v["id"]}, "snippet": {"title": v["titulo"], "channelTitle": v["canal"]}} for v in self.videos]}
            else:
                r = {"items": [{"id": v["id"], "contentDetails": {"duration": v["iso"]}} for v in self.videos]}
        return io.BytesIO(json.dumps(r).encode())

    @staticmethod
    def falla(code, error):
        raise urllib.error.HTTPError("https://x", code, "no", {}, io.BytesIO(json.dumps({"error": error}).encode()))  # type: ignore[arg-type]


@contextmanager
def web(red, admin=True):
    antes = (grabaciones.ARCHIVO, grabaciones.urllib.request.urlopen)
    with tempfile.TemporaryDirectory() as t:
        grabaciones.ARCHIVO = Path(t) / "g.json"
        grabaciones._agotada_hasta = 0.0
        grabaciones.urllib.request.urlopen = red
        app = Flask("x")
        app.register_error_handler(400, lambda e: (jsonify({"error": e.description}), 400))
        grabaciones.register(app, lambda: None if admin else abort(403))
        try:
            yield app.test_client()
        finally:
            grabaciones.ARCHIVO, grabaciones.urllib.request.urlopen = antes


def pide(c, **mas):
    return c.post("/api/grabaciones/buscar", json={"slug": "caminamos", "titulo": "Caminamos juntos (entrada)", "autor": "", "letra": LETRA, **mas})


def test_parecido():
    assert grabaciones.parecido(LETRA, LETRA.upper().replace(" ", "\n")) == 1
    assert grabaciones.parecido(LETRA, OTRA) == 0
    assert grabaciones.parecido(LETRA + " " + OTRA, LETRA) == 1  # la grabación se salta una estrofa
    assert grabaciones.parecido("muy corta", "muy corta") == 0


def test_sin_clave_dice_de_quien_es():
    red = Red([pista(), pista("Otros", OTRA), pista("los caminantes", LETRA, 175)])
    with web(red) as c:
        r = pide(c).json
        assert r["letras"] == [{"artista": "Los Caminantes", "titulo": "Caminamos juntos", "segundos": 180, "parecido": 1.0}]
        assert r["videos"] == []
        assert all(d == "lrclib.net/api/search" for d, _ in red.pedido)
        assert c.get("/api/grabaciones").json == {"clave": False, "agotada": False, "halladas": {}, "no": {}}


def test_con_clave_ordena_y_sabe_cual_es_seguro():
    red = Red([pista()], [
        video(1, "Caminamos juntos - TUTORIAL de guitarra", "Los Caminantes"),
        video(2, "Otra cosa &amp; más", "Quien sea"),
        video(3, "Caminamos juntos", "Coro de San Blas", "PT4M40S"),
        video(4, "Los Caminantes - Caminamos juntos", "Los Caminantes - Topic", "PT3M3S"),
        video(5, "Caminamos juntos, el disco entero", "Los Caminantes", "PT1H2M"),
    ])
    with web(red) as c:
        assert c.put("/api/grabaciones/clave", json={"clave": f" {CLAVE}\n"}).json == {"clave": True}
        r = pide(c).json
        assert [v["id"][-1] for v in r["videos"]] == ["4", "3", "1"]
        assert [v.get("segura", False) for v in r["videos"]] == [True, False, False]
        assert r["videos"][0]["segundos"] == 183
        assert dict(red.pedido)["www.googleapis.com/youtube/v3/search"]["q"] == "Caminamos juntos Los Caminantes"
        # Queda guardado, y la clave no sale nunca.
        g = c.get("/api/grabaciones")
        assert g.json["halladas"]["caminamos"]["videos"] == r["videos"]
        assert CLAVE not in g.text and CLAVE not in json.dumps(r)


def test_lo_de_youtube_caduca():
    with web(Red([pista()], [video(4, "Caminamos juntos", "Los Caminantes")])) as c:
        c.put("/api/grabaciones/clave", json={"clave": CLAVE})
        pide(c)
        with grabaciones._doc.cambiar() as d:
            d["halladas"]["caminamos"]["cuando"] = time.time() - 31 * 86400
        assert c.get("/api/grabaciones").json["halladas"] == {}
        pide(c, slug="otra")
        assert list(grabaciones._doc.leer()["halladas"]) == ["otra"]


def test_sin_busquedas_sigue_con_la_letra():
    red = Red([pista()], [video(4, "Caminamos juntos", "Los Caminantes")])
    with web(red) as c:
        c.put("/api/grabaciones/clave", json={"clave": CLAVE})
        red.gastado = True
        r = pide(c).json
        assert r["agotada"] and r["videos"] == [] and r["letras"][0]["artista"] == "Los Caminantes"
        assert c.get("/api/grabaciones").json["halladas"] == {}  # no se da por buscada
        antes = len(red.pedido)
        pide(c)
        assert all(d.startswith("lrclib") for d, _ in red.pedido[antes:])


def test_la_clave():
    with web(Red()) as c:
        assert "clave de Google" in c.put("/api/grabaciones/clave", json={"clave": "hola"}).json["error"]
        r = c.put("/api/grabaciones/clave", json={"clave": CLAVE[:-1] + "y"})
        assert r.status_code == 400 and "no reconoce" in r.json["error"]
        assert not c.get("/api/grabaciones").json["clave"]
        c.put("/api/grabaciones/clave", json={"clave": CLAVE})
        assert c.put("/api/grabaciones/clave", json={"clave": ""}).json == {"clave": False}
    with web(Red(), admin=False) as c:
        assert c.put("/api/grabaciones/clave", json={"clave": CLAVE}).status_code == 403


def test_no_es():
    with web(Red()) as c:
        for v in ("video000001", "video000002", "video000001"):
            assert c.post("/api/grabaciones/no", json={"slug": "caminamos", "id": v}).status_code == 200
        assert c.get("/api/grabaciones").json["no"] == {"caminamos": ["video000001", "video000002"]}
        c.post("/api/grabaciones/no", json={"slug": "caminamos", "id": "video000001", "si": True})
        assert c.get("/api/grabaciones").json["no"] == {"caminamos": ["video000002"]}
        assert c.post("/api/grabaciones/no", json={"slug": "caminamos", "id": "<script>"}).status_code == 400


def test_sin_red():
    def nada(req, timeout=0):
        raise urllib.error.URLError("sin red")
    with web(nada) as c:
        assert pide(c).json == {"letras": [], "videos": [], "agotada": False}


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_") and callable(f):
            f()
            print("ok", k)
