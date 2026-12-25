#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de `mesa.py`: guardar entre varios, publicar y seguir los envíos.

Igual que `test_base.py`: necesitan PRUEBA_DATABASE_URL y BORRAN lo que haya.
Cómo se juntan los cambios lo prueba el editor (`editor/src/compartir.test.ts`).
"""
import threading

import pytest

import base
import github
import mesa as ms
from test_base import A, B, CHO, JEFE, limpia, pytestmark, web  # noqa: F401

ANA, LEO = {"id": "ana", "nombre": "Ana"}, {"id": "leo", "nombre": "Leo"}
C = "songs/A. Entrada/03.hola.cho"


@pytest.fixture
def m():
    k = base.Cantoral()
    k.juntar_con_github({A: CHO, B: "{title: B}"})
    return ms.Mesa(k)


def pon(path, antes, texto, de=None):
    return {"path": path, "de": de, "antes": antes, "texto": texto}


def guarda(m, pons, quita=(), quien=ANA, propuestas=()):
    n = m.novedades()
    return m.guardar(n["foto"], n["rev"], pons, list(quita), list(propuestas), quien)


def publica(m, *claves, hechas=(), revisa=lambda p, t: None):
    n = m.novedades()
    vistas = []
    r = m.publicar(n["foto"], n["rev"], list(claves), "Ana", lambda ps, quedan: (vistas.append((ps, quedan)), (list(hechas), "x"))[1], revisa)
    return {**r, "vistas": vistas}


def test_solo_viaja_lo_nuevo(m):
    n = m.novedades()
    assert set(n["archivos"]) == {A, B} and n["borradores"] == [] and n["hay"] == []
    assert m.novedades(n["foto"], n["rev"]) == {"foto": n["foto"], "rev": 0}
    guarda(m, [pon(C, CHO, CHO, A), pon(B, "{title: B}", None)])
    n = m.novedades(n["foto"], 0)
    assert "archivos" not in n and sorted(n["hay"]) == [A, B]
    por = {b["clave"]: b for b in n["borradores"]}
    # Que solo cambia de sitio o se borra se dice sin mandar el texto.
    assert (por[A]["path"], por[A]["de"], por[A]["igual"]) == (C, A, True) and "texto" not in por[A] and "antes" not in por[A]
    assert por[B]["texto"] is None and "antes" not in por[B]
    guarda(m, [pon(B, "{title: B}", "otra")])
    n2 = m.novedades(n["foto"], n["rev"])
    assert [b["clave"] for b in n2["borradores"]] == [B] and sorted(n2["hay"]) == [A, B]
    # Con un número que aquí no se conoce, todo.
    assert len(m.novedades(n["foto"], 99)["borradores"]) == 2


def test_guardar_exige_partir_de_lo_ultimo(m):
    n = m.novedades()
    out = []
    hilos = [threading.Thread(target=lambda i=i: out.append(m.guardar(n["foto"], n["rev"], [pon(A, CHO, CHO + str(i))], [], [], ANA))) for i in range(6)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert sorted("tarde" in r for r in out) == [False] + [True] * 5
    assert next(r for r in out if "tarde" in r)["tarde"]["borradores"][0]["clave"] == A


def test_quien_la_ha_tocado(m):
    assert guarda(m, [pon(A, CHO, "1"), pon("songs/A. Entrada/05.nueva.cho", None, "n")])["quienes"][A] == [ANA]
    assert guarda(m, [pon(A, CHO, "2")], quien=LEO)["quienes"][A] == [ANA, LEO]
    # Cambia lo publicado de debajo, pero no el texto: nadie la ha tocado.
    assert guarda(m, [pon(A, "otra", "2")])["quienes"][A] == [ANA, LEO]
    # Una nueva que cambia de número sigue siendo de quien era.
    r = guarda(m, [pon("songs/A. Entrada/06.nueva.cho", None, "n")], ["+songs/A. Entrada/05.nueva.cho"], quien=LEO)
    assert r["quienes"] == {"+songs/A. Entrada/06.nueva.cho": [ANA, LEO]} and len(m.novedades()["hay"]) == 2


def test_publicar_una_parte(m):
    guarda(m, [pon(A, CHO, CHO + "1"), pon(B, "{title: B}", "{title: B}2"), pon(C, None, "{title: C}")], propuestas=["p", "q"])
    r = publica(m, A, "+" + C, hechas=["p"])
    assert r["novedades"]["archivos"] == {A: CHO + "1", C: "{title: C}"} and r["novedades"]["hay"] == [B]
    assert r["vistas"] == [(["p", "q"], {B})] and r["novedades"]["propuestas"] == ["q"]
    assert m.cantoral.estado()[1] == {A: CHO + "1", B: "{title: B}", C: "{title: C}"}
    assert "envio" not in publica(m, "nada") and len(m.envios()) == 1


def test_un_intercambio_va_entero_y_el_historial_lo_sigue(m):
    uno, dos = "songs/A. Entrada/01.x.cho", "songs/B. Otra/01.x.cho"
    m.cantoral.juntar_con_github({uno: "UNO", dos: "DOS"})
    guarda(m, [pon(dos, "UNO", "UNO", uno), pon(uno, "DOS", "DOS!", dos)])
    assert publica(m, uno)["falta"] == [dos] and m.cantoral.estado()[1] == {uno: "UNO", dos: "DOS"}
    publica(m, uno, dos)
    assert m.cantoral.estado()[1] == {uno: "DOS!", dos: "UNO"}
    assert [v["en"] for v in m.cantoral.historial(uno)] == [uno, dos] and [v["en"] for v in m.cantoral.historial(dos)] == [dos, uno]
    assert sorted((x["path"], x["de"], x["borrada"]) for x in m.envios()[0]["archivos"]) == [(uno, dos, False), (dos, uno, False)]


def test_borrar_una_y_poner_otra_en_su_sitio(m):
    x, y = "songs/A. Entrada/01.x.cho", "songs/B. Otra/09.x.cho"
    m.cantoral.juntar_con_github({x: "X", y: "Y"})
    guarda(m, [pon(x, "X", None), pon(x, "Y", "Y", y)])
    assert publica(m, y)["falta"] == [x]
    publica(m, x, y)
    assert m.cantoral.estado()[1] == {x: "Y"} and m.novedades()["hay"] == []


def test_no_pisa_lo_que_no_se_ha_visto_ni_publica_algo_roto(m):
    guarda(m, [pon(A, "lo que creía", "mío")])
    assert publica(m, A)["choques"] == [A]
    guarda(m, [pon(B, None, "encima de otra")], [A])
    assert publica(m, "+" + B)["choques"] == [B]

    def no(p, t):
        raise ValueError(p)
    guarda(m, [pon(A, CHO, "roto")], ["+" + B])
    with pytest.raises(ValueError):
        publica(m, A, revisa=no)
    assert m.cantoral.estado()[1][A] == CHO and m.novedades()["hay"] == [A] and not m.envios()


def test_el_camino_de_un_envio(m):
    assert m.ultimo_envio() is None and m.hasta() == 0
    guarda(m, [pon(A, CHO, "1")])
    publica(m, A)
    m.avisado("Falta algo")
    assert (m.ultimo_envio()["estado"], m.envios()[0]["nota"]) == ("espera", "Falta algo")
    m.avisado("")
    uno = m.hasta()
    guarda(m, [pon(A, "1", "2")])
    publica(m, A)  # mientras el primero va de camino
    m.marcar(uno, "github", "a" * 40, "https://x")
    m.marcar(uno, "listo", url="https://y")
    assert [(e["estado"], e["sha"][:1], e["url"]) for e in m.envios()] == [("espera", "", ""), ("listo", "a", "https://y")]
    dos = m.ultimo_envio()["id"]
    m.marcar(dos, "fallo", nota="ay")
    assert m.ultimo_envio() == {"id": dos, "estado": "fallo"} and m.hasta() == dos
    m.avisado("")
    with base.tx() as c:
        c.execute("update envios set cambiado = now() - interval '11 minutes'")
    assert [e["estado"] for e in m.envios()] == ["parado", "listo"]
    m.marcar(dos, "listo")
    assert m.ultimo_envio() == {"id": dos, "estado": "listo"} and m.hasta() == 0


def test_por_la_web_hasta_las_apps(monkeypatch):
    llamadas = []
    monkeypatch.setattr(github, "avisar", lambda con="": llamadas.append(con or github.token()) or ("" if con or github.token() else "Falta"))
    with web(monkeypatch) as app:
        c = app.test_client()

        def pide(metodo, ruta, **json):
            return c.open(f"/api/editor/{ruta}", method=metodo, headers=JEFE, json=json or None)
        pide("POST", "puente", archivos={A: CHO})
        e = pide("GET", "estado").json
        assert e["comparte"] and e["archivos"] == {A: CHO}
        # A medias vale todo, hasta sin título; publicarlo así, no.
        r = pide("POST", "guardar", foto=e["foto"], rev=e["rev"], pon=[{"path": A, "antes": CHO, "despues": "sin título"}], quita=[], propuestas=[]).json
        r = pide("POST", "publicar", foto=e["foto"], rev=r["rev"], claves=[A], mensaje="x")
        assert r.status_code == 400 and "no tiene título" in r.text
        assert pide("POST", "guardar", foto=e["foto"], rev=0, pon=[], quita=[], propuestas=[]).status_code == 409
        assert pide("POST", "guardar", foto=e["foto"], rev=1, pon=[{"path": "../x", "antes": None, "despues": "x"}]).status_code == 400
        r = pide("POST", "guardar", foto=e["foto"], rev=1, pon=[{"path": A, "antes": CHO, "despues": CHO + "2"}], quita=[], propuestas=[]).json
        late = pide("POST", "latido", id="abcdefgh", foto=e["foto"], rev=1).json
        assert late["novedades"]["borradores"][0]["quienes"][0]["nombre"] == "jefe" and late["envio"] is None
        assert "novedades" not in pide("POST", "latido", id="abcdefgh").json

        assert pide("POST", "publicar", foto=e["foto"], rev=r["rev"], claves=[A], mensaje="Un cambio").json["envio"]["estado"] == "espera"
        assert not pide("GET", "envios").json["avisa"]
        assert pide("PUT", "github", token="corto").status_code == 400
        clave = "github_pat_" + "x" * 30
        assert pide("PUT", "github", token=clave).json == {"avisa": True} and llamadas[-1] == clave
        r = pide("GET", "envios")
        assert r.json["avisa"] and r.json["envios"][0]["estado"] == "lanzado" and clave not in r.text

        # GitHub: sube, vuelve a preguntar, y dice que ya está.
        url = f"https://github.com/{github.REPO}/actions/runs/1"
        r = pide("POST", "puente", archivos={A: CHO}, sha="b" * 40, url=url).json
        assert r["bajar"] == {A: CHO + "2"} and pide("GET", "envios").json["envios"][0]["estado"] == "lanzado"
        r = pide("POST", "puente", archivos=r["bajar"], sha="b" * 40, url="https://malo.example").json
        assert not r["bajar"] and pide("GET", "envios").json["envios"][0]["estado"] == "github"
        assert pide("POST", "puente/paso", estado="raro", hasta=1).status_code == 400
        pide("POST", "puente/paso", estado="fallo", hasta=0, url=url, nota="ay")
        assert pide("GET", "envios").json["envios"][0]["estado"] == "fallo"
        assert pide("POST", "envios/reintentar").json["envios"][0]["estado"] == "lanzado" and llamadas[-1] == clave
        pide("POST", "puente/paso", estado="listo", hasta=r["hasta"], url=url)
        x = pide("GET", "envios").json["envios"][0]
        assert (x["estado"], x["sha"], x["url"], x["nota"]) == ("listo", "b" * 40, url, "")
        assert c.post("/api/editor/puente/paso", json={"estado": "listo", "hasta": 1}).status_code in (401, 403)

        # Quien llama es el workflow, sin usuario: su carné tiene que valer en los dos pasos.
        monkeypatch.setattr(github, "es_nuestro", lambda autorizacion: autorizacion == "Bearer carne")
        workflow = {"Authorization": "Bearer carne"}
        assert c.post("/api/editor/puente", json={"archivos": {A: CHO + "2"}}, headers=workflow).status_code == 200
        assert c.post("/api/editor/puente/paso", json={"estado": "listo", "hasta": 1}, headers=workflow).status_code == 200
