#!/usr/bin/env python3
"""Builds src/lib/board-topics.json from the "GCSE Revision Checklists" Word file.

Usage: pandoc checklists.docx -t markdown -o checklists.md
       python3 scripts/build-board-topics.py checklists.md
"""
import json, re, sys
from pathlib import Path

BOARD_ORDER = ["AQA", "Edexcel", "OCR", "Eduqas"]


def clean(t):
    t = re.sub(r"\\([\[\]'~^*.&])", r"\1", t)
    return re.sub(r"\s+", " ", t.replace("---", "—").replace("--", "–")).strip()


def sections(md):
    """[(heading, [(bullet title, bullet body)])]"""
    out, bullet = [], None
    for line in md.splitlines():
        h = re.match(r"^#{1,2} (.+)$", line)
        if h:
            out.append([clean(h.group(1)), []])
            bullet = None
        elif line.startswith("-   ") and out:
            bullet = [line[4:]]
            out[-1][1].append(bullet)
        elif bullet is not None and line.startswith("    "):
            bullet.append(line.strip().lstrip(">").strip())
        elif line.strip():
            bullet = None
    result = []
    for heading, bullets in out:
        parsed = []
        for b in bullets:
            m = re.match(r"^\*\*(.+?):\*\*\s*(.*)$", clean(" ".join(b)))
            if not m:
                raise SystemExit(f"Unreadable bullet under {heading}: {b[0]}")
            parsed.append((m.group(1), m.group(2)))
        result.append((heading, parsed))
    return result


def split(text, seps):
    """Splits on any separator that is not inside brackets."""
    parts, depth, cur, i = [], 0, "", 0
    while i < len(text):
        c = text[i]
        depth += c in "([" 
        depth -= c in ")]"
        hit = next((s for s in seps if depth == 0 and text.startswith(s, i)), None)
        if hit:
            parts.append(cur)
            cur, i = "", i + len(hit)
        else:
            cur += c
            i += 1
    parts.append(cur)
    return [p.strip() for p in parts if p.strip()]


def sentences(text):
    safe = re.sub(r"\b(e\.g|i\.e|vs|incl|c|St|d\.p|s\.f)\.", lambda m: m.group(0).replace(".", "\x00"), text)
    return [s.replace("\x00", ".") for s in split(safe, [". "])]


def balanced(text):
    depth = 0
    for c in text:
        depth += (c == "(") - (c == ")")
        if depth < 0:
            return False
    return depth == 0


def element(raw, higher=False):
    s = raw.strip().rstrip(".").strip()
    s = re.sub(r"^(and|or) ", "", s, flags=re.I)
    if s.startswith("[H]"):
        higher, s = True, s[3:].strip()
    if s.endswith("[H]"):
        higher, s = True, s[:-3].strip()
    s = s.replace("[H] ", "Higher: ").replace("[H]", "(Higher)")
    label, detail = s, ""
    m = re.match(r"^([^()]{4,}?) \((.*)\)$", s)
    if m and balanced(m.group(2)) and not re.match(r"^(Q\d|DR P|1 of)", s):
        label, detail = m.group(1), m.group(2)
    # Leave formulae ("y = mx + c") and names like "iOS" as written.
    if not re.match(r"^([a-z]+[A-Z]|[a-z][^a-z ]| *[a-z] )", label):
        label = label[0].upper() + label[1:]
    e = {"label": label, "detail": detail}
    if higher:
        e["higher"] = True
    return e


def unit(title, elements, choose=None):
    title = re.sub(r"^\d+\. ", "", title)
    u = {"unit": title, "elements": elements}
    if choose if choose is not None else "choose" in title:
        u["choose"] = True
    return u


def plain_unit(title, body):
    seps = [";"] if len(split(body, [";"])) > 1 else [","]
    # Lines that are one task or activity, where commas list options rather than topics.
    if title == "Active Citizenship Action" or title == "Specialist Technical Principles":
        return unit(title, [element(body)])
    if "Writing" in title or "Prose —" in title:
        seps = [";"]
    if title == "Grammar Mastery":
        seps = [";", ","]
    if "choose" in title:
        seps = seps + [" OR "]
    if title == "Exam Focus":
        return unit(title, [element(s) for s in sentences(body)])
    items = [p for s in sentences(body) for p in split(s, seps)]
    els = [element(p) for p in items if not p.startswith("(Note")]
    notes = [p for p in items if p.startswith("(Note")]
    u = unit(title, els)
    if notes:
        u["note"] = " ".join(n.strip("()").removeprefix("Note: ") for n in notes).rstrip(")")
    paper = re.match(r"^(Paper \d|Component \d+)\b", title)
    if paper:
        for e in u["elements"]:
            if re.match(r"^Q\d", e["label"]):
                e["label"] = f"{paper.group(1)} {e['label']}"
    return u


def maths_unit(title, body):
    out, higher = [], False
    for p in split(body.rstrip("."), [";", ","]):
        higher = higher or p.startswith("[H]")
        out.append(element(p, higher))
    return unit(title, out)


def science_units(science, body):
    """"Cells (a, b; [T] c); ..." becomes one unit per group, one line per item."""
    units = []
    for group in split(body.rstrip("."), [";"]):
        m = re.match(r"^(\[[HT]\] )?([^(]+?) \((.*)\)$", group)
        if not m:
            raise SystemExit(f"Unreadable science group: {group}")
        tag, name, inner = m.group(1) or "", m.group(2), m.group(3)
        els = []
        for segment in split(inner, [";"]):
            triple = "T" in tag
            rest_higher = False
            for item in split(segment.replace(" & [H]", ", [H]"), [","]):
                higher = rest_higher
                if item.startswith("[T]"):
                    triple, item = True, item[3:].strip()
                if item.startswith("[H]"):
                    higher, item = True, item[3:].strip()
                    # The one tag that covers the rest of its list, not just the next item.
                    rest_higher = item.startswith("Fleming")
                e = element(item, higher)
                e["label"] = f"{name}: {item}"
                e["detail"] = ""
                if triple:
                    e["triple"] = True
                els.append(e)
        units.append(unit(f"{science}: {name}", els))
    return units


def build(md):
    data = {}
    secs = sections(md)

    def put(subject, board, code, exam, units=None, **extra):
        entry = {"code": code, "exam": exam, **extra}
        if units is not None:
            entry["units"] = units
        data.setdefault(subject, {})[board] = entry

    def head(heading):
        name, _, rest = heading.partition(" — ")
        return name, rest

    def board_key(text):
        for key, word in (("Eduqas", "Eduqas"), ("Eduqas", "WJEC"), ("Edexcel", "Edexcel"), ("OCR", "OCR"), ("AQA", "AQA")):
            if word in text:
                return key
        raise SystemExit(f"No board in {text}")

    def code_of(text):
        m = re.search(r"\(([^()]*)\)\s*$", text)
        return m.group(1) if m else ""

    def info(bullets):
        return " ".join(f"{b}" if t.startswith("Exam Format") else f"{t}: {b}"
                        for t, b in bullets if t.startswith("Exam Format") or t == "Core AOs")

    content = lambda bullets: [(t, b) for t, b in bullets if not t.startswith("Exam Format") and t not in ("Core AOs", "Awarding Bodies")]

    rename = {"Business Studies": "Business", "Maths": "Mathematics", "Physical Education": "Physical Education (Full Course)", "Design & Technology (D&T)": "Design & Technology"}
    sciences = {"Biology": "Biology", "Chemistry": "Chemistry", "Physics": "Physics"}

    for heading, bullets in secs:
        name, rest = head(heading)
        name = rename.get(name, name)
        if not bullets:
            continue

        if name == "Mathematics":
            b = board_key(rest)
            if b == "AQA":
                put(name, b, code_of(rest), info(bullets), [maths_unit(t, x) for t, x in content(bullets)])
            else:
                put(name, b, code_of(rest), info(bullets), sameAs="AQA")

        elif name == "Science":
            b = board_key(rest)
            practicals = {"AQA": "AQA Required Practicals", "Edexcel": "Edexcel Core Practicals",
                          "OCR": "OCR Practical Activity Groups (PAGs)", "Eduqas": "Eduqas Specified Practicals"}[b]
            exam = info(bullets)
            codes = {"AQA": ("8464", "8461", "8462", "8463"), "Edexcel": ("1SC0", "1BI0", "1CH0", "1PH0"),
                     "OCR": ("J250 / J260", "J247", "J248", "J249"), "Eduqas": ("", "", "", "")}[b]
            targets = ["Combined Science (Trilogy / Double Award)", *sciences]
            if b == "AQA":
                per = {t: science_units(t, x) for t, x in content(bullets) if t in sciences}
                for i, subject in enumerate(targets):
                    if i == 0:
                        units = [{**u, "elements": [e for e in u["elements"] if not e.get("triple")]}
                                 for s in sciences for u in per[s]]
                        units = [u for u in units if u["elements"]]
                    else:
                        units = [{**u, "elements": [{k: v for k, v in e.items() if k != "triple"} for e in u["elements"]]}
                                 for u in per[subject]]
                    put(subject, b, codes[i], exam, units, practicals=practicals)
            else:
                for i, subject in enumerate(targets):
                    put(subject, b, codes[i], exam, sameAs="AQA", practicals=practicals)

        elif name == "Modern Foreign Languages (MFL): French, German, Spanish, & Italian":
            d = dict(bullets)
            skills = d["Exam Format (4 Skills — 25% each, Foundation 1–5 & Higher 4–9)"]
            units = [plain_unit("Exam skills", skills),
                     plain_unit("Core themes", re.sub(r"\(\d\) ", "", d["3 Reformed Core Themes"])),
                     plain_unit("Grammar Mastery", d["Grammar Mastery"])]
            exam = "4 skills, 25% each. Foundation (1–5) and Higher (4–9)."
            # OCR no longer offers GCSE French, German or Spanish, so it is not listed.
            boards = {"French": {"AQA": "8652", "Edexcel": "1FR1", "Eduqas": ""},
                      "German": {"AQA": "8662", "Edexcel": "1GN1", "Eduqas": ""},
                      "Spanish": {"AQA": "8692", "Edexcel": "1SP1", "Eduqas": ""},
                      "Italian": {"AQA": "8633", "Edexcel": "1IN0"}}
            for subject, codes in boards.items():
                for i, (b, code) in enumerate(codes.items()):
                    put(subject, b, code, exam, units if i == 0 else None, **({} if i == 0 else {"sameAs": "AQA"}))
            data["Modern Foreign Languages (MFL)"] = data["French"]

        elif name == "Ancient Languages: Latin & Classical Greek":
            latin = [plain_unit("Language (50%)", "unseen translation & comprehension using DVL; declensions 1–5; conjugations 1–4; tenses; participles; indirect statement; subjunctive; gerundives"),
                     plain_unit("Literature (25% prose, 25% verse)", "Prose Literature (set texts e.g. Tacitus, Pliny, Caesar); Verse Literature (set texts e.g. Virgil, Ovid, Catullus) or Literature & Culture")]
            greek = [plain_unit("Language (50%)", "unseen translation & comprehension using DVL"),
                     plain_unit("Literature (25% prose, 25% verse)", "Prose Literature; Verse Literature or Literature & Culture")]
            exam = "50% Language, 25% Prose Literature, 25% Verse Literature (or Literature & Culture)."
            put("Latin", "OCR", "J282", exam, latin)
            put("Latin", "Eduqas", "C990QS", exam, sameAs="OCR")
            put("Classical Greek", "OCR", "J292", exam, greek)
            data["Ancient Languages"] = data["Latin"]

        elif " — " in heading and name != "Music":
            # "Subject — Board (code)", possibly listing several boards that share one list.
            if name.startswith("Statistics"):
                name, rest = "Statistics", "AQA (8382), Pearson Edexcel (1ST0)"
            listed = split(rest.replace(", & ", ", ").replace(" & ", ", "), [","])
            exam = info(bullets)
            units = []
            for t, x in content(bullets):
                if name == "Psychology" and x.startswith("Research methods (compulsory)"):
                    head_, options = x.split(" options from: ")
                    units.append(unit(t, [element("Research methods (compulsory)")]))
                    units.append(unit(f"{t}: options (choose 2)", [element(o) for o in split(options.rstrip("."), [","])]))
                elif name == "Geography" and t == "Core Physical Geography":
                    units.append(plain_unit(t, x))
                else:
                    units.append(plain_unit(t, x))
            first = None
            for item in listed:
                b = board_key(item)
                if b in data.get(name, {}) and len(listed) > 1:
                    continue  # Edexcel A/B, OCR A/B and Eduqas A/B share one list
                if first is None:
                    put(name, b, code_of(item), exam, units)
                    first = b
                else:
                    put(name, b, code_of(item), exam, sameAs=first)

        elif name.startswith("Music"):
            pass
        else:
            raise SystemExit(f"Unhandled section: {heading}")

    # Music: shared theory plus each board's own areas of study.
    heading, bullets = next((h, b) for h, b in secs if h.startswith("Music"))
    d = dict(bullets)
    theory = plain_unit("Core Theory", d["Core Theory"].replace("), tonality", "); tonality").replace("; tonality, ", "; tonality; ").replace("cadences, time/key signatures, musical devices, treble/bass clef, dictation", "cadences; time/key signatures; musical devices; treble/bass clef; dictation"))
    areas = dict(re.findall(r"(AQA|Edexcel|OCR|Eduqas) \(([^)]*)\)", d["Board Areas of Study"]))
    for b, code in zip(BOARD_ORDER, ("8271", "1MU0", "J536", "C660QS")):
        put("Music", b, code, info(bullets), [unit("Areas of study", [element(a) for a in split(areas[b], [","])]), theory])

    # English Literature: one unit per set text (see english_literature_detail.py), and the
    # Eduqas texts and anthology updated for summer 2025 onwards.
    import english_literature_detail as eng
    if "English Literature" in data:
        if "AQA" in data["English Literature"]:
            units = data["English Literature"]["AQA"]["units"]
            rest = [u for u in units if not u["unit"].startswith("Paper 1")]
            data["English Literature"]["AQA"]["units"] = eng.aqa_paper1_units() + rest
        if "Eduqas" in data["English Literature"]:
            entry = data["English Literature"]["Eduqas"]
            swaps = {"Henry V": "Twelfth Night", "Never Let Me Go": "Boys Don't Cry", "A Taste of Honey": "Leave Taking"}
            text = json.dumps(entry, ensure_ascii=False)
            for old, new in swaps.items():
                text = text.replace(old, new)
            entry.clear(); entry.update(json.loads(text))
            for u in entry["units"]:
                if u["unit"].startswith("Component 1 Sec B"):
                    u["unit"] = "Component 1 Sec B — Poetry Anthology (all 15 poems)"
                    u["elements"] = [{"label": t, "detail": ""} for t in eng.EDUQAS_ANTHOLOGY]
                    u["note"] = "The anthology is studied in full. It is examined for the last time in summer 2026 and replaced in summer 2027."

    # Lines must be unique within a list: ratings are saved against the line's text.
    for boards in data.values():
        for entry in boards.values():
            seen = {}
            for u in entry.get("units", []):
                for e in u["elements"]:
                    seen.setdefault(e["label"].lower(), []).append((u, e))
            for dupes in seen.values():
                if len(dupes) > 1:
                    for u, e in dupes:
                        e["label"] = f"{e['label']} — {re.sub(r' *[(].*', '', u['unit'])}"
    return {s: {b: data[s][b] for b in BOARD_ORDER if b in data[s]} for s in sorted(data)}


if __name__ == "__main__":
    md = Path(sys.argv[1]).read_text()
    out = Path(__file__).resolve().parent.parent / "src/lib/board-topics.json"
    out.write_text(json.dumps(build(md), ensure_ascii=False, indent=1) + "\n")
    print("Wrote", out)
