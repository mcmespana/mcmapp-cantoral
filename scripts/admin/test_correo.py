#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests del correo del cantoral (correo.py), contra un servidor IMAP de juguete.

Corre con:  python scripts/admin/test_correo.py   (también vale con pytest)
"""
import imaplib
import re
import socketserver
import sys
import tempfile
import threading
from contextlib import contextmanager
from email.message import EmailMessage
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from flask import Flask, abort, jsonify  # noqa: E402

import correo  # noqa: E402

CLAVE = "abcd efgh ijkl mnop"


def mensaje(asunto="Una canción", texto="[G]Hola\nqué tal", en_html="", adjunto=None, n=1):
    m = EmailMessage()
    m["From"], m["To"], m["Subject"] = "Ána Pérez <ana@example.org>", "coro@example.org", asunto
    m["Date"], m["Message-ID"] = "Thu, 24 Dec 2026 10:00:00 +0100", f"<{n}@example.org>"
    if texto:
        m.set_content(texto)
    if en_html:
        (m.add_alternative if texto else m.set_content)(en_html, subtype="html")
    if adjunto:
        nombre, tipo, datos = adjunto
        m.add_attachment(datos, maintype=tipo.split("/")[0], subtype=tipo.split("/")[1], filename=nombre)
    return m.as_bytes().replace(b"\n", b"\r\n")


class Imap(socketserver.StreamRequestHandler):
    def handle(self):
        s = self.server
        di = lambda t: self.wfile.write(t if isinstance(t, bytes) else t.encode() + b"\r\n")
        di("* OK listo")
        for linea in self.rfile:
            tag, orden = linea.decode().strip().split(" ", 1)
            s.ordenes.append(orden)
            if orden.startswith("LOGIN"):
                if orden != 'LOGIN coro@gmail.com "abcdefghijklmnop"':
                    di(f"{tag} NO [AUTHENTICATIONFAILED] Invalid credentials")
                    continue
            elif orden == "CAPABILITY":
                di("* CAPABILITY IMAP4rev1")
            elif orden.startswith("EXAMINE"):
                di(f"* {len(s.correos)} EXISTS")
            elif orden.startswith("UID SEARCH"):
                di("* SEARCH " + " ".join(str(u) for u in s.correos))
            elif orden.startswith("UID FETCH"):
                _, _, uids, que = orden.split(" ", 3)
                for k, u in enumerate(uids.split(","), 1):
                    if int(u) not in s.correos:
                        continue
                    c = s.correos[int(u)]
                    corte = re.search(r"<0\.(\d+)>", que)
                    c = c[: int(corte[1])] if corte else c
                    di(f"* {k} FETCH (UID {u} BODY[]{'<0>' if corte else ''} {{{len(c)}}}")
                    di(c + b")\r\n")
            elif orden == "LOGOUT":
                di("* BYE")
                di(f"{tag} OK")
                return
            di(f"{tag} OK hecho")


@contextmanager
def web(correos, admin=True):
    class S(socketserver.ThreadingTCPServer):
        daemon_threads, allow_reuse_address = True, True

    with tempfile.TemporaryDirectory() as t, S(("127.0.0.1", 0), Imap) as s:
        s.correos, s.ordenes = correos, []
        threading.Thread(target=s.serve_forever, daemon=True).start()
        antes = correo.ARCHIVO, correo._conecta
        correo.ARCHIVO = Path(t) / "correo.json"
        correo._conecta = lambda: imaplib.IMAP4("127.0.0.1", s.server_address[1], timeout=5)
        app = Flask("prueba")
        app.errorhandler(400)(lambda e: (jsonify({"error": e.description}), 400))
        correo.register(app, lambda: None if admin else abort(403))
        try:
            c = app.test_client()
            c.ordenes = s.ordenes
            yield c
        finally:
            correo.ARCHIVO, correo._conecta = antes
            s.shutdown()


def pon(c, clave=CLAVE):
    return c.post("/api/correo/ajustes", json={"correo": "coro@gmail.com", "clave": clave})


def test_se_pone_probandolo_y_la_clave_no_sale():
    with web({}) as c:
        assert c.get("/api/correo").json == {"correo": "", "mensajes": []}
        assert pon(c, "micontraseña").status_code == 400
        malo = pon(c, "zzzz zzzz zzzz zzzz")
        assert malo.status_code == 502 and "contraseña de aplicación" in malo.json["error"]
        assert c.get("/api/correo/ajustes").json == {"correo": ""}
        assert pon(c).json == {"correo": "coro@gmail.com"}
        assert c.get("/api/correo/ajustes").json == {"correo": "coro@gmail.com"}
        assert "abcdefgh" not in c.get("/api/correo").text
        assert correo.ARCHIVO.stat().st_mode & 0o077 == 0
        assert c.post("/api/correo/ajustes", json={"correo": ""}).json == {"correo": ""}
        assert "clave" not in correo.ARCHIVO.read_text()


def test_solo_lo_pone_quien_administra():
    with web({}, admin=False) as c:
        assert pon(c).status_code == 403


def test_lista_sin_tocar_nada_y_lo_ultimo_primero():
    with web({3: mensaje(n=3), 8: mensaje("Otra", "", "<style>p{}</style><p>Sol &amp; La</p><p>dos</p>", n=8)}) as c:
        pon(c)
        ms = c.get("/api/correo").json["mensajes"]
        assert [m["uid"] for m in ms] == ["8", "3"]
        assert ms[0]["texto"] == "Sol & La\ndos"
        assert (ms[1]["de"], ms[1]["correo"], ms[1]["texto"]) == ("Ána Pérez", "ana@example.org", "[G]Hola\nqué tal")
        assert not any(re.match(r"SELECT|STORE|UID STORE|EXPUNGE", o) for o in c.ordenes)
        assert all("PEEK" in o for o in c.ordenes if "FETCH" in o)


def test_adjuntos():
    pdf = b"%PDF-1.4\n" + bytes(range(256)) * 400
    with web({1: mensaje(adjunto=("Canción ñ.pdf", "application/pdf", pdf)), 2: mensaje(adjunto=("a.html", "text/html", b"<script>1</script>"), n=2)}) as c:
        pon(c)
        m = c.get("/api/correo/1").json
        assert m["entero"] and m["adjuntos"] == [{"n": 0, "nombre": "Canción ñ.pdf", "tipo": "application/pdf"}]
        r = c.get("/api/correo/1/adjunto/0")
        assert r.data == pdf and r.content_type == "application/pdf" and r.headers["Content-Disposition"].startswith("attachment")
        assert c.get("/api/correo/2/adjunto/0").content_type == "application/octet-stream"
        assert c.get("/api/correo/1/adjunto/5").status_code == 404
        assert c.get("/api/correo/99").status_code == 404
        # En la lista solo se baja el principio, y se dice que falta.
        assert [x["entero"] for x in c.get("/api/correo").json["mensajes"]] == [True, False]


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
    with web({3: mensaje(n=3)}) as c:
        pon(c)
        m = c.get("/api/correo").json["mensajes"][0]
        assert not m["hecho"]
        c.post("/api/correo/3/hecho", json={"id": m["id"], "hecho": True})
        assert c.get("/api/correo").json["mensajes"][0]["hecho"]
        c.post("/api/correo/3/hecho", json={"id": m["id"], "hecho": False})
        assert not c.get("/api/correo").json["mensajes"][0]["hecho"]


def test_por_que_no_entra():
    dice = correo._por_que
    assert "consola de administración" in dice("[ALERT] Your account is not enabled for IMAP use. (Failure)")
    assert "navegador" in dice("[ALERT] Please log in via your web browser: https://support.google.com/mail (Failure)")
    assert "contraseña de aplicación" in dice("[ALERT] Application-specific password required")
    assert "contraseña de aplicación" in dice("[AUTHENTICATIONFAILED] Invalid credentials (Failure)")


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_") and callable(f):
            f()
            print("ok", k)
