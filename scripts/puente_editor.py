#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El puente entre el editor de la nube y este repositorio. Lo corre `editor.yml`.

Le manda al editor todo lo editable que hay en `main`; el editor se queda con lo
que haya cambiado aquí y devuelve lo que se ha publicado allí. Eso se escribe, se
sube, y se vuelve a preguntar hasta que los dos digan lo mismo. Al acabar de
subirlo a las apps, `puente_editor.py listo|fallo <envío>` se lo cuenta al editor.

Solo usa la biblioteca estándar. Se identifica con el carné OIDC de GitHub.
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
EDITOR = os.environ.get("EDITOR_URL", "https://cantoraladmin.movimientoconsolacion.com").rstrip("/")
PATRONES = ("songs/*/*.cho", "songs/indice.json", "songs/tags.json", "packs/*.json", "scripts/admin/import-ignored.json")
VUELTAS = 4


def git(*args: str, vale_mal: bool = False) -> str:
    r = subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=RAIZ, capture_output=True, text=True)
    if r.returncode and not vale_mal:
        sys.exit(f"git {args[0]}: {r.stderr.strip()}")
    return r.stdout if not r.returncode else ""


def carne() -> str:
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&audience=cantoral-editor"
    req = urllib.request.Request(url, headers={"Authorization": "bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)["value"]


def editables() -> dict:
    return {p.relative_to(RAIZ).as_posix(): p.read_text(encoding="utf-8", newline="") for x in PATRONES for p in sorted(RAIZ.glob(x))}


def llama(ruta: str, cuerpo: dict) -> dict:
    cuerpo["url"] = "{GITHUB_SERVER_URL}/{GITHUB_REPOSITORY}/actions/runs/{GITHUB_RUN_ID}".format_map(os.environ)
    req = urllib.request.Request(EDITOR + ruta, data=json.dumps(cuerpo).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + carne(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        dicho = e.read().decode("utf-8", "replace")
        if e.code == 403 and '"prueba":true' in dicho.replace(" ", ""):
            print("::notice::El editor está en modo prueba, sin base de datos: no hay nada que juntar.")
            sys.exit(0)
        sys.exit(f"El editor ha dicho {e.code}: {dicho[:300]}")


def pregunta(archivos: dict) -> dict:
    return llama("/api/editor/puente", {"archivos": archivos, "sha": git("rev-parse", "HEAD").strip()})


def escribe(bajar: dict) -> None:
    for ruta, texto in bajar.items():
        p = RAIZ / ruta
        if RAIZ not in p.resolve().parents or not any(Path(ruta).match(x) for x in PATRONES):
            sys.exit(f"Eso no se toca desde aquí: {ruta}")
        if texto is None:
            p.unlink(missing_ok=True)
        else:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(texto, encoding="utf-8", newline="")


def mensaje(de: list) -> str:
    lineas = [x["mensaje"] + (f" ({x['quien']})" if x["quien"] else "") for x in de]
    if len(lineas) == 1:
        return lineas[0]
    return "Cambios del editor\n\n" + "\n".join(f"- {x}" for x in lineas) if lineas else "Cambios del editor"


def main() -> None:
    subido = False
    for _ in range(VUELTAS):
        r = pregunta(editables())
        for p in r["chocan"]:
            print(f"::warning::Cambiado aquí y en el editor a la vez, se queda lo del editor: {p}")
        print(f"Entran en el editor {r['entran']}, salen hacia aquí {len(r['bajar'])}")
        if not r["bajar"]:
            break
        escribe(r["bajar"])
        git("add", "-A")
        if git("status", "--porcelain").strip():
            git("commit", "-m", mensaje(r["de"]))
        git("push", "-q", "origin", "HEAD:main", vale_mal=True)
        if not git("log", "origin/main..HEAD", "--oneline").strip():  # ha llegado
            subido = True
            continue
        # Alguien ha subido algo entre medias: se parte de lo suyo y se vuelve a preguntar.
        time.sleep(2)
        git("fetch", "origin", "main")
        git("reset", "--hard", "origin/main")
    else:
        sys.exit("No se ponen de acuerdo. Hay que volver a intentarlo.")
    # Con un envío a medias se sube aunque no haya nada nuevo: puede que la otra vez fallara.
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"hasta={r['hasta']}\nsubir={'si' if subido or r['hasta'] else 'no'}\n")


if __name__ == "__main__":
    if len(sys.argv) == 1:
        main()
    else:  # listo|fallo, y hasta qué envío
        llama("/api/editor/puente/paso", {"estado": sys.argv[1], "hasta": int(sys.argv[2] or 0),
                                          "nota": "No ha terminado de subir en GitHub." if sys.argv[1] == "fallo" else ""})
