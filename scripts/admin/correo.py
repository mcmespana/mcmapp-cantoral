#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El correo del cantoral: lo que se manda a su dirección sale en el Buzón.

La cuenta es una de la organización (Google Workspace, @movimientoconsolacion.com),
un usuario de verdad: un alias o un grupo no tienen bandeja que leer. El
administrador tiene que dejar que use IMAP con cualquier programa y la
verificación en dos pasos. Una de Gmail normal también vale.

Se lee por IMAP con una contraseña de aplicación, que se pone en Ajustes y no se
devuelve nunca. Aquí no se guarda ningún mensaje ni se toca nada en la cuenta (ni
siquiera quedan como leídos): solo se apunta cuáles están hechos.

  GET  /api/correo                        los últimos, sin adjuntos
  GET  /api/correo/<uid>                  uno, con todo su texto
  GET  /api/correo/<uid>/adjunto/<n>      un adjunto
  POST /api/correo/<uid>/hecho            {hecho: bool, id: Message-ID}
  GET  /api/correo/ajustes                {correo}
  POST /api/correo/ajustes                {correo, clave}: prueba y guarda; vacío, lo quita
                                          (administradores)

Los mensajes los puede mandar cualquiera: el texto va siempre como texto y los
adjuntos, para descargar.
"""
from __future__ import annotations

import email
import email.policy
import html
import imaplib
import io
import os
import re
import ssl
import time
from contextlib import contextmanager
from email.message import EmailMessage
from pathlib import Path
from typing import Dict, Iterator, List, Tuple
from urllib.parse import quote

from flask import Response, abort, g, jsonify, request

import base

ARCHIVO = Path(os.environ.get("CANTORAL_CORREO") or Path(__file__).resolve().parent / ".correo.json")
SERVIDOR = "imap.gmail.com"
CORREO_RX = re.compile(r"^[^@\s\"\\]+@[^@\s\"\\]+\.[^@\s\"\\]+$")
ULTIMOS = 40
PRIMERO = 40_000     # lo que se baja de cada uno para la lista: cabeceras y principio del texto
TEXTO_MAX = 60_000
ADJUNTO_MAX = 4_300_000  # Vercel no deja responder más de 4,5 MB
HECHOS_GUARDADOS = 1000

_doc = base.Documento("correo", lambda: ARCHIVO)


class Fallo(RuntimeError):
    pass


def _conecta() -> imaplib.IMAP4:
    return imaplib.IMAP4_SSL(SERVIDOR, ssl_context=ssl.create_default_context(), timeout=20)


def _por_que(dicho: str) -> str:
    """Lo que ha contestado Google al entrar, con lo que hay que hacer."""
    if re.search(r"not enabled for IMAP|IMAP access is disabled", dicho, re.I):
        return ("Esa cuenta no tiene permitido el IMAP. Se activa en la consola de administración de Google: "
                "Aplicaciones, Google Workspace, Gmail, Acceso del usuario final.")
    if re.search(r"web.?login|web browser", dicho, re.I):
        return "Google quiere que entres una vez en esa cuenta con el navegador. Hazlo y prueba otra vez."
    return ("Google no acepta ese correo con esa contraseña. Tiene que ser una contraseña de aplicación, "
            "de 16 letras, creada desde esa misma cuenta.")


@contextmanager
def buzon(correo: str, clave: str) -> Iterator[imaplib.IMAP4]:
    """La bandeja de entrada, abierta solo para mirar."""
    try:
        m = _conecta()
    except OSError as e:
        raise Fallo("Ahora mismo no llego a Gmail. Prueba en un minuto.") from e
    try:
        try:
            m.login(correo, clave)
        except imaplib.IMAP4.error as e:
            raise Fallo(_por_que(str(e))) from e
        m.select("INBOX", readonly=True)
        yield m
    except (imaplib.IMAP4.error, OSError) as e:
        raise Fallo("Gmail ha cortado la conexión. Prueba otra vez.") from e
    finally:
        try:
            m.logout()
        except (imaplib.IMAP4.error, OSError):
            pass


def _pide(m: imaplib.IMAP4, uids: str, que: str) -> List[Tuple[str, bytes]]:
    """[(uid, contenido)] de un UID FETCH con una sola parte."""
    ok, datos = m.uid("FETCH", uids, f"(UID {que})")
    if ok != "OK":
        raise Fallo("Gmail no me ha dado los mensajes.")
    r = []
    for d in datos:
        if isinstance(d, tuple):
            uid = re.search(rb"UID (\d+)", d[0])
            if uid:
                r.append((uid[1].decode(), d[1]))
    return r


def _de_html(t: str) -> str:
    t = re.sub(r"(?is)<(script|style|head)\b.*?</\1\s*>", "", t)
    t = re.sub(r"\s+", " ", t)
    t = re.sub(r"(?i)<br\s*/?>|</(?:p|div|li|tr|h\d)\s*>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]*>", "", t)).replace("\xa0", " ")
    return "\n".join(x.strip() for x in t.split("\n"))


def _contenido(p: EmailMessage) -> str:
    try:
        return str(p.get_content())
    except (LookupError, UnicodeError, ValueError, KeyError):
        return (p.get_payload(decode=True) or b"").decode("utf-8", "replace")


def _partes(m: EmailMessage) -> Tuple[str, List[EmailMessage]]:
    """El texto y lo que trae pegado. Las imágenes metidas en el texto también cuentan."""
    plano, en_html, adjuntos = [], [], []
    for p in m.walk():
        if p.is_multipart():
            continue
        tipo = p.get_content_type()
        if p.get_filename() or p.get_content_disposition() == "attachment" or not tipo.startswith("text/"):
            adjuntos.append(p)
        elif tipo == "text/html":
            en_html.append(_contenido(p))
        else:
            plano.append(_contenido(p))
    texto = "\n".join(plano) if any(x.strip() for x in plano) else "\n".join(map(_de_html, en_html))
    texto = re.sub(r"\n{3,}", "\n\n", texto.replace("\r\n", "\n").replace("\x00", "")).strip()
    return texto, adjuntos


def _cabecera(m: EmailMessage, k: str) -> str:
    try:
        v = str(m.get(k) or "")
    except (ValueError, IndexError, AttributeError):  # cabeceras mal hechas
        return ""
    return re.sub(r"\s+", " ", v).strip()[:300]


def _nombre(p: EmailMessage, n: int) -> str:
    nombre = re.sub(r"[\x00-\x1f/\\]", "", p.get_filename() or "").strip()[:120]
    return nombre or f"adjunto-{n + 1}.{p.get_content_subtype().replace('plain', 'txt')[:8]}"


def leer(uid: str, crudo: bytes, entero: bool) -> dict:
    m = email.message_from_bytes(crudo, policy=email.policy.default)
    quien, correo = email.utils.parseaddr(_cabecera(m, "From"))
    try:
        cuando = int(email.utils.parsedate_to_datetime(_cabecera(m, "Date")).timestamp() * 1000)
    except (ValueError, TypeError, OverflowError):
        cuando = None
    texto, adjuntos = _partes(m)  # type: ignore[arg-type]
    return {"uid": uid, "id": _cabecera(m, "Message-ID") or f"uid:{uid}", "de": quien or correo, "correo": correo,
            "asunto": _cabecera(m, "Subject"), "cuando": cuando,
            "texto": texto[:TEXTO_MAX], "entero": entero or len(crudo) < PRIMERO,
            "adjuntos": [{"n": n, "nombre": _nombre(p, n), "tipo": p.get_content_type()} for n, p in enumerate(adjuntos)]}


def _cuadra(datos: bytes, tipo: str) -> Tuple[bytes, str]:
    """Una foto que no cabe en la respuesta, más pequeña."""
    if len(datos) <= ADJUNTO_MAX:
        return datos, tipo
    if tipo.startswith("image/"):
        try:
            from PIL import Image, ImageOps
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(datos))).convert("RGB")
            im.thumbnail((2576, 2576))
            b = io.BytesIO()
            im.save(b, "JPEG", quality=85)
            return b.getvalue(), "image/jpeg"
        except (OSError, ValueError, ImportError):
            pass
    abort(413, "Ese adjunto pesa demasiado para traerlo. Ábrelo en Gmail.")


def register(app, solo_admin) -> None:
    def cuenta() -> Dict[str, str]:
        d = _doc.leer()
        if not d.get("correo"):
            abort(409, "Todavía no hay ningún correo puesto.")
        return d

    def uno(uid: str) -> bytes:
        d = cuenta()
        with buzon(d["correo"], d["clave"]) as m:
            r = _pide(m, uid, "BODY.PEEK[]")
        if not r:
            abort(404, "Ese correo ya no está.")
        return r[0][1]

    @app.errorhandler(Fallo)
    def fallo(e):
        return jsonify({"error": str(e)}), 502

    @app.route("/api/correo")
    def correo_lista():
        d = _doc.leer()
        if not d.get("correo"):
            return jsonify({"correo": "", "mensajes": []})
        hechos = d.get("hechos") or {}
        with buzon(d["correo"], d["clave"]) as m:
            ok, r = m.uid("SEARCH", None, "ALL")
            uids = (r[0] or b"").decode().split()[-ULTIMOS:] if ok == "OK" else []
            crudos = _pide(m, ",".join(uids), f"BODY.PEEK[]<0.{PRIMERO}>") if uids else []
        ms = [leer(u, c, False) for u, c in crudos]
        for x in ms:
            x["hecho"] = x["id"] in hechos
        return jsonify({"correo": d["correo"], "mensajes": sorted(ms, key=lambda x: int(x["uid"]), reverse=True)})

    @app.route("/api/correo/<int:uid>")
    def correo_uno(uid: int):
        return jsonify(leer(str(uid), uno(str(uid)), True))

    @app.route("/api/correo/<int:uid>/adjunto/<int:n>")
    def correo_adjunto(uid: int, n: int):
        _, adjuntos = _partes(email.message_from_bytes(uno(str(uid)), policy=email.policy.default))  # type: ignore[arg-type]
        if n >= len(adjuntos):
            abort(404, "Ese adjunto no está.")
        p = adjuntos[n]
        cuerpo = p.get_payload(decode=True) or b""
        datos, tipo = _cuadra(cuerpo, p.get_content_type())
        return Response(datos, content_type=tipo if re.fullmatch(r"image/(?!svg)[\w.+-]+|application/pdf|audio/[\w.+-]+", tipo) else "application/octet-stream",
                        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(_nombre(p, n))}",
                                 "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"})

    @app.route("/api/correo/<int:uid>/hecho", methods=["POST"])
    def correo_hecho(uid: int):
        b = request.get_json(silent=True) or {}
        ident = str(b.get("id") or "")[:300]
        if not ident:
            abort(400, "Falta cuál")
        cuenta()
        with _doc.cambiar() as d:
            hechos = d.setdefault("hechos", {})
            if b.get("hecho"):
                hechos[ident] = {"por": (g.get("yo") or {}).get("nombre") or "", "cuando": int(time.time())}
            else:
                hechos.pop(ident, None)
            for k in sorted(hechos, key=lambda k: hechos[k]["cuando"])[:-HECHOS_GUARDADOS]:
                del hechos[k]
        return jsonify({"ok": True})

    @app.route("/api/correo/ajustes")
    def correo_ajustes():
        return jsonify({"correo": _doc.leer().get("correo") or ""})

    @app.route("/api/correo/ajustes", methods=["POST"])
    def correo_poner():
        solo_admin()
        b = request.get_json(silent=True) or {}
        correo = str(b.get("correo") or "").strip()
        clave = re.sub(r"\s", "", str(b.get("clave") or ""))  # Google la enseña en grupos de cuatro
        if not correo:
            with _doc.cambiar() as d:
                d.pop("correo", None)
                d.pop("clave", None)
            return jsonify({"correo": ""})
        if not CORREO_RX.match(correo) or not clave.isascii() or not clave.isprintable():
            abort(400, "Revisa el correo y la contraseña.")
        if not re.fullmatch(r"[a-zA-Z]{16}", clave):
            abort(400, "La contraseña de aplicación son 16 letras. La de la cuenta de Google no vale.")
        with buzon(correo, clave):
            pass
        with _doc.cambiar() as d:
            d.update(correo=correo, clave=clave)
        return jsonify({"correo": correo})
