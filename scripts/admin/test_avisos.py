#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Los avisos de las apps en el Buzón, por la web y por Firebase. Necesitan lo mismo que `test_coros.py`."""
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import server  # noqa: E402
from test_base import URL  # noqa: E402
from test_coros import fb  # noqa: E402, F401 — `fb` es una fixture

pytestmark = pytest.mark.skipif(not URL, reason="sin PRUEBA_DATABASE_URL")
ID, OTRO = "-P8Lss9w965FFB5o4yTQ", "-P8kew-lRYqtax1cJFGH"
FALLO = {"description": "Falta un acorde", "songTitle": "Dime, Niño", "songFilename": "15.dime.cho", "status": "pending", "timestamp": 5, "userName": "Ana"}
PIDE = {"title": "Una nueva", "author": "Alguien", "content": "{title: Una nueva}", "status": "pendiente", "timestamp": 6}


@pytest.fixture
def web(base_limpia, fb, monkeypatch):  # noqa: F811
    monkeypatch.setenv("FIREBASE_URL", fb.url)
    monkeypatch.setattr(server, "PETICIONES_FILE", server.REPO_DIR / "peticiones" / "no-existe.json")
    monkeypatch.setitem(server.app.extensions, "solo_admin", lambda: None)
    return server.app.test_client()


def manda(web, ruta, datos):
    return web.post("/api/avisos", json={"ruta": ruta, "datos": datos})


def buzon():
    with server.app.test_request_context("/"):
        return server._load_peticiones_file()


def mirar():
    """Abrir el Buzón: trae también lo que dejan en Firebase las apps de antes."""
    with server.app.test_request_context("/", method="POST"):
        return server.api_peticiones_refresh().json


def test_llega_al_buzon_sin_entrar_y_queda_copia(web, fb):  # noqa: F811
    r = manda(web, f"fallitos/catZotros/Dime Niño/{ID}", FALLO)
    assert r.json == {"ok": True, "copia": True}
    manda(web, f"solicitudes/{OTRO}", PIDE)
    b = buzon()
    (k, f), = b["fallitos"].items()
    assert k == f"catZotros/Dime Niño/{ID}" and f["description"] == FALLO["description"] and f["categoryName"] == "Zotros" and f["_inFirebase"]
    assert b["solicitudes"][OTRO]["title"] == "Una nueva"
    assert fb.lee(f"songs/fallitos/catZotros/Dime Niño/{ID}") == FALLO and fb.lee(f"songs/solicitudes/{OTRO}") == PIDE


def test_el_mismo_por_los_dos_caminos_es_uno(web, fb):  # noqa: F811
    # La web lo guarda, la app no se entera y lo deja en Firebase.
    manda(web, f"solicitudes/{ID}", PIDE)
    fb.pon(f"songs/solicitudes/{ID}", PIDE)
    manda(web, f"solicitudes/{ID}", PIDE)
    fb.pon(f"songs/solicitudes/{OTRO}", {**PIDE, "title": "De una app de antes"})
    r = mirar()
    assert r["new_solicitudes"] == 1 and sorted(x["_id"] for x in r["solicitudes"]) == sorted([ID, OTRO])


def test_sin_firebase_se_guarda_igual_y_no_se_pierde_al_mirar(web, fb):  # noqa: F811
    fb.caido = True
    assert manda(web, f"solicitudes/{ID}", PIDE).json["ok"]
    fb.caido = False
    assert [x["_id"] for x in mirar()["solicitudes"]] == [ID]
    with server.app.test_request_context("/", method="POST", json={"tipo": "solicitudes", "id": ID, "hecho": True}):
        assert server.api_peticiones_estado().json["counts"]["solicitudes_pendientes"] == 0
    assert fb.lee("songs/solicitudes") is None


def test_lo_que_avisa_sola_la_app_tambien_se_ve(web, fb):  # noqa: F811
    roto = {"filename": "3.a.cho", "title": "A", "message": "Unexpected end", "line": 12, "status": "syntax-error", "timestamp": 9}
    manda(web, f"fallitos/{ID}", roto)
    fb.pon(f"songs/fallitos/{OTRO}", roto)
    f = mirar()["fallitos"]
    assert len(f) == 2 and {x["songFilename"] for x in f} == {"3.a.cho"} and "línea 12" in f[0]["description"]


@pytest.mark.parametrize("ruta,datos", [
    (f"data/{ID}", PIDE), ("solicitudes/hola", PIDE), (f"fallitos/a/{ID}", FALLO), (f"fallitos/a.b/c/{ID}", FALLO), (f"solicitudes/{ID}", "x"),
    (f"solicitudes/{ID}", {}), (f"fallitos//x/{ID}", FALLO), (None, PIDE), (f"solicitudes/{ID}", {"a/b": 1})])
def test_lo_que_no_se_entiende(web, fb, ruta, datos):  # noqa: F811
    assert manda(web, ruta, datos).status_code == 400 and buzon()["solicitudes"] == {} and fb.datos is None


def test_demasiado_largo(web):
    assert manda(web, f"solicitudes/{ID}", {**PIDE, "content": "x" * 70_000}).status_code == 413
