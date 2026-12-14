"""[SAGA edition: NORA narrates, scene = skill/template/scenes/saga.js, same look as the Saturday Show video; READY_STORY=1 posts the hand-written Part 1]
Gemini writes a creepy-mystery Roblox story SERIES (narrated, like the viral "Saturday Show" stories) -> skill/template/story.json.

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
EMOTES = ["none", "freeze", "flinch", "fall", "panic", "smug", "hips", "point", "cheer", "wave", "laugh", "shrug", "think", "sad", "clap", "jump", "facepalm"]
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

# ------------------------------------------------------------------ the cast (same look as the "Saturday Show" reference video)
SUBJECTS = ("nora", "kip", "friend", "host")
PLACES = ("stage", "home", "street")
GIANT = ("clapOnce", "pointDown", "loomForward", "liftHand", "laughBig")
FACES = FACES + ["nervous"]
ALLOWED_WHO = {"stage": ("host", "nora", "kip"), "home": ("nora", "kip"), "street": ("nora", "friend")}
HOST = {"height": 6, "hat": "tophat", "coat": "#b3121c", "trim": "#f2b233", "skin": "#9aa1a8", "glove": "#f6f6f6", "eye": "#ffe14a", "grin": True}
READY = T / "story.saga.json"
READY_BIBLE = ROOT / "auto" / "saga_bible.json"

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

BIBLE_PROMPT = """Invent an ORIGINAL creepy-mystery Roblox story SERIES for YouTube Shorts, told by a girl named NORA in the first person. It is posted as 4 Shorts on 4 consecutive days (Part 1 -> Part 4), so viewers must NEED to see the next part.
Setting (fixed, do not change): the bright, colourful alpine town of the SATURDAY SHOW. A GIANT smiling host in a red coat and top hat stands behind a wooden stage and claps ONCE for the best act. The winners are never seen again: they become wooden "star" dolls on a high shelf beside his head. Nora (11, pink dress with yellow stars) lives with her little brother Kip (red hair, striped sweater, wants to be a star) in a house above the square; her best friend Ivy (teal jacket, hair bun) already vanished.
Your job: invent a NEW mystery inside this setting (a new rule, a new twist, a new detail nobody explains). The fear comes from mystery, wrongness and tension - no gore, no blood, no graphic violence, no real people, no brands.
Arc:
 Part 1 = Nora introduces herself, a normal Saturday, the hook, the first wrong detail. Ends on a CLIFFHANGER reveal.
 Part 2 = she digs deeper, the rule/secret gets bigger. Ends on a CLIFFHANGER.
 Part 3 = the lowest point: the giant is closer, it looks hopeless, a twist changes what we thought we knew. Ends on a CLIFFHANGER.
 Part 4 = the truth is revealed, Nora outsmarts the giant using a detail planted in Parts 1-3, a final twist loops back to the Part 1 hook.
The idea must be visual (things the camera can show) and different from every earlier idea.
Do not repeat any of these earlier ideas: {USED}
Return ONLY JSON:
{"title": "under 70 chars, a curiosity title that makes people click, e.g. a question or an unsettling statement", "idea": "one line premise", "rule": "2-4 word warning sign shown in the story, e.g. ONE CLAP ONLY", "description": "2 sentences, no spoilers beyond Part 1",
 "boss_name": "one or two words", "keys": ["words to highlight in the captions (6-12, lowercase)"],
 "parts": [{"summary": "what happens in this part (1-2 sentences)", "ending": "the exact last moment: the cliffhanger for Parts 1-3, the final twist for Part 4"}, ... exactly 4 items]}"""

def new_series(state):
    def check(s):
        assert isinstance(s.get("parts"), list) and len(s["parts"]) == PARTS and all(p.get("summary") for p in s["parts"]), "need exactly 4 parts with a summary"
        assert s.get("title") and s.get("idea") and s.get("rule"), "need title, idea and rule"
    s = gemini_json(BIBLE_PROMPT.replace("{USED}", json.dumps(used[-60:])), check)
    title = re.sub(r"\s+", " ", s["title"]).strip()
    ser = {
        "id": f"s{int(time.time())}", "created": int(time.time()),
        "title": title[:80], "idea": s["idea"], "rule": clean_sign(s.get("rule")) or "ONE CLAP",
        "description": s.get("description", ""), "keys": [str(w).lower() for w in s.get("keys", [])],
        "boss": {"name": str(s.get("boss_name") or "The Host")[:30]},
        "parts": [{"summary": p["summary"], "ending": p.get("ending", "")} for p in s["parts"]],
        "world": "meadow", "theme": "sunny", "seed": 3,   # the same alpine Saturday Show town as the reference video
        "done": [],
    }
    state["series"], state["part"] = ser, 1
    save_state(state)
    if ser["idea"] not in used:   # the premise counts as used from now on
        used.append(ser["idea"])
        USED.write_text(json.dumps(used[-300:], indent=1))
    print("New series:", ser["title"])
    return ser

# ------------------------------------------------------------------ one part
ROLE = {
    1: "PART 1 of 4 - THE HOOK. Beats 1-3: the giant and his ONE clap on the stage (place stage). Within beats 4-7 NORA INTRODUCES HERSELF in her living room (one beat must say exactly 'My name is Nora') and shows Kip and the window with four rubber ducks. Then the first WRONG detail. The LAST beats are a CLIFFHANGER reveal. Do NOT explain it.",
    2: "PART 2 of 4 - DIGGING DEEPER. Start with a one-line recap + a NEW question so someone who missed Part 1 still gets it. Nora investigates, the secret grows, someone or something changes. The LAST beats are a CLIFFHANGER: a bigger threat. Do NOT resolve it.",
    3: "PART 3 of 4 - NO WAY OUT. Start with a one-line recap with the stakes now sky-high. The giant is closer than ever, it looks hopeless, then a TWIST changes what the viewer thought they knew. The LAST beats are a CLIFFHANGER: Nora has one crazy plan. Do NOT resolve it.",
    4: "PART 4 of 4 - THE TRUTH. Start with a one-line recap. The truth is revealed, Nora beats the giant using a detail planted in Parts 1-3, and a final TWIST loops back to the Part 1 hook.",
}

PART_PROMPT = """Write PART {PART} of 4 of an ORIGINAL creepy-mystery Roblox story series, in English, as ONE narrated YouTube Short of 60-90 seconds (190-235 words) read fast by NORA, the narrator.
Style: bright cheerful Roblox town, unsettling story. Nora tells it in the FIRST person, PAST tense ("I", "my brother Kip"), simple punchy sentences (6-12 words each). Nobody speaks in dialogue. No gore, no blood, no graphic violence, no real people, no brands: the fear comes from mystery, wrongness and tension.
Cast (fixed): Nora (narrator, 11, pink dress), her little brother Kip, her best friend Ivy (teal jacket), and the GIANT host ({BOSS}) in a red coat and top hat who claps ONCE for the best act and keeps winners as wooden dolls on a shelf.
SERIES: "{TITLE}"
Secret rule shown on a sign: {RULE}. Premise: {IDEA}
Plan for all four parts:
{PLAN}
{RECAP}
THIS PART: {ROLE}
Places (every beat is in ONE place):
 "stage"  = the Saturday Show square: the giant behind his stage, a crowd of 40, the high shelf of wooden star dolls (who = host | nora | kip)
 "home"   = Nora's living room with a pink sofa and a window with four rubber ducks facing the stage (who = nora | kip)
 "street" = the bright town street where Nora meets Ivy (who = nora | friend; "friend" = Ivy)
Curiosity rules (strict):
 1. Beat 1 is the HOOK, max 14 words, place stage, who host: an impossible detail, a warning or a question. It must work for someone who sees only this part.
 2. Plant 2-3 UNANSWERED QUESTIONS in this part (odd details the viewer wants explained) and do not answer them all.
 3. Every 2-3 beats something NEW or WRONG happens. No filler, no \"once upon a time\". Do not say \"Part 2\" out loud (the app shows it).
 4. Around the middle comes the scariest moment: that beat has tone \"danger\", a shocked face, a strong emote (freeze, flinch, fall or panic).
 5. {ENDING}
 6. VARIETY (the picture must never feel repeated): use ALL of the places over the part and switch place at least 4 times; never use the same face or the same emote on two beats in a row; mix delivery (excited, whisper, shout, sad) instead of 'normal' everywhere; every beat shows something different (a new place, a new object, a new reaction).
 Keep the same Nora, Kip, Ivy, giant and town as the earlier parts.
Return ONLY JSON:
{"keys": ["extra words to highlight in the captions (3-8, lowercase)"],
"beats": [{"line": "one short sentence", "place": "one of {PLACES}", "who": "one of the allowed speakers for that place", "face": "one of {FACES} (the face of who)", "other_face": "face of the other person in the scene, same list",
"emote": "one of {EMOTES} (who)", "react": "one of {EMOTES} (the other person)", "giant": "only for place stage and who host, one of {GIANT} or null", "shelf": false, "crowd": "one of {CROWD}",
"delivery": "one of {DELIVERY} (how Nora reads the line; whisper for creepy moments)", "tone": "normal|danger", "sign": "optional 2-4 word floating sign", "bang": false}]}
"shelf": true when the line is about the wooden dolls on the high shelf (the camera looks up at it). 18 to 26 beats."""

ENDING = {
    "cliff": "The last 2-3 beats: the creepiest reveal of the part, ending mid-tension on a question or a new threat (tone danger). Do NOT explain it and do NOT wrap up. The final line is under 10 words and makes the viewer need the next part.",
    "final": "The last 2-3 beats: the truth lands, Nora wins using a planted detail, then ONE final twist line that loops back to Part 1's hook.",
}

def write_part(ser, part):
    plan = "\n".join(f" Part {i + 1}: {p['summary']} (ends: {p['ending']})" for i, p in enumerate(ser["parts"]))
    recap = "\n".join(f"What was actually said in Part {d['part']}: " + " | ".join(d["lines"]) for d in ser.get("done", [])[-3:])
    boss = ser.get("boss", {}).get("name", "The Host")
    prompt = (PART_PROMPT.replace("{PART}", str(part)).replace("{TITLE}", ser["title"]).replace("{RULE}", ser["rule"]).replace("{IDEA}", ser["idea"])
              .replace("{PLAN}", plan).replace("{RECAP}", recap).replace("{ROLE}", ROLE[part]).replace("{BOSS}", boss)
              .replace("{ENDING}", ENDING["final" if part == PARTS else "cliff"])
              .replace("{FACES}", str(FACES)).replace("{PLACES}", str(list(PLACES))).replace("{GIANT}", str(list(GIANT))).replace("{EMOTES}", str(EMOTES))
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
        if part == 1 and not any(re.search(r"my name is nora", str(x["line"]), re.I) for x in b[2:9]):
            raise Retry("Part 1 must contain the line 'My name is Nora' (plus one short extra clause) within beats 3-9, in place home.")
    return gemini_json(prompt, check)

HIST = []   # camera shots used in the last beats: no two neighbouring beats get the same picture

def choose(pool, n=3):
    """n shots from `pool` (best first), skipping what the last beats already showed."""
    recent = HIST[-5:]
    out = [x for x in pool if x not in recent][:n]
    out += [x for x in pool if x not in out][:n - len(out)]
    HIST.extend(out[:2])
    return out

def shots_for(b, i):
    """Camera cuts per beat (3 shots, a cut every ~1-2 s). The FIRST shows what the narrator talks about (keywords in the line),
    the others come from the same family but never repeat what the last beats showed."""
    p, w, line = b["place"], b["who"], str(b.get("line", "")).lower()
    has = lambda *k: any(re.search(r"\b" + x, line) for x in k)
    if p == "stage":
        if b.get("shelf") or has("shelf", "doll", "wooden", "star"): pool = ["shelfWide", "shelfPOV", "shelfFinal", "crowdPOV"]
        elif has("rope", "wire", "high above"): pool = ["ropeSide", "ropeBelow", "ropeDown", "crowdHigh"]
        elif has("crowd", "everyone", "audience", "people", "cheer", "gasp", "silence", "silent"): pool = ["crowdHigh", "crowdPOV", "wideStage", "noraFace"]
        elif w == "host" or has("giant", "host", "clap", "hands", "huge", "tall"): pool = ["lowHero", "insertHands", "wideStage", "overShoulder", "crowdPOV", "crowdHigh"]
        elif w == "kip" or has("kip", "brother"): pool = ["kipFace", "kipWide", "kipEyes", "crowdHigh"]
        elif has("scared", "afraid", "fear", "cried", "tears", "whisper", "heart"): pool = ["noraZoom", "noraFace", "crowdHigh", "crowdPOV"]
        else: pool = ["noraFace", "crowdHigh", "crowdPOV", "wideStage", "lowHero"]
        return choose(pool)
    if p == "home":
        if has("duck"): pool = ["ducks", "dollyIn", "homeWide", "two"]
        elif has("window", "outside", "street"): pool = ["window", "windowPush", "homeWide", "ots"]
        elif has("sofa", "couch", "tv", "watch"): pool = ["sofaLow", "lowGround", "homeWide", "two"]
        elif has("scared", "afraid", "fear", "cried", "tears", "whisper", "heart", "silence"): pool = ["dollyIn", "face", "lowGround", "homeWide"]
        else: pool = ["homeWide", "dollyIn", "two", "orbit", "lowGround", "ots", "medium", "overhead", "windowPush", "sofaLow"]
        return choose(pool)
    if has("ivy", "friend", "we ", "together", "both"): pool = ["two", "orbit", "trackSide", "ots", "dollyIn"]
    elif has("scared", "afraid", "fear", "cried", "tears", "whisper", "heart"): pool = ["dollyIn", "face", "lowGround", "two"]
    else: pool = ["wide", "dollyIn", "orbit", "trackSide", "lowGround", "two", "medium", "overhead"]
    return choose(pool)

# acting: every beat gets a real emote (the emote library has 17, the old generator used 3-4 of them), the listener reacts,
# neighbouring beats never repeat an emote, and 1 beat in 4 is left calm so the narration breathes
KEYWORD_EMOTES = [
    (r"\b(wonder|why|how|idea|think|thought|strange|odd|weird|mystery)\b", "think"),
    (r"\b(hello|hi|wave|waved|welcome|goodbye|bye)\b", "wave"),
    (r"\b(laugh|laughed|funny|giggle|joke)\b", "laugh"),
    (r"\b(sad|cried|miss|missed|gone|alone|lost|vanished|empty|never)\b", "sad"),
    (r"\b(point|pointed|there|that|stared|pointing)\b", "point"),
    (r"\b(ran|run|rush|rushed|hurry|hurried|chased|fled|escape|escaped)\b", "panic"),
    (r"\b(suddenly|jumped|jump|gasped|shocked|screamed)\b", "jump"),
    (r"\b(maybe|perhaps|unsure|guess|nobody|no one|not sure)\b", "shrug"),
    (r"\b(stupid|mistake|wrong|terrible|cannot|couldn't|can't)\b", "facepalm"),
    (r"\b(won|win|winner|best|proud|cheered|cheer|clapped|hooray)\b", "cheer"),
]
EMOTE_BY_FACE = {"happy": ["cheer", "wave", "clap", "jump"], "smile": ["wave", "hips", "cheer"], "grin": ["smug", "hips", "point"], "smirk": ["smug", "hips", "point"],
                 "laugh": ["laugh", "cheer", "clap"], "worried": ["think", "shrug", "sad"], "nervous": ["think", "shrug", "facepalm"], "sad": ["sad", "think", "facepalm"],
                 "angry": ["point", "hips", "panic"], "determined": ["hips", "point", "cheer"]}
REACT_BY_FACE = {"scared": ["freeze", "flinch"], "shock": ["freeze", "jump"], "oh": ["freeze", "think"], "scream": ["flinch", "panic"], "freezing": ["freeze"],
                 "happy": ["cheer", "clap", "wave"], "smile": ["wave", "none", "cheer"], "laugh": ["laugh", "clap"], "worried": ["think", "shrug", "sad"], "nervous": ["think", "shrug"],
                 "sad": ["sad", "think"], "angry": ["hips", "point"]}

def animate(beats):
    prev = None
    for i, b in enumerate(beats):
        line = b["line"].lower()
        if b["who"] == "host":
            b["emote"] = "none"            # the giant acts through "giant" (clapOnce, pointDown ...)
        else:
            em = b["emote"]
            if em == "none" or em == prev:
                em = next((e for rx, e in KEYWORD_EMOTES if re.search(rx, line) and e != prev), None)
                if not em:
                    pool = [e for e in EMOTE_BY_FACE.get(b["face"], ["hips", "point", "shrug", "think", "wave"]) if e != prev]
                    em = random.choice(pool or ["hips"])
                if i % 4 == 3 and b["tone"] != "danger":
                    em = "none"
            b["emote"] = em
            prev = em if em != "none" else None
        if b["react"] == "none" and i % 3 != 1:
            b["react"] = random.choice(REACT_BY_FACE.get(b["otherFace"], ["none", "think", "wave", "none"]))
        # camera + blocking variety: a whip pan on a change of place and every 5th beat, a new standing arrangement every beat
        b["blocking"] = (i + (3 if b["place"] == "street" else 0)) % 3
        b["whip"] = bool(i > 0 and (beats[i - 1]["place"] != b["place"] or i % 5 == 4))

def nora_state(face):
    if face in ("happy", "smile", "grin"): return "hope"
    if face == "laugh": return "laugh"
    if face in ("smirk", "creepy"): return "smirk"
    return "worried"

def build_story(ser, part, s):
    beats = s["beats"]
    HIST.clear()
    for i, b in enumerate(beats):
        b["line"] = re.sub(r"\s+", " ", b["line"]).strip()
        b["place"] = pick(b.get("place"), PLACES, "stage")
        who = str(b.get("who", "")).lower()
        who = "friend" if who == "ivy" else who
        b["who"] = pick(who, ALLOWED_WHO[b["place"]], ALLOWED_WHO[b["place"]][0])
        b["face"] = pick(b.get("face"), FACES, "creepy" if b["who"] == "host" else "neutral")
        of = pick(b.pop("other_face", None), FACES, "neutral"); b["otherFace"] = of
        b["emote"] = pick(b.get("emote"), EMOTES, "none"); b["react"] = pick(b.get("react"), EMOTES, "none")
        crowd = pick(b.get("crowd"), CROWD, "none")
        b["crowd"] = "cheer" if crowd in ("cheer", "panic", "run") else "none"
        b["crowdFace"] = ["oh", "scared"] if crowd in ("gasp", "panic") else ["oh"] if crowd == "gawk" else ["happy", "smile"] if crowd == "cheer" else None
        if not b["crowdFace"]: b.pop("crowdFace")
        b["delivery"] = pick(b.get("delivery"), DELIVERY, "normal")
        b["tone"] = "danger" if b.get("tone") == "danger" else "normal"
        b["bang"] = bool(b.get("bang")); b["shelf"] = bool(b.get("shelf")) and b["place"] == "stage"
        sign = clean_sign(b.get("sign"))
        if sign: b["sign"] = sign
        else: b.pop("sign", None)
        g = b.pop("giant", None)
        if b["place"] == "stage" and b["who"] == "host" and g in GIANT: b["giant"] = g
        if b["place"] == "stage":
            b["kipShown"] = b["who"] == "kip" or bool(re.search(r"\b(kip|brother)\b", b["line"].lower())); b["nora"] = nora_state(b["face"] if b["who"] == "nora" else of)
            b["mood"] = 0.5 if b["tone"] == "danger" else 0.0
            if b["shelf"]: b["mood"] = max(b["mood"], 0.6); b["ivyLook"] = 30 + (i * 7) % 40
        b["shots"] = shots_for(b, i)
        b["speaks"] = False          # Nora narrates: the characters' mouths do not move
        b["establish"] = False
        b.pop("shelf", None) if not b["shelf"] else None
        b.update(style="town", scene="saga")

    # hook: the giant on his stage, never starts on a danger beat
    beats[0].update(place="stage", who="host", tone="normal", establish=True, giant=beats[0].get("giant") or "clapOnce", kipShown=False, crowd="cheer", mood=0.0)
    beats[0]["shots"] = ["crowdHigh", "lowHero"]; beats[0]["face"] = "smile"
    if beats[0]["emote"] == "fall": beats[0]["emote"] = "none"
    animate(beats)
    # at least one scary beat in the middle
    if not any(b["tone"] == "danger" for b in beats[1:-1]):
        m = max(1, min(len(beats) - 2, round(len(beats) * 0.5)))
        beats[m].update(tone="danger", bang=True)
    for b in beats:
        if b["tone"] == "danger":
            if b["who"] != "host" and b["emote"] not in ("freeze", "flinch", "panic", "fall"): b["emote"] = random.choice(["freeze", "flinch", "panic"])
            if b["face"] not in SHOCKED and b["who"] != "host": b["face"] = "scared"
            if b["delivery"] == "normal": b["delivery"] = "whisper" if b["who"] == "host" else "shout"
            b["sfx"] = [["hit", 0.15]]
    last = beats[-1]
    if part < PARTS:   # cliffhanger: ends mid-tension, no punchline
        last.update(tone="danger", bang=True, mood=max(last.get("mood", 0), 0.9))
        if last["face"] not in SHOCKED and last["who"] != "host": last["face"] = "scared"
        if last["who"] != "host" and last["emote"] not in ("freeze", "flinch", "panic"): last["emote"] = "freeze"
        last.pop("sign", None)
    else:
        if last["emote"] in ("none", "fall", "freeze", "flinch"): last["emote"] = random.choice(["smug", "cheer", "hips"])
        last.update(tone="normal", mood=0.0)

    rule = ser["rule"]
    keys = ["nora", "kip", "ivy"] + list(ser["keys"]) + [str(w).lower() for w in s.get("keys", [])] + [w.lower() for w in rule.split() if len(w) > 3]
    story = {
        "title": ser["title"], "idea": ser["idea"], "description": ser["description"],
        "series": {"id": ser["id"], "part": part, "of": PARTS, "rule": rule},
        "format": "fast", "fps": 20, "captions": False,
        "keys": list(dict.fromkeys(keys)),
        # one word at a time, normal case, white, like the reference video; key words pop in colour
        "caption": {"words": 1, "y": 0.7, "upper": False, "active": "#ffffff", "keyColors": ["#ffe81e", "#ff3b3b", "#3ee35b"]},
        "music": "audio/bg.mp3", "musicVolume": 0.1, "sound": {"bed": "none", "music": -16, "mood": MOODS[part]},
        "show": {"world": ser.get("world", "meadow"), "theme": ser.get("theme", "sunny"), "seed": ser.get("seed", 3), "title": "THE SATURDAY SHOW", "board": "SATURDAY\nSHOW",
                 "host": HOST, "crowd": {"rows": 4, "perRow": 10}, "shelf": {"ivy": 2, "kip": 3}},
        "beats": beats,
    }
    story["places"] = make_places(story)   # the place plan render.mjs demands
    return story

PLACE_INFO = {   # what scenes/saga.js really builds for each place (render.mjs checks the plan against it)
    "stage": ("the Saturday Show square", lambda sh: f"world:{sh.get('world', 'meadow')}"),
    "home": ("Nora's living room", lambda sh: "room:living"),
    "street": ("the town street", lambda sh: f"world:{sh.get('streetWorld', 'suburb')}"),
}

def make_places(story):
    """story.json \"places\": every line gets a place (render.mjs refuses a video without this plan). Consecutive beats in the same place = one entry."""
    sh = story.get("show") or {}
    places, start, beats = [], 1, story["beats"]
    for i, b in enumerate(beats, 1):
        last = i == len(beats) or beats[i].get("place") != b.get("place")
        if not last:
            continue
        name, build = PLACE_INFO.get(b.get("place"), PLACE_INFO["stage"])
        places.append({"name": name, "lines": [start if start == i else f"{start}-{i}"], "build": build(sh)})
        start = i + 1
    return places

def use_ready_story():
    """READY_STORY=1: render + post the hand-written Part 1 (skill/template/story.saga.json) and start the series from auto/saga_bible.json."""
    state = load_state()
    state["series"], state["part"] = json.loads(READY_BIBLE.read_text()), 1
    save_state(state)
    ready = json.loads(READY.read_text())
    ready["places"] = make_places(ready)
    (T / "story.json").write_text(json.dumps(ready, indent=1))
    print("Ready story: Part 1 of", state["series"]["title"])

def main():
    if os.getenv("READY_STORY") == "1":
        return use_ready_story()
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

MODELS = available_models() if os.getenv("READY_STORY") != "1" else []
main()
