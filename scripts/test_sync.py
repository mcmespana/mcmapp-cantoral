#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de la lógica de sincronización y del módulo común ChordPro.

Corre sin dependencias:  python scripts/test_sync.py
(También vale con pytest:  pytest scripts/test_sync.py)
"""
import importlib.util
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS_DIR))

import chordpro as cp  # noqa: E402

# El nombre del fichero no es importable directamente: lo cargamos a mano.
_spec = importlib.util.spec_from_file_location(
    "sync_mod", SCRIPTS_DIR / "sincronizaCambiosDeFirebase.py")
sync = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sync)


# ── chordpro: enlaces ───────────────────────────────────────────────────────────
def test_parse_label_url():
    assert cp.parse_label_url("Oficial | https://x") == {"label": "Oficial", "url": "https://x"}
    assert cp.parse_label_url("https://x") == {"label": "", "url": "https://x"}
    # solo se parte por el primer '|'
    assert cp.parse_label_url("a | b | c")["url"] == "b | c"

def test_format_label_url():
    assert cp.format_label_url({"label": "A", "url": "u"}) == "A | u"
    assert cp.format_label_url({"label": "", "url": "u"}) == "u"
    assert cp.format_label_url({"label": "A", "url": ""}) is None  # sin url -> None

def test_normalize_links():
    assert cp.normalize_links([{"label": "A", "url": "u"}, {"url": ""}]) == [{"label": "A", "url": "u"}]
    assert cp.normalize_links(["X | u", "v"]) == [{"label": "X", "url": "u"}, {"label": "", "url": "v"}]
    assert cp.normalize_links(None) == []


# ── chordpro: metadatos y multimedia ────────────────────────────────────────────
CHO = (
    "{title: Ven a Celebrar}\n"
    "{artist: Alborada}\n"
    "{key: G}\n"
    "{capo: 2}\n"
    "{ritmo: 4x4}\n"
    "{tiempo: Entrada}\n"
    "{youtube: Oficial | https://yt/abc}\n"
    "{audio: https://a/x.mp3}\n"
    "\n"
    "{soc}\n"
    "[G]Ven a cele[D]brar\n"
    "{eoc}\n"
)

def test_parse_basic_meta():
    meta = cp.parse_basic_meta(CHO)
    assert meta == {"title": "Ven a Celebrar", "author": "Alborada", "key": "G", "capo": 2}

def test_parse_basic_meta_author_fallback():
    assert cp.parse_basic_meta("{author: Pepe}")["author"] == "Pepe"
    assert cp.parse_basic_meta("{capo: x}")["capo"] == 0  # capo no numérico -> 0

def test_parse_media():
    m = cp.parse_media(CHO)
    assert m["rhythm"] == "4x4"
    assert m["liturgicalTime"] == "Entrada"
    assert m["youtubeLinks"] == [{"label": "Oficial", "url": "https://yt/abc"}]
    assert m["audioLinks"] == [{"label": "", "url": "https://a/x.mp3"}]
    assert m["album"] == "" and m["videoEmbed"] == ""
    # sin spotify/drive/otro en el .cho -> listas vacías, no ausentes
    assert m["spotifyLinks"] == [] and m["driveLinks"] == [] and m["otherLinks"] == []

CHO_LINKS = (
    "{title: Alma Misionera}\n"
    "{spotify: Alborada | https://open.spotify.com/track/abc123}\n"
    "{drive: Partitura | https://drive.google.com/file/d/DRIVEID/view?usp=drive_link}\n"
    "{otro: https://ejemplo.com/partitura.pdf}\n"
    "\n"
    "{soc}\n[G]Letra\n{eoc}\n"
)

def test_parse_media_spotify_drive_otro():
    m = cp.parse_media(CHO_LINKS)
    assert m["spotifyLinks"] == [
        {"label": "Alborada", "url": "https://open.spotify.com/track/abc123"}]
    assert m["driveLinks"] == [
        {"label": "Partitura", "url": "https://drive.google.com/file/d/DRIVEID/view?usp=drive_link"}]
    assert m["otherLinks"] == [{"label": "", "url": "https://ejemplo.com/partitura.pdf"}]

def test_strip_media_removes_spotify_drive_otro():
    stripped = cp.strip_media(CHO_LINKS)
    assert "{spotify:" not in stripped and "{drive:" not in stripped and "{otro:" not in stripped
    assert "{soc}" in stripped and "[G]Letra" in stripped

def test_strip_media_keeps_body():
    stripped = cp.strip_media(CHO)
    assert "{ritmo:" not in stripped and "{youtube:" not in stripped and "{audio:" not in stripped
    # No toca title/artist/key/capo ni el cuerpo
    assert "{title: Ven a Celebrar}" in stripped
    assert "{soc}" in stripped and "[G]Ven a cele[D]brar" in stripped


# ── sync: merge multimedia ──────────────────────────────────────────────────────
def test_resolve_media_override_preserve_clear():
    ed = {
        "rhythmNew": "parón",                                   # override
        "audioLinksNew": [{"label": "Guía", "url": "https://g"}],# override lista
        "youtubeLinksNew": [],                                   # borra (lista vacía)
    }
    media = sync.resolve_media(ed, CHO)
    assert media["rhythm"] == "parón"        # override
    assert media["liturgicalTime"] == "Entrada"  # preservado (no venía en la edición)
    assert media["youtubeLinks"] == []       # borrado
    assert media["audioLinks"] == [{"label": "Guía", "url": "https://g"}]

def test_build_media_lines_order():
    media = {"rhythm": "4x4", "album": "X", "liturgicalTime": "T", "source": "S",
             "videoEmbed": "V", "youtubeLinks": [{"label": "A", "url": "u1"}],
             "audioLinks": [{"label": "", "url": "a1"}],
             "spotifyLinks": [{"label": "", "url": "s1"}],
             "driveLinks": [{"label": "Partitura", "url": "d1"}],
             "otherLinks": [{"label": "", "url": "o1"}],
             "comment": "c"}
    lines = sync.build_media_lines(media)
    assert lines == ["{meta: ritmo 4x4}", "{album: X}", "{meta: tiempo T}", "{meta: fuente S}",
                     "{meta: video V}", "{meta: youtube A | u1}", "{meta: audio a1}",
                     "{meta: spotify s1}", "{meta: drive Partitura | d1}", "{meta: otro o1}",
                     "{meta: comentario c}"]

def test_resolve_media_spotify_drive_otro():
    ed = {"spotifyLinksNew": [{"label": "Oficial", "url": "https://open.spotify.com/track/x"}]}
    media = sync.resolve_media(ed, CHO_LINKS)
    assert media["spotifyLinks"] == [{"label": "Oficial", "url": "https://open.spotify.com/track/x"}]
    # driveLinks/otherLinks no vinieron en la edición -> se conservan
    assert media["driveLinks"] == cp.parse_media(CHO_LINKS)["driveLinks"]
    assert media["otherLinks"] == cp.parse_media(CHO_LINKS)["otherLinks"]

def test_inject_strip_roundtrip_is_lossless_for_body():
    body = cp.strip_media(CHO)
    media = cp.parse_media(CHO)
    rebuilt = sync.inject_media(body, media)
    # El cuerpo (sin multimedia) debe ser idéntico tras quitar otra vez la multimedia
    assert cp.strip_media(rebuilt).strip() == body.strip()
    # Y la multimedia vuelve a estar
    assert cp.parse_media(rebuilt)["rhythm"] == "4x4"

def test_media_changed():
    assert sync.media_changed({"rhythmNew": "x", "rhythmOld": "y"}) is True
    assert sync.media_changed({"rhythmNew": "x", "rhythmOld": "x"}) is False
    assert sync.media_changed({}) is False


# ── sync: tags de cabecera ──────────────────────────────────────────────────────
def test_apply_tag_updates():
    ed = {"keyNew": "A", "keyOld": "G", "capoNew": 0, "capoOld": 2}
    out = sync.apply_tag_updates(CHO, ed)
    assert "{key: A}" in out and "{key: G}" not in out
    assert "{capo: 0}" in out and "{capo: 2}" not in out

def test_apply_tag_updates_insert_when_missing():
    out = sync.apply_tag_updates("{title: X}\n[C]hola\n", {"keyNew": "D", "keyOld": ""})
    assert "{key: D}" in out


# ── sync: detección de conflicto ────────────────────────────────────────────────
def test_conflict_none_when_no_old():
    assert sync.content_conflict({"contentNew": "x"}, CHO) is False

def test_conflict_false_when_matches():
    # contentOld == cuerpo actual (sin multimedia, salvo espacios) -> sin conflicto
    old = cp.strip_media(CHO)
    assert sync.content_conflict({"contentOld": old, "contentNew": "otra cosa"}, CHO) is False

def test_conflict_true_when_repo_diverged():
    # La app vio un cuerpo distinto al que hay ahora en el repo -> conflicto
    old = "{title: Ven a Celebrar}\n{soc}\n[G]Letra VIEJA\n{eoc}\n"
    assert sync.content_conflict({"contentOld": old, "contentNew": "x"}, CHO) is True

def test_conflict_ignores_only_whitespace_and_media():
    # Diferencias solo en espacios finales o en directivas multimedia NO son conflicto
    old = (
        "{title: Ven a Celebrar}   \n"   # espacios finales
        "{artist: Alborada}\n{key: G}\n{capo: 2}\n"
        "{album: Otro}\n"                # multimedia distinta (se ignora al comparar)
        "\n"                              # misma línea en blanco que CHO
        "{soc}\n[G]Ven a cele[D]brar\n{eoc}\n"
    )
    assert sync.content_conflict({"contentOld": old, "contentNew": "x"}, CHO) is False


# ── chordpro: etiquetas ─────────────────────────────────────────────────────────
def test_slugify_tag():
    assert cp.slugify_tag("Domingo de Ramos") == "domingo-de-ramos"
    assert cp.slugify_tag("  Animación  ") == "animacion"
    assert cp.slugify_tag("Taizé") == "taize"
    assert cp.slugify_tag("Niños") == "ninos"
    assert cp.slugify_tag("--envío / salida--") == "envio-salida"
    assert cp.slugify_tag("!!!") == ""

def test_pretty_tag_label():
    assert cp.pretty_tag_label("domingo-de-ramos") == "Domingo de ramos"
    assert cp.pretty_tag_label("") == ""

def test_normalize_tags():
    # lista, string con comas y mezcla; dedup y orden de aparición
    assert cp.normalize_tags(["Viejunas", "envio", "viejunas"]) == ["viejunas", "envio"]
    assert cp.normalize_tags("viejunas, Envío") == ["viejunas", "envio"]
    assert cp.normalize_tags(["a, b", "c"]) == ["a", "b", "c"]
    assert cp.normalize_tags(None) == []
    # alias colapsan sin tocar el .cho
    assert cp.normalize_tags(["viejuna", "viejunas"], {"viejuna": "viejunas"}) == ["viejunas"]

def test_format_tags():
    assert cp.format_tags(["Grandes Clásicos", ""]) == "grandes-clasicos"
    assert cp.format_tags([]) == ""

def test_parse_media_tags():
    text = "{title: X}\n{tags: Viejunas, envio}\n{ritmo: 4x4}\nletra\n"
    media = cp.parse_media(text)
    assert media["tags"] == ["viejunas", "envio"]
    # la directiva sale del cuerpo, como el resto de multimedia
    assert cp.strip_media(text) == "{title: X}\nletra\n"

def test_parse_media_tags_repetible():
    text = "{tags: a, b}\n{tags: b, c}\n"
    assert cp.parse_media(text)["tags"] == ["a", "b", "c"]

def test_tag_catalog_roundtrip(tmp=None):
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        cp.save_tag_catalog(d, {
            "viejunas": {"label": "Viejunas", "emoji": "🕰️", "alias": ["viejuna"],
                         "destacada": False, "orden": None},
            "envio": {"label": "Envío"},
        })
        loaded = cp.load_tag_catalog(d)
        assert loaded["viejunas"] == {"label": "Viejunas", "emoji": "🕰️", "alias": ["viejuna"]}
        assert cp.catalog_aliases(loaded) == {"viejuna": "viejunas"}
        # un catálogo que no existe es un estado válido
        import os
        os.remove(cp.tag_catalog_path(d))
        assert cp.load_tag_catalog(d) == {}

def test_resolve_tag_catalog():
    songs = {
        "entrada": {"songs": [{"tags": ["viejunas", "envio"]}, {"tags": ["Viejunas"]}]},
        "maria": {"songs": [{"tags": ["viejuna"]}, {}]},
    }
    catalog = {"viejunas": {"label": "Viejunas", "emoji": "🕰️", "alias": ["viejuna"]},
               "sinusar": {"label": "Sin usar"}}
    resolved = cp.resolve_tag_catalog(songs, catalog)
    # alias colapsado y recuento real
    assert resolved["viejunas"]["count"] == 3
    assert resolved["viejunas"]["emoji"] == "🕰️"
    # descubierta sin declarar: label capitalizado
    assert resolved["envio"] == {"label": "Envio", "count": 1}
    # declarada pero sin usar: no sale
    assert "sinusar" not in resolved
    # de más a menos usada
    assert list(resolved) == ["viejunas", "envio"]


# ── sync: etiquetas ─────────────────────────────────────────────────────────────
def test_resolve_media_tags():
    original = "{title: X}\n{tags: viejunas}\nletra\n"
    # sin tagsNew se conserva lo que había
    assert sync.resolve_media({}, original)["tags"] == ["viejunas"]
    # con tagsNew manda la edición
    assert sync.resolve_media({"tagsNew": ["Infantiles", "envio"]}, original)["tags"] == [
        "infantiles", "envio"]
    # vacío borra
    assert sync.resolve_media({"tagsNew": []}, original)["tags"] == []

def test_build_media_lines_tags():
    lines = sync.build_media_lines({"tags": ["viejunas", "Envío"], "comment": "hola"})
    assert lines[:2] == ["{tag: viejunas}", "{tag: envio}"]
    # el comentario sigue yendo el último
    assert lines[-1] == "{meta: comentario hola}"

def test_media_changed_tags():
    assert sync.media_changed({"tagsOld": ["a"], "tagsNew": ["a", "b"]}) is True
    assert sync.media_changed({"tagsOld": ["a"], "tagsNew": ["a"]}) is False


# ── marcado <i>/<b>/<u> en la letra ─────────────────────────────────────────────
def test_markup_no_llega_a_la_app_mientras_no_lo_pinte():
    cho = "{title: X}\n\n[G]Hoy <i>Fue sin [Am]querer</i> y <u>alta</u> <b>ya</b>\n"
    assert cp.strip_markup(cho).endswith("[G]Hoy Fue sin [Am]querer y alta ya\n")
    if not cp.APP_MARKUP:
        assert "<i>" not in cp.content_for_app(cho)
    # otras cosas con < > no se tocan
    assert cp.strip_markup("a <3 b <br> <span>") == "a <3 b <br> <span>"

def test_content_markup_solo_si_hay_marcado():
    con = "{title: X}\n{tags: a}\n\nHoy <i>es</i> Navidad\n"
    sin = "{title: X}\n\nHoy es Navidad\n"
    if not cp.APP_MARKUP:
        assert cp.content_markup(con) == "{title: X}\n\nHoy <i>es</i> Navidad\n"
        assert "<i>" not in cp.content_for_app(con)
    assert cp.content_markup(sin) == ""

ABC_CHO = ("{title: X}\n{key: G}\n\n{start_of_abc: Violín · Intro}\nX:1\nL:1/8\nK:G\n"
           "d2 dB c2 cA | B4 G4 |]\n{end_of_abc}\n[G]Hoy es Navidad\n")

def test_partituras_abc_solo_en_content_markup():
    assert cp.has_abc(ABC_CHO)
    assert cp.strip_abc(ABC_CHO) == "{title: X}\n{key: G}\n\n[G]Hoy es Navidad\n"
    if not cp.APP_ABC:
        # MCM App no lo ve; MCM Cantoral sí, entero.
        assert "abc" not in cp.content_for_app(ABC_CHO)
        assert "{start_of_abc: Violín · Intro}" in cp.content_markup(ABC_CHO)
        assert "d2 dB c2 cA" in cp.content_markup(ABC_CHO)
    # Dos bloques seguidos: cada uno se quita entero, nada de en medio.
    dos = ABC_CHO.replace("[G]Hoy", "{start_of_abc: Flauta}\nX:1\nK:D\nabc|]\n{end_of_abc}\n[G]Hoy")
    assert cp.strip_abc(dos).endswith("\n\n[G]Hoy es Navidad\n")

def test_sync_compara_sin_partituras():
    seen_by_app = cp.content_for_app(ABC_CHO)
    if not cp.APP_ABC:
        assert not sync.content_conflict({"contentOld": seen_by_app}, ABC_CHO)

def test_sync_compara_sin_marcado():
    original = "{title: X}\n\nHoy <i>es</i> Navidad\n"
    seen_by_app = cp.content_for_app(original)
    if not cp.APP_MARKUP:
        assert not sync.content_conflict({"contentOld": seen_by_app}, original)

# ── subcategorías, «también en» y duración (§5 de CAMPOS_CANCIONES) ─────────────
CHO_NAVIDAD = (
    "{title: Somos Consolación}\n"
    "{subcategoria: Otras}\n"
    "{duracion: 3'30}\n"
    "{tambien_en: navidad/otras, Himnos}\n"
    "\n"
    "[C]Letra\n"
)

def test_parse_subcategory_duration_also_in():
    m = cp.parse_media(CHO_NAVIDAD)
    assert m["subcategory"] == "otras"          # slug
    assert m["duration"] == "3:30"              # normalizada a m:ss
    assert m["alsoIn"] == [{"category": "navidad", "subcategory": "otras"},
                           {"category": "himnos"}]

def test_strip_media_quita_las_nuevas():
    stripped = cp.strip_media(CHO_NAVIDAD)
    assert "{subcategoria" not in stripped and "{duracion" not in stripped
    assert "{tambien_en" not in stripped and "[C]Letra" in stripped

def test_also_in_ultima_subcategoria_manda():
    assert cp.normalize_also_in("navidad/otras, navidad/actuales") == [
        {"category": "navidad", "subcategory": "actuales"}]
    assert cp.format_also_in([{"category": "navidad", "subcategory": "otras"},
                              {"category": "himnos"}]) == "navidad/otras, himnos"
    assert cp.parse_also_in("") == [] and cp.format_also_in([]) == ""

def test_parse_duration():
    for raw, secs in [("3:30", 210), ("3'30", 210), ("3m30s", 210), ("3 min", 180),
                      ("210", 210), ("4'05\"", 245), ("abc", 0), ("3:75", 0), ("", 0)]:
        assert cp.parse_duration(raw) == secs, raw
    assert cp.format_duration(210) == "3:30" and cp.format_duration(0) == ""

def test_load_subcategories():
    indice = {
        "entrada": {"categoryTitle": "A. Entrada"},
        "navidad": {"categoryTitle": "N. Navidad", "subcategories": {
            "Clásicos": {"title": "Villancicos clásicos", "short": "VC", "order": 2},
            "otras": "Otras canciones"}},
    }
    subs = cp.load_subcategories(indice)
    assert list(subs) == ["navidad"]            # sin subcategorías no sale
    assert subs["navidad"]["clasicos"] == {"title": "Villancicos clásicos", "short": "VC",
                                           "order": 2}
    assert subs["navidad"]["otras"]["title"] == "Otras canciones"

def test_sync_subcategoria_y_tambien_en():
    original = CHO_NAVIDAD
    # sin *New se conserva
    media = sync.resolve_media({}, original)
    assert media["subcategory"] == "otras" and media["alsoIn"][0]["category"] == "navidad"
    # la app cambia la subcategoría y quita el «también en»
    media = sync.resolve_media({"subcategoryNew": "clasicos", "alsoInNew": []}, original)
    assert media["subcategory"] == "clasicos" and media["alsoIn"] == []
    lines = sync.build_media_lines({"subcategory": "clasicos", "duration": "3:30",
                                    "alsoIn": [{"category": "navidad", "subcategory": "otras"}]})
    assert "{x_mcm_subcategoria: clasicos}" in lines and "{duration: 3:30}" in lines
    assert "{x_mcm_tambien_en: navidad/otras}" in lines
    assert sync.media_changed({"alsoInOld": [], "alsoInNew": [{"category": "navidad"}]}) is True



# ── sync: apply_edition (una edición → su .cho) ─────────────────────────────────
def _songs_tmp(d):
    """Un songs/ mínimo en `d`: carpeta «E. Ofertorio» con una canción."""
    from pathlib import Path
    songs = Path(d) / "songs"
    (songs / "E. Ofertorio").mkdir(parents=True)
    cho = songs / "E. Ofertorio" / "01.ven_a_celebrar.cho"
    cho.write_text(CHO, encoding="utf-8")
    return songs, cho

CAT_MAP = {"ofertorio": "E"}

def _edition(**kw):
    ed = {"filename": "01.ven_a_celebrar.cho", "category": "ofertorio"}
    ed.update(kw)
    return ed

def test_apply_edition_titulo_y_contenido():
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        songs, cho = _songs_tmp(d)
        old = cp.content_for_app(CHO)
        new = old.replace("[G]Ven a cele[D]brar", "[G]Ven a can[D]tar")
        res = sync.apply_edition(
            _edition(titleOld="Ven a Celebrar", titleNew="Ven a Cantar",
                     contentOld=old, contentNew=new), songs, CAT_MAP)
        assert res.status == "ok" and res.path == cho
        text = cho.read_text(encoding="utf-8")
        assert text == res.new_text and res.original == CHO
        assert "{title: Ven a Cantar}" in text and "[G]Ven a can[D]tar" in text
        # la multimedia que la edición no toca se conserva
        assert "{meta: ritmo 4x4}" in text and "{meta: youtube Oficial | https://yt/abc}" in text

def test_apply_edition_backup_espejo():
    import tempfile
    from pathlib import Path
    with tempfile.TemporaryDirectory() as d:
        songs, cho = _songs_tmp(d)
        backup = Path(d) / "backup"
        res = sync.apply_edition(_edition(keyOld="G", keyNew="A"), songs, CAT_MAP,
                                 backup_dir=backup)
        assert res.status == "ok" and "{key: A}" in cho.read_text(encoding="utf-8")
        assert (backup / "E. Ofertorio" / cho.name).read_text(encoding="utf-8") == CHO

def test_apply_edition_dry_run_no_escribe():
    import tempfile
    from pathlib import Path
    with tempfile.TemporaryDirectory() as d:
        songs, cho = _songs_tmp(d)
        backup = Path(d) / "backup"
        res = sync.apply_edition(_edition(keyOld="G", keyNew="A"), songs, CAT_MAP,
                                 backup_dir=backup, dry_run=True)
        assert res.status == "ok" and "{key: A}" in res.new_text
        assert cho.read_text(encoding="utf-8") == CHO and not backup.exists()

def test_apply_edition_conflicto_y_force():
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        songs, cho = _songs_tmp(d)
        ed = _edition(contentOld="{title: Ven a Celebrar}\n[G]Letra VIEJA\n",
                      contentNew="{title: Ven a Celebrar}\n[G]Letra nueva\n")
        res = sync.apply_edition(ed, songs, CAT_MAP)
        assert res.status == "conflict" and "CONFLICTO" in res.message
        assert cho.read_text(encoding="utf-8") == CHO      # no se toca
        res = sync.apply_edition(ed, songs, CAT_MAP, force=True)
        assert res.status == "ok" and "[G]Letra nueva" in cho.read_text(encoding="utf-8")

def test_apply_edition_sin_cambios():
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        songs, cho = _songs_tmp(d)
        res = sync.apply_edition(_edition(keyOld="A", keyNew="G"), songs, CAT_MAP)
        assert res.status == "skipped" and res.path == cho
        assert cho.read_text(encoding="utf-8") == CHO

def test_apply_edition_no_encontrada():
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        songs, _ = _songs_tmp(d)
        cases = [(_edition(filename="99.no_existe.cho"), "No existe"),
                 (_edition(category="quinielas"), "No encuentro carpeta"),
                 (_edition(category=""), "Categoría no mapeada")]
        for ed, msg in cases:
            res = sync.apply_edition(ed, songs, CAT_MAP)
            assert res.status == "not_found" and msg in res.message and res.path is None

def test_apply_edition_categoria_por_letra():
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        songs, cho = _songs_tmp(d)
        # sin clave en el mapa se toma la primera letra, como siempre hizo el sync
        res = sync.apply_edition(_edition(category="E", capoOld=2, capoNew=3), songs, {})
        assert res.status == "ok" and "{capo: 3}" in cho.read_text(encoding="utf-8")


# ── directivas oficiales (24/12/2026): se leen las viejas y las nuevas ──────────
VIEJA = ("{title: X}\n{author: Ana}\n{comment: ♩ REVISAR ACORDES}\n{ritmo: 4x4}\n"
         "{tags: viejunas, envio}\n{duracion: 3:30}\n{subcategoria: clasicos}\n"
         "{tambien_en: navidad/otras}\n{fuente: Libro}\n{youtube: Oficial | https://yt/a}\n"
         "{comentario: ojo}\n\n{arr: Intro trompeta}\n{comment: Suave}\n[C]La\n")
NUEVA = ("{title: X}\n{composer: Ana}\n{x_mcm_revisar: ♩ REVISAR ACORDES}\n{meta: ritmo 4x4}\n"
         "{tag: viejunas}\n{tag: envio}\n{duration: 3:30}\n{x_mcm_subcategoria: clasicos}\n"
         "{x_mcm_tambien_en: navidad/otras}\n{meta: fuente Libro}\n"
         "{meta: youtube Oficial | https://yt/a}\n{meta: comentario ojo}\n\n"
         "{arr: Intro trompeta}\n{comment: Suave}\n[C]La\n")

def test_directivas_oficiales_mismo_catalogo():
    assert cp.parse_media(VIEJA) == cp.parse_media(NUEVA)
    assert cp.parse_media(NUEVA)["tags"] == ["viejunas", "envio"]
    assert cp.parse_basic_meta(VIEJA) == cp.parse_basic_meta(NUEVA)
    contenido = cp.content_for_app(NUEVA)
    assert contenido == cp.content_for_app(VIEJA).replace("{author:", "{composer:")
    # la app sigue recibiendo el aviso de revisión y los arreglos como siempre
    assert "{comment: ♩ REVISAR ACORDES}" in contenido
    assert "{arr: Intro trompeta}" in contenido and "x_mcm" not in contenido

def test_directivas_oficiales_conversion():
    from directivas_oficiales import convertir
    assert convertir(VIEJA) == NUEVA
    assert convertir(NUEVA) == NUEVA        # se puede repetir

def test_apply_edition_no_pierde_directivas_nuevas():
    import tempfile
    for original in (VIEJA, NUEVA):
        with tempfile.TemporaryDirectory() as d:
            songs, cho = _songs_tmp(d)
            cho.write_text(original, encoding="utf-8")
            old = cp.content_for_app(original)
            res = sync.apply_edition(
                _edition(contentOld=old, contentNew=old.replace("[C]La", "[C]Lo")),
                songs, CAT_MAP)
            assert res.status == "ok"
            text = cho.read_text(encoding="utf-8")
            assert cp.parse_media(text) == cp.parse_media(original)
            assert "[C]Lo" in text and "{arr: Intro trompeta}" in text
            # la marca de revisión vuelve al .cho con su nombre, no como comentario
            assert "{x_mcm_revisar: ♩ REVISAR ACORDES}" in text
            assert "{comment: ♩" not in text and "{comment: Suave}" in text


# ── runner sin pytest ───────────────────────────────────────────────────────────
def _run():
    tests = [v for k, v in sorted(globals().items())
             if k.startswith("test_") and callable(v)]
    passed = 0
    for t in tests:
        t()
        print(f"  ✓ {t.__name__}")
        passed += 1
    print(f"\n✅ {passed}/{len(tests)} tests OK")

if __name__ == "__main__":
    _run()
