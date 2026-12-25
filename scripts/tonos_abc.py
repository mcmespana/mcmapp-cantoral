"""🎼 Revisión de tono de las partituras ABC de los `.cho`.

La regla (`scripts/admin/README.md`, «En qué tono se guarda»): una partitura
se guarda en el **tono de los acordes** (lo que pisa la guitarra, como si no
hubiera cejilla) y en **nota real** (no la de la trompeta en Si♭). La app le
suma después el tono, la cejilla y el instrumento de cada uno. Así, si mañana
la cejilla 3 pasa a ser la 4, no hay que reescribir nada.

Esto mira la **armadura** (`K:`) de cada partitura contra el tono de los
acordes y, si no cuadra, dice por qué parece que está así (en lo que suena con
la cejilla, para trompeta en Si♭…) y cuánto hay que moverla. Se compara la
armadura, no la tónica (La menor = Do mayor). El tono «de verdad» son los
acordes: si el `{key:}` no cuadra con ellos, también se avisa.

Lo mismo que `utils/abcToneCheck.ts` de MCM Cantoral y `abcToneCheck` de
`admin/static/partituras.js`, con los mismos casos (`test_tonos_abc.py`).

    python scripts/tonos_abc.py            # las que están mal
    python scripts/tonos_abc.py --todas    # todas, también las que están bien
    python scripts/tonos_abc.py --json

En el admin: 🎼 «Tonos de las partituras» en el inicio (`/api/abc/tonos`).
Solo lee: arreglarlas se hace en el editor (pestaña 🎼, botones −½ tono / +½ tono).
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

LETTER_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
ES_LETTER = {"do": "C", "re": "D", "mi": "E", "fa": "F", "sol": "G", "la": "A", "si": "B"}
MODE_TO_MAJOR = {"": 0, "maj": 0, "ion": 0, "m": 3, "min": 3, "aeo": 3,
                 "dor": 10, "phr": 8, "lyd": 7, "mix": 5, "loc": 1}
ES_MAJOR = ["Do", "Re♭", "Re", "Mi♭", "Mi", "Fa", "Fa♯", "Sol", "La♭", "La", "Si♭", "Si"]
ES_MINOR = ["Do", "Do♯", "Re", "Mi♭", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "Si♭", "Si"]
DIATONIC = {0: "maj", 2: "min", 4: "min", 5: "maj", 7: "maj", 9: "min", 11: "dim"}

START_RX = re.compile(r"^\s*\{\s*(?:start_of_abc|soa)\b\s*(?::\s*(.*?))?\s*\}\s*$", re.I)
END_RX = re.compile(r"^\s*\{\s*(?:end_of_abc|eoa)\s*\}\s*$", re.I)


def wrap12(n: int) -> int:
    """−6…+5: el camino corto."""
    return (n + 6) % 12 - 6


def parse_key(name: str | None) -> dict | None:
    """«G», «Am», «Bb», «Ddor», «Sol», «Si♭» → {pc, minor, major}; None si no."""
    k = (name or "").strip().replace("♯", "#").replace("♭", "b")
    if not k:
        return None
    m = re.match(r"^(do|re|mi|fa|sol|la|si)([#b]?)\s*(.*)$", k, re.I)
    if m:
        letter = ES_LETTER[m.group(1).lower()]
    else:
        m = re.match(r"^([A-G])([#b]?)\s*(.*)$", k)
        if not m:
            return None
        letter = m.group(1)
    acc = {"#": 1, "b": -1}.get(m.group(2), 0)
    pc = (LETTER_PC[letter] + acc) % 12
    rest = m.group(3).strip()
    if re.match(r"^maj", rest, re.I):
        mode = "maj"
    elif re.match(r"^m(?!aj)", rest) or re.match(r"^min", rest, re.I):
        mode = "m"
    else:
        mm = re.match(r"^(ion|aeo|dor|phr|lyd|mix|loc)", rest, re.I)
        mode = mm.group(1).lower() if mm else ""
    return {"pc": pc, "minor": mode in ("m", "aeo"), "major": (pc + MODE_TO_MAJOR[mode]) % 12}


def key_label(pc: int, minor: bool) -> str:
    return (ES_MINOR[pc % 12] + "m") if minor else ES_MAJOR[pc % 12]


def abc_key_of(abc: str) -> str:
    m = re.search(r"^\s*K:\s*([^%\n]*)", abc, re.M)
    return m.group(1).strip() if m else ""


def abc_blocks(content: str) -> list[dict]:
    """Las partituras del `.cho`: {label, abc, start, end} (líneas, desde 0)."""
    out, cur = [], None
    for i, line in enumerate((content or "").split("\n")):
        if cur is None:
            m = START_RX.match(line)
            if m:
                cur = {"label": (m.group(1) or "").strip(), "start": i, "body": []}
            continue
        if END_RX.match(line):
            out.append({"label": cur["label"], "abc": "\n".join(cur["body"]),
                        "start": cur["start"], "end": i})
            cur = None
            continue
        cur["body"].append(line)
    return out


def song_chords(content: str) -> list[str]:
    """Los acordes `[X]` de la letra (no los de dentro de las partituras)."""
    out, in_abc = [], False
    for line in (content or "").split("\n"):
        if not in_abc and re.match(r"^\s*\{\s*(?:start_of_abc|soa)\b", line, re.I):
            in_abc = True
            continue
        if in_abc:
            if END_RX.match(line):
                in_abc = False
            continue
        if re.match(r"^\s*\{", line):
            continue
        out += [c.strip() for c in re.findall(r"\[([^\]]+)\]", line)]
    return out


def _chord_info(chord: str):
    # «(Em)», de paso: cuenta como el acorde que lleva dentro.
    chord = re.sub(r"^\((.+)\)$", r"\1", chord)
    m = re.match(r"^([A-G])([#b]?)(.*)$", chord.replace("♯", "#").replace("♭", "b"))
    if not m:
        return None
    rest = m.group(3).split("/")[0]
    if re.match(r"^(dim|°|o(?![a-z]))", rest):
        q = "dim"
    elif re.match(r"^m(?!aj)", rest):
        q = "min"
    elif re.match(r"^(5|sus)", rest):
        q = "any"
    else:
        q = "maj"
    root = (LETTER_PC[m.group(1)] + {"#": 1, "b": -1}.get(m.group(2), 0)) % 12
    return root, q


def chord_key_scores(chords: list[str]) -> list[int]:
    infos = [x for x in (_chord_info(c) for c in chords) if x]

    def tonic(c, t, w):
        if not c or c[1] == "dim":
            return 0
        rel = (c[0] - t) % 12
        return w if (rel == 0 and c[1] != "min") or (rel == 9 and c[1] != "maj") else 0

    scores = []
    for t in range(12):
        s = 0
        for root, q in infos:
            want = DIATONIC.get((root - t) % 12)
            if want:
                s += 2 if q in (want, "any") else 0
        last = infos[-1] if infos else None
        first = infos[0] if infos else None
        scores.append(s + tonic(last, t, 4) + tonic(first, t, 2))
    return scores


def chord_key(chords: list[str]) -> dict | None:
    if len([c for c in chords if _chord_info(c)]) < 4:
        return None
    scores = chord_key_scores(chords)
    best = 0
    for i, s in enumerate(scores):
        if s > scores[best]:
            best = i
    return {"major": best, "scores": scores}


def _fifths(major: int) -> int:
    return wrap12(major * 7)


def abc_note_pcs(abc: str, major: int) -> list[int]:
    """Las notas que suenan (0 = Do), con la armadura y las alteraciones del compás."""
    f = _fifths(major)

    def sig(letter):
        if f > 0 and letter in "FCGDAEB"[:f]:
            return 1
        if f < 0 and letter in "BEADGCF"[:-f]:
            return -1
        return 0

    acc_of = {"^^": 2, "^": 1, "__": -2, "_": -1, "=": 0}
    lines = [l for l in abc.split("\n")
             if not re.match(r"^\s*[A-Za-z]:", l) and not re.match(r"^\s*%", l)]
    music = "\n".join(lines)
    music = re.sub(r'"[^"]*"', " ", music)
    music = re.sub(r"![^!]*!", " ", music)
    music = re.sub(r"\[[A-Za-z]:[^\]]*\]", " ", music)
    out, bar = [], {}
    for m in re.finditer(r"(\|)|(\^\^|\^|__|_|=)?([A-Ga-g])", music):
        if m.group(1):
            bar = {}
            continue
        letter = m.group(3).upper()
        if m.group(2) is not None:
            bar[letter] = acc_of[m.group(2)]
        out.append((LETTER_PC[letter] + bar.get(letter, sig(letter))) % 12)
    return out


MAJOR_SCALE = (0, 2, 4, 5, 7, 9, 11)


def _fit(pcs: list[int], major: int) -> int:
    return sum(1 for p in pcs if (p - major) % 12 in MAJOR_SCALE)


def song_tone_ref(song_key: str | None, content: str | None) -> dict | None:
    """El tono de los acordes con que se compara: el `{key:}` o, si no cuadra, el de los acordes."""
    declared = parse_key(song_key)
    guess = chord_key(song_chords(content or ""))
    if not declared:
        return {"major": guess["major"], "minor": False} if guess else None
    if (guess and guess["major"] != declared["major"]
            and guess["scores"][declared["major"]] < guess["scores"][guess["major"]] * 0.8):
        chords_pc = guess["major"] + 9 if declared["minor"] else guess["major"]
        return {"major": guess["major"], "minor": declared["minor"],
                "declared": declared["major"],
                "key_mismatch": {"declared": key_label(declared["pc"], declared["minor"]),
                                 "chords": key_label(chords_pc, declared["minor"])}}
    return {"major": declared["major"], "minor": declared["minor"], "declared": declared["major"]}


def _semis(n: int) -> str:
    return f"{abs(n)} {'semitono' if abs(n) == 1 else 'semitonos'}"


def tone_check(abc: str, song_key: str | None, capo, content: str | None = None) -> dict | None:
    """¿Está la partitura en el tono de los acordes? None si no hay con qué comparar.

    `action`: 'none' | 'transpose' (moverla `fix` semitonos) | 'armadura'
    (las notas ya casan con los acordes: solo está mal el K:) | 'mirar-tono'
    (su armadura es la del `{key:}` pero los acordes dicen otro: no se adivina).
    """
    ref = song_tone_ref(song_key, content)
    if not ref:
        return None
    k_name = abc_key_of(abc)
    no_key = not k_name
    k = None if no_key else parse_key(k_name)
    if not no_key and not k:
        return None  # K:none, percusión…
    wk = k or {"pc": 0, "minor": False, "major": 0}
    off = wrap12(wk["major"] - ref["major"])
    try:
        c = max(0, int(capo or 0))
    except (TypeError, ValueError):
        c = 0
    km = ref.get("key_mismatch")
    reasons, action = [], "none"
    if off:
        pcs = abc_note_pcs(abc, wk["major"])
        if pcs and _fit(pcs, ref["major"]) >= _fit(pcs, wk["major"]):
            action = "armadura"
        elif km and wk["major"] == ref.get("declared"):
            action = "mirar-tono"
        else:
            action = "transpose"
            if c and off == wrap12(c):
                reasons.append("sonando")
            if off == 2:
                reasons.append("sib")
            if c and off == wrap12(c + 2):
                reasons.append("sonando+sib")
            if off == -3:
                reasons.append("mib")
            if c and off == wrap12(c - 3):
                reasons.append("sonando+mib")
    minor = wk["minor"]
    written = key_label(wk["pc"], minor)
    expected = key_label(ref["major"] + 9 if minor else ref["major"], minor)
    why_txt = {
        "sonando": f"parece escrita en lo que suena con la cejilla {c}",
        "sib": "parece escrita para trompeta o clarinete en Si♭",
        "sonando+sib": f"parece escrita en lo que suena con la cejilla {c} y para trompeta en Si♭",
        "mib": "parece escrita para saxo alto en Mi♭",
        "sonando+mib": f"parece escrita en lo que suena con la cejilla {c} y para saxo alto en Mi♭",
    }
    if off == 0:
        text = f"En {written}, el tono de los acordes."
    elif action == "armadura":
        text = (f"La armadura dice {written}, pero las notas ya casan con {expected} "
                "(el tono de los acordes): revisa solo el K:, no la muevas.")
    elif action == "mirar-tono":
        text = (f"Está en {written}, como dice el {{key:}}, pero los acordes parecen estar "
                f"en {expected}. Mira cuál de los dos es el bueno antes de moverla.")
    else:
        why = f" ({'; o '.join(why_txt[r] for r in reasons)})" if reasons else ""
        text = (f"Está en {written} y debería estar en {expected}{why}. "
                f"{'Súbela' if off < 0 else 'Bájala'} {_semis(off)}.")
    if no_key:
        text += " No lleva K: (se lee como Do)."
    if km and action != "mirar-tono":
        text += (f" Ojo: el {{key:}} dice {km['declared']} pero los acordes "
                 f"están en {km['chords']}: corrige el {{key:}}.")
    return {"ok": off == 0 and not km, "action": action, "written": written,
            "expected": expected, "off": off,
            "fix": -off if action == "transpose" else 0, "reasons": reasons,
            "no_key": no_key, "key_mismatch": km, "text": text}


def _meta(content: str, name: str) -> str:
    m = re.search(r"^\s*\{\s*" + name + r"\s*:\s*(.*?)\s*\}\s*$", content, re.M | re.I)
    return m.group(1) if m else ""


def check_song(content: str) -> list[dict]:
    """Cada partitura de un `.cho` con su revisión."""
    key, capo = _meta(content, "key"), _meta(content, "capo")
    out = []
    for i, b in enumerate(abc_blocks(content)):
        r = tone_check(b["abc"], key, capo, content)
        out.append({"index": i, "label": b["label"], "line": b["start"] + 1,
                    "check": r})
    return out


def report(songs_dir: Path, all_too: bool = False) -> list[dict]:
    """Las canciones con partituras: [{path (desde la raíz del repo, «songs/…»), title, key, capo, bad, scores}]."""
    rows = []
    for p in sorted(songs_dir.glob("*/*.cho")):
        text = p.read_text(encoding="utf-8")
        if "start_of_abc" not in text and "{soa" not in text:
            continue
        scores = check_song(text)
        if not scores:
            continue
        bad = [s for s in scores if s["check"] and not s["check"]["ok"]]
        if not bad and not all_too:
            continue
        rows.append({
            "path": str(p.relative_to(songs_dir.parent)),
            "title": _meta(text, "title") or p.stem,
            "key": _meta(text, "key"),
            "capo": _meta(text, "capo"),
            "bad": len(bad),
            "scores": scores,
        })
    return rows


def main(argv: list[str]) -> int:
    songs = Path(__file__).resolve().parent.parent / "songs"
    rows = report(songs, all_too="--todas" in argv)
    if "--json" in argv:
        print(json.dumps(rows, ensure_ascii=False, indent=2))
        return 0
    if not rows:
        print("🎼 Todas las partituras están en el tono de los acordes.")
        return 0
    for r in rows:
        capo = f", cejilla {r['capo']}" if r["capo"] and r["capo"] != "0" else ""
        print(f"\n{r['path']} ({{key: {r['key'] or '—'}}}{capo})")
        for s in r["scores"]:
            c = s["check"]
            mark = "·" if c is None else ("✓" if c["ok"] else "⚠")
            txt = "sin tono con que comparar" if c is None else c["text"]
            print(f"  {mark} {s['label'] or 'Partitura'} (línea {s['line']}): {txt}")
    print(f"\n{sum(r['bad'] for r in rows)} partitura(s) a revisar.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
