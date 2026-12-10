"""Tests de MusicXML → ABC (scripts/admin/musicxml_import.py). Sin red ni Flask.

    python scripts/admin/test_musicxml_import.py

Melodías tradicionales («Noche de paz», Gruber 1818) o inventadas.
"""
from __future__ import annotations

import io
import sys
import zipfile
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import musicxml_import as mx


def note(step, octave, dur, typ="quarter", alter=None, dot=False, extra=""):
    alt = f"<alter>{alter}</alter>" if alter is not None else ""
    d = "<dot/>" if dot else ""
    return (f"<note><pitch><step>{step}</step>{alt}<octave>{octave}</octave></pitch>"
            f"<duration>{dur}</duration><voice>1</voice><type>{typ}</type>{d}{extra}</note>")


def rest(dur, typ="quarter"):
    return f"<note><rest/><duration>{dur}</duration><voice>1</voice><type>{typ}</type></note>"


def score(parts_xml, part_list):
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<score-partwise version="4.0"><work><work-title>Prueba</work-title></work>'
            f"<part-list>{part_list}</part-list>{parts_xml}</score-partwise>").encode()


ATTR_68 = ("<attributes><divisions>2</divisions><key><fifths>0</fifths></key>"
           "<time><beats>6</beats><beat-type>8</beat-type></time></attributes>")

# «Noche de paz» en Do, 6/8: los ocho primeros compases.
NOCHE = [
    [note("G", 4, 3, dot=True), note("A", 4, 1, "eighth"), note("G", 4, 2)],
    [note("E", 4, 6, "half", dot=True)],
    [note("G", 4, 3, dot=True), note("A", 4, 1, "eighth"), note("G", 4, 2)],
    [note("E", 4, 6, "half", dot=True)],
    [note("D", 5, 4, "half"), note("D", 5, 2)],
    [note("B", 4, 6, "half", dot=True)],
    [note("C", 5, 4, "half"), note("C", 5, 2)],
    [note("G", 4, 6, "half", dot=True)],
]


def noche_xml():
    ms = []
    for i, notes in enumerate(NOCHE, start=1):
        attrs = ATTR_68 if i == 1 else ""
        bar = '<barline location="right"><bar-style>light-heavy</bar-style></barline>' if i == 8 else ""
        ms.append(f'<measure number="{i}">{attrs}{"".join(notes)}{bar}</measure>')
    parts = f'<part id="P1">{"".join(ms)}</part>'
    pl = '<score-part id="P1"><part-name>Violín</part-name></score-part>'
    return score(parts, pl)


def riff_xml():
    """Inventado, en Sol y 4/4: cifrado, tresillo, Fa natural y Fa♯, ligadura,
    silencio, repetición y tempo. Y una segunda parte (bajo)."""
    tm = "<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>"
    m1 = ('<measure number="1"><attributes><divisions>6</divisions><key><fifths>1</fifths></key>'
          '<time><beats>4</beats><beat-type>4</beat-type></time></attributes>'
          '<direction><sound tempo="100"/></direction>'
          '<harmony><root><root-step>G</root-step></root><kind>major</kind></harmony>'
          + note("B", 4, 6)
          + note("C", 5, 2, "eighth", extra=tm + '<notations><tuplet type="start"/></notations>')
          + note("D", 5, 2, "eighth", extra=tm)
          + note("E", 5, 2, "eighth", extra=tm + '<notations><tuplet type="stop"/></notations>')
          + note("F", 4, 3, "eighth", alter=0)
          + note("F", 4, 3, "eighth", alter=1)
          + "</measure>")
    m2 = ('<measure number="2">'
          '<harmony><root><root-step>D</root-step></root><kind>dominant</kind>'
          '<bass><bass-step>F</bass-step><bass-alter>1</bass-alter></bass></harmony>'
          + note("G", 4, 12, "half", extra='<tie type="start"/>')
          + note("G", 4, 6, extra='<tie type="stop"/>')
          + rest(6)
          + '<barline location="right"><repeat direction="backward"/></barline></measure>')
    bass = ('<measure number="1"><attributes><divisions>1</divisions><key><fifths>1</fifths></key>'
            '<time><beats>4</beats><beat-type>4</beat-type></time></attributes>'
            + note("G", 2, 4, "whole") + "</measure>"
            '<measure number="2">' + note("D", 3, 4, "whole") + "</measure>")
    parts = f'<part id="P1">{m1}{m2}</part><part id="P2">{bass}</part>'
    pl = ('<score-part id="P1"><part-name>Trompeta en Si♭</part-name></score-part>'
          '<score-part id="P2"><part-name>Bajo</part-name></score-part>')
    return score(parts, pl)


def test_noche_de_paz_en_6_8():
    root = mx.load(noche_xml(), "noche.musicxml")
    assert mx.title_of(root) == "Prueba"
    assert mx.parts(root) == [{"id": "P1", "name": "Violín", "measures": 8, "voices": ["1"], "transpose": 0}]
    abc = mx.to_abc(root)
    assert abc == (
        "X:1\nM:6/8\nL:1/8\nK:C\n"
        "G3 A G2 | E6 | G3 A G2 | E6 |\n"
        "d4 d2 | B6 | c4 c2 | G6 |]"
    ), abc


def test_unos_compases():
    root = mx.load(noche_xml())
    assert mx.to_abc(root, first=5, last=6) == "X:1\nM:6/8\nL:1/8\nK:C\nd4 d2 | B6 |]"
    # Fuera de rango: se ajusta.
    assert mx.to_abc(root, first=8, last=99).endswith("G6 |]")


def test_riff_con_todo():
    root = mx.load(riff_xml())
    names = [(p["id"], p["name"]) for p in mx.parts(root)]
    assert names == [("P1", "Trompeta en Si♭"), ("P2", "Bajo")]
    abc = mx.to_abc(root, "P1")
    assert abc == (
        "X:1\nM:4/4\nL:1/8\nQ:1/4=100\nK:G\n"
        '"G"B2 (3cde =F^F | "D7/F#"G4- G2 z2 :|'
    ), abc
    # La otra parte, en su clave y octava.
    assert mx.to_abc(root, "P2").endswith("K:G\nG,,8 | D,8 |]")


def test_cambio_de_armadura_y_compas():
    m1 = ('<measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key>'
          '<time><beats>4</beats><beat-type>4</beat-type></time></attributes>' + note("C", 4, 4, "whole") + "</measure>")
    m2 = ('<measure number="2"><attributes><key><fifths>-1</fifths><mode>minor</mode></key>'
          '<time><beats>3</beats><beat-type>4</beat-type></time></attributes>'
          + note("B", 4, 1, alter=-1) + note("A", 4, 2, "half") + "</measure>")
    root = mx.load(score(f'<part id="P1">{m1}{m2}</part>', '<score-part id="P1"><part-name>Flauta</part-name></score-part>'))
    assert mx.to_abc(root) == "X:1\nM:4/4\nL:1/8\nK:C\nC8 | [K:Dm] [M:3/4] B2 A4 |]"
    # Empezando en el 2º, la cabecera ya lleva lo nuevo (y el Si♭ de la armadura, sin alterar).
    assert mx.to_abc(root, first=2) == "X:1\nM:3/4\nL:1/8\nK:Dm\nB2 A4 |]"


def test_mxl_comprimido():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("META-INF/container.xml",
                   '<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>')
        z.writestr("score.xml", noche_xml())
    root = mx.load(buf.getvalue(), "noche.mxl")
    assert mx.to_abc(root, first=1, last=1).endswith("G3 A G2 |]")


def test_errores_con_explicacion():
    for data, name, words in [
        (b"", "x.xml", "vacío"),
        (b"MThd\x00\x00\x00\x06", "x.mid", "MIDI"),
        (b"<html></html>", "x.xml", "MusicXML"),
        (b"<score-partwise><part", "x.xml", "válido"),
        (b"PK\x03\x04roto", "x.mxl", "dañado"),
    ]:
        try:
            mx.load(data, name)
        except mx.MusicXmlError as e:
            assert words in str(e), (name, str(e))
        else:
            raise AssertionError(f"debería fallar: {name}")


def test_piezas_sueltas():
    assert mx.abc_len(Fraction(1)) == ""
    assert mx.abc_len(Fraction(3)) == "3"
    assert mx.abc_len(Fraction(1, 2)) == "/"
    assert mx.abc_len(Fraction(1, 4)) == "/4"
    assert mx.abc_len(Fraction(3, 2)) == "3/2"
    assert mx.abc_pitch("C", 4) == "C"
    assert mx.abc_pitch("C", 6) == "c'"
    assert mx.abc_pitch("B", 2) == "B,,"
    assert mx.key_name(-3, "minor") == "Cm"
    assert mx.key_alters(2) == {"C": 1, "D": 0, "E": 0, "F": 1, "G": 0, "A": 0, "B": 0}


def test_parte_que_transporta():
    """Una trompeta en Si♭ dice cuánto transporta; una parte normal, 0."""
    attr = ("<attributes><divisions>1</divisions><key><fifths>2</fifths></key>"
            "<time><beats>4</beats><beat-type>4</beat-type></time>"
            "<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>")
    xml = score(
        f'<part id="P1"><measure number="1">{attr}{note("D", 5, 4, "whole")}</measure></part>'
        f'<part id="P2"><measure number="1">{ATTR_68}{note("C", 4, 6, "half", dot=True)}</measure></part>',
        '<score-part id="P1"><part-name>Trumpet in Bb</part-name></score-part>'
        '<score-part id="P2"><part-name>Violin</part-name></score-part>')
    ps = mx.parts(mx.load(xml, "t.musicxml"))
    assert [p["transpose"] for p in ps] == [-2, 0], ps


def test_endpoint_del_admin():
    """/api/abc/musicxml con el cliente de pruebas de Flask (se salta sin Flask)."""
    try:
        import server
    except ImportError:
        print("  (sin Flask: se salta el endpoint)")
        return
    c = server.app.test_client()

    def post(data, name, **form):
        return c.post("/api/abc/musicxml", content_type="multipart/form-data",
                      data={"file": (io.BytesIO(data), name), **form})

    r = post(riff_xml(), "riff.musicxml")
    j = r.get_json()
    assert r.status_code == 200, j
    assert [p["id"] for p in j["parts"]] == ["P1", "P2"]
    assert (j["part"], j["first"], j["last"]) == ("P1", 1, 2)
    assert j["abc"].startswith("X:1\nM:4/4")
    j = post(riff_xml(), "riff.musicxml", part="P2", first="2", last="9").get_json()
    assert j["abc"].endswith("K:G\nD,8 |]") and j["last"] == 2, j
    r = post(b"MThd\x00", "x.mid")
    assert r.status_code == 400 and "MIDI" in r.get_json()["error"]
    assert post(riff_xml(), "riff.xml", part="P9").status_code == 400


if __name__ == "__main__":
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("  ✓", name)
            n += 1
    print(f"\n✅ {n}/{n} tests OK")
