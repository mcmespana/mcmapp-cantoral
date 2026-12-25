"""El editor en Vercel.

Con base de datos (`DATABASE_URL`) y en producción es el editor de verdad: se
entra con usuario y guarda ahí. En las demás, incluidas las vistas previas de
cada rama, es la versión de prueba: el servidor de siempre, sin guardar nada.
"""

import os
import sys
import tempfile
from pathlib import Path

DE_VERDAD = bool(os.environ.get("DATABASE_URL")) and os.environ.get("VERCEL_ENV") == "production"
os.environ["CANTORAL_NUBE" if DE_VERDAD else "CANTORAL_PRUEBA"] = "1"
if not DE_VERDAD:
    os.environ.pop("DATABASE_URL", None)
ADMIN = Path(__file__).resolve().parent.parent / "scripts" / "admin"
sys.path[:0] = [str(ADMIN), str(ADMIN.parent)]

import doceacordes_import  # noqa: E402
import song_reader  # noqa: E402

# En Vercel solo se puede escribir en la carpeta temporal.
_tmp = Path(tempfile.gettempdir())
doceacordes_import.CACHE_DIR = _tmp / "doceacordes"
song_reader.UPLOADS_DIR = _tmp / "originales"

from server import app  # noqa: E402,F401
