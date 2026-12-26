#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lo que guardan las apps, cuando el cantoral está en la base de datos.

La API de las apps (`/api/app/*`) lee y escribe archivos: es la de siempre, la del
NAS. Aquí cada petición tiene una carpeta de usar y tirar con el cantoral
publicado; trabaja en ella como en el repositorio y al acabar se publica lo que
haya cambiado. En el NAS, que es el repositorio, nada de esto se usa.
"""
from __future__ import annotations

import tempfile
from pathlib import Path
from typing import Dict, Optional

import catalogo


class Taller:
    def __init__(self, cantoral):
        self.cantoral = cantoral
        self.antes: Dict[str, str] = cantoral.estado()[1]
        self._carpeta = tempfile.TemporaryDirectory(prefix="taller-", ignore_cleanup_errors=True)
        self.raiz = Path(self._carpeta.name).resolve()
        (self.raiz / "songs").mkdir()
        catalogo.escribe(self.antes, self.raiz)

    def cambios(self) -> Dict[str, Optional[str]]:
        ahora = {p.relative_to(self.raiz).as_posix(): p.read_bytes().decode("utf-8")
                 for p in self.raiz.rglob("*") if p.is_file()}
        return {r: ahora.get(r) for r in sorted({*self.antes, *ahora}) if ahora.get(r) != self.antes.get(r)}

    def publica(self, quien: str, mensaje: str) -> Optional[bool]:
        """True si se ha publicado, None si no había nada que cambiar y False si
        mientras tanto alguien ha tocado lo mismo."""
        cambios = self.cambios()
        if not cambios:
            return None
        return self.cantoral.publicar(cambios, self.antes, quien, mensaje)

    def cierra(self) -> None:
        self._carpeta.cleanup()
