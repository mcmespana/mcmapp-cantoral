"""Los tests no tocan nunca la base de datos de verdad, aunque el entorno la tenga puesta.

Los que necesitan una usan PRUEBA_DATABASE_URL, y borran lo que haya en ella.
"""
import os

os.environ.pop("DATABASE_URL", None)
