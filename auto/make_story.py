"""Gemini writes the "In This Town..." story SERIES -> skill/template/story.json (no scene code is generated).

One story = 4 daily parts (Part 1 -> 2 -> 3 -> 4 on consecutive daily runs). State lives in auto/series.json:
    {"series": null | {id, title, idea, rule, description, keys, parts[4], world, theme, seed, hero, friend, crowd, done[]}, "part": 1..4}
  * no series yet / the last one is finished -> a brand-new premise ("bible", never reusing auto/used_topics.json) is written, part = 1
  * every run writes ONE part of the current series (same town, same characters, same rule); auto/upload.py advances "part"
    after a PUBLIC upload (a private test upload never burns a part) and, after Part 4, resets the state so the next run starts a new story
  * Parts 1-3 end on a cliffhanger tease, Part 4 pays everything off with a punchline.
Each part is a 25-35 s reel: hook ("In this town, ...") -> rapid escalation -> rule broken (red flash) -> cliffhanger / punchline.
Every beat also carries acting cues (emote, reaction, rule sign, camera shot, crowd reaction, voice delivery) that
skill/template/scenes/auto.js turns into Roblox-style animation, aerial establishing shots, cuts and sound effects.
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

FACES = ["neutral", "smile", "oh", "scared", "shock", "sad", "happy", "laugh", "worried", "determined", "grin", "smirk", "angry", "scream", "freezing"]
SHOCKED = ("shock", "scared", "scream", "oh", "freezing")
EMOTES = ["none", "freeze", "flinch", "fall", "panic", "smug", "hips", "point", "cheer"]
SHOTS = ("medium", "wide", "low")
MOVES = ("none", "jump", "sparkle", "confetti", "shake", "run")
CROWD = ("none", "gawk", "gasp", "cheer", "panic", "run")            # what the extra townspeople do on this beat
DELIVERY = ("normal", "excited", "shout", "whisper", "sad")           # how the line is spoken (auto/make_voice.py)
WORDS_MIN, WORDS_MAX = 62, 108      # at ~1.2x speech this is 25-40 seconds
MOODS = {1: "curious", 2: "upbeat", 3: "tense", 4: "playful"}   # score mood per part (only used when no story.music file is set)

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

BIBLE_PROMPT = """Invent an ORIGINAL kid-safe viral Roblox "In This Town..." story SERIES. It is posted as 4 short Reels/Shorts on 4 consecutive days (Part 1 -> Part 4), so it needs one strong premise that carries all four parts.
The premise is ONE funny town rule: "In this town, if you [do X], [funny thing] happens." Two recurring characters: "hero" and "friend". No violence, brands, or real people.
Arc:
 Part 1 = the rule is introduced and the first person breaks it. It ends on a CLIFFHANGER tease.
 Part 2 = the rule spreads and the whole town reacts; it gets bigger and funnier. It ends on a CLIFFHANGER tease.
 Part 3 = it gets out of control, a twist makes it look hopeless. It ends on a CLIFFHANGER tease.
 Part 4 = the hero outsmarts the rule by USING it, everything is resolved, a sharp punchline that loops back to the hook.
The idea must be visual (things the camera can show happening to a crowd of townspeople) and different from every earlier idea.
Do not repeat any of these earlier ideas: {USED}
Return ONLY JSON:
{"title": "under 70 chars, starts with In This Town", "idea": "one line premise", "rule": "2-4 word rule sign, e.g. NO LAUGHING", "description": "2 sentences, no spoilers beyond Part 1",
 "keys": ["words to highlight in the captions (6-12, lowercase)"],
 "parts": [{"summary": "what happens in this part (1-2 sentences)", "ending": "the exact last moment: the cliffhanger tease for Parts 1-3, the final punchline for Part 4"}, ... exactly 4 items]}"""

def new_series(state):
    def check(s):
        assert isinstance(s.get("parts"), list) and len(s["parts"]) == PARTS and all(p.get("summary") for p in s["parts"]), "need exactly 4 parts with a summary"
        assert s.get("title") and s.get("idea") and s.get("rule"), "need title, idea and rule"
    s = gemini_json(BIBLE_PROMPT.replace("{USED}", json.dumps(used[-60:])), check)
    title = s["title"].strip()
    if not re.match(r"\s*in this town", title, re.I):
        title = "In This Town, " + title
    n = len(used)  # rotate place + theme so consecutive series never open in the same one
    c1, c2 = random.sample(["#f06aa8", "#2f7de8", "#e2574c", "#2e9c6a", "#ffb21f", "#8a4fd0"], 2)
    ser = {
        "id": f"s{int(time.time())}", "created": int(time.time()),
        "title": title[:80], "idea": s["idea"], "rule": clean_sign(s.get("rule")) or "TOWN RULE",
        "description": s.get("description", ""), "keys": [str(w).lower() for w in s.get("keys", [])],
        "parts": [{"summary": p["summary"], "ending": p.get("ending", "")} for p in s["parts"]],
        "world": ["suburb", "meadow", "plaza"][n % 3],
        "theme": ["sunny", "sunny", "pastel", "autumn"][n % 4],   # bright daytime Roblox look most of the time
        "seed": random.randint(10, 100000),
        "hero": character("hero", c1, "bun"), "friend": character("friend", c2, "short"),
        "crowd": {"seed": random.randint(10, 9999), "n": 8},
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

def character(name, colour, style):
    return {"name": name, "skin": random.choice(["#f0c9a6", "#c09670", "#8d5a3b"]),
            "top": {"kind": "hoodie", "color": colour}, "pants": {"kind": "jeans"},
            "hair": {"style": style, "color": random.choice(["#5a3216", "#1c1410", "#c98a2b"])},
            "scale": 0.9, "seed": random.randint(1, 999)}

# ------------------------------------------------------------------ one part
ROLE = {
    1: "PART 1 of 4 - THE RULE. Hook, show the rule working, meet the hero and friend, then someone breaks the rule. The LAST beat is a CLIFFHANGER: a shocking reveal or a tease that something much bigger is coming. Do NOT resolve it.",
    2: "PART 2 of 4 - IT SPREADS. Open with a punchy hook that restates the rule in a fresh way so someone who missed Part 1 still gets it. The whole town gets involved and it escalates. The LAST beat is a CLIFFHANGER: a bigger problem appears. Do NOT resolve it.",
    3: "PART 3 of 4 - OUT OF CONTROL. Open with a hook that restates the rule with the stakes now sky-high. The lowest point: it looks hopeless, then a twist. The LAST beat is a CLIFFHANGER: the hero has one crazy idea / the final move is revealed. Do NOT resolve it.",
    4: "PART 4 of 4 - THE PAYOFF. Open with a hook that restates the rule. The hero turns the rule around using what was set up in Parts 1-3 and fixes everything. End on a SHARP PUNCHLINE (smug / cheer) that loops back to the hook.",
}

PART_PROMPT = """Write PART {PART} of 4 of an ORIGINAL kid-safe viral Roblox "In This Town..." story series, in English, as a YouTube Short / Reel of 25-40 seconds when read FAST (70-100 words).
Style: high-energy Roblox machinima. Two characters: "hero" (narrates the hook) and "friend", plus a crowd of townspeople who react silently. No violence, brands, or real people.
SERIES: "{TITLE}"
Town rule: {RULE}. Premise: {IDEA}
Plan for all four parts:
{PLAN}
{RECAP}
THIS PART: {ROLE}
Structure (strict):
 1. Beat 1 is the HOOK and must start exactly with "In this town," then the rule: "In this town, [what happens]." (max 16 words). It must work for someone seeing only this part.
 2. Beats 2-4: escalate FAST with snappy back-and-forth dialogue (3-9 words per line). Show the rule in action. Keep the same hero, friend and town as the earlier parts.
 3. Around the middle someone BREAKS the rule: that beat has tone "danger", a shocked face, a strong emote (freeze, flinch, fall or panic) and the crowd gasps.
 4. {ENDING}
 No filler, no recap speeches, no "once upon a time". Every line is one short sentence. Do not name the parts out loud ("Part 2" is shown on screen by the app).
Return ONLY JSON:
{"keys": ["extra words to highlight in the captions (3-8, lowercase)"],
"beats": [{"line": "one short sentence", "who": "hero|friend", "face": "one of {FACES}",
"move": "one of {MOVES}", "shot": "medium|wide|low", "emote": "one of {EMOTES} (the speaker's acting)", "react": "one of {EMOTES} (the listener's reaction)",
"crowd": "one of {CROWD} (what the townspeople around them do)", "delivery": "one of {DELIVERY} (how the line is spoken)",
"tone": "normal|danger", "sign": "optional 2-4 word floating sign over the speaker", "bang": false}]}
10 to 14 beats."""

ENDING = {
    "cliff": "The last 2 beats: the biggest moment of the part, ending on a CLIFFHANGER tease (shocked faces, crowd gasps, tone danger). End mid-tension with an unanswered question or a reveal. Do NOT wrap up.",
    "final": "The last 2-3 beats: a SHARP TWIST that the hero solves or exploits using the rule, ending on a punchline (smug/cheer, the crowd cheers) that loops back to the hook.",
}

def write_part(ser, part):
    plan = "\n".join(f" Part {i + 1}: {p['summary']} (ends: {p['ending']})" for i, p in enumerate(ser["parts"]))
    recap = "\n".join(f"What was actually said in Part {d['part']}: " + " | ".join(d["lines"]) for d in ser.get("done", [])[-3:])
    prompt = (PART_PROMPT.replace("{PART}", str(part)).replace("{TITLE}", ser["title"]).replace("{RULE}", ser["rule"]).replace("{IDEA}", ser["idea"])
              .replace("{PLAN}", plan).replace("{RECAP}", recap).replace("{ROLE}", ROLE[part])
              .replace("{ENDING}", ENDING["final" if part == PARTS else "cliff"])
              .replace("{FACES}", str(FACES)).replace("{MOVES}", str(list(MOVES))).replace("{EMOTES}", str(EMOTES))
              .replace("{CROWD}", str(list(CROWD))).replace("{DELIVERY}", str(list(DELIVERY))))
    def check(s):
        b = s.get("beats") or []
        assert 8 <= len(b) <= 16, "need 10-14 beats"
        assert all(str(x.get("line", "")).strip() for x in b), "every beat needs a line"
        assert re.match(r"\s*in this town", b[0]["line"], re.I), "hook must open with 'In this town,'"
        total = sum(words(x["line"]) for x in b)
        if total < WORDS_MIN:
            raise Retry(f"your previous draft had only {total} words in total. That is TOO SHORT. Write 11-13 beats with 7-9 words per line so ALL lines together are 78-100 words.")
        if total > WORDS_MAX:
            raise Retry(f"your previous draft had {total} words in total. That is TOO LONG. Keep ALL lines together at 78-100 words.")
    return gemini_json(prompt, check)

def build_story(ser, part, s):
    beats = s["beats"]
    for i, b in enumerate(beats):
        b["line"] = re.sub(r"\s+", " ", b["line"]).strip()
        b["who"] = "friend" if b.get("who") == "friend" else "hero"
        b["face"] = pick(b.get("face"), FACES, "neutral")
        b["move"] = pick(b.get("move"), MOVES, "none")
        b["shot"] = pick(b.get("shot"), SHOTS, "medium")
        b["emote"] = pick(b.get("emote"), EMOTES, "none")
        b["react"] = pick(b.get("react"), EMOTES, "none")
        b["crowd"] = pick(b.get("crowd"), CROWD, "none")
        b["delivery"] = pick(b.get("delivery"), DELIVERY, "normal")
        b["tone"] = "danger" if b.get("tone") == "danger" else "normal"
        b["bang"] = bool(b.get("bang"))
        sign = clean_sign(b.get("sign"))
        if sign: b["sign"] = sign
        else: b.pop("sign", None)
        b["establish"] = bool(re.search(r"\bin this town\b", b["line"], re.I))   # -> aerial establishing shot in scenes/auto.js
        b.update(style="town", scene="auto")

    # hook: hero points at the rule with a floating sign; it never starts on a danger beat; the town gathers to listen
    rule = ser["rule"]
    beats[0].update(who="hero", tone="normal", establish=True, crowd="gawk",
                    emote="point" if beats[0]["emote"] in ("none", "fall") else beats[0]["emote"],
                    sign=beats[0].get("sign") or rule, move="none")
    # at least one rule-broken beat in the middle: red flash + shock + reaction + the crowd gasps
    if not any(b["tone"] == "danger" for b in beats[1:-1]):
        m = max(1, min(len(beats) - 2, round(len(beats) * 0.5)))
        beats[m].update(tone="danger", face="shock", bang=True)
    for b in beats:
        if b["tone"] == "danger":
            if b["emote"] == "none": b["emote"] = random.choice(["freeze", "flinch", "fall", "panic"])
            if b["face"] not in SHOCKED: b["face"] = "shock"
            if b["crowd"] in ("none", "gawk"): b["crowd"] = "gasp"
            if b["delivery"] == "normal": b["delivery"] = "shout"
    last = beats[-1]
    if part < PARTS:
        # cliffhanger: the part ends mid-tension on a shocked reaction, crowd gasping, no punchline
        last.update(tone="danger", bang=True, crowd="gasp", move="none")
        if last["face"] not in SHOCKED: last["face"] = "oh"
        if last["emote"] in ("none", "smug", "hips", "cheer", "point", "fall"): last["emote"] = random.choice(["freeze", "flinch"])
        last.pop("sign", None)
    else:
        # the punchline: smug / cheer, the crowd cheers, and the hero gets the last word
        if last["emote"] in ("none", "fall", "freeze", "flinch"): last["emote"] = random.choice(["smug", "cheer", "hips"])
        last.update(who="hero", crowd="cheer", tone="normal")

    keys = list(ser["keys"]) + [str(w).lower() for w in s.get("keys", [])] + [w.lower() for w in rule.split() if len(w) > 3]
    A = {"world": ser["world"], "theme": ser["theme"], "seed": ser["seed"], "part": part, "parts": PARTS,
         "hero": ser["hero"], "friend": ser["friend"], "crowd": ser["crowd"]}
    story = {
        "title": ser["title"], "idea": ser["idea"], "description": ser["description"],
        "series": {"id": ser["id"], "part": part, "of": PARTS, "rule": rule},
        "repeat": f"part {part} of the same series (same town and cast)",   # local history check: the same town on purpose
        "format": "fast", "fps": 20, "captions": False,
        "keys": list(dict.fromkeys(keys)),
        "caption": {"words": 3, "y": 0.66, "keyColors": ["#3ee35b", "#ff3b3b", "#ffe81e"]},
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
