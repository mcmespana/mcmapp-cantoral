#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de traer villancicos en el editor nuevo: el Word al día y 2008 con IA.

  python -m pytest scripts/admin/test_fuentes_api.py

Lo del Word necesita un Postgres de pruebas: ver test_base.py.
"""
import json
import os
import sys
import threading
import time
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import server  # noqa: E402  (el primero: pone scripts/ en el camino)
import base  # noqa: E402
import fuentes_api as fa  # noqa: E402
import villancicos_api as va  # noqa: E402
import villancicos_docx as vd  # noqa: E402

INDICE = json.loads((vd.VILLANCICOS_DIR / "cantoral-2008.json").read_text(encoding="utf-8"))
HOJA = next(p for p in INDICE["pages"] if len({s["title"] for s in p["songs"]}) > 1)
UNO, DOS = list(dict.fromkeys(s["title"] for s in HOJA["songs"]))[:2]


@pytest.fixture
def cliente(monkeypatch, tmp_path):
    import ai_review
    monkeypatch.setattr(ai_review, "is_configured", lambda: True)
    monkeypatch.setattr(server.editor_api, "en_la_nube", lambda: True)
    monkeypatch.setattr(fa, "_lecturas", base.Documento("lecturas", lambda: tmp_path / "lecturas.json"))
    monkeypatch.setattr(server, "_ADMIN_USERS", {})
    monkeypatch.setattr(server.acceso, "ARCHIVO", tmp_path / "nadie")
    return server.app.test_client()


def pide(c, *titulos):
    r = c.post("/api/editor/lecturas", json={"paginas": [{"pagina": HOJA["page"], "titulos": list(titulos)}]})
    return r.status_code, (r.json or {}).get("lecturas")


def test_lo_leido_queda_apuntado_y_no_se_paga_dos_veces(cliente, monkeypatch):
    pedidas = []

    def lee(_srv, pagina, titulos, _pdf, **_k):
        pedidas.append((pagina, titulos))
        return [{"song": {"text": "Sol        Re\nCanta la noche", "doubts": ["¿Re o Re7?"]}, "uploads": []} if t == UNO
                else {"error": "La IA no la ha encontrado en la página."} for t in titulos]
    monkeypatch.setattr(va, "read_page", lee)
    ok, l = pide(cliente, UNO, DOS)
    k1, k2 = f"{HOJA['page']}|{UNO}", f"{HOJA['page']}|{DOS}"
    assert ok == 200 and l[k1]["estado"] == "lista" and "[" in l[k1]["cho"] and l[k1]["dudas"] == ["¿Re o Re7?"]
    assert l[k2]["estado"] == "fallo" and "encontrado" in l[k2]["nota"]
    # La que ya está no se vuelve a leer; la que falló, sí.
    pide(cliente, UNO, DOS)
    assert pedidas == [(HOJA["page"], [UNO, DOS]), (HOJA["page"], [DOS])]
    assert k1 in cliente.get("/api/editor/lecturas").json["lecturas"]
    assert k1 not in cliente.post("/api/editor/lecturas/quita", json={"claves": [k1]}).json["lecturas"]


def test_en_el_nas_lee_un_hilo_y_se_contesta_enseguida(cliente, monkeypatch):
    sigue = threading.Event()
    monkeypatch.setattr(server.editor_api, "en_la_nube", lambda: False)

    def lee(_srv, _pagina, titulos, _pdf, **_k):
        sigue.wait(5)
        return [{"song": {"text": "La la"}} for _ in titulos]
    monkeypatch.setattr(va, "read_page", lee)
    k = f"{HOJA['page']}|{UNO}"
    assert pide(cliente, UNO)[1][k]["estado"] in ("espera", "leyendo")
    sigue.set()
    for _ in range(100):
        if cliente.get("/api/editor/lecturas").json["lecturas"][k]["estado"] == "lista":
            return
        time.sleep(0.05)
    raise AssertionError("no acaba")


def test_si_se_rompe_a_medias_no_se_queda_leyendo(cliente, monkeypatch):
    monkeypatch.setattr(va, "read_page", lambda *a, **k: 1 / 0)
    ok, l = pide(cliente, UNO)
    k = f"{HOJA['page']}|{UNO}"
    assert ok == 200 and l[k]["estado"] == "fallo"
    with fa._lecturas.cambiar() as d:
        d[k] = {"estado": "leyendo", "cuando": time.time() - fa.CORTE - 1}
    assert cliente.get("/api/editor/lecturas").json["lecturas"][k]["estado"] == "fallo"


def test_solo_canciones_del_indice(cliente):
    assert pide(cliente, "Inventada")[0] == 400
    assert pide(cliente)[0] == 400


def test_leer_una_pagina_reparte_por_titulo(monkeypatch):
    import song_reader as sr
    monkeypatch.setattr(sr, "prepare_upload", lambda *a: (b"", ""))
    monkeypatch.setattr(sr, "read_files", lambda *a, **k: {"songs": [{"title": DOS, "text": "b"}, {"title": UNO, "text": "a"}]})
    r = va.read_page(server, 1, [UNO, DOS, "Zzz qqq"], lambda _n: b"")
    assert [x.get("song", {}).get("text") for x in r] == ["a", "b", None] and "error" in r[2]


@pytest.mark.skipif(not os.environ.get("PRUEBA_DATABASE_URL"), reason="sin PRUEBA_DATABASE_URL")
def test_el_word_de_la_nube_y_el_del_repositorio(base_limpia, monkeypatch, tmp_path):
    bueno = vd.find_docx().read_bytes()
    monkeypatch.setattr(base, "temporal", lambda n: tmp_path / n)
    monkeypatch.setattr(vd, "NUEVO", None)
    app = server.Flask("x")
    fa.register(app, server)
    c = app.test_client()
    baja = {"data": bueno}
    monkeypatch.setattr(va, "baja_google_doc", lambda _u: baja["data"])
    assert c.post("/api/editor/word", json={"url": "x"}).json == {"unchanged": True}
    baja["data"] = b"PK nada"
    assert c.post("/api/editor/word", json={"url": "x"}).status_code == 400
    baja["data"] = otro_igual(bueno)
    assert c.post("/api/editor/word", json={"url": "x"}).json["songs"] > 5
    for p in tmp_path.glob("*.docx"):
        p.unlink()  # otro servidor, sin nada en su disco
    fa.trae_word()
    assert vd.find_docx().read_bytes() == baja["data"]
    # En el repositorio cambia: manda ese.
    monkeypatch.setattr(fa, "_del_repo", lambda: "otro")
    fa.trae_word()
    assert vd.NUEVO is None


def otro_igual(datos: bytes) -> bytes:
    """El mismo documento con otros bytes."""
    import io
    import zipfile
    b = io.BytesIO(datos)
    with zipfile.ZipFile(b, "a") as z:
        z.writestr("nota.txt", "x")
    return b.getvalue()
