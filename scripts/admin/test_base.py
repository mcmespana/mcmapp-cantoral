#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de la base de datos. Necesitan un Postgres de usar y tirar:

    PRUEBA_DATABASE_URL=postgresql://postgres@127.0.0.1:5544/prueba pytest scripts/admin/test_base.py

Sin esa variable se saltan. BORRA lo que haya en esa base de datos.
"""
import os
import sys
import threading
from contextlib import contextmanager
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

URL = os.environ.get("PRUEBA_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="sin PRUEBA_DATABASE_URL")

import base  # noqa: E402
import github  # noqa: E402
import server  # noqa: E402

A = "songs/A. Entrada/01.hola.cho"
B = "songs/A. Entrada/02.adios.cho"
CHO = "{title: Hola}\n[G]Hola\n"


@pytest.fixture(autouse=True)
def limpia(monkeypatch):
    import psycopg
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute("drop schema public cascade")
        c.execute("create schema public")
    monkeypatch.setenv("DATABASE_URL", URL)
    base._pozo = None
    yield
    if base._pozo:
        base._pozo.close()
        base._pozo = None


def pon(k, cambios, quien="Ana", mensaje="x"):
    """Publica sin más. Lo de verdad pasa por `mesa.py` (ver `test_mesa.py`)."""
    with base.tx(sola=True) as c:
        k._apunta(c, quien, mensaje, "editor", cambios, k._hay(c, list(cambios)))


def sin_subir():
    with base.tx() as c:
        return c.execute("select count(*) from archivos where en_github is distinct from coalesce(md5(texto), '')").fetchone()[0]


def test_historial_sigue_a_la_que_se_mueve():
    k = base.Cantoral()
    k.meter_historia([{"cuando": "2025-01-01T00:00:00Z", "quien": "x", "mensaje": "vieja", "versiones": [{"path": A, "texto": "v0"}]}])
    k.juntar_con_github({A: CHO})
    despues = "songs/B. Otra/07.hola.cho"
    pon(k, {A: None, despues: CHO + "2"}, mensaje="movida")
    vs = k.historial(despues)
    assert [(v["asunto"], v["en"]) for v in vs] == [("movida", despues), ("El cantoral que había", A), ("vieja", A)]
    assert k.version(A, vs[-1]["version"]) == "v0" and k.version(B, vs[-1]["version"]) is None and k.version(A, "x") is None
    with pytest.raises(ValueError):
        k.meter_historia([])


def test_el_puente_con_github():
    k = base.Cantoral()
    alli = {A: CHO, B: "{title: B}"}
    r = k.juntar_con_github(alli)
    assert (r["entran"], r["bajar"], sin_subir()) == (2, {}, 0)

    # Cambiado en el editor: sale, con su mensaje.
    pon(k, {A: CHO + "ana"}, "Ana", "Un acorde")
    assert sin_subir() == 1
    r = k.juntar_con_github(alli)
    assert r["bajar"] == {A: CHO + "ana"} and r["de"] == [{"quien": "Ana", "mensaje": "Un acorde"}] and not r["chocan"]
    # Si no se llegó a subir, sigue pendiente; subido, ya no.
    assert k.juntar_con_github(alli)["bajar"]
    alli[A] = CHO + "ana"
    assert k.juntar_con_github(alli) == {"entran": 0, "chocan": [], "bajar": {}, "de": []}
    assert sin_subir() == 0

    # Cambiado y borrado allí: entra.
    alli = {A: CHO + "github"}
    assert k.juntar_con_github(alli)["entran"] == 2 and k.estado()[1] == alli

    # En los dos sitios: manda el editor y lo otro queda en el historial.
    pon(k, {A: CHO + "editor"})
    r = k.juntar_con_github({A: CHO + "suyo"})
    assert r["chocan"] == [A] and r["bajar"] == {A: CHO + "editor"} and k.estado()[1][A] == CHO + "editor"
    assert CHO + "suyo" in [k.version(A, v["version"]) for v in k.historial(A)]
    assert k.juntar_con_github({A: CHO + "suyo"})["chocan"] == []  # no lo apunta otra vez

    # Borrado aquí.
    k.juntar_con_github({A: CHO + "editor"})
    pon(k, {A: None})
    assert k.juntar_con_github({A: CHO + "editor"})["bajar"] == {A: None}
    assert k.juntar_con_github({})["bajar"] == {} and sin_subir() == 0


def test_estrenar_no_repite_la_ultima_del_historial():
    k = base.Cantoral()
    k.meter_historia([{"cuando": "2025-01-01T00:00:00Z", "quien": "x", "mensaje": "vieja", "versiones": [{"path": A, "texto": CHO}]}])
    k.juntar_con_github({A: CHO, B: "{title: B}"})
    assert [v["asunto"] for v in k.historial(A)] == ["vieja"]
    assert [v["asunto"] for v in k.historial(B)] == ["El cantoral que había"]


def test_el_script_del_puente_sube_y_baja(monkeypatch, tmp_path):
    """Con git de verdad, y alguien que sube algo justo mientras tanto."""
    import subprocess
    sys.path.insert(0, str(HERE.parent))
    import puente_editor as pe

    def git(donde, *args):
        return subprocess.run(["git", "-c", "user.name=x", "-c", "user.email=x@example.org", "-c", "core.quotepath=off", *args],
                              cwd=donde, capture_output=True, text=True, check=True).stdout
    remoto, mio, otro = (tmp_path / n for n in ("remoto.git", "mio", "otro"))
    git(tmp_path, "init", "-q", "--bare", "-b", "main", str(remoto))
    git(tmp_path, "clone", "-q", str(remoto), str(mio))
    for p in (A, B):
        (mio / p).parent.mkdir(parents=True, exist_ok=True)
        (mio / p).write_text(CHO, encoding="utf-8")
    git(mio, "checkout", "-q", "-B", "main")
    git(mio, "add", "-A")
    git(mio, "commit", "-qm", "inicio")
    git(mio, "push", "-q", "-u", "origin", "main")
    git(mio, "config", "user.name", "x")
    git(mio, "config", "user.email", "x@example.org")
    git(tmp_path, "clone", "-q", str(remoto), str(otro))

    k = base.Cantoral()
    k.juntar_con_github({A: CHO, B: CHO})
    pon(k, {A: CHO + "del editor\n", "songs/A. Entrada/03.nueva.cho": CHO}, "Ana", "Una nueva")
    vueltas, envio = [], 0

    def pregunta(archivos):
        r = {**k.juntar_con_github(archivos), "hasta": envio}
        if not vueltas:
            (otro / B).write_text(CHO + "de otro\n", encoding="utf-8")
            git(otro, "commit", "-qam", "de otro")
            git(otro, "push", "-q")
        vueltas.append(r)
        return r
    monkeypatch.setattr(pe, "RAIZ", mio)
    monkeypatch.setattr(pe, "pregunta", pregunta)
    monkeypatch.setattr(pe.time, "sleep", lambda _s: None)
    salida = tmp_path / "salida"
    monkeypatch.setenv("GITHUB_OUTPUT", str(salida))
    pe.main()
    git(otro, "pull", "-q")
    alli = {p.relative_to(otro).as_posix(): p.read_text(encoding="utf-8") for p in otro.glob("songs/*/*.cho")}
    assert alli == k.estado()[1] and alli[B].endswith("de otro\n") and alli[A].endswith("del editor\n") and len(alli) == 3
    assert git(otro, "log", "--format=%s", "-2").split("\n")[:2] == ["Una nueva (Ana)", "de otro"]
    assert not any(r["chocan"] for r in vueltas)
    assert sin_subir() == 0 and salida.read_text() == "hasta=0\nsubir=si\n"
    salida.unlink()
    pe.main()  # sin nada que hacer, no hace nada
    assert salida.read_text() == "hasta=0\nsubir=no\n"
    salida.unlink()
    envio = 7  # con uno que no llegó, se vuelve a subir a las apps
    pe.main()
    assert salida.read_text() == "hasta=7\nsubir=si\n"


def test_presencia():
    p = base.Presencia("x")
    assert p.late("uno", {"nombre": "Ana"}) == []
    assert p.late("dos", {"nombre": "Leo"}) == [{"id": "uno", "nombre": "Ana"}]
    p.adios("uno")
    assert p.late("dos", {}) == []


def test_documento_no_se_pisa():
    d = base.Documento("prueba", lambda: Path("/no/existe"))

    def suma():
        for _ in range(5):
            with d.cambiar() as x:
                x["n"] = x.get("n", 0) + 1
    hilos = [threading.Thread(target=suma) for _ in range(4)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert d.leer() == {"n": 20}
    with pytest.raises(ZeroDivisionError), d.cambiar() as x:
        x["n"] = 1 / 0
    assert d.leer() == {"n": 20}


@contextmanager
def web(monkeypatch):
    """El servidor entero, como en la nube, con un administrador del servidor."""
    monkeypatch.setenv("CANTORAL_NUBE", "1")
    monkeypatch.setattr(server, "_ADMIN_USERS", {"jefe": "una clave larga"})
    app = server.Flask("nube")
    server.acceso.register(app, server)
    server.editor_api.register(app, server)
    yield app


JEFE = {"Authorization": "Basic amVmZTp1bmEgY2xhdmUgbGFyZ2E="}


def test_en_la_nube_se_entra_se_siembra_y_se_publica(monkeypatch):
    with web(monkeypatch) as app:
        c = app.test_client()
        assert c.get("/api/editor/estado").status_code == 401
        assert c.post("/api/editor/puente", json={"archivos": {A: CHO}}).status_code == 403
        historia = {"commits": [{"cuando": "2025-01-01T00:00:00Z", "quien": "x", "mensaje": "vieja", "versiones": [{"path": A, "texto": "v0"}]}]}
        assert c.post("/api/editor/historia", json=historia, headers=JEFE).json == {"metidos": 1}
        assert c.post("/api/editor/puente", json={"archivos": {A: CHO}}, headers=JEFE).json["entran"] == 1
        assert c.post("/api/editor/historia", json=historia, headers=JEFE).status_code == 409
        r = c.post("/api/acceso/usuarios", json={"nombre": "Leo", "rol": "colaborador", "clave": "otra clave larga"}, headers=JEFE)
        assert r.status_code == 200, r.json

        leo = app.test_client()
        assert leo.post("/api/acceso/entrar", json={"usuario": "leo", "clave": "otra clave larga"}).status_code == 200
        assert leo.get("/api/editor/estado").json["archivos"] == {A: CHO}
        assert leo.get("/api/acceso/usuarios").status_code == 403
        assert "comparte" not in leo.get("/api/editor/estado").json
        for ruta in ("guardar", "envios", "envios/reintentar", "github"):
            assert leo.post(f"/api/editor/{ruta}", json={}).status_code == 403
        cambio = {"path": A, "antes": CHO, "despues": CHO + "leo\n"}
        pid = leo.post("/api/editor/propuestas", json={"mensaje": "mía", "cambios": [cambio]}).json["propuesta"]["id"]

        # Quien publica la acepta: queda con lo suyo, y al publicarlo se da por hecha.
        e = c.get("/api/editor/estado", headers=JEFE).json
        r = c.post("/api/editor/guardar", headers=JEFE, json={"foto": e["foto"], "rev": e["rev"], "pon": [cambio], "quita": [], "propuestas": [pid]})
        assert r.status_code == 200, r.json
        assert leo.get("/api/editor/estado").json["archivos"] == {A: CHO}  # lo de a medias no lo ve
        assert c.post("/api/editor/publicar", headers=JEFE, json={"mensaje": "x", "cambios": []}).status_code == 409  # un editor de antes
        r = c.post("/api/editor/publicar", headers=JEFE, json={"mensaje": "vale", "foto": e["foto"], "rev": r.json["rev"], "claves": [A]})
        assert r.status_code == 200 and r.json["envio"]["estado"] == "espera", r.json
        assert leo.get("/api/editor/propuestas").json["propuestas"][0]["estado"] == "publicada"
        envio = c.get("/api/editor/envios", headers=JEFE).json["envios"][0]
        assert (envio["mensaje"], envio["quien"], envio["nota"][:17]) == ("vale (de Leo)", "jefe", "Falta la clave de") and sin_subir() == 1


def test_un_main_a_medias_no_borra_el_cantoral(monkeypatch):
    with web(monkeypatch) as app:
        c = app.test_client()
        todo = {f"songs/A. Entrada/{n:02}.x{n}.cho": CHO for n in range(40)}
        assert c.post("/api/editor/puente", json={"archivos": todo}, headers=JEFE).json["entran"] == 40
        poco = dict(list(todo.items())[:5])
        assert c.post("/api/editor/puente", json={"archivos": poco}, headers=JEFE).status_code == 409
        assert len(base.Cantoral().estado()[1]) == 40


def test_solo_entra_el_github_nuestro(monkeypatch):
    import time

    import jwt
    from cryptography.hazmat.primitives.asymmetric import rsa
    llave, otra = (rsa.generate_private_key(public_exponent=65537, key_size=2048) for _ in range(2))
    monkeypatch.setattr(github, "_clave_de", lambda _c: llave.public_key())
    bueno = {"iss": github.EMISOR, "aud": github.PARA, "sub": "x", "iat": int(time.time()), "exp": int(time.time()) + 60,
             "repository": github.REPO, "ref": "refs/heads/main",
             "workflow_ref": f"{github.REPO}/.github/workflows/{github.WORKFLOW}@refs/heads/main"}

    def vale(con=llave, **x):
        return github.es_nuestro("Bearer " + jwt.encode({**bueno, **x}, con, algorithm="RS256"))
    assert vale()
    assert not vale(con=otra)
    assert not vale(repository="otro/repo")
    assert not vale(ref="refs/heads/otra")
    assert not vale(aud="otro")
    assert not vale(exp=int(time.time()) - 60)
    assert not vale(workflow_ref=f"{github.REPO}/.github/workflows/otro.yml@refs/heads/main")
    assert not github.es_nuestro("") and not github.es_nuestro("Bearer nada")


def test_sin_base_de_datos_lo_dice(monkeypatch):
    with web(monkeypatch) as app:
        monkeypatch.setenv("DATABASE_URL", "postgresql://x@127.0.0.1:1/nada")
        r = app.test_client().get("/api/editor/estado", headers=JEFE)
        assert r.status_code == 503 and "base de datos" in r.json["error"]


@pytest.mark.parametrize("codigo, cuerpo, sale", [
    (403, b'{"error": "En la prueba no.", "prueba": true}', 0),
    (403, b'{"error": "Ese carne no vale"}', "403"),
])
def test_el_puente_no_da_error_mientras_no_hay_base(monkeypatch, codigo, cuerpo, sale):
    """Sin base de datos, fallar con cada cambio de `main` llenaría el correo de avisos."""
    import io
    import urllib.error
    sys.path.insert(0, str(HERE.parent))
    import puente_editor as pe

    def no(req, timeout=0):
        raise urllib.error.HTTPError(req.full_url, codigo, "", {}, io.BytesIO(cuerpo))
    monkeypatch.setattr(pe, "carne", lambda: "x")
    for k in ("GITHUB_SERVER_URL", "GITHUB_REPOSITORY", "GITHUB_RUN_ID"):
        monkeypatch.setenv(k, "x")
    monkeypatch.setattr(pe.urllib.request, "urlopen", no)
    with pytest.raises(SystemExit) as e:
        pe.pregunta({A: CHO})
    assert e.value.code == 0 if sale == 0 else sale in str(e.value.code)


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
