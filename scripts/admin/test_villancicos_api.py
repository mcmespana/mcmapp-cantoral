#!/usr/bin/env python3
"""Tests de «✨ Añadir villancico»: los villancicos nuevos van SIEMPRE al final.

Corre con:  python scripts/admin/test_villancicos_api.py   (también vale con pytest)

En Navidad los números bajos no son huecos libres: el cantoral de 2008 ocupa el
1-18 en el papel y cada canción del Word de villancicos trae su número. Un
villancico nuevo va detrás de todo (villancicos_api.end_number), tanto al crearlo
sin número (`/api/song/new`, también el de la app) como en el selector de números.

No toca la red ni el repo de verdad: `songs/` temporal y un Word de mentira.
"""
import json
import shutil
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import server
import villancicos_api as va

INDICE = {
    "ofertorio": {"categoryTitle": "E. Ofertorio 🤲", "order": 5},
    "navidad": {
        "categoryTitle": "N. Navidad 🎄", "order": 14,
        "subcategories": {
            "clasicos": {"title": "Villancicos clásicos", "short": "VC", "order": 1},
            "otras": {"title": "Otras canciones", "short": "OC", "order": 2},
        },
    },
}
CHO = "{title: %s}\n\n[G]Una linea inventada\n"


def word(*numbers):
    """Un Word de mentira: canciones con número (y una sin él)."""
    songs = [SimpleNamespace(number=n, title=f"Del Word {n}") for n in numbers]
    songs.append(SimpleNamespace(number=None, title="Sin número"))
    return lambda *a, **k: songs


@contextmanager
def sandbox(navidad=(), ofertorio=(), word_numbers=()):
    repo = Path(tempfile.mkdtemp(prefix="cantoral-vill-api-"))
    songs = repo / "songs"
    for folder, nums in (("N. Navidad", navidad), ("E. Ofertorio", ofertorio)):
        (songs / folder).mkdir(parents=True)
        for n in nums:
            (songs / folder / f"{n:02d}.cancion_{n}.cho").write_text(CHO % f"Canción {n}", encoding="utf-8")
    (songs / "indice.json").write_text(json.dumps(INDICE, ensure_ascii=False), encoding="utf-8")
    saved = {k: getattr(server, k) for k in ("REPO_DIR", "SONGS_DIR", "BACKUP_DIR", "INDICE_JSON",
                                             "reserved_numbers_for")}
    saved_load = va.vd.load_songs
    server.REPO_DIR, server.SONGS_DIR = repo, songs
    server.BACKUP_DIR, server.INDICE_JSON = repo / "songs-backup-edits", songs / "indice.json"
    server.reserved_numbers_for = lambda letter: {}   # el Word del cantoral no pinta nada aquí
    va.vd.load_songs = word(*word_numbers)
    try:
        yield server.app.test_client(), songs
    finally:
        va.vd.load_songs = saved_load
        for k, v in saved.items():
            setattr(server, k, v)
        shutil.rmtree(repo, ignore_errors=True)


def test_sin_nada_empieza_tras_el_cantoral_de_2008():
    with sandbox() as (client, _):
        assert client.get("/api/villancicos/next-number").get_json() == {"letter": "N", "number": 19}


def test_el_final_es_el_mayor_usado():
    with sandbox(navidad=(0, 19, 20, 37, 68)) as (client, _):
        assert client.get("/api/villancicos/next-number").get_json()["number"] == 69


def test_el_final_cuenta_los_numeros_del_word_por_importar():
    # El Word reserva hasta el 66 y en la carpeta solo hay hasta el 20: el nuevo va al 67.
    with sandbox(navidad=(19, 20), word_numbers=(19, 20, 40, 66)) as (client, _):
        assert client.get("/api/villancicos/next-number").get_json()["number"] == 67


def test_sin_word_legible_vale_con_la_carpeta():
    with sandbox(navidad=(30,)) as (client, _):
        def roto(*a, **k):
            raise OSError("sin Word")
        va.vd.load_songs = roto
        assert client.get("/api/villancicos/next-number").get_json()["number"] == 31


def test_overview_trae_el_siguiente_numero():
    with sandbox(navidad=(19, 55)) as (client, _):
        assert client.get("/api/villancicos/overview").get_json()["nextNumber"] == 56


def test_crear_en_navidad_sin_numero_va_al_final_no_al_hueco():
    with sandbox(navidad=(19, 20, 68), word_numbers=(19, 20)) as (client, songs):
        r = client.post("/api/song/new", json={"category": "N", "title": "Campana sobre campana",
                                               "subcategory": "clasicos"})
        assert r.get_json()["filename"] == "69.campana_sobre_campana.cho"
        text = (songs / "N. Navidad" / "69.campana_sobre_campana.cho").read_text(encoding="utf-8")
        assert "{subcategoria: clasicos}" in text
        # y el siguiente, otro más allá
        r = client.post("/api/song/new", json={"category": "N", "title": "Otro villancico"})
        assert r.get_json()["filename"] == "70.otro_villancico.cho"


def test_crear_en_navidad_con_numero_explicito_lo_respeta():
    with sandbox(navidad=(68,)) as (client, _):
        r = client.post("/api/song/new", json={"category": "N", "title": "Tarantán", "number": 23})
        assert r.get_json()["filename"] == "23.tarantan.cho"


def test_otras_categorias_siguen_con_el_primer_hueco():
    with sandbox(ofertorio=(1, 2, 4)) as (client, _):
        r = client.post("/api/song/new", json={"category": "E", "title": "Camino del monte"})
        assert r.get_json()["filename"] == "03.camino_del_monte.cho"


def test_selector_de_numeros_de_navidad_propone_el_final_y_reserva_lo_apalabrado():
    with sandbox(navidad=(19, 68), word_numbers=(19, 40, 66)) as (client, _):
        data = client.get("/api/category/number-map?category=N").get_json()
        assert data["suggested"] == 69 and data["suggested_at_end"] is True
        state = {e["number"]: e for e in data["numbers"]}
        assert state[19]["state"] == "used" and state[68]["state"] == "used"
        assert state[5]["state"] == "reserved" and state[5]["title"] == "Cantoral de 2008"
        assert state[40]["state"] == "reserved" and state[40]["title"] == "Del Word 40"
        assert state[30]["state"] == "free"


def test_selector_de_otras_categorias_no_cambia():
    with sandbox(ofertorio=(1, 2, 4)) as (client, _):
        data = client.get("/api/category/number-map?category=E").get_json()
        assert data["suggested"] == 3 and data["suggested_at_end"] is False


# ── el front (sin navegador): que las piezas estén enganchadas ─────────────────
def test_el_front_tiene_las_vias_de_entrada_en_navidad():
    static = HERE / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    vill = (static / "villancicos.js").read_text(encoding="utf-8")
    app = (static / "app.js").read_text(encoding="utf-8")
    for route in ("'paste'", "'photo'", "'text'"):
        assert f"villAddSong({route})" in html, route
    assert "villAddBlank()" in html and "villAddSong(route)" in vill
    # ✨ y ➕ piden el número del final al elegir Navidad
    assert "onAddSongCategoryChange()" in html and "onNewSongCategoryChange()" in html
    assert "/api/villancicos/next-number" in app
    # y la subcategoría viaja también al crear «en blanco»
    assert "subcategory: this.newSong.subcategory || undefined" in app


if __name__ == "__main__":
    failed = 0
    tests = [(k, v) for k, v in dict(globals()).items() if k.startswith("test_")]
    for name, fn in tests:
        try:
            fn()
            print(f"✓ {name}")
        except Exception as e:  # noqa: BLE001
            failed += 1
            print(f"✗ {name}: {e!r}")
    print(f"\n{len(tests) - failed}/{len(tests)} ok")
    sys.exit(1 if failed else 0)
