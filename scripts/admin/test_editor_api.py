#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de la API del editor nuevo (/api/editor/*).

Corre con:  python scripts/admin/test_editor_api.py   (también vale con pytest)

Publicar usa git de verdad en un repositorio temporal con su «GitHub» al lado
(otro repositorio en el disco). Las letras son inventadas.
"""
import json
import os
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import server  # noqa: E402

A = "songs/A. Entrada (de) [prueba]/01.hola_dios.cho"
B = "songs/A. Entrada (de) [prueba]/02.adiós.cho"
CHO = "{title: Hola}\n[G]Hola\n"


def git(donde, *args):
    r = subprocess.run(["git", "-c", "user.name=x", "-c", "user.email=x@example.org", *args],
                       cwd=donde, capture_output=True, text=True, check=True)
    return r.stdout


@contextmanager
def repo():
    """Un repositorio con remoto, y el servidor apuntando a él."""
    with tempfile.TemporaryDirectory() as t:
        remoto, mio, otro = Path(t) / "remoto.git", Path(t) / "mio", Path(t) / "otro"
        git(t, "init", "-q", "--bare", "-b", "main", str(remoto))
        git(t, "clone", "-q", str(remoto), str(mio))
        for ruta, texto in {A: CHO, B: CHO.replace("Hola", "Adiós"), "songs/indice.json": "{}\n",
                            "songs/tags.json": "{}\n", "packs/eventos.json": "{}\n"}.items():
            (mio / ruta).parent.mkdir(parents=True, exist_ok=True)
            (mio / ruta).write_text(texto, encoding="utf-8")
        for k, v in (("user.name", "x"), ("user.email", "x@example.org")):
            git(mio, "config", k, v)
        git(mio, "checkout", "-q", "-B", "main")
        git(mio, "add", "-A")
        git(mio, "commit", "-qm", "inicio")
        git(mio, "push", "-q", "-u", "origin", "main")
        git(t, "clone", "-q", str(remoto), str(otro))
        antes = server.REPO_DIR, server.SONGS_DIR, server.IGNORED_FILE
        app = server.Flask("prueba")
        server.REPO_DIR, server.SONGS_DIR = mio, mio / "songs"
        server.IGNORED_FILE = mio / "scripts/admin/import-ignored.json"
        try:
            server.editor_api.register(app, server)
            yield mio, otro, app.test_client()
        finally:
            server.REPO_DIR, server.SONGS_DIR, server.IGNORED_FILE = antes


def publica(c, *cambios):
    return c.post("/api/editor/publicar", json={
        "mensaje": "prueba", "cambios": [{"path": p, "antes": a, "texto": t} for p, a, t in cambios]})


def test_publicar_cambia_crea_y_borra_en_un_commit():
    with repo() as (mio, otro, c):
        nueva = "songs/A. Entrada (de) [prueba]/03.nueva.cho"
        fantasma = "songs/A. Entrada (de) [prueba]/09.fantasma.cho"
        r = publica(c, (A, CHO, CHO + "más\n"), (B, CHO.replace("Hola", "Adiós"), None),
                    (nueva, None, CHO), (fantasma, None, None))
        assert r.status_code == 200, r.json
        assert r.json["commit"] and r.json["subido"], r.json
        git(otro, "pull", "-q")
        assert (otro / A).read_text(encoding="utf-8") == CHO + "más\n"
        assert (otro / nueva).exists() and not (otro / B).exists()
        assert git(otro, "log", "--format=%s", "-1").strip() == "prueba"


def test_no_se_lleva_lo_que_otro_tenga_a_medias():
    with repo() as (mio, _otro, c):
        (mio / B).write_text("{title: A medias}\n", encoding="utf-8")
        assert publica(c, (A, CHO, CHO + "x\n")).json["commit"]
        assert B.split("/")[-1][:3] in git(mio, "-c", "core.quotepath=off", "status", "--porcelain")


def test_si_choca_no_escribe_nada():
    with repo() as (mio, _otro, c):
        r = publica(c, (A, "{title: Vieja}\n", "{title: Mía}\n"), (B, CHO.replace("Hola", "Adiós"), None))
        assert r.status_code == 409
        assert r.json["conflictos"] == [{"path": A, "texto": CHO}]
        assert (mio / B).exists() and (mio / A).read_text(encoding="utf-8") == CHO


def test_junta_lo_que_haya_subido_otro():
    with repo() as (_mio, otro, c):
        git(otro, "config", "user.name", "y")
        git(otro, "config", "user.email", "y@example.org")
        (otro / B).write_text("{title: De otro}\n", encoding="utf-8")
        git(otro, "commit", "-qam", "de otro")
        git(otro, "push", "-q")
        r = publica(c, (A, CHO, CHO + "mía\n")).json
        assert r["subido"], r
        assert r["archivos"][B] == "{title: De otro}\n"


def test_solo_se_escribe_lo_del_cantoral():
    with repo() as (mio, _otro, c):
        for mala in ("scripts/admin/server.py", "songs/../x.cho", "../fuera.cho", ".env", "songs/A. X/.git/x.cho", 7):
            assert publica(c, (mala, None, CHO)).status_code == 400, mala
        assert publica(c, (A, CHO, "sin título\n")).status_code == 400
        assert publica(c, ("songs/tags.json", "{}\n", "{roto")).status_code == 400
        assert git(mio, "status", "--porcelain") == ""


def test_historial_sigue_a_la_que_cambia_de_numero():
    with repo() as (_mio, _otro, c):
        despues = A.replace("01.", "05.")
        publica(c, (A, CHO, None), (despues, None, CHO))
        vs = c.get("/api/editor/historial", query_string={"path": despues}).json["versiones"]
        assert [v["en"] for v in vs] == [despues, A]
        t = c.get("/api/editor/historial", query_string={"path": despues, "version": vs[1]["version"], "en": A}).json
        assert t["texto"] == CHO


def test_la_prueba_publica_no_deja_escribir():
    os.environ["CANTORAL_PRUEBA"] = "1"
    try:
        with repo() as (mio, _otro, c):
            assert c.get("/api/editor/estado").json["modo"] == "prueba"
            assert publica(c, (A, CHO, CHO + "x\n")).status_code == 403
            assert c.post("/api/song/ai-correct", json={}).status_code == 403
            assert c.get("/api/peticiones").status_code == 403
            assert c.post("/api/song/fetch-url", json={"url": "http://127.0.0.1/x"}).status_code == 403
            assert (mio / A).read_text(encoding="utf-8") == CHO
    finally:
        del os.environ["CANTORAL_PRUEBA"]


if __name__ == "__main__":
    for nombre, f in list(globals().items()):
        if nombre.startswith("test_"):
            f()
            print("✓", nombre)
