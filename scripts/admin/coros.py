#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Los coros y sus playlists: en la base de datos, con una copia al día en Firebase.

Manda la base de datos. Las apps desde MCM App 2.8 y MCM Cantoral 1.2, y la sección
Coros del editor, leen y guardan aquí. Las de antes siguen con Firebase, así que los
cambios van en los dos sentidos:

  - Lo que se guarda aquí se copia allí en el momento.
  - Antes de leer o guardar algo se mira si allí ha cambiado, y si ha cambiado, entra.

De cada cosa se sabe qué hay aquí (`huella`) y qué había allí la última vez que se
supo (`en_firebase`). Con eso y con lo que hay allí ahora se decide:

  allí está como se dejó    lo que falte por copiar, se copia
  solo ha cambiado allí     entra
  ha cambiado en los dos    se queda lo último, y lo otro va al historial

No se borra nada: lo borrado se queda sin datos y su historial sigue. Si Firebase no
contesta, aquí se guarda igual y se copia más tarde. Si la que no contesta es esta
web, las apps escriben en Firebase, como siempre, y de ahí se recoge.

Para las apps, sin contraseña, con la misma confianza que las reglas de Firebase:

  GET    /api/coros                         {coros: {id: …}, copia}
  GET    /api/coros/<id>                    {coro, copia}, con lo cantado
  PUT    /api/coros/<id>                    {name, createdAt, createdBy}: crearlo
  PUT    /api/coros/<id>/listas/<código>    {entrada, apunte?: {clave, at, songs}}
  DELETE /api/coros/<id>/listas/<código>    fuera del coro; la playlist sigue
  GET    /api/listas/nuevo                  {codigo}: uno libre
  GET    /api/listas/<código>               {lista, copia}
  PUT    /api/listas/<código>               {lista, coro?, apunte?}: con `coro`, también en su
                                            lista. Una llamada y no tres: en Vercel cada una cuenta
  DELETE /api/listas/<código>
  POST   /api/listas/<código>/mover         {a}
  GET    /api/coros/barrido                 repasa todo; lo llama Vercel una vez al día

Las apps solo se fían de un no (400, 409, 410 o 413) si trae su `error`; con cualquier otra
cosa van a Firebase. Los datos tienen la forma que tienen allí. `copia` dice si sigue
habiendo copia: cuando se apague (COROS_COPIA=no), las apps dejan de usarla de respaldo.

Las del editor, en `/api/editor/coros`, están en `coros_editor.py`. Los ajustes de MCM
Cantoral (`app_cantoral.py`) van por el mismo camino.
"""
from __future__ import annotations

import json
import random
import re
import time
import unicodedata
from typing import Callable, Dict, List, NamedTuple, Optional, Tuple, Union

from flask import Flask, abort, jsonify, request

import base
import nube

CERROJO = 7_202_613
CONFIG = "songs/cantoralConfig"  # {updatedAt, data}: el modo Navidad y la revisión de tiendas
META = ("v", "name", "nameKey", "createdAt", "createdBy")
RAMAS = ("playlists", "log", "repertorios")
# Las de un coro no caducan. Se dice con una fecha y no quitándola: las apps de antes
# borran la que ven caducada, y la limpieza de Firebase también.
NUNCA = 4_102_444_800_000
SEIS_MESES = 180 * 86_400_000
VERSIONES = 60  # las que se guardan de cada cosa
SEGUIDO = 600  # segundos: los retoques seguidos del mismo aparato son una sola versión
MAX_CUERPO = 400_000
MAX_VIVOS = 5000

CORO_RX = re.compile(r"^(?=.{3,48}$)[a-z0-9]+(-[a-z0-9]+)+$")
CODIGO_RX = re.compile(r"^\d{4}$")
APUNTE_RX = re.compile(r"^\d{8}-\d{4}$")
CLAVE_MALA_RX = re.compile(r"[.$#\[\]/\x00-\x1f\x7f]")


def ahora_ms() -> int:
    return int(time.time() * 1000)


def una_linea(x, largo: int) -> str:
    return " ".join(str(x or "").split())[:largo]


def clave_nombre(nombre: str) -> str:
    """Espejo de `choirNameKey` de las apps: con ella se ve si un coro ya existe."""
    s = unicodedata.normalize("NFD", una_linea(nombre, 60))
    s = re.sub("[\u0300-\u036f]", "", s).lower()
    return "-".join(re.sub(r"[^a-z0-9]+", " ", s).split())


def ruta_lista(codigo: str) -> str:
    return f"playlistShares/{codigo}"


def ruta_coro(coro: str, *mas: str) -> str:
    return "/".join(("choirs", coro, *mas))


# ─────────── Los dos sentidos ─────────── #

class Fila(NamedTuple):
    ruta: str
    datos: Optional[dict]
    huella: str
    en_firebase: str
    subidas: List[str]
    rev: int
    cambiado: object
    retoque: bool

    @property
    def viva(self) -> bool:
        return self.huella != ""

    @property
    def pendiente(self) -> bool:
        return self.huella != self.en_firebase

    @property
    def cambiada(self) -> bool:
        """Pendiente porque alguien la ha cambiado aquí, no por la caducidad."""
        return self.pendiente and not self.retoque


NADA = Fila("", None, "", "", [], 0, None, False)
COLUMNAS = ", ".join(Fila._fields)


class Ambito(NamedTuple):
    """De qué se habla: unas playlists y unos coros enteros. '*' son todos.
    `sueltos` son documentos con su ruta, que pueden cambiar pero no se borran."""
    listas: Union[Tuple[str, ...], str] = ()
    coros: Union[Tuple[str, ...], str] = ()
    sueltos: Tuple[str, ...] = ()

    @property
    def filtro(self) -> Tuple[str, list]:
        partes, con = [], []
        for que, raiz in ((self.listas, "playlistShares"), (self.coros, "choirs")):
            if que == "*":
                partes.append("split_part(ruta, '/', 1) = %s")
                con.append(raiz)
            elif que:
                partes.append("(split_part(ruta, '/', 1) = %s and split_part(ruta, '/', 2) = any(%s))")
                con += [raiz, list(que)]
        if self.sueltos:
            partes.append("ruta = any(%s)")
            con.append(list(self.sueltos))
        return " or ".join(partes) or "false", con


class Alli(NamedTuple):
    """Lo que hay en Firebase. Las marcas, solo de lo que se ha leído de uno en uno."""
    docs: Dict[str, dict]
    marcas: Dict[str, str]


def _cuando(datos: Optional[dict], si_no: float) -> float:
    for k in ("updatedAt", "at"):
        v = (datos or {}).get(k)
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return v
    return si_no


def _llega_tarde(suyo: Optional[dict], nuestro: Optional[dict]) -> bool:
    """Un móvil sin cobertura deja en cola lo que escribe en Firebase, y puede llegar
    allí después de haber guardado aquí algo más nuevo. Del mismo aparato, el reloj vale."""
    aparato = (suyo or {}).get("ownerDeviceId")
    return bool(aparato and aparato == (nuestro or {}).get("ownerDeviceId") and _cuando(suyo, 0) < _cuando(nuestro, 0))


def trocea(coro: str, nodo) -> Dict[str, dict]:
    """Un nodo `choirs/<coro>` en sus documentos. `live` no: es del directo."""
    if not isinstance(nodo, dict):
        return {}
    out = {}
    if nodo.get("name"):
        out[ruta_coro(coro)] = {k: nodo[k] for k in META if k in nodo}
    for rama in RAMAS:
        hijos = nodo.get(rama)
        if isinstance(hijos, list):  # Firebase devuelve lista si las claves son 0, 1, 2…
            hijos = {str(i): v for i, v in enumerate(hijos)}
        for k, v in (hijos or {}).items() if isinstance(hijos, dict) else ():
            if isinstance(v, dict):
                out[ruta_coro(coro, rama, k)] = v
    return out


class Docs:
    """Los documentos, y cómo se ponen de acuerdo los dos sitios."""

    def __init__(self, firebase: Optional[nube.Firebase]):
        self.nube = firebase
        self._descansa = 0.0

    # ── Base de datos ──

    def _filas(self, c, a: Ambito) -> Dict[str, Fila]:
        donde, con = a.filtro
        return {f[0]: Fila(*f) for f in c.execute(
            f"select {COLUMNAS} from coros_docs where {donde}", con)}

    def filas(self, a: Ambito) -> Dict[str, Fila]:
        with base.tx() as c:
            return self._filas(c, a)

    def sin_copiar(self) -> int:
        with base.tx() as c:
            return c.execute("select count(*) from coros_docs where huella <> en_firebase").fetchone()[0]

    def _guarda(self, c, ruta: str, antes: Fila, datos: Optional[dict], *, en_firebase: Optional[str] = None,
                nuestra: bool = True, cambia: bool = True, retoque: bool = False) -> Fila:
        from psycopg.types.json import Jsonb
        datos = nube.limpio(datos)
        h = nube.huella(datos)
        subidas = [*antes.subidas, h][-20:] if nuestra and h else antes.subidas
        f = c.execute(
            "insert into coros_docs (ruta, datos, huella, en_firebase, subidas, retoque, rev) values (%s, %s, %s, %s, %s, %s, nextval('coros_rev')) "
            "on conflict (ruta) do update set datos = excluded.datos, huella = excluded.huella, en_firebase = excluded.en_firebase, "
            "subidas = excluded.subidas, retoque = excluded.retoque, rev = excluded.rev, "
            "cambiado = case when %s then now() else coros_docs.cambiado end "
            f"returning {COLUMNAS}",
            (ruta, None if datos is None else Jsonb(datos), h, antes.en_firebase if en_firebase is None else en_firebase,
             subidas, retoque, cambia)).fetchone()
        return Fila(*f)

    def _version(self, c, ruta: str, datos: Optional[dict], origen: str, quien: str = "", aparato: str = "", nota: str = "") -> None:
        from psycopg.types.json import Jsonb
        datos = nube.limpio(datos)
        j = None if datos is None else Jsonb(datos)
        if origen != "firebase" and aparato and datos is not None and not nota:
            # Se guarda solo a cada retoque: los seguidos son el mismo cambio.
            if c.execute(
                    "update coros_versiones set datos = %s, cuando = now(), quien = %s where id = (select id from coros_versiones "
                    "where ruta = %s order by id desc limit 1) and origen = %s and aparato = %s and datos is not null and nota = '' "
                    "and cuando > now() - make_interval(secs => %s)", (j, quien, ruta, origen, aparato, SEGUIDO)).rowcount:
                return
        # Lo que viene de Firebase, con la hora a la que se cambió allí.
        suya = _cuando(datos, 0) / 1000 if origen == "firebase" else 0
        c.execute("insert into coros_versiones (ruta, datos, quien, aparato, origen, nota, cuando) "
                  "values (%s, %s, %s, %s, %s, %s, case when %s > 0 then least(now(), to_timestamp(%s)) else now() end)",
                  (ruta, j, quien, aparato, origen, nota, suya, suya))
        c.execute("delete from coros_versiones where ruta = %s and id not in (select id from coros_versiones "
                  "where ruta = %s order by id desc limit %s)", (ruta, ruta, VERSIONES))

    # ── De allí aquí ──

    def _todas_las_listas(self) -> Dict[str, object]:
        try:
            todas, _ = self.nube.lee("playlistShares")
        except nube.SinNube as e:
            if e.codigo not in (401, 403):
                raise
            # Con las reglas puestas no se pueden listar: una a una, las que se conocen.
            with base.tx() as c:
                codigos = [k for (k,) in c.execute(
                    "select split_part(ruta, '/', 2) from coros_docs where ruta like 'playlistShares/%' and (huella <> '' or en_firebase <> '') "
                    "union select split_part(ruta, '/', 4) from coros_docs where split_part(ruta, '/', 3) = 'playlists' and huella <> ''")]
            todas = {k: self.nube.lee(ruta_lista(k))[0] for k in codigos if CODIGO_RX.match(k)}
        return todas if isinstance(todas, dict) else {}

    def _lee_alli(self, a: Ambito) -> Alli:
        docs: Dict[str, dict] = {}
        marcas: Dict[str, str] = {}
        if a.listas == "*":
            docs.update({ruta_lista(k): v for k, v in self._todas_las_listas().items() if CODIGO_RX.match(k) and isinstance(v, dict)})
        else:
            for codigo in a.listas:
                v, marcas[ruta_lista(codigo)] = self.nube.lee(ruta_lista(codigo))
                if isinstance(v, dict):
                    docs[ruta_lista(codigo)] = v
        if a.coros == "*":
            todos, _ = self.nube.lee("choirs")
            for k, v in (todos if isinstance(todos, dict) else {}).items():
                if CORO_RX.match(k):
                    docs.update(trocea(k, v))
        else:
            for coro in a.coros:
                v, marcas[ruta_coro(coro)] = self.nube.lee(ruta_coro(coro))
                docs.update(trocea(coro, v))
        for ruta in a.sueltos:
            v, marcas[ruta] = self.nube.lee(ruta)
            if isinstance(v, dict):
                docs[ruta] = v
        return Alli(docs, marcas)

    def _creible(self, a: Ambito, filas: Dict[str, Fila], alli: Alli) -> bool:
        """Si allí no queda nada de nada, algo ha pasado: eso no se copia aquí."""
        for que, raiz in ((a.listas, "playlistShares/"), (a.coros, "choirs/")):
            if que == "*" and not any(r.startswith(raiz) for r in alli.docs) and any(
                    f.en_firebase for r, f in filas.items() if r.startswith(raiz)):
                return False
        return True

    def _junta(self, a: Ambito, antes: Dict[str, Fila], alli: Alli) -> Optional[Dict[str, Fila]]:
        """Mete lo que haya cambiado allí. None: mientras se miraba ha cambiado algo aquí,
        y lo que se leyó puede ser de antes. Hay que volver a mirar."""
        with base.tx() as c:
            c.execute("select pg_advisory_xact_lock(%s)", (CERROJO,))
            filas = self._filas(c, a)
            if {r: f.rev for r, f in filas.items()} != {r: f.rev for r, f in antes.items()}:
                return None
            entra = False
            for ruta in sorted({*filas, *alli.docs}):
                suyo = alli.docs.get(ruta)
                hay, f = nube.huella(suyo), filas.get(ruta, NADA)
                if hay == f.en_firebase and ruta in filas:
                    continue
                if hay == f.huella or hay in f.subidas:
                    pass  # es lo nuestro: faltaba apuntarlo
                elif not hay and ruta in a.sueltos:
                    pass  # allí se ha perdido, y esto no se borra: se vuelve a poner
                elif not (f.cambiada or _llega_tarde(suyo, f.datos)) or (hay and _cuando(suyo, 0) > _cuando(f.datos, f.cambiado.timestamp() * 1000)):
                    self._version(c, ruta, suyo, "firebase", una_linea((suyo or {}).get("by"), 60),
                                  str((suyo or {}).get("ownerDeviceId") or "")[:80])
                    filas[ruta] = self._guarda(c, ruta, f, suyo, en_firebase=hay, nuestra=False)
                    entra = True
                    continue
                elif hay:
                    self._version(c, ruta, suyo, "firebase", una_linea((suyo or {}).get("by"), 60), nota="A la vez que otro cambio")
                    self._version(c, ruta, f.datos, "editor", nota="Se queda esta")
                filas[ruta] = self._guarda(c, ruta, f, f.datos, en_firebase=hay, nuestra=False, cambia=False, retoque=f.retoque)
            if entra:
                self._repasa(c)
                filas = self._filas(c, a)
            return filas

    def _repasa(self, c) -> None:
        """Lo que tiene que cuadrar entre un coro y sus playlists, venga de donde venga."""
        en_coro = ("exists (select 1 from coros_docs e where e.huella <> '' and split_part(e.ruta, '/', 3) = 'playlists' "
                   "and split_part(e.ruta, '/', 4) = split_part(l.ruta, '/', 2))")
        caduca = "coalesce((l.datos->>'expiresAt')::numeric, 0)"
        for cond, hasta in ((f"{en_coro} and {caduca} < {NUNCA}", NUNCA),
                            (f"not {en_coro} and {caduca} >= {NUNCA}", ahora_ms() + SEIS_MESES)):
            for f in c.execute(f"select {COLUMNAS} from coros_docs l "
                               f"where split_part(ruta, '/', 1) = 'playlistShares' and huella <> '' and {cond}").fetchall():
                f = Fila(*f)
                self._guarda(c, f.ruta, f, {**f.datos, "expiresAt": hasta}, cambia=False, retoque=not f.cambiada)
        # Han subido una playlist a un coro borrado: el coro sigue vivo, con su nombre.
        for (coro,) in c.execute(
                "select distinct split_part(p.ruta, '/', 2) from coros_docs p where split_part(p.ruta, '/', 3) = 'playlists' and p.huella <> '' "
                "and not exists (select 1 from coros_docs m where m.ruta = 'choirs/' || split_part(p.ruta, '/', 2) and m.huella <> '')").fetchall():
            ruta = ruta_coro(coro)
            era = c.execute("select datos from coros_versiones where ruta = %s and datos is not null order by id desc limit 1", (ruta,)).fetchone()
            datos = era[0] if era else {"v": 1, "name": coro, "nameKey": clave_nombre(coro), "createdAt": ahora_ms()}
            f = self._filas(c, Ambito(coros=(coro,))).get(ruta, NADA)
            self._guarda(c, ruta, f, datos)
            self._version(c, ruta, datos, "editor", nota="Le han subido una playlist")

    # ── De aquí allí ──

    def _copiado(self, c, f: Fila) -> None:
        c.execute("update coros_docs set en_firebase = %s, rev = nextval('coros_rev') where ruta = %s and rev = %s", (f.huella, f.ruta, f.rev))

    def _copia(self, filas: Dict[str, Fila], alli: Alli) -> bool:
        """Lleva allí lo pendiente. False: ha cambiado algo mientras tanto."""
        bien, hechas = True, []
        coros: Dict[str, List[Fila]] = {}
        try:
            for ruta, f in filas.items():
                if not f.pendiente:
                    continue
                if ruta.startswith("choirs/"):
                    coros.setdefault(ruta.split("/")[1], []).append(f)
                elif ruta not in alli.marcas:
                    continue  # se ha leído todo junto: le toca en `pendientes`
                elif self.nube.pon(ruta, f.datos, alli.marcas[ruta]):
                    hechas.append(f)
                else:
                    bien = False
            for coro, suyas in coros.items():
                raiz = ruta_coro(coro)
                if not any(f.viva for r, f in filas.items() if r == raiz or r.startswith(raiz + "/")):
                    if raiz in alli.marcas:
                        if self.nube.pon(raiz, None, alli.marcas[raiz]):
                            hechas += suyas
                        else:
                            bien = False
                    continue
                cambios: Dict[str, object] = {"updatedAt": ahora_ms()}
                for f in suyas:
                    if f.ruta == raiz:
                        cambios.update({k: (f.datos or {}).get(k) for k in META})
                    else:
                        cambios[f.ruta[len(raiz) + 1:]] = f.datos
                self.nube.junta(raiz, cambios)
                hechas += suyas
        finally:
            if hechas:
                with base.tx() as c:
                    for f in hechas:
                        self._copiado(c, f)
        return bien

    # ── Lo que usa el resto ──

    def _contesta(self) -> bool:
        return self.nube is not None and time.time() > self._descansa

    def _mira(self, a: Ambito) -> Tuple[Dict[str, Fila], Optional[Alli]]:
        """Lo de aquí con lo de allí ya metido. Sin Firebase, lo que haya aquí (y None)."""
        for _ in range(6):
            filas = self.filas(a)
            if not self._contesta():
                return filas, None
            try:
                alli = self._lee_alli(a)
            except nube.SinNube as e:
                print(f"   (coros sin Firebase: {e})")
                if not e.codigo:
                    self._descansa = time.time() + 20  # que no espere también el siguiente
                return filas, None
            if not self._creible(a, filas, alli):
                print("   (coros: en Firebase no queda nada, no me lo creo)")
                return filas, None
            if all(nube.huella(alli.docs.get(r)) == (filas[r].en_firebase if r in filas else None) for r in {*filas, *alli.docs}):
                return filas, alli
            nuevas = self._junta(a, filas, alli)
            if nuevas is not None:
                return nuevas, alli
        return filas, None

    def _ni_idea(self, a: Ambito, filas: Dict[str, Fila], alli: Optional[Alli]) -> bool:
        """Firebase no contesta, y de algo de lo que se pide aquí nunca se ha sabido nada:
        puede estar allí. No es lo mismo que no existir."""
        if alli is not None or self.nube is None:
            return False
        for que, ruta in ((a.listas, ruta_lista), (a.coros, ruta_coro)):
            if que == "*" and not any(r.startswith(ruta("")) for r in filas) or que != "*" and any(ruta(x) not in filas for x in que):
                return True
        return any(ruta not in filas for ruta in a.sueltos)

    def al_dia(self, a: Ambito, pendientes: bool = True) -> Dict[str, Fila]:
        """Lo que hay ahora, y de paso los dos sitios iguales."""
        for _ in range(4):
            filas, alli = self._mira(a)
            if alli is None or not any(f.pendiente for f in filas.values()):
                break
            if "*" in a:
                break  # para escribir se mira cada cosa por su cuenta: en `pendientes`
            try:
                if self._copia(filas, alli):
                    break
            except nube.SinNube as e:
                print(f"   (coros sin copiar: {e})")
                break
        if pendientes:
            if self._ni_idea(a, filas, alli):
                raise nube.SinNube("no contesta, y aquí no se sabe")
            self.pendientes()
        return filas

    def pendientes(self, hasta: int = 12) -> int:
        """Copia lo que se quedó sin copiar. Devuelve lo que queda."""
        with base.tx() as c:
            rutas = [r for (r,) in c.execute("select ruta from coros_docs where huella <> en_firebase")]
        if not rutas or not self._contesta():
            return len(rutas)
        coros = sorted({r.split("/")[1] for r in rutas if r.startswith("choirs/")})
        listas = sorted({r.split("/")[1] for r in rutas if r.startswith("playlistShares/")})
        sueltos = sorted(r for r in rutas if not r.startswith(("choirs/", "playlistShares/")))
        for a in [*(Ambito(sueltos=(x,)) for x in sueltos), *(Ambito(coros=(x,)) for x in coros), *(Ambito(listas=(x,)) for x in listas)][:hasta]:
            if self._contesta():
                self.al_dia(a, pendientes=False)
        return self.sin_copiar()

    def cambia(self, a: Ambito, hacer: Callable[["Cambio"], object], origen: str, quien: str = "", aparato: str = ""):
        """`hacer` cambia lo que quiera con lo último a la vista; se guarda todo o nada."""
        for _ in range(8):
            antes, alli = self._mira(a)
            with base.tx() as c:
                c.execute("select pg_advisory_xact_lock(%s)", (CERROJO,))
                filas = self._filas(c, a)
                if {r: f.rev for r, f in filas.items()} != {r: f.rev for r, f in antes.items()}:
                    continue
                cambio = Cambio(self, c, filas, origen, quien, aparato, self._ni_idea(a, filas, alli))
                out = hacer(cambio)
                self._repasa(c)
                filas = self._filas(c, a)
            if alli is not None:
                try:
                    if not self._copia(filas, alli):
                        self.al_dia(a, pendientes=False)
                except nube.SinNube as e:
                    print(f"   (coros sin copiar: {e})")
                self.pendientes(4)
            return out
        abort(503, "Hay mucha gente guardando a la vez. Prueba otra vez.")


class Cambio:
    def __init__(self, docs: Docs, c, filas: Dict[str, Fila], origen: str, quien: str, aparato: str, ni_idea: bool):
        self.docs, self.c, self.filas, self.origen, self.quien, self.aparato = docs, c, filas, origen, quien, aparato
        self.ni_idea = ni_idea

    def hay(self, ruta: str) -> Optional[dict]:
        return self.filas.get(ruta, NADA).datos

    def pon(self, ruta: str, datos: Optional[dict], nota: str = "") -> None:
        f = self.filas.get(ruta, NADA)
        if nube.huella(datos) == f.huella:
            return
        self.filas[ruta] = self.docs._guarda(self.c, ruta, f, datos)
        self.docs._version(self.c, ruta, datos, self.origen, self.quien, self.aparato, nota)


# ─────────── Qué canción es ─────────── #

def nombre_sin_numero(archivo: str) -> str:
    """Espejo de `songSlug` de las apps (`utils/songRef.ts`)."""
    return re.sub(r"\.cho$", "", re.sub(r"^\s*\d+\s*\.\s*", "", archivo), flags=re.I).strip().lower()


class Donde:
    """Dónde está hoy cada canción publicada."""

    def __init__(self):
        with base.tx() as c:
            rutas = [p.split("/", 2) for (p,) in c.execute("select path from archivos where path like 'songs/%/%.cho' and texto is not null")]
            indice = c.execute("select texto from archivos where path = 'songs/indice.json'").fetchone()
        claves = {v.get("categoryTitle"): k for k, v in json.loads(indice[0] if indice and indice[0] else "{}").items()}
        self.archivos = {archivo for _, _, archivo in rutas}
        self.sitios: Dict[str, List[Tuple[str, str]]] = {}
        for _, carpeta, archivo in rutas:
            self.sitios.setdefault(nombre_sin_numero(archivo), []).append((archivo, claves.get(carpeta, "")))

    def cancion(self, x):
        """La misma, con su nombre de ahora. Si no se sabe cuál es, no se adivina."""
        if not isinstance(x, dict) or not isinstance(x.get("filename"), str) or x["filename"] in self.archivos:
            return x
        en = "category" if "category" in x else "categoryHint"
        hay = self.sitios.get(nombre_sin_numero(x["filename"]), [])
        hay = [s for s in hay if s[1] and s[1] == x.get(en)] or hay
        if len(hay) != 1:
            return x
        return {**x, "filename": hay[0][0], **({en: hay[0][1]} if x.get(en) and hay[0][1] else {})}

    def al_dia(self, lista: dict) -> dict:
        return {**lista, **{k: [self.cancion(x) for x in lista[k]] for k in ("songs", "items") if isinstance(lista.get(k), list)}}


# ─────────── Coros y playlists ─────────── #

class Coros:
    def __init__(self, firebase: Optional[nube.Firebase]):
        self.docs = Docs(firebase)
        self.al_barrer: List[Callable[[], object]] = []  # lo que también se repasa cada día

    @property
    def copia(self) -> bool:
        """Si Firebase sigue al día. Con un falso, las apps dejan de usarlo de respaldo."""
        return self.docs.nube is not None

    # ── Leer ──

    @staticmethod
    def montar(filas: Dict[str, Fila], ramas=("playlists",)) -> Dict[str, dict]:
        """Los coros vivos, con la forma que tienen en Firebase."""
        out: Dict[str, dict] = {}
        for ruta, f in filas.items():
            p = ruta.split("/")
            if p[0] == "choirs" and len(p) == 2 and f.viva:
                out[p[1]] = {**f.datos}
        for ruta, f in filas.items():
            p = ruta.split("/")
            if p[0] == "choirs" and len(p) == 4 and p[2] in ramas and f.viva and p[1] in out:
                out[p[1]].setdefault(p[2], {})[p[3]] = f.datos
        for x in out.values():
            x["updatedAt"] = max([x.get("createdAt") or 0, *(_cuando(e, 0) for e in (x.get("playlists") or {}).values())])
        return out

    def todos(self) -> Dict[str, dict]:
        return self.montar(self.docs.al_dia(Ambito(coros="*")))

    def uno(self, coro: str) -> Optional[dict]:
        return self.montar(self.docs.al_dia(Ambito(coros=(coro,))), ("playlists", "log")).get(coro)

    def lista(self, codigo: str) -> Optional[dict]:
        d = self.docs.al_dia(Ambito(listas=(codigo,))).get(ruta_lista(codigo), NADA).datos
        return None if d is None or (d.get("expiresAt") or NUNCA) < ahora_ms() else d

    def barrido(self) -> int:
        """Lo repasa todo. La primera vez trae lo que hubiera en Firebase."""
        self.docs.al_dia(Ambito(coros="*"), pendientes=False)
        listas = self.docs.al_dia(Ambito(listas="*"), pendientes=False)
        self.recoloca({r: f.datos for r, f in listas.items() if f.viva})
        for repasa in self.al_barrer:
            repasa()
        return self.docs.pendientes(200)

    def recoloca(self, listas: Dict[str, dict]) -> None:
        """Pone el nombre de ahora a las canciones que han cambiado de número o de categoría.

        Las apps nuevas ya las encuentran solas; las de antes las dejan fuera de la lista.
        `updatedAt` no se toca: para quien la tenga abierta, la playlist es la misma.
        """
        donde = Donde()
        for ruta in [r for r, datos in listas.items() if donde.al_dia(datos) != datos]:
            def hacer(k: Cambio, ruta=ruta):
                if k.hay(ruta):
                    k.pon(ruta, donde.al_dia(k.hay(ruta)), "Canciones con su número de ahora")
            self.docs.cambia(Ambito(listas=(ruta.split("/")[1],)), hacer, "editor")

    @staticmethod
    def de_quien(codigo: str, tambien_borradas: bool = False) -> Tuple[str, ...]:
        """Los coros que la tienen en su lista. Uno, casi siempre."""
        with base.tx() as c:
            return tuple(x for (x,) in c.execute(
                "select split_part(ruta, '/', 2) from coros_docs where split_part(ruta, '/', 1) = 'choirs' and split_part(ruta, '/', 3) = 'playlists' "
                "and split_part(ruta, '/', 4) = %s and (huella <> '' or %s) order by 1", (codigo, tambien_borradas)))

    # ── Guardar ──

    def _cabe(self, k: Cambio) -> None:
        if k.c.execute("select count(*) from coros_docs where huella <> ''").fetchone()[0] > MAX_VIVOS:
            abort(409, "Hay demasiadas playlists guardadas.")

    def guardar_lista(self, codigo: str, lista: dict, origen: str = "app", quien: str = "",
                      en_coro: str = "", apunte: Optional[Tuple[str, dict]] = None) -> dict:
        """Con `en_coro`, la deja también en la lista del coro (y apunta lo cantado)."""
        ruta = ruta_lista(codigo)

        def hacer(k: Cambio):
            self._cabe(k)
            k.pon(ruta, {**lista, "expiresAt": ahora_ms() + SEIS_MESES})
            if en_coro:
                k.pon(ruta_coro(en_coro, "playlists", codigo), entrada_buena({**lista, "songCount": len(lista["songs"])}))
                if apunte:
                    k.pon(ruta_coro(en_coro, "log", apunte[0]), apunte[1])
        self.docs.cambia(Ambito(listas=(codigo,), coros=(en_coro,) if en_coro else ()), hacer, origen,
                         quien or una_linea(lista.get("by"), 60), str(lista.get("ownerDeviceId") or "")[:80])
        return self.docs.filas(Ambito(listas=(codigo,)))[ruta].datos

    def borrar_lista(self, codigo: str, origen: str = "app", quien: str = "") -> None:
        self.docs.cambia(Ambito(listas=(codigo,)), lambda k: k.pon(ruta_lista(codigo), None), origen, quien)

    def mover_lista(self, codigo: str, a: str) -> dict:
        def hacer(k: Cambio) -> dict:
            d = k.hay(ruta_lista(codigo))
            if d is None and k.ni_idea:
                raise nube.SinNube("no contesta, y aquí no se sabe")
            if d is None:
                abort(410, "La playlist original ya no existe")
            if k.hay(ruta_lista(a)) is not None:
                abort(409, "El nuevo código ya está en uso")
            d = {**d, "updatedAt": ahora_ms(), "expiresAt": ahora_ms() + SEIS_MESES}
            k.pon(ruta_lista(a), d, f"Antes, {codigo}")
            k.pon(ruta_lista(codigo), None, f"Ahora, {a}")
            return d
        return self.docs.cambia(Ambito(listas=tuple(sorted((codigo, a)))), hacer, "app")

    def crear(self, coro: str, nombre: str, creado: int, de: dict, origen: str = "app", quien: str = "") -> None:
        nombre = una_linea(nombre, 60)
        if len(nombre) < 3:
            abort(400, "El nombre del coro es demasiado corto")
        clave = clave_nombre(nombre)

        def hacer(k: Cambio):
            self._cabe(k)
            for x, d in self.montar(k.filas).items():
                if x != coro and (d.get("nameKey") or clave_nombre(d.get("name"))) == clave:
                    abort(409, f"Ya existe «{d['name']}». Elígelo en la lista.")
            if k.hay(ruta_coro(coro)) is None:
                k.pon(ruta_coro(coro), {"v": 1, "name": nombre, "nameKey": clave, "createdAt": creado, "createdBy": de})
        self.docs.cambia(Ambito(coros="*"), hacer, origen, quien)
        self.docs.pendientes()

    def apuntar(self, coro: str, codigo: str, entrada: dict, apunte: Optional[Tuple[str, dict]], origen: str = "app", quien: str = "") -> None:
        def hacer(k: Cambio):
            k.pon(ruta_coro(coro, "playlists", codigo), entrada)
            if apunte:
                k.pon(ruta_coro(coro, "log", apunte[0]), apunte[1])
        self.docs.cambia(Ambito(coros=(coro,)), hacer, origen, quien or una_linea(entrada.get("by"), 60),
                         str(entrada.get("ownerDeviceId") or "")[:80])

    def desapuntar(self, coro: str, codigo: str, origen: str = "app", quien: str = "") -> None:
        self.docs.cambia(Ambito(coros=(coro,)), lambda k: k.pon(ruta_coro(coro, "playlists", codigo), None), origen, quien)

    def codigo_libre(self) -> str:
        # Mejor uno sin estrenar: el historial de un código es de una sola playlist.
        with base.tx() as c:
            cogidos = {k for (k,) in c.execute("select split_part(ruta, '/', 2) from coros_docs where ruta like 'playlistShares/%'")}
        for n in range(80):
            codigo = f"{random.randrange(10_000):04d}"
            try:
                if (codigo not in cogidos or n > 60) and self.lista(codigo) is None:
                    return codigo
            except nube.SinNube:
                return codigo  # aquí no está. Si allí la hubiera, el historial guarda las dos
        abort(503, "No encuentro un código libre. Prueba otra vez.")


# ─────────── Lo que llega ─────────── #

def vale(x, hondo: int = 0) -> bool:
    """¿Se puede guardar en los dos sitios?"""
    if hondo > 12:
        return False
    if isinstance(x, dict):
        return all(k and len(k) < 200 and not CLAVE_MALA_RX.search(k) and vale(v, hondo + 1) for k, v in x.items())
    if isinstance(x, list):
        return len(x) <= 1000 and all(vale(v, hondo + 1) for v in x)
    if isinstance(x, str):
        return "\x00" not in x and not re.search("[\ud800-\udfff]", x)
    if isinstance(x, float):
        return x == x and abs(x) != float("inf")
    return x is None or isinstance(x, (bool, int))


def cuerpo() -> dict:
    if len(request.get_data()) > MAX_CUERPO:
        abort(413, "Esa playlist es demasiado grande.")
    b = request.get_json(silent=True)
    if not isinstance(b, dict) or not vale(b):
        abort(400, "Eso no se entiende.")
    return b


def hora(x) -> int:
    return x if isinstance(x, int) and not isinstance(x, bool) and x > 0 else ahora_ms()


def lista_buena(x) -> dict:
    if not isinstance(x, dict):
        abort(400, "Falta la playlist")
    songs = x.get("songs")
    if not isinstance(songs, list) or not songs or not all(isinstance(s, dict) and isinstance(s.get("filename"), str) for s in songs):
        abort(400, "Esa playlist no tiene canciones")
    if x.get("name") is not None:
        x["name"] = una_linea(x["name"], 120)
    return {**x, "createdAt": hora(x.get("createdAt")), "updatedAt": hora(x.get("updatedAt"))}


def entrada_buena(x) -> dict:
    if not isinstance(x, dict):
        abort(400, "Falta la entrada")
    n = x.get("songCount")
    return {**{k: x[k] for k in ("by", "ownerDeviceId") if isinstance(x.get(k), str) and x[k]},
            "name": una_linea(x.get("name"), 120) or "Playlist", "songCount": n if isinstance(n, int) else 0,
            "createdAt": hora(x.get("createdAt")), "updatedAt": hora(x.get("updatedAt"))}


def apunte_bueno(x) -> Optional[Tuple[str, dict]]:
    if x is None:
        return None
    if (not isinstance(x, dict) or not APUNTE_RX.match(str(x.get("clave") or "")) or not isinstance(x.get("songs"), list)
            or not all(isinstance(s, str) for s in x["songs"])):
        abort(400, "Ese apunte no se entiende")
    return x["clave"], {"at": hora(x.get("at")), "code": x["clave"][-4:], "songs": x["songs"][:300]}


RUTAS = ("/api/coros", "/api/listas", "/api/avisos")


def es_publica(ruta: str) -> bool:
    return any(ruta == r or ruta.startswith(r + "/") for r in RUTAS)


def register(app: Flask, srv) -> Optional[Coros]:
    if not base.hay():
        return None  # sin base de datos no hay dónde: el NAS y las vistas previas
    srv._load_env_once()
    coros = Coros(nube.de_entorno())
    app.extensions["coros"] = coros

    @app.after_request
    def coros_desde_otra_web(resp):
        # MCM App y MCM Cantoral también son webs, en otras direcciones.
        if es_publica(request.path):
            resp.headers["Access-Control-Allow-Origin"] = "*"
            resp.headers["Access-Control-Allow-Methods"] = "GET, PUT, POST, DELETE"
            resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
            resp.headers["Access-Control-Max-Age"] = "86400"
            resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.errorhandler(nube.SinNube)
    def sin_firebase(_e):
        # No es un «no»: las apps lo intentan ellas en Firebase.
        return jsonify({"ok": False, "error": "Firebase no contesta. Prueba otra vez en un momento."}), 503

    def el_coro(coro) -> str:
        if not isinstance(coro, str) or not CORO_RX.match(coro):
            abort(400, "Identificador de coro inválido")
        return coro

    def el_codigo(codigo) -> str:
        if not isinstance(codigo, str) or not CODIGO_RX.match(codigo):
            abort(400, "Código inválido (deben ser 4 dígitos)")
        return codigo

    def bien(**mas):
        return jsonify({"ok": True, "copia": coros.copia, **mas})

    @app.route("/api/coros")
    def ver_coros():
        return bien(coros=coros.todos())

    @app.route("/api/coros/<coro>")
    def ver_coro(coro: str):
        return bien(coro=coros.uno(el_coro(coro)))

    @app.route("/api/coros/<coro>", methods=["PUT"])
    def crear_coro(coro: str):
        b = cuerpo()
        de = b.get("createdBy") if isinstance(b.get("createdBy"), dict) else {}
        coros.crear(el_coro(coro), b.get("name"), hora(b.get("createdAt")),
                    {k: una_linea(de[k], 80) for k in ("deviceId", "name") if de.get(k)})
        return bien()

    @app.route("/api/coros/<coro>/listas/<codigo>", methods=["PUT"])
    def apuntar_lista(coro: str, codigo: str):
        b = cuerpo()
        coros.apuntar(el_coro(coro), el_codigo(codigo), entrada_buena(b.get("entrada")), apunte_bueno(b.get("apunte")))
        return bien()

    @app.route("/api/coros/<coro>/listas/<codigo>", methods=["DELETE"])
    def desapuntar_lista(coro: str, codigo: str):
        coros.desapuntar(el_coro(coro), el_codigo(codigo))
        return bien()

    @app.route("/api/listas/nuevo")
    def codigo_nuevo():
        return bien(codigo=coros.codigo_libre())

    @app.route("/api/listas/<codigo>")
    def ver_lista(codigo: str):
        return bien(lista=coros.lista(el_codigo(codigo)))

    @app.route("/api/listas/<codigo>", methods=["PUT"])
    def guardar_lista(codigo: str):
        b = cuerpo()
        return bien(lista=coros.guardar_lista(el_codigo(codigo), lista_buena(b.get("lista")), en_coro=el_coro(b["coro"]) if b.get("coro") else "",
                                              apunte=apunte_bueno(b.get("apunte"))))

    @app.route("/api/listas/<codigo>", methods=["DELETE"])
    def borrar_lista(codigo: str):
        coros.borrar_lista(el_codigo(codigo))
        return bien()

    @app.route("/api/listas/<codigo>/mover", methods=["POST"])
    def mover_lista(codigo: str):
        a = el_codigo(cuerpo().get("a"))
        if a == el_codigo(codigo):
            abort(400, "Es el mismo código")
        return bien(lista=coros.mover_lista(codigo, a))

    ultimo = {"cuando": 0.0}

    @app.route("/api/coros/barrido")
    def coros_barrido():
        # Sin clave: solo pone de acuerdo los dos sitios, y como mucho una vez por minuto.
        if time.time() - ultimo["cuando"] < 60:
            return bien(quedan=None)
        ultimo["cuando"] = time.time()
        return bien(quedan=coros.barrido())

    return coros
