#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El cantoral publicado, para que lo lean las apps (MCM App 2.8, MCM Cantoral 1.2).

  GET /api/catalogo                 el índice: qué hay y la huella de cada trozo
  GET /api/catalogo/<huella>.json   un trozo; con esa huella no cambia nunca

Un trozo es una categoría con sus canciones, las etiquetas o los repertorios.
La app compara las huellas con las suyas y baja solo los que no tiene. Los datos
son los mismos, y con la misma forma, que `songs/data`, `songs/tags/data` y
`songs/packs/data` de Firebase, que siguen leyendo las versiones de antes.

El índice lleva además los ajustes de MCM Cantoral (`cantoralConfig`, los pone
`app_cantoral.py`), enteros: son medio KB, y así no hay que pedirlos aparte.

Es público, como el repositorio, y solo lleva lo publicado: nada a medias.

Las apps preguntan mucho y Neon tiene unas horas al mes para estar despierta, así
que casi nunca se llega a ella: contesta la red de Vercel y, si no, su caché, donde
está el cantoral ya montado y cuál es la última versión. Al publicar se llama a
`renueva()`, que además borra el índice de la red (`api/purga.js`): por eso puede
quedarse en ella una hora. Sin ese borrado habría que caducarlo cada pocos segundos,
y cada vez arranca Python, que es lo que gasta el cupo de CPU de Vercel.

Las apps abiertas no preguntan cada rato: escuchan `songs/version` en Firebase, donde
`renueva()` apunta la última versión, y entonces piden el índice con `?foto=<versión>`.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import tempfile
import threading
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Callable, Dict, Optional

from flask import Flask, Response, abort, jsonify, request

import base
import chordpro as cp
import crear_songs_json
import packs as pk

RUTA = "/api/catalogo"
FORMATO = 1  # si cambia lo que se monta, súbelo: lo guardado con el de antes no vale
ULTIMA_DURA = 20 * 60  # segundos; por si alguna vez no se llega a renovar
MONTADO_DURA = 7 * 24 * 3600
PURGA_DURA = 24 * 3600  # cada cuánto se comprueba que la red se deja borrar
# Lo que guarda la red de Vercel el índice, según se deje borrar al publicar o no.
RED_LARGA = "max-age=3600, stale-if-error=86400"
RED_CORTA = "max-age=60, stale-while-revalidate=600, stale-if-error=86400"


def escribe(archivos: Dict[str, str], donde: Path) -> None:
    """Los archivos del cantoral, en una carpeta: así vale el código que lee del disco."""
    for ruta, texto in archivos.items():
        p = donde / ruta
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(texto, encoding="utf-8", newline="")


def _como_firebase(x):
    """Firebase no guarda lo vacío: sin quitarlo aquí, las apps verían otra cosa."""
    if isinstance(x, dict):
        limpio = {k: _como_firebase(v) for k, v in x.items()}
        return {k: v for k, v in limpio.items() if v is not None} or None
    if isinstance(x, list):
        return [_como_firebase(v) for v in x] or None
    return x


def _json(x) -> str:
    # Las claves, en orden, que es como las devuelve Firebase.
    return json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def _huella(texto: str) -> str:
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()[:24]


def nodos(archivos: Dict[str, str]) -> dict:
    """{songs, tags, packs}: lo que va en `songs/data`, `songs/tags/data` y `songs/packs/data`."""
    with tempfile.TemporaryDirectory(prefix="catalogo-") as d:
        raiz = Path(d)
        escribe(archivos, raiz)
        songs = crear_songs_json.genera(str(raiz / "songs"), dice=lambda *_: None)
        tags = cp.resolve_tag_catalog(songs, cp.load_tag_catalog(raiz / "songs"))
        packs, _ = pk.publish_payload(pk.SongIndex(pk.repo_rows(raiz / "songs")), raiz / "packs")
    return {k: _como_firebase(v) or {} for k, v in (("songs", songs), ("tags", tags), ("packs", packs))}


def monta(archivos: Dict[str, str], foto: str, cuando: int) -> dict:
    """{indice, trozos: {huella: texto}} de una versión publicada."""
    n = nodos(archivos)
    trozos: Dict[str, str] = {}

    def trozo(x) -> str:
        texto = _json(x)
        h = _huella(texto)
        trozos[h] = texto
        return h

    partes = {k: trozo(n["songs"][k]) for k in sorted(n["songs"])}
    return {"indice": {
        "v": 1, "foto": foto,
        "songs": {"updatedAt": cuando, "huella": _huella(_json(partes)), "partes": partes,
                  "count": sum(len(c.get("songs") or []) for c in n["songs"].values())},
        **{k: {"updatedAt": cuando, "huella": trozo(n[k])} for k in ("tags", "packs")},
    }, "trozos": trozos}


def clave_de_purga(url: str) -> str:
    """La misma cuenta que en `api/purga.js`."""
    return hmac.new(url.encode("utf-8"), b"purga del catalogo", hashlib.sha256).hexdigest()


def borra_de_la_red() -> bool:
    """Que la red de Vercel olvide el índice. Falso donde no la hay o si no contesta."""
    sitio = (os.environ.get("VERCEL_PROJECT_PRODUCTION_URL") or "").strip()
    if not sitio or os.environ.get("VERCEL_ENV") != "production" or not base.hay():
        return False
    peticion = urllib.request.Request(f"https://{sitio}/api/purga", data=b"", method="POST",
                                      headers={"X-Purga": clave_de_purga(base.url())})
    for _ in range(2):
        try:
            with urllib.request.urlopen(peticion, timeout=5) as r:
                return r.status == 200
        except Exception as e:  # noqa: BLE001 — caduca solo, un poco más tarde
            print(f"   (red de Vercel sin borrar: {type(e).__name__} {getattr(e, 'code', '')})")
    return False


def avisa_a_las_apps(foto: str) -> bool:
    """Apunta en Firebase cuál es la última versión: las apps abiertas la están escuchando.
    Si no se puede, se enteran al volver a abrirse."""
    nube = (os.environ.get("FIREBASE_URL") or "").strip().rstrip("/")
    if not nube or os.environ.get("VERCEL_ENV") != "production":
        return False
    # La clave solo hará falta si las reglas de Firebase dejan de permitirlo sin ella.
    clave = (os.environ.get("FIREBASE_TOKEN") or "").strip()
    url = f"{nube}/songs/version.json" + (f"?auth={urllib.parse.quote(clave, safe='')}" if clave else "")
    peticion = urllib.request.Request(url, data=json.dumps(foto).encode("utf-8"), method="PUT",
                                      headers={"Content-Type": "application/json"})
    for _ in range(2):
        try:
            with urllib.request.urlopen(peticion, timeout=5) as r:
                return r.status == 200
        except Exception as e:  # noqa: BLE001 — sin la dirección, que puede llevar la clave
            print(f"   (apps sin avisar: {type(e).__name__} {getattr(e, 'code', '')})")
    return False


class Cache:
    """La caché de Vercel. Donde no la hay (el NAS, en local) no guarda nada: la
    de memoria que trae su librería no se enteraría de lo que publica otro proceso."""

    def __init__(self):
        self._c = None
        if base.hay():
            try:
                from vercel.cache import RuntimeCache
                self._c = RuntimeCache(namespace="cantoral-catalogo", strict=True)
            except ImportError:
                pass

    def lee(self, clave: str):
        if self._c is None:
            return None
        try:
            return self._c.get(clave)
        except Exception:  # noqa: BLE001 — sin caché se tarda más, y ya
            return None

    def pon(self, clave: str, valor, dura: int) -> None:
        if self._c is None:
            return
        try:
            self._c.set(clave, valor, {"ttl": dura})
        except Exception as e:  # noqa: BLE001
            print(f"   (caché de Vercel: {type(e).__name__})")


class Catalogo:
    def __init__(self, cantoral, cache: Optional[Cache] = None, borra: Callable[[], bool] = borra_de_la_red,
                 avisa: Callable[[str], bool] = avisa_a_las_apps):
        self.cantoral, self.cache, self._borra, self._avisa = cantoral, cache or Cache(), borra, avisa
        self._montado: Optional[dict] = None
        self.ajustes: Callable[[], Optional[dict]] = lambda: None  # los de MCM Cantoral, de la base de datos
        self._hilo = threading.Lock()

    def renueva(self) -> None:
        """Se acaba de publicar algo: la última es otra."""
        antes = self.cache.lee("ultima")
        try:
            foto = self.cantoral.foto()
        except Exception as e:  # noqa: BLE001 — lo publicado, publicado está: se verá más tarde
            print(f"   (catálogo sin renovar: {type(e).__name__})")
            return
        if isinstance(antes, str) and antes != foto:
            self.cache.pon("anterior", antes, ULTIMA_DURA)
        self.cache.pon("ultima", foto, ULTIMA_DURA)
        self._purga()  # después: lo primero que se pida ya tiene que ser lo nuevo
        try:
            self.ahora()  # ya montado, para cuando lo pidan todas las apps a la vez
        except Exception as e:  # noqa: BLE001 — se montará al pedirlo
            print(f"   (catálogo sin montar: {type(e).__name__})")
        self._avisa(foto)  # lo último: en cuanto lo oyen, lo piden

    def ajustes_nuevos(self, x: Optional[dict]) -> None:
        """Los de MCM Cantoral han cambiado: que el índice que pidan ahora los lleve."""
        if self.cache.lee("ajustes") != (x or {}):
            self.cache.pon("ajustes", x or {}, MONTADO_DURA)
            self._purga()

    def indice(self) -> dict:
        x = self.cache.lee("ajustes")
        if not isinstance(x, dict):
            try:
                x = self.ajustes() or {}
                self.cache.pon("ajustes", x, MONTADO_DURA)
            except Exception as e:  # noqa: BLE001 — la app los mira en Firebase; el cantoral, que no falte
                print(f"   (índice sin ajustes: {type(e).__name__})")
                x = {}
        return {**self.ahora()["indice"], **({"cantoralConfig": x} if x else {})}

    def _purga(self) -> bool:
        va = bool(self._borra())
        self.cache.pon("purga", va, PURGA_DURA)
        return va

    def en_la_red(self) -> str:
        """Cuánto guarda la red el índice: mucho solo si al publicar se puede borrar."""
        va = self.cache.lee("purga")
        if not isinstance(va, bool):
            va = self._purga()
        return RED_LARGA if va else RED_CORTA

    def _ultima(self) -> str:
        foto = self.cache.lee("ultima")
        if not isinstance(foto, str):
            foto = self.cantoral.foto()
            self.cache.pon("ultima", foto, ULTIMA_DURA)
        return foto

    def ahora(self) -> dict:
        """El cantoral publicado, montado."""
        foto = self._ultima()
        with self._hilo:
            if self._montado and self._montado["indice"]["foto"] == foto:
                return self._montado
            m = self.cache.lee(f"montado-{FORMATO}-{foto}")
            if not isinstance(m, dict):
                foto, archivos = self.cantoral.estado()
                m = monta(archivos, foto, self.cantoral.cuando(foto))
                self.cache.pon(f"montado-{FORMATO}-{foto}", m, MONTADO_DURA)
            self._montado = m
            return m

    def trozo(self, huella: str) -> Optional[str]:
        texto = self.ahora()["trozos"].get(huella)
        if texto is None:
            # Justo tras publicar, la red de Vercel aún da un momento el índice de antes.
            m = self.cache.lee(f"montado-{FORMATO}-{self.cache.lee('anterior')}")
            texto = m["trozos"].get(huella) if isinstance(m, dict) else None
        return texto


def register(app: Flask, cantoral) -> Catalogo:
    catalogo = Catalogo(cantoral)

    @app.after_request
    def catalogo_desde_otra_web(resp):
        # MCM App también es una web, en otra dirección.
        if request.path.startswith(RUTA):
            resp.headers["Access-Control-Allow-Origin"] = "*"
        return resp

    @app.route(RUTA)
    def catalogo_indice():
        r = jsonify(catalogo.indice())
        r.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
        # `stale-if-error`: si esto falla, se sigue dando lo último que se dio.
        r.headers["Vercel-CDN-Cache-Control"] = catalogo.en_la_red()
        r.headers["Vercel-Cache-Tag"] = "catalogo"
        return r

    @app.route(f"{RUTA}/<huella>.json")
    def catalogo_trozo(huella: str):
        texto = catalogo.trozo(huella)
        if texto is None:
            # De una versión anterior. La app vuelve a pedir el índice.
            abort(404, "Ese trozo ya no está: hay una versión más nueva.")
        return Response(texto, mimetype="application/json", headers={
            "Cache-Control": "public, max-age=31536000, immutable", "Vercel-CDN-Cache-Control": "max-age=31536000"})

    return catalogo
