#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""✨ En lote, desde la terminal: canciones del cantoral de Villancicos 2008
(el PDF escaneado) leídas con IA y creadas en borrador (TO DO) en Navidad.

Es lo mismo que el botón «✨ Leer las marcadas» de 🎄 Villancicos → 📄 Importar
→ 📕 Cantoral 2008 del admin (villancicos_api.read_2008_batch): una página tras
otra, pidiendo a Claude solo las canciones que hacen falta, con la clave de la
API del servidor (ANTHROPIC_API_KEY, del entorno o del .env de la raíz) y con
el modelo y el esfuerzo de ⚙️ Ajustes.

  python scripts/admin/lote_2008.py                 lista las que faltan
  python scripts/admin/lote_2008.py 7 10 11 12      por su número en el papel
  python scripts/admin/lote_2008.py --pagina 9      las que faltan de una página
  python scripts/admin/lote_2008.py --todas         todas las que faltan
  python scripts/admin/lote_2008.py ... --prueba    dice qué haría, sin leer nada

Una canción que ya está (✅ / 🔗) no se vuelve a leer. Las que están en otra
categoría (↪) solo si se piden por número o página.
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

ICONS = {"pending": "⏳", "imported": "✅", "elsewhere": "↪", "linked": "🔗"}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("numeros", nargs="*", type=int, help="números del cantoral de 2008 (los del papel)")
    ap.add_argument("--pagina", type=int, action="append", default=[], help="página del PDF (se puede repetir)")
    ap.add_argument("--todas", action="store_true", help="todas las que faltan")
    ap.add_argument("--prueba", action="store_true", help="solo decir qué se leería")
    args = ap.parse_args(argv)

    import server
    import ai_review
    import villancicos_api as va

    server._load_env_once()          # ANTHROPIC_API_KEY del .env de la raíz
    server._ADMIN_USERS = {}         # en local, sin la contraseña del admin
    server.acceso.ARCHIVO = Path(os.devnull + ".no")  # ni los usuarios de Ajustes
    client = server.app.test_client()
    index = client.get("/api/villancicos/pdf/index").get_json()
    if not index.get("available"):
        print("❌ No encuentro el PDF del cantoral de 2008 en fuentes/villancicos/.")
        return 1

    rows = [(pg["page"], s) for pg in index["pages"] for s in pg["songs"] if not s.get("repeat")]
    if not (args.numeros or args.pagina or args.todas):
        print("Canciones del cantoral de 2008 que faltan (⏳) o están en otra categoría (↪):\n")
        for page, s in rows:
            if s["status"] in ("pending", "elsewhere"):
                n = f"{s['n']:>3}" if s.get("n") is not None else "  ·"
                print(f"  {ICONS[s['status']]} {n}  p. {page:<3} {s['title']}")
        print("\nPara leerlas: python scripts/admin/lote_2008.py 7 10 11   (o --pagina N, o --todas)")
        return 0

    chosen = []
    for page, s in rows:
        by_number = s.get("n") in args.numeros and s.get("n") is not None
        by_page = page in args.pagina
        if by_number or by_page:
            if s["status"] in ("pending", "elsewhere"):
                chosen.append((page, s))
            else:
                print(f"  {ICONS[s['status']]} ya está: {s['title']} → {s.get('path', '')}")
        elif args.todas and s["status"] == "pending":
            chosen.append((page, s))
    missing = set(args.numeros) - {s.get("n") for _, s in rows}
    for n in sorted(missing):
        print(f"  ⚠️ El nº {n} no está en el índice (fuentes/villancicos/cantoral-2008.json).")
    if not chosen:
        print("No hay nada que leer.")
        return 0

    print(f"\nSe van a leer {len(chosen)} canciones de {len({p for p, _ in chosen})} páginas:")
    for page, s in chosen:
        print(f"  p. {page:<3} {s.get('n', '·') if s.get('n') is not None else '·':>3}  {s['title']}")
    if args.prueba:
        return 0
    if not ai_review.is_configured():
        print("\n❌ " + ai_review.not_configured_message())
        return 1
    print(f"\nModelo: {ai_review.model_name()} · esfuerzo: {ai_review.effort()}\n")

    def page_pdf(n: int) -> bytes:
        r = client.get(f"/api/villancicos/pdf/page/{n}")
        if r.status_code != 200:
            raise ValueError((r.get_json(silent=True) or {}).get("error") or f"HTTP {r.status_code}")
        return r.data

    seen = {}

    def show(items):
        for it in items:
            key = (it["page"], it["title"])
            if seen.get(key) == it["status"]:
                continue
            seen[key] = it["status"]
            if it["status"] == "reading":
                print(f"  ✨ leyendo p. {it['page']}: {it['title']}…", flush=True)
            elif it["status"] == "done":
                extra = f"  (❓ {len(it['doubts'])} duda/s)" if it.get("doubts") else ""
                print(f"  ✅ {it['title']} → {it['path']}{extra}", flush=True)
                for d in it.get("doubts") or []:
                    print(f"       ❓ {d}")
            elif it["status"] == "error":
                print(f"  ⚠️ {it['title']}: {it['error']}", flush=True)

    wanted = va.bulk_wanted_from_index([(p, s) for p, s in chosen])
    items = va.read_2008_batch(server, wanted, page_pdf, on_update=show)
    ok = sum(1 for it in items if it["status"] == "done")
    print(f"\nHecho: {ok} de {len(items)} en borrador (TO DO). Revísalas en el admin y haz commit.")
    return 0 if ok == len(items) else 2


if __name__ == "__main__":
    sys.exit(main())
