#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Llena una base de datos recién hecha con el historial y el cantoral de `main`.

    EDITOR_CLAVE=usuario:contraseña python scripts/estrenar_base.py https://cantoraladmin.movimientoconsolacion.com

Se hace una vez, con un administrador del servidor (CANTORAL_ADMIN_USERS). El
historial solo entra antes de la primera publicación; repetirlo no estropea
nada: el servidor dice que no. Necesita el repositorio entero, no `--depth`.
"""
import base64
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

import puente_editor as pe

sys.path.insert(0, str(pe.RAIZ / "scripts" / "admin"))
from editor_api import EDITABLE_RX  # noqa: E402

RAMA = "origin/main"
TROZO = 2_500_000  # Vercel no admite peticiones de más de 4,5 MB


def commits() -> list:
    """De lo más viejo a lo más nuevo, con el texto de cada archivo en ese momento."""
    sale = pe.git("log", RAMA, "--reverse", "--no-merges", "-M", "--name-status", "--format=%x01%H%x02%cI%x02%an%x02%s", "--", "songs", "packs")
    out, blobs = [], []
    for trozo in sale.split("\x01")[1:]:
        cab, _, resto = trozo.partition("\n")
        sha, cuando, quien, asunto = cab.split("\x02")
        vs = []
        for ln in filter(str.strip, resto.split("\n")):
            campos = ln.split("\t")
            path, antes = campos[-1], campos[1] if campos[0][0] == "R" else None
            if antes and EDITABLE_RX.match(antes):
                vs.append({"path": antes, "texto": None})
            if EDITABLE_RX.match(path):
                v = {"path": path, "texto": None}
                if antes and EDITABLE_RX.match(antes):
                    v["de"] = antes
                if campos[0][0] != "D":
                    blobs.append((f"{sha}:{path}", v))
                vs.append(v)
        if vs:
            out.append({"cuando": cuando, "quien": quien, "mensaje": asunto, "versiones": vs})
    r = subprocess.run(["git", "cat-file", "--batch"], cwd=pe.RAIZ, input="\n".join(b for b, _ in blobs).encode(), capture_output=True, check=True).stdout
    i = 0
    for b, v in blobs:
        fin = r.index(b"\n", i)
        cab = r[i:fin].split()
        if cab[-1] == b"missing":
            sys.exit(f"Falta {b}")
        n = int(cab[-1])
        v["texto"] = r[fin + 1:fin + 1 + n].decode("utf-8", "replace").replace("\x00", "")
        i = fin + 2 + n
    return out


def main(donde: str) -> None:
    clave = "Basic " + base64.b64encode(os.environ["EDITOR_CLAVE"].encode()).decode()

    def manda(ruta: str, datos: dict) -> dict:
        req = urllib.request.Request(donde.rstrip("/") + ruta, data=json.dumps(datos).encode(), method="POST",
                                     headers={"Authorization": clave, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            sys.exit(f"{ruta}: {e.code} {e.read().decode('utf-8', 'replace')[:300]}")

    todos, trozo, peso = commits(), [], 0
    print(f"{len(todos)} cambios en el historial, {sum(len(c['versiones']) for c in todos)} versiones")
    for c in todos:
        n = len(json.dumps(c))
        if trozo and peso + n > TROZO:
            print("  metidos", manda("/api/editor/historia", {"commits": trozo})["metidos"])
            trozo, peso = [], 0
        trozo.append(c)
        peso += n
    if trozo:
        print("  metidos", manda("/api/editor/historia", {"commits": trozo})["metidos"])

    archivos = {p: t for p, t in ((p, pe.git("show", f"{RAMA}:{p}")) for p in
                                  pe.git("ls-tree", "-r", "--name-only", RAMA).split("\n") if EDITABLE_RX.match(p))}
    r = manda("/api/editor/puente", {"archivos": archivos})
    print(f"El cantoral: {len(archivos)} archivos en main, {r['entran']} han entrado, {len(r['bajar'])} distintos")


if __name__ == "__main__":
    main(sys.argv[1])
