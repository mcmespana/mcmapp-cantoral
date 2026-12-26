#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""La base de datos del editor (Postgres; la de verdad está en Neon).

Con `DATABASE_URL` puesta, el cantoral, los usuarios y los ajustes se guardan
ahí. Sin ella, todo sigue en archivos (el NAS, o en local) y nada de esto se
usa. El resto del código no sabe cuál de las dos hay:

  - `Documento`: usuarios, ajustes, propuestas… Un JSON con nombre.
  - `Cantoral`: las canciones y todo lo editable. Su gemelo en archivos es
    `editor_api.EnDisco`.
  - `Presencia`: quién está editando ahora.

Lo que se está editando, sin publicar, está en `mesa.py`.

El esquema está en `esquema/*.sql` y se pone solo la primera vez.
"""
from __future__ import annotations

import fcntl
import hashlib
import json
import os
import re
import tempfile
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Callable, Dict, Iterator, List, Optional

from flask import g, has_app_context

ESQUEMA = Path(__file__).resolve().parent / "esquema"
CERROJO = 7_202_612  # de la base entera: publicar y migrar van de uno en uno
SIGUE = 25  # segundos sin latir para darlo por ido

_pozo = None
_pozo_de: tuple = ()
_hilo = threading.Lock()


def url() -> str:
    return (os.environ.get("DATABASE_URL") or "").strip()


def hay() -> bool:
    return bool(url())


def temporal(nombre: str) -> Path:
    c = Path(tempfile.gettempdir()) / "cantoral-editor"
    c.mkdir(mode=0o700, exist_ok=True)
    return c / nombre


def huella(texto: Optional[str]) -> str:
    return "" if texto is None else hashlib.md5(texto.encode("utf-8")).hexdigest()


def _abrir():
    """Las conexiones de este proceso. La primera pone el esquema al día."""
    global _pozo, _pozo_de
    with _hilo:
        quien = (os.getpid(), url())
        if _pozo is None or _pozo_de != quien:
            from psycopg_pool import ConnectionPool  # aquí: sin base de datos no hace falta
            # Neon va detrás de un pgbouncer, que no admite sentencias preparadas.
            p = ConnectionPool(url(), min_size=0, max_size=5, max_idle=120, timeout=15, open=True,
                               check=ConnectionPool.check_connection,
                               kwargs={"prepare_threshold": None, "connect_timeout": 10})
            with p.connection() as c:
                _migrar(c)
            _pozo, _pozo_de = p, quien
        return _pozo


def _migrar(c) -> None:
    c.execute("select pg_advisory_xact_lock(%s)", (CERROJO,))
    c.execute("create table if not exists migraciones (nombre text primary key, cuando timestamptz not null default now())")
    hechas = {n for (n,) in c.execute("select nombre from migraciones")}
    for f in sorted(ESQUEMA.glob("*.sql")):
        if f.name not in hechas:
            c.execute(f.read_text(encoding="utf-8"))
            c.execute("insert into migraciones (nombre) values (%s)", (f.name,))


@contextmanager
def tx(sola: bool = False) -> Iterator:
    """Una transacción. Con `sola`, ninguna otra de estas corre a la vez."""
    with _abrir().connection() as c:
        if sola:
            c.execute("select pg_advisory_xact_lock(%s)", (CERROJO,))
        yield c


# ─────────── Documentos ─────────── #

class Documento:
    """Un JSON con nombre, en la base de datos o en su archivo de siempre."""

    def __init__(self, nombre: str, archivo: Callable[[], Path]):
        self.nombre, self.archivo = nombre, archivo
        self._cache: Dict[str, object] = {"marca": None, "datos": None}
        self._hilo = threading.Lock()

    def _memo(self) -> dict:
        """En una misma petición se lee una vez: quién es se pregunta a cada paso."""
        if not has_app_context():
            return {}
        if "documentos" not in g:
            g.documentos = {}
        return g.documentos

    def leer(self) -> dict:
        if hay():
            memo = self._memo()
            if self.nombre not in memo:
                with tx() as c:
                    f = c.execute("select datos from documentos where nombre = %s", (self.nombre,)).fetchone()
                memo[self.nombre] = f[0] if f else {}
            return memo[self.nombre]
        p = self.archivo()
        try:
            s = p.stat()
        except OSError:
            return {}
        marca = (str(p), s.st_mtime_ns, s.st_size, s.st_ino)
        if self._cache["marca"] != marca:
            # Si está roto, que falle: tomarlo por vacío abriría la puerta a cualquiera.
            self._cache.update(datos=json.loads(p.read_text(encoding="utf-8")), marca=marca)
        return self._cache["datos"]  # type: ignore[return-value]

    @contextmanager
    def cambiar(self) -> Iterator[dict]:
        """Los datos para modificarlos, y se guardan al salir. Vale entre procesos."""
        if hay():
            from psycopg.types.json import Jsonb
            with tx() as c:
                c.execute("insert into documentos (nombre, datos) values (%s, '{}') on conflict do nothing", (self.nombre,))
                datos = c.execute("select datos from documentos where nombre = %s for update", (self.nombre,)).fetchone()[0]
                memo = self._memo()
                memo[self.nombre] = datos  # lo que se lea aquí dentro es ya lo de después del cerrojo
                try:
                    yield datos
                    c.execute("update documentos set datos = %s, cambiado = now() where nombre = %s", (Jsonb(datos), self.nombre))
                except BaseException:
                    memo.pop(self.nombre, None)
                    raise
            return
        p = self.archivo()
        with self._hilo, open(p.with_name(p.name + ".lock"), "w") as cerrojo:
            fcntl.flock(cerrojo, fcntl.LOCK_EX)
            datos = json.loads(json.dumps(self.leer()))
            yield datos
            tmp = p.with_name(p.name + ".tmp")
            with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
                json.dump(datos, f, indent=2, ensure_ascii=False)
            os.replace(tmp, p)


# ─────────── Presencia ─────────── #

class Presencia:
    """Quién está. En archivos va en la carpeta temporal: uno por pestaña abierta."""

    def __init__(self, de: str):
        self.carpeta = temporal(f"presencia-{huella(de)[:12]}")

    def late(self, uno: str, datos: dict) -> List[dict]:
        """Apunta que `uno` sigue aquí y devuelve a los demás."""
        if hay():
            from psycopg.types.json import Jsonb
            with tx() as c:
                c.execute("insert into presencia (id, datos) values (%s, %s) on conflict (id) do update "
                          "set datos = excluded.datos, visto = now()", (uno, Jsonb(datos)))
                c.execute("delete from presencia where visto < now() - interval '1 hour'")
                return [{**d, "id": i} for i, d in c.execute(
                    "select id, datos from presencia where id <> %s and visto > now() - make_interval(secs => %s) order by id",
                    (uno, SIGUE))]
        self.carpeta.mkdir(mode=0o700, exist_ok=True)
        tmp = self.carpeta / f".{uno}"
        tmp.write_text(json.dumps(datos), encoding="utf-8")
        os.replace(tmp, self.carpeta / f"{uno}.json")
        out, ahora = [], time.time()
        for p in sorted(self.carpeta.glob("*.json")):
            try:
                hace = ahora - p.stat().st_mtime
                if hace > 3600:
                    p.unlink()
                elif hace < SIGUE and p.stem != uno:
                    out.append({**json.loads(p.read_text(encoding="utf-8")), "id": p.stem})
            except (OSError, ValueError):
                continue  # se acaba de ir
        return out

    def adios(self, uno: str) -> None:
        if hay():
            with tx() as c:
                c.execute("delete from presencia where id = %s", (uno,))
        else:
            (self.carpeta / f"{uno}.json").unlink(missing_ok=True)


# ─────────── El cantoral ─────────── #

def nombre_sin_numero(path: str) -> str:
    return re.sub(r"^\d+\s*\.\s*", "", path.rsplit("/", 1)[-1])


def _de_donde(cambios: Dict[str, Optional[str]], habia: Dict[str, Optional[str]]) -> Dict[str, str]:
    """De los que aparecen, cuáles son otro que se va con el nombre cambiado."""
    se_van = [p for p, t in cambios.items() if t is None and habia.get(p) is not None]
    parejas = [((habia[d] == t, d.rsplit("/", 1)[0] == p.rsplit("/", 1)[0]), p, d)
               for p, t in cambios.items() if t is not None and habia.get(p) is None
               for d in se_van if nombre_sin_numero(d) == nombre_sin_numero(p)]
    # Hay canciones distintas con el mismo nombre: primero la del mismo texto, luego la de su carpeta.
    out: Dict[str, str] = {}
    for _, p, d in sorted(parejas, reverse=True):
        if p not in out and d not in out.values():
            out[p] = d
    return out


class Cantoral:
    """Lo editable, en la base de datos. La versión es la última publicación."""

    def _foto(self, c) -> str:
        return str(c.execute("select coalesce(max(id), 0) from publicaciones").fetchone()[0])

    def _hay(self, c, paths: Optional[List[str]] = None) -> Dict[str, Optional[str]]:
        if paths is None:
            return dict(c.execute("select path, texto from archivos where texto is not null").fetchall())
        return dict(c.execute("select path, texto from archivos where path = any(%s)", (paths,)).fetchall())

    def foto(self) -> str:
        with tx() as c:
            return self._foto(c)

    def estado(self) -> tuple:
        """La versión y todos los archivos, de la misma vez."""
        with tx() as c:
            c.execute("set transaction isolation level repeatable read")
            return self._foto(c), self._hay(c)

    def cuando(self, foto: str) -> int:
        """De cuándo es una versión, en milisegundos. Nunca menos que la anterior:
        `cuando` es la hora a la que se pidió publicar, y dos se pueden cruzar."""
        with tx() as c:
            return c.execute("select coalesce(extract(epoch from max(cuando)) * 1000, 0)::bigint from publicaciones "
                             "where id <= %s", (int(foto),)).fetchone()[0]

    def ultima(self) -> Optional[dict]:
        with tx() as c:
            f = c.execute("select id, quien, mensaje from publicaciones where origen <> 'historia' order by id desc limit 1").fetchone()
        return {"id": f[0], "quien": f[1], "mensaje": f[2]} if f else None

    def _apunta(self, c, quien: str, mensaje: str, origen: str, cambios: Dict[str, Optional[str]],
                habia: Dict[str, Optional[str]], de: Optional[Dict[str, str]] = None) -> int:
        n = c.execute("insert into publicaciones (quien, mensaje, origen) values (%s, %s, %s) returning id",
                      (quien, mensaje, origen)).fetchone()[0]
        de = _de_donde(cambios, habia) if de is None else de
        # Al estrenar, lo último del historial de git es ya lo que hay: no se apunta dos veces.
        ya = {} if habia else dict(c.execute("select distinct on (path) path, texto from versiones order by path, id desc").fetchall())
        with c.cursor() as k:
            k.executemany("insert into archivos (path, texto, publicacion) values (%s, %s, %s) on conflict (path) "
                          "do update set texto = excluded.texto, publicacion = excluded.publicacion",
                          [(p, t, n) for p, t in cambios.items()])
            k.executemany("insert into versiones (path, texto, de, publicacion) values (%s, %s, %s, %s)",
                          [(p, t, de.get(p), n) for p, t in cambios.items() if p not in ya or ya[p] != t])
        return n

    def publicar(self, cambios: Dict[str, Optional[str]], antes: Dict[str, Optional[str]], quien: str, mensaje: str) -> bool:
        """Publica sin pasar por la mesa: lo que se guarda desde las apps. Todo o nada;
        False si algo ya no está como en `antes`. Lo que haya a medias de esas mismas
        canciones lo junta cada navegador, como cuando llega algo de GitHub."""
        with tx(sola=True) as c:
            habia = self._hay(c, list(cambios))
            if any(habia.get(p) != antes.get(p) for p in cambios):
                return False
            n = self._apunta(c, quien, mensaje, "editor", cambios, habia)
            c.execute("insert into envios (publicacion) values (%s)", (n,))
        return True

    # ── Historial ──

    def historial(self, path: str) -> List[dict]:
        """Sigue a la canción aunque haya cambiado de número o de categoría."""
        out: List[dict] = []
        vistos = set()
        desde = None
        with tx() as c:
            while path and path not in vistos and len(out) < 60:
                vistos.add(path)
                filas = c.execute(
                    "select v.id, p.cuando, p.quien, p.mensaje, v.de, v.texto is null from versiones v join publicaciones p on p.id = v.publicacion "
                    "where v.path = %s and (%s::bigint is null or v.id < %s) order by v.id desc limit 60", (path, desde, desde)).fetchall()
                aqui, path = path, ""
                for i, cuando, quien, mensaje, de, borrada in filas:
                    if borrada:
                        continue
                    out.append({"version": str(i), "fecha": cuando.isoformat(), "autor": quien, "asunto": mensaje, "en": aqui})
                    if de:
                        path, desde = de, i
                        break
        return out[:60]

    def version(self, path: str, version: str) -> Optional[str]:
        if not re.fullmatch(r"\d{1,18}", version):
            return None
        with tx() as c:
            f = c.execute("select texto from versiones where id = %s and path = %s", (int(version), path)).fetchone()
        return f[0] if f else None

    # ── Con GitHub ──

    def juntar_con_github(self, alli: Dict[str, str]) -> dict:
        """Pone de acuerdo la base de datos con lo que hay en el repositorio.

        Lo que ha cambiado solo allí, entra; lo que ha cambiado solo aquí, se
        devuelve en `bajar` para que lo suba quien llama. Si ha cambiado en los
        dos sitios se queda lo del editor, y lo otro va al historial.
        """
        with tx(sola=True) as c:
            filas = {p: (t, e) for p, t, e in c.execute("select path, texto, en_github from archivos")}
            primera = not filas
            entra: Dict[str, Optional[str]] = {}
            bajar: Dict[str, Optional[str]] = {}
            choca: Dict[str, Optional[str]] = {}
            for p in {*filas, *alli}:
                a = alli.get(p)
                d, e = filas.get(p, (None, None))
                if a == d:
                    continue
                if p not in filas or huella(d) == e:
                    entra[p] = a
                    continue
                bajar[p] = d
                visto = huella(a) == (e or "") or c.execute(
                    "select 1 from versiones where path = %s and texto is not distinct from %s limit 1", (p, a)).fetchone()
                if not visto:
                    choca[p] = a
            if entra:
                self._apunta(c, "GitHub", "El cantoral que había" if primera else "Cambios hechos en GitHub", "github",
                             entra, {p: d for p, (d, _) in filas.items()})
            if choca:
                self._apunta(c, "GitHub", "Cambiado a la vez en GitHub", "github", choca, {p: filas[p][0] for p in choca})
                self._apunta(c, "Editor", "Se queda la del editor", "editor", {p: filas[p][0] for p in choca}, choca)
            with c.cursor() as k:
                k.executemany("update archivos set en_github = %s where path = %s",
                              [(huella(alli.get(p)), p) for p in {*filas, *alli} if p not in bajar])
            quien = c.execute(
                "select distinct on (p.id) p.quien, p.mensaje from publicaciones p join archivos a on a.publicacion = p.id "
                "where a.path = any(%s) and p.origen = 'editor' order by p.id", (list(bajar),)).fetchall() if bajar else []
        return {"entran": len(entra), "chocan": sorted(choca), "bajar": bajar,
                "de": [{"quien": q, "mensaje": m} for q, m in quien]}

    def meter_historia(self, commits: List[dict]) -> int:
        """El historial de git, de lo más viejo a lo más nuevo. Va antes que lo demás:
        solo se admite mientras no se haya publicado nada."""
        with tx(sola=True) as c:
            if c.execute("select 1 from publicaciones where origen <> 'historia' limit 1").fetchone():
                raise ValueError("Ya se ha empezado a publicar: el historial de antes no se puede meter detrás.")
            for x in commits:
                n = c.execute("insert into publicaciones (cuando, quien, mensaje, origen) values (%s, %s, %s, 'historia') returning id",
                              (x["cuando"], x["quien"], x["mensaje"])).fetchone()[0]
                with c.cursor() as k:
                    k.executemany("insert into versiones (path, texto, de, publicacion) values (%s, %s, %s, %s)",
                                  [(v["path"], v["texto"], v.get("de"), n) for v in x["versiones"]])
        return len(commits)
