#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""La mesa: lo que se está editando, entre todos, y lo que se publica de ello.

Solo con base de datos. Cada navegador guarda aquí lo suyo en cuanto lo escribe
y se lleva lo de los demás. El servidor no mezcla nada: si quien guarda no
partía de lo último, se le manda lo que le falta, lo junta él
(`editor/src/motor/juntar.ts`) y vuelve a probar. Por eso basta con un número,
`rev`, que sube con cada guardado.

Un borrador es la diferencia de un archivo con lo publicado. Su clave es la ruta
publicada, así que cada archivo tiene uno como mucho aunque cambie de número;
los que todavía no existen llevan `+` y su ruta.

Publicar pasa a `archivos` los borradores elegidos y apunta un envío, que
`editor.yml` va marcando hasta que está en las apps.
"""
from __future__ import annotations

from typing import Callable, Dict, List, Optional, Set, Tuple

import base

PARADO = 600  # segundos sin noticias para dar un envío por atascado
DE_CAMINO = ("espera", "lanzado", "github")
ABIERTOS = (*DE_CAMINO, "fallo")


def clave(e: dict) -> str:
    return "+" + e["path"] if e["antes"] is None else e["de"] or e["path"]


class Mesa:
    def __init__(self, cantoral: base.Cantoral):
        self.cantoral = cantoral

    def _rev(self, c) -> int:
        return c.execute("select rev from mesa").fetchone()[0]

    def _entradas(self, c, desde: int = -1) -> List[dict]:
        return [dict(zip(("clave", "path", "de", "antes", "texto", "quienes", "cuando"), f)) for f in c.execute(
            "select clave, path, de, antes, texto, quienes, extract(epoch from cuando)::bigint from borradores where rev > %s order by path", (desde,))]

    # ── Lo que hay ──

    def _novedades(self, c, foto: str, rev: int) -> dict:
        ahora, r = self.cantoral._foto(c), self._rev(c)
        out: dict = {"foto": ahora, "rev": r}
        if foto == ahora and rev == r:
            return out
        if foto != ahora:
            desde = int(foto) if foto.isdigit() and len(foto) < 18 else 0
            out["archivos"] = dict(c.execute(
                "select path, texto from archivos where publicacion > %s and (%s > 0 or texto is not null)", (desde, desde)).fetchall())
        es = self._entradas(c, rev if rev <= r else -1)
        pub = self.cantoral._hay(c, [e["clave"] for e in es])
        for e in es:
            # Lo que el navegador ya sabe no viaja.
            if e["texto"] == e["antes"]:
                e["igual"] = True
                del e["texto"]
            if e["antes"] is not None and e["antes"] == pub.get(e["clave"]):
                del e["antes"]
        out["borradores"] = es
        out["hay"] = [k for (k,) in c.execute("select clave from borradores")]
        out["propuestas"] = c.execute("select propuestas from mesa").fetchone()[0]
        return out

    def novedades(self, foto: str = "", rev: int = -1) -> dict:
        """Lo que ha cambiado desde esa versión. Sin ella, todo."""
        with base.tx() as c:
            c.execute("set transaction isolation level repeatable read")
            return self._novedades(c, foto, rev)

    # ── Guardar ──

    def guardar(self, foto: str, rev: int, pon: List[dict], quita: List[str], propuestas: List[str], quien: dict) -> dict:
        """Devuelve {rev, quienes}, o {tarde: novedades} si no partía de lo último."""
        from psycopg.types.json import Jsonb
        with base.tx(sola=True) as c:
            if (foto, rev) != (self.cantoral._foto(c), self._rev(c)):
                return {"tarde": self._novedades(c, foto, rev)}
            habia = {e["clave"]: e for e in self._entradas(c)}
            # Una nueva que cambia de número cambia de clave: se reconoce por el nombre.
            nuevas = {base.nombre_sin_numero(k): habia[k] for k in quita if k.startswith("+") and k in habia}
            filas, quienes = [], {}
            for x in pon:
                k = clave(x)
                v = habia.get(k) or (nuevas.get(base.nombre_sin_numero(k)) if k.startswith("+") else None)
                qs = v["quienes"] if v else []
                if not v or (v["path"], v["texto"]) != (x["path"], x["texto"]):
                    qs = [q for q in qs if q["id"] != quien["id"]] + [quien]
                quienes[k] = qs
                filas.append((k, x["path"], x["de"], x["antes"], x["texto"], Jsonb(qs), rev + 1))
            c.execute("delete from borradores where clave = any(%s)", ([*quita, *quienes],))
            with c.cursor() as k:
                k.executemany("insert into borradores (clave, path, de, antes, texto, quienes, rev) values (%s, %s, %s, %s, %s, %s, %s)", filas)
            c.execute("update mesa set rev = %s, propuestas = %s", (rev + 1, Jsonb(propuestas)))
        return {"rev": rev + 1, "quienes": quienes}

    # ── Publicar ──

    def publicar(self, foto: str, rev: int, claves: List[str], quien: str,
                 cierra: Callable[[List[str], Set[str]], Tuple[List[str], str]], revisa: Callable[[str, str], None]) -> dict:
        """Pasa a publicado lo elegido, todo o nada.

        `cierra(propuestas, lo que queda)` dice qué propuestas quedan hechas y con
        qué mensaje se publica; `revisa(ruta, texto)` protesta si algo no vale.
        Devuelve {novedades, propuestas}, {tarde}, {choques} o {falta: [clave, …]},
        las que tienen que ir con las elegidas porque les dejan el sitio.
        """
        with base.tx(sola=True) as c:
            if (foto, rev) != (self.cantoral._foto(c), self._rev(c)):
                return {"tarde": self._novedades(c, foto, rev)}
            todas = self._entradas(c)
            van = [e for e in todas if e["clave"] in claves]
            if not van:
                return {"novedades": self._novedades(c, foto, rev), "propuestas": []}
            for e in van:
                if e["texto"] is not None:
                    revisa(e["path"], e["texto"])
            habia = self.cantoral._hay(c, [p for e in van for p in (e["clave"], e["path"])])
            choques = [e["path"] for e in van if habia.get(e["clave"]) != e["antes"]]
            # Quien tiene ahora publicado el sitio al que va otra.
            suyas = {e["clave"] for e in van}
            ocupa = {e["path"] for e in van if e["texto"] is not None and e["path"] != e["clave"]
                     and habia.get(e["path"]) is not None and e["path"] not in suyas}
            falta = ocupa & {e["clave"] for e in todas}
            if choques or ocupa - falta:
                return {"choques": sorted({*choques, *(ocupa - falta)})}
            if falta:
                return {"falta": sorted(falta)}

            cambios: Dict[str, Optional[str]] = {e["clave"]: None for e in van if e["antes"] is not None}
            cambios.update({e["path"]: e["texto"] for e in van if e["texto"] is not None})
            cambios = {p: t for p, t in cambios.items() if habia.get(p) != t}
            hechas, mensaje = cierra(c.execute("select propuestas from mesa").fetchone()[0],
                                     {p for e in todas if e["clave"] not in suyas for p in (e["clave"].lstrip("+"), e["path"])})
            if cambios:
                n = self.cantoral._apunta(c, quien, mensaje, "editor", cambios, habia,
                                          {e["path"]: e["de"] for e in van if e["de"] and e["texto"] is not None})
                c.execute("insert into envios (publicacion) values (%s)", (n,))
            c.execute("delete from borradores where clave = any(%s)", (list(suyas),))
            c.execute("update mesa set rev = rev + 1, propuestas = propuestas - %s::text[]", (hechas,))
            return {"novedades": self._novedades(c, foto, rev), "propuestas": hechas}

    # ── De camino a las apps ──

    def envios(self) -> List[dict]:
        """Las últimas publicaciones: qué llevan y por dónde van."""
        with base.tx() as c:
            filas = c.execute(
                "select e.id, e.estado, e.sha, e.url, e.nota, extract(epoch from p.cuando)::bigint, extract(epoch from e.cambiado)::bigint, "
                "e.cambiado < now() - make_interval(secs => %s), p.quien, p.mensaje, "
                # De una que se mueve basta con dónde queda.
                "(select coalesce(json_agg(json_build_object('path', v.path, 'de', v.de, 'borrada', v.texto is null) order by v.path), '[]') from versiones v "
                " where v.publicacion = p.id and not (v.texto is null and exists (select 1 from versiones w where w.publicacion = p.id and w.de = v.path))) "
                "from envios e join publicaciones p on p.id = e.publicacion order by e.id desc limit 40", (PARADO,)).fetchall()
        return [{"id": i, "estado": "parado" if viejo and estado in DE_CAMINO else estado, "sha": sha, "url": url, "nota": nota,
                 "cuando": cuando, "cambiado": cambiado, "quien": quien, "mensaje": mensaje, "archivos": archivos}
                for i, estado, sha, url, nota, cuando, cambiado, viejo, quien, mensaje, archivos in filas]

    def ultimo_envio(self) -> Optional[dict]:
        """El más atrasado de los que no han llegado o, si han llegado todos, el último."""
        with base.tx() as c:
            f = c.execute("select id, estado, cambiado < now() - make_interval(secs => %s) from envios "
                          "order by estado = 'listo', case when estado = 'listo' then -id else id end limit 1", (PARADO,)).fetchone()
        return {"id": f[0], "estado": "parado" if f[2] and f[1] in DE_CAMINO else f[1]} if f else None

    def avisado(self, fallo: str) -> None:
        """Se ha llamado a GitHub para lo que haya sin llegar, o no se ha podido y `fallo` dice por qué."""
        with base.tx() as c:
            c.execute("update envios set estado = %s, nota = %s, cambiado = now() where estado = any(%s)",
                      ("espera" if fallo else "lanzado", fallo, list(ABIERTOS)))

    def hasta(self) -> int:
        """El último envío de los que van de camino, o 0."""
        with base.tx() as c:
            return c.execute("select coalesce(max(id), 0) from envios where estado = any(%s)", (list(ABIERTOS),)).fetchone()[0]

    def marcar(self, hasta: int, estado: str, sha: str = "", url: str = "", nota: str = "") -> None:
        with base.tx() as c:
            c.execute("update envios set estado = %s, nota = %s, cambiado = now(), sha = coalesce(nullif(%s, ''), sha), "
                      "url = coalesce(nullif(%s, ''), url) where id <= %s and estado = any(%s)", (estado, nota, sha, url, hasta, list(ABIERTOS)))
