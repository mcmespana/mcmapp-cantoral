#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de quién entra (acceso.py). Google es de mentira.

Corre con:  python scripts/admin/test_acceso.py   (también vale con pytest)
"""
import base64
import json
import sys
import tempfile
import time
import urllib.parse
from contextlib import contextmanager
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import acceso  # noqa: E402
import ai_review  # noqa: E402
import server  # noqa: E402

CLAVE = "una clave larga"
BASIC = {"Authorization": "Basic " + base64.b64encode("ana:secreto".encode()).decode()}


@contextmanager
def puerta(del_servidor=None):
    antes = acceso.ARCHIVO, server._ADMIN_USERS, ai_review.SETTINGS_PATH
    with tempfile.TemporaryDirectory() as t:
        acceso.ARCHIVO, server._ADMIN_USERS = Path(t) / "usuarios.json", del_servidor or {}
        ai_review.SETTINGS_PATH = Path(t) / "ajustes.json"
        acceso._fallos.clear()
        try:
            yield server.app.test_client
        finally:
            acceso.ARCHIVO, server._ADMIN_USERS, ai_review.SETTINGS_PATH = antes


def entra(cliente, usuario, clave=CLAVE):
    return cliente.post("/api/acceso/entrar", json={"usuario": usuario, "clave": clave})


def con_admin(nuevo):
    """Un administrador ya dentro, dado de alta como el primero."""
    c = nuevo()
    r = c.post("/api/acceso/usuarios", json={"nombre": "Ana Ruiz", "correo": "Ana@example.org", "clave": CLAVE})
    assert r.status_code == 200, r.get_json()
    return c


def test_sin_usuarios_esta_abierto_y_el_primero_cierra():
    with puerta() as nuevo:
        c = nuevo()
        assert c.get("/api/ai/status").status_code == 200
        assert c.get("/api/acceso").get_json()["abierto"] is True
        assert c.post("/api/acceso/usuarios", json={"nombre": "Ana"}).status_code == 400  # sin contraseña, no
        r = c.post("/api/acceso/usuarios", json={"nombre": "Ana", "clave": CLAVE, "rol": "editor"})
        assert r.get_json()["usuario"]["rol"] == "admin"
        # quien lo crea sigue dentro; los demás, fuera
        assert c.get("/api/acceso").get_json()["yo"]["usuario"] == "ana"
        otro = nuevo()
        assert otro.get("/api/ai/status").status_code == 401
        assert otro.get("/").status_code == 302 and otro.get("/").headers["Location"] == "/nuevo/?ir=/"
        assert otro.get("/nuevo/").status_code == 200 and otro.get("/api/health").status_code == 200


def test_entrar_por_usuario_o_correo_y_salir():
    with puerta() as nuevo:
        con_admin(nuevo)
        c = nuevo()
        assert entra(c, "ana.ruiz", "otra cosa").status_code == 401
        assert entra(c, "nadie").status_code == 401
        r = entra(c, " ANA@example.org ")
        assert r.status_code == 200
        galleta = r.headers["Set-Cookie"]
        assert "HttpOnly" in galleta and "SameSite=Lax" in galleta and "Secure" not in galleta
        assert c.get("/api/ai/status").status_code == 200
        c.post("/api/acceso/salir")
        assert c.get("/api/ai/status").status_code == 401
        r = c.post("/api/acceso/entrar", json={"usuario": "ana.ruiz", "clave": CLAVE},
                   headers={"X-Forwarded-Proto": "https"})
        assert "Secure" in r.headers["Set-Cookie"]


def test_los_del_servidor_siguen_entrando():
    with puerta({"ana": "secreto"}) as nuevo:
        c = nuevo()
        assert c.get("/api/ai/status", headers=BASIC).status_code == 200
        assert c.get("/api/ai/status").status_code == 401
        assert entra(c, "ana", "secreto").get_json()["yo"]["rol"] == "admin"
        assert c.get("/api/ai/status").status_code == 200
        # al salir, no vale la Basic auth que recuerde el navegador
        c.post("/api/acceso/salir")
        assert c.get("/api/ai/status", headers=BASIC).status_code == 401
        # y si cambia la contraseña en el servidor, la sesión se acaba
        entra(c, "ana", "secreto")
        server._ADMIN_USERS = {"ana": "otra"}
        assert c.get("/api/ai/status").status_code == 401


def test_la_clave_no_se_guarda_ni_sale():
    with puerta() as nuevo:
        c = con_admin(nuevo)
        assert CLAVE not in acceso.ARCHIVO.read_text(encoding="utf-8")
        assert acceso.ARCHIVO.stat().st_mode & 0o077 == 0
        huella = json.loads(acceso.ARCHIVO.read_text(encoding="utf-8"))["usuarios"]["ana.ruiz"]["clave"]
        assert huella not in c.get("/api/acceso/usuarios").get_data(as_text=True)


def test_invitacion_de_un_solo_uso():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        r = admin.post("/api/acceso/usuarios", json={"nombre": "Luis", "rol": "editor"}).get_json()
        codigo = r["codigo"]
        assert codigo and r["usuario"]["clave"] is False
        c = nuevo()
        assert entra(c, "luis", "").status_code == 401  # sin contraseña puesta no se entra
        assert c.get("/api/acceso/invitacion", query_string={"c": codigo}).get_json()["nombre"] == "Luis"
        assert c.post("/api/acceso/estrenar", json={"codigo": codigo, "clave": "corta"}).status_code == 400
        assert c.post("/api/acceso/estrenar", json={"codigo": codigo, "clave": CLAVE}).status_code == 200
        assert c.get("/api/acceso").get_json()["yo"]["usuario"] == "luis"
        assert nuevo().post("/api/acceso/estrenar", json={"codigo": codigo, "clave": CLAVE}).status_code == 404
        assert c.get("/api/acceso/invitacion", query_string={"c": codigo + "x"}).status_code == 404


def test_un_editor_no_toca_usuarios_ni_claves():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        admin.post("/api/acceso/usuarios", json={"nombre": "Luis", "clave": CLAVE})
        c = nuevo()
        entra(c, "luis")
        assert c.get("/api/acceso/usuarios").status_code == 403
        assert c.post("/api/acceso/usuarios", json={"nombre": "Eva"}).status_code == 403
        assert c.put("/api/acceso/usuarios/luis", json={"rol": "admin"}).status_code == 403
        assert c.delete("/api/acceso/usuarios/ana.ruiz").status_code == 403
        assert c.post("/api/acceso/google", json={}).status_code == 403
        assert c.post("/api/ai/settings", json={"key": ""}).status_code == 403
        assert c.post("/api/ai/settings", json={"effort": "low"}).status_code == 200


def test_quitar_el_acceso_echa_al_momento():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        admin.post("/api/acceso/usuarios", json={"nombre": "Luis", "clave": CLAVE})
        c = nuevo()
        entra(c, "luis")
        admin.put("/api/acceso/usuarios/luis", json={"activo": False})
        assert c.get("/api/ai/status").status_code == 401 and entra(c, "luis").status_code == 401
        admin.put("/api/acceso/usuarios/luis", json={"activo": True, "clave": "una clave nueva"})
        assert entra(c, "luis").status_code == 401 and entra(c, "luis", "una clave nueva").status_code == 200
        admin.delete("/api/acceso/usuarios/luis")
        assert c.get("/api/ai/status").status_code == 401


def test_nadie_se_deja_fuera():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        for cambio in ({"activo": False}, {"rol": "editor"}):
            assert admin.put("/api/acceso/usuarios/ana.ruiz", json=cambio).status_code == 409
        assert admin.delete("/api/acceso/usuarios/ana.ruiz").status_code == 409
        # repetidos, ni por usuario ni por correo
        assert admin.post("/api/acceso/usuarios", json={"usuario": "ana.ruiz"}).status_code == 409
        assert admin.post("/api/acceso/usuarios", json={"nombre": "Eva", "correo": "ana@example.org"}).status_code == 409
        assert admin.post("/api/acceso/usuarios", json={"usuario": "../x"}).status_code == 400


def test_cambiar_la_mia():
    with puerta() as nuevo:
        c, otro = con_admin(nuevo), nuevo()
        entra(otro, "ana.ruiz")
        assert c.post("/api/acceso/clave", json={"actual": "no", "nueva": "otra bien larga"}).status_code == 403
        assert c.post("/api/acceso/clave", json={"actual": CLAVE, "nueva": "otra bien larga"}).status_code == 200
        assert c.get("/api/ai/status").status_code == 200       # yo sigo dentro
        assert otro.get("/api/ai/status").status_code == 401    # las demás sesiones, no


def test_frena_los_intentos():
    with puerta() as nuevo:
        con_admin(nuevo)
        c = nuevo()
        yo, otra = {"X-Forwarded-For": "1.1.1.1"}, {"X-Forwarded-For": "2.2.2.2"}
        manda = lambda h: c.post("/api/acceso/entrar", json={"usuario": "ana.ruiz", "clave": "no"}, headers=h)
        assert [manda(yo).status_code for _ in range(10)] == [401] * 8 + [429] * 2
        assert manda(otra).status_code == 401


def test_archivo_roto_no_abre_la_puerta():
    with puerta() as nuevo:
        con_admin(nuevo)
        acceso.ARCHIVO.write_text("{", encoding="utf-8")
        c = nuevo()
        server.app.testing = False
        assert c.get("/api/ai/status").status_code == 500


def test_un_post_desde_otra_web_no_vale():
    with puerta({"ana": "secreto"}) as nuevo:
        h = {**BASIC, "Sec-Fetch-Site": "cross-site"}
        assert nuevo().post("/api/ai/settings", json={}, headers=h).status_code == 403


# ─────────── Google ─────────── #

ID = "123-abc.apps.googleusercontent.com"


def con_google(admin):
    r = admin.post("/api/acceso/google", json={"id": ID, "secreto": "s", "url": "https://cantoral.example.org"})
    assert r.status_code == 200, r.get_json()


def vuelve(cliente, correo, ir="/api/acceso/google/ir", **mal):
    """Hace el viaje entero, con Google contestando `correo`."""
    r = cliente.get(ir)
    q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(r.headers["Location"]).query))
    assert q["redirect_uri"] == "https://cantoral.example.org/api/acceso/google/vuelta"
    datos = {"iss": "https://accounts.google.com", "aud": ID, "exp": time.time() + 60, "nonce": q["nonce"],
             "email": correo, "email_verified": True, **mal}
    trozo = base64.urlsafe_b64encode(json.dumps(datos).encode()).decode().rstrip("=")
    pedido = {}
    antes = acceso._pide_google
    acceso._pide_google = lambda d: pedido.update(d) or {"id_token": f"x.{trozo}.y"}
    try:
        return cliente.get("/api/acceso/google/vuelta", query_string={"code": "c", "state": mal.get("state", q["state"])})
    finally:
        acceso._pide_google = antes


def test_google_solo_deja_entrar_a_los_dados_de_alta():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        assert nuevo().get("/api/acceso/google/ir").status_code == 404
        con_google(admin)
        assert "secreto" not in admin.get("/api/acceso/usuarios").get_json()
        c = nuevo()
        assert vuelve(c, "ANA@example.org").headers["Location"] == "/nuevo/"
        assert c.get("/api/acceso").get_json()["yo"]["usuario"] == "ana.ruiz"
        c = nuevo()
        assert vuelve(c, "nadie@example.org").headers["Location"] == "/nuevo/?fallo=sin-cuenta"
        assert c.get("/api/ai/status").status_code == 401


def test_google_en_vercel_vuelve_a_la_direccion_por_la_que_se_entro(monkeypatch):
    with puerta() as nuevo:
        con_google(con_admin(nuevo))
        monkeypatch.setenv("VERCEL", "1")
        for sitio in ("cantoraladmin.example.org", "otra.example.org"):
            c = nuevo()
            pide = {"base_url": f"https://{sitio}"}
            ida = urllib.parse.urlsplit(c.get("/api/acceso/google/ir", **pide).headers["Location"])
            assert dict(urllib.parse.parse_qsl(ida.query))["redirect_uri"] == f"https://{sitio}/api/acceso/google/vuelta"
            # El editor es la web entera: «/nuevo/» allí no existe.
            assert c.get("/api/acceso/google/vuelta", **pide).headers["Location"] == "/?fallo=google"


def test_google_rechaza_lo_que_no_cuadra():
    with puerta() as nuevo:
        con_google(con_admin(nuevo))
        for mal in ({"aud": "otra"}, {"nonce": "otro"}, {"exp": 1}, {"iss": "https://malo.example"},
                    {"email_verified": False}, {"state": "otro"}):
            c = nuevo()
            assert vuelve(c, "ana@example.org", **mal).headers["Location"] == "/nuevo/?fallo=google", mal
            assert c.get("/api/ai/status").status_code == 401


def test_google_con_invitacion_se_queda_el_correo():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        con_google(admin)
        codigo = admin.post("/api/acceso/usuarios", json={"nombre": "Luis"}).get_json()["codigo"]
        ir = "/api/acceso/google/ir?" + urllib.parse.urlencode({"c": codigo})
        c = nuevo()
        assert vuelve(c, "luis@example.org", ir).headers["Location"] == "/nuevo/"
        assert c.get("/api/acceso").get_json()["yo"]["correo"] == "luis@example.org"
        # el enlace ya está usado: otro correo no se cuela con él
        assert vuelve(nuevo(), "otro@example.org", ir).headers["Location"] == "/nuevo/?fallo=sin-cuenta"


COMUN = {"nombre": "Cantoral", "usuario": "cantoral", "clave": "la de todos", "comun": True}


def test_el_usuario_comun_solo_propone_y_lo_cuida_un_administrador():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        assert admin.post("/api/acceso/usuarios", json={**COMUN, "clave": ""}).status_code == 400
        u = admin.post("/api/acceso/usuarios", json={**COMUN, "rol": "admin", "correo": "x@example.org"}).get_json()["usuario"]
        assert (u["rol"], u["correo"], u["comun"]) == ("colaborador", "", True)
        assert admin.post("/api/acceso/usuarios", json={**COMUN, "usuario": "otro"}).status_code == 409  # uno solo
        assert admin.put("/api/acceso/usuarios/cantoral", json={"rol": "editor"}).status_code == 409
        assert admin.put("/api/acceso/usuarios/cantoral", json={"correo": "x@example.org"}).status_code == 409
        assert admin.post("/api/acceso/usuarios/cantoral/invitacion").status_code == 409
        c = nuevo()
        assert entra(c, "cantoral", "la de todos").status_code == 200
        assert c.post("/api/acceso/clave", json={"actual": "la de todos", "nueva": "ahora es mía"}).status_code == 403
        assert c.get("/api/acceso/usuarios").status_code == 403
        assert c.post("/api/acceso/usuarios", json={"nombre": "Yo", "clave": CLAVE}).status_code == 403
        # al cambiarle la contraseña salen todos los que estaban con ella
        assert admin.put("/api/acceso/usuarios/cantoral", json={"clave": "otra de todos"}).status_code == 200
        assert c.get("/api/acceso").get_json()["yo"] is None


def test_del_comun_a_uno_propio():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        admin.post("/api/acceso/usuarios", json=COMUN)
        assert nuevo().post("/api/acceso/mio", json={"nombre": "Leo", "clave": CLAVE}).status_code == 401
        assert admin.post("/api/acceso/mio", json={"nombre": "Leo", "clave": CLAVE}).status_code == 403
        c = nuevo()
        entra(c, "cantoral", "la de todos")
        assert c.post("/api/acceso/mio", json={"nombre": "Leo", "clave": "corta"}).status_code == 400
        assert c.post("/api/acceso/mio", json={"nombre": "Ana Ruiz", "clave": CLAVE}).status_code == 409
        yo = c.post("/api/acceso/mio", json={"nombre": "Leo", "clave": CLAVE, "rol": "admin"}).get_json()["yo"]
        assert (yo["usuario"], yo["rol"], yo["comun"], yo["nueva"]) == ("leo", "colaborador", False, True)
        assert c.get("/api/acceso").get_json()["yo"]["usuario"] == "leo"
        assert c.post("/api/acceso/mio", json={"nombre": "Otra", "clave": CLAVE}).status_code == 403
        assert entra(nuevo(), "leo").status_code == 200
        # al darle permiso para editar deja de ser nueva
        assert admin.put("/api/acceso/usuarios/leo", json={"rol": "editor"}).get_json()["usuario"]["nueva"] is False


def test_las_cuentas_propias_tienen_tope():
    antes, acceso.PROPIAS_AL_DIA = acceso.PROPIAS_AL_DIA, 2
    try:
        with puerta() as nuevo:
            con_admin(nuevo).post("/api/acceso/usuarios", json=COMUN)
            for nombre, codigo in (("Uno", 200), ("Dos", 200), ("Tres", 429)):
                c = nuevo()
                entra(c, "cantoral", "la de todos")
                assert c.post("/api/acceso/mio", json={"nombre": nombre, "clave": CLAVE}).status_code == codigo
    finally:
        acceso.PROPIAS_AL_DIA = antes


def test_del_comun_a_google():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        con_google(admin)
        admin.post("/api/acceso/usuarios", json=COMUN)

        def con(correo, nombre=""):
            c = nuevo()
            entra(c, "cantoral", "la de todos")
            assert vuelve(c, correo, "/api/acceso/google/ir?" + urllib.parse.urlencode({"nombre": nombre})).headers["Location"] == "/nuevo/"
            return c.get("/api/acceso").get_json()["yo"]

        yo = con("leo.gil@example.org", "Leo")
        assert (yo["usuario"], yo["nombre"], yo["correo"], yo["rol"]) == ("leo", "Leo", "leo.gil@example.org", "colaborador")
        assert con("otro@example.org", "Leo")["usuario"] == "leo2"
        assert con("mar.sol@example.org")["usuario"] == "mar.sol"
        assert con("ana@example.org", "Leo")["usuario"] == "ana.ruiz"  # ya tenía cuenta: la suya


def test_vincular_google_a_mi_cuenta():
    with puerta() as nuevo:
        admin = con_admin(nuevo)
        con_google(admin)
        admin.post("/api/acceso/usuarios", json=COMUN)
        admin.post("/api/acceso/usuarios", json={"nombre": "Luis", "clave": CLAVE})
        ir = "/api/acceso/google/ir?enlaza=1"
        c = nuevo()
        entra(c, "luis")
        assert vuelve(c, "ana@example.org", ir).headers["Location"] == "/nuevo/?fallo=otra-cuenta"
        assert vuelve(c, "luis@example.org", ir).headers["Location"] == "/nuevo/?hecho=google"
        assert c.get("/api/acceso").get_json()["yo"]["correo"] == "luis@example.org"
        d = nuevo()
        vuelve(d, "luis@example.org")
        assert d.get("/api/acceso").get_json()["yo"]["usuario"] == "luis"
        comun = nuevo()
        entra(comun, "cantoral", "la de todos")
        assert vuelve(comun, "x@example.org", ir).headers["Location"] == "/nuevo/?fallo=google"


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_"):
            f()
            print("ok", k)
