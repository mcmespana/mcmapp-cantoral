#!/usr/bin/env python3
"""Tests de los números de Navidad: ✨ Añadir villancico (SIEMPRE al final),
«ponerle un número y ya» (/api/song/renumber), el 0 de las especiales y el aviso
de las que están en un número que es de otra.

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


# Índice del cantoral de 2008 de mentira: solo se sabe el título del 1.
INDEX_2008 = [{"title": "Dime Niño", "n": 1}, {"title": "Feliz Navidad", "n": 0}, {"title": "Sin número"}]


def word(*numbers):
    """Un Word de mentira: canciones con número (y una sin él)."""
    songs = [SimpleNamespace(number=n, title=f"Del Word {n}") for n in numbers]
    songs.append(SimpleNamespace(number=None, title="Sin número"))
    return lambda *a, **k: songs


@contextmanager
def sandbox(navidad=(), ofertorio=(), word_numbers=(), files=None):
    """`navidad`/`ofertorio`: números (crea «NN.cancion_NN.cho»); `files`:
    {«N. Navidad/00.himno.cho»: contenido} para nombres o cabeceras concretas."""
    repo = Path(tempfile.mkdtemp(prefix="cantoral-vill-api-"))
    songs = repo / "songs"
    for folder, nums in (("N. Navidad", navidad), ("E. Ofertorio", ofertorio)):
        (songs / folder).mkdir(parents=True)
        for n in nums:
            (songs / folder / f"{n:02d}.cancion_{n}.cho").write_text(CHO % f"Canción {n}", encoding="utf-8")
    for rel, text in (files or {}).items():
        (songs / rel).write_text(text, encoding="utf-8")
    (songs / "indice.json").write_text(json.dumps(INDICE, ensure_ascii=False), encoding="utf-8")
    saved = {k: getattr(server, k) for k in ("REPO_DIR", "SONGS_DIR", "BACKUP_DIR", "INDICE_JSON",
                                             "reserved_numbers_for")}
    saved_load, saved_index = va.vd.load_songs, va._index_2008
    server.REPO_DIR, server.SONGS_DIR = repo, songs
    server.BACKUP_DIR, server.INDICE_JSON = repo / "songs-backup-edits", songs / "indice.json"
    server.reserved_numbers_for = lambda letter: {}   # el Word del cantoral no pinta nada aquí
    va.vd.load_songs = word(*word_numbers)
    va._index_2008 = lambda: INDEX_2008
    try:
        yield server.app.test_client(), songs
    finally:
        va.vd.load_songs, va._index_2008 = saved_load, saved_index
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
        assert state[1]["state"] == "reserved" and state[1]["title"] == "«Dime Niño» (cantoral de 2008)"
        assert state[40]["state"] == "reserved" and state[40]["title"] == "«Del Word 40» (Word de villancicos)"
        assert state[30]["state"] == "free"


def test_selector_de_otras_categorias_no_cambia():
    with sandbox(ofertorio=(1, 2, 4)) as (client, _):
        data = client.get("/api/category/number-map?category=E").get_json()
        assert data["suggested"] == 3 and data["suggested_at_end"] is False


# ── «ponerle un número y ya» ───────────────────────────────────────────────────
def names(songs, folder="N. Navidad"):
    return sorted(p.name for p in (songs / folder).glob("*.cho"))


def renumber(client, rel, number, swap=None):
    body = {"path": f"songs/{rel}", "number": number}
    if swap is not None:
        body["swap"] = swap
    return client.post("/api/song/renumber", json=body)


def test_renumerar_a_un_numero_libre():
    with sandbox(navidad=(1, 19)) as (client, songs):
        r = renumber(client, "N. Navidad/01.cancion_1.cho", 70)
        assert r.status_code == 200 and r.get_json()["filename"] == "70.cancion_1.cho"
        assert names(songs) == ["19.cancion_19.cho", "70.cancion_1.cho"]
        # con copia de seguridad del original
        assert list((songs.parent / "songs-backup-edits").rglob("01.cancion_1.cho"))


def test_renumerar_a_uno_ocupado_pregunta_y_luego_intercambia():
    with sandbox(navidad=(19, 20)) as (client, songs):
        r = renumber(client, "N. Navidad/19.cancion_19.cho", 20)
        assert r.status_code == 409
        j = r.get_json()
        assert j["occupied"]["title"] == "Canción 20" and j["occupied"]["number"] == 20
        assert names(songs) == ["19.cancion_19.cho", "20.cancion_20.cho"]   # no se ha tocado nada
        r = renumber(client, "N. Navidad/19.cancion_19.cho", 20, swap=True)
        assert r.get_json()["swapped"]["filename"] == "19.cancion_20.cho"
        assert names(songs) == ["19.cancion_20.cho", "20.cancion_19.cho"]


def test_el_cero_es_de_las_especiales_y_lo_comparten():
    files = {"N. Navidad/00.feliz_navidad.cho": CHO % "Feliz Navidad",
             "N. Navidad/67.himno_villancicos_solidarios.cho": CHO % "Himno Villancicos Solidarios"}
    with sandbox(files=files) as (client, songs):
        r = renumber(client, "N. Navidad/67.himno_villancicos_solidarios.cho", 0)
        assert r.status_code == 200 and r.get_json()["swapped"] is None
        assert names(songs) == ["00.feliz_navidad.cho", "00.himno_villancicos_solidarios.cho"]
        ov = client.get("/api/villancicos/overview").get_json()
        assert sorted(s["number"] for s in ov["songs"]) == [0, 0]
        assert all(not s["misplaced"] for s in ov["songs"])
        # y no cuentan para el final
        assert ov["nextNumber"] == 19


def test_al_final_con_end():
    with sandbox(navidad=(1, 19, 68), word_numbers=(19,)) as (client, _):
        r = renumber(client, "N. Navidad/01.cancion_1.cho", "end")
        assert r.get_json()["filename"] == "69.cancion_1.cho"
    with sandbox(ofertorio=(1, 2, 4)) as (client, _):   # en otra categoría: tras el mayor
        r = renumber(client, "E. Ofertorio/01.cancion_1.cho", "end")
        assert r.get_json()["filename"] == "05.cancion_1.cho"


def test_renumerar_conserva_el_nombre_con_espacio():
    files = {"N. Navidad/01. Somos Consolacion.cho": CHO % "Somos Consolación"}
    with sandbox(files=files) as (client, _):
        r = renumber(client, "N. Navidad/01. Somos Consolacion.cho", 70)
        assert r.get_json()["filename"] == "70. Somos Consolacion.cho"


def test_renumerar_rechaza_numeros_raros_y_rutas_de_fuera():
    with sandbox(navidad=(19,)) as (client, _):
        for bad in (-1, 1000, "x", None, True):
            assert renumber(client, "N. Navidad/19.cancion_19.cho", bad).status_code == 400, bad
        r = client.post("/api/song/renumber", json={"path": "../etc/passwd", "number": 3})
        assert r.status_code == 400
        assert renumber(client, "N. Navidad/99.no_existe.cho", 3).status_code == 404
        assert renumber(client, "N. Navidad/19.cancion_19.cho", 19).get_json()["unchanged"] is True


# ── el aviso: canciones en un número que es de otra ────────────────────────────
def test_aviso_de_numero_apalabrado():
    files = {
        # creada con el código viejo, que cogía el primer hueco: el 1 es de «Dime Niño» (2008)
        "N. Navidad/01.dios_anduvo_en_panales.cho": CHO % "Dios anduvo en pañales",
        # del Word, en su número: bien
        "N. Navidad/19.del_word_19.cho": "{title: Del Word 19}\n{fuente: Cantoral Villancicos Solidarios"
                                         " · Canciones nuevas (nº 19)}\n",
        # del 2008, en su número: bien
        "N. Navidad/05.campana.cho": "{title: Campana sobre campana}\n"
                                     "{fuente: Cantoral Villancicos Solidarios 2008 (p. 3)}\n",
        # en un número del Word que no es el suyo
        "N. Navidad/40.otra.cho": CHO % "Otra",
        # el 0 y los de después del Word: bien
        "N. Navidad/00.feliz_navidad.cho": CHO % "Feliz Navidad",
        "N. Navidad/70.nueva.cho": CHO % "Nueva",
    }
    with sandbox(files=files, word_numbers=(19, 40)) as (client, _):
        ov = client.get("/api/villancicos/overview").get_json()
        wrong = {s["title"]: s["misplaced"] for s in ov["songs"] if s["misplaced"]}
        assert wrong == {"Dios anduvo en pañales": "«Dime Niño» (cantoral de 2008)",
                         "Otra": "«Del Word 40» (Word de villancicos)"}
        # ⤓ al final: se arregla
        r = renumber(client, "N. Navidad/01.dios_anduvo_en_panales.cho", "end")
        assert r.get_json()["filename"] == "71.dios_anduvo_en_panales.cho"
        ov = client.get("/api/villancicos/overview").get_json()
        assert [s["title"] for s in ov["songs"] if s["misplaced"]] == ["Otra"]


# ── 🔀 Reordenar con el 0 y con números repetidos ──────────────────────────────
def test_slots_traen_el_cero_y_los_repetidos():
    files = {"N. Navidad/00.feliz_navidad.cho": CHO % "Feliz Navidad",
             "N. Navidad/00.himno.cho": CHO % "Himno",
             "N. Navidad/19.a.cho": CHO % "A",
             "N. Navidad/19.b.cho": CHO % "B"}
    with sandbox(files=files) as (client, _):
        j = client.get("/api/category/slots?category=N").get_json()
        assert j["zero"] == ["00.feliz_navidad.cho", "00.himno.cho"]
        with_file = [s for s in j["slots"] if s["filename"]]
        assert [s["filename"] for s in with_file] == ["19.a.cho", "19.b.cho"]
        assert with_file[1]["dup"] == 19 and with_file[1]["number"] is None


def test_reordenar_navidad_ya_no_falla_por_el_cero():
    files = {"N. Navidad/00.feliz_navidad.cho": CHO % "Feliz Navidad"}
    with sandbox(navidad=(19, 20), files=files) as (client, songs):
        # lo que manda el admin de antes / la app: sin `zero` → la del 0 se queda
        r = client.post("/api/reorder", json={"category": "N",
                                              "order": ["20.cancion_20.cho", "19.cancion_19.cho"]})
        assert r.status_code == 200, r.get_json()
        assert names(songs) == ["00.feliz_navidad.cho", "01.cancion_20.cho", "02.cancion_19.cho"]


def test_reordenar_con_zero_explicito():
    files = {"N. Navidad/00.feliz_navidad.cho": CHO % "Feliz Navidad",
             "N. Navidad/67.himno.cho": CHO % "Himno"}
    with sandbox(navidad=(19,), files=files) as (client, songs):
        order = [None] * 18 + ["19.cancion_19.cho"]
        r = client.post("/api/reorder", json={"category": "N", "order": order,
                                              "zero": ["00.feliz_navidad.cho", "67.himno.cho"]})
        assert r.status_code == 200, r.get_json()
        assert names(songs) == ["00.feliz_navidad.cho", "00.himno.cho", "19.cancion_19.cho"]
        # y una que deja el 0 tiene que estar en order: si no, «faltan archivos»
        r = client.post("/api/reorder", json={"category": "N", "order": order,
                                              "zero": ["00.feliz_navidad.cho"]})
        assert r.status_code == 400 and "Faltan" in r.get_json()["error"]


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
    # Nº editable en 🎄, aviso con ⤓ al final, y 🔀 Reordenar con número y el 0
    assert "villRenumber(row.s, $event.target.value, $event.target)" in html
    assert "villMisplacedToEnd()" in html and "/api/song/renumber" in vill
    assert "reorderSetNumber(idx" in html and "reorderZeroSetNumber(zi" in html
    assert "zero: this.reorderZero.map(s => s.filename)" in app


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
