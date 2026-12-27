#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""La sección Coros del editor: ver y cambiar los coros y sus playlists (`coros.py`).

Lo que se toca aquí no se publica: les llega a las apps en el momento, y queda en el
historial con el nombre de quien lo ha hecho. Quien solo propone mira, pero no toca
(lo corta `editor_api.py`).

  GET    /api/editor/coros                          {coros, listas, copia, sinCopiar}
  POST   /api/editor/coros                          {nombre}: uno nuevo
  PUT    /api/editor/coros/<coro>                   {nombre}
  DELETE /api/editor/coros/<coro>                   sus playlists se quedan sueltas seis meses
  GET    /api/editor/coros/<coro>/directo           {directo}; DELETE lo cierra
  POST   /api/editor/coros/listas                   {lista, coro?, fecha?, dia?}: una nueva
  PUT    /api/editor/coros/listas/<código>          {lista, era, dia?}: lo que lleva dentro
  PUT    /api/editor/coros/<coro>/listas/<código>   {fecha, dia, otraVez?}: cuándo se canta. Si
                                                    no estaba en ese coro, entra
  POST   /api/editor/coros/quitar                   {codigos, coro?, borrar?}
  GET    /api/editor/coros/papelera                 {cosas}: lo borrado
  GET    /api/editor/coros/historial/<código>       {versiones}
  POST   /api/editor/coros/recuperar                {coro} o {codigo, version?}

Todo lo que cambia algo devuelve cómo han quedado los coros y las playlists tocados
(null: ya no está), con la misma forma que el primero.
"""
from __future__ import annotations

import random
from typing import List, Optional

from flask import Flask, abort, g, jsonify, request

import base
import nube
from coros import (APUNTE_RX, CODIGO_RX, CORO_RX, NADA, SEIS_MESES, Ambito, Cambio, Coros, ahora_ms, clave_nombre, cuerpo, entrada_buena, hora,
                   lista_buena, ruta_coro, ruta_lista, una_linea)

RAIZ = "/api/editor/coros"
EL_EDITOR = "editor"  # en `ownerDeviceId`: así las apps ven que la ha cambiado otro
MISMA_VEZ = 6 * 86_400_000  # como en las apps: antes de esto, es la misma vez que se cantó
DE_UNA_VEZ = 30


class Choque(Exception):
    """La han cambiado mientras tanto. Lleva cómo está ahora."""

    def __init__(self, lista: Optional[dict]):
        super().__init__("choque")
        self.lista = lista


def _id_nuevo(nombre: str) -> str:
    cola = "".join(random.choice("abcdefghijklmnopqrstuvwxyz0123456789") for _ in range(4))
    return f"{clave_nombre(nombre)[:40].strip('-') or 'coro'}-{cola}"


def _apunta(k: Cambio, coro: str, codigo: str, fecha: int, dia: str, songs: List[str], era: Optional[int] = None) -> None:
    """Lo cantado. Retocar una playlist corrige su apunte; no cuenta otra vez.
    Con `era`, la fecha estaba mal puesta: el apunte se cambia de día."""
    if not APUNTE_RX.match(f"{dia}-{codigo}"):
        return
    raiz = ruta_coro(coro, "log") + "/"
    suyos = sorted(((f.datos["at"], r) for r, f in k.filas.items() if r.startswith(raiz) and r.endswith(f"-{codigo}") and f.viva and f.datos.get("at")))
    cerca = [r for at, r in suyos if abs(at - (era or fecha)) < MISMA_VEZ]
    if cerca and era is None:
        return k.pon(cerca[-1], {**k.hay(cerca[-1]), "songs": songs})
    for r in cerca:
        k.pon(r, None)
    k.pon(f"{raiz}{dia}-{codigo}", {"at": fecha, "code": codigo, "songs": songs})


def register(app: Flask, coros: Optional[Coros]) -> None:  # noqa: C901 — un sitio para todas las rutas
    if coros is None:
        return
    docs = coros.docs

    def yo() -> tuple:
        u = g.get("yo") or {}
        return "editor", u.get("nombre") or u.get("usuario") or "", str(u.get("id") or "")

    def foto(a: Ambito) -> dict:
        """Lo que hay de `a`, sin preguntar a Firebase: se acaba de mirar."""
        filas = docs.filas(a)
        vivos = coros.montar(filas, ("playlists", "log", "repertorios"))
        listas = {r.split("/")[1]: f.datos for r, f in filas.items() if r.startswith("playlistShares/")}
        if a.coros != "*":
            vivos = {x: vivos.get(x) for x in a.coros}
        if a.listas != "*":
            listas = {x: listas.get(x) for x in a.listas}
        return {"coros": vivos, "listas": {x: d for x, d in listas.items() if d or a.listas != "*"}}

    def cambia(a: Ambito, hacer) -> None:
        docs.cambia(a, hacer, *yo())

    def bien(a: Ambito, **mas):
        return jsonify({"ok": True, **foto(a), **mas})

    def el(x, rx, dice: str) -> str:
        if not isinstance(x, str) or not rx.match(x):
            abort(400, dice)
        return x

    def el_coro(x) -> str:
        return el(x, CORO_RX, "Ese coro no se entiende.")

    def el_codigo(x) -> str:
        return el(x, CODIGO_RX, "El código son cuatro cifras.")

    def vivo(k: Cambio, coro: str) -> dict:
        return k.hay(ruta_coro(coro)) or abort(404, "Ese coro ya no está.")

    def mia(lista: dict, antes: Optional[dict] = None) -> dict:
        antes = antes or {}
        quien = yo()[1] or lista.get("by")
        d = {**lista, "createdAt": antes.get("createdAt") or lista["createdAt"], "updatedAt": max(ahora_ms(), (antes.get("updatedAt") or 0) + 1),
             "expiresAt": ahora_ms() + SEIS_MESES, "ownerDeviceId": EL_EDITOR, "by": quien}
        return {x: v for x, v in d.items() if v is not None}

    @app.errorhandler(Choque)
    def choque(e):
        dice = "La han cambiado mientras tanto." if e.lista else "La han borrado mientras tanto."
        return jsonify({"error": dice, "choque": True, "lista": e.lista}), 409

    # ── Mirar ──

    @app.route(RAIZ)
    def editor_coros():
        docs.al_dia(Ambito(listas="*", coros="*"))
        return bien(Ambito(listas="*", coros="*"), copia=coros.copia, sinCopiar=docs.sin_copiar())

    @app.route(f"{RAIZ}/historial/<codigo>")
    def editor_lista_historial(codigo: str):
        with base.tx() as c:
            v = c.execute("select id, cuando, quien, origen, nota, datos from coros_versiones where ruta = %s order by id desc",
                          (ruta_lista(el_codigo(codigo)),)).fetchall()
        return jsonify({"versiones": [{"id": i, "cuando": int(t.timestamp() * 1000), "quien": q, "origen": o, "nota": n, "lista": d}
                                      for i, t, q, o, n, d in v]})

    @app.route(f"{RAIZ}/papelera")
    def editor_coros_papelera():
        with base.tx() as c:
            v = c.execute(
                "select d.ruta, d.cambiado, era.datos, fin.quien, fin.origen from coros_docs d "
                "join lateral (select datos from coros_versiones where ruta = d.ruta and datos is not null order by id desc limit 1) era on true "
                "left join lateral (select quien, origen, nota from coros_versiones where ruta = d.ruta order by id desc limit 1) fin on true "
                "where d.huella = '' and (d.ruta ~ '^choirs/[^/]+$' or d.ruta ~ '^playlistShares/') and coalesce(fin.nota, '') not like 'Ahora, %%' "
                "order by d.cambiado desc limit 300").fetchall()
        return jsonify({"cosas": [{"que": "coro" if r.startswith("choirs/") else "lista", "id": r.split("/")[1], "cuando": int(t.timestamp() * 1000),
                                   "datos": d, "quien": q or "", "origen": o or ""} for r, t, d, q, o in v]})

    # ── Coros ──

    @app.route(RAIZ, methods=["POST"])
    def editor_coro_nuevo():
        nombre = una_linea(cuerpo().get("nombre"), 60)
        coro = _id_nuevo(nombre)
        origen, quien, _ = yo()
        coros.crear(coro, nombre, ahora_ms(), {"deviceId": EL_EDITOR, **({"name": quien} if quien else {})}, origen, quien)
        return bien(Ambito(coros=(coro,)), id=coro)

    @app.route(f"{RAIZ}/<coro>", methods=["PUT"])
    def editor_coro_nombre(coro: str):
        nombre = una_linea(cuerpo().get("nombre"), 60)
        if len(nombre) < 3:
            abort(400, "El nombre es demasiado corto.")
        a = Ambito(coros=(el_coro(coro),))
        cambia(a, lambda k: k.pon(ruta_coro(coro), {**vivo(k, coro), "name": nombre, "nameKey": clave_nombre(nombre)}))
        return bien(a)

    @app.route(f"{RAIZ}/<coro>", methods=["DELETE"])
    def editor_coro_fuera(coro: str):
        a = Ambito(coros=(el_coro(coro),))

        def hacer(k: Cambio):
            for ruta in [r for r, f in k.filas.items() if f.viva]:
                k.pon(ruta, None)
        cambia(a, hacer)
        return bien(a)

    @app.route(f"{RAIZ}/<coro>/directo", methods=["GET", "DELETE"])
    def editor_directo(coro: str):
        ruta = f"choirSessions/{el_coro(coro)}"
        if docs.nube is None:
            return jsonify({"directo": None})
        try:
            if request.method == "DELETE":
                docs.nube.quita(ruta)
                return jsonify({"directo": None})
            d, _ = docs.nube.lee(ruta)
        except nube.SinNube:
            abort(502, "El directo no contesta. Prueba otra vez.")
        d = d if isinstance(d, dict) else {}
        desde = d.get("startedAt") or d.get("createdAt") or 0
        hasta = d.get("expiresAt") or desde + 86_400_000
        if not desde or hasta < ahora_ms():
            return jsonify({"directo": None})
        ahora = d.get("current") if isinstance(d.get("current"), dict) else {}
        quien = d.get("master") if isinstance(d.get("master"), dict) else {}
        return jsonify({"directo": {"desde": desde, "ultimo": d.get("lastActivity") or d.get("updatedAt") or desde,
                                    "quien": str(quien.get("name") or ""), "cancion": str(ahora.get("title") or "")}})

    # ── Playlists ──

    @app.route(f"{RAIZ}/listas", methods=["POST"])
    def editor_lista_nueva():
        b = cuerpo()
        lista = mia(lista_buena(b.get("lista")))
        coro = el_coro(b["coro"]) if b.get("coro") else ""
        fecha = hora(b.get("fecha"))
        codigo = coros.codigo_libre()
        a = Ambito(listas=(codigo,), coros=(coro,) if coro else ())

        def hacer(k: Cambio):
            if k.hay(ruta_lista(codigo)) is not None:
                abort(409, "Ese código lo acaban de coger. Prueba otra vez.")
            k.pon(ruta_lista(codigo), {**lista, **({"choirId": coro, "choirName": vivo(k, coro)["name"]} if coro else {})})
            if coro:
                k.pon(ruta_coro(coro, "playlists", codigo), entrada_buena({**lista, "updatedAt": fecha, "songCount": len(lista["songs"])}))
                _apunta(k, coro, codigo, fecha, str(b.get("dia") or ""), [s["filename"] for s in lista["songs"]])
        cambia(a, hacer)
        return bien(a, codigo=codigo)

    @app.route(f"{RAIZ}/listas/<codigo>", methods=["PUT"])
    def editor_lista_guarda(codigo: str):
        b = cuerpo()
        lista = lista_buena(b.get("lista"))
        # Está en los coros que la tengan en su lista, diga lo que diga ella.
        a = Ambito(listas=(el_codigo(codigo),), coros=coros.de_quien(codigo))

        def hacer(k: Cambio):
            antes = k.hay(ruta_lista(codigo))
            if (antes or {}).get("updatedAt") != b.get("era"):
                raise Choque(antes)
            k.pon(ruta_lista(codigo), mia(lista, antes))
            for coro in a.coros:
                e = k.hay(ruta_coro(coro, "playlists", codigo))
                if e is None:
                    continue
                # Su sitio en el coro lo da la fecha: retocar una antigua no la pone la primera.
                k.pon(ruta_coro(coro, "playlists", codigo), {**e, "name": lista.get("name") or e["name"], "songCount": len(lista["songs"])})
                _apunta(k, coro, codigo, e["updatedAt"], str(b.get("dia") or ""), [s["filename"] for s in lista["songs"]])
        cambia(a, hacer)
        return bien(a)

    @app.route(f"{RAIZ}/<coro>/listas/<codigo>", methods=["PUT"])
    def editor_lista_en_coro(coro: str, codigo: str):
        b = cuerpo()
        fecha, dia = hora(b.get("fecha")), str(b.get("dia") or "")
        a = Ambito(listas=(el_codigo(codigo),), coros=(el_coro(coro),))

        def hacer(k: Cambio):
            nombre = vivo(k, coro)["name"]
            lista = k.hay(ruta_lista(codigo)) or abort(404, "Esa playlist ya no está.")
            songs = [s["filename"] for s in lista.get("songs") or [] if s.get("filename")]
            e = k.hay(ruta_coro(coro, "playlists", codigo))
            if e is None:
                k.pon(ruta_lista(codigo), mia({**lista, "choirId": coro, "choirName": nombre}, lista))
            k.pon(ruta_coro(coro, "playlists", codigo),
                  {**e, "updatedAt": fecha} if e else entrada_buena({**lista, "updatedAt": fecha, "songCount": len(songs)}))
            if songs:
                _apunta(k, coro, codigo, fecha, dia, songs, e["updatedAt"] if e and not b.get("otraVez") else None)
        cambia(a, hacer)
        return bien(a)

    @app.route(f"{RAIZ}/quitar", methods=["POST"])
    def editor_listas_fuera():
        b = cuerpo()
        codigos = b.get("codigos")
        if not isinstance(codigos, list) or not 0 < len(codigos) <= DE_UNA_VEZ:
            abort(400, f"De una vez, entre una y {DE_UNA_VEZ}.")
        codigos = tuple(sorted({el_codigo(x) for x in codigos}))
        borrar = bool(b.get("borrar"))
        suyos = (el_coro(b["coro"]),) if b.get("coro") else tuple(sorted({x for y in codigos for x in coros.de_quien(y)}))
        a = Ambito(listas=codigos, coros=suyos)

        def hacer(k: Cambio):
            for codigo in codigos:
                for coro in suyos:
                    k.pon(ruta_coro(coro, "playlists", codigo), None)
                if borrar:
                    k.pon(ruta_lista(codigo), None)
        cambia(a, hacer)
        return bien(a)

    # ── Volver atrás ──

    @app.route(f"{RAIZ}/recuperar", methods=["POST"])
    def editor_coros_recuperar():
        b = cuerpo()

        def era(k: Cambio, ruta: str) -> Optional[dict]:
            f = k.c.execute("select datos from coros_versiones where ruta = %s and datos is not null order by id desc limit 1", (ruta,)).fetchone()
            return f and f[0]

        if b.get("coro"):
            coro = el_coro(b["coro"])
            a = Ambito(coros=(coro,))

            def hacer(k: Cambio):
                lapida = k.filas.get(ruta_coro(coro), NADA)
                if lapida.viva or not lapida.ruta:
                    abort(409, "Ese coro no está borrado.")
                # Lo que se fue con él; lo que ya estaba borrado de antes, no.
                for ruta in [r for r, f in k.filas.items() if not f.viva and f.cambiado == lapida.cambiado]:
                    k.pon(ruta, era(k, ruta), "Recuperado")
            cambia(a, hacer)
            return bien(a)

        codigo = el_codigo(b.get("codigo"))
        a = Ambito(listas=(codigo,), coros=coros.de_quien(codigo, tambien_borradas=True))

        def hacer_lista(k: Cambio):
            ruta = ruta_lista(codigo)
            antes = k.hay(ruta)
            if b.get("version"):
                f = k.c.execute("select datos from coros_versiones where id = %s and ruta = %s and datos is not null", (b["version"], ruta)).fetchone()
                datos = f and f[0]
            else:
                datos = era(k, ruta)
            if not datos:
                abort(404, "Esa versión ya no está.")
            k.pon(ruta, mia(datos, antes), "Recuperada")
            for coro in a.coros:
                suya = ruta_coro(coro, "playlists", codigo)
                e = k.hay(suya)
                if e is None and antes is None and k.hay(ruta_coro(coro)) and coro == datos.get("choirId", coro):
                    e = era(k, suya)
                if e:
                    k.pon(suya, {**e, "name": datos.get("name") or e["name"], "songCount": len(datos["songs"])}, "Recuperada")
        if b.get("version") is not None and not isinstance(b["version"], int):
            abort(400, "Esa versión no se entiende.")
        cambia(a, hacer_lista)
        return bien(a)
