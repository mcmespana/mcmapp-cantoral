#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pasa las directivas propias de los .cho a la forma oficial de ChordPro.

    python scripts/directivas_oficiales.py --dry-run     # dice qué cambiaría
    python scripts/directivas_oficiales.py               # convierte todas
    python scripts/directivas_oficiales.py songs/.../X.cho

    {ritmo: 4x4}                     → {meta: ritmo 4x4}
    {tags: a, b}                     → {tag: a} y {tag: b}
    {subcategoria: clasicos}         → {x_mcm_subcategoria: clasicos}
    {author: Fulana}                 → {composer: Fulana}
    {comment: ♩ REVISAR ACORDES}     → {x_mcm_revisar: ♩ REVISAR ACORDES}

No toca `{arr:}` (se queda como está, decisión del 24/12/2026) ni la letra. Una
canción cuyo catálogo fuera a cambiar no se escribe: se avisa y se salta. Se
puede pasar las veces que haga falta.

Antes de usarlo, el admin del NAS tiene que estar actualizado y reiniciado: con
el código viejo no entiende las directivas nuevas y las borraría al guardar.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import chordpro as cp  # noqa: E402

SONGS_DIR = Path(__file__).resolve().parent.parent / "songs"
_AUTHOR_RX = re.compile(r"\{\s*author\s*:", re.IGNORECASE)


def convertir(text: str) -> str:
    out = []
    for line in text.split("\n"):
        m = cp._MEDIA_RX.fullmatch(line.strip())
        lines = cp.meta_lines(cp.meta_name(line), m.group(3)) if m else []
        out += lines or [line]
    return _AUTHOR_RX.sub("{composer:", cp.review_from_app("\n".join(out)))


def catalogo(text: str) -> tuple:
    """Lo que la app recibe de una canción (con {author} y {composer} iguales)."""
    same = lambda t: _AUTHOR_RX.sub("{composer:", t)  # noqa: E731
    return (cp.parse_basic_meta(text), cp.parse_media(text),
            same(cp.content_for_app(text)), same(cp.content_markup(text)))


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    dry = "--dry-run" in sys.argv
    paths = [Path(a) for a in args] or sorted(SONGS_DIR.glob("*/*.cho"))
    changed = skipped = 0
    for p in paths:
        with open(p, encoding="utf-8", newline="") as f:   # sin tocar los \r\n
            old = f.read()
        new = convertir(old)
        if new == old:
            continue
        if catalogo(new) != catalogo(old):
            print(f"⚠️  {p.name}: cambiaría lo que ve la app; no se toca")
            skipped += 1
            continue
        changed += 1
        if not dry:
            with open(p, "w", encoding="utf-8", newline="") as f:
                f.write(new)
    print(f"{'Cambiarían' if dry else 'Convertidas'} {changed} de {len(paths)} canciones"
          + (f"; {skipped} sin tocar" if skipped else ""))
    return 1 if skipped else 0


if __name__ == "__main__":
    sys.exit(main())
