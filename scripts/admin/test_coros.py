#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Los coros en la base de datos y su copia en Firebase (`coros.py`).

Como `test_base.py`: necesitan PRUEBA_DATABASE_URL y BORRAN lo que haya. Firebase es
el de mentira de `firebase_falso.py`, que hace también de app de las de antes.
"""
import random
import sys
import threading
import time
from pathlib import Path

import pytest
from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent))

import base  # noqa: E402
import coros as cr  # noqa: E402
import nube  # noqa: E402
from firebase_falso import FirebaseFalso  # noqa: E402
from test_base import URL  # noqa: E402

pytestmark = pytest.mark.skipif(not URL, reason="sin PRUEBA_DATABASE_URL")

CORO = "coro-uno-ab12"
OTRO = "coro-dos-cd34"
AHORA = cr.ahora_ms()
DIA = 86_400_000


@pytest.fixture
def fb():
    f = FirebaseFalso()
    yield f
    f.cierra()


@pytest.fixture
def k(base_limpia, fb):
    return cr.Coros(nube.Firebase(fb.url))


@pytest.fixture
def web(base_limpia, fb, monkeypatch):
    monkeypatch.setenv("FIREBASE_URL", fb.url)
    app = Flask(__name__)

    @app.errorhandler(HTTPException)
    def error(e):
        return jsonify({"error": e.description}), e.code

    class Srv:
        _load_env_once = staticmethod(lambda: None)
    cr.register(app, Srv)
    return app.test_client()


def lista(*songs, cuando=None, **mas):
    cuando = cuando or cr.ahora_ms()
    return {"v": 2, "songs": [{"filename": s, "transpose": 0, "order": i, "addedAt": cuando + i} for i, s in enumerate(songs)],
            "name": "Misa", "createdAt": cuando, "updatedAt": cuando, "expiresAt": cuando + cr.SEIS_MESES, "ownerDeviceId": "movil", **mas}


def entrada(cuando=None, **mas):
    cuando = cuando or cr.ahora_ms()
    return {"name": "Misa", "createdAt": cuando, "updatedAt": cuando, "songCount": 1, "ownerDeviceId": "movil", **mas}


class AppVieja:
    """Lo que hacen MCM App 2.7 y MCM Cantoral 1.1: Firebase a pelo."""

    def __init__(self, fb):
        self.fb = fb

    def crea(self, coro, nombre, cuando=AHORA):
        self.fb.pon(f"choirs/{coro}", {"v": 1, "name": nombre, "nameKey": cr.clave_nombre(nombre), "createdAt": cuando,
                                       "updatedAt": cuando, "createdBy": {"deviceId": "movil"}})

    def sube(self, codigo, l, coro=None):
        self.fb.pon(f"playlistShares/{codigo}", {**l, **({"choirId": coro} if coro else {})})
        if coro:
            self.fb.pon(f"choirs/{coro}/playlists/{codigo}", entrada(l["updatedAt"], name=l["name"], songCount=len(l["songs"])))
            self.fb.pon(f"choirs/{coro}/log/20261226-{codigo}", {"at": l["updatedAt"], "code": codigo, "songs": [s["filename"] for s in l["songs"]]})
            self.fb.pon(f"choirs/{coro}/updatedAt", l["updatedAt"])


@pytest.fixture
def vieja(fb):
    v = AppVieja(fb)
    v.crea(CORO, "Coro Uno")
    v.sube("1234", lista("01.a.cho", cuando=AHORA), CORO)  # todo cuenta desde AHORA, tarde lo que tarde
    return v


def canciones(l):
    return [s["filename"] for s in l["songs"]] if l else None


def iguales(fb):
    """Lo de aquí es lo de allí, y no queda nada por copiar."""
    with base.tx() as c:
        aqui = {r: d for r, d in c.execute("select ruta, datos from coros_docs where huella <> ''")}
        assert c.execute("select count(*) from coros_docs where huella <> en_firebase").fetchone()[0] == 0
    alli = {f"playlistShares/{x}": v for x, v in (fb.lee("playlistShares") or {}).items()}
    for coro, nodo in (fb.lee("choirs") or {}).items():
        alli.update(cr.trocea(coro, nodo))
    assert aqui == alli


# ── Lo que se guarda aquí llega allí, y al revés ──

def test_lo_que_habia_entra_la_primera_vez(k, fb, vieja):
    fb.pon(f"choirs/{CORO}/live", {"key": "x", "at": 1})
    vieja.sube("0007", lista("02.suelta.cho"))
    assert k.barrido() == 0
    c = k.todos()[CORO]
    assert c["name"] == "Coro Uno" and list(c["playlists"]) == ["1234"] and "live" not in c and "log" not in c
    assert k.uno(CORO)["log"]["20261226-1234"]["songs"] == ["01.a.cho"]
    assert canciones(k.lista("1234")) == ["01.a.cho"] and canciones(k.lista("0007")) == ["02.suelta.cho"]
    # Las de un coro no caducan; las sueltas, como siempre.
    assert fb.lee("playlistShares/1234/expiresAt") == cr.NUNCA
    assert fb.lee("playlistShares/0007/expiresAt") < AHORA + 200 * DIA
    assert fb.lee(f"choirs/{CORO}/live") == {"key": "x", "at": 1}
    iguales(fb)


def test_guardar_aqui_se_copia_alli(web, fb, vieja):
    fb.pon(f"choirs/{CORO}/live", {"key": "x"})
    l = lista("01.a.cho", "02.b.cho", choirId=CORO, v=3, items=[{"type": "break", "title": "Pausa"}])
    r = web.put("/api/listas/5555", json={"lista": l})
    assert r.status_code == 200 and r.json["copia"] is True and r.headers["Access-Control-Allow-Origin"] == "*"
    r = web.put(f"/api/coros/{CORO}/listas/5555", json={"entrada": entrada(songCount=2), "apunte": {
        "clave": "20261226-5555", "at": AHORA, "songs": ["01.a.cho", "02.b.cho"]}})
    assert r.status_code == 200
    assert canciones(fb.lee("playlistShares/5555")) == ["01.a.cho", "02.b.cho"]
    assert fb.lee("playlistShares/5555/expiresAt") == cr.NUNCA and fb.lee("playlistShares/5555/items") == [{"type": "break", "title": "Pausa"}]
    assert set(fb.lee(f"choirs/{CORO}/playlists")) == {"1234", "5555"} and fb.lee(f"choirs/{CORO}/live") == {"key": "x"}
    assert fb.lee(f"choirs/{CORO}/log/20261226-5555/code") == "5555" and fb.lee(f"choirs/{CORO}/updatedAt") >= AHORA
    web.get("/api/coros/barrido")
    iguales(fb)


def test_guardar_en_el_coro_de_una_vez(web, fb, vieja):
    r = web.put("/api/listas/5555", json={"lista": lista("01.a.cho", "02.b.cho", choirId=CORO), "coro": CORO, "apunte": {
        "clave": "20261226-5555", "at": AHORA, "songs": ["01.a.cho", "02.b.cho"]}})
    assert r.status_code == 200 and r.json["lista"]["expiresAt"] == cr.NUNCA == fb.lee("playlistShares/5555/expiresAt")
    assert fb.lee(f"choirs/{CORO}/playlists/5555/songCount") == 2 and fb.lee(f"choirs/{CORO}/log/20261226-5555/code") == "5555"
    assert sum(1 for m, _ in fb.pedidas if m != "GET") == 2
    web.get("/api/coros/barrido")
    iguales(fb)
    assert web.put("/api/listas/5555", json={"lista": lista("a"), "coro": "../x"}).status_code == 400


def test_lo_que_cambia_una_app_vieja_se_ve_enseguida(k, fb, vieja):
    k.barrido()
    vieja.sube("1234", lista("03.nueva.cho", cuando=AHORA + 1000), CORO)
    assert canciones(k.lista("1234")) == ["03.nueva.cho"]
    # Y la vieja vuelve a poner seis meses: se le quita otra vez.
    assert k.lista("1234")["expiresAt"] == cr.NUNCA == fb.lee("playlistShares/1234/expiresAt")
    vieja.sube("2222", lista("04.otra.cho"), CORO)
    assert set(k.todos()[CORO]["playlists"]) == {"1234", "2222"}
    k.barrido()
    iguales(fb)


def test_las_canciones_renumeradas_vuelven_a_su_sitio(k, fb, vieja):
    with base.tx() as c:
        pub = c.execute("insert into publicaciones (mensaje) values ('x') returning id").fetchone()[0]
        for ruta in ("A. Entrada/02.Alma misionera.cho", "A. Entrada/03.Hallelujah.cho", "D. Aleluya/01.Hallelujah.cho", "B. Salmos/01.Movida.cho"):
            c.execute("insert into archivos (path, texto, publicacion) values (%s, '{title: x}', %s)", (f"songs/{ruta}", pub))
        c.execute("insert into archivos (path, texto, publicacion) values ('songs/indice.json', %s, %s)", (
            '{"entrada": {"categoryTitle": "A. Entrada"}, "salmos": {"categoryTitle": "B. Salmos"}, "aleluya": {"categoryTitle": "D. Aleluya"}}', pub))
    era = lista("07.Alma misionera.cho", "09.Hallelujah.cho", "no-esta.cho", "02.Alma misionera.cho", items=[
        {"category": "aleluya", "filename": "05.Hallelujah.cho", "key": "G"}, {"type": "break", "title": "Pausa"},
        {"category": "entrada", "filename": "08.movida.cho"}])
    vieja.sube("1234", era, CORO)
    assert k.barrido() == 0
    hay = fb.lee("playlistShares/1234")
    # «Hallelujah» sin categoría puede ser cualquiera de las dos: no se adivina.
    assert canciones(hay) == ["02.Alma misionera.cho", "09.Hallelujah.cho", "no-esta.cho", "02.Alma misionera.cho"]
    assert hay["items"] == [{"category": "aleluya", "filename": "01.Hallelujah.cho", "key": "G"}, {"type": "break", "title": "Pausa"},
                            {"category": "salmos", "filename": "01.Movida.cho"}]
    assert hay["updatedAt"] == era["updatedAt"]
    iguales(fb)
    fb.pedidas.clear()
    k.barrido()
    assert fb.pedidas == [("GET", "choirs"), ("GET", "playlistShares")]


def test_lo_que_llega_tarde_de_un_movil_sin_cobertura(web, k, fb, vieja):
    """Se queda en la cola de Firebase, y mientras el mismo móvil guarda aquí algo más nuevo."""
    k.barrido()
    nueva = {"lista": lista("02.nueva.cho", cuando=AHORA + 5000), "coro": CORO}
    assert web.put("/api/listas/1234", json=nueva).status_code == 200
    vieja.sube("1234", lista("01.tarde.cho", cuando=AHORA + 1000, name="Tarde"), CORO)
    assert canciones(k.lista("1234")) == ["02.nueva.cho"]
    assert k.uno(CORO)["playlists"]["1234"]["name"] == "Misa"
    k.barrido()
    assert canciones(fb.lee("playlistShares/1234")) == ["02.nueva.cho"]
    iguales(fb)
    # Lo de otro móvil entra siempre, aunque tenga el reloj atrasado.
    vieja.sube("1234", lista("03.otro.cho", cuando=AHORA + 1000, ownerDeviceId="otro"), CORO)
    assert canciones(k.lista("1234")) == ["03.otro.cho"]


def test_un_codigo_sin_estrenar(web, vieja):
    r = web.get("/api/listas/nuevo").json
    assert cr.CODIGO_RX.match(r["codigo"]) and r["codigo"] != "1234"


def test_no_se_pide_de_mas_si_no_ha_cambiado_nada(k, fb, vieja):
    k.barrido()
    k.todos()
    fb.pedidas.clear()
    k.lista("1234")
    assert fb.pedidas == [("GET", "playlistShares/1234")]


# ── A la vez ──

def test_si_la_vieja_guarda_justo_antes_de_copiar_no_se_pierde_nada(k, fb, vieja):
    k.barrido()
    fb.antes_de_escribir = lambda: vieja.sube("1234", lista("99.vieja.cho", cuando=AHORA + 5000), CORO)
    k.guardar_lista("1234", lista("50.nueva.cho", cuando=AHORA + 9000, choirId=CORO))
    assert canciones(k.lista("1234")) == ["50.nueva.cho"] == canciones(fb.lee("playlistShares/1234"))
    assert ["99.vieja.cho"] in historial("playlistShares/1234")
    # Y si la última es la vieja, se queda la suya.
    fb.antes_de_escribir = lambda: vieja.sube("1234", lista("98.vieja.cho", cuando=AHORA + 20_000), CORO)
    k.guardar_lista("1234", lista("51.nueva.cho", cuando=AHORA + 15_000, choirId=CORO, ownerDeviceId="otro"))
    assert canciones(k.lista("1234")) == ["98.vieja.cho"] == canciones(fb.lee("playlistShares/1234"))
    assert ["51.nueva.cho"] in historial("playlistShares/1234")


def historial(ruta):
    with base.tx() as c:
        return [canciones(d) for (d,) in c.execute("select datos from coros_versiones where ruta = %s order by id", (ruta,))]


def test_varios_guardando_a_la_vez(k, fb, vieja):
    k.barrido()
    otra = cr.Coros(nube.Firebase(fb.url))  # otro proceso de la web
    fallos = []

    def guarda(quien, n):
        try:
            for i in range(6):
                c = f"{n}{i:03d}"
                quien.guardar_lista(c, lista(f"{c}.cho", choirId=CORO))
                quien.apuntar(CORO, c, entrada(), None)
                quien.guardar_lista("1234", lista(f"{c}.cho", choirId=CORO, ownerDeviceId=f"m{n}"))
        except Exception as e:  # noqa: BLE001
            fallos.append(e)
    hilos = [threading.Thread(target=guarda, args=(x, n)) for n, x in enumerate((k, otra, k), 1)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert not fallos
    assert len(k.todos()[CORO]["playlists"]) == 19
    k.barrido()
    iguales(fb)


# ── Cuando algo no contesta ──

def test_con_firebase_caido_se_guarda_y_se_copia_despues(k, fb, vieja):
    k.barrido()
    fb.caido = True
    k.guardar_lista("1234", lista("05.sin_nube.cho", choirId=CORO))
    k.guardar_lista("7777", lista("06.sin_nube.cho", choirId=CORO))
    k.apuntar(CORO, "7777", entrada(), None)
    assert canciones(k.lista("1234")) == ["05.sin_nube.cho"] and "7777" in k.uno(CORO)["playlists"]
    fb.caido = False
    k.todos()  # cualquiera que mire los coros lo arregla
    assert canciones(fb.lee("playlistShares/1234")) == ["05.sin_nube.cho"] and fb.lee("playlistShares/7777/expiresAt") == cr.NUNCA
    iguales(fb)


def test_si_no_contesta_no_espera_cada_vez(k, fb, monkeypatch):
    fb.cierra()
    monkeypatch.setattr(nube, "TIEMPO", 0.3)
    k.guardar_lista("1234", lista("05.a.cho"))
    t = time.time()
    k.lista("1234")
    assert time.time() - t < 0.2


def test_si_firebase_aparece_vacio_no_se_borra_nada(k, fb, vieja):
    k.barrido()
    fb.datos = None
    k.barrido()
    assert "1234" in k.todos()[CORO]["playlists"] and canciones(cr.Coros(None).lista("1234")) == ["01.a.cho"]


def test_con_las_reglas_puestas_no_se_listan_pero_va_igual(k, fb, vieja):
    fb.cerradas = {"playlistShares"}
    vieja.sube("0007", lista("02.suelta.cho"))
    assert k.barrido() == 0
    assert fb.lee("playlistShares/1234/expiresAt") == cr.NUNCA
    with base.tx() as c:
        assert not c.execute("select 1 from coros_docs where ruta = 'playlistShares/0007'").fetchone()
    assert canciones(k.lista("0007")) == ["02.suelta.cho"]  # al pedirla, entra
    fb.datos = None
    k.barrido()
    assert canciones(cr.Coros(None).lista("1234")) == ["01.a.cho"]


# ── Borrar ──

def test_borrar_va_en_los_dos_sentidos_y_queda_en_el_historial(web, k, fb, vieja):
    k.barrido()
    vieja.sube("2222", lista("04.otra.cho"), CORO)
    k.barrido()
    assert web.delete("/api/listas/1234").status_code == 200
    assert web.delete(f"/api/coros/{CORO}/listas/1234").status_code == 200
    assert fb.lee("playlistShares/1234") is None and fb.lee(f"choirs/{CORO}/playlists/1234") is None
    fb.pon("playlistShares/2222", None)  # la vieja borra la otra
    fb.pon(f"choirs/{CORO}/playlists/2222", None)
    assert web.get("/api/listas/2222").json["lista"] is None
    assert "playlists" not in web.get(f"/api/coros/{CORO}").json["coro"]
    assert historial("playlistShares/2222") == [["04.otra.cho"], None] and historial("playlistShares/1234") == [["01.a.cho"], None]
    k.barrido()
    iguales(fb)


def test_quitar_del_coro_deja_la_playlist_seis_meses(k, fb, vieja):
    k.barrido()
    k.desapuntar(CORO, "1234")
    assert canciones(k.lista("1234")) == ["01.a.cho"] and AHORA < fb.lee("playlistShares/1234/expiresAt") < AHORA + 181 * DIA
    vieja.sube("1234", lista("01.a.cho"), CORO)
    k.barrido()
    fb.pon(f"choirs/{CORO}/playlists/1234", None)
    k.barrido()
    assert fb.lee("playlistShares/1234/expiresAt") < AHORA + 181 * DIA
    iguales(fb)


def test_una_suelta_caducada_no_sale_pero_no_se_pierde(k, fb):
    AppVieja(fb).sube("4444", lista("01.a.cho", cuando=AHORA - 200 * DIA))
    k.barrido()
    assert k.lista("4444") is None and historial("playlistShares/4444") == [["01.a.cho"]]


def test_subir_a_un_coro_borrado_lo_devuelve_con_su_nombre(k, fb, vieja):
    vieja.crea(OTRO, "Coro Dos")
    k.barrido()
    fb.pon(f"choirs/{CORO}", None)
    assert list(k.todos()) == [OTRO]
    vieja.sube("3333", lista("08.x.cho"), CORO)
    c = k.todos()[CORO]
    assert c["name"] == "Coro Uno" and list(c["playlists"]) == ["3333"] and fb.lee(f"choirs/{CORO}/name") == "Coro Uno"


# ── Lo demás ──

def test_mover_de_codigo(web, fb, vieja):
    web.get("/api/coros/barrido")
    vieja.sube("2222", lista("04.otra.cho"))
    r = web.post("/api/listas/1234/mover", json={"a": "2222"})
    assert r.status_code == 409 and "en uso" in r.json["error"]
    r = web.post("/api/listas/1234/mover", json={"a": "8888"})
    assert r.status_code == 200 and canciones(r.json["lista"]) == ["01.a.cho"]
    assert fb.lee("playlistShares/1234") is None and canciones(fb.lee("playlistShares/8888")) == ["01.a.cho"]
    assert web.post("/api/listas/1234/mover", json={"a": "9999"}).status_code == 410


def test_crear_un_coro(web, fb, vieja):
    r = web.put(f"/api/coros/{OTRO}", json={"name": " coro  UNÓ ", "createdBy": {"deviceId": "m"}})
    assert r.status_code == 409 and "Coro Uno" in r.json["error"]
    for _ in range(2):  # repetirlo, si no llegó la respuesta, no es un fallo
        assert web.put(f"/api/coros/{OTRO}", json={"name": "Coro  Dos", "createdBy": {"deviceId": "m"}, "createdAt": AHORA}).status_code == 200
    assert fb.lee(f"choirs/{OTRO}")["nameKey"] == "coro-dos" and fb.lee(f"choirs/{OTRO}/createdBy/deviceId") == "m"
    assert {c["name"] for c in web.get("/api/coros").json["coros"].values()} == {"Coro Dos", "Coro Uno"}
    assert web.put(f"/api/coros/{OTRO}x", json={"name": "ab"}).status_code == 400


def test_lo_que_no_se_admite(web):
    assert web.get("/api/listas/12").status_code == 400
    assert web.get("/api/coros/Nada").status_code == 400
    for l in (None, {}, {"songs": []}, {"songs": [{"x": 1}]}, {**lista("a"), "a.b": 1}, {**lista("a"), "name": "\x00"}):
        assert web.put("/api/listas/1234", json={"lista": l}).status_code == 400, l
    assert web.put("/api/listas/1234", json={"lista": lista("x" * 500_000)}).status_code == 413
    assert web.get("/api/listas/1234").json == {"ok": True, "copia": True, "lista": None}
    r = web.options("/api/listas/1234")
    assert r.status_code == 200 and "PUT" in r.headers["Access-Control-Allow-Methods"]


def test_los_retoques_seguidos_son_una_version(k, fb, vieja):
    k.barrido()
    for i in range(5):
        k.guardar_lista("1234", lista(f"{i}.cho", choirId=CORO))
    assert historial("playlistShares/1234") == [["01.a.cho"], ["4.cho"]]
    k.guardar_lista("1234", lista("otro.cho", choirId=CORO, ownerDeviceId="otro"))
    assert len(historial("playlistShares/1234")) == 3


def test_si_una_app_vieja_la_mueve_o_la_borra_no_vuelve(k, fb, vieja):
    k.barrido()
    vieja.sube("5678", lista("01.a.cho"), CORO)
    fb.pon("playlistShares/1234", None)
    fb.pon(f"choirs/{CORO}/playlists/1234", None)
    # Al mirar solo los coros, la de antes se queda suelta y con caducidad: eso no es un cambio.
    assert list(k.todos()[CORO]["playlists"]) == ["5678"]
    k.barrido()
    assert k.lista("1234") is None and fb.lee("playlistShares/1234") is None
    iguales(fb)


def test_sin_firebase_no_se_dice_que_no_existe(web, fb, vieja):
    fb.caido = True
    for ruta in ("/api/listas/1234", "/api/coros", f"/api/coros/{CORO}"):
        r = web.get(ruta)
        assert r.status_code == 503 and r.json["error"]
    assert web.post("/api/listas/1234/mover", json={"a": "5678"}).status_code == 503
    fb.caido = False
    web.application.extensions["coros"].docs._descansa = 0
    assert canciones(web.get("/api/listas/1234").json["lista"]) == ["01.a.cho"] and web.get("/api/coros").json["coros"]
    fb.caido = True
    assert canciones(web.get("/api/listas/1234").json["lista"]) == ["01.a.cho"] and web.get("/api/coros").json["coros"]


def test_si_falta_la_direccion_no_se_da_la_copia_por_apagada(base_limpia, monkeypatch):
    monkeypatch.delenv("FIREBASE_URL", raising=False)
    monkeypatch.delenv("COROS_COPIA", raising=False)
    k = cr.Coros(nube.de_entorno())
    assert k.copia
    k.guardar_lista("1234", lista("01.a.cho"))
    assert canciones(k.lista("1234")) == ["01.a.cho"] and k.docs.sin_copiar() == 1


def test_sin_copia_en_firebase(base_limpia, fb, monkeypatch):
    monkeypatch.setenv("FIREBASE_URL", fb.url)
    monkeypatch.setenv("COROS_COPIA", "no")
    k = cr.Coros(nube.de_entorno())
    k.crear(CORO, "Coro Uno", AHORA, {})
    k.guardar_lista("1234", lista("01.a.cho"))
    k.apuntar(CORO, "1234", entrada(), None)
    assert not k.copia and k.lista("1234")["expiresAt"] == cr.NUNCA and fb.datos is None and fb.pedidas == []


def test_las_vistas(k, fb, vieja):
    k.barrido()
    with base.tx() as c:
        assert c.execute("select id, nombre, playlists from coros").fetchall() == [(CORO, "Coro Uno", 1)]
        assert c.execute("select codigo, nombre, coro, canciones from playlists").fetchall() == [("1234", "Misa", CORO, 1)]
        assert c.execute("select coro, playlist, cancion from cantado").fetchall() == [(CORO, "1234", "01.a.cho")]


@pytest.mark.parametrize("semilla", range(12))
def test_revuelto(k, fb, semilla):
    """Apps viejas y nuevas, a la vez y con cortes: al final los dos sitios son iguales y
    todo lo que alguien guardó está puesto o en el historial."""
    r = random.Random(semilla)
    reloj = [AHORA]
    vieja = AppVieja(fb)
    vieja.crea(CORO, "Coro Uno")
    k.barrido()
    de_nuevas, de_viejas = {}, {}

    def hora():
        reloj[0] += r.randrange(1, 5000)
        return reloj[0]

    def la_vieja(i):
        codigo = f"000{r.randrange(4)}"
        vieja.sube(codigo, lista(f"v{i}.cho", cuando=hora(), ownerDeviceId=f"v{i}"), CORO)
        de_viejas[codigo] = f"v{i}.cho"

    for i in range(60):
        que = r.random()
        codigo = f"000{r.randrange(4)}"
        if que < .1:
            fb.caido = not fb.caido
        elif que < .4 and not fb.caido:
            la_vieja(i)
        elif que < .5 and not fb.caido:
            fb.antes_de_escribir = lambda i=i: la_vieja(1000 + i)
            k.guardar_lista(codigo, lista(f"n{i}.cho", cuando=hora(), choirId=CORO, ownerDeviceId=f"n{i}"))
            de_nuevas[f"n{i}.cho"] = codigo
        elif que < .8:
            k.guardar_lista(codigo, lista(f"n{i}.cho", cuando=hora(), choirId=CORO, ownerDeviceId=f"n{i}"))
            k.apuntar(CORO, codigo, entrada(hora(), name=f"n{i}"), None)
            de_nuevas[f"n{i}.cho"] = codigo
        elif que < .85:
            k.borrar_lista(codigo)
        elif que < .95:
            try:
                k.lista(codigo)
            except nube.SinNube:
                assert fb.caido
        else:
            k.todos()
    fb.antes_de_escribir = None
    fb.caido = False
    k.barrido()
    assert k.barrido() == 0
    iguales(fb)
    for cancion, codigo in de_nuevas.items():
        assert [cancion] in historial(f"playlistShares/{codigo}")
