#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lo que leen las apps (`catalogo.py`) y lo que guardan en la base de datos (`taller.py`).

Lo de guardar necesita PRUEBA_DATABASE_URL, como `test_base.py`, y BORRA lo que haya."""
import json
import sys
import threading
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import base  # noqa: E402
import catalogo as cat  # noqa: E402
import editor_api  # noqa: E402
import github  # noqa: E402
import server  # noqa: E402
from taller import Taller  # noqa: E402
from test_base import URL  # noqa: E402

A = "songs/A. Entrada/01.hola.cho"
E = "songs/E. Ofertorio/01.pan.cho"
CHO = "{title: Hola}\n{key: G}\n\n[G]Hola\n"
PAN = "{title: Pan}\n\n[C]Pan\n"
INDICE = json.dumps({"entrada": {"categoryTitle": "A. Entrada", "order": 1},
                     "ofertorio": {"categoryTitle": "E. Ofertorio", "order": 5}})
TODO = {"songs/indice.json": INDICE, A: CHO, E: PAN}


class Memoria:
    """La caché de Vercel, en un diccionario."""

    def __init__(self):
        self.d = {}

    def lee(self, clave):
        return json.loads(self.d[clave]) if clave in self.d else None

    def pon(self, clave, valor, dura):
        self.d[clave] = json.dumps(valor)


class Cantoral:
    def __init__(self, archivos):
        self.v, self.archivos, self.leido = 1, dict(archivos), 0

    def foto(self):
        return str(self.v)

    def cuando(self, foto):
        return int(foto) * 1000

    def estado(self):
        self.leido += 1
        return self.foto(), dict(self.archivos)

    def cambia(self, cambios):
        self.archivos.update(cambios)
        self.v += 1


# ── leer ──

def test_un_trozo_por_categoria_y_solo_cambia_el_suyo():
    uno, dos = cat.monta(TODO, "1", 5), cat.monta({**TODO, A: CHO + "[D]y adiós\n"}, "2", 6)
    s1, s2 = uno["indice"]["songs"], dos["indice"]["songs"]
    assert set(s1["partes"]) == {"entrada", "ofertorio"} and s1["count"] == 2
    assert s1["huella"] != s2["huella"] and s1["partes"]["entrada"] != s2["partes"]["entrada"]
    assert s1["partes"]["ofertorio"] == s2["partes"]["ofertorio"]
    entrada = json.loads(uno["trozos"][s1["partes"]["entrada"]])
    assert entrada["categoryTitle"] == "A. Entrada" and [c["title"] for c in entrada["songs"]] == ["01. Hola"]
    # Lo mismo publicado otra vez es lo mismo: nadie lo baja dos veces.
    assert cat.monta(TODO, "9", 99)["indice"]["songs"]["huella"] == s1["huella"]


def test_lo_vacio_no_sale_como_en_firebase():
    assert cat._como_firebase({"a": [], "b": {"c": None}, "d": 0, "e": "", "f": [{"g": []}, 1]}) == {"d": 0, "e": "", "f": [None, 1]}


def test_no_se_llega_a_la_base_de_datos_si_no_hay_nada_nuevo():
    k, m = Cantoral(TODO), Memoria()
    primero = cat.Catalogo(k, m).ahora()["indice"]
    otra_maquina = cat.Catalogo(k, m)
    assert otra_maquina.ahora()["indice"] == primero and k.leido == 1

    vieja = primero["songs"]["partes"]["entrada"]
    k.cambia({A: CHO + "[D]más\n"})
    assert otra_maquina.ahora()["indice"]["foto"] == "1"  # nadie ha avisado aún
    otra_maquina.renueva()
    ahora = cat.Catalogo(k, m).ahora()["indice"]
    assert ahora["foto"] == "2" and ahora["songs"]["updatedAt"] == 2000
    # A quien le quede el índice de antes todavía le vale.
    assert "más" not in cat.Catalogo(k, m).trozo(vieja) and otra_maquina.trozo("nada") is None


def test_la_red_guarda_el_indice_mucho_solo_si_se_deja_borrar():
    k, m, borrados = Cantoral(TODO), Memoria(), []

    def borra(va):
        return lambda: borrados.append(m.lee("ultima")) or va

    c = cat.Catalogo(k, m, borra(True))
    assert c.en_la_red() == c.en_la_red() == cat.RED_LARGA and len(borrados) == 1  # se prueba una vez
    k.cambia({A: CHO + "[D]más\n"})
    c.renueva()
    assert borrados[-1] == "2"  # se borra cuando ya se sabe cuál es la nueva
    cat.Catalogo(k, m, borra(False)).renueva()
    assert c.en_la_red() == cat.RED_CORTA


def test_fuera_de_vercel_no_se_borra_nada(monkeypatch):
    monkeypatch.setattr(cat.urllib.request, "urlopen", lambda *a, **k: pytest.fail("no hay red que borrar"))
    for v in ("VERCEL_ENV", "VERCEL_PROJECT_PRODUCTION_URL"):
        monkeypatch.delenv(v, raising=False)
    assert cat.borra_de_la_red() is False
    monkeypatch.setenv("VERCEL_PROJECT_PRODUCTION_URL", "ejemplo.test")
    monkeypatch.setenv("VERCEL_ENV", "preview")
    assert cat.borra_de_la_red() is False


def test_al_publicar_se_avisa_a_las_apps_cuando_ya_esta_todo():
    k, m, pasos = Cantoral(TODO), Memoria(), []
    c = cat.Catalogo(k, m, lambda: pasos.append("borra") or True,
                     lambda foto: pasos.append((foto, m.lee("ultima"), f"montado-{cat.FORMATO}-{foto}" in m.d)))
    k.cambia({A: CHO + "Más\n"})
    c.renueva()
    assert pasos == ["borra", ("2", "2", True)]


def test_el_aviso_es_la_version_y_solo_desde_la_web_publicada(monkeypatch):
    pedido = []

    class Vale:
        status = 200
        __enter__ = lambda self: self  # noqa: E731
        __exit__ = lambda *a: None  # noqa: E731

    def urlopen(p, timeout):
        pedido.append((p.get_method(), p.full_url, p.data))
        if len(pedido) == 1:
            raise OSError("sin red un momento")
        return Vale()

    monkeypatch.setattr(cat.urllib.request, "urlopen", urlopen)
    monkeypatch.setenv("FIREBASE_URL", "https://nube.example/")
    monkeypatch.delenv("FIREBASE_TOKEN", raising=False)
    monkeypatch.setenv("VERCEL_ENV", "preview")
    assert cat.avisa_a_las_apps("345") is False and pedido == []
    monkeypatch.setenv("VERCEL_ENV", "production")
    assert cat.avisa_a_las_apps("345") is True
    assert pedido == [("PUT", "https://nube.example/songs/version.json", b'"345"')] * 2
    monkeypatch.setenv("FIREBASE_TOKEN", "a&b")
    cat.avisa_a_las_apps("346")
    assert pedido[-1][1].endswith("?auth=a%26b")


def test_si_falla_al_renovar_lo_publicado_no_se_pierde():
    k = Cantoral(TODO)
    k.foto = lambda: 1 / 0
    cat.Catalogo(k, Memoria()).renueva()


def test_las_rutas_son_publicas_y_se_guardan_en_la_red(monkeypatch):
    monkeypatch.setattr(server, "_ADMIN_USERS", {"jefe": "una clave larga"})
    app = server.Flask("catalogo")
    server.acceso.register(app, server)
    cat.register(app, Cantoral(TODO))
    c = app.test_client()
    assert c.get("/api/editor/estado").status_code == 401
    r = c.get("/api/catalogo")
    assert r.status_code == 200 and r.headers["Access-Control-Allow-Origin"] == "*"
    assert r.headers["Vercel-CDN-Cache-Control"] == cat.RED_CORTA and r.headers["Vercel-Cache-Tag"] == "catalogo"
    t = c.get(f"/api/catalogo/{r.json['songs']['partes']['ofertorio']}.json")
    assert t.json["songs"][0]["title"] == "01. Pan" and "immutable" in t.headers["Cache-Control"]
    no = c.get("/api/catalogo/abc.json")
    assert no.status_code == 404 and "Cache-Control" not in no.headers and no.headers["Access-Control-Allow-Origin"] == "*"


# ── guardar ──

@pytest.fixture
def nube(request, monkeypatch):
    """La API de las apps sobre la base de datos."""
    if not URL:
        pytest.skip("sin PRUEBA_DATABASE_URL")
    request.getfixturevalue("base_limpia")
    k = base.Cantoral()
    k.juntar_con_github(TODO)
    avisos = []
    monkeypatch.setenv("CANTORAL_NUBE", "1")
    monkeypatch.setattr(server, "verify_app_admin", lambda t: {"uid": "u", "email": "ana@example.org", "name": "Ana"})
    monkeypatch.setattr(server, "reserved_numbers_for", lambda letra: {})
    monkeypatch.setattr(server, "_run_git", lambda *a, **k: 1 / 0)
    monkeypatch.setitem(server.app.extensions, "taller", lambda: Taller(k))
    monkeypatch.setitem(server.app.extensions, "publicado", lambda: avisos.append(k.foto()))
    server._app_token_cache.clear()
    c = server.app.test_client()

    def pide(ruta, cuerpo=None, **kw):
        cab = {"Authorization": "Bearer t"}
        return c.post(f"/api/app/{ruta}", json=cuerpo, headers=cab, **kw) if cuerpo is not None else c.get(f"/api/app/{ruta}", headers=cab)
    return k, pide, avisos


def ultima():
    with base.tx() as c:
        return c.execute("select p.quien, p.mensaje, (select count(*) from envios where publicacion = p.id) from publicaciones p order by id desc limit 1").fetchone()


def edicion(**kw):
    viejo = server.cp.content_for_app(CHO)
    return {"filename": "01.hola.cho", "category": "entrada", "titleOld": "01. Hola", "titleNew": "01. Hola",
            "contentOld": viejo, "contentNew": viejo.replace("[G]Hola", "[D]Hola"), **kw}


def test_estado_sale_de_la_base_de_datos(nube):
    assert [x["key"] for x in nube[1]("status").json["categories"]] == ["entrada", "ofertorio"]


def test_guardar_publica_de_una_vez(nube):
    k, pide, avisos = nube
    r = pide("song/save", edicion())
    assert r.status_code == 200, r.json
    assert (r.json["path"], r.json["committed"], r.json["pushed"], r.json["foto"]) == (A, True, True, k.foto())
    assert "[D]Hola" in k.estado()[1][A] and k.estado()[1][E] == PAN
    # Con el nombre, nunca el correo: acaba en el historial de GitHub.
    assert ultima() == ("Ana", "Cambia: Hola", 1) and avisos == [k.foto()]

    # El reintento de quien no llegó a ver la respuesta no publica otra vez.
    r = pide("song/save", edicion())
    assert r.json["unchanged"] and not r.json["committed"] and len(avisos) == 1
    # Y quien parte de lo de antes se entera.
    r = pide("song/save", edicion(contentNew=edicion()["contentOld"].replace("Hola", "Adiós")))
    assert r.status_code == 409 and r.json["conflict"]


def test_nueva_y_reordenar(nube):
    k, pide, avisos = nube
    r = pide("song/new", {"category": "entrada", "title": "Otra", "content": "[G]Otra"})
    assert r.status_code == 200, r.json
    assert r.json["filename"] == "02.otra.cho" and ultima()[1] == "Nueva: Otra"
    r = pide("category/reorder", {"category": "entrada", "order": ["02.otra.cho", "01.hola.cho"]})
    assert r.json["new_order"] == ["01.otra.cho", "02.hola.cho"] and ultima()[1] == "Reordena: A. Entrada"
    ahora = k.estado()[1]
    assert set(ahora) == {"songs/indice.json", E, "songs/A. Entrada/01.otra.cho", "songs/A. Entrada/02.hola.cho"}
    assert ahora["songs/A. Entrada/02.hola.cho"] == CHO
    # Sigue siendo la misma canción, con su historial.
    assert A in [v["en"] for v in k.historial("songs/A. Entrada/02.hola.cho")]
    assert len(avisos) == 2


def test_la_hora_nunca_va_hacia_atras(nube):
    k, _, _ = nube
    antes = k.cuando(k.foto())
    with base.tx() as c:  # se pidió antes, pero ha entrado después
        c.execute("insert into publicaciones (mensaje, cuando) values ('x', now() - interval '1 hour')")
    assert k.cuando(k.foto()) == antes


def test_dos_con_el_mismo_nombre_no_mezclan_su_historial():
    x, y = "songs/A. Entrada/", "songs/B. Otra/"
    habia = {x + "01.nada.cho": "uno", x + "02.nada.cho": "dos", y + "03.nada.cho": "tres"}
    cambios = {**{p: None for p in habia}, x + "02.nada.cho": "uno", x + "05.nada.cho": "dos", y + "04.nada.cho": "tres, cambiada"}
    # La 01 pasa a ser la 02, que ya existía: ahí no hay nada que emparejar.
    assert base._de_donde(cambios, habia) == {x + "05.nada.cho": x + "01.nada.cho", y + "04.nada.cho": y + "03.nada.cho"}
    libres = {**{p: None for p in habia}, x + "07.nada.cho": "dos", x + "08.nada.cho": "uno", y + "09.nada.cho": "tres, cambiada"}
    assert base._de_donde(libres, habia) == {x + "07.nada.cho": x + "02.nada.cho", x + "08.nada.cho": x + "01.nada.cho", y + "09.nada.cho": y + "03.nada.cho"}


def test_la_vista_de_canciones(nube):
    with base.tx() as c:
        assert c.execute("select categoria, numero, titulo from canciones").fetchall() == [("A. Entrada", 1, "Hola"), ("E. Ofertorio", 1, "Pan")]


def test_dos_a_la_vez_no_se_pisan(nube):
    k, _, _ = nube
    uno, dos = Taller(k), Taller(k)
    for t, texto in ((uno, "uno"), (dos, "dos")):
        (t.raiz / A).write_text(texto, encoding="utf-8")
    assert uno.publica("Ana", "x") is True and dos.publica("Leo", "y") is False
    assert k.estado()[1][A] == "uno"
    dos.cierra()
    assert not dos.raiz.exists()


def test_lo_que_se_cruza_es_un_error_que_se_puede_repetir(nube, monkeypatch):
    k, pide, avisos = nube
    monkeypatch.setattr(k, "publicar", lambda *a: False)
    r = pide("song/save", edicion())
    assert r.status_code == 503 and "otra vez" in r.json["error"] and avisos == []


def test_en_la_nube_lo_largo_se_contesta_en_la_misma_peticion(monkeypatch):
    monkeypatch.setenv("CANTORAL_NUBE", "1")
    monkeypatch.setattr(server, "_APP_LATIDO_S", 0.01)
    sigue = threading.Event()
    with server.app.test_request_context():
        trozos = iter(server._app_long(lambda: sigue.wait(5) and {"songs": ["ñ"]}).response)
        assert next(trozos) == " " and next(trozos) == " "
        sigue.set()
        assert json.loads("".join(trozos)) == {"status": "done", "result": {"songs": ["ñ"]}}
        malo = server._app_long(lambda: server.abort(404, "No hay")).get_data(as_text=True)
    assert json.loads(malo) == {"status": "error", "code": 404, "error": "No hay"}


def test_lo_de_las_apps_pasa_en_la_nube():
    for ruta in ("/api/catalogo", "/api/catalogo/abc.json", "/api/app/status", "/api/app/song/save"):
        assert editor_api.NUBE_RX.match(ruta), ruta
