"""Tests de la revisión de tono de las partituras (scripts/tonos_abc.py).

    python scripts/test_tonos_abc.py

Los mismos casos que `__tests__/abcToneCheck.test.ts` de MCM Cantoral y
`admin/test_partituras.js`: las tres revisiones tienen que decir lo mismo.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tonos_abc as t  # noqa: E402

BODY_C = "\n".join([
    "[C]Navidad, Navidad, ya es [F]Navidad",
    "[F]Que las luces i[C]luminen [G]toda la ciuda[G7]d",
    "[C]Navidad, Navidad, ya es Navidad",
    "[F]Bailaremos [C]esta noche [G]que ya es Navi[C]dad",
])


def score(k, music="C D E F | G A B c |]"):
    # Una escala entera: con la armadura del K:, casa solo con su tono.
    return f"X:1\nM:4/4\nL:1/8\nK:{k}\n{music}"


def test_parse_key():
    assert t.parse_key("Eb") == {"pc": 3, "minor": False, "major": 3}
    assert t.parse_key("Am")["major"] == 0
    assert t.parse_key("F#m")["major"] == 9
    assert t.parse_key("Sol")["major"] == 7
    assert t.parse_key("Si♭")["major"] == 10
    assert t.parse_key("Ddor")["major"] == 0
    assert t.parse_key("none") is None
    assert t.parse_key("") is None


def test_acordes():
    cho = '{start_of_abc: Violín}\nK:G\n"D7"d2 [GB]2 |]\n{end_of_abc}\n[Am]Hola [E7]tú'
    assert t.song_chords(cho) == ["Am", "E7"]
    assert t.chord_key(t.song_chords(BODY_C))["major"] == 0
    assert t.chord_key(["C", "G"]) is None


def test_bien():
    r = t.tone_check(score("G"), "G", 0)
    assert r["ok"] and r["off"] == 0 and r["action"] == "none"
    assert r["text"] == "En Sol, el tono de los acordes."
    assert t.tone_check(score("C"), "Am", 1)["ok"]


def test_en_lo_que_suena():
    r = t.tone_check(score("Bb"), "G", 3)
    assert not r["ok"]
    assert (r["off"], r["fix"], r["reasons"]) == (3, -3, ["sonando"])
    assert "Está en Si♭ y debería estar en Sol" in r["text"]
    assert "Bájala 3 semitonos" in r["text"]


def test_instrumentos_que_transportan():
    r = t.tone_check(score("D"), "C", 0)
    assert r["reasons"] == ["sib"] and r["fix"] == -2
    r = t.tone_check(score("C"), "G", 3)
    assert r["reasons"] == ["sonando+sib"] and r["fix"] == -5
    assert t.tone_check(score("A"), "C", 0)["reasons"] == ["mib"]


def test_otra_cosa_y_sin_k():
    r = t.tone_check(score("E"), "C", 0)
    assert r["reasons"] == []
    assert r["text"] == "Está en Mi y debería estar en Do. Bájala 4 semitonos."
    r = t.tone_check("X:1\nL:1/8\nc2 e2 |]", "C", 0)
    assert r["ok"] and r["no_key"] and "No lleva K:" in r["text"]


def test_ya_es_navidad():
    cho = (f"{{key: F}}\n{{capo: 3}}\n{{start_of_abc: Trompeta · Intro}}\n{score('Eb')}\n"
           f"{{end_of_abc}}\n{BODY_C}")
    rows = t.check_song(cho)
    r = rows[0]["check"]
    assert r["key_mismatch"] == {"declared": "Fa", "chords": "Do"}
    assert r["expected"] == "Do"
    assert r["reasons"] == ["sonando"] and r["fix"] == -3 and not r["ok"]
    assert rows[0]["line"] == 3 and rows[0]["label"] == "Trompeta · Intro"
    assert t.tone_check(score("C"), "C", 0, f"{{key: C}}\n{BODY_C}")["key_mismatch"] is None


def test_arreglada_con_key_mal():
    r = t.tone_check(score("C"), "F", 3, f"{{key: F}}\n{{capo: 3}}\n{BODY_C}")
    assert (r["off"], r["action"], r["ok"]) == (0, "none", False)
    assert "corrige el {key:}" in r["text"]


def test_solo_la_armadura():
    r = t.tone_check(score("F", "C2 CC ED C2 | E2 D2 C4 |]"), "C", 3)
    assert r["action"] == "armadura" and r["fix"] == 0 and not r["ok"]
    assert "revisa solo el K:" in r["text"]


def test_mirar_tono():
    r = t.tone_check(score("F"), "F", 0, f"{{key: F}}\n{BODY_C}")
    assert r["action"] == "mirar-tono" and r["fix"] == 0
    assert "Mira cuál de los dos es el bueno" in r["text"]


def test_sin_nada():
    assert t.tone_check(score("C"), "", 0, "") is None


def test_notas():
    # K:Eb: B, E y A son bemoles; el becuadro vale hasta la barra.
    assert t.abc_note_pcs("K:Eb\nB E =A A | A", 3) == [10, 3, 9, 9, 8]


def test_report(tmp=None):
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        songs = Path(d) / "songs"
        cat = songs / "N. Navidad"
        cat.mkdir(parents=True)
        (cat / "01.bien.cho").write_text(
            f"{{title: Bien}}\n{{key: G}}\n{{start_of_abc: Violín}}\n{score('G')}\n{{end_of_abc}}\n",
            encoding="utf-8")
        (cat / "02.mal.cho").write_text(
            f"{{title: Mal}}\n{{key: G}}\n{{capo: 3}}\n{{start_of_abc: Trompeta}}\n{score('Bb')}\n{{end_of_abc}}\n",
            encoding="utf-8")
        (cat / "03.sin.cho").write_text("{title: Sin}\n[G]Hola\n", encoding="utf-8")
        rows = t.report(songs)
        assert [r["title"] for r in rows] == ["Mal"]
        assert rows[0]["bad"] == 1 and rows[0]["path"] == "songs/N. Navidad/02.mal.cho"
        assert [r["title"] for r in t.report(songs, all_too=True)] == ["Bien", "Mal"]


if __name__ == "__main__":
    fails = 0
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print("ok  ", name)
            except AssertionError as e:
                fails += 1
                print("FAIL", name, e)
    sys.exit(1 if fails else 0)
