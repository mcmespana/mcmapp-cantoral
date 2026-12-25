#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Buscar sola la grabación de una canción, y comprobar que es la suya.

La letra se compara con la de LRCLIB (abierto, sin clave), que además dice de
quién es y cuánto dura. El vídeo se busca en YouTube con su API oficial: hace
falta una clave gratuita de Google, que se pega en Ajustes y no se devuelve
nunca. Da para 100 búsquedas al día; lo encontrado se guarda para no repetirlas.

  GET  /api/grabaciones          {clave: bool, agotada: bool, halladas, no}
  POST /api/grabaciones/buscar   {slug, titulo, autor, letra} → {letras, videos}
  POST /api/grabaciones/no       {slug, id, si?}: ese vídeo no es; con `si`, se deshace
  PUT  /api/grabaciones/clave    {clave}: la prueba y la guarda; vacía, la quita
                                 (administradores)

Un vídeo es `seguro` si el título y el artista coinciden, dura lo mismo que la
grabación de LRCLIB y la letra de esa grabación es la de la canción.
"""
from __future__ import annotations

import html
import json
import os
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Dict, List

from flask import abort, jsonify, request

import base

ARCHIVO = Path(os.environ.get("CANTORAL_GRABACIONES") or Path(__file__).resolve().parent / ".grabaciones.json")
LRCLIB = "https://lrclib.net/api/search"
YOUTUBE = "https://www.googleapis.com/youtube/v3/"
CADUCA = 30 * 86400  # YouTube no deja guardar sus datos más de 30 días
MISMA = 0.5          # parte de la letra en común para darla por la misma
ID_RX = re.compile(r"^[\w-]{11}$")

_doc = base.Documento("grabaciones", lambda: ARCHIVO)
_agotada_hasta = 0.0


class Fallo(RuntimeError):
    pass


class Agotada(Fallo):
    pass


# ── Comparar ──

def palabras(t: str) -> List[str]:
    sin = "".join(c for c in unicodedata.normalize("NFD", (t or "").lower().replace("ñ", "\1")) if not unicodedata.combining(c))
    return re.findall(r"[a-z0-9ñ]+", sin.replace("\1", "ñ"))


def _trios(t: str) -> set:
    p = palabras(t)
    return set(zip(p, p[1:], p[2:]))


def parecido(a: str, b: str) -> float:
    """Cuánto de la más corta está en la otra: una grabación repite o se salta estrofas."""
    x, y = _trios(a), _trios(b)
    return round(len(x & y) / min(len(x), len(y)), 2) if min(len(x), len(y)) >= 6 else 0.0


def sin_parentesis(titulo: str) -> str:
    return re.sub(r"\s*[(\[].*?[)\]]", "", titulo).strip(" .-") or titulo


# Lo que no dice de quién es.
_VACIAS = set("de del la el los las y e a en con por para the and of feat ft coro grupo banda musica music oficial official "
              "canal tv topic hermana hermano padre hna hno p".split())
_NO_ES = re.compile(r"\b(karaoke|tutorial|cover|acordes|chords|pistas?|bases?|instrumental|partitura|como tocar|curso|clase|aprende|"
                    r"reaccion|lesson|ensayo|voz (?:1|2|soprano|contralto|tenor|bajo)|soprano|contralto|tenor)\b")


def _suyo(nombre: str) -> set:
    return {p for p in palabras(nombre) if p not in _VACIAS and len(p) > 1}


# Lo que se le añade al título de la canción de siempre.
_DA_IGUAL = set("video videoclip clip oficial official audio lyric lyrics letra con hd hq 4k vevo album y".split())


def _a_secas(titulo: str, video: List[str], de_quien: set) -> bool:
    """El vídeo se llama como la canción, sin más que quién la canta."""
    corto = palabras(sin_parentesis(titulo))
    # «El principio de algo (de la Navidad)» lleva otra letra.
    if any(p not in de_quien and len(p) > 2 for t in re.findall(r"[(\[](.*?)[)\]]", titulo) for p in palabras(t)):
        return False
    if "ft" in video or "feat" in video:
        video = video[:min(video.index(p) for p in ("ft", "feat") if p in video)]
    for i in range(len(video) - len(corto) + 1):
        if video[i:i + len(corto)] == corto:
            return all(p in de_quien or p in _DA_IGUAL for p in video[:i] + video[i + len(corto):])
    return False


def ordenar(titulo: str, autor: str, letras: List[dict], videos: List[dict]) -> List[dict]:
    """Los vídeos, del que más pinta tiene al que menos, y cuáles son seguros."""
    mio = _suyo(sin_parentesis(titulo)) or set(palabras(titulo))
    de_quien = {p for q in [autor, *(x["artista"] for x in letras)] for p in palabras(q)}
    out = []
    for k, v in enumerate(videos):
        suyo = palabras(v["titulo"])
        en_titulo = len(mio & set(suyo)) / max(1, len(mio))
        canal = palabras(v.get("canal") or "")
        donde = set(suyo) | set(canal)
        dura = v.get("segundos") or 0
        nota, segura = 3 * en_titulo - 0.12 * k, False
        for quien, de_letra in [(autor, None), *((x["artista"], x) for x in letras)]:
            a = _suyo(quien)
            if not a:
                continue
            # Mejor de su propio canal («MalditaNereaVEVO») que de quien lo ha vuelto a subir.
            propio = len(a & set(canal)) >= max(1, len(a) * 0.5) or "".join(p for p in palabras(quien) if p in a) in "".join(canal)
            if not propio and len(a & donde) < max(1, len(a) * 0.5):
                continue
            lejos = abs(dura - de_letra["segundos"]) if de_letra and dura else None
            nota = max(nota, 3 * en_titulo - 0.12 * k + 1.5 + propio + (0 if lejos is None else 1.5 if lejos <= 5 else 0.5 if lejos <= 15 else 0))
            # En su canal y con ese título a secas es la canción; «(Base)» o «(En vivo)» ya son otra cosa.
            if (propio and _a_secas(titulo, suyo, de_quien) and (lejos is None or lejos <= 40)) or (en_titulo == 1 and lejos is not None and lejos <= 12):
                segura = True
        if en_titulo < 0.5:
            nota -= 2
        # Un tutorial o un karaoke, al final aunque sea del mismo.
        otra_cosa = bool(_NO_ES.search(" ".join(suyo))) and not _NO_ES.search(" ".join(palabras(titulo)))
        nota += 0.4 * segura
        if nota > 0.4:
            out.append((otra_cosa, -nota, {**v, **({"segura": True} if segura and not otra_cosa else {})}))
    return [v for _, _, v in sorted(out, key=lambda x: x[:2])][:5]


# ── Fuera ──

def _pide(url: str, datos: Dict[str, object], clave: str = "") -> object:
    req = urllib.request.Request(f"{url}?{urllib.parse.urlencode(datos)}", headers={
        "User-Agent": "cantoral-editor", "Accept": "application/json", **({"X-goog-api-key": clave} if clave else {})})
    with urllib.request.urlopen(req, timeout=12) as r:
        return json.loads(r.read())


def por_letra(titulo: str, autor: str, letra: str) -> List[dict]:
    """Las grabaciones de LRCLIB con esta misma letra, una por artista."""
    corto = sin_parentesis(titulo)

    def una(q: dict) -> list:
        try:
            r = _pide(LRCLIB, q)
            return r if isinstance(r, list) else []
        except (OSError, ValueError) as e:
            print(f"   (LRCLIB no contesta: {type(e).__name__})")
            return []

    def mejores(filas: list) -> List[dict]:
        suyas: Dict[str, dict] = {}
        for x in filas:
            p = parecido(letra, x.get("plainLyrics") or "")
            artista = " ".join(str(x.get("artistName") or "").split())
            if p < MISMA or not artista:
                continue
            clave = " ".join(palabras(artista))
            if clave not in suyas or p > suyas[clave]["parecido"]:
                suyas[clave] = {"artista": artista, "titulo": str(x.get("trackName") or ""), "segundos": round(x.get("duration") or 0), "parecido": p}
        del_autor = _suyo(autor)
        return sorted(suyas.values(), key=lambda x: (-bool(del_autor & _suyo(x["artista"])), -x["parecido"], len(x["artista"])))[:4]

    with ThreadPoolExecutor(2) as hilos:
        filas = [x for r in hilos.map(una, [{"track_name": corto}, {"q": f"{corto} {autor.split(',')[0]}".strip()}]) for x in r]
    # Con otro título: por cómo empieza.
    return mejores(filas) or mejores(una({"q": " ".join(palabras(letra)[:7])}))


def _youtube(clave: str, que: str, datos: dict) -> dict:
    try:
        return _pide(YOUTUBE + que, datos, clave)  # type: ignore[return-value]
    except urllib.error.HTTPError as e:
        try:
            error = json.loads(e.read())["error"]
            motivo = str((error.get("errors") or [{}])[0].get("reason") or "")
            detalles = json.dumps(error.get("details") or "") + str(error.get("message") or "")
        except (ValueError, KeyError, TypeError, IndexError, AttributeError):
            motivo = detalles = ""
        print(f"   (YouTube ha dicho {e.code} {motivo})")
        if motivo in ("quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded") or e.code == 429:
            raise Agotada("Por hoy ya no quedan búsquedas en YouTube. Mañana sigue.") from None
        if "API_KEY_INVALID" in detalles or "API key not valid" in detalles or motivo in ("keyInvalid", "badRequest"):
            raise Fallo("Google no reconoce esa clave. Cópiala otra vez, entera.") from None
        if motivo == "accessNotConfigured" or "SERVICE_DISABLED" in detalles:
            raise Fallo("La clave es buena, pero falta activar «YouTube Data API v3» en ese proyecto de Google.") from None
        if e.code == 403:
            raise Fallo("Google no deja usar esa clave con YouTube. Mira que no esté limitada a otra cosa.") from None
        raise Fallo("YouTube ha fallado. Prueba otra vez en un rato.") from None
    except (OSError, ValueError) as e:
        print(f"   (no llego a YouTube: {type(e).__name__})")
        raise Fallo("Ahora mismo no llego a YouTube. Prueba en un minuto.") from None


def _segundos(iso: str) -> int:
    m = re.fullmatch(r"P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    d, h, mi, s = (int(x or 0) for x in m.groups()) if m else (0, 0, 0, 0)
    return ((d * 24 + h) * 60 + mi) * 60 + s


def en_youtube(clave: str, q: str) -> List[dict]:
    r = _youtube(clave, "search", {"part": "snippet", "type": "video", "videoEmbeddable": "true", "maxResults": 10, "q": q,
                                   "relevanceLanguage": "es", "regionCode": "ES", "fields": "items(id/videoId,snippet(title,channelTitle))"})
    videos = [{"id": x["id"]["videoId"], "titulo": html.unescape(x["snippet"]["title"]), "canal": html.unescape(x["snippet"]["channelTitle"])}
              for x in r.get("items") or [] if ID_RX.match(str((x.get("id") or {}).get("videoId") or ""))]
    if videos:
        d = _youtube(clave, "videos", {"part": "contentDetails", "id": ",".join(v["id"] for v in videos), "fields": "items(id,contentDetails/duration)"})
        largo = {x["id"]: _segundos(x["contentDetails"].get("duration") or "") for x in d.get("items") or []}
        for v in videos:
            v["segundos"] = largo.get(v["id"], 0)
    # Un disco entero o un anuncio no son la canción.
    return [v for v in videos if not v.get("segundos") or 45 <= v["segundos"] <= 900]


def buscar(titulo: str, autor: str, letra: str, clave: str = "") -> dict:
    letras = por_letra(titulo, autor, letra)
    videos = en_youtube(clave, f"{sin_parentesis(titulo)} {autor.split(',')[0] or (letras[0]['artista'] if letras else '')}".strip()) if clave else []
    return {"letras": letras, "videos": ordenar(titulo, autor, letras, videos)}


# ── El servidor ──

def register(app, solo_admin) -> None:
    prueba = lambda: os.environ.get("CANTORAL_PRUEBA") == "1"
    agotada = lambda: time.time() < _agotada_hasta

    def clave() -> str:
        return "" if prueba() else str(_doc.leer().get("clave") or os.environ.get("CANTORAL_YOUTUBE_KEY") or "").strip()

    def cuerpo() -> dict:
        d = request.get_json(silent=True)
        return d if isinstance(d, dict) else {}

    def texto(d: dict, k: str, tope: int) -> str:
        return " ".join(str(d.get(k) or "").split())[:tope]

    @app.route("/api/grabaciones")
    def grabaciones_que_hay():
        d = {} if prueba() else _doc.leer()
        vale = time.time() - CADUCA
        return jsonify({"clave": bool(clave()), "agotada": agotada(), "no": d.get("no") or {},
                        "halladas": {s: h for s, h in (d.get("halladas") or {}).items() if h.get("cuando", 0) > vale}})

    @app.route("/api/grabaciones/buscar", methods=["POST"])
    def grabaciones_buscar():
        global _agotada_hasta
        d = cuerpo()
        slug, titulo, autor, letra = texto(d, "slug", 200), texto(d, "titulo", 200), texto(d, "autor", 200), texto(d, "letra", 20_000)
        if not slug or not titulo:
            abort(400, "Falta la canción.")
        con = "" if agotada() else clave()
        try:
            h = buscar(titulo, autor, letra, con)
        except Agotada:
            # La cuenta de YouTube vuelve a cero a medianoche de California: se mira de hora en hora.
            _agotada_hasta = time.time() + 3600
            con, h = "", buscar(titulo, autor, letra)
        except Fallo as e:
            return jsonify({"error": str(e)}), 502
        # Sin haber mirado en YouTube no se da por buscada.
        if con:
            ahora = time.time()
            h["cuando"] = round(ahora)
            with _doc.cambiar() as guardado:
                todas = guardado.setdefault("halladas", {})
                for s in [s for s, x in todas.items() if x.get("cuando", 0) < ahora - CADUCA]:
                    del todas[s]
                todas[slug] = h
        return jsonify({**h, "agotada": agotada()})

    @app.route("/api/grabaciones/no", methods=["POST"])
    def grabaciones_no():
        d = cuerpo()
        slug, v = texto(d, "slug", 200), str(d.get("id") or "")
        if not slug or not ID_RX.match(v):
            abort(400, "Falta qué vídeo no es.")
        with _doc.cambiar() as guardado:
            no = guardado.setdefault("no", {}).setdefault(slug, [])
            if d.get("si"):  # Se ha deshecho.
                no[:] = [x for x in no if x != v]
            elif v not in no:
                no.append(v)
                del no[:-20]
        return jsonify({"ok": True})

    @app.route("/api/grabaciones/clave", methods=["PUT"])
    def grabaciones_clave():
        global _agotada_hasta
        solo_admin()
        nueva = re.sub(r"\s", "", str(cuerpo().get("clave") or ""))
        if nueva:
            if not re.fullmatch(r"[\w.-]{20,200}", nueva):
                abort(400, "Eso no parece una clave de Google. Suele empezar por AIza.")
            try:
                # Mirar un vídeo cualquiera no gasta búsquedas.
                _youtube(nueva, "videos", {"part": "id", "id": "dQw4w9WgXcQ"})
            except Agotada:
                pass
            except Fallo as e:
                return jsonify({"error": str(e)}), 400
        with _doc.cambiar() as d:
            d["clave"] = nueva
        _agotada_hasta = 0.0
        return jsonify({"clave": bool(clave())})
