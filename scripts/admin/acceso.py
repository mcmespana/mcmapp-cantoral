#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Quién entra: usuarios con contraseña o con Google, y la sesión.

Hay dos clases de usuario:

  - Los del servidor, de CANTORAL_ADMIN_USERS («user1:pass1,user2:pass2»). Son
    administradores y no se tocan desde la web. También valen por Basic auth.
  - Los que se dan de alta en Ajustes, en `.usuarios.json` (fuera de git, solo
    con la huella de la contraseña) o en la base de datos. Rol `admin` (todo),
    `editor` (todo menos los usuarios y las claves) o `colaborador` (propone
    cambios, y los publica otro; lo que no puede lo corta `editor_api`).

Sin ninguno de los dos no se pide nada: es el uso en local. Con base de datos se
pide siempre, porque está en internet. La sesión es una
cookie firmada que lleva la versión del usuario: al cambiar su contraseña o
quitarle el acceso, las sesiones abiertas dejan de valer.

  GET  /api/acceso                       quién soy y qué formas hay de entrar
  POST /api/acceso/entrar                {usuario, clave}
  POST /api/acceso/salir
  POST /api/acceso/clave                 {actual, nueva}: la mía
  POST /api/acceso/mio                   {nombre, usuario, clave}: del común, a uno propio
  GET  /api/acceso/invitacion?c=         de quién es un enlace de invitación
  POST /api/acceso/estrenar              {codigo, clave}: aceptarlo
  GET  /api/acceso/google/ir y /vuelta   entrar con Google
  POST /api/acceso/google                {id, secreto, url}   (administradores)
  *    /api/acceso/usuarios[/<id>[/invitacion]]              (administradores)

Con Google solo entra quien ya está dado de alta con ese correo, quien llega
con una invitación, o quien viene del usuario común.

El usuario común (`comun`) es uno para repartir: lo pone un administrador, solo
propone, y a quien entra con él se le ofrece crearse el suyo, que también empieza
proponiendo. Su contraseña la sabe mucha gente: por eso no puede cambiarla ni
vincularse a nada, y tiene un tope de cuentas al día.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from contextlib import contextmanager
from pathlib import Path
from typing import Dict, Optional

from flask import Flask, Response, abort, g, jsonify, redirect, request
from itsdangerous import BadSignature, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

import base
import coros

ARCHIVO = Path(os.environ.get("CANTORAL_USUARIOS") or Path(__file__).resolve().parent / ".usuarios.json")
COOKIE = "cantoral"
COOKIE_GOOGLE = "cantoral_google"
COOKIE_FUERA = "cantoral_fuera"  # ha salido: no vale la Basic auth que recuerde el navegador
DIAS = 86400
SESION = 60 * DIAS
INVITACION = 7 * DIAS
ROLES = ("admin", "editor", "colaborador")
CLAVE_MIN = 8
CLAVE_MAX = 200
PROPIAS_AL_DIA = 30
RECIENTE = 14 * DIAS
USUARIO_RX = re.compile(r"^[a-z0-9][a-z0-9._-]{1,39}$")
CORREO_RX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
GOOGLE_ID_RX = re.compile(r"^[\w.-]+\.apps\.googleusercontent\.com$")

# Lo que se sirve sin sesión: el editor compilado (el repositorio es público) y
# lo que hace falta para entrar.
PUBLICAS = {"/api/health", "/api/catalogo", "/mcm-sheet.js", "/favicon.ico", "/nuevo"}
SIN_SESION = {"/api/acceso", "/api/acceso/entrar", "/api/acceso/salir", "/api/acceso/invitacion",
              "/api/acceso/estrenar", "/api/acceso/google/ir", "/api/acceso/google/vuelta",
              "/api/editor/puente", "/api/editor/puente/paso"}  # el puente mira él quién llama

def _inicio() -> str:
    """Dónde está el editor: en Vercel es la web entera; en el NAS, `/` sigue siendo el gestor viejo."""
    return "/" if os.environ.get("VERCEL") else "/nuevo/"


# Una huella cualquiera, para que un usuario que no existe tarde lo mismo.
_HUELLA_FALSA = generate_password_hash(secrets.token_hex(16))


# ─────────── El archivo ─────────── #

_hilo = threading.Lock()
_doc = base.Documento("usuarios", lambda: ARCHIVO)
_leer = _doc.leer


@contextmanager
def _cambiar():
    """Los datos para modificarlos, y se guardan al salir. Vale entre procesos."""
    with _doc.cambiar() as datos:
        datos.setdefault("secreto", secrets.token_urlsafe(48))
        datos.setdefault("usuarios", {})
        yield datos


def _usuarios() -> Dict[str, dict]:
    return _leer().get("usuarios") or {}


def _firma(sal: str) -> URLSafeTimedSerializer:
    secreto = _leer().get("secreto")
    if not secreto:
        with _cambiar():
            pass
        secreto = _leer()["secreto"]
    return URLSafeTimedSerializer(secreto, salt=sal)


def _abre(sal: str, texto: Optional[str], dura: int):
    if not texto:
        return None
    try:
        return _firma(sal).loads(texto, max_age=dura)
    except BadSignature:  # también si ha caducado
        return None


# ─────────── Quién es ─────────── #

def _ficha(uid: str, u: dict) -> dict:
    return {"id": uid, "usuario": uid, "nombre": u.get("nombre") or uid, "correo": u.get("correo") or "",
            "rol": u["rol"], "clave": bool(u.get("clave")), "activo": u.get("activo", True),
            "ultimo": u.get("ultimo"), "deServidor": False, "comun": bool(u.get("comun")),
            # Se la ha creado sola hace poco, y nadie ha mirado todavía qué puede hacer.
            "nueva": bool(u.get("propia")) and u["rol"] == "colaborador" and u.get("creado", 0) > time.time() - RECIENTE}


def _ficha_servidor(nombre: str) -> dict:
    return {"id": f"servidor:{nombre}", "usuario": nombre, "nombre": nombre, "correo": "", "rol": "admin",
            "clave": True, "activo": True, "ultimo": None, "deServidor": True, "comun": False, "nueva": False}


def _marca_clave(clave: str) -> str:
    return hashlib.sha256(("cantoral:" + clave).encode()).hexdigest()[:16]


def quien(del_servidor: Dict[str, str]) -> Optional[dict]:
    """El usuario de la petición, o None."""
    s = _abre("sesion", request.cookies.get(COOKIE), SESION)
    if isinstance(s, dict):
        if "s" in s:
            clave = del_servidor.get(s["s"])
            if clave is not None and secrets.compare_digest(_marca_clave(clave), str(s.get("v"))):
                return _ficha_servidor(s["s"])
        else:
            u = _usuarios().get(s.get("u"))
            if u and u.get("activo", True) and u.get("v") == s.get("v"):
                return _ficha(s["u"], u)
    b = request.authorization
    if (b is not None and b.type == "basic" and not request.cookies.get(COOKIE_FUERA)
            and b.username in del_servidor
            and secrets.compare_digest((b.password or "").encode(), del_servidor[b.username].encode())):
        return _ficha_servidor(b.username)
    return None


def _https() -> bool:
    return request.is_secure or request.headers.get("X-Forwarded-Proto", "").split(",")[0].strip() == "https"


def _pon_cookie(resp, nombre: str, valor: str, dura: int) -> None:
    resp.set_cookie(nombre, valor, max_age=dura, httponly=True, samesite="Lax", secure=_https(), path="/")


def _con_sesion(resp, ficha: dict, del_servidor: Dict[str, str]):
    if ficha["deServidor"]:
        datos = {"s": ficha["usuario"], "v": _marca_clave(del_servidor[ficha["usuario"]])}
    else:
        with _cambiar() as d:
            u = d["usuarios"][ficha["id"]]
            u["ultimo"] = int(time.time())
        datos = {"u": ficha["id"], "v": u["v"]}
    _pon_cookie(resp, COOKIE, _firma("sesion").dumps(datos), SESION)
    resp.delete_cookie(COOKIE_FUERA, path="/")
    return resp


# ─────────── Intentos ─────────── #

_fallos: Dict[str, list] = {}
FALLOS_MAX = 8
FALLOS_RATO = 600


def _frena(usuario: str) -> str:
    """Corta si esta conexión lleva demasiados fallos. Devuelve sus señas."""
    ip = request.headers.get("X-Forwarded-For", "").split(",")[-1].strip() or request.remote_addr or ""
    ahora = time.time()
    with _hilo:
        for k in [k for k, v in _fallos.items() if v[-1] < ahora - FALLOS_RATO]:
            del _fallos[k]
        n = sum(1 for t in _fallos.get(ip, []) if t > ahora - FALLOS_RATO)
    if n >= FALLOS_MAX:
        abort(429, "Demasiados intentos. Espera diez minutos.")
    return ip


def _fallo(ip: str) -> None:
    with _hilo:
        _fallos[ip] = [*_fallos.get(ip, [])[-FALLOS_MAX:], time.time()]


# ─────────── Datos que llegan ─────────── #

def _cuerpo() -> dict:
    b = request.get_json(silent=True)
    return b if isinstance(b, dict) else {}


def _texto(b: dict, k: str, largo: int = 120) -> str:
    return " ".join(str(b.get(k) or "").split())[:largo]


def _clave_buena(clave) -> str:
    clave = str(clave or "")
    if len(clave) < CLAVE_MIN:
        abort(400, f"La contraseña tiene que tener al menos {CLAVE_MIN} letras.")
    if len(clave) > CLAVE_MAX:
        abort(400, "Esa contraseña es demasiado larga.")
    return clave


def _correo(b: dict, usuarios: Dict[str, dict], menos: str = "") -> str:
    c = _texto(b, "correo").lower()
    if c and not CORREO_RX.match(c):
        abort(400, "Ese correo no parece un correo.")
    if c and any(u.get("correo") == c for k, u in usuarios.items() if k != menos):
        abort(409, "Ya hay alguien con ese correo.")
    return c


def _rol(b: dict) -> str:
    r = str(b.get("rol") or "editor")
    if r not in ROLES:
        abort(400, "Ese permiso no existe.")
    return r


def _usuario_de(nombre: str) -> str:
    s = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", ".", s).strip(".")[:40]


# ─────────── Google ─────────── #

def _google() -> Optional[dict]:
    """Lo puesto en Ajustes o, si no, GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET."""
    c = _leer().get("google") or {}
    # La dirección por la que se ha entrado: Google solo vuelve a las que tiene apuntadas.
    aqui = f"{'https' if _https() else 'http'}://{request.host}"
    if c.get("id") and c.get("secreto") and c.get("url"):
        # En Vercel hay varias direcciones, y la cookie de la ida solo vale en la suya.
        return {**c, "url": aqui} if os.environ.get("VERCEL") else c
    gid, secreto = ((os.environ.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"))
    return {"id": gid, "secreto": secreto, "url": aqui} if gid and secreto else None


def _pide_google(datos: Dict[str, str]) -> dict:
    """Cambia el código por la identidad. Va directo a Google por HTTPS."""
    req = urllib.request.Request("https://oauth2.googleapis.com/token",
                                 data=urllib.parse.urlencode(datos).encode(), method="POST")
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def _identidad(id_token: str, cliente: str, nonce: str) -> str:
    """El correo del id_token. Ha llegado de Google por HTTPS en respuesta a
    nuestro secreto, así que no hace falta comprobar la firma (OpenID Connect
    Core, 3.1.3.7); sí para quién es, de cuándo y a qué petición responde."""
    trozo = id_token.split(".")[1]
    d = json.loads(base64.urlsafe_b64decode(trozo + "=" * (-len(trozo) % 4)))
    if (d.get("iss") not in ("https://accounts.google.com", "accounts.google.com") or d.get("aud") != cliente
            or float(d.get("exp") or 0) < time.time() or d.get("nonce") != nonce
            or d.get("email_verified") is not True):
        raise ValueError("identidad no válida")
    return str(d["email"]).lower()


# ─────────── Rutas ─────────── #

def register(app: Flask, srv) -> None:  # noqa: C901 — un sitio para todas las rutas
    def servidor() -> Dict[str, str]:
        return srv._ADMIN_USERS

    def abierto() -> bool:
        return os.environ.get("CANTORAL_PRUEBA") == "1" or not (base.hay() or servidor() or _usuarios())

    @app.before_request
    def puerta():
        g.yo = None
        ruta = request.path
        if ruta.startswith(srv.APP_API_PREFIX):
            return None  # se autentican solas (_app_api_gate)
        if ruta in PUBLICAS or ruta.startswith(("/nuevo/", "/api/catalogo/")) or coros.es_publica(ruta):
            return None
        if abierto():
            return None
        g.yo = quien(servidor())
        # La cookie no viaja en un POST desde otra web (SameSite); la Basic auth, sí.
        if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("Sec-Fetch-Site") == "cross-site":
            abort(403, "Esta petición viene de otra web.")
        if g.yo or ruta in SIN_SESION:
            return None
        if ruta.startswith("/api/"):
            return jsonify({"error": "Tienes que entrar.", "entrar": True}), 401
        return redirect(_inicio() + ("?ir=/" if ruta == "/" else ""))

    def admin() -> None:
        if not abierto() and not (g.yo and g.yo["rol"] == "admin"):
            abort(403, "Esto solo lo cambia un administrador.")

    app.extensions["solo_admin"] = admin

    @app.route("/api/acceso")
    def acceso():
        return jsonify({"abierto": abierto(), "yo": g.yo, "google": bool(_google()),
                        "prueba": os.environ.get("CANTORAL_PRUEBA") == "1", "base": base.hay()})

    @app.route("/api/acceso/entrar", methods=["POST"])
    def entrar():
        b = _cuerpo()
        nombre, clave = _texto(b, "usuario").lower(), str(b.get("clave") or "")[:CLAVE_MAX]
        ip = _frena(nombre)
        ficha = None
        for n, c in servidor().items():
            if n.lower() == nombre and secrets.compare_digest(clave.encode(), c.encode()):
                ficha = _ficha_servidor(n)
        uid = nombre if nombre in _usuarios() else next(
            (k for k, u in _usuarios().items() if nombre and u.get("correo") == nombre), "")
        u = _usuarios().get(uid) or {}
        bien = check_password_hash(u.get("clave") or _HUELLA_FALSA, clave)
        if not ficha and bien and u.get("clave") and u.get("activo", True):
            ficha = _ficha(uid, u)
        if not ficha:
            _fallo(ip)
            abort(401, "Ese usuario y esa contraseña no van juntos.")
        return _con_sesion(jsonify({"yo": ficha}), ficha, servidor())

    @app.route("/api/acceso/salir", methods=["POST"])
    def salir():
        r = jsonify({"ok": True})
        r.delete_cookie(COOKIE, path="/")
        _pon_cookie(r, COOKIE_FUERA, "1", SESION)
        return r

    @app.route("/api/acceso/clave", methods=["POST"])
    def mi_clave():
        b = _cuerpo()
        if not g.yo or g.yo["deServidor"]:
            abort(400, "La contraseña de este usuario se cambia en el servidor.")
        if g.yo["comun"]:
            abort(403, "Este usuario es de todos: su contraseña la cambia un administrador.")
        u = _usuarios()[g.yo["id"]]
        ip = _frena(g.yo["id"])
        if u.get("clave") and not check_password_hash(u["clave"], str(b.get("actual") or "")[:CLAVE_MAX]):
            _fallo(ip)
            abort(403, "La contraseña de ahora no es esa.")
        nueva = generate_password_hash(_clave_buena(b.get("nueva")))
        with _cambiar() as d:
            u = d["usuarios"][g.yo["id"]]
            u.update(clave=nueva, v=u["v"] + 1)
        return _con_sesion(jsonify({"ok": True}), g.yo, servidor())

    # ── Del usuario común a uno propio ──

    def crear_propia(d: dict, uid: str, nombre: str, **mas) -> None:
        hoy = sum(1 for u in d["usuarios"].values() if u.get("propia") and u.get("creado", 0) > time.time() - DIAS)
        if hoy >= PROPIAS_AL_DIA:
            abort(429, "Hoy se han creado demasiadas cuentas. Prueba mañana, o pide un enlace.")
        d["usuarios"][uid] = {"nombre": nombre, "correo": "", "clave": "", "rol": "colaborador", "v": 1,
                              "activo": True, "creado": int(time.time()), "propia": True, **mas}

    def cogido(d: dict, uid: str) -> bool:
        return uid in d["usuarios"] or uid in {n.lower() for n in servidor()}

    @app.route("/api/acceso/mio", methods=["POST"])
    def mio():
        if not g.yo or not g.yo["comun"]:
            abort(403, "Ya tienes tu propio usuario.")
        b = _cuerpo()
        nombre = _texto(b, "nombre", 60)
        uid = _texto(b, "usuario").lower() or _usuario_de(nombre)
        if not USUARIO_RX.match(uid):
            abort(400, "El nombre tiene que tener al menos dos letras.")
        huella = generate_password_hash(_clave_buena(b.get("clave")))
        with _cambiar() as d:
            if cogido(d, uid):
                abort(409, f"Ya hay alguien con el usuario «{uid}». Añade algo, como la inicial del apellido.")
            crear_propia(d, uid, nombre or uid, clave=huella)
        ficha = _ficha(uid, _usuarios()[uid])
        return _con_sesion(jsonify({"yo": ficha}), ficha, servidor())

    # ── Invitaciones ──

    def invitado(codigo) -> Optional[str]:
        """El usuario de un enlace que aún vale (uno usado ya no: cambia `v`)."""
        i = _abre("invitacion", str(codigo or ""), INVITACION)
        u = _usuarios().get(i.get("u")) if isinstance(i, dict) else None
        return i["u"] if u and u.get("activo", True) and u.get("v") == i.get("v") else None

    def invitacion(uid: str) -> str:
        return _firma("invitacion").dumps({"u": uid, "v": _usuarios()[uid]["v"]})

    @app.route("/api/acceso/invitacion")
    def ver_invitacion():
        uid = invitado(request.args.get("c"))
        if not uid:
            abort(404, "Este enlace ya no vale. Pide otro.")
        return jsonify({"nombre": _usuarios()[uid].get("nombre") or uid, "usuario": uid})

    @app.route("/api/acceso/estrenar", methods=["POST"])
    def estrenar():
        b = _cuerpo()
        if not invitado(b.get("codigo")):
            abort(404, "Este enlace ya no vale. Pide otro.")
        huella = generate_password_hash(_clave_buena(b.get("clave")))
        with _cambiar() as d:
            uid = invitado(b.get("codigo"))  # otra vez, ya con el cerrojo
            if not uid:
                abort(404, "Este enlace ya no vale. Pide otro.")
            u = d["usuarios"][uid]
            u.update(clave=huella, v=u["v"] + 1)
        ficha = _ficha(uid, _usuarios()[uid])
        return _con_sesion(jsonify({"yo": ficha}), ficha, servidor())

    # ── Google ──

    @app.route("/api/acceso/google", methods=["POST"])
    def poner_google():
        admin()
        b = _cuerpo()
        gid, secreto, url = _texto(b, "id", 200), _texto(b, "secreto", 200), _texto(b, "url", 200).rstrip("/")
        if not gid:
            with _cambiar() as d:
                d.pop("google", None)
            return jsonify({"google": False, "id": ""})
        if not GOOGLE_ID_RX.match(gid):
            abort(400, "El identificador acaba en .apps.googleusercontent.com.")
        if not re.match(r"^(https://[\w.-]+(:\d+)?|http://(localhost|127\.0\.0\.1)(:\d+)?)$", url):
            abort(400, "Google solo admite direcciones https.")
        secreto = secreto or (_leer().get("google") or {}).get("secreto") or ""
        if not secreto:
            abort(400, "Falta el secreto.")
        with _cambiar() as d:
            d["google"] = {"id": gid, "secreto": secreto, "url": url}
        return jsonify({"google": True, "id": gid})

    @app.route("/api/acceso/google/ir")
    def google_ir():
        c = _google()
        if not c:
            abort(404, "Aquí no se entra con Google todavía.")
        verificador = secrets.token_urlsafe(48)
        e = {"estado": secrets.token_urlsafe(16), "nonce": secrets.token_urlsafe(16), "ver": verificador,
             "c": request.args.get("c") or "", "mio": _texto(request.args, "nombre", 60),
             "enlaza": g.yo["id"] if request.args.get("enlaza") and g.yo else "", "ir": "/" if request.args.get("ir") == "/" else _inicio()}
        reto = base64.urlsafe_b64encode(hashlib.sha256(verificador.encode()).digest()).rstrip(b"=").decode()
        r = redirect("https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
            "client_id": c["id"], "redirect_uri": c["url"] + "/api/acceso/google/vuelta", "response_type": "code",
            "scope": "openid email", "state": e["estado"], "nonce": e["nonce"], "code_challenge": reto,
            "code_challenge_method": "S256", "prompt": "select_account"}))
        _pon_cookie(r, COOKIE_GOOGLE, _firma("google").dumps(e), 600)
        return r

    @app.route("/api/acceso/google/vuelta")
    def google_vuelta():
        c, e = _google(), _abre("google", request.cookies.get(COOKIE_GOOGLE), 600)

        def fuera(por: str):
            r = redirect(f"{_inicio()}?fallo={por}")
            r.delete_cookie(COOKIE_GOOGLE, path="/")
            return r

        if not c or not e or not secrets.compare_digest(str(e["estado"]), request.args.get("state") or ""):
            return fuera("google")
        if not request.args.get("code"):
            return fuera("cancelado")
        try:
            t = _pide_google({"code": request.args["code"], "client_id": c["id"], "client_secret": c["secreto"],
                              "redirect_uri": c["url"] + "/api/acceso/google/vuelta",
                              "grant_type": "authorization_code", "code_verifier": e["ver"]})
            correo = _identidad(t["id_token"], c["id"], e["nonce"])
        except (OSError, ValueError, KeyError, IndexError, TypeError) as x:
            print(f"   (Google no ha dejado entrar: {type(x).__name__})")
            return fuera("google")
        uid = next((k for k, u in _usuarios().items() if u.get("correo") == correo), None)
        if e.get("enlaza"):
            # Ya está dentro y quiere entrar también con Google.
            if not g.yo or g.yo["id"] != e["enlaza"] or g.yo["deServidor"] or g.yo["comun"]:
                return fuera("google")
            if uid and uid != g.yo["id"]:
                return fuera("otra-cuenta")
            with _cambiar() as d:
                d["usuarios"][g.yo["id"]]["correo"] = correo
            r = redirect(f"{_inicio()}?hecho=google")
            r.delete_cookie(COOKIE_GOOGLE, path="/")
            return r
        if not uid and g.yo and g.yo["comun"]:
            nombre = e.get("mio") or correo.split("@")[0]
            raiz = _usuario_de(nombre) or _usuario_de(correo.split("@")[0]) or "editor"
            raiz = raiz if USUARIO_RX.match(raiz) else f"editor.{raiz}"
            with _cambiar() as d:
                uid = next(x for x in (raiz, *(f"{raiz[:36]}{i}" for i in range(2, 1000))) if not cogido(d, x))
                crear_propia(d, uid, nombre, correo=correo)
        por_invitacion = invitado(e["c"])
        if not uid and por_invitacion and not _usuarios()[por_invitacion].get("correo"):
            uid = por_invitacion
            with _cambiar() as d:
                u = d["usuarios"][uid]
                u.update(correo=correo, v=u["v"] + 1)
        if not uid or not _usuarios()[uid].get("activo", True):
            return fuera("sin-cuenta")
        r = redirect(e["ir"])
        r.delete_cookie(COOKIE_GOOGLE, path="/")
        return _con_sesion(r, _ficha(uid, _usuarios()[uid]), servidor())

    # ── El gestor ──

    def queda_admin(usuarios: Dict[str, dict]) -> None:
        if servidor() or (not usuarios and not base.hay()):
            return
        if not any(u["rol"] == "admin" and u.get("activo", True) and u.get("clave") for u in usuarios.values()):
            abort(409, "Tiene que quedar al menos un administrador con contraseña.")

    @app.route("/api/acceso/usuarios")
    def usuarios():
        admin()
        return jsonify({"usuarios": [*(_ficha_servidor(n) for n in servidor()),
                                     *(_ficha(k, u) for k, u in _usuarios().items())],
                        "abierto": abierto(), "google": (_google() or {}).get("id", "")})

    @app.route("/api/acceso/usuarios", methods=["POST"])
    def alta():
        admin()
        b = _cuerpo()
        primero = abierto()
        nombre = _texto(b, "nombre", 60)
        uid = _texto(b, "usuario").lower() or _usuario_de(nombre)
        if not USUARIO_RX.match(uid):
            abort(400, "El usuario va en minúsculas, sin espacios ni acentos, y con dos letras al menos.")
        if primero and not b.get("clave"):
            abort(400, "La primera persona necesita contraseña: es quien podrá entrar a dar acceso a las demás.")
        comun = bool(b.get("comun")) and not primero
        if comun and not b.get("clave"):
            abort(400, "El usuario para repartir necesita contraseña.")
        huella = generate_password_hash(_clave_buena(b["clave"])) if b.get("clave") else ""
        with _cambiar() as d:
            if cogido(d, uid):
                abort(409, f"Ya hay alguien con el usuario «{uid}».")
            if comun and any(u.get("comun") for u in d["usuarios"].values()):
                abort(409, "Ya hay un usuario para repartir.")
            d["usuarios"][uid] = {"nombre": nombre or uid, "correo": "" if comun else _correo(b, d["usuarios"]),
                                  "clave": huella, "rol": "admin" if primero else "colaborador" if comun else _rol(b),
                                  "v": 1, "activo": True, "creado": int(time.time()), **({"comun": True} if comun else {})}
        ficha = _ficha(uid, _usuarios()[uid])
        r = jsonify({"usuario": ficha, "codigo": "" if huella else invitacion(uid)})
        # El primero cierra la puerta: que no se quede fuera quien lo acaba de crear.
        return _con_sesion(r, ficha, servidor()) if primero else r

    @app.route("/api/acceso/usuarios/<uid>", methods=["PUT", "DELETE"])
    def cambio(uid: str):
        admin()
        b = _cuerpo()
        soy = bool(g.yo and g.yo["id"] == uid)
        if soy and (request.method == "DELETE" or b.get("activo") is False or b.get("rol", "admin") != "admin"):
            abort(409, "A ti no te puedes quitar el acceso. Que lo haga otro administrador.")
        huella = generate_password_hash(_clave_buena(b["clave"])) if b.get("clave") else ""
        with _cambiar() as d:
            u = d["usuarios"].get(uid)
            if not u:
                abort(404, "Ese usuario ya no está.")
            if request.method == "DELETE":
                del d["usuarios"][uid]
            else:
                if u.get("comun") and (b.get("correo") or b.get("rol", "colaborador") != "colaborador"):
                    abort(409, "El usuario para repartir lo sabe mucha gente: solo propone, y no va con ningún correo.")
                if "nombre" in b:
                    u["nombre"] = _texto(b, "nombre", 60) or uid
                if "correo" in b:
                    u["correo"] = _correo(b, d["usuarios"], uid)
                if "rol" in b:
                    u["rol"] = _rol(b)
                if "activo" in b:
                    u["activo"] = bool(b["activo"])
                if huella:
                    u["clave"] = huella
                if huella or b.get("activo") is False:
                    u["v"] += 1  # fuera las sesiones que tuviera abiertas
            queda_admin(d["usuarios"])
        if request.method == "DELETE":
            return jsonify({"ok": True})
        ficha = _ficha(uid, _usuarios()[uid])
        r: Response = jsonify({"usuario": ficha})
        return _con_sesion(r, ficha, servidor()) if soy and huella else r

    @app.route("/api/acceso/usuarios/<uid>/invitacion", methods=["POST"])
    def otra_invitacion(uid: str):
        admin()
        if uid not in _usuarios():
            abort(404, "Ese usuario ya no está.")
        if _usuarios()[uid].get("comun"):
            abort(409, "A este usuario se entra con su contraseña.")
        return jsonify({"codigo": invitacion(uid)})
