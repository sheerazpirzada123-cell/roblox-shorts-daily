"""Gemini writes a new story -> skill/template/story.json (no scene code is generated)."""
import json, os, random, re, time
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
T = ROOT / "skill" / "template"
USED = ROOT / "auto" / "used_topics.json"
used = json.loads(USED.read_text()) if USED.exists() else []

MODELS = [m for m in [os.getenv("GEMINI_MODEL"), "gemini-flash-latest", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-flash-lite"] if m]
FACES = ["neutral", "smile", "oh", "scared", "shock", "sad", "happy", "laugh", "worried", "determined", "grin"]

PROMPT = f"""Write an ORIGINAL kid-safe YouTube Short story (about 45 seconds, 110-140 words) in English.
Shape: "In this town, every time you ___, ___ happens." -> it escalates -> a twist the hero solves using the rule.
Two characters: hero (narrates) and friend. No violence, brands, or real people.
Do not repeat any of these earlier ideas: {used[-60:]}
Return ONLY JSON:
{{"title": "under 80 chars", "idea": "one line", "description": "2 sentences",
"keys": ["words to highlight"],
"beats": [{{"line": "one short sentence", "who": "hero|friend", "face": "one of {FACES}",
"move": "none|jump|sparkle|confetti|shake", "shot": "medium|wide|low"}}]}}
10 to 16 beats. The first line must hook in 3 seconds; the last line should lead back to the first."""

def ask():
    for attempt in range(8):
        MODEL = MODELS[attempt % len(MODELS)]
        try:
            r = requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
                headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
                json={"contents": [{"parts": [{"text": PROMPT}]}],
                      "generationConfig": {"responseMimeType": "application/json"}},
                timeout=180)
            r.raise_for_status()
            s = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
            assert 8 <= len(s["beats"]) <= 20 and s["title"] and s["idea"]
            assert all(b["line"].strip() for b in s["beats"])
            return s
        except Exception as e:
            print(f"Gemini retry ({MODEL}):", e)
            time.sleep(min(10 * (attempt + 1), 45))
    raise SystemExit("Gemini failed")

def character(name, colour, style):
    return {"name": name, "skin": random.choice(["#f0c9a6", "#c09670", "#8d5a3b"]),
            "top": {"kind": "hoodie", "color": colour}, "pants": {"kind": "jeans"},
            "hair": {"style": style, "color": random.choice(["#5a3216", "#1c1410", "#c98a2b"])},
            "scale": 0.9, "seed": random.randint(1, 999)}

s = ask()
n = len(used)  # rotate place + theme so consecutive videos never open in the same one
world = ["suburb", "meadow", "plaza"][n % 3]
theme = ["sunny", "pastel", "autumn", "snow"][n % 4]
seed = random.randint(10, 100000)
for b in s["beats"]:
    b["face"] = b.get("face") if b.get("face") in FACES else "neutral"
    b["move"] = b.get("move", "none")
    b["shot"] = b.get("shot") if b.get("shot") in ("medium", "wide", "low") else "medium"
    b.update(style="town", scene="auto", line=re.sub(r"\s+", " ", b["line"]).strip())
c1, c2 = random.sample(["#f06aa8", "#2f7de8", "#e2574c", "#2e9c6a", "#ffb21f", "#8a4fd0"], 2)
story = {
    "title": s["title"][:90], "idea": s["idea"], "description": s.get("description", ""),
    "format": "fast", "fps": 15, "captions": False, "keys": s.get("keys", []),
    "music": "audio/bg.mp3", "musicVolume": 0.12, "sound": {"bed": "none", "music": -14},
    "auto": {"world": world, "theme": theme, "seed": seed,
             "hero": character("hero", c1, "bun"), "friend": character("friend", c2, "short")},
    "places": [{"name": f"the {world}", "lines": [f"1-{len(s['beats'])}"], "build": f"world:{world}"}],
    "beats": s["beats"],
}
(T / "story.json").write_text(json.dumps(story, indent=1))
print("Story:", story["title"])
