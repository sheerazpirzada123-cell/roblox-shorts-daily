"""Gemini writes a new Roblox "In This Town..." story -> skill/template/story.json (no scene code is generated).

Shape of every story (25-40 s): a fast hook ("In this town, if you ___, ___.") -> rapid escalation with snappy dialogue ->
the rule gets broken (red flash) -> a sharp twist / punchline. Each beat also carries acting cues (emote, reaction, rule sign,
camera shot) that skill/template/scenes/auto.js turns into Roblox-style animation, cuts and sound effects.
"""
import json, os, random, re, time
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
T = ROOT / "skill" / "template"
USED = ROOT / "auto" / "used_topics.json"
used = json.loads(USED.read_text()) if USED.exists() else []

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

MODELS = available_models()
FACES = ["neutral", "smile", "oh", "scared", "shock", "sad", "happy", "laugh", "worried", "determined", "grin", "smirk", "angry", "scream", "freezing"]
EMOTES = ["none", "freeze", "flinch", "fall", "panic", "smug", "hips", "point", "cheer"]
SHOTS = ("medium", "wide", "low")
MOVES = ("none", "jump", "sparkle", "confetti", "shake", "run")
WORDS_MIN, WORDS_MAX = 65, 112      # at ~1.2x speech this is 25-40 seconds

PROMPT = f"""Write an ORIGINAL kid-safe viral Roblox "In This Town..." YouTube Short in English, 25-40 seconds when read FAST (75-105 words).
Style: high-energy Roblox machinima. Two characters: "hero" (narrates the hook) and "friend". No violence, brands, or real people.
Structure (strict):
 1. Beat 1 is the HOOK and must start exactly with "In this town," then the rule: "In this town, if you [do X], [funny thing] happens." (max 16 words)
 2. Beats 2-4: escalate FAST with snappy back-and-forth dialogue (3-9 words per line). Show the rule in action.
 3. Around the middle someone BREAKS the rule: that beat has tone "danger", a shocked face, and a strong emote (freeze, flinch, fall or panic).
 4. The last 2-3 beats: a SHARP TWIST that the hero solves or exploits using the rule, ending on a punchline (smug/cheer) that loops back to the hook.
 No filler, no slow setup, no "once upon a time". Every line is one short sentence.
Do not repeat any of these earlier ideas: {used[-60:]}
Return ONLY JSON:
{{"title": "under 80 chars, starts with In This Town", "idea": "one line", "description": "2 sentences", "rule": "2-4 word rule sign, e.g. NO LAUGHING", "keys": ["words to highlight in the captions (6-12, lowercase)"],
"beats": [{{"line": "one short sentence", "who": "hero|friend", "face": "one of {FACES}",
"move": "one of {list(MOVES)}", "shot": "medium|wide|low", "emote": "one of {EMOTES} (the speaker's acting)", "react": "one of {EMOTES} (the listener's reaction)",
"tone": "normal|danger", "sign": "optional 2-4 word floating sign over the speaker", "bang": false}}]}}
10 to 14 beats."""

def words(s):
    return len(re.findall(r"[A-Za-z0-9']+", s))

def ask():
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
                json={"contents": [{"parts": [{"text": PROMPT + note}]}],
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
            assert 8 <= len(s["beats"]) <= 16 and s["title"] and s["idea"], "need 10-14 beats plus title and idea"
            assert all(b["line"].strip() for b in s["beats"]), "every beat needs a line"
            assert re.match(r"\s*in this town", s["beats"][0]["line"], re.I), "hook must open with 'In this town,'"
            total = sum(words(b["line"]) for b in s["beats"])
            if total < WORDS_MIN:
                note = (f"\n\nIMPORTANT: your previous draft had only {total} words in total. That is TOO SHORT. "
                        f"Write 11-13 beats with 7-9 words per line so ALL lines together are 80-100 words.")
            elif total > WORDS_MAX:
                note = (f"\n\nIMPORTANT: your previous draft had {total} words in total. That is TOO LONG. "
                        f"Keep ALL lines together at 80-100 words.")
            assert WORDS_MIN <= total <= WORDS_MAX, f"{total} words (want {WORDS_MIN}-{WORDS_MAX} for a 25-40 s Short)"
            return s
        except Exception as e:
            print(f"Gemini retry ({MODEL}):", e)
            time.sleep(5)
    raise SystemExit("Gemini failed")

def character(name, colour, style):
    return {"name": name, "skin": random.choice(["#f0c9a6", "#c09670", "#8d5a3b"]),
            "top": {"kind": "hoodie", "color": colour}, "pants": {"kind": "jeans"},
            "hair": {"style": style, "color": random.choice(["#5a3216", "#1c1410", "#c98a2b"])},
            "scale": 0.9, "seed": random.randint(1, 999)}

def pick(v, allowed, default):
    return v if v in allowed else default

s = ask()
beats = s["beats"]
n = len(used)  # rotate place + theme so consecutive videos never open in the same one
world = ["suburb", "meadow", "plaza"][n % 3]
theme = ["sunny", "sunny", "pastel", "autumn"][n % 4]   # bright daytime Roblox look most of the time (snow is skipped on purpose)
seed = random.randint(10, 100000)

for i, b in enumerate(beats):
    b["line"] = re.sub(r"\s+", " ", b["line"]).strip()
    b["who"] = "friend" if b.get("who") == "friend" else "hero"
    b["face"] = pick(b.get("face"), FACES, "neutral")
    b["move"] = pick(b.get("move"), MOVES, "none")
    b["shot"] = pick(b.get("shot"), SHOTS, "medium")
    b["emote"] = pick(b.get("emote"), EMOTES, "none")
    b["react"] = pick(b.get("react"), EMOTES, "none")
    b["tone"] = "danger" if b.get("tone") == "danger" else "normal"
    b["bang"] = bool(b.get("bang"))
    sign = re.sub(r"[^A-Za-z0-9 !?']", "", str(b.get("sign") or "")).strip().upper()[:26]
    if sign: b["sign"] = sign
    else: b.pop("sign", None)
    b.update(style="town", scene="auto")

# hook: hero points at the rule with a floating sign; it never starts on a danger beat
rule = re.sub(r"[^A-Za-z0-9 !?']", "", str(s.get("rule") or "")).strip().upper()[:26] or "TOWN RULE"
beats[0].update(who="hero", tone="normal", emote="point" if beats[0]["emote"] in ("none", "fall") else beats[0]["emote"], sign=beats[0].get("sign") or rule, move="none")
# at least one rule-broken beat in the middle half: red flash + shock + reaction
if not any(b["tone"] == "danger" for b in beats[1:]):
    m = max(1, min(len(beats) - 2, round(len(beats) * 0.5)))
    beats[m].update(tone="danger", face="shock", bang=True)
for b in beats:
    if b["tone"] == "danger":
        if b["emote"] == "none": b["emote"] = random.choice(["freeze", "flinch", "fall", "panic"])
        if b["face"] not in ("shock", "scared", "scream", "oh", "freezing"): b["face"] = "shock"
# the punchline: smug / cheer, and the hero gets the last word
if beats[-1]["emote"] in ("none", "fall", "freeze", "flinch"): beats[-1]["emote"] = random.choice(["smug", "cheer", "hips"])
beats[-1]["who"] = "hero"

c1, c2 = random.sample(["#f06aa8", "#2f7de8", "#e2574c", "#2e9c6a", "#ffb21f", "#8a4fd0"], 2)
story = {
    "title": s["title"][:90], "idea": s["idea"], "description": s.get("description", ""),
    "format": "fast", "fps": 20, "captions": False,
    "keys": [w.lower() for w in s.get("keys", [])] + [w.lower() for w in rule.split() if len(w) > 3],
    "caption": {"words": 3, "y": 0.66, "keyColors": ["#3ee35b", "#ff3b3b", "#ffe81e"]},
    "music": "audio/bg.mp3", "musicVolume": 0.1, "sound": {"bed": "none", "music": -16},
    "auto": {"world": world, "theme": theme, "seed": seed,
             "hero": character("hero", c1, "bun"), "friend": character("friend", c2, "short")},
    "places": [{"name": f"the {world}", "lines": [f"1-{len(beats)}"], "build": f"world:{world}"}],
    "beats": beats,
}
(T / "story.json").write_text(json.dumps(story, indent=1))
print("Story:", story["title"], f"({sum(words(b['line']) for b in beats)} words, {len(beats)} beats)")
