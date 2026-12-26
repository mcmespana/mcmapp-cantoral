#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Los ajustes de MCM Cantoral (`app_cantoral.py`). Necesitan lo mismo que `test_coros.py`."""
import hashlib
import sys
from pathlib import Path

import pytest
from flask import Flask, abort, g, jsonify
from werkzeug.exceptions import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import app_cantoral as ac  # noqa: E402
import base  # noqa: E402
import catalogo as cat  # noqa: E402
import coros as cr  # noqa: E402
from test_base import URL  # noqa: E402
from test_coros import AHORA, fb  # noqa: E402, F401 — `fb` es una fixture

R = ac.RAIZ
con_base = pytest.mark.skipif(not URL, reason="sin PRUEBA_DATABASE_URL")
EVENTO = {"title": "Villancicos Solidarios 2026", "eventId": "villancicos-solidarios", "year": 2026, "date": "2026-12-19", "liveKey": "vs-26",
          "liveTransport": "cloud", "packs": ["tarde-1", "tarde-2"], "choir": {"id": "coro-uno-a1b2", "name": "Coro Uno"}}


def era(**mas):
    """Como lo dejaba el panel, con cosas que esta pantalla no conoce."""
    return {"updatedAt": AHORA, "data": {"mode": "navidad", "from": "2026-12-01", "to": "2026-12-26", "featuredCategory": "navidad", "minAppVersion": "1.0.0",
                                         "livePresets": ["¡Más fuerte!"], "event": {**EVENTO, "leadPinHash": ac.huella_de_dirigir("vs-26", "1234"), "otra": 1}, **mas}}


def forma(**mas):
    return {"enabled": True, "from": "2026-12-01", "to": "2026-12-26", "featuredCategory": "navidad", "event": {**EVENTO}, **mas}


class CacheFalsa:
    def __init__(self):
        self.d = {}

    def lee(self, k):
        return self.d.get(k)

    def pon(self, k, v, dura):
        self.d[k] = v


class CantoralFalso:
    def foto(self):
        return "7"

    def estado(self):
        return "7", {"songs/indice.json": "{}"}

    def cuando(self, foto):
        return AHORA


@pytest.fixture
def ed(base_limpia, fb, monkeypatch):  # noqa: F811
    monkeypatch.setenv("FIREBASE_URL", fb.url)
    monkeypatch.setattr(cat, "monta", lambda archivos, foto, cuando: {"indice": {"v": 1, "foto": foto}, "trozos": {}})
    app = Flask(__name__)
    rol = {"es": "admin"}

    @app.before_request
    def quien():
        g.yo = {"id": "u1", "usuario": "ana", "nombre": "Ana", "rol": rol["es"]}

    @app.errorhandler(HTTPException)
    def error(e):
        return jsonify({"error": e.description}), e.code

    class Srv:
        _load_env_once = staticmethod(lambda: None)
    catalogo = cat.register(app, CantoralFalso())
    catalogo.cache = CacheFalsa()
    ac.register(app, cr.register(app, Srv), catalogo, lambda: None if g.yo["rol"] == "admin" else abort(403))
    c = app.test_client()
    c.rol, c.catalogo = rol, catalogo
    return c


def test_las_huellas_son_las_de_la_app():
    # Los mismos valores que comprueban la app (`contentHash`) y su función (`hashCode`).
    assert ac.huella_de_dirigir("villancicos-2026", "1234") == "1exekay"
    assert ac.huella_corta("") == "ztntfp"
    assert ac.huella_de_clave("  Coro2026 ") == hashlib.sha256(b"coro2026").hexdigest()


@con_base
def test_lo_que_puso_el_panel_se_ve_y_lo_que_se_cambia_llega_a_firebase(ed, fb):  # noqa: F811
    fb.pon(cr.CONFIG, era())
    j = ed.get(R).json
    assert j["ajustes"] == era() and j["claves"] == []
    j = ed.put(f"{R}/navidad", json={"era": AHORA, "navidad": forma(enabled=False, to="", event={**EVENTO, "title": " Villancicos  2026 ", "packs": []})}).json
    x = fb.lee(cr.CONFIG)
    assert x == j["ajustes"] and x["updatedAt"] > AHORA
    d = x["data"]
    assert d["mode"] == "normal" and "to" not in d and d["event"]["title"] == "Villancicos 2026" and "packs" not in d["event"]
    # Lo que esta pantalla no conoce, y el código para dirigir, siguen.
    assert d["minAppVersion"] == "1.0.0" and d["livePresets"] == ["¡Más fuerte!"] and d["event"]["otra"] == 1
    assert d["event"]["leadPinHash"] == ac.huella_de_dirigir("vs-26", "1234")
    # Y queda quién ha sido.
    with base.tx() as c:
        assert c.execute("select origen, quien from coros_versiones where ruta = %s order by id", (cr.CONFIG,)).fetchall() == [("firebase", ""), ("editor", "Ana")]


@con_base
def test_el_codigo_para_dirigir(ed, fb):  # noqa: F811
    fb.pon(cr.CONFIG, era())

    def pon(codigo=None, **mas):
        antes = ed.get(R).json["ajustes"]["updatedAt"]
        r = ed.put(f"{R}/navidad", json={"era": antes, "navidad": forma(event={**EVENTO, **mas}), **({} if codigo is None else {"codigo": codigo})})
        return r.json["ajustes"]["data"]["event"].get("leadPinHash") if r.status_code == 200 else r.status_code
    assert pon("4321") == ac.huella_de_dirigir("vs-26", "4321") == fb.lee(f"{cr.CONFIG}/data/event/leadPinHash")
    assert pon(liveKey="vs-27") is None  # con otra clave, el de antes ya no vale
    assert pon("55", liveKey="vs-27") == 400 and pon("5555", liveKey="") == 400
    assert pon("5555", liveKey="vs-27") == ac.huella_de_dirigir("vs-27", "5555") and pon("", liveKey="vs-27") is None


@con_base
def test_sin_evento_y_revision_de_tiendas(ed, fb):  # noqa: F811
    fb.pon(cr.CONFIG, era())
    x = ed.get(R).json["ajustes"]
    x = ed.put(f"{R}/revision", json={"era": x["updatedAt"], "encendida": True}).json["ajustes"]
    assert x["data"]["review"]["enabled"] is True and x["data"]["review"]["tag"] == "consolacion" and x["data"]["event"]["title"]
    x = ed.put(f"{R}/navidad", json={"era": x["updatedAt"], "navidad": forma(event=None)}).json["ajustes"]
    assert "event" not in x["data"] and x["data"]["review"]["enabled"] is True
    x = ed.put(f"{R}/revision", json={"era": x["updatedAt"], "encendida": False}).json["ajustes"]
    assert "review" not in x["data"] and fb.lee(cr.CONFIG) == x


@con_base
@pytest.mark.parametrize("mal", [
    {"from": "2026-13-01"}, {"from": "2026-12-20", "to": "2026-12-01"}, {"event": {}}, {"event": {**EVENTO, "packs": ["../x"]}},
    {"event": {**EVENTO, "liveKey": "a/b"}}, {"event": {**EVENTO, "year": None}}, {"event": {**EVENTO, "date": "ayer"}}, {"event": "x"}])
def test_lo_que_no_vale_no_se_guarda(ed, fb, mal):  # noqa: F811
    fb.pon(cr.CONFIG, era())
    r = ed.put(f"{R}/navidad", json={"era": AHORA, "navidad": forma(**mal)})
    assert r.status_code == 400 and r.json["error"] and fb.lee(cr.CONFIG) == era()


@con_base
def test_si_los_cambia_otro_mientras_tanto_no_se_pisan(ed, fb):  # noqa: F811
    fb.pon(cr.CONFIG, era())
    ed.get(R)
    del_panel = {**era(mode="normal"), "updatedAt": AHORA + 5}
    fb.pon(cr.CONFIG, del_panel)
    r = ed.put(f"{R}/navidad", json={"era": AHORA, "navidad": forma()})
    assert r.status_code == 409 and r.json["ajustes"] == del_panel and fb.lee(cr.CONFIG) == del_panel


@con_base
def test_si_en_firebase_desaparecen_se_vuelven_a_poner(ed, fb):  # noqa: F811
    fb.pon(cr.CONFIG, era())
    ed.get(R)
    fb.pon(cr.CONFIG, None)
    assert ed.get(R).json["ajustes"] == era() and fb.lee(cr.CONFIG) == era()


@con_base
def test_sin_firebase(ed, fb):  # noqa: F811
    fb.pon(cr.CONFIG, era())
    fb.caido = True
    assert ed.get(R).status_code == 503  # no se sabe nada: no es lo mismo que no tener ajustes
    fb.caido = False
    ed.application.extensions["coros"].docs._descansa = 0
    ed.get(R)
    fb.caido = True
    x = ed.put(f"{R}/revision", json={"era": AHORA, "encendida": True})
    assert x.status_code == 200 and "review" not in fb.lee(cr.CONFIG)["data"] and ed.get(R).json["claves"] is None
    fb.caido = False
    ed.application.extensions["coros"].docs._descansa = 0
    ed.get("/api/coros")
    assert fb.lee(cr.CONFIG) == x.json["ajustes"]


@con_base
def test_las_apps_los_leen_del_indice(ed, fb):  # noqa: F811
    borrados = []
    ed.catalogo._borra = lambda: borrados.append(1) or True
    assert "cantoralConfig" not in ed.get("/api/catalogo").json
    fb.pon(cr.CONFIG, era())
    ed.get(R)
    assert ed.get("/api/catalogo").json["cantoralConfig"] == era() and len(borrados) == 2
    ed.get(R)
    assert len(borrados) == 2  # si no cambia nada, la red se queda con el suyo
    x = ed.put(f"{R}/revision", json={"era": AHORA, "encendida": True}).json["ajustes"]
    assert ed.get("/api/catalogo").json["cantoralConfig"] == x and len(borrados) == 3
    # Lo del panel, sin que nadie abra los ajustes, entra en el repaso diario.
    fb.pon(cr.CONFIG, {**era(), "updatedAt": x["updatedAt"] + 1})
    ed.application.extensions["coros"].barrido()
    assert ed.get("/api/catalogo").json["cantoralConfig"]["updatedAt"] == x["updatedAt"] + 1
    # Y con la caché vacía, de la base de datos.
    ed.catalogo.cache.d.clear()
    assert ed.get("/api/catalogo").json["cantoralConfig"]["updatedAt"] == x["updatedAt"] + 1
    ed.catalogo.cache.d.clear()
    ed.catalogo.ajustes = lambda: 1 / 0
    r = ed.get("/api/catalogo")
    assert r.status_code == 200 and "cantoralConfig" not in r.json


@con_base
def test_contrasenas(ed, fb):  # noqa: F811
    fb.pon("_config/cantoral/adminCodes/viejo", {"label": "Los de antes", "createdAt": AHORA})
    r = ed.post(f"{R}/claves", json={"nombre": " Coro de Castellón ", "clave": " Estrella ", "caduca": AHORA * 2})
    c = next(x for x in r.json["claves"] if x["id"] == "coro-de-castellon")
    assert c["nombre"] == "Coro de Castellón" and c["quien"] == "Ana" and c["caduca"] == AHORA * 2 and "estrella" not in r.text.lower()
    assert fb.lee("_config/cantoral/adminCodeHashes/coro-de-castellon") == hashlib.sha256(b"estrella").hexdigest()
    r = ed.post(f"{R}/claves", json={"nombre": "Coro de Castellon", "clave": "otra1", "caduca": None})
    assert {x["id"] for x in r.json["claves"]} == {"viejo", "coro-de-castellon", "coro-de-castellon-2"}
    antes = fb.lee("_config/cantoral/adminCodeHashes/coro-de-castellon")
    ed.put(f"{R}/claves/coro-de-castellon", json={"caduca": None})
    assert "expiresAt" not in fb.lee("_config/cantoral/adminCodes/coro-de-castellon") and fb.lee("_config/cantoral/adminCodeHashes/coro-de-castellon") == antes
    ed.put(f"{R}/claves/coro-de-castellon", json={"clave": "nueva"})
    assert fb.lee("_config/cantoral/adminCodeHashes/coro-de-castellon") == hashlib.sha256(b"nueva").hexdigest()
    assert [x["id"] for x in ed.delete(f"{R}/claves/coro-de-castellon").json["claves"]] == ["coro-de-castellon-2", "viejo"]
    assert fb.lee("_config/cantoral/adminCodeHashes/coro-de-castellon") is None
    for mal, codigo in (({"nombre": "", "clave": "abcd"}, 400), ({"nombre": "x", "clave": "abc"}, 400), ({"nombre": "x", "clave": "abcd", "caduca": 5}, 400)):
        assert ed.post(f"{R}/claves", json=mal).status_code == codigo
    assert ed.delete(f"{R}/claves/nadie").status_code == 404
    fb.caido = True
    assert ed.post(f"{R}/claves", json={"nombre": "x", "clave": "abcd"}).status_code == 502
    fb.caido = False
    fb.cerradas = {f"{ac.CLAVES}/adminCodes"}
    r = ed.post(f"{R}/claves", json={"nombre": "x", "clave": "abcd"})
    assert r.status_code == 502 and "permiso" in r.get_json()["error"]


@con_base
def test_solo_quien_administra(ed, fb):  # noqa: F811
    ed.rol["es"] = "editor"
    for metodo, ruta in (("get", ""), ("put", "/navidad"), ("put", "/revision"), ("post", "/claves"), ("put", "/claves/x"), ("delete", "/claves/x")):
        assert getattr(ed, metodo)(R + ruta, json={}).status_code == 403
