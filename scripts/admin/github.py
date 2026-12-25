#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El trato con GitHub cuando el editor está en la nube, sin repositorio en el disco.

Quien sube los cambios es un workflow del propio repositorio (`editor.yml`), que
llama al editor cada pocos minutos. Se identifica con el carné que GitHub firma
para cada ejecución (OIDC), así que no hay ninguna clave que guardar ni caducar.

Con `CANTORAL_GITHUB_TOKEN` (de grano fino, solo este repositorio, permiso
Actions: escribir) el editor lo despierta al publicar y no hay que esperar.
"""
from __future__ import annotations

import json
import os
import threading
import urllib.request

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


def avisar() -> bool:
    """Despierta al workflow. Si no puede, no pasa nada: ya pasará él."""
    token = (os.environ.get("CANTORAL_GITHUB_TOKEN") or "").strip()
    if not token:
        return False
    req = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}/actions/workflows/{WORKFLOW}/dispatches", method="POST",
        data=json.dumps({"ref": "main"}).encode(),
        headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "User-Agent": "cantoral-editor"})
    try:
        with urllib.request.urlopen(req, timeout=8):
            return True
    except OSError as e:
        print(f"   (no he podido avisar a GitHub: {e})")
        return False
