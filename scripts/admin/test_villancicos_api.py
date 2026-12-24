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
        assert "{x_mcm_subcategoria: clasicos}" in text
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


# ── 📕 Cantoral 2008: emparejar títulos y ✨ en lote ──────────────────────────
import song_reader as sr  # noqa: E402
import ai_review  # noqa: E402

ai_review.SETTINGS_PATH = Path(tempfile.mkdtemp()) / "settings.json"
sr.UPLOADS_DIR = Path(tempfile.mkdtemp()) / ".uploads"
FAKE_PDF = b"%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF"


def row(title, path, cat="navidad", also=None):
    return {"title": title, "path": path, "category_key": cat, "alsoIn": also or []}


def test_navidad_mientras_haya_no_es_mi_navidad():
    rows = [row("Mi Navidad", "N/03.mi_navidad.cho"), row("Ya es Navidad", "N/55.ya_es_navidad.cho")]
    # El fallo de antes: «Navidad (Mientras haya…)» y «Es Navidad» salían ya importadas.
    assert va.match_2008("Navidad (Mientras haya en la tierra un niño feliz)", rows) == (None, "")
    assert va.match_2008("Es Navidad", rows) == (None, "")
    assert va.match_2008("Mi Navidad", rows)[1] == "imported"
    # Parecidas de verdad (≥ 3 palabras) sí; en otra categoría, solo sugerida.
    rows.append(row("Ande la Marimorena", "N/14.ande.cho"))
    rows.append(row("Somos Hijas de la Iglesia", "A/07.somos.cho", cat="entrada"))
    assert va.match_2008("Ande, ande la Marimorena", rows)[0]["path"] == "N/14.ande.cho"
    assert va.match_2008("Somos Hijos de la Iglesia", rows)[1] == "elsewhere"


def test_las_de_una_pagina_se_reconocen_aunque_la_ia_cambie_el_titulo():
    # Ya importadas con {fuente: … (p. N)}: la IA imprimió otro título.
    p5 = [row("Blanca Navidad", "N/10.blanca.cho")]
    assert va.pair_page_songs(["Haya Paz", "Es Navidad", "Oh, Blanca Navidad"], p5) == {2: 0}
    # En la 7, «Navidad» es la de «Mientras haya…», no la de Jingle Bells.
    p7 = [row("Navidad", "N/13.navidad.cho")]
    titles = ["Veinticinco de Diciembre", "Navidad, Navidad (Jingle Bells)",
              "Navidad (Mientras haya en la tierra un niño feliz)"]
    assert va.pair_page_songs(titles, p7) == {2: 0}

def test_emparejar_lo_leido_con_lo_pedido():
    read = [{"title": "Los peces en el río", "text": "La Virgen se está peinando"},
            {"title": "Hacia Belén", "text": "Hacia Belén va una burra"}]
    assert va.pair_read_songs(["Hacia Belén", "Los Peces en el Río"], read) == {0: 1, 1: 0}
    # Por el primer verso entre paréntesis, aunque el título impreso sea otro.
    read = [{"title": "Navidad, navidad", "text": "{title: x}\n[G]Navidad, navidad, hoy es Navidad"},
            {"title": "Navidad", "text": "[Am]Mientras haya en la [E]tierra un niño feliz"}]
    assert va.pair_read_songs(["Navidad (Mientras haya en la tierra un niño feliz)"], read) == {0: 1}
    # Una pedida y una leída: es esa. Nada parecido: no se empareja.
    assert va.pair_read_songs(["Ilusión, Navidad"], [{"title": "Ilusion navidad", "text": ""}]) == {0: 0}
    assert va.pair_read_songs(["Niño Lindo", "Hacia Belén"], [{"title": "Otra cosa", "text": ""}]) == {}


class FakeStream:
    def __init__(self, resp):
        self._resp = resp

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get_final_message(self):
        return self._resp


class FakeClaude:
    """Lee «páginas» de mentira: cada llamada devuelve el siguiente payload."""

    def __init__(self, *payloads):
        self.calls, self._payloads = [], list(payloads)
        self.beta = SimpleNamespace(messages=SimpleNamespace(stream=self._stream))

    def _stream(self, **kw):
        self.calls.append(kw)
        payload = self._payloads.pop(0)
        return FakeStream(SimpleNamespace(stop_reason="end_turn", model="claude-test",
                                          content=[SimpleNamespace(type="text", text=json.dumps(payload))]))


def read_song(title, lines, capo=-1):
    return {"title": title, "artist": "", "key": "", "capo": capo, "category": "N", "doubts": [],
            "sections": [{"kind": "verse", "label": "", "lines": lines}]}


def test_lote_lee_cada_pagina_una_vez_y_crea_en_borrador():
    wanted = [{"page": 6, "title": "Hacia Belén", "n": 11, "sub": "clasicos"},
              {"page": 6, "title": "Los Peces en el Río", "n": 12, "sub": "clasicos"},
              {"page": 7, "title": "Navidad (Mientras haya en la tierra un niño feliz)", "n": 13, "sub": "actuales"},
              {"page": 9, "title": "Está Nevando", "n": 15, "sub": "actuales"}]
    fake = FakeClaude(
        {"songs": [read_song("Los peces en el río", ["[Lam]Una línea inventada del río"]),
                   read_song("Hacia Belén", ["[Do]Una línea inventada de [Sol]Belén"], capo=2)], "ignored": []},
        {"songs": [read_song("Navidad", ["[Lam]Mientras haya en la tierra un niño feliz"])],
         "ignored": ["Veinticinco de diciembre: no pedida"]},
        {"songs": [], "ignored": ["Está nevando: cortada"]},
    )
    seen = []
    with sandbox(navidad=(12,)) as (_, songs):   # el 12 ya lo tiene otra
        items = va.read_2008_batch(server, wanted, lambda n: FAKE_PDF, client=fake,
                                   on_update=lambda its: seen.append([i["status"] for i in its]))
        folder = songs / "N. Navidad"
        # Una petición por página (la 6 trae dos) y pidiendo solo las marcadas.
        assert len(fake.calls) == 3
        prompt = fake.calls[0]["messages"][0]["content"][-1]["text"]
        assert "Hacia Belén" in prompt and "Los Peces en el Río" in prompt and "SOLO" in prompt
        assert ["done", "done", "done", "error"] == [i["status"] for i in items]
        assert seen[0] == ["waiting"] * 4 and seen[1][:2] == ["reading", "reading"]
        belen = (folder / "11.hacia_belen.cho").read_text(encoding="utf-8")
        assert belen.startswith(server.TODO_COMMENT_LINE)          # borrador
        assert "{capo: 2}" in belen and "[C]Una línea inventada de [G]Belén" in belen
        assert "{x_mcm_subcategoria: clasicos}" in belen
        assert "Cantoral Villancicos Solidarios 2008 (p. 6)" in belen
        # El 12 estaba ocupado: va al final y lo dice.
        assert items[1]["filename"] == "19.los_peces_en_el_rio.cho"
        assert any("ocupado" in n or "ya lo tiene" in n for n in items[1]["notes"])
        assert (folder / "13.navidad.cho").exists() and items[2]["path"].endswith("13.navidad.cho")
        assert "no la ha encontrado" in items[3]["error"] and "cortada" in items[3]["error"]
        # Lo que necesita el 📄 Original del editor
        assert items[0]["text"] and items[0]["uploads"]


def test_lote_una_pagina_que_falla_no_para_las_demas():
    wanted = [{"page": 4, "title": "Ilusión, Navidad", "n": 7, "sub": "actuales"},
              {"page": 15, "title": "Niño Lindo", "n": 18, "sub": "clasicos"}]

    def page_pdf(n):
        if n == 4:
            raise ValueError("Falta el paquete «pypdf»")
        return FAKE_PDF

    fake = FakeClaude({"songs": [read_song("Niño lindo", ["[Lam]Una línea inventada"])], "ignored": []})
    with sandbox() as (_, songs):
        items = va.read_2008_batch(server, wanted, page_pdf, client=fake)
        assert items[0]["status"] == "error" and "pypdf" in items[0]["error"]
        assert items[1]["status"] == "done" and (songs / "N. Navidad" / "18.nino_lindo.cho").exists()


def test_lote_vale_para_otro_cantoral_escaneado():
    # Receta de docs/IMPORTAR_CANTORAL_ESCANEADO.md: otra categoría y otra fuente.
    fake = FakeClaude({"songs": [read_song("Canto inventado", ["[Re]Una línea inventada"])], "ignored": []})
    with sandbox() as (_, songs):
        items = va.read_2008_batch(server, [{"page": 3, "title": "Canto inventado", "n": 4, "sub": ""}],
                                   lambda n: FAKE_PDF, client=fake, category_key="ofertorio",
                                   source="Cantoral de Pascua 1999 (p. {page})", file_label="pascua-1999")
        assert items[0]["status"] == "done", items[0]
        text = (songs / "E. Ofertorio" / "04.canto_inventado.cho").read_text(encoding="utf-8")
        assert "Cantoral de Pascua 1999 (p. 3)" in text and text.startswith(server.TODO_COMMENT_LINE)
        bad = va.read_2008_batch(server, [{"page": 3, "title": "Canto inventado"}], lambda n: FAKE_PDF,
                                 client=FakeClaude({"songs": [read_song("Canto inventado", ["[Re]x"])],
                                                    "ignored": []}), category_key="no-existe")
        assert bad[0]["status"] == "error" and "no-existe" in bad[0]["error"]

def test_lote_por_la_api():
    calls = []
    saved = va.read_2008_batch, ai_review.is_configured
    try:
        ai_review.is_configured = lambda: True

        def fake_batch(srv, wanted, page_pdf, on_update=None, **kw):
            calls.append(wanted)
            items = [dict(w, status="done", error="", path="x", filename="x.cho") for w in wanted]
            on_update(items)
            return items
        va.read_2008_batch = fake_batch
        with sandbox() as (client, _):
            r = client.post("/api/villancicos/pdf/bulk", json={"songs": [
                {"page": 6, "title": "Hacia Belén"}, {"page": 6, "title": "Hacia Belén"},
                {"page": 7, "title": "Navidad (Mientras haya en la tierra un niño feliz)"}]})
            assert r.status_code == 200, r.get_json()
            import time
            for _ in range(50):
                job = client.get("/api/villancicos/pdf/bulk").get_json()["job"]
                if job["finished"]:
                    break
                time.sleep(0.02)
            assert job["finished"] and [i["status"] for i in job["items"]] == ["done", "done"]
            # Con su número y subcategoría del índice, sin repetir.
            assert calls[0][0] == {"page": 6, "title": "Hacia Belén", "n": 11, "sub": "clasicos"}
            assert calls[0][1]["n"] == 13
            bad = client.post("/api/villancicos/pdf/bulk", json={"songs": [{"page": 6, "title": "Inventada"}]})
            assert bad.status_code == 400
            assert client.post("/api/villancicos/pdf/bulk", json={"songs": []}).status_code == 400
            ai_review.is_configured = lambda: False
            assert client.post("/api/villancicos/pdf/bulk", json={"songs": [
                {"page": 6, "title": "Hacia Belén"}]}).status_code == 503
    finally:
        va.read_2008_batch, ai_review.is_configured = saved


def test_el_front_tiene_el_lote_del_2008():
    static = HERE / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    vill = (static / "villancicos.js").read_text(encoding="utf-8")
    app = (static / "app.js").read_text(encoding="utf-8")
    assert "villBulkStart()" in html and "villPdfToggle(pg, s)" in html and "villPdfMarkPending(true)" in html
    assert "/api/villancicos/pdf/bulk" in vill and "cantoral.original:" in vill
    # ✨ Leer con IA (una) pide solo la canción marcada
    assert "{ only: [song.title] }" in vill and "fd.append('only', t)" in app


# ─────────────────────────── 🎼 Packs: eventos, ediciones y orden ─────────────────────────── #

import packs as pk  # noqa: E402

EVENTOS = {"villancicos-solidarios": {
    "title": "Villancicos Solidarios", "choir": {"name": "Coro Consolación Castellón"},
    "editions": {"2025": {"place": "Edificio Hucha"}, "2026": {"date": "2026-12-19"}}}}


@contextmanager
def packs_sandbox(eventos=EVENTOS):
    """sandbox() con su propio packs/ (y su eventos.json) para no tocar el del repo."""
    with sandbox() as (client, songs):
        packs_dir = songs.parent / "packs"
        packs_dir.mkdir()
        if eventos is not None:
            (packs_dir / "eventos.json").write_text(json.dumps(eventos), encoding="utf-8")
        saved = pk.PACKS_DIR
        pk.PACKS_DIR = packs_dir
        try:
            yield client, packs_dir
        finally:
            pk.PACKS_DIR = saved


def put_pack(client, slug, **fields):
    return client.put(f"/api/packs/{slug}", json=dict({"title": slug, "items": []}, **fields))


def test_packs_la_lista_trae_el_catalogo_de_eventos_y_no_cuenta_eventos_json():
    with packs_sandbox() as (client, packs_dir):
        assert put_pack(client, "vs-1").status_code == 200
        j = client.get("/api/packs").get_json()
        assert j["events"] == EVENTOS_NORMAL and j["eventsError"] == ""
        assert [p["slug"] for p in j["packs"]] == ["vs-1"]              # eventos.json no es un pack
    with packs_sandbox(eventos=None) as (client, _):
        assert client.get("/api/packs").get_json()["events"] == {}
    with packs_sandbox(eventos={"vs": {"title": ""}}) as (client, _):      # roto: lo dice, no rompe
        j = client.get("/api/packs").get_json()
        assert j["events"] == {} and "eventos.json" in j["eventsError"]


EVENTOS_NORMAL = pk.normalize_events(EVENTOS)


def test_packs_guardar_con_evento_estructurado():
    with packs_sandbox() as (client, packs_dir):
        r = put_pack(client, "ensayo", eventId="villancicos-solidarios", eventTitle="Villancicos Solidarios",
                     year="2026", place="", order="3", start="9:00", event="texto a mano",
                     choir={"name": "Coro Consolación Castellón"})
        assert r.status_code == 200, r.get_json()
        saved = json.loads((packs_dir / "ensayo.json").read_text(encoding="utf-8"))
        assert saved["event"] == "Villancicos Solidarios 2026"           # compuesto, no lo escrito a mano
        assert (saved["year"], saved["order"], saved["start"]) == (2026, 3, "09:00")
        assert r.get_json()["pack"]["eventId"] == "villancicos-solidarios"
        # Los vacíos del formulario no ensucian el fichero
        r = put_pack(client, "suelto", eventId="", eventTitle="", year="", place="", order="", choir=None,
                     event="Un evento cualquiera")
        saved = json.loads((packs_dir / "suelto.json").read_text(encoding="utf-8"))
        assert saved["event"] == "Un evento cualquiera"
        assert not set(saved) & {"eventId", "eventTitle", "year", "place", "choir", "order", "start"}
        # Lo raro, a 400 con su motivo y sin escribir nada
        for bad in ({"year": 1850}, {"order": -2}, {"eventId": "Con Espacios"}, {"choir": {"id": "-N1"}}):
            r = put_pack(client, "malo", **bad)
            assert r.status_code == 400 and r.get_json()["error"], bad
        assert not (packs_dir / "malo.json").exists()


def test_packs_eventos_json_esta_protegido():
    with packs_sandbox() as (client, packs_dir):
        before = (packs_dir / "eventos.json").read_text(encoding="utf-8")
        assert put_pack(client, "eventos").status_code == 400
        assert client.delete("/api/packs/eventos").status_code == 400
        r = client.put("/api/packs/otro", json={"title": "Otro", "oldSlug": "eventos"})
        assert r.status_code == 400 and not (packs_dir / "otro.json").exists()
        assert (packs_dir / "eventos.json").read_text(encoding="utf-8") == before


def test_packs_nuevo_evento_y_nueva_edicion():
    with packs_sandbox(eventos=None) as (client, packs_dir):
        r = client.post("/api/pack-events", json={"title": "Villancicos Solidarios",
                                                  "choirName": "Coro Consolación Castellón"})
        assert r.status_code == 200, r.get_json()
        j = r.get_json()
        assert j["id"] == "villancicos-solidarios" and j["events"][j["id"]]["editions"] == {}
        assert j["event"]["choir"] == {"name": "Coro Consolación Castellón"}
        assert client.post("/api/pack-events", json={"title": "Villancicos Solidarios"}).status_code == 400
        assert client.post("/api/pack-events", json={"title": " "}).status_code == 400
        r = client.post(f"/api/pack-events/{j['id']}/editions", json={"year": 2026, "date": "2026-12-19"})
        assert r.status_code == 200 and r.get_json()["edition"] == {"date": "2026-12-19"}
        r = client.post(f"/api/pack-events/{j['id']}/editions", json={"year": "2025", "place": "Edificio Hucha"})
        assert list(r.get_json()["events"][j["id"]]["editions"]) == ["2025", "2026"]   # por año
        assert client.post(f"/api/pack-events/{j['id']}/editions", json={"year": 3000}).status_code == 400
        assert client.post("/api/pack-events/otro/editions", json={"year": 2026}).status_code == 404
        on_disk = json.loads((packs_dir / "eventos.json").read_text(encoding="utf-8"))
        assert on_disk == r.get_json()["events"]


def test_packs_nuevo_pack_en_una_edicion_trae_evento_ano_y_siguiente_orden():
    with packs_sandbox() as (client, _):
        url = "/api/pack-events/villancicos-solidarios/editions/2025/new-pack"
        assert client.get(url).get_json() == {
            "eventId": "villancicos-solidarios", "eventTitle": "Villancicos Solidarios", "year": 2025,
            "place": "Edificio Hucha", "choir": {"name": "Coro Consolación Castellón"}, "order": 1,
            "event": "Villancicos Solidarios 2025 · Edificio Hucha"}
        base = {k: v for k, v in client.get(url).get_json().items() if k != "order"}
        for slug, order in (("m1", 1), ("m2", 2), ("t1", 7)):
            assert put_pack(client, slug, **dict(base, order=order)).status_code == 200
        assert client.get(url).get_json()["order"] == 8
        assert client.get(url + "?exclude=t1").get_json()["order"] == 3    # editando t1: su sitio no cuenta
        d26 = client.get("/api/pack-events/villancicos-solidarios/editions/2026/new-pack").get_json()
        assert d26["order"] == 1 and d26["date"] == "2026-12-19" and "place" not in d26
        assert d26["event"] == "Villancicos Solidarios 2026"
        assert client.get("/api/pack-events/nada/editions/2026/new-pack").status_code == 404
        assert client.get("/api/pack-events/villancicos-solidarios/editions/1800/new-pack").status_code == 400


def test_el_front_de_packs_tiene_eventos_ediciones_y_orden():
    static = HERE / "static"
    html = (static / "index.html").read_text(encoding="utf-8")
    vill = (static / "villancicos.js").read_text(encoding="utf-8")
    # Selector de evento y de año (con «Nueva edición»), orden y vista previa del texto compuesto
    assert "villPackSetEvent($event.target.value)" in html and "villPackSetYear($event.target)" in html
    assert 'value="__new__"' in html and 'x-model.number="vill.pack.order"' in html
    assert "villEventPreview()" in html and "villNewEvent()" in html
    # Lista agrupada por evento y año, con «＋ pack» dentro de cada edición
    assert "villPackGroups()" in html and "villNewPackIn(g.id, y.year)" in html and "villYearOpen(y)" in html
    # Habla con la API de eventos y manda los campos nuevos al guardar
    for url in ("/api/pack-events'", "/editions/${year}/new-pack", "/editions`"):
        assert url in vill, url
    assert "eventId: p.eventId || undefined" in vill and "order: num(p.order)" in vill
    # El año en curso primero y abierto; el resto plegado
    assert "(b.current - a.current)" in vill and "y.current ||" in vill


def test_pack_desde_una_playlist_de_la_app():
    playlist = {"v": 3, "name": "Ensayo final", "items": [
        {"category": "", "filename": "07.cancion_7.cho"},
        {"category": "", "filename": "99.no_esta.cho"}]}
    asked = []
    saved = va.pk.fetch_cloud_playlist

    def fake(code, url, token=""):
        asked.append(code)
        return playlist if code == "0441" else None
    va.pk.fetch_cloud_playlist = fake
    try:
        with sandbox(navidad=(7,)) as (client, _songs):
            r = client.get("/api/packs/from-playlist/0441")
            assert r.status_code == 200, r.get_json()
            j = r.get_json()
            assert j["pack"]["title"] == "Ensayo final" and j["missing"] == ["99.no_esta.cho"]
            first = j["pack"]["items"][0]
            assert first["song"] == "navidad/cancion_7" and first["status"] == "ok"
            assert j["pack"]["items"][1]["status"] == "missing"
            assert client.get("/api/packs/from-playlist/1234").status_code == 404
            assert client.get("/api/packs/from-playlist/12").status_code == 400
    finally:
        va.pk.fetch_cloud_playlist = saved
    assert asked == ["0441", "1234"]          # «12» ni se pregunta
    html = (HERE / "static" / "index.html").read_text(encoding="utf-8")
    vill = (HERE / "static" / "villancicos.js").read_text(encoding="utf-8")
    assert "villPackFromPlaylist()" in html and "/api/packs/from-playlist/${code}" in vill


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
