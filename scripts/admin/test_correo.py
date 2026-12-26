#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests del correo del cantoral (correo.py), contra un Resend de juguete.

Corre con:  python scripts/admin/test_correo.py   (también vale con pytest)
"""
import json
import sys
import tempfile
import threading
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from flask import Flask, abort, jsonify  # noqa: E402

import correo  # noqa: E402

CLAVE, SOLO_ENVIA = "re_buena_1234567890", "re_envia_1234567890"
CORREO, REENVIO = "coro@example.org", "cantoral@abc.resend.app"


def uid(n):
    return f"00000000-0000-4000-8000-{n:012d}"


def mensaje(n=1, asunto="Una canción", texto="[G]Hola\nqué tal", en_html=None, para=CORREO, de="Ána Pérez <ana@example.org>", hace=0, adjuntos=(), **mas):
    return {"id": uid(n), "to": [para], "cc": [], "bcc": [], "from": "ana@example.org", "subject": asunto, "text": texto, "html": en_html,
            "created_at": (datetime.now(timezone.utc) - timedelta(days=hace, minutes=100 - n)).isoformat().replace("+00:00", "Z"),
            "headers": {"from": de}, "message_id": f"<{n}@example.org>",
            "attachments": [{"id": f"a{i}", "filename": f, "content_type": t, "size": len(b)} for i, (f, t, b) in enumerate(adjuntos)],
            "_bytes": [b for _, _, b in adjuntos], **mas}


class Resend(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def di(self, codigo, cuerpo, tipo="application/json"):
        cuerpo = cuerpo if isinstance(cuerpo, bytes) else json.dumps(cuerpo).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        s, u = self.server, urlparse(self.path)
        s.pedido.append(self.path)
        partes = u.path.strip("/").split("/")
        if partes[0] == "baja":  # la dirección firmada: sin la clave
            assert "Authorization" not in self.headers
            return self.di(200, s.correos[partes[1]]["_bytes"][int(partes[2])], "application/octet-stream")
        clave = (self.headers.get("Authorization") or "").removeprefix("Bearer ")
        if clave == SOLO_ENVIA:
            return self.di(401, {"name": "restricted_api_key", "message": "This API key is restricted to only send emails"})
        if clave != CLAVE:
            return self.di(403, {"name": "invalid_api_key", "message": "API key is invalid"})
        if s.lleno:
            s.lleno -= 1
            return self.di(429, {"name": "rate_limit_exceeded", "message": "Too many requests"})
        if len(partes) == 2:
            q = parse_qs(u.query)
            todos = sorted(s.correos.values(), key=lambda m: m["created_at"], reverse=True)
            desde = next((i + 1 for i, m in enumerate(todos) if m["id"] == q.get("after", [""])[0]), 0)
            n = min(int(q["limit"][0]), s.pagina)
            return self.di(200, {"object": "list", "has_more": len(todos) > desde + n, "data": [{"id": m["id"]} for m in todos[desde:desde + n]]})
        m = s.correos.get(partes[2])
        if not m:
            return self.di(404, {"name": "not_found", "message": "Email not found"})
        if len(partes) == 5:
            return self.di(200, {"download_url": f"http://127.0.0.1:{s.server_address[1]}/baja/{m['id']}/{partes[4][1:]}"})
        self.di(200, {k: v for k, v in m.items() if k != "_bytes"})


@contextmanager
def web(*correos, admin=True, pagina=100):
    s = ThreadingHTTPServer(("127.0.0.1", 0), Resend)
    s.correos, s.pedido, s.lleno, s.pagina = {m["id"]: m for m in correos}, [], 0, pagina
    threading.Thread(target=s.serve_forever, daemon=True).start()
    antes = correo.ARCHIVO, correo.API
    with tempfile.TemporaryDirectory() as t:
        correo.ARCHIVO, correo.API = Path(t) / "correo.json", f"http://127.0.0.1:{s.server_address[1]}"
        app = Flask("prueba")
        for n in (400, 404, 409):
            app.errorhandler(n)(lambda e: (jsonify({"error": e.description}), e.code))
        correo.register(app, lambda: None if admin else abort(403))
        try:
            c = app.test_client()
            c.resend = s
            yield c
        finally:
            correo.ARCHIVO, correo.API = antes
            s.shutdown()
            s.server_close()


def pon(c, clave=CLAVE, reenvio="abc.resend.app", correo_=CORREO):
    return c.post("/api/correo/ajustes", json={"correo": correo_, "reenvio": reenvio, "clave": clave})


def lista(c):
    return c.get("/api/correo").json["mensajes"]


def test_se_pone_probandolo_y_la_clave_no_sale():
    with web() as c:
        assert c.get("/api/correo").json == {"correo": "", "mensajes": []}
        assert c.get(f"/api/correo/{uid(1)}").status_code == 409
        assert pon(c, "abcd efgh ijkl mnop").status_code == 400
        assert pon(c, reenvio=CORREO).status_code == 400
        solo = pon(c, SOLO_ENVIA)
        assert solo.status_code == 502 and "Full access" in solo.json["error"]
        assert "no reconoce" in pon(c, "re_mala_1234567890").json["error"]
        assert c.get("/api/correo/ajustes").json == {"correo": "", "reenvio": ""}
        assert pon(c).json == {"correo": CORREO, "reenvio": REENVIO}
        assert c.get("/api/correo/ajustes").json == {"correo": CORREO, "reenvio": REENVIO}
        assert CLAVE not in c.get("/api/correo").text
        assert correo.ARCHIVO.stat().st_mode & 0o077 == 0
        # Cambiar una dirección sin volver a pegar la clave.
        assert pon(c, "", "otra@abc.resend.app").json["reenvio"] == "otra@abc.resend.app"
        assert c.post("/api/correo/ajustes", json={"correo": ""}).json == {"correo": "", "reenvio": ""}
        assert "clave" not in correo.ARCHIVO.read_text()


def test_solo_lo_pone_quien_administra():
    with web(admin=False) as c:
        assert pon(c).status_code == 403


def test_lista_lo_ultimo_primero_y_cada_uno_se_baja_una_vez():
    with web(mensaje(3), mensaje(8, "=?utf-8?q?Canci=C3=B3n?=", None, "<style>p{}</style><p>Sol &amp; La</p><p>dos</p>")) as c:
        pon(c)
        ms = lista(c)
        assert [m["uid"] for m in ms] == [uid(8), uid(3)]
        assert (ms[0]["asunto"], ms[0]["texto"]) == ("Canción", "Sol & La\ndos")
        assert (ms[1]["de"], ms[1]["correo"], ms[1]["texto"]) == ("Ána Pérez", "ana@example.org", "[G]Hola\nqué tal")
        c.resend.pedido.clear()
        assert lista(c) == ms and len(c.resend.pedido) == 1


def test_varias_paginas_y_resend_agobiado():
    with web(*[mensaje(n) for n in range(1, 8)], pagina=3) as c:
        pon(c)
        c.resend.lleno = 1
        assert len(lista(c)) == 7


def test_lo_de_otros_no_se_ve():
    reenviado = mensaje(3, para="lista@example.org", headers={"from": "a@b.org", "X-Forwarded-For": f"{CORREO} {REENVIO}"})
    with web(mensaje(1, para="facturas@abc.resend.app"), mensaje(2, para=REENVIO), reenviado, mensaje(4, para=f"no{CORREO}")) as c:
        pon(c)
        assert [m["uid"] for m in lista(c)] == [uid(3), uid(2)]
        assert c.get(f"/api/correo/{uid(1)}").status_code == 404
        assert c.get(f"/api/correo/{uid(1)}/adjunto/0").status_code == 404
        # Si se cambia la dirección, lo que se dejó fuera se vuelve a mirar.
        pon(c, "", "facturas@abc.resend.app")
        assert uid(1) in [m["uid"] for m in lista(c)]


def test_adjuntos():
    pdf = b"%PDF-1.4\n" + bytes(range(256)) * 400
    with web(mensaje(1, adjuntos=[("Canción ñ.pdf", "application/pdf", pdf), ("a.html", "text/html", b"<script>1</script>"), (None, "image/png", b"x")])) as c:
        pon(c)
        m = lista(c)[0]
        assert m["adjuntos"][0] == {"n": 0, "nombre": "Canción ñ.pdf", "tipo": "application/pdf"} and m["adjuntos"][2]["nombre"] == "adjunto-3.png"
        r = c.get(f"/api/correo/{uid(1)}/adjunto/0")
        assert r.data == pdf and r.content_type == "application/pdf" and r.headers["Content-Disposition"].startswith("attachment")
        assert c.get(f"/api/correo/{uid(1)}/adjunto/1").content_type == "application/octet-stream"
        assert c.get(f"/api/correo/{uid(1)}/adjunto/5").status_code == 404
        assert c.get(f"/api/correo/{uid(99)}").status_code == 404


def test_texto_largo_y_lo_que_resend_ya_ha_borrado():
    largo = "la " * 9000
    with web(mensaje(1, texto=largo), mensaje(2, texto=largo, hace=29.99, adjuntos=[("a.pdf", "application/pdf", b"%PDF")])) as c:
        pon(c)
        m = lista(c)[0]
        assert not m["entero"] and len(m["texto"]) == correo.TEXTO_GUARDADO
        assert len(c.get(f"/api/correo/{uid(1)}").json["texto"]) == len(largo.strip())
        c.resend.correos.clear()
        assert [x["uid"] for x in lista(c)] == [uid(1), uid(2)], "se quedan aunque Resend los borre"
        assert c.get(f"/api/correo/{uid(1)}").json["texto"]
        assert "30 días" in c.get(f"/api/correo/{uid(2)}/adjunto/0").json["error"]
        antes, correo.DURAN = correo.DURAN, 86_400_000
        try:
            assert [x["caducado"] for x in lista(c)] == [False, True]
        finally:
            correo.DURAN = antes


def test_confirmar_la_redireccion_de_gmail():
    bueno, malo = "https://mail-settings.google.com/mail/vf-%5BANGj-abc%5D-x_1", "https://mail.google.com.malo.example/mail/vf-1"
    google = "Gmail Team <forwarding-noreply@google.com>"
    with web(mensaje(1, texto=f"Haz clic:\n\n{bueno}\n\nSi no: https://mail-settings.google.com/mail/uf-1", para=REENVIO, de=google),
             mensaje(2, texto=malo, de=google), mensaje(3, texto=bueno)) as c:
        pon(c)
        assert [m.get("confirmar") for m in lista(c)] == [None, None, bueno]


def test_foto_enorme_encoge():
    from PIL import Image
    import io
    import os
    im = Image.frombytes("RGB", (2400, 2400), os.urandom(2400 * 2400 * 3))
    b = io.BytesIO()
    im.save(b, "PNG")
    datos, tipo = correo._cuadra(b.getvalue(), "image/png")
    assert tipo == "image/jpeg" and len(datos) < len(b.getvalue())


def test_hecho():
    with web(mensaje(3)) as c:
        pon(c)
        m = lista(c)[0]
        assert not m["hecho"]
        c.post(f"/api/correo/{uid(3)}/hecho", json={"id": m["id"], "hecho": True})
        assert lista(c)[0]["hecho"]
        c.post(f"/api/correo/{uid(3)}/hecho", json={"id": m["id"], "hecho": False})
        assert not lista(c)[0]["hecho"]


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_") and callable(f):
            f()
            print("ok", k)
