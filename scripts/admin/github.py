#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El trato con GitHub cuando el editor está en la nube, sin repositorio en el disco.

Quien sube los cambios es un workflow del propio repositorio (`editor.yml`): se
identifica con el carné que GitHub firma para cada ejecución (OIDC) y pregunta
qué hay que subir.

Para ponerlo en marcha al publicar hace falta una clave de grano fino, solo de
este repositorio y con permiso Actions: escribir. No deja leer ni cambiar nada
más. Se pega en Ajustes → Configuración del sistema, o va en `CANTORAL_GITHUB_TOKEN`.
"""
from __future__ import annotations

import json
import os
import threading
import urllib.error
import urllib.request

import base

REPO = "mcmespana/mcmapp-cantoral"
WORKFLOW = "editor.yml"
EMISOR = "https://token.actions.githubusercontent.com"
PARA = "cantoral-editor"

_claves = None
_hilo = threading.Lock()


def _clave_de(carne: str):
    global _claves
    import jwt
    with _hilo:
        if _claves is None:
            _claves = jwt.PyJWKClient(f"{EMISOR}/.well-known/jwks", timeout=10)
    return _claves.get_signing_key_from_jwt(carne).key


def es_nuestro(autorizacion: str) -> bool:
    """¿Es `main` de nuestro repositorio, corriendo ese workflow, quien llama?"""
    tipo, _, carne = (autorizacion or "").partition(" ")
    if tipo.lower() != "bearer" or not carne:
        return False
    import jwt
    try:
        d = jwt.decode(carne, _clave_de(carne), algorithms=["RS256"], audience=PARA, issuer=EMISOR,
                       options={"require": ["exp", "iat", "sub"]})
    except (jwt.PyJWTError, OSError) as e:
        print(f"   (carné de GitHub no válido: {type(e).__name__})")
        return False
    return (d.get("repository") == REPO and d.get("ref") == "refs/heads/main"
            and str(d.get("workflow_ref") or "").startswith(f"{REPO}/.github/workflows/{WORKFLOW}@"))


_doc = base.Documento("github", lambda: base.temporal("github.json"))


def token() -> str:
    return (_doc.leer().get("token") if base.hay() else "") or (os.environ.get("CANTORAL_GITHUB_TOKEN") or "").strip()


def guardar_token(nuevo: str) -> None:
    with _doc.cambiar() as d:
        d["token"] = nuevo


def avisar(con: str = "") -> str:
    """Pone en marcha el workflow. Devuelve por qué no ha podido, o vacío."""
    clave = con or token()
    if not clave:
        return "Falta la clave de GitHub. Se pone en Ajustes, en Configuración del sistema."
    req = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}/actions/workflows/{WORKFLOW}/dispatches", method="POST",
        data=json.dumps({"ref": "main"}).encode(),
        headers={"Authorization": f"Bearer {clave}", "Accept": "application/vnd.github+json", "User-Agent": "cantoral-editor"})
    try:
        with urllib.request.urlopen(req, timeout=8):
            return ""
    except urllib.error.HTTPError as e:
        print(f"   (GitHub ha dicho {e.code} al avisarle)")
        if e.code == 401:
            return "GitHub no reconoce la clave: puede que haya caducado. Se cambia en Ajustes, en Configuración del sistema."
        if e.code in (403, 404):
            return "La clave de GitHub no deja poner en marcha el envío. Tiene que ser del repositorio mcmapp-cantoral, con permiso de Actions para escribir."
        return f"GitHub ha fallado ({e.code}). Prueba otra vez en un rato."
    except OSError as e:
        print(f"   (no he podido avisar a GitHub: {type(e).__name__})")
        return "No he podido llegar a GitHub. Prueba otra vez en un rato."
