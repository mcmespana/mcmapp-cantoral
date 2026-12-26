#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Corrector IA de canciones: Claude arregla lo que el conversor hizo mal.

La conversión la hace song_import.py (determinista, gratis). Esto es la segunda
pasada: se le pasa a Claude el texto original y el .cho que ha salido y devuelve
CAMBIOS CONCRETOS, línea a línea —«esta línea → esta otra, porque…»—, más
sugerencias de título, tono, cejilla y categoría. No reescribe la canción
entera: así cada cambio se puede ver y deshacer de uno en uno.

Un cambio es {find, replace, why}:
  - find:    una línea del .cho copiada tal cual.
  - replace: lo que va en su lugar ("" la borra; con saltos de línea, añade).
  - why:     el motivo en pocas palabras, para el resumen.
Se aplica a TODAS las líneas iguales (un estribillo repetido se arregla en
todas sus copias). Un cambio cuyo `find` no existe se descarta: es la red de
seguridad contra lo que la IA se invente.

Configuración, de más a menos prioridad:
  1. ⚙️ Ajustes del admin (modelo, esfuerzo, automático) → .admin-settings.json
  2. Variables de entorno CANTORAL_AI_MODEL / CANTORAL_AI_EFFORT
  3. Por defecto: el último Sonnet que haya, esfuerzo high, automático sí.
Como modelo vale un id (claude-…) o «sonnet» y «opus», que son siempre el último
de esa familia: la API no tiene un nombre que lo siga, así que se mira en la
lista de modelos de la cuenta. «A fondo» es la segunda opinión: usa el último
Opus para esa vez, sin cambiar los ajustes.
La clave se pone en Ajustes (queda en .admin-settings.json, solo legible por el
servidor) o en la variable de entorno ANTHROPIC_API_KEY. Nunca en el repo.
"""
from __future__ import annotations

import importlib.util
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional

import base

SCRIPT_DIR = Path(__file__).resolve().parent
# Fuera de git (.gitignore): el commit del admin hace `git add -A`.
SETTINGS_PATH = SCRIPT_DIR / ".admin-settings.json"

DEFAULT_MODEL = "sonnet"
# «El último de…», y el que se usa si no se puede mirar cuál es: el último con
# el que se ha escrito esto.
LATEST = {"sonnet": "claude-sonnet-5-6", "opus": "claude-opus-5-6"}
THOROUGH = "opus"
DEFAULT_EFFORT = "high"
EFFORTS = ["low", "medium", "high", "xhigh", "max"]
# Modelos que aceptan el reintento automático del servidor ante un rechazo de
# los filtros de seguridad (fallbacks: "default"). Con otros no se manda.
_FALLBACK_MODELS = {"claude-opus-5-6", "claude-opus-5-5", "claude-opus-5", "claude-fable-5-2",
                    "claude-fable-5-1", "claude-fable-5", "claude-sonnet-5-6", "claude-sonnet-5-5"}
MAX_EDITS = 40

DEDUCED_PREFIX = "{x_acordes_deducidos"

SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "edits": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "find": {"type": "string"},
                    "replace": {"type": "string"},
                    "why": {"type": "string"},
                },
                "required": ["find", "replace", "why"],
                "additionalProperties": False,
            },
        },
        "meta": {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "artist": {"type": "string"},
                "key": {"type": "string"},
                "capo": {"type": "integer"},
                "category": {"type": "string"},
            },
            "required": ["title", "artist", "key", "capo", "category"],
            "additionalProperties": False,
        },
    },
    "required": ["summary", "edits", "meta"],
    "additionalProperties": False,
}

SYSTEM = """\
Corriges canciones para el cantoral de una parroquia. Un conversor automático \
ha pasado una canción (pegada con los acordes en la línea de encima, letra sola \
o ChordPro) a formato ChordPro. Tu trabajo es ARREGLAR lo que el conversor haya \
hecho mal, con cambios pequeños y concretos, comparando el ORIGINAL con el \
RESULTADO. Tus cambios se aplican solos, así que solo propones lo que estés \
seguro de que mejora la canción; ante la duda, no lo toques.

Cómo es el resultado:
- Los acordes van entre corchetes justo delante de la sílaba donde suenan: \
"[G]Me he hecho tantas pre[D]guntas". Siempre en notación inglesa (Do=C, Re=D, \
Mi=E, Fa=F, Sol=G, La=A, Si=B; "sim" = Bm).
- {soc} y {eoc} rodean un estribillo. Los estribillos van escritos enteros cada \
vez que se cantan, a propósito: que se repitan NO es un error.
- {chorus} es una llamada al estribillo que ya está escrito antes: vale igual. No \
la cambies por el estribillo entero ni la quites.
- {x_acordes_deducidos: …} delante de una estrofa = el original no traía acordes \
ahí y el conversor los copió de otra estrofa sílaba a sílaba. Puedes recolocar \
o quitar esos acordes si no son verosímiles, pero NUNCA toques ni borres la \
línea {x_acordes_deducidos…}: es la marca para que una persona lo revise.
- {comment: …} son anotaciones (Intro, Puente…). Las líneas de solo acordes \
("[G][D][Em][C]") son introducciones o interludios.
- En el original con acordes encima, el acorde va en la columna de la letra que \
tiene debajo. Si el original estaba centrado o en letra proporcional las \
columnas no cuadran: piensa dónde cae musicalmente (sílaba acentuada, inicio de \
verso).

Qué arreglar, de más a menos importante:
1. Acordes perdidos, de más o mal traducidos respecto al original.
2. Acordes claramente en otra sílaba que en el original.
3. Acordes deducidos inverosímiles.
4. Estribillos sin marcar o marcados sin serlo ({soc}/{eoc}).
5. Versos que faltan, sobran, o partidos/unidos de más.
6. Faltas evidentes de la letra (tildes, erratas), solo si son claras.
NO cambies estilo, mayúsculas, puntuación ni el orden de la canción.

Formato de cada cambio:
- "find": una línea ENTERA del RESULTADO, copiada exactamente igual. Si esa \
línea se repite (un estribillo), el cambio se aplica a todas sus copias.
- "replace": cómo queda. "" para borrarla. Para añadir versos que faltan, pon la \
línea de antes en "find" y en "replace" esa misma línea seguida de "\\n" y los \
versos nuevos.
- "why": el motivo en 2-6 palabras ("D estaba en «dado»", "faltaba un verso").
Si todo está bien, "edits" va vacía. "summary": una frase de menos de 12 \
palabras con lo que has hecho ("Recolocados 2 acordes y marcado el estribillo" \
o "Todo correcto").

"meta": corrige el título, autor, tono o cejilla solo si están mal o faltan y el \
original lo dice; si no, deja "" (y -1 en capo). "category": si te dan una lista \
de categorías, la letra de la que mejor encaje por el momento de la misa o el \
tiempo litúrgico, o "" si no está claro."""


class ReviewError(RuntimeError):
    pass


# ─────────── Ajustes ─────────── #

_doc = base.Documento("ajustes", lambda: SETTINGS_PATH)  # puede llevar la clave


def load_settings() -> Dict[str, object]:
    try:
        data = _doc.leer()
        return data if isinstance(data, dict) else {}
    except ValueError:
        return {}


def save_settings(changes: Dict[str, object]) -> Dict[str, object]:
    """Guarda los ajustes de IA que vengan (model, effort, auto)."""
    with _doc.cambiar() as data:
        if "model" in changes:
            m = str(changes["model"] or "").strip()
            if m and m not in LATEST and not m.startswith("claude-"):
                raise ValueError("El modelo debe ser un id de Claude (claude-…)")
            data["ai_model"] = m  # "" = volver al de por defecto
        if "effort" in changes:
            e = str(changes["effort"] or "").strip()
            if e and e not in EFFORTS:
                raise ValueError("Esfuerzo no válido")
            data["ai_effort"] = e
        if "auto" in changes:
            data["ai_auto"] = bool(changes["auto"])
        if "key" in changes:
            k = str(changes["key"] or "").strip()
            if k and not re.fullmatch(r"sk-ant-[\w-]{20,300}", k):
                raise ValueError("Eso no es una clave de Claude: empiezan por sk-ant-")
            data["ai_key"] = k  # "" = volver a la del servidor, si la hay
            _models_cache.update(at=0.0, items=None)
    return data


def model_choice() -> str:
    """Lo elegido: un id, o «sonnet» u «opus» para ir siempre al último."""
    return (str(load_settings().get("ai_model") or "") or os.environ.get("CANTORAL_AI_MODEL")
            or DEFAULT_MODEL).strip()


def _latest(line: str) -> str:
    """El último modelo de una familia, de la lista de la cuenta si se ha pedido ya."""
    for m in _models_cache.get("items") or []:  # type: ignore[union-attr]
        if m["line"] == line and m["structured"]:
            return m["id"]  # vienen de más nuevo a más viejo
    return LATEST[line]


def model_name(choice: str = "") -> str:
    choice = choice or model_choice()
    return _latest(choice) if choice in LATEST else choice


def effort() -> str:
    e = (str(load_settings().get("ai_effort") or "") or os.environ.get("CANTORAL_AI_EFFORT")
         or DEFAULT_EFFORT).strip()
    return e if e in EFFORTS else DEFAULT_EFFORT


def auto_enabled() -> bool:
    v = load_settings().get("ai_auto")
    return True if v is None else bool(v)


def api_key() -> str:
    """La puesta en Ajustes o, si no, la del servidor."""
    return str(load_settings().get("ai_key") or "").strip() or (os.environ.get("ANTHROPIC_API_KEY") or "").strip()


def has_key() -> bool:
    return bool(api_key())


def has_package() -> bool:
    # Se busca sin cargarlo: cargarlo son segundos, y esto se pregunta al abrir Ajustes.
    return "anthropic" in sys.modules or importlib.util.find_spec("anthropic") is not None


# En el NAS el paquete va dentro de la imagen de Docker: con un `git pull` y un
# `docker restart` el código nuevo lo pide pero la imagen vieja no lo tiene.
MISSING_PACKAGE = ("Falta el paquete «anthropic» en el servidor. En el NAS: "
                   "sh /volume1/docker/cantoral-admin/run-cantoral.sh (reconstruye el contenedor); "
                   "en local: pip install -r scripts/admin/requirements.txt")


def is_configured() -> bool:
    return has_key() and has_package()


def key_hint() -> Dict[str, str]:
    """De dónde sale la clave y en qué acaba, para reconocerla sin enseñarla."""
    k = api_key()
    where = "settings" if load_settings().get("ai_key") else "server"
    return {"where": where, "end": k[-4:]} if k else {"where": "", "end": ""}


def status() -> Dict[str, object]:
    missing = "" if is_configured() else ("key" if not has_key() else "package")
    return {"enabled": is_configured(), "missing": missing, "model": model_choice(), "effort": effort(),
            "auto": auto_enabled(), "key": key_hint(), "default_model": DEFAULT_MODEL, "efforts": EFFORTS}


def not_configured_message() -> str:
    if not has_key():
        return "La IA no está configurada: falta la clave (Ajustes, o ANTHROPIC_API_KEY en el servidor)."
    return MISSING_PACKAGE


def _client():
    try:
        import anthropic  # aquí dentro: el admin funciona sin el paquete
    except ImportError as e:  # pragma: no cover
        raise ReviewError(MISSING_PACKAGE) from e
    return anthropic.Anthropic(api_key=api_key() or None)


# ─────────── Modelos disponibles (Models API) ─────────── #

_models_cache: Dict[str, object] = {"at": 0.0, "items": None}


def list_models(client=None, force: bool = False) -> List[Dict[str, object]]:
    """Modelos de Claude que tiene la cuenta, más nuevos primero.

    Se marcan los que sirven para corregir (salida JSON estructurada) y qué
    niveles de esfuerzo admiten. Cacheado 10 minutos.
    """
    now = time.time()
    if not force and _models_cache["items"] is not None and now - float(_models_cache["at"]) < 600:
        return _models_cache["items"]  # type: ignore[return-value]
    client = client or _client()
    out = []
    try:
        for m in client.models.list():
            caps = getattr(m, "capabilities", None) or {}
            if hasattr(caps, "model_dump"):  # la SDK lo da como modelo pydantic
                caps = caps.model_dump()

            def sup(*path):
                node = caps
                for p in path:
                    if not isinstance(node, dict) or p not in node:
                        return None
                    node = node[p]
                return node.get("supported") if isinstance(node, dict) else None

            efforts = [e for e in EFFORTS if sup("effort", e)] if sup("effort") else []
            created = getattr(m, "created_at", None)
            family = re.match(r"claude-([a-z]+)-", m.id)
            out.append({
                "id": m.id,
                "line": getattr(m, "line", None) or (family[1] if family else ""),
                "name": getattr(m, "display_name", "") or m.id,
                "created_at": created.isoformat() if hasattr(created, "isoformat") else str(created or ""),
                "structured": sup("structured_outputs") is not False,
                "efforts": efforts,
            })
    except Exception as e:
        raise ReviewError(why_failed(e)) from e
    out.sort(key=lambda x: x["created_at"], reverse=True)
    _models_cache.update(at=now, items=out)
    return out


def _model_efforts(model: str) -> Optional[List[str]]:
    items = _models_cache.get("items") or []
    for m in items:  # type: ignore[union-attr]
        if m["id"] == model:
            return m["efforts"]
    return None  # no lo sabemos: se manda y, si falla, se reintenta sin él


# ─────────── Cambios ─────────── #

def _norm_line(s: str) -> str:
    return s.rstrip()


def validate_edits(cho: str, edits: List[dict]) -> List[dict]:
    """Se queda con los cambios aplicables y les pone cuántas líneas tocan."""
    lines = [_norm_line(ln) for ln in cho.split("\n")]
    out: List[dict] = []
    seen = set()
    for e in edits[:MAX_EDITS]:
        if not isinstance(e, dict):
            continue
        find = _norm_line(str(e.get("find", "")))
        replace = str(e.get("replace", "")).replace("\r", "")
        why = str(e.get("why", "")).strip()
        if not find.strip() or find == _norm_line(replace) or (find, replace) in seen:
            continue
        # La marca 👁 es de la persona que revisa: la IA no la toca.
        if find.lstrip().startswith(DEDUCED_PREFIX):
            continue
        n = lines.count(find)
        if not n:
            continue  # se ha inventado la línea
        seen.add((find, replace))
        out.append({"find": find, "replace": replace, "why": why or "corrección", "matches": n})
    return out


def apply_edits(cho: str, edits: List[dict]) -> str:
    """Misma regla que el admin (static/app.js applyAiEdits): línea entera, todas las copias."""
    lines = cho.split("\n")
    for e in edits:
        find = _norm_line(e["find"])
        rep = e["replace"]
        new: List[str] = []
        for ln in lines:
            if _norm_line(ln) == find:
                if rep != "":
                    new.extend(rep.split("\n"))
            else:
                new.append(ln)
        lines = new
    return "\n".join(lines)


def build_user_message(original: str, cho: str, notes: Optional[List[str]] = None,
                       categories: Optional[List[str]] = None) -> str:
    parts = []
    if original.strip():
        parts.append("<original>\n" + original.strip() + "\n</original>")
    else:
        parts.append("<original>(no hay: la canción ya estaba en el cantoral. Corrige solo "
                     "errores evidentes del propio ChordPro: acordes que no existen, "
                     "estribillos mal marcados, acordes deducidos inverosímiles.)</original>")
    parts.append("<resultado>\n" + cho.strip() + "\n</resultado>")
    if notes:
        parts.append("<avisos_del_conversor>\n" + "\n".join(f"- {n}" for n in notes)
                     + "\n</avisos_del_conversor>")
    if categories:
        parts.append("<categorias>\n" + "\n".join(categories) + "\n</categorias>")
    parts.append("Corrige el resultado.")
    return "\n\n".join(parts)


def _send(client, kwargs: dict, stream: bool):
    if stream:
        # Leer una foto puede pasar del minuto: en streaming no hay timeout de
        # HTTP que corte una respuesta larga.
        with client.beta.messages.stream(**kwargs) as s:
            return s.get_final_message()
    return client.beta.messages.create(**kwargs)


def _call(client, model: str, content, system: str = SYSTEM, schema: dict = SCHEMA,
          stream: bool = False, max_tokens: int = 16000):
    kwargs = dict(
        model=model,
        max_tokens=max_tokens,
        system=system,
        messages=[{"role": "user", "content": content}],
        output_config={"format": {"type": "json_schema", "schema": schema}},
    )
    eff = effort()
    supported = _model_efforts(model)
    if supported is None or eff in supported:
        kwargs["output_config"]["effort"] = eff
    if model in _FALLBACK_MODELS:
        # Si un filtro de seguridad rechazara la petición (no debería: es una
        # canción), el servidor la reintenta con el modelo que corresponda.
        kwargs["betas"] = ["server-side-fallback-2026-07-01"]
        kwargs["fallbacks"] = "default"
    try:
        return _send(client, kwargs, stream)
    except Exception as e:
        # Un modelo elegido en Ajustes puede no admitir el esfuerzo o el
        # reintento: se prueba una vez más sin esos extras.
        if getattr(e, "status_code", None) == 400 and ("effort" in kwargs["output_config"] or "fallbacks" in kwargs):
            kwargs["output_config"].pop("effort", None)
            kwargs.pop("fallbacks", None)
            kwargs.pop("betas", None)
            return _send(client, kwargs, stream)
        raise


def why_failed(e: Exception, model: str = "") -> str:
    """El fallo de la API, dicho para quien lo tiene que arreglar."""
    code = getattr(e, "status_code", None)
    msg = str(getattr(e, "message", None) or e)
    if code == 401:
        return "La clave de Claude no vale. Se cambia en Ajustes."
    if code == 402 or "credit balance" in msg:
        return "La cuenta de Claude se ha quedado sin saldo."
    if code == 403:
        return "La clave de Claude no tiene permiso para esto. Prueba con otro modelo en Ajustes."
    if code == 404:
        return f"El modelo {model or model_name()} no está en esta cuenta. Elige otro en Ajustes."
    if code == 413:
        return "Es demasiado grande. Prueba con menos páginas."
    if code == 429:
        return "Se ha llegado al límite de uso de la cuenta. Prueba en un minuto."
    if code is not None and code >= 500:
        return "Claude está saturado ahora mismo. Prueba en un minuto."
    return f"La API ha fallado: {msg}"


def ask_json(content, *, system: str, schema: dict, what: str, client=None,
             stream: bool = False, max_tokens: int = 16000, thorough: bool = False):
    """Una petición a Claude con salida JSON. Devuelve (datos, modelo).

    `thorough`: con el último Opus, sea cual sea el modelo elegido.

    `content`: el mensaje del usuario (texto, o bloques de imagen/documento y
    texto). `what` es lo que se pide, para los mensajes de error («la
    corrección», «la lectura»). Cualquier fallo sale como ReviewError con un
    mensaje que se puede enseñar tal cual.
    """
    client = client or _client()
    choice = THOROUGH if thorough else model_choice()
    if choice in LATEST:
        try:
            list_models(client)  # cacheada: es la que dice cuál es el último
        except ReviewError:
            pass  # si la clave no vale, lo dirá la petición
    model = model_name(choice)
    try:
        try:
            resp = _call(client, model, content, system, schema, stream, max_tokens)
        except Exception as e:
            # Uno recién salido puede pedir algo que aquí todavía no se sabe.
            if choice not in LATEST or model == LATEST[choice] or getattr(e, "status_code", None) not in (400, 404):
                raise
            model = LATEST[choice]
            resp = _call(client, model, content, system, schema, stream, max_tokens)
        if getattr(resp, "stop_reason", None) == "schema_enforcement_failed":
            # No ha dado con el formato: esa respuesta no vale, y repetir suele bastar.
            resp = _call(client, model, content, system, schema, stream, max_tokens)
    except ReviewError:
        raise
    except Exception as e:
        raise ReviewError(why_failed(e, model)) from e

    if getattr(resp, "stop_reason", None) == "refusal":
        raise ReviewError(f"El modelo ha rechazado {what}. Prueba otra vez o hazlo a mano.")
    if getattr(resp, "stop_reason", None) == "max_tokens":
        raise ReviewError("La respuesta se ha cortado (demasiado larga).")
    if getattr(resp, "stop_reason", None) == "schema_enforcement_failed":
        raise ReviewError(f"No ha salido bien {what}. Prueba otra vez.")
    text = next((b.text for b in reversed(resp.content) if getattr(b, "type", "") == "text"), "")
    try:
        data = json.loads(text)
    except (TypeError, ValueError) as e:
        raise ReviewError("La respuesta no se ha podido leer.") from e
    if not isinstance(data, dict):
        raise ReviewError("La respuesta no se ha podido leer.")
    return data, getattr(resp, "model", model) or model


def correct(original: str, cho: str, notes: Optional[List[str]] = None,
            categories: Optional[List[str]] = None, client=None, thorough: bool = False) -> Dict[str, object]:
    """Pide la corrección. Devuelve {summary, edits, meta, model, dropped}."""
    if not cho.strip():
        raise ReviewError("No hay nada que corregir.")
    data, model = ask_json(build_user_message(original, cho, notes, categories), system=SYSTEM,
                           schema=SCHEMA, what="la corrección", client=client, thorough=thorough)
    raw = data.get("edits") or []
    edits = validate_edits(cho, raw)
    meta = data.get("meta") or {}
    clean_meta = {
        "title": str(meta.get("title") or "").strip(),
        "artist": str(meta.get("artist") or "").strip(),
        "key": str(meta.get("key") or "").strip(),
        "capo": meta.get("capo") if isinstance(meta.get("capo"), int) and meta.get("capo") >= 0 else None,
        "category": str(meta.get("category") or "").strip().upper()[:3],
    }
    return {
        "summary": str(data.get("summary") or "").strip(),
        "edits": edits,
        "meta": clean_meta,
        "dropped": max(0, len(raw) - len(edits)),
        "model": model,
    }
