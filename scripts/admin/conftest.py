"""Los tests no tocan nunca la base de datos de verdad, aunque el entorno la tenga puesta.

Los que necesitan una usan PRUEBA_DATABASE_URL, y borran lo que haya en ella.
"""
import os
import sys
from pathlib import Path

import pytest

os.environ.pop("DATABASE_URL", None)
sys.path.insert(0, str(Path(__file__).resolve().parent))


@pytest.fixture
def base_limpia(monkeypatch):
    """La base de datos de pruebas, vacía."""
    import base
    import psycopg
    donde = os.environ["PRUEBA_DATABASE_URL"]
    with psycopg.connect(donde, autocommit=True) as c:
        c.execute("drop schema public cascade")
        c.execute("create schema public")
    monkeypatch.setenv("DATABASE_URL", donde)
    base._pozo = None
    yield
    if base._pozo:
        base._pozo.close()
        base._pozo = None
