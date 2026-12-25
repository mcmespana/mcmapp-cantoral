"""La versión de prueba en Vercel: el servidor de siempre, sin permiso para guardar nada."""

import os
import sys
import tempfile
from pathlib import Path

os.environ["CANTORAL_PRUEBA"] = "1"
ADMIN = Path(__file__).resolve().parent.parent / "scripts" / "admin"
sys.path[:0] = [str(ADMIN), str(ADMIN.parent)]

import doceacordes_import  # noqa: E402
import song_reader  # noqa: E402

# En Vercel solo se puede escribir en la carpeta temporal.
_tmp = Path(tempfile.gettempdir())
doceacordes_import.CACHE_DIR = _tmp / "doceacordes"
song_reader.UPLOADS_DIR = _tmp / "originales"

from server import app  # noqa: E402,F401
