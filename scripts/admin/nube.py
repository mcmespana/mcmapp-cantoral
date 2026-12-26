#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Firebase por REST, para tener allí la copia de los coros y las playlists.

Se escribe con condición (`if-match`): si alguien ha cambiado ese sitio desde que se
miró, Firebase no lo toca y devuelve lo que hay. Vale para PUT y DELETE; con PATCH no.

No se manda ninguna clave: casi todo es público, y una clave caducada haría fallar
también eso. Solo si Firebase no deja, y hay clave (FIREBASE_TOKEN), se prueba con ella.
"""
from __future__ import annotations

import hashlib
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from typing import Dict, Optional, Tuple

TIEMPO = 6  # segundos: hay alguien esperando con el móvil en la mano


class SinNube(Exception):
    """Firebase no contesta (`codigo` 0), o no deja."""

    def __init__(self, dice: str, codigo: int = 0):
        super().__init__(dice)
        self.codigo = codigo


def limpio(x):
    """Como queda al guardarlo: Firebase quita lo nulo y lo vacío."""
    if isinstance(x, dict):
        d = {str(k): limpio(v) for k, v in x.items()}
        return {k: v for k, v in d.items() if v is not None} or None
    if isinstance(x, list):
        v = [limpio(y) for y in x]
        while v and v[-1] is None:
            v.pop()
        return v or None
    if isinstance(x, float) and x.is_integer():
        return int(x)
    return x


def huella(x) -> str:
    """'' es que no hay nada."""
    x = limpio(x)
    if x is None:
        return ""
    texto = json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()[:32]


class Firebase:
    def __init__(self, url: str, clave: str = ""):
        # `?ns=` es del emulador, con el que van los tests.
        u = urllib.parse.urlsplit(url.strip())
        self._raiz = f"{u.scheme}://{u.netloc}{u.path.rstrip('/')}"
        self._mas = u.query
        self._clave = "" if clave.startswith(("AIza", "Bearer ")) else clave

    def _pide(self, ruta: str, metodo: str = "GET", valor=None, etag: Optional[str] = None, clave: str = "") -> Tuple[int, object, str]:
        cabeceras = {"Content-Type": "application/json"}
        if metodo != "PATCH":
            cabeceras["X-Firebase-ETag"] = "true"
        if etag is not None:
            cabeceras["if-match"] = etag
        mas = "&".join(x for x in (self._mas, f"auth={urllib.parse.quote(clave, safe='')}" if clave else "") if x)
        url = f"{self._raiz}/{urllib.parse.quote(ruta, safe='/')}.json" + (f"?{mas}" if mas else "")
        datos = json.dumps(valor).encode("utf-8") if metodo in ("PUT", "PATCH") else None
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=cabeceras, data=datos, method=metodo), timeout=TIEMPO) as r:
                return r.status, json.loads(r.read().decode("utf-8") or "null"), r.headers.get("ETag") or ""
        except urllib.error.HTTPError as e:
            if e.code == 412:
                with e:
                    return 412, json.loads(e.read().decode("utf-8") or "null"), e.headers.get("ETag") or ""
            if e.code in (401, 403) and self._clave and not clave:
                return self._pide(ruta, metodo, valor, etag, self._clave)
            raise SinNube(f"Firebase responde {e.code}", e.code) from None
        except (OSError, ValueError) as e:
            raise SinNube(type(e).__name__) from None

    def lee(self, ruta: str) -> Tuple[object, str]:
        """Lo que hay y su marca, para escribir después con condición."""
        _, valor, etag = self._pide(ruta)
        return valor, etag

    def pon(self, ruta: str, valor, etag: str) -> bool:
        """Lo pone (None: lo borra) si no ha cambiado desde que se leyó."""
        valor = limpio(valor)
        return self._pide(ruta, "DELETE" if valor is None else "PUT", valor, etag)[0] == 200

    def quita(self, ruta: str) -> None:
        """Fuera, haya lo que haya."""
        self._pide(ruta, "DELETE")

    def junta(self, ruta: str, cambios: Dict[str, object]) -> None:
        """Varias cosas de dentro de `ruta`, de una vez y sin tocar lo demás."""
        self._pide(ruta, "PATCH", {k: limpio(v) for k, v in cambios.items()})


def directo() -> Firebase:
    """Para lo que está en Firebase y no es una copia de nada de aquí."""
    return Firebase(os.environ.get("FIREBASE_URL") or "", (os.environ.get("FIREBASE_TOKEN") or "").strip())


def de_entorno() -> Optional[Firebase]:
    """None si la copia está apagada (COROS_COPIA=no). Si lo que falta es la dirección, es un
    Firebase que no contesta: las apps no pueden dar por apagado lo que solo está mal puesto."""
    if (os.environ.get("COROS_COPIA") or "").strip().lower() == "no":
        return None
    return directo()
