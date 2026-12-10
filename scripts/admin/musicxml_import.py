"""MusicXML → ABC para la pestaña 🎼 Partitura del admin.

Lo que exportan los programas de partituras (MuseScore, Finale, Sibelius,
Dorico, Noteflight…: «Exportar → MusicXML», `.musicxml`/`.xml` o el comprimido
`.mxl`) pasado al ABC del bloque `{start_of_abc: …}`: una parte (un
instrumento) y los compases que se elijan. Es para riffs, intros y solos, no
para orquestas: una voz por parte (la primera, o la que se pida) y lo que sobre
se deja fuera sin romper nada.

Qué entiende: notas y silencios con su duración (puntillos, ligaduras,
tresillos y demás grupos), acordes de notas, alteraciones (las escribe solo
cuando la armadura y el compás no las ponen ya), cambios de armadura y de
compás, repeticiones, tempo y los cifrados de acordes (`<harmony>`, que salen
encima como en la hoja). Las notas de adorno se saltan.

Las notas se copian **como están escritas** (una parte de trompeta en Si♭
sale en Si♭); `parts()` dice cuánto transporta cada parte y el admin la pasa a
la nota real y al tono de los acordes al ponerla (`static/partituras.js`).

Puro, sin red ni Flask: `python scripts/admin/test_musicxml_import.py`.
"""
from __future__ import annotations

import io
import posixpath
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass, field
from fractions import Fraction

MAX_BYTES = 8 * 1024 * 1024
MEASURES_PER_LINE = 4


class MusicXmlError(ValueError):
    """El fichero no se puede leer como MusicXML (el mensaje es para el usuario)."""


# ── Lectura del fichero ────────────────────────────────────────────────────

def _strip_ns(root: ET.Element) -> ET.Element:
    for el in root.iter():
        if isinstance(el.tag, str) and "}" in el.tag:
            el.tag = el.tag.split("}", 1)[1]
    return root


def load(data: bytes, filename: str = "") -> ET.Element:
    """Bytes de un `.musicxml`/`.xml`/`.mxl` → el `<score-partwise>`."""
    if not data:
        raise MusicXmlError("El fichero está vacío.")
    if len(data) > MAX_BYTES:
        raise MusicXmlError("El fichero es demasiado grande (máximo 8 MB).")
    if data[:2] == b"PK":
        data = _from_mxl(data)
    elif filename.lower().endswith(".mid") or data[:4] == b"MThd":
        raise MusicXmlError(
            "Es un MIDI. Ábrelo en MuseScore (gratis) y exporta como MusicXML: "
            "el MIDI no dice cómo se escriben las notas ni dónde van los compases."
        )
    try:
        root = _strip_ns(ET.fromstring(data))
    except ET.ParseError as e:
        raise MusicXmlError(f"No es un MusicXML válido ({e}).") from None
    if root.tag == "score-timewise":
        raise MusicXmlError(
            "Es un MusicXML «timewise», que casi ningún programa usa. Expórtalo "
            "otra vez con la opción normal (partwise)."
        )
    if root.tag != "score-partwise":
        raise MusicXmlError("No parece una partitura MusicXML (falta <score-partwise>).")
    return root


def _from_mxl(data: bytes) -> bytes:
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise MusicXmlError("El .mxl está dañado (no se puede descomprimir).") from None
    names = z.namelist()
    path = None
    if "META-INF/container.xml" in names:
        try:
            c = _strip_ns(ET.fromstring(z.read("META-INF/container.xml")))
            rf = c.find(".//rootfile")
            if rf is not None:
                path = rf.get("full-path")
        except ET.ParseError:
            path = None
    if not path or path not in names:
        cands = [
            n for n in names
            if not n.startswith("META-INF/") and n.lower().endswith((".xml", ".musicxml"))
        ]
        if not cands:
            raise MusicXmlError("El .mxl no lleva ninguna partitura dentro.")
        path = cands[0]
    return z.read(posixpath.normpath(path))


# ── Partes ─────────────────────────────────────────────────────────────────

def parts(root: ET.Element) -> list[dict]:
    """Las partes (instrumentos): [{id, name, measures, voices, transpose}].

    `transpose`: semitonos de lo escrito a lo que suena (`<transpose>
    <chromatic>`: −2 en una trompeta en Si♭, −9 en un saxo alto; 0 si la parte
    no transporta). El admin lo usa para guardar la nota real."""
    names: dict[str, str] = {}
    for sp in root.iter("score-part"):
        pid = sp.get("id", "")
        nm = (sp.findtext("part-name") or "").strip()
        if not nm or nm.lower() in ("mus", "music"):
            nm = (sp.findtext("part-abbreviation") or "").strip() or pid
        names[pid] = nm
    out = []
    for p in root.findall("part"):
        pid = p.get("id", "")
        voices = sorted({(n.findtext("voice") or "1").strip() for n in p.iter("note")})
        chrom = (p.findtext("measure/attributes/transpose/chromatic") or "0").strip()
        try:
            transpose = int(float(chrom))
        except ValueError:
            transpose = 0
        out.append({
            "id": pid,
            "name": names.get(pid, pid),
            "measures": len(p.findall("measure")),
            "voices": voices or ["1"],
            "transpose": transpose,
        })
    return out


def title_of(root: ET.Element) -> str:
    for path in ("work/work-title", "movement-title"):
        t = (root.findtext(path) or "").strip()
        if t:
            return t
    return ""


# ── ABC ────────────────────────────────────────────────────────────────────

SHARPS = "FCGDAEB"
MAJOR = ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"]
MINOR = ["Abm", "Ebm", "Bbm", "Fm", "Cm", "Gm", "Dm", "Am", "Em", "Bm", "F#m", "C#m", "G#m", "D#m", "A#m"]
KIND = {
    "major": "", "minor": "m", "augmented": "aug", "diminished": "dim",
    "dominant": "7", "major-seventh": "maj7", "minor-seventh": "m7",
    "diminished-seventh": "dim7", "augmented-seventh": "aug7",
    "half-diminished": "m7b5", "major-minor": "m(maj7)", "major-sixth": "6",
    "minor-sixth": "m6", "dominant-ninth": "9", "major-ninth": "maj9",
    "minor-ninth": "m9", "suspended-second": "sus2", "suspended-fourth": "sus4",
    "power": "5",
}


def key_alters(fifths: int) -> dict[str, int]:
    """Alteración de cada nota en la armadura (fifths=1 → {'F': 1})."""
    alt = {s: 0 for s in "CDEFGAB"}
    if fifths > 0:
        for s in SHARPS[:fifths]:
            alt[s] = 1
    elif fifths < 0:
        for s in SHARPS[::-1][: -fifths]:
            alt[s] = -1
    return alt


def key_name(fifths: int, mode: str) -> str:
    i = max(-7, min(7, fifths)) + 7
    return (MINOR if mode == "minor" else MAJOR)[i]


def abc_len(units: Fraction) -> str:
    """Duración en unidades de L: (1/8) → lo que va detrás de la nota."""
    if units == 1:
        return ""
    if units.denominator == 1:
        return str(units.numerator)
    if units.numerator == 1:
        return "/" if units.denominator == 2 else f"/{units.denominator}"
    return f"{units.numerator}/{units.denominator}"


def abc_pitch(step: str, octave: int) -> str:
    if octave >= 5:
        return step.lower() + "'" * (octave - 5)
    return step.upper() + "," * (4 - octave)


ACC = {2: "^^", 1: "^", 0: "=", -1: "_", -2: "__"}


@dataclass
class _State:
    divisions: int = 1
    fifths: int = 0
    mode: str = "major"
    beats: str | None = None
    tempo: int | None = None
    measure_acc: dict[tuple[str, int], int] = field(default_factory=dict)


def to_abc(
    root: ET.Element,
    part_id: str | None = None,
    first: int = 1,
    last: int | None = None,
    voice: str | None = None,
    unit: Fraction = Fraction(1, 8),
) -> str:
    """La parte `part_id` (la primera si no se dice), compases `first`…`last`
    (posición, desde 1), como ABC con cabecera `X: M: L: [Q:] K:`."""
    part_list = root.findall("part")
    if not part_list:
        raise MusicXmlError("La partitura no tiene ninguna parte.")
    part = part_list[0]
    if part_id:
        part = next((p for p in part_list if p.get("id") == part_id), None)
        if part is None:
            raise MusicXmlError(f"No hay ninguna parte «{part_id}».")
    measures = part.findall("measure")
    if not measures:
        raise MusicXmlError("La parte no tiene compases.")
    last = len(measures) if last is None else max(1, min(last, len(measures)))
    first = max(1, min(first, last))
    if voice is None:
        v = next((n.findtext("voice") for n in part.iter("note") if n.find("rest") is None), None)
        voice = (v or "1").strip()

    st = _State()
    header: tuple[str, str, int | None] | None = None
    bars: list[str] = []
    for idx, m in enumerate(measures, start=1):
        inside = first <= idx <= last
        body, changes = _measure(m, st, voice, unit, emit=inside)
        if not inside:
            continue
        if header is None:
            header = (st.beats or "4/4", key_name(st.fifths, st.mode), st.tempo)
            changes = ""  # lo que haya cambiado ya va en la cabecera
        bars.append(changes + body)

    if header is None:
        raise MusicXmlError("No hay compases en ese tramo.")
    meter, key, tempo = header
    lines = ["X:1", f"M:{meter}", f"L:{unit.numerator}/{unit.denominator}"]
    if tempo:
        lines.append(f"Q:1/4={tempo}")
    lines.append(f"K:{key}")
    music: list[str] = []
    row: list[str] = []
    for i, b in enumerate(bars):
        row.append(b)
        if len(row) == MEASURES_PER_LINE or i == len(bars) - 1:
            music.append(" ".join(row))
            row = []
    text = "\n".join(music).rstrip()
    if text.endswith((":|", "|]")):
        pass  # ya cierra (repetición o doble barra final)
    elif text.endswith("|"):
        text = text[:-1].rstrip() + " |]"
    else:
        text += " |]"
    return "\n".join(lines + [text])


def _measure(m: ET.Element, st: _State, voice: str, unit: Fraction, emit: bool) -> tuple[str, str]:
    """Un compás → (música con su barra final, cambios de armadura/compás al empezar)."""
    st.measure_acc = {}
    changes = ""
    out: list[tuple[str, Fraction]] = []
    pending_chord = ""
    start_repeat = False
    end_bar = "|"
    events: list[ET.Element] = list(m)
    i = 0
    while i < len(events):
        el = events[i]
        tag = el.tag
        if tag == "attributes":
            d = el.findtext("divisions")
            if d and d.strip().isdigit() and int(d) > 0:
                st.divisions = int(d)
            k = el.find("key")
            if k is not None and k.findtext("fifths") is not None:
                f = int(k.findtext("fifths").strip())
                mode = (k.findtext("mode") or "major").strip()
                if (f, mode) != (st.fifths, st.mode):
                    st.fifths, st.mode = f, mode
                    changes += f"[K:{key_name(f, mode)}] "
            t = el.find("time")
            if t is not None:
                sym = t.get("symbol")
                beats, bt = t.findtext("beats"), t.findtext("beat-type")
                meter = "C" if sym == "common" else "C|" if sym == "cut" else (
                    f"{beats.strip()}/{bt.strip()}" if beats and bt else None)
                if meter and meter != st.beats:
                    st.beats = meter
                    changes += f"[M:{meter}] "
        elif tag == "direction" or tag == "sound":
            snd = el if tag == "sound" else el.find("sound")
            if snd is not None and snd.get("tempo") and st.tempo is None:
                try:
                    st.tempo = round(float(snd.get("tempo")))
                except ValueError:
                    pass
        elif tag == "harmony":
            pending_chord = _harmony(el)
        elif tag == "barline":
            rep = el.find("repeat")
            style = (el.findtext("bar-style") or "").strip()
            if rep is not None and rep.get("direction") == "forward":
                start_repeat = True
            elif rep is not None and rep.get("direction") == "backward":
                end_bar = ":|"
            elif style == "light-heavy":
                end_bar = "|]"
            elif style == "light-light":
                end_bar = "||"
        elif tag == "note":
            group = [el]
            while i + 1 < len(events) and events[i + 1].tag == "note" and events[i + 1].find("chord") is not None:
                i += 1
                group.append(events[i])
            tok, dur = _notes(group, st, voice, unit)
            if tok:
                if pending_chord:
                    tok = f'"{pending_chord}"' + tok
                    pending_chord = ""
                out.append((tok, dur))
        i += 1
    if not emit:
        return "", ""
    body = _beam(out, _beat(st.beats))
    if start_repeat:
        body = "|: " + body
    return body + " " + end_bar, changes


def _harmony(el: ET.Element) -> str:
    root = el.find("root")
    if root is None:
        return ""
    step = (root.findtext("root-step") or "").strip()
    alter = (root.findtext("root-alter") or "0").strip()
    acc = {"1": "#", "-1": "b"}.get(alter.split(".")[0], "")
    kind = (el.findtext("kind") or "major").strip()
    txt = el.find("kind").get("text") if el.find("kind") is not None else None
    name = step + acc + (txt if txt else KIND.get(kind, ""))
    bass = el.find("bass")
    if bass is not None:
        bs = (bass.findtext("bass-step") or "").strip()
        ba = {"1": "#", "-1": "b"}.get((bass.findtext("bass-alter") or "0").strip().split(".")[0], "")
        if bs:
            name += "/" + bs + ba
    return name


def _notes(group: list[ET.Element], st: _State, voice: str, unit: Fraction) -> tuple[str, Fraction]:
    """Una nota, un silencio o un acorde de notas → (token ABC, lo que dura en
    negras de verdad); ('', 0) si no es de la voz."""
    none = ("", Fraction(0))
    first = group[0]
    if (first.findtext("voice") or "1").strip() != voice:
        return none
    if first.find("grace") is not None or first.find("cue") is not None:
        return none
    dur_txt = first.findtext("duration")
    if not dur_txt:
        return none
    real = quarters = Fraction(int(dur_txt.strip()), st.divisions)
    tm = first.find("time-modification")
    tuplet = ""
    if tm is not None:
        actual = int(tm.findtext("actual-notes") or 1)
        normal = int(tm.findtext("normal-notes") or 1)
        # La duración escrita (sin el grupo); el «(3» la reparte.
        quarters = quarters * actual / normal
        tup = first.find("notations/tuplet")
        if tup is not None and tup.get("type") == "start":
            tuplet = f"({actual}" if normal in (2, 3) or actual in (2, 3) else f"({actual}:{normal}"
    length = abc_len(quarters / 4 / unit)

    if first.find("rest") is not None:
        return tuplet + "z" + length, real

    pitches = []
    tie = False
    for n in group:
        p = n.find("pitch")
        if p is None:
            continue
        step = (p.findtext("step") or "C").strip().upper()
        octave = int((p.findtext("octave") or "4").strip())
        alter = round(float((p.findtext("alter") or "0").strip()))
        current = st.measure_acc.get((step, octave), key_alters(st.fifths)[step])
        acc = ""
        if alter != current:
            acc = ACC.get(alter, "")
            st.measure_acc[(step, octave)] = alter
        pitches.append(acc + abc_pitch(step, octave))
        if any(t.get("type") == "start" for t in n.findall("tie")):
            tie = True
    if not pitches:
        return none
    core = pitches[0] if len(pitches) == 1 else "[" + "".join(pitches) + "]"
    return tuplet + core + length + ("-" if tie else ""), real


def _beat(meter: str | None) -> Fraction:
    """El pulso en negras: 1 en 4/4 y 3/4; 1,5 (negra con puntillo) en 6/8,
    9/8 y 12/8; 2 en 2/2."""
    if meter in (None, "C"):
        return Fraction(1)
    if meter == "C|":
        return Fraction(2)
    try:
        n, d = (int(x) for x in meter.split("/"))
    except ValueError:
        return Fraction(1)
    if d == 8 and n % 3 == 0 and n > 3:
        return Fraction(3, 2)
    return Fraction(4, d)


def _beam(tokens: list[tuple[str, Fraction]], beat: Fraction) -> str:
    """Las notas más cortas que una negra se escriben pegadas dentro de su
    pulso (así abcjs las une con su barra, «GA Bc»); lo demás, separado."""
    out = ""
    pos = Fraction(0)
    prev_short = False
    for tok, dur in tokens:
        short = dur < 1 and not tok.lstrip('"').startswith("z")
        same_beat = int(pos // beat) == int((pos + dur - Fraction(1, 64)) // beat)
        glue = short and prev_short and pos % beat != 0 and same_beat
        if out and not glue:
            out += " "
        out += tok
        prev_short = short
        pos += dur
    return out
