"""Gemini writes a creepy-mystery Roblox story SERIES (narrated, like the viral "Saturday Show" stories) -> skill/template/story.json.

One story = 4 parts (Part 1 -> 2 -> 3 -> 4 on consecutive daily runs). State lives in auto/series.json:
    {"series": null | {id, title, idea, rule, description, keys, boss, parts[4], world, theme, seed, hero, friend, crowd, done[]}, "part": 1..4}
  * no series yet / the last one is finished -> a brand-new premise (never reusing auto/used_topics.json) is written, part = 1
  * every run writes ONE part (same town, same hero + friend + giant "boss", same mystery); auto/upload.py advances "part"
    after a PUBLIC upload (a private test upload never burns a part) and, after Part 4, resets so the next run starts a new story
  * Parts 1-3 end on a cliffhanger, Part 4 pays everything off with a twist that loops back to the Part 1 hook.
Each part is a 60-90 s Short: curiosity hook -> unanswered questions -> something new/wrong every 2-3 lines -> cliffhanger.
ONE narrator tells it (auto/make_voice.py); the characters act silently. Every beat carries acting + camera cues (who is on camera,
shot, emote, reaction, giant boss visible or not, delivery) that skill/template/scenes/auto.js turns into animation, cuts and sound.
Env (testing only): NEW_SERIES=1 starts a fresh series, SERIES_PART=2 forces the part number.
"""
import json, os, random, re, time
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
T = ROOT / "skill" / "template"
USED = ROOT / "auto" / "used_topics.json"
STATE = ROOT / "auto" / "series.json"
used = json.loads(USED.read_text()) if USED.exists() else []
PARTS = 4

API = "https://generativelanguage.googleapis.com/v1beta"
FALLBACK_MODELS = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest", "gemini-pro-latest"]

def available_models():
    """Ask Google which models this key can actually use, so retired models (404) are never tried."""
    want = [m for m in [os.getenv("GEMINI_MODEL")] if m]
    try:
        r = requests.get(f"{API}/models", headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
                         params={"pageSize": 1000}, timeout=30)
        r.raise_for_status()
        names = [m["name"].split("/", 1)[-1] for m in r.json().get("models", [])
                 if "generateContent" in m.get("supportedGenerationMethods", [])]
        names = [n for n in names if n.startswith("gemini") and not any(x in n for x in
                 ("image", "tts", "audio", "live", "embedding", "vision", "exp", "preview", "thinking"))]
        def rank(n):  # prefer the "latest" aliases, then flash, then newest version
            v = re.findall(r"\d+\.\d+|\d+", n)
            return ("latest" not in n, "flash" not in n, "lite" in n, -float(v[0]) if v else 0)
        found = sorted(names, key=rank)
        if found:
            print("Gemini models available:", ", ".join(found[:6]))
            return want + [m for m in found if m not in want][:6]
    except Exception as e:
        print("Could not list Gemini models, using fallback list:", e)
    return want + [m for m in FALLBACK_MODELS if m not in want]

FACES = ["neutral", "smile", "oh", "scared", "shock", "sad", "happy", "laugh", "worried", "determined", "grin", "smirk", "angry", "scream", "freezing", "creepy"]
SHOCKED = ("shock", "scared", "scream", "oh", "freezing")
EMOTES = ["none", "freeze", "flinch", "fall", "panic", "smug", "hips", "point", "cheer"]
SHOTS = ("medium", "wide", "low", "face", "top")      # face = close-up + crash zoom, low = looking up (the giant), top = high view over the crowd
SUBJECTS = ("hero", "friend", "boss")                # who is on camera this beat
MOVES = ("none", "jump", "shake", "run")
CROWD = ("none", "gawk", "gasp", "cheer", "panic", "run")
DELIVERY = ("normal", "excited", "shout", "whisper", "sad")           # how the narrator reads the line (auto/make_voice.py)
WORDS_MIN, WORDS_MAX = 175, 250      # at ~1.2x speech this is about 60-90 seconds
MOODS = {1: "mystery", 2: "tense", 3: "tense", 4: "epic"}   # score mood per part (only used when no story.music file is set)

class Retry(Exception):
    """The draft is fixable: the message is fed back to Gemini on the next try."""

def words(s):
    return len(re.findall(r"[A-Za-z0-9']+", s))

# ------------------------------------------------------------------ Gemini plumbing
def gemini_json(prompt, validate):
    models = list(MODELS)
    note = ""          # feedback for the next try (e.g. story was too short)
    busy = 0           # how many 503/429 in a row
    for attempt in range(14):
        if not models:
            raise SystemExit("Gemini failed: no usable model for this API key")
        MODEL = models[attempt % len(models)]
        try:
            r = requests.post(
                f"{API}/models/{MODEL}:generateContent",
                headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
                json={"contents": [{"parts": [{"text": prompt + note}]}],
                      "generationConfig": {"responseMimeType": "application/json", "temperature": 1.0}},
                timeout=180)
            if r.status_code == 404:                      # model retired / not on this key: never try it again
                print(f"Gemini: {MODEL} not available (404), skipping it")
                models.remove(MODEL)
                continue
            if r.status_code in (429, 500, 503):          # Google overloaded: wait longer each time
                busy += 1
                wait = min(20 * 2 ** (busy - 1), 180) + random.uniform(0, 10)
                print(f"Gemini busy ({MODEL}): {r.status_code}, waiting {wait:.0f}s")
                time.sleep(wait)
                continue
            r.raise_for_status()
            busy = 0
            s = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
            validate(s)
            return s
        except Retry as e:
            note = f"\n\nIMPORTANT: {e}"
            print(f"Gemini retry ({MODEL}):", e)
            time.sleep(2)
        except Exception as e:
            print(f"Gemini retry ({MODEL}):", e)
            time.sleep(5)
    raise SystemExit("Gemini failed")

def pick(v, allowed, default):
    return v if v in allowed else default

def clean_sign(v, n=26):
    return re.sub(r"[^A-Za-z0-9 !?']", "", str(v or "")).strip().upper()[:n]

# ------------------------------------------------------------------ series state
def load_state():
    try:
        s = json.loads(STATE.read_text())
    except Exception:
        s = {}
    s.setdefault("series", None)
    s.setdefault("part", 1)
    return s

def save_state(s):
    STATE.write_text(json.dumps(s, indent=1))

BIBLE_PROMPT = """Invent an ORIGINAL creepy-mystery Roblox story SERIES for YouTube Shorts. It is posted as 4 Shorts on 4 consecutive days (Part 1 -> Part 4), so viewers must NEED to see the next part.
Style (do NOT copy any existing plot): bright, cheerful Roblox town where something is quietly WRONG - like a town show hosted by a GIANT smiling figure that loomes over everyone, a rule nobody explains, details that do not add up. Two small recurring kids: "hero" and "friend". One recurring giant antagonist: the "boss". The fear comes from mystery, wrongness and tension - no gore, no blood, no graphic violence, no real people, no brands.
Arc:
 Part 1 = a normal day, the hook, the first wrong detail, the kids notice what the crowd does not. Ends on a CLIFFHANGER reveal.
 Part 2 = they dig deeper, the rule/secret gets bigger, someone vanishes or changes. Ends on a CLIFFHANGER.
 Part 3 = the lowest point: the boss is closer, it looks hopeless, a twist changes what we thought we knew. Ends on a CLIFFHANGER.
 Part 4 = the truth is revealed, the kids outsmart the boss using a detail planted in Parts 1-3, a final twist loops back to the Part 1 hook.
The idea must be visual (things the camera can show) and different from every earlier idea.
Do not repeat any of these earlier ideas: {USED}
Return ONLY JSON:
{"title": "under 70 chars, a curiosity title that makes people click, e.g. a question or an unsettling statement", "idea": "one line premise", "rule": "2-4 word warning sign shown in the story, e.g. DONT CLAP", "description": "2 sentences, no spoilers beyond Part 1",
 "boss_name": "one or two words", "keys": ["words to highlight in the captions (6-12, lowercase)"],
 "parts": [{"summary": "what happens in this part (1-2 sentences)", "ending": "the exact last moment: the cliffhanger for Parts 1-3, the final twist for Part 4"}, ... exactly 4 items]}"""

def new_series(state):
    def check(s):
        assert isinstance(s.get("parts"), list) and len(s["parts"]) == PARTS and all(p.get("summary") for p in s["parts"]), "need exactly 4 parts with a summary"
        assert s.get("title") and s.get("idea") and s.get("rule"), "need title, idea and rule"
    s = gemini_json(BIBLE_PROMPT.replace("{USED}", json.dumps(used[-60:])), check)
    title = re.sub(r"\s+", " ", s["title"]).strip()
    n = len(used)  # rotate place + theme so consecutive series never open in the same one
    c1, c2 = random.sample(["#c8281e", "#2f7de8", "#2e9c6a", "#8a4fd0"], 1) + random.sample(["#f4a6cf", "#ffb21f", "#6fd0e8"], 1)
    ser = {
        "id": f"s{int(time.time())}", "created": int(time.time()),
        "title": title[:80], "idea": s["idea"], "rule": clean_sign(s.get("rule")) or "DONT LOOK",
        "description": s.get("description", ""), "keys": [str(w).lower() for w in s.get("keys", [])],
        "boss": {"name": str(s.get("boss_name") or "The Host")[:30], "color": random.choice(["#8b1e2d", "#2b2b6b", "#1f5a3a", "#5a1f6b"]), "scale": 4.2},
        "parts": [{"summary": p["summary"], "ending": p.get("ending", "")} for p in s["parts"]],
        "world": ["suburb", "meadow", "plaza"][n % 3],
        "theme": ["sunny", "sunny", "pastel", "autumn"][n % 4],   # bright daytime Roblox look most of the time
        "seed": random.randint(10, 100000),
        "hero": character("hero", c1, "messy", boy=True), "friend": character("friend", c2, "long"),
        "crowd": {"seed": random.randint(10, 9999), "n": 10},
        "done": [],
    }
    state["series"], state["part"] = ser, 1
    save_state(state)
    # the premise counts as used from now on, so the next series never repeats it
    if ser["idea"] not in used:
        used.append(ser["idea"])
        USED.write_text(json.dumps(used[-300:], indent=1))
    print("New series:", ser["title"])
    return ser

def character(name, colour, style, boy=False):
    hair = random.choice(["#c8281e", "#1c1410", "#5a3216"]) if boy else random.choice(["#e8c874", "#c98a2b", "#5a3216"])
    return {"name": name, "skin": random.choice(["#f0c9a6", "#c09670", "#8d5a3b"]),
            "top": {"kind": "hoodie", "color": colour}, "pants": {"kind": "jeans"},
            "hair": {"style": style, "color": hair},
            "scale": 0.9, "seed": random.randint(1, 999)}

# ------------------------------------------------------------------ one part
ROLE = {
    1: "PART 1 of 4 - THE HOOK. A normal bright day in the town, then the first WRONG detail only the kids notice. Plant the giant boss and the rule. The LAST beats are a CLIFFHANGER reveal. Do NOT explain it.",
    2: "PART 2 of 4 - DIGGING DEEPER. Start with a one-line recap + a NEW question so someone who missed Part 1 still gets it. The kids investigate, the secret grows, someone or something changes. The LAST beats are a CLIFFHANGER: a bigger threat. Do NOT resolve it.",
    3: "PART 3 of 4 - NO WAY OUT. Start with a one-line recap with the stakes now sky-high. The boss is closer than ever, it looks hopeless, then a TWIST changes what the viewer thought they knew. The LAST beats are a CLIFFHANGER: the kids have one crazy plan. Do NOT resolve it.",
    4: "PART 4 of 4 - THE TRUTH. Start with a one-line recap. The truth is revealed, the kids beat the boss using a detail planted in Parts 1-3, and a final TWIST loops back to the Part 1 hook.",
}

PART_PROMPT = """Write PART {PART} of 4 of an ORIGINAL creepy-mystery Roblox story series, in English, as ONE narrated YouTube Short of 60-90 seconds (180-240 words) read fast by a single narrator.
Style: bright cheerful Roblox town, unsettling story. Third person, PAST tense, simple punchy sentences (6-12 words each). The narrator tells everything; nobody speaks in dialogue. No gore, no blood, no graphic violence, no real people, no brands: the fear comes from mystery, wrongness and tension.
Cast: "hero" (a boy), "friend" (a girl), the giant "boss" ({BOSS}) who looms over the town, and a silent crowd of townspeople.
SERIES: "{TITLE}"
Secret rule shown on a sign: {RULE}. Premise: {IDEA}
Plan for all four parts:
{PLAN}
{RECAP}
THIS PART: {ROLE}
Curiosity rules (strict):
 1. Beat 1 is the HOOK, max 14 words: an impossible detail, a warning or a question that makes the viewer need to know more. It must work for someone who sees only this part.
 2. Plant 2-3 UNANSWERED QUESTIONS in this part (odd details the viewer wants explained) and do not answer them all.
 3. Every 2-3 beats something NEW or WRONG happens. No filler, no recap speeches, no "once upon a time". Do not say "Part 2" out loud (the app shows it).
 4. Around the middle comes the scariest moment: that beat has tone "danger", a shocked face, a strong emote (freeze, flinch, fall or panic).
 5. {ENDING}
 Keep the same hero, friend, boss and town as the earlier parts.
Return ONLY JSON:
{"keys": ["extra words to highlight in the captions (3-8, lowercase)"],
"beats": [{"line": "one short sentence", "who": "hero|friend|boss (who is on camera)", "boss": false, "face": "one of {FACES}",
"shot": "one of {SHOTS} (face = close-up, low = looking up at the giant, top = high view of the town/crowd)", "emote": "one of {EMOTES} (the person on camera)", "react": "one of {EMOTES} (the other kid)",
"crowd": "one of {CROWD}", "delivery": "one of {DELIVERY} (how the narrator reads the line; use whisper for creepy moments)", "move": "one of {MOVES}",
"tone": "normal|danger", "sign": "optional 2-4 word floating sign", "bang": false}]}
\"boss\": true means the giant is visible behind them in this beat. Use who=boss for the giant close-ups and low angles. 18 to 26 beats."""

ENDING = {
    "cliff": "The last 2-3 beats: the creepiest reveal of the part, ending mid-tension on a question or a new threat (tone danger). Do NOT explain it and do NOT wrap up. The final line is under 10 words and makes the viewer need the next part.",
    "final": "The last 2-3 beats: the truth lands, the kids win using a planted detail, then ONE final twist line that loops back to Part 1's hook.",
}

def write_part(ser, part):
    plan = "\n".join(f" Part {i + 1}: {p['summary']} (ends: {p['ending']})" for i, p in enumerate(ser["parts"]))
    recap = "\n".join(f"What was actually said in Part {d['part']}: " + " | ".join(d["lines"]) for d in ser.get("done", [])[-3:])
    boss = ser.get("boss", {}).get("name", "The Host")
    prompt = (PART_PROMPT.replace("{PART}", str(part)).replace("{TITLE}", ser["title"]).replace("{RULE}", ser["rule"]).replace("{IDEA}", ser["idea"])
              .replace("{PLAN}", plan).replace("{RECAP}", recap).replace("{ROLE}", ROLE[part]).replace("{BOSS}", boss)
              .replace("{ENDING}", ENDING["final" if part == PARTS else "cliff"])
              .replace("{FACES}", str(FACES)).replace("{SHOTS}", str(list(SHOTS))).replace("{MOVES}", str(list(MOVES))).replace("{EMOTES}", str(EMOTES))
              .replace("{CROWD}", str(list(CROWD))).replace("{DELIVERY}", str(list(DELIVERY))))
    def check(s):
        b = s.get("beats") or []
        assert 14 <= len(b) <= 30, "need 18-26 beats"
        assert all(str(x.get("line", "")).strip() for x in b), "every beat needs a line"
        total = sum(words(x["line"]) for x in b)
        if total < WORDS_MIN:
            raise Retry(f"your previous draft had only {total} words in total. That is TOO SHORT. Write 20-24 beats with 8-12 words per line so ALL lines together are 195-235 words.")
        if total > WORDS_MAX:
            raise Retry(f"your previous draft had {total} words in total. That is TOO LONG. Keep ALL lines together at 195-235 words.")
    return gemini_json(prompt, check)

def build_story(ser, part, s):
    beats = s["beats"]
    for i, b in enumerate(beats):
        b["line"] = re.sub(r"\s+", " ", b["line"]).strip()
        b["who"] = pick(b.get("who"), SUBJECTS, "hero")
        b["boss"] = bool(b.get("boss")) or b["who"] == "boss"
        b["face"] = pick(b.get("face"), FACES, "creepy" if b["who"] == "boss" else "neutral")
        b["move"] = pick(b.get("move"), MOVES, "none")
        b["shot"] = pick(b.get("shot"), SHOTS, "low" if b["who"] == "boss" else "medium")
        b["emote"] = pick(b.get("emote"), EMOTES, "none")
        b["react"] = pick(b.get("react"), EMOTES, "none")
        b["crowd"] = pick(b.get("crowd"), CROWD, "none")
        b["delivery"] = pick(b.get("delivery"), DELIVERY, "normal")
        b["tone"] = "danger" if b.get("tone") == "danger" else "normal"
        b["bang"] = bool(b.get("bang"))
        sign = clean_sign(b.get("sign"))
        if sign: b["sign"] = sign
        else: b.pop("sign", None)
        b["establish"] = False
        b["speaks"] = False          # narrated: the characters' mouths do not move
        b.update(style="town", scene="auto")

    # hook: aerial establishing shot, never starts on a danger beat
    beats[0].update(tone="normal", establish=True, move="none", boss=True)
    if beats[0]["emote"] == "fall": beats[0]["emote"] = "none"
    # at least one scary beat in the middle: red flash + shock + reaction
    if not any(b["tone"] == "danger" for b in beats[1:-1]):
        m = max(1, min(len(beats) - 2, round(len(beats) * 0.5)))
        beats[m].update(tone="danger", bang=True)
    for b in beats:
        if b["tone"] == "danger":
            if b["emote"] == "none": b["emote"] = random.choice(["freeze", "flinch", "fall", "panic"])
            if b["face"] not in SHOCKED and b["who"] != "boss": b["face"] = "shock"
            if b["crowd"] in ("none", "gawk"): b["crowd"] = "gasp"
            if b["delivery"] == "normal": b["delivery"] = "whisper" if b["who"] == "boss" else "shout"
    last = beats[-1]
    if part < PARTS:
        # cliffhanger: ends mid-tension, no punchline
        last.update(tone="danger", bang=True, crowd="gasp", move="none")
        if last["face"] not in SHOCKED and last["who"] != "boss": last["face"] = "oh"
        if last["emote"] in ("none", "smug", "hips", "cheer", "point", "fall"): last["emote"] = random.choice(["freeze", "flinch"])
        last.pop("sign", None)
    else:
        if last["emote"] in ("none", "fall", "freeze", "flinch"): last["emote"] = random.choice(["smug", "cheer", "hips"])
        last.update(crowd="cheer", tone="normal")

    rule = ser["rule"]
    keys = list(ser["keys"]) + [str(w).lower() for w in s.get("keys", [])] + [w.lower() for w in rule.split() if len(w) > 3]
    A = {"world": ser["world"], "theme": ser["theme"], "seed": ser["seed"], "part": part, "parts": PARTS,
         "hero": ser["hero"], "friend": ser["friend"], "boss": ser.get("boss", {}), "crowd": ser["crowd"]}
    story = {
        "title": ser["title"], "idea": ser["idea"], "description": ser["description"],
        "series": {"id": ser["id"], "part": part, "of": PARTS, "rule": rule},
        "repeat": f"part {part} of the same series (same town and cast)",   # local history check: the same town on purpose
        "format": "fast", "fps": 20, "captions": False,
        "keys": list(dict.fromkeys(keys)),
        # one word at a time, normal case, white, like the reference video; key words pop in colour
        "caption": {"words": 1, "y": 0.7, "upper": False, "active": "#ffffff", "keyColors": ["#ffe81e", "#ff3b3b", "#3ee35b"]},
        "music": "audio/bg.mp3", "musicVolume": 0.1, "sound": {"bed": "none", "music": -16, "mood": MOODS[part]},
        "auto": A,
        "places": [{"name": f"the {ser['world']}", "lines": [f"1-{len(beats)}"], "build": f"world:{ser['world']}"}],
        "beats": beats,
    }
    if part == 1:
        story.pop("repeat")
    return story

def main():
    state = load_state()
    ser = state["series"]
    fresh = os.getenv("NEW_SERIES") == "1" and not (ser and time.time() - ser.get("created", 0) < 3 * 3600)   # a CI retry must not start a second series
    if fresh or not ser or state["part"] > PARTS:
        ser = new_series(state)
    part = max(1, min(PARTS, int(os.getenv("SERIES_PART") or state["part"])))
    if ser.get("done") and ser["done"][-1]["part"] >= part and not os.getenv("SERIES_PART"):
        part = min(PARTS, ser["done"][-1]["part"] + 1)    # state and history disagree: continue after what was really posted
    print(f"Series: {ser['title']}  ->  Part {part}/{PARTS}")
    story = build_story(ser, part, write_part(ser, part))
    (T / "story.json").write_text(json.dumps(story, indent=1))
    n = sum(words(b["line"]) for b in story["beats"])
    print("Story:", story["title"], f"(Part {part}/{PARTS}, {n} words, {len(story['beats'])} beats)")

MODELS = available_models()
main()
