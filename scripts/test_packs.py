#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de los packs de canciones (scripts/packs.py).

    python scripts/test_packs.py      (o con pytest)
"""
import contextlib
import json
import shutil
import sys
import tempfile
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))

import packs as pk  # noqa: E402

ROWS = [
    {"filename": "19.hoy_ha_nacido.cho", "title": "Hoy ha Nacido", "category_key": "navidad",
     "path": "songs/N. Navidad/19.hoy_ha_nacido.cho", "key": "D", "capo": 0, "duration": "2:50"},
    {"filename": "34.hecho_con_tus_suenos_14.cho", "title": "Hecho con tus sueños’14",
     "category_key": "navidad", "path": "songs/N. Navidad/34.hecho_con_tus_suenos_14.cho", "key": "C"},
    {"filename": "06.hallelujah.cho", "title": "Hallelujah", "category_key": "aleluya",
     "path": "songs/D. Aleluya/06.hallelujah.cho", "key": "G"},
    {"filename": "01. Somos Consolacion.cho", "title": "Somos Consolación", "category_key": "himnos",
     "path": "songs/K. Himnos/01. Somos Consolacion.cho", "key": "C",
     "alsoIn": [{"category": "navidad", "subcategory": "otras"}]},
]
INDEX = pk.SongIndex(ROWS)


def test_song_slug_sin_numero():
    assert pk.song_slug("19.hoy_ha_nacido.cho") == "hoy_ha_nacido"
    assert pk.song_slug("01. Somos Consolacion.cho") == "somos_consolacion"
    assert pk.song_slug("05.Niño Lindo.cho") == "nino_lindo"


def test_normalize():
    p = pk.normalize({"title": "  Mañana 1 ", "targetMinutes": "45", "date": "2025-12-20",
                      "items": [{"song": "navidad/hoy_ha_nacido", "title": "Hoy ha nacido",
                                 "capo": "3", "duration": "3'10"},
                                {"type": "break", "title": "", "minutes": "5"},
                                {"song": None, "title": ""}]})
    assert p["title"] == "Mañana 1" and p["targetMinutes"] == 45
    assert p["items"][0] == {"song": "navidad/hoy_ha_nacido", "title": "Hoy ha nacido",
                             "capo": 3, "duration": "3:10"}
    assert p["items"][1] == {"type": "break", "title": "Pausa", "minutes": 5}
    assert len(p["items"]) == 2          # el vacío fuera
    for bad in ({"title": ""}, {"title": "x", "date": "20/12/2025"},
                {"title": "x", "items": [{"song": "../../etc/passwd"}]}):
        try:
            pk.normalize(bad)
        except ValueError:
            continue
        raise AssertionError(bad)


def test_resolver_y_tiempos():
    rp = pk.resolve({"title": "x", "targetMinutes": 60, "items": [
        {"song": "navidad/hoy_ha_nacido", "title": "Hoy ha nacido"},
        {"type": "break", "title": "Pausa", "minutes": 2},
        {"song": None, "title": "Hecho con tus sueños 2014"},      # parecido, en Navidad
        {"song": None, "title": "Canción que no existe"},
    ]}, INDEX)
    it = rp["items"]
    assert it[0]["status"] == "ok" and it[0]["seconds"] == 170 and it[0]["start"] == 0
    assert it[1]["start"] == 170 and it[1]["seconds"] == 120
    assert it[2]["status"] == "by_title" and it[2]["start"] == 290
    assert it[3]["status"] == "missing"
    assert rp["totalSeconds"] == 170 + 120 + pk.DEFAULT_SECONDS * 2 and rp["estimated"]


def test_por_titulo_solo_navidad():
    # «Hallelujah» existe en Aleluya, pero la del pack es la navideña: se
    # sugiere, no se enlaza sola.
    rp = pk.resolve({"title": "x", "items": [{"song": None, "title": "Hallelujah"}]}, INDEX)
    assert rp["items"][0]["status"] == "missing"
    assert rp["items"][0]["suggestion"]["category_key"] == "aleluya"
    assert pk.relink({"title": "x", "items": [{"song": None, "title": "Hallelujah"}]},
                     INDEX)["items"][0]["song"] is None
    # La de Himnos traída a Navidad ({tambien_en: navidad}) sí.
    assert pk.relink({"title": "x", "items": [{"song": None, "title": "Somos Consolación"}]},
                     INDEX)["items"][0]["song"] == "himnos/somos_consolacion"


def test_movida_de_categoria():
    row, status = INDEX.find("navidad/somos_consolacion")
    assert status == "moved" and row["ref"] == "himnos/somos_consolacion"


def test_duracion_por_defecto_del_pack():
    rp = pk.resolve({"title": "x", "defaultDuration": "2:00",
                     "items": [{"song": None, "title": "Nada"}]}, INDEX)
    assert rp["totalSeconds"] == 120


def test_exportar():
    rp = pk.resolve({"title": "Mañana 1", "event": "Villancicos 2025", "date": "2025-12-20",
                     "targetMinutes": 60, "items": [
                         {"song": "navidad/hoy_ha_nacido", "title": "Hoy ha Nacido", "key": "D",
                          "capo": 3, "notes": "🎻"},
                         {"type": "break", "title": "Hucha", "minutes": 3}]}, INDEX)
    txt = pk.export_text(rp)
    assert txt.startswith("🎄 *Mañana 1* — Villancicos 2025 (20/12)")
    assert "1. Hoy ha Nacido — D C/3 · 🎻" in txt and "⏸ Hucha (3′)" in txt
    md = pk.export_markdown(rp)
    assert "| 1 | 0′ | Hoy ha Nacido | D C/3 | 🎻 |  |" in md


def test_publicar_formato_de_la_app():
    """Lo que lee MCM Cantoral (services/repertorios/model.ts → parsePacks):
    canción con category + filename; lo que no está, como aviso (pausa 0)."""
    pack = {"title": "Mañana 1", "event": "VS 2026", "targetMinutes": 60, "items": [
        {"song": "navidad/hoy_ha_nacido", "title": "Hoy ha Nacido", "key": "D", "capo": 3, "notes": "🎻"},
        {"type": "break", "title": "Hucha", "minutes": 3},
        {"song": None, "title": "Dime Niño"},
        {"song": None, "title": "Hallelujah"},          # solo en Aleluya: no vale
    ]}
    out, missing = pk.publishable(pack, INDEX)
    assert out["items"][0] == {"category": "navidad", "filename": "19.hoy_ha_nacido.cho",
                               "title": "Hoy ha Nacido", "key": "D", "notes": "🎻", "capo": 3,
                               "duration": "2:50"}
    assert out["items"][1] == {"type": "break", "title": "Hucha", "minutes": 3}
    assert out["items"][2]["type"] == "break" and "Dime Niño" in out["items"][2]["title"]
    assert out["items"][2]["minutes"] == 0
    assert missing == ["Dime Niño", "Hallelujah"]
    assert out["totalSeconds"] == 170 + 180 and out["title"] == "Mañana 1"


def test_parse_tone():
    assert pk.parse_tone("lam C/1") == {"key": "Am", "capo": 1}
    assert pk.parse_tone("Do C/7 = SOL") == {"key": "C", "capo": 7, "notes": "= SOL"}
    assert pk.parse_tone("RE  C/") == {"key": "D"}
    assert pk.parse_tone("LA-RE C/4") == {"notes": "LA-RE C/4"}
    assert pk.parse_tone("") == {}


def test_listado_hucha():
    path = SCRIPTS / "villancicos" / "Listado canciones Edificio Hucha 2025.docx"
    if not path.exists():
        print("    (sin el listado: se salta)")
        return
    found = {p["title"]: p for p in pk.packs_from_listado(path)}
    for name in ("Repertorio", "Mañana 1", "Mañana 2", "Tarde 1", "Tarde 2", "Tarde 3", "Tarde 4"):
        assert name in found, name
    m1 = found["Mañana 1"]["items"]
    assert len(m1) == 24 and m1[0]["title"] == "Himno Edificio Hucha"
    assert m1[2] == {"song": None, "title": "Dime Niño", "key": "C", "capo": 7,
                     "notes": "= SOL", "page": "A1"}
    assert found["Tarde 4"]["notes"] == "Extra, secundario"
    rep = found["Repertorio"]
    assert rep["listado"] is True
    nums = [it.get("n") for it in rep["items"]]
    assert nums[:3] == [0, 0, 1] and nums == sorted(nums)          # por columnas, no fila a fila
    assert [it["title"] for it in rep["items"] if it.get("off")][:3] == \
        ["Mi Mundo ideal", "Madre Tierra", "Empezar de Nuevo"]       # las grises


def test_listado_2026_desactivadas():
    path = SCRIPTS / "villancicos" / "Listado canciones Edificio Hucha 2026.docx"
    if not path.exists():
        print("    (sin el listado de 2026: se salta)")
        return
    rep = [p for p in pk.packs_from_listado(path) if p.get("listado")][0]
    assert [(it["n"], it["title"]) for it in rep["items"] if it.get("off")] == [
        (43, "Empezar de Nuevo"), (46, "Sigue tu Estrella"), (47, "Cascada"), (56, "Hoy en Belén"), (63, "Suerte")]


def test_listado_y_desactivadas_se_guardan_y_no_se_publican():
    p = pk.normalize({"title": "Repertorio", "listado": True, "items": [
        {"song": "navidad/hoy_ha_nacido", "title": "Hoy ha Nacido", "n": "19"},
        {"song": None, "title": "Cascada", "n": 47, "off": True},
        {"song": None, "title": "x", "off": "sí", "n": True}]})
    assert p["listado"] is True
    assert p["items"][0]["n"] == 19 and "off" not in p["items"][0]
    assert p["items"][1] == {"song": None, "title": "Cascada", "n": 47, "off": True}
    assert "off" not in p["items"][2] and "n" not in p["items"][2]     # solo True / enteros
    assert "listado" not in pk.normalize({"title": "x", "listado": "sí"})
    out, missing = pk.publishable(p, INDEX)
    assert [it["title"] for it in out["items"]] == ["Hoy ha Nacido", "🎵 x (aún no está en la app)"]
    assert missing == ["x"]                                         # Cascada (desactivada) ni se avisa


# ─────────────────────────── Eventos (Evento → Edición → Repertorios) ─────────────────────────── #

EVENTOS = {"villancicos-solidarios": {
    "title": "Villancicos Solidarios", "choir": {"name": "Coro Consolación Castellón"},
    "editions": {"2025": {"place": "Edificio Hucha"}, "2026": {"date": "2026-12-19"}}}}


@contextlib.contextmanager
def carpeta_packs(eventos=EVENTOS):
    """Un packs/ de mentira (con su eventos.json si se da) en vez del del repo."""
    tmp = Path(tempfile.mkdtemp(prefix="packs-test-"))
    saved = pk.PACKS_DIR
    pk.PACKS_DIR = tmp
    try:
        if eventos is not None:
            (tmp / "eventos.json").write_text(json.dumps(eventos), encoding="utf-8")
        yield tmp
    finally:
        pk.PACKS_DIR = saved
        shutil.rmtree(tmp, ignore_errors=True)


def raises(fn, *a, **k):
    try:
        fn(*a, **k)
    except ValueError as e:
        return str(e)
    raise AssertionError(f"debía fallar: {a} {k}")


def test_normalizar_campos_del_evento():
    p = pk.normalize({"title": "Mañana 1", "eventId": "villancicos-solidarios",
                      "eventTitle": " Villancicos  Solidarios ", "year": "2025", "place": "Edificio Hucha",
                      "choir": {"name": " Coro Consolación Castellón ", "id": " "}, "order": "1"})
    assert p["eventId"] == "villancicos-solidarios" and p["eventTitle"] == "Villancicos Solidarios"
    assert p["year"] == 2025 and p["place"] == "Edificio Hucha" and p["order"] == 1
    assert p["choir"] == {"name": "Coro Consolación Castellón"}          # sin id vacío
    assert pk.normalize({"title": "x", "choir": {"id": "-Nabc", "name": "Coro"}})["choir"] == \
        {"id": "-Nabc", "name": "Coro"}
    assert pk.normalize({"title": "x", "order": 0})["order"] == 0       # el 0 vale
    # Vacíos del formulario del admin = como si no estuvieran
    q = pk.normalize({"title": "x", "eventId": "", "eventTitle": "", "year": "", "place": "",
                      "choir": None, "order": "", "start": ""})
    assert q == {"title": "x", "targetMinutes": 60, "items": []}


def test_normalizar_rechaza_lo_raro():
    for bad in ({"eventId": "Villancicos Solidarios"}, {"eventId": "vs_2026"}, {"eventId": "-vs"},
                {"year": 1999}, {"year": 2101}, {"year": "dos mil"}, {"year": 2026.5}, {"year": True},
                {"order": -1}, {"order": "primero"}, {"order": 1.5},
                {"choir": {"id": "-N1"}}, {"choir": "Coro Consolación"},
                {"start": "9h"}, {"start": "25:00"}, {"start": "10:75"}):
        raises(pk.normalize, dict(bad, title="x"))
    # El año de un evento viejo, tal cual está en el JSON, sigue valiendo.
    assert pk.normalize({"title": "x", "year": 2026.0})["year"] == 2026


def test_event_se_compone_solo():
    p = pk.normalize({"title": "x", "event": "Lo que se escribió a mano",
                      "eventTitle": "Villancicos Solidarios", "year": 2026})
    assert p["event"] == "Villancicos Solidarios 2026"                   # manda la estructura
    p = pk.normalize({"title": "x", "eventTitle": "Villancicos Solidarios", "year": 2025,
                      "place": "Edificio Hucha"})
    assert p["event"] == "Villancicos Solidarios 2025 · Edificio Hucha"
    # Sin título o sin año no se compone: el texto libre sigue como estaba
    assert pk.normalize({"title": "x", "event": "Ensayo 1", "year": 2026})["event"] == "Ensayo 1"
    assert pk.normalize({"title": "x", "event": "Ensayo 1", "eventTitle": "VS"})["event"] == "Ensayo 1"
    assert "event" not in pk.normalize({"title": "x", "year": 2026, "place": "Hucha"})
    assert pk.compose_event("VS", 2026) == "VS 2026" and pk.compose_event("", 2026) == ""
    # Idempotente: lo que sale de normalize vuelve a entrar igual
    assert pk.normalize(p) == p


def test_hora_de_inicio():
    assert pk.normalize({"title": "x", "start": "9:30"})["start"] == "09:30"
    assert pk.normalize({"title": "x", "start": "17:05"})["start"] == "17:05"


def test_ensayo_solo_si_se_marca_y_no_se_publica():
    assert "rehearsal" not in pk.normalize({"title": "Ensayo 1"})        # se deduce del título en el admin
    assert pk.normalize({"title": "Ensayo 1", "rehearsal": False})["rehearsal"] is False
    assert pk.normalize({"title": "Tarde 1", "rehearsal": True})["rehearsal"] is True
    assert "rehearsal" not in pk.normalize({"title": "x", "rehearsal": "sí"})   # solo booleanos
    out, _ = pk.publishable(pk.normalize({"title": "x", "rehearsal": True, "items": []}), INDEX)
    assert "rehearsal" not in out                                         # es del admin, no de la app


def test_los_campos_nuevos_no_cambian_un_pack_viejo():
    viejo = {"title": "Mañana 1", "event": "Villancicos Solidarios 2025 · Edificio Hucha",
             "targetMinutes": 60, "items": []}
    assert pk.normalize(viejo) == viejo
    out, _ = pk.publishable(viejo, INDEX)
    assert out == {"title": "Mañana 1", "event": "Villancicos Solidarios 2025 · Edificio Hucha",
                   "targetMinutes": 60, "items": [], "totalSeconds": 0}


def test_publicar_con_los_campos_del_evento():
    pack = pk.normalize({"title": "Ensayo 1", "eventId": "villancicos-solidarios",
                         "eventTitle": "Villancicos Solidarios", "year": 2026, "place": "Hucha",
                         "choir": {"id": "-Nxyz", "name": "Coro Consolación Castellón"}, "order": 0,
                         "date": "2026-12-08", "start": "18:30", "targetMinutes": 120,
                         "items": [{"song": "navidad/hoy_ha_nacido", "title": "Hoy ha Nacido"}]})
    out, missing = pk.publishable(pack, INDEX)
    assert missing == []
    for k, v in (("eventId", "villancicos-solidarios"), ("eventTitle", "Villancicos Solidarios"),
                 ("year", 2026), ("place", "Hucha"), ("order", 0), ("start", "18:30"),
                 ("choir", {"id": "-Nxyz", "name": "Coro Consolación Castellón"}),
                 ("event", "Villancicos Solidarios 2026 · Hucha"), ("date", "2026-12-08")):
        assert out[k] == v, k
    json.dumps(out)                                                       # y es JSON de verdad
    # `event` compuesto si el pack llega sin él (p. ej. un dict a medio hacer)
    out, _ = pk.publishable({"title": "x", "eventTitle": "Villancicos Solidarios", "year": 2026,
                             "items": []}, INDEX)
    assert out["event"] == "Villancicos Solidarios 2026"
    # …pero no se pisa el que ya trae
    out, _ = pk.publishable({"title": "x", "event": "Mío", "eventTitle": "VS", "year": 2026, "items": []}, INDEX)
    assert out["event"] == "Mío"


def test_eventos_json_no_es_un_pack():
    with carpeta_packs() as tmp:
        pk.save("vs-2026-ensayo-1", {"title": "Ensayo 1"})
        assert pk.list_slugs() == ["vs-2026-ensayo-1"]
        data, _ = pk.publish_payload(INDEX)
        assert list(data) == ["vs-2026-ensayo-1"]                          # no sube el catálogo
        for fn in (lambda: pk.save("eventos", {"title": "x"}), lambda: pk.delete("eventos"),
                   lambda: pk.load("eventos")):
            assert "reservado" in raises(fn)
        assert json.loads((tmp / "eventos.json").read_text(encoding="utf-8")) == EVENTOS   # intacto


def test_catalogo_de_eventos():
    with carpeta_packs(eventos=None):
        assert pk.load_events() == {}
        eid, ev = pk.add_event("Villancicos Solidarios", "Coro Consolación Castellón")
        assert eid == "villancicos-solidarios" and ev["choir"] == {"name": "Coro Consolación Castellón"}
        assert "Ya hay" in raises(pk.add_event, "Villancicos Solidarios")
        pk.add_edition(eid, 2026, date="2026-12-19")
        pk.add_edition(eid, "2025", place="Edificio Hucha")
        pk.add_edition(eid, 2026, place="Plaza Mayor")                     # completa, no borra la fecha
        ed = pk.load_events()[eid]["editions"]
        assert list(ed) == ["2025", "2026"] and ed["2026"] == {"place": "Plaza Mayor", "date": "2026-12-19"}
        assert "No existe" in raises(pk.add_edition, "otro", 2026)
        raises(pk.add_edition, eid, 1900)
        raises(pk.add_edition, eid, 2026, date="19/12/2026")
        assert pk.add_event("Gala Solidaria")[0] == "gala-solidaria"       # sin coro vale
        assert "choir" not in pk.load_events()["gala-solidaria"]
    # Un catálogo mal escrito no se traga calladamente
    assert pk.normalize_events({"p": {"title": "Pascua", "color": "#5B4BD6", "category": "pascua"}})["p"].items() >= {"title": "Pascua", "color": "#5b4bd6", "category": "pascua"}.items()
    assert "color" not in pk.normalize_events({"p": {"title": "Pascua", "color": "red;}"}})["p"]
    raises(pk.normalize_events, {"vs": {"title": ""}})
    raises(pk.normalize_events, {"VS 1": {"title": "x"}})
    raises(pk.normalize_events, {"vs": {"title": "x", "editions": {"mil": {}}}})


def test_nuevo_pack_hereda_de_su_edicion_y_toma_el_siguiente_orden():
    with carpeta_packs():
        d = pk.event_defaults("villancicos-solidarios", 2025)
        assert d == {"eventId": "villancicos-solidarios", "eventTitle": "Villancicos Solidarios",
                     "choir": {"name": "Coro Consolación Castellón"}, "year": 2025,
                     "place": "Edificio Hucha", "event": "Villancicos Solidarios 2025 · Edificio Hucha"}
        assert pk.event_defaults("villancicos-solidarios", 2026)["date"] == "2026-12-19"
        assert pk.next_order("villancicos-solidarios", 2026) == 1
        pk.save("a", dict(d, title="A", year=2026, order=1))
        pk.save("b", dict(d, title="B", year=2026, order=4))
        pk.save("c", dict(d, title="C", order=9))                          # otra edición: no cuenta
        pk.save("d", {"title": "D"})                                       # sin evento: tampoco
        assert pk.next_order("villancicos-solidarios", 2026) == 5
        assert pk.next_order("villancicos-solidarios", 2026, exclude="b") == 2
        assert "No existe" in raises(pk.event_defaults, "nada")


def test_importar_listado_con_evento_y_ano():
    path = SCRIPTS / "villancicos" / "Listado canciones Edificio Hucha 2025.docx"
    if not path.exists():
        print("    (sin el listado: se salta)")
        return
    with carpeta_packs():
        saved = pk.repo_rows
        pk.repo_rows = lambda *a, **k: []
        try:
            assert pk.main(["importar-listado", str(path), "--evento-id", "villancicos-solidarios",
                            "--año", "2025", "--prefijo", "hucha-2025"]) == 0
        finally:
            pk.repo_rows = saved
        got = {s: pk.load(s) for s in pk.list_slugs()}
        m1 = got["hucha-2025-manana-1"]
        assert m1["eventId"] == "villancicos-solidarios" and m1["year"] == 2025
        assert m1["eventTitle"] == "Villancicos Solidarios" and m1["place"] == "Edificio Hucha"
        assert m1["choir"] == {"name": "Coro Consolación Castellón"}
        assert m1["event"] == "Villancicos Solidarios 2025 · Edificio Hucha"
        # `order` = el del Word, y el listado general (Repertorio) al final
        orden = [s for s, _ in sorted(got.items(), key=lambda kv: kv[1]["order"])]
        assert orden[:3] == ["hucha-2025-manana-1", "hucha-2025-manana-2", "hucha-2025-tarde-1"]
        assert orden[-1] == "hucha-2025-repertorio"
        assert sorted(p["order"] for p in got.values()) == list(range(1, len(got) + 1))
        # Sin --año, o con un evento que no existe: no hace nada
        assert pk.main(["importar-listado", str(path), "--evento-id", "villancicos-solidarios",
                        "--prefijo", "otro"]) == 2
        assert pk.main(["importar-listado", str(path), "--evento-id", "nada", "--año", "2026",
                        "--prefijo", "otro"]) == 2
        assert len(pk.list_slugs()) == len(got)


# ─────────── 📥 Desde una playlist de la app ─────────── #

PLAYLIST_V3 = {"v": 3, "name": "Ensayo final", "createdAt": 1, "songs": [], "items": [
    {"category": "", "filename": "19.hoy_ha_nacido.cho"},
    {"type": "break", "title": "Agua", "minutes": 5},
    {"category": "navidad", "filename": "34.hecho_con_tus_suenos_14.cho", "key": "D", "capo": 2,
     "notes": "🎺"},
    {"category": "", "filename": "99.no_esta.cho"},
]}


def test_transponer_tono():
    assert pk.transpose_key("G", 2) == "A"
    assert pk.transpose_key("Am", -2) == "Gm"
    assert pk.transpose_key("C", 3) == "Eb"           # bemol si el tono se escribe así
    assert pk.transpose_key("E", 2) == "F#"
    assert pk.transpose_key("Bb", 1) == "B"
    assert pk.transpose_key("raro", 2) == "raro" and pk.transpose_key("G", 0) == "G"


def test_items_desde_playlist_v3_y_v2():
    items, missing = pk.items_from_playlist(PLAYLIST_V3, INDEX)
    assert items == [
        {"song": "navidad/hoy_ha_nacido", "title": "Hoy ha Nacido"},
        {"type": "break", "title": "Agua", "minutes": 5},
        {"song": "navidad/hecho_con_tus_suenos_14", "title": "Hecho con tus sueños’14",
         "key": "D", "capo": 2, "notes": "🎺"},
        {"title": "no esta"},
    ]
    assert missing == ["99.no_esta.cho"]
    # MCM App (v2): solo `songs`, en su `order`, con `transpose` → tono del día
    v2 = {"v": 2, "songs": [{"filename": "34.hecho_con_tus_suenos_14.cho", "order": 1, "transpose": 2},
                            {"filename": "19.hoy_ha_nacido.cho", "order": 0, "transpose": 0}]}
    items, missing = pk.items_from_playlist(v2, INDEX)
    assert [i["song"] for i in items] == ["navidad/hoy_ha_nacido", "navidad/hecho_con_tus_suenos_14"]
    assert "key" not in items[0] and items[1]["key"] == "D" and missing == []


def test_pack_desde_playlist_en_su_edicion():
    with carpeta_packs():
        pk.save("ya", dict(pk.event_defaults("villancicos-solidarios", 2026), title="Ya", order=3))
        pack, missing = pk.pack_from_playlist("0441", PLAYLIST_V3, INDEX, "villancicos-solidarios", 2026)
        assert pack["title"] == "Ensayo final" and pack["order"] == 4
        assert pack["eventId"] == "villancicos-solidarios" and pack["year"] == 2026
        assert "date" not in pack                     # la fecha del evento no es la del ensayo
        assert "0441" in pack["notes"] and len(pack["items"]) == 4 and missing == ["99.no_esta.cho"]
        pk.normalize(pack)                            # se puede guardar tal cual
        assert "4 cifras" in raises(pk.pack_from_playlist, "44", PLAYLIST_V3, INDEX)
        try:
            pk.pack_from_playlist("0441", None, INDEX)
            assert False
        except LookupError as e:
            assert "0441" in str(e)
        # Por la terminal: crea el fichero (sin red: la playlist de mentira)
        saved = pk.fetch_cloud_playlist, pk.repo_rows
        pk.fetch_cloud_playlist = lambda code, url, token="": PLAYLIST_V3
        pk.repo_rows = lambda *a, **k: ROWS
        try:
            assert pk.main(["importar-playlist", "0441", "--evento-id", "villancicos-solidarios",
                            "--año", "2026", "--titulo", "Ensayo final", "--fecha", "2026-12-18",
                            "--ensayo"]) == 0
            assert pk.main(["importar-playlist", "0441", "--titulo", "Ensayo final"]) == 2   # ya existe
        finally:
            pk.fetch_cloud_playlist, pk.repo_rows = saved
        p = pk.load("ensayo-final")
        assert p["rehearsal"] is True and p["date"] == "2026-12-18" and p["order"] == 4
        assert p["items"][0] == {"song": "navidad/hoy_ha_nacido", "title": "Hoy ha Nacido"}


def _run():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for t in tests:
        t()
        print(f"  ✓ {t.__name__}")
    print(f"\n✅ {len(tests)}/{len(tests)} tests OK")


def test_desactivar_desde_el_montador_crea_o_toca_el_listado():
    with carpeta_packs():
        # Sin listado en 2026: se crea con todas las de Navidad, por número, y la marcada en gris.
        slug, p = pk.set_song_off("villancicos-solidarios", 2026, "navidad/hecho_con_tus_suenos_14",
                                  "Hecho con tus sueños’14", True, INDEX)
        assert pk.listado_slug("villancicos-solidarios", 2026) == slug
        assert p["listado"] is True and p["eventId"] == "villancicos-solidarios" and p["year"] == 2026
        assert [(i["title"], i.get("n"), i.get("off", False)) for i in p["items"]] == [
            ("Hoy ha Nacido", 19, False), ("Hecho con tus sueños’14", 34, True)]
        # Otra vez el mismo: se reactiva en el mismo listado, sin duplicar.
        slug2, p = pk.set_song_off("villancicos-solidarios", 2026, "navidad/hecho_con_tus_suenos_14",
                                   "x", False, INDEX)
        assert slug2 == slug and not any(i.get("off") for i in p["items"]) and len(p["items"]) == 2
        # Una que no estaba (Somos Consolación, de Himnos): se añade al final ya en gris.
        _, p = pk.set_song_off("villancicos-solidarios", 2026, "himnos/somos_consolacion",
                               "Somos Consolación", True, INDEX)
        assert p["items"][-1] == {"song": "himnos/somos_consolacion", "title": "Somos Consolación",
                                  "n": 1, "off": True}
        # Por el título, si el listado no la tiene enlazada.
        pk.save(slug, dict(p, items=p["items"] + [{"song": None, "title": "Cascada"}]))
        _, p = pk.set_song_off("villancicos-solidarios", 2026, None, "cascada", True, INDEX)
        assert p["items"][-1] == {"song": None, "title": "Cascada", "off": True}
        # 2025 no se toca; sin evento, no se sabe de qué edición es.
        assert pk.listado_slug("villancicos-solidarios", 2025) is None
        try:
            pk.set_song_off("", 2026, None, "x", True, INDEX)
            assert False
        except ValueError:
            pass


if __name__ == "__main__":
    _run()
