#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""La sección Coros del editor (`coros_editor.py`). Necesitan lo mismo que `test_coros.py`."""
import sys
from pathlib import Path

import pytest
from flask import Flask, g, jsonify
from werkzeug.exceptions import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent))

import base  # noqa: E402
import coros as cr  # noqa: E402
import coros_editor  # noqa: E402
from test_base import URL  # noqa: E402
from test_coros import AHORA, CORO, DIA, OTRO, canciones, fb, iguales, lista, vieja  # noqa: E402, F401 — `fb` y `vieja` son fixtures

pytestmark = pytest.mark.skipif(not URL, reason="sin PRUEBA_DATABASE_URL")
R = "/api/editor/coros"


@pytest.fixture
def ed(base_limpia, fb, monkeypatch):  # noqa: F811
    monkeypatch.setenv("FIREBASE_URL", fb.url)
    app = Flask(__name__)

    @app.before_request
    def quien():
        g.yo = {"id": "u1", "usuario": "ana", "nombre": "Ana", "rol": "editor"}

    @app.errorhandler(HTTPException)
    def error(e):
        return jsonify({"error": e.description}), e.code

    class Srv:
        _load_env_once = staticmethod(lambda: None)
    coros_editor.register(app, cr.register(app, Srv))
    return app.test_client()


def nueva(*songs, **mas):
    return {"v": 3, "name": "Domingo", "songs": [{"filename": s, "transpose": 0, "order": i, "addedAt": i} for i, s in enumerate(songs)], **mas}


def test_mirar_trae_todo_y_dice_lo_que_falta_por_copiar(ed, fb, vieja):  # noqa: F811
    j = ed.get(R).json
    assert j["coros"][CORO]["name"] == "Coro Uno" and list(j["coros"][CORO]["log"]) == ["20261226-1234"]
    assert canciones(j["listas"]["1234"]) == ["01.a.cho"] and j["copia"] is True and j["sinCopiar"] == 0
    fb.caido = True
    ed.put(f"{R}/{CORO}", json={"nombre": "Coro Uno y Medio"})
    assert ed.get(R).json["sinCopiar"] == 1


def test_coro_nuevo_con_nombre_y_borrarlo(ed, fb, vieja):  # noqa: F811
    ed.get(R)
    r = ed.post(R, json={"nombre": "  Coro   de la Vall "})
    coro = r.json["id"]
    assert r.status_code == 200 and cr.CORO_RX.match(coro) and coro.startswith("coro-de-la-vall-")
    assert fb.lee(f"choirs/{coro}/name") == "Coro de la Vall" and fb.lee(f"choirs/{coro}/createdBy/name") == "Ana"
    assert ed.post(R, json={"nombre": "coro de la váll"}).status_code == 409
    assert ed.post(R, json={"nombre": "ab"}).status_code == 400
    r = ed.put(f"{R}/{coro}", json={"nombre": "Vall d'Uixó"})
    assert r.json["coros"][coro]["name"] == "Vall d'Uixó" and fb.lee(f"choirs/{coro}/nameKey") == "vall-d-uixo"
    assert ed.delete(f"{R}/{coro}").json["coros"] == {coro: None} and fb.lee(f"choirs/{coro}") is None
    assert ed.put(f"{R}/{coro}", json={"nombre": "Otra vez"}).status_code == 404
    iguales(fb)


def test_un_nombre_con_solo_signos_tambien_vale(ed, fb):  # noqa: F811
    coro = ed.post(R, json={"nombre": "♪♪♪"}).json["id"]
    assert cr.CORO_RX.match(coro) and coro.startswith("coro-")


def test_playlist_nueva_en_un_coro(ed, fb, vieja):  # noqa: F811
    ed.get(R)
    domingo = AHORA + 2 * DIA
    r = ed.post(f"{R}/listas", json={"lista": nueva("01.a.cho", "02.b.cho", items=[{"category": "entrada", "filename": "01.a.cho"}]),
                                     "coro": CORO, "fecha": domingo, "dia": "20261228"})
    codigo = r.json["codigo"]
    suya = fb.lee(f"playlistShares/{codigo}")
    assert suya["choirId"] == CORO and suya["choirName"] == "Coro Uno" and suya["by"] == "Ana" and suya["ownerDeviceId"] == "editor"
    assert suya["expiresAt"] == cr.NUNCA and suya["items"] and suya["updatedAt"] < domingo
    e = fb.lee(f"choirs/{CORO}/playlists/{codigo}")
    assert e["updatedAt"] == domingo and e["songCount"] == 2 and e["name"] == "Domingo"
    assert fb.lee(f"choirs/{CORO}/log/20261228-{codigo}") == {"at": domingo, "code": codigo, "songs": ["01.a.cho", "02.b.cho"]}
    assert r.json["coros"][CORO]["playlists"][codigo] == e and canciones(r.json["listas"][codigo]) == ["01.a.cho", "02.b.cho"]
    iguales(fb)


def test_cambiar_lo_de_dentro_no_la_sube_la_primera_ni_cuenta_otra_vez(ed, fb, vieja):  # noqa: F811
    antes = ed.get(R).json["listas"]["1234"]
    r = ed.put(f"{R}/listas/1234", json={"lista": {**antes, "name": "Otra", "apuntes": [{"x": 1}], **{"songs": nueva("09.z.cho", "01.a.cho")["songs"]}},
                                         "era": antes["updatedAt"], "dia": "20261226"})
    assert r.status_code == 200
    suya, e = fb.lee("playlistShares/1234"), fb.lee(f"choirs/{CORO}/playlists/1234")
    assert canciones(suya) == ["09.z.cho", "01.a.cho"] and suya["updatedAt"] > antes["updatedAt"] and suya["apuntes"] == [{"x": 1}]
    assert suya["createdAt"] == antes["createdAt"] and suya["ownerDeviceId"] == "editor"
    # En el coro sigue en su sitio, y es de quien la subió: su móvil no le pide la contraseña.
    assert e == {**e, "updatedAt": antes["updatedAt"], "name": "Otra", "songCount": 2, "ownerDeviceId": "movil"}
    assert fb.lee(f"choirs/{CORO}/log") == {"20261226-1234": {"at": antes["updatedAt"], "code": "1234", "songs": ["09.z.cho", "01.a.cho"]}}
    iguales(fb)


def test_si_la_cambian_desde_la_app_mientras_se_edita_se_dice(ed, fb, vieja):  # noqa: F811
    antes = ed.get(R).json["listas"]["1234"]
    vieja.sube("1234", lista("77.movil.cho", cuando=AHORA + 5000), CORO)
    r = ed.put(f"{R}/listas/1234", json={"lista": {**antes, "songs": nueva("09.z.cho")["songs"]}, "era": antes["updatedAt"]})
    assert r.status_code == 409 and r.json["choque"] and canciones(r.json["lista"]) == ["77.movil.cho"]
    assert canciones(fb.lee("playlistShares/1234")) == ["77.movil.cho"]
    # Y si se quiere poner la de aquí, se dice cuál se ha visto.
    r = ed.put(f"{R}/listas/1234", json={"lista": {**antes, "songs": nueva("09.z.cho")["songs"]}, "era": r.json["lista"]["updatedAt"]})
    assert r.status_code == 200 and canciones(fb.lee("playlistShares/1234")) == ["09.z.cho"]
    assert fb.lee("playlistShares/1234/updatedAt") > AHORA + 5000
    fb.pon("playlistShares/1234", None)
    r = ed.put(f"{R}/listas/1234", json={"lista": antes, "era": antes["updatedAt"]})
    assert r.status_code == 409 and r.json["lista"] is None


def test_la_fecha_ordena_y_mueve_lo_cantado(ed, fb, vieja):  # noqa: F811
    otro = AHORA - 40 * DIA
    r = ed.put(f"{R}/{CORO}/listas/1234", json={"fecha": otro, "dia": "20261116"})
    assert fb.lee(f"choirs/{CORO}/playlists/1234/updatedAt") == otro and list(fb.lee(f"choirs/{CORO}/log")) == ["20261116-1234"]
    # Usarla otra vez no es corregir la fecha: cuenta dos.
    r = ed.put(f"{R}/{CORO}/listas/1234", json={"fecha": AHORA, "dia": "20261226", "otraVez": True})
    assert r.status_code == 200 and set(fb.lee(f"choirs/{CORO}/log")) == {"20261116-1234", "20261226-1234"}
    # A los dos días sigue siendo la misma vez.
    ed.put(f"{R}/{CORO}/listas/1234", json={"fecha": AHORA + 2 * DIA, "dia": "20261228", "otraVez": True})
    assert set(fb.lee(f"choirs/{CORO}/log")) == {"20261116-1234", "20261226-1234"}
    iguales(fb)


def test_una_suelta_entra_en_un_coro(ed, fb, vieja):  # noqa: F811
    vieja.sube("0007", lista("02.suelta.cho"))
    ed.get(R)
    r = ed.put(f"{R}/{CORO}/listas/0007", json={"fecha": AHORA, "dia": "20261226"})
    assert set(r.json["coros"][CORO]["playlists"]) == {"1234", "0007"}
    assert fb.lee("playlistShares/0007/choirId") == CORO and fb.lee("playlistShares/0007/expiresAt") == cr.NUNCA
    assert ed.put(f"{R}/{CORO}/listas/0009", json={"fecha": AHORA}).status_code == 404
    iguales(fb)


def test_quitar_del_coro_borrar_y_recuperar(ed, fb, vieja):  # noqa: F811
    vieja.sube("2222", lista("02.b.cho"), CORO)
    vieja.sube("3333", lista("03.c.cho"), CORO)
    ed.get(R)
    r = ed.post(f"{R}/quitar", json={"codigos": ["2222"], "coro": CORO})
    assert set(r.json["coros"][CORO]["playlists"]) == {"1234", "3333"} and fb.lee("playlistShares/2222/expiresAt") < AHORA + 200 * DIA
    r = ed.post(f"{R}/quitar", json={"codigos": ["3333", "1234"], "borrar": True})
    assert r.json["listas"] == {"1234": None, "3333": None} and set(fb.lee("playlistShares")) == {"2222"}
    assert fb.lee(f"choirs/{CORO}/playlists") is None and len(fb.lee(f"choirs/{CORO}/log")) == 3
    cosas = ed.get(f"{R}/papelera").json["cosas"]
    assert {c["id"] for c in cosas} == {"3333", "1234"} and {c["quien"] for c in cosas} == {"Ana"} and canciones(cosas[0]["datos"])
    r = ed.post(f"{R}/recuperar", json={"codigo": "3333"})
    assert set(r.json["coros"][CORO]["playlists"]) == {"3333"} and canciones(fb.lee("playlistShares/3333")) == ["03.c.cho"]
    assert fb.lee("playlistShares/3333/expiresAt") == cr.NUNCA
    # Recuperar una suelta no la mete en el coro del que se quitó a propósito.
    ed.post(f"{R}/quitar", json={"codigos": ["2222"], "borrar": True})
    ed.post(f"{R}/recuperar", json={"codigo": "2222"})
    assert canciones(fb.lee("playlistShares/2222")) == ["02.b.cho"]
    assert ed.post(f"{R}/quitar", json={"codigos": []}).status_code == 400
    iguales(fb)


def test_recuperar_un_coro_entero_lo_borre_quien_lo_borre(ed, fb, vieja):  # noqa: F811
    vieja.sube("2222", lista("02.b.cho"), CORO)
    vieja.crea(OTRO, "Coro Dos")
    ed.get(R)
    ed.post(f"{R}/quitar", json={"codigos": ["2222"], "coro": CORO})
    for borra in (lambda: ed.delete(f"{R}/{CORO}"), lambda: fb.pon(f"choirs/{CORO}", None)):
        borra()
        assert set(ed.get(R).json["coros"]) == {OTRO}
        assert [c["datos"]["name"] for c in ed.get(f"{R}/papelera").json["cosas"] if c["que"] == "coro"] == ["Coro Uno"]
        r = ed.post(f"{R}/recuperar", json={"coro": CORO})
        assert r.json["coros"][CORO]["name"] == "Coro Uno" and set(r.json["coros"][CORO]["playlists"]) == {"1234"}
        assert set(r.json["coros"][CORO]["log"]) == {"20261226-1234", "20261226-2222"}
        assert fb.lee("playlistShares/1234/expiresAt") == cr.NUNCA
        iguales(fb)
    assert ed.post(f"{R}/recuperar", json={"coro": CORO}).status_code == 409


def test_historial_y_volver_a_una_version(ed, fb, vieja):  # noqa: F811
    antes = ed.get(R).json["listas"]["1234"]
    era = antes["updatedAt"]
    for s in ("05.x.cho", "06.y.cho", "07.z.cho"):  # seguidos y de la misma persona: uno
        era = ed.put(f"{R}/listas/1234", json={"lista": {**antes, "songs": nueva(s)["songs"]}, "era": era}).json["listas"]["1234"]["updatedAt"]
    v = ed.get(f"{R}/historial/1234").json["versiones"]
    assert [(x["origen"], x["quien"], canciones(x["lista"])) for x in v] == [("editor", "Ana", ["07.z.cho"]), ("firebase", "", ["01.a.cho"])]
    r = ed.post(f"{R}/recuperar", json={"codigo": "1234", "version": v[1]["id"]})
    assert canciones(r.json["listas"]["1234"]) == ["01.a.cho"] and r.json["listas"]["1234"]["updatedAt"] > era
    assert r.json["coros"][CORO]["playlists"]["1234"]["songCount"] == 1
    v = ed.get(f"{R}/historial/1234").json["versiones"]
    assert v[0]["nota"] == "Recuperada" and len(v) == 3
    assert ed.post(f"{R}/recuperar", json={"codigo": "1234", "version": 999}).status_code == 404
    assert ed.post(f"{R}/recuperar", json={"codigo": "1234", "version": "1; drop"}).status_code == 400


def test_el_directo_se_ve_y_se_cierra(ed, fb, vieja):  # noqa: F811
    assert ed.get(f"{R}/{CORO}/directo").json["directo"] is None
    fb.pon(f"choirSessions/{CORO}", {"startedAt": AHORA, "expiresAt": AHORA + DIA, "master": {"name": "Leo"}, "current": {"title": "Alma misionera"}})
    d = ed.get(f"{R}/{CORO}/directo").json["directo"]
    assert d["quien"] == "Leo" and d["cancion"] == "Alma misionera" and d["desde"] == AHORA
    assert ed.delete(f"{R}/{CORO}/directo").json["directo"] is None and fb.lee(f"choirSessions/{CORO}") is None
    fb.pon(f"choirSessions/{CORO}", {"startedAt": AHORA - 3 * DIA})
    assert ed.get(f"{R}/{CORO}/directo").json["directo"] is None
    fb.caido = True
    assert ed.get(f"{R}/{CORO}/directo").status_code == 502


def test_sin_firebase_se_edita_igual_y_se_copia_luego(ed, fb, vieja):  # noqa: F811
    antes = ed.get(R).json["listas"]["1234"]
    fb.caido = True
    r = ed.put(f"{R}/listas/1234", json={"lista": {**antes, "songs": nueva("09.z.cho")["songs"]}, "era": antes["updatedAt"]})
    assert r.status_code == 200 and canciones(fb.lee("playlistShares/1234")) == ["01.a.cho"]
    fb.caido = False
    ed.get(R)
    assert canciones(fb.lee("playlistShares/1234")) == ["09.z.cho"]
    iguales(fb)


def test_los_datos_raros_no_entran(ed, fb, vieja):  # noqa: F811
    for metodo, ruta, b in (("put", "listas/1234", {"lista": {"songs": []}}), ("put", "listas/12345", {"lista": nueva("a.cho")}),
                            ("post", "listas", {"lista": nueva("a.cho"), "coro": "../x"}), ("post", "listas", {"lista": {**nueva("a.cho"), "a/b": 1}}),
                            ("post", "quitar", {"codigos": ["1234"] * 40}), ("post", "recuperar", {}), ("put", f"{CORO}x y", {"nombre": "Nada"})):
        assert getattr(ed, metodo)(f"{R}/{ruta}", json=b).status_code == 400, (ruta, b)
    with base.tx() as c:
        assert c.execute("select count(*) from coros_versiones where origen = 'editor'").fetchone()[0] == 0
