#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El correo del cantoral: lo que se manda a su dirección sale en el Buzón.

La cuenta de la organización reenvía a una dirección de Resend (`algo.resend.app`,
sin tocar los DNS), y de ahí se lee con su API. No se usa el IMAP de Google: sus
cuentas no dejan crear contraseñas de aplicación. El original se queda en Google.

La clave de Resend tiene que ser «Full access»: la de solo enviar no deja leer lo
recibido. Se pone en Ajustes y no se devuelve nunca. Resend borra lo recibido a los
30 días, así que el texto se guarda aquí al verlo por primera vez; los adjuntos, no.

  GET  /api/correo                        los últimos
  GET  /api/correo/<uid>                  uno, con todo su texto
  GET  /api/correo/<uid>/adjunto/<n>      un adjunto
  POST /api/correo/<uid>/hecho            {hecho: bool, id: Message-ID}
  GET  /api/correo/ajustes                {correo, reenvio}
  POST /api/correo/ajustes                {correo, reenvio, clave?}: prueba y guarda; vacío, lo quita
                                          (administradores)

Los mensajes los puede mandar cualquiera: el texto va siempre como texto y los
adjuntos, para descargar.
"""
from __future__ import annotations

import html
import io
import json
import os
import re
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from email.errors import HeaderParseError
from email.header import decode_header, make_header
from email.utils import parseaddr
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from urllib.parse import quote

from flask import Response, abort, g, jsonify, request

import base

ARCHIVO = Path(os.environ.get("CANTORAL_CORREO") or Path(__file__).resolve().parent / ".correo.json")
API = "https://api.resend.com"
CORREO_RX = re.compile(r"^[^@\s\"\\<>,]+@[^@\s\"\\<>,]+\.[^@\s\"\\<>,]+$")
UID = "<string(length=36):uid>"
UID_RX = re.compile(r"[0-9a-f-]{36}")
ULTIMOS = 60           # los que se enseñan
NUEVOS = 60            # los que se bajan de una vez: Resend deja 10 peticiones por segundo
GUARDADOS = 300
TEXTO_GUARDADO = 20_000
TEXTO_MAX = 60_000
DURAN = 30 * 86_400_000    # lo que Resend guarda lo recibido
ADJUNTO_MAX = 4_300_000    # Vercel no deja responder más de 4,5 MB
ADJUNTO_BAJA = 45_000_000
HECHOS_GUARDADOS = 1000
# El correo con el que Gmail pide confirmar una redirección.
CONFIRMA_RX = re.compile(r"https://(?:mail|mail-settings)\.google\.com/mail/(?:u/\d+/)?vf-[^\s<>\"']+")

_doc = base.Documento("correo", lambda: ARCHIVO)
_mensajes = base.Documento("correo_mensajes", lambda: ARCHIVO.with_name(".correo-mensajes.json"))


class Fallo(RuntimeError):
    pass


class NoEsta(Fallo):
    pass


def _por_que(codigo: int, nombre: str, dicho: str) -> str:
    """Lo que ha contestado Resend, con lo que hay que hacer."""
    if "only send" in dicho:
        return "Esa clave de Resend solo sirve para enviar. Crea otra con «Full access»."
    if codigo in (401, 403) or "api_key" in nombre:
        return "Resend no reconoce esa clave. Copia una entera, con «Full access»."
    if codigo == 429:
        return "Resend dice que son demasiadas peticiones seguidas. Prueba en un minuto."
    return f"Resend ha fallado ({codigo}). Prueba otra vez en un rato."


def _abre(req: urllib.request.Request, tope: int) -> bytes:
    with urllib.request.urlopen(req, timeout=20) as r:
        datos = r.read(tope + 1)
    if len(datos) > tope:
        abort(413, "Ese adjunto pesa demasiado para traerlo. Ábrelo en el correo.")
    return datos


def _pide(clave: str, ruta: str) -> dict:
    req = urllib.request.Request(API + ruta, headers={"Authorization": f"Bearer {clave}", "User-Agent": "cantoral-editor"})
    for vez in range(4):
        try:
            return json.loads(_abre(req, ADJUNTO_BAJA))
        except urllib.error.HTTPError as e:
            if e.code == 429 and vez < 3:
                time.sleep(1.1)
                continue
            try:
                d = json.loads(e.read(5000))
            except (ValueError, OSError):
                d = {}
            d = d if isinstance(d, dict) else {}
            if e.code == 404:
                raise NoEsta("Ese correo ya no está en Resend: los guarda 30 días. El original sigue en Google.") from e
            raise Fallo(_por_que(e.code, str(d.get("name") or ""), str(d.get("message") or ""))) from e
        except (OSError, ValueError) as e:
            raise Fallo("Ahora mismo no llego a Resend. Prueba en un minuto.") from e
    raise AssertionError


def _de_html(t: str) -> str:
    t = re.sub(r"(?is)<(script|style|head)\b.*?</\1\s*>", "", t)
    t = re.sub(r"\s+", " ", t)
    t = re.sub(r"(?i)<br\s*/?>|</(?:p|div|li|tr|h\d)\s*>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]*>", "", t)).replace("\xa0", " ")
    return "\n".join(x.strip() for x in t.split("\n"))


def _una(v: object, tope: int = 300) -> str:
    """Una cabecera en una línea, también si viene codificada."""
    t = str(v or "")
    if "=?" in t:
        try:
            t = str(make_header(decode_header(t)))
        except (HeaderParseError, LookupError, UnicodeError, ValueError):
            pass
    return re.sub(r"\s+", " ", t.replace("\x00", "")).strip()[:tope]


def _nombre(a: dict, n: int) -> str:
    nombre = re.sub(r"[\x00-\x1f/\\]", "", _una(a.get("filename")))[:120].strip()
    return nombre or f"adjunto-{n + 1}.{str(a.get('content_type') or 'txt').split('/')[-1].replace('plain', 'txt')[:8]}"


def _cuando(m: dict) -> int:
    try:
        # Python 3.10 no entiende la «Z».
        return int(datetime.fromisoformat(re.sub(r"Z$", "+00:00", str(m.get("created_at")))).timestamp() * 1000)
    except ValueError:
        return int(time.time() * 1000)


def _es_nuestro(m: dict, d: Dict[str, str]) -> bool:
    """La cuenta de Resend puede recibir correo de otras cosas: ese no se enseña."""
    para = " ".join(str(x) for k in ("to", "cc", "bcc", "received_for") for x in (m.get(k) or []))
    para += " " + " ".join(str(v) for k, v in (m.get("headers") or {}).items()
                           if re.fullmatch(r"(?:delivered|(?:x-)?(?:forwarded|original))-(?:to|for)|x-gm-original-to", str(k), re.I))
    dirs = set(re.findall(r"[^\s<>,;\"'\[\]]+@[^\s<>,;\"'\[\]]+", para.lower()))
    return bool(dirs & {d["correo"].lower(), d["reenvio"].lower()})


def leer(m: dict) -> dict:
    """Un correo de Resend, como lo enseña el Buzón."""
    quien, correo = parseaddr(_una((m.get("headers") or {}).get("from") or m.get("from")))
    texto = str(m.get("text") or "")
    if not texto.strip():
        texto = _de_html(str(m.get("html") or ""))
    texto = re.sub(r"\n{3,}", "\n\n", texto.replace("\r\n", "\n").replace("\x00", "")).strip()[:TEXTO_MAX]
    r = {"uid": str(m["id"]), "id": _una(m.get("message_id")) or f"uid:{m['id']}", "de": quien or correo, "correo": correo,
         "asunto": _una(m.get("subject")), "cuando": _cuando(m), "texto": texto, "entero": True,
         "adjuntos": [{"n": n, "nombre": _nombre(a, n), "tipo": _una(a.get("content_type"), 100).lower() or "application/octet-stream",
                       "clave": str(a.get("id") or "")} for n, a in enumerate(m.get("attachments") or [])]}
    enlace = CONFIRMA_RX.search(texto) if correo.lower() == "forwarding-noreply@google.com" else None
    if enlace:
        r["confirmar"] = enlace[0]
    return r


def _fuera(m: dict) -> dict:
    """Como sale al navegador. Pasados los 30 días, los adjuntos ya no se pueden bajar."""
    caducado = m["cuando"] < time.time() * 1000 - DURAN
    return {**m, "entero": m["entero"] or caducado, "caducado": caducado,
            "adjuntos": [{k: v for k, v in a.items() if k != "clave"} for a in m["adjuntos"]]}


def _al_dia(d: Dict[str, str]) -> List[dict]:
    """Baja lo que haya nuevo y devuelve los guardados, el último primero."""
    antes = _mensajes.leer().get("ms") or {}
    ids: List[str] = []
    ruta = "/emails/receiving?limit=100"
    while len(ids) < NUEVOS:
        r = _pide(d["clave"], ruta)
        pagina = [str(x["id"]) for x in r.get("data") or [] if UID_RX.fullmatch(str(x.get("id")))]
        sin_ver = [x for x in pagina if x not in antes]
        ids += sin_ver
        if not r.get("has_more") or not pagina or not sin_ver:
            break
        ruta = f"/emails/receiving?limit=100&after={pagina[-1]}"

    def baja(uid: str) -> Optional[Tuple[str, dict]]:
        try:
            m = _pide(d["clave"], f"/emails/receiving/{uid}?html_format=cid")
        except NoEsta:
            return None
        if not _es_nuestro(m, d):
            return uid, {"ajeno": True, "cuando": _cuando(m)}
        x = leer(m)
        x["entero"] = len(x["texto"]) <= TEXTO_GUARDADO
        x["texto"] = x["texto"][:TEXTO_GUARDADO]
        return uid, x

    if ids:
        with ThreadPoolExecutor(4) as hilos:
            nuevos = dict(x for x in hilos.map(baja, ids[:NUEVOS]) if x)
        with _mensajes.cambiar() as doc:
            ms = doc.setdefault("ms", {})
            ms.update(nuevos)
            for k in sorted(ms, key=lambda k: ms[k]["cuando"])[:-GUARDADOS]:
                del ms[k]
            antes = dict(ms)
    return sorted((m for m in antes.values() if not m.get("ajeno")), key=lambda m: m["cuando"], reverse=True)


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
    abort(413, "Ese adjunto pesa demasiado para traerlo. Ábrelo en el correo.")


def register(app, solo_admin) -> None:
    def cuenta() -> Dict[str, str]:
        d = _doc.leer()
        if not d.get("reenvio"):
            abort(409, "Todavía no hay ningún correo puesto.")
        return d

    def guardado(uid: str) -> dict:
        """Solo se da lo que ya ha pasado por la lista: así no se cuela nada ajeno."""
        cuenta()
        m = (_mensajes.leer().get("ms") or {}).get(uid)
        if not m or m.get("ajeno"):
            abort(404, "Ese correo ya no está.")
        return m

    @app.errorhandler(Fallo)
    def fallo(e):
        return jsonify({"error": str(e)}), 502

    @app.route("/api/correo")
    def correo_lista():
        d = _doc.leer()
        if not d.get("reenvio"):
            return jsonify({"correo": "", "mensajes": []})
        hechos = d.get("hechos") or {}
        return jsonify({"correo": d["correo"], "mensajes": [{**_fuera(m), "hecho": m["id"] in hechos} for m in _al_dia(d)[:ULTIMOS]]})

    @app.route(f"/api/correo/{UID}")
    def correo_uno(uid: str):
        m = guardado(uid)
        if not m["entero"]:
            try:
                m = leer(_pide(cuenta()["clave"], f"/emails/receiving/{uid}?html_format=cid"))
            except NoEsta:
                pass
        return jsonify(_fuera(m))

    @app.route(f"/api/correo/{UID}/adjunto/<int:n>")
    def correo_adjunto(uid: str, n: int):
        adjuntos = guardado(uid)["adjuntos"]
        if n >= len(adjuntos):
            abort(404, "Ese adjunto no está.")
        a = adjuntos[n]
        donde = str(_pide(cuenta()["clave"], f"/emails/receiving/{uid}/attachments/{quote(a['clave'], safe='')}").get("download_url") or "")
        if not donde.startswith("https://") and not API.startswith("http://127.0.0.1"):
            raise Fallo("Resend no me ha dado ese adjunto.")
        try:
            cuerpo = _abre(urllib.request.Request(donde, headers={"User-Agent": "cantoral-editor"}), ADJUNTO_BAJA)
        except OSError as e:
            raise Fallo("No he podido bajar ese adjunto. Prueba otra vez.") from e
        datos, tipo = _cuadra(cuerpo, a["tipo"])
        return Response(datos, content_type=tipo if re.fullmatch(r"image/(?!svg)[\w.+-]+|application/pdf|audio/[\w.+-]+", tipo) else "application/octet-stream",
                        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(a['nombre'])}",
                                 "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"})

    @app.route(f"/api/correo/{UID}/hecho", methods=["POST"])
    def correo_hecho(uid: str):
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
        d = _doc.leer()
        return jsonify({"correo": d.get("correo") or "", "reenvio": d["reenvio"]} if d.get("reenvio") else {"correo": "", "reenvio": ""})

    @app.route("/api/correo/ajustes", methods=["POST"])
    def correo_poner():
        solo_admin()
        b = request.get_json(silent=True) or {}
        correo = str(b.get("correo") or "").strip()
        if not correo:
            with _doc.cambiar() as d:
                for k in ("correo", "reenvio", "clave"):
                    d.pop(k, None)
            with _mensajes.cambiar() as d:
                d.clear()
            return jsonify({"correo": "", "reenvio": ""})
        # Resend enseña «algo.resend.app», y vale cualquier nombre delante.
        reenvio = str(b.get("reenvio") or "").strip().lower().lstrip("@")
        reenvio = reenvio if "@" in reenvio else f"cantoral@{reenvio}"
        antes = _doc.leer()
        clave = str(b.get("clave") or "").strip() or (antes.get("clave") if antes.get("reenvio") else "") or ""
        if not CORREO_RX.match(correo) or not CORREO_RX.match(reenvio):
            abort(400, "Revisa las direcciones.")
        if correo.lower() == reenvio:
            abort(400, "La dirección de Resend tiene que ser otra: la que acaba en resend.app.")
        if not re.fullmatch(r"re_[\w-]{10,200}", clave):
            abort(400, "La clave de Resend empieza por «re_».")
        _pide(clave, "/emails/receiving?limit=1")
        with _doc.cambiar() as d:
            d.update(correo=correo, reenvio=reenvio, clave=clave)
        if (antes.get("correo"), antes.get("reenvio")) != (correo, reenvio):
            # Lo que se dejó fuera con otra dirección puede ser ahora nuestro.
            with _mensajes.cambiar() as d:
                d["ms"] = {k: m for k, m in (d.get("ms") or {}).items() if not m.get("ajeno")}
        return jsonify({"correo": correo, "reenvio": reenvio})
