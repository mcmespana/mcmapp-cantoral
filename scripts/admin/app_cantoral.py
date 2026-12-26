#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Los ajustes de la app MCM Cantoral, en Ajustes → App MCM Cantoral. Solo administradores.

  GET    /api/editor/app               {ajustes, claves}
  PUT    /api/editor/app/navidad       {era, navidad, codigo?}
  PUT    /api/editor/app/revision      {era, encendida}
  POST   /api/editor/app/claves        {nombre, clave, caduca}
  PUT    /api/editor/app/claves/<id>   {caduca?, clave?}
  DELETE /api/editor/app/claves/<id>

**El modo Navidad y la revisión de tiendas** son `songs/cantoralConfig`, `{updatedAt, data}`.
Van por el mismo camino que los coros (`coros.py`): manda la base de datos, hay copia en
Firebase para las versiones de antes y, si se cambian allí, entran. Desde MCM Cantoral 1.2
la app los lee del índice del catálogo (`catalogo.py`) y se queda con los más nuevos. En ese
nodo hay más cosas que no se tocan desde aquí (avisos del directo, versión mínima…): se
cambia campo a campo. `era` es el `updatedAt` que se tenía delante; si ya no es ese, 409.

`codigo` es el código para dirigir el directo del evento: cuatro cifras, '' para quitarlo, y
sin él se queda el que hubiera. Solo se guarda su huella, que depende de la clave del directo:
si cambia la clave, el código de antes deja de valer.

**Las contraseñas** para editar canciones desde la app, que no tiene usuarios, están solo en
Firebase, porque las comprueba allí una función (`mcmcantoral/functions`): el nombre y cuándo
caduca en `_config/cantoral/adminCodes/<id>`, y la huella en `adminCodeHashes/<id>`, que no
se puede leer. Al borrar una o al caducar, quien entró con ella deja de poder editar.
"""
from __future__ import annotations

import hashlib
import re
import unicodedata
from contextlib import contextmanager
from datetime import date
from typing import Callable, Dict, List, Optional

from flask import Flask, abort, g, jsonify, request

import nube
from coros import CONFIG, NADA, Ambito, Cambio, Coros, ahora_ms, cuerpo, una_linea

RAIZ = "/api/editor/app"
CLAVES = "_config/cantoral"
ETIQUETA = "consolacion"  # en revisión, la app solo enseña las canciones que la llevan
AQUI = Ambito(sueltos=(CONFIG,))

FECHA_RX = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SLUG_RX = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
CLAVE_RX = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
CODIGO_RX = re.compile(r"^\d{4}$")
MAX_CLAVES = 60


class Choque(Exception):
    """Los han cambiado mientras tanto."""

    def __init__(self, ajustes: Optional[dict]):
        super().__init__("choque")
        self.ajustes = ajustes


def huella_corta(texto: str) -> str:
    """Espejo de `contentHash` de la app (`services/live/protocol.ts`): FNV-1a de 32 bits, en base 36."""
    h = 0x811C9DC5
    b = texto.encode("utf-16-le")
    for i in range(0, len(b), 2):
        h = ((h ^ int.from_bytes(b[i:i + 2], "little")) * 0x01000193) & 0xFFFFFFFF
    letras = ""
    while h:
        h, n = divmod(h, 36)
        letras = "0123456789abcdefghijklmnopqrstuvwxyz"[n] + letras
    return letras or "0"


def huella_de_dirigir(directo: str, codigo: str) -> str:
    return huella_corta(f"evento:{directo}:{codigo}")


def huella_de_clave(clave: str) -> str:
    """Espejo de `hashCode` de la función (`functions/logic.js`)."""
    return hashlib.sha256(clave.strip().lower().encode("utf-8")).hexdigest()


def _slug(texto: str) -> str:
    s = re.sub("[\u0300-\u036f]", "", unicodedata.normalize("NFD", texto)).lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:32].strip("-")


def _ms(x) -> float:
    """`updatedAt` en milisegundos: ha habido quien lo ha puesto en segundos."""
    if not isinstance(x, (int, float)) or isinstance(x, bool):
        return 0
    return x * 1000 if x < 1e11 else x


def _fecha(x, cual: str) -> Optional[str]:
    if not x:
        return None
    try:
        if not FECHA_RX.match(str(x)):
            raise ValueError
        date.fromisoformat(x)
    except ValueError:
        abort(400, f"No entiendo la fecha de «{cual}».")
    return x


def navidad_buena(x) -> Dict[str, object]:
    """Lo que ha llegado, campo a campo. Lo vacío es None: ese campo se quita."""
    if not isinstance(x, dict):
        abort(400, "No entiendo lo que me has mandado.")
    desde, hasta = _fecha(x.get("from"), "Desde"), _fecha(x.get("to"), "Hasta")
    if desde and hasta and desde > hasta:
        abort(400, "«Desde» es después de «Hasta».")
    out: Dict[str, object] = {"mode": "navidad" if x.get("enabled") is True else "normal", "from": desde, "to": hasta,
                              "featuredCategory": una_linea(x.get("featuredCategory"), 64) or None, "event": None}
    e = x.get("event")
    if e is None:
        return out
    if not isinstance(e, dict) or not una_linea(e.get("title"), 80):
        abort(400, "Al evento le falta el título.")
    packs = e.get("packs") or []
    if not isinstance(packs, list) or len(packs) > 60 or any(not isinstance(p, str) or not SLUG_RX.match(p) for p in packs):
        abort(400, "No entiendo los repertorios elegidos.")
    directo = e.get("liveKey") or None
    if directo and not (isinstance(directo, str) and CLAVE_RX.match(directo)):
        abort(400, "La clave del directo solo puede llevar letras, números y guiones.")
    evento, anio = e.get("eventId") or None, e.get("year") or None
    if bool(evento) != bool(anio) or evento and not (isinstance(evento, str) and SLUG_RX.match(evento) and isinstance(anio, int) and 2000 <= anio <= 2100):
        abort(400, "No entiendo de qué evento y de qué año es.")
    coro = e.get("choir") if isinstance(e.get("choir"), dict) else {}
    nombre, id_coro = una_linea(coro.get("name"), 60), una_linea(coro.get("id"), 48)
    out["event"] = {
        "title": una_linea(e["title"], 80), "place": una_linea(e.get("place"), 80) or None, "date": _fecha(e.get("date"), "Fecha"),
        "packs": packs or None, "liveKey": directo, "liveTransport": e.get("liveTransport") if e.get("liveTransport") in ("both", "local", "cloud") else None,
        "eventId": evento, "year": anio, "choir": {**({"id": id_coro} if id_coro else {}), "name": nombre} if nombre else None,
    }
    return out


def con_navidad(data: dict, x: Dict[str, object], codigo: Optional[str]) -> dict:
    """`data` con el modo Navidad cambiado y todo lo demás como estaba."""
    era = data.get("event") if isinstance(data.get("event"), dict) else {}
    nuevo = {**data, **{k: v for k, v in x.items() if k != "event"}}
    if x["event"] is None:
        return {**nuevo, "event": None}
    evento = {**era, **x["event"]}
    directo = evento["liveKey"]
    if codigo:
        if not CODIGO_RX.match(codigo):
            abort(400, "El código para dirigir son cuatro cifras.")
        if not directo:
            abort(400, "Para poner un código hace falta la clave del directo.")
        evento["leadPinHash"] = huella_de_dirigir(directo, codigo)
    elif codigo == "" or directo != era.get("liveKey"):
        evento["leadPinHash"] = None
    return {**nuevo, "event": evento}


def register(app: Flask, coros: Optional[Coros], catalogo, solo_admin: Callable[[], None]) -> None:
    if coros is None:
        return
    docs = coros.docs
    # Aunque se apague la copia, las contraseñas siguen allí.
    fb = nube.directo()

    def al_dia() -> Optional[dict]:
        """Los ajustes de ahora, con lo que se haya cambiado en Firebase. Y que el índice los lleve."""
        datos = docs.al_dia(AQUI).get(CONFIG, NADA).datos
        catalogo.ajustes_nuevos(datos)
        return datos

    def repasa() -> None:
        try:
            al_dia()
        except nube.SinNube as e:
            print(f"   (ajustes de MCM Cantoral sin repasar: {e})")

    catalogo.ajustes = lambda: docs.filas(AQUI).get(CONFIG, NADA).datos
    coros.al_barrer.append(repasa)

    def cambia(era, hacer: Callable[[dict], dict]) -> dict:
        u = g.get("yo") or {}

        def pon(k: Cambio):
            antes = k.hay(CONFIG)
            if antes is None and k.ni_idea:
                raise nube.SinNube("no contesta, y aquí no se sabe")
            antes = antes or {}
            if antes.get("updatedAt") != era:
                raise Choque(antes or None)
            data = antes.get("data")
            data = hacer(data if isinstance(data, dict) else {})
            # La app solo los baja si la hora es mayor que la de los suyos.
            k.pon(CONFIG, {**antes, "data": data, "updatedAt": max(ahora_ms(), int(_ms(antes.get("updatedAt"))) + 1)})
        docs.cambia(AQUI, pon, "editor", u.get("nombre") or u.get("usuario") or "", str(u.get("id") or ""))
        datos = docs.filas(AQUI)[CONFIG].datos
        catalogo.ajustes_nuevos(datos)
        return datos

    def lee_claves() -> List[dict]:
        nodo, _ = fb.lee(f"{CLAVES}/adminCodes")
        return sorted(({"id": k, "nombre": una_linea(v.get("label"), 60) or k, "caduca": v.get("expiresAt"), "creada": v.get("createdAt"),
                        "quien": una_linea(v.get("createdBy"), 60)} for k, v in (nodo if isinstance(nodo, dict) else {}).items() if isinstance(v, dict)),
                      key=lambda c: c["nombre"].lower())

    def las_claves() -> Optional[List[dict]]:
        """None: Firebase no contesta, o no deja."""
        try:
            return lee_claves()
        except nube.SinNube as e:
            print(f"   (contraseñas de MCM Cantoral: {e})")
            return None

    @contextmanager
    def hace_falta_firebase():
        try:
            yield
        except nube.SinNube as e:
            abort(502, "Firebase no da permiso para esto." if e.codigo in (401, 403) else "Firebase no contesta. Prueba otra vez en un momento.")

    def existentes() -> List[dict]:
        with hace_falta_firebase():
            return lee_claves()

    def guarda_claves(cambios: Dict[str, object]):
        with hace_falta_firebase():
            fb.junta(CLAVES, cambios)
        return jsonify({"ok": True, "claves": las_claves()})

    def clave_buena(x) -> str:
        if not isinstance(x, str) or not 4 <= len(x.strip()) <= 100:
            abort(400, "La contraseña tiene que tener al menos cuatro letras o números.")
        return huella_de_clave(x)

    def caducidad(x) -> Optional[int]:
        """En milisegundos. La pone el navegador, que sabe a qué hora acaba el día."""
        if x is None:
            return None
        if not isinstance(x, int) or isinstance(x, bool) or x <= ahora_ms():
            abort(400, "Esa fecha ya ha pasado.")
        return x

    @app.errorhandler(Choque)
    def ajustes_choque(e):
        return jsonify({"error": "Los han cambiado mientras tanto. Míralos otra vez.", "choque": True, "ajustes": e.ajustes}), 409

    @app.route(RAIZ)
    def app_ver():
        solo_admin()
        return jsonify({"ok": True, "ajustes": al_dia(), "claves": las_claves()})

    @app.route(f"{RAIZ}/navidad", methods=["PUT"])
    def app_navidad():
        solo_admin()
        b = cuerpo()
        x, codigo = navidad_buena(b.get("navidad")), b.get("codigo")
        if codigo is not None and not isinstance(codigo, str):
            abort(400, "El código para dirigir son cuatro cifras.")
        return jsonify({"ok": True, "ajustes": cambia(b.get("era"), lambda data: con_navidad(data, x, codigo))})

    @app.route(f"{RAIZ}/revision", methods=["PUT"])
    def app_revision():
        solo_admin()
        b = cuerpo()
        nueva = {"enabled": True, "tag": ETIQUETA, "since": ahora_ms()} if b.get("encendida") is True else None
        return jsonify({"ok": True, "ajustes": cambia(b.get("era"), lambda data: {**data, "review": nueva})})

    @app.route(f"{RAIZ}/claves", methods=["POST"])
    def app_clave_nueva():
        solo_admin()
        b = cuerpo()
        nombre = una_linea(b.get("nombre"), 60)
        raiz = _slug(nombre)
        if not raiz:
            abort(400, "Ponle un nombre, para saber de quién es.")
        huella, caduca = clave_buena(b.get("clave")), caducidad(b.get("caduca"))
        hay = {c["id"] for c in existentes()}
        if len(hay) >= MAX_CLAVES:
            abort(409, "Hay demasiadas contraseñas. Quita alguna.")
        cual, n = raiz, 2
        while cual in hay:
            cual, n = f"{raiz[:28]}-{n}", n + 1
        u = g.get("yo") or {}
        return guarda_claves({
            f"adminCodes/{cual}": {"label": nombre, "expiresAt": caduca, "createdAt": ahora_ms(), "createdBy": u.get("nombre") or u.get("usuario") or "Editor"},
            f"adminCodeHashes/{cual}": huella})

    @app.route(f"{RAIZ}/claves/<cual>", methods=["PUT", "DELETE"])
    def app_clave(cual: str):
        solo_admin()
        if cual not in {c["id"] for c in existentes()}:
            abort(404, "Esa contraseña ya no está.")
        if request.method == "DELETE":
            return guarda_claves({f"adminCodes/{cual}": None, f"adminCodeHashes/{cual}": None})
        b = cuerpo()
        cambios: Dict[str, object] = {}
        if "caduca" in b:
            cambios[f"adminCodes/{cual}/expiresAt"] = caducidad(b["caduca"])
        if b.get("clave"):
            cambios[f"adminCodeHashes/{cual}"] = clave_buena(b["clave"])
        if not cambios:
            abort(400, "No hay nada que cambiar.")
        return guarda_claves(cambios)
