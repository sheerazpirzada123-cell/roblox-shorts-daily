"""Free edge-tts voice with exact word times -> voice/voice.mp3 + voice/timing.json.

Tuned for a high-energy, fast-talking Roblox "In This Town..." narrator (still only edge-tts, no other service):
  * ~1.2x speech rate, dead air trimmed off the end of every line, but short *designed* pauses: a breath after the hook,
    a beat of silence before a rule-break / cliffhanger, and a hold at the end of the part (the "to be continued" frame)
  * the hook is read as "In this town... <rule>" (an ellipsis pause while the aerial establishing shot plays)
  * per-character voices: hero = TTS_VOICE (en-US-AnaNeural), friend = TTS_VOICE_FRIEND (en-US-GuyNeural); set it to the
    same voice to go back to a single voice
  * per-beat delivery from story.json ("delivery": normal | excited | shout | whisper | sad, plus the face and tone) and per-part
    style (Part 3 is faster / tenser, Part 4 lands the payoff)
Override with TTS_VOICE / TTS_VOICE_FRIEND / TTS_RATE (percent, 15-25) / TTS_PITCH / TTS_PITCH_FRIEND (Hz).
"""
import asyncio, json, os, re, subprocess, wave
from pathlib import Path
import edge_tts

T = Path(__file__).resolve().parent.parent / "skill" / "template"
V = T / "voice"; V.mkdir(exist_ok=True)
VOICE = {"hero": os.getenv("TTS_VOICE") or "en-US-AnaNeural", "friend": os.getenv("TTS_VOICE_FRIEND") or "en-US-GuyNeural"}
RATE_PCT = max(15, min(25, int(os.getenv("TTS_RATE") or 20)))     # +15..+25 % = 1.15x-1.25x
PITCH = {"hero": int(os.getenv("TTS_PITCH") or 8), "friend": int(os.getenv("TTS_PITCH_FRIEND") or 2)}   # Hz: hero a little higher and punchier
RATE = 44100
# cut the silence at the END of each line only (leading silence stays, so the word times still line up)
TRIM_END = "areverse,silenceremove=start_periods=1:start_duration=0:start_threshold=-45dB,areverse"

# how a line is delivered: (rate %, pitch Hz, volume %)
DELIVERY = {"normal": (0, 0, 0), "excited": (3, 3, 6), "shout": (2, 4, 14), "whisper": (-9, -3, -22), "sad": (-6, -3, -4)}
FACE_DELIVERY = {"laugh": "excited", "grin": "excited", "happy": "excited", "scream": "shout", "angry": "shout", "sad": "sad", "worried": "sad"}
PART_STYLE = {1: (0, 0), 2: (1, 0), 3: (3, 1), 4: (0, 1)}        # (rate %, pitch Hz) added per part: Part 3 is the tense, fast one
GAP_LINE, GAP_HOOK, GAP_DANGER, GAP_BEFORE_LAST = 0.05, 0.16, 0.2, 0.14   # seconds of silence after a line
HOLD_CLIFF, HOLD_END = 0.6, 0.4                                   # silence after the very last line (the cliffhanger / the payoff lands)

def clamp(v, a, b):
    return max(a, min(b, v))

def prep(text, i, beat):
    """Punctuation that makes the TTS pause and stress the way a Roblox story narrator does."""
    t = re.sub(r"\s+", " ", text).strip()
    t = re.sub(r"\s*[\u2014\u2013]\s*", ", ", t).replace(" - ", ", ")
    t = re.sub(r"\b([A-Z]{3,})\b", lambda m: m.group(1).capitalize(), t)       # SHOUTED words: TTS may spell them letter by letter
    if i == 0 or beat.get("establish"):
        t = re.sub(r"^(in this town)\s*,\s*", lambda m: m.group(1) + "... ", t, flags=re.I)   # a beat of air while the aerial shot plays
    if beat.get("tone") == "danger" and not re.search(r"[.!?]$", t):
        t += "!"
    elif beat.get("tone") == "danger":
        t = re.sub(r"\.$", "!", t)
    return t

def delivery_for(beat, i, n, part, role):
    name = beat.get("delivery") or "normal"
    if name == "normal":
        name = "shout" if beat.get("tone") == "danger" else FACE_DELIVERY.get(beat.get("face"), "normal")
    dr, dp, dv = DELIVERY.get(name, DELIVERY["normal"])
    pr, pp = PART_STYLE.get(part, (0, 0))
    rate = RATE_PCT + pr + dr + (1 if role == "friend" else 0)
    pitch = PITCH[role] + pp + dp + (1 if beat.get("face") in ("laugh", "grin", "happy") else 0)
    if i == 0:
        rate += 4; pitch += 1                                   # the hook hits a bit faster / harder than the middle
    if i == n - 1:
        if part < 4: rate -= 6; pitch += 2                      # the cliffhanger tease: slower, leaning in
        else: rate -= 2; pitch += 1                             # the payoff: a little slower so the punchline lands
    return clamp(rate, 8, 30), pitch, dv

def gap_after(beat, i, n, nxt, part):
    if i == n - 1:
        return HOLD_CLIFF if part < 4 else HOLD_END
    if i == 0 or beat.get("establish"):
        return GAP_HOOK
    if beat.get("tone") == "danger" or (nxt or {}).get("tone") == "danger":
        return GAP_DANGER
    if i == n - 2:
        return GAP_BEFORE_LAST
    return GAP_LINE

async def speak(text, out, voice, rate, pitch, vol):
    words = []
    com = edge_tts.Communicate(text, voice, rate=f"{rate:+d}%", pitch=f"{pitch:+d}Hz", volume=f"{vol:+d}%", boundary="WordBoundary")
    with open(out, "wb") as f:
        async for c in com.stream():
            if c["type"] == "audio":
                f.write(c["data"])
            elif c["type"] == "WordBoundary":
                a = c["offset"] / 1e7
                words.append((c["text"], a, a + c["duration"] / 1e7))
    return words

async def speak_safe(text, out, role, rate, pitch, vol):
    """edge-tts hiccups happen: retry, and fall back to the hero voice if the friend voice name is not available."""
    err = None
    for attempt in range(4):
        voice = VOICE[role] if attempt < 3 else VOICE["hero"]
        try:
            words = await speak(text, out, voice, rate, pitch, vol)
            if Path(out).stat().st_size > 800:
                return words
        except Exception as e:
            err = e
        await asyncio.sleep(1.5 * (attempt + 1))
    raise SystemExit(f"edge-tts failed for '{text}': {err}")

def estimate_words(text, dur):
    """No word boundaries came back (some voices only send sentences): spread the words over the line by length."""
    ws = text.split()
    if not ws: return []
    tot = sum(len(w) + 1 for w in ws); t, out = 0.0, []
    for w in ws:
        d = dur * (len(w) + 1) / tot
        out.append((w, t, t + d)); t += d
    return out

async def main():
    story = json.loads((T / "story.json").read_text())
    part = int((story.get("series") or {}).get("part") or 1)
    beats = story["beats"]; n = len(beats)
    t, lines, pcm = 0.0, [], b""
    for i, beat in enumerate(beats):
        role = "friend" if beat.get("who") == "friend" else "hero"
        mp3, wav = V / f"l{i}.mp3", V / f"l{i}.wav"
        rate, pitch, vol = delivery_for(beat, i, n, part, role)
        words = await speak_safe(prep(beat["line"], i, beat), mp3, role, rate, pitch, vol)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-af", TRIM_END, "-ac", "1", "-ar", str(RATE), str(wav)], check=True)
        with wave.open(str(wav)) as w:
            data = w.readframes(w.getnframes())
        dur = len(data) / 2 / RATE
        if not words:
            words = estimate_words(beat["line"], dur)
        lines.append({"index": i, "text": beat["line"], "start": round(t, 3), "end": round(t + dur, 3),
                      "words": [{"word": x, "start": round(t + a, 3), "end": round(t + min(b, dur), 3)} for x, a, b in words if a < dur]})
        gap = gap_after(beat, i, n, beats[i + 1] if i + 1 < n else None, part)
        pcm += data + b"\0\0" * int(gap * RATE)
        t += len(data) / 2 / RATE + int(gap * RATE) / RATE
    with wave.open(str(V / "all.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(V / "all.wav"), "-q:a", "2", str(V / "voice.mp3")], check=True)
    (V / "timing.json").write_text(json.dumps({"duration": round(t, 3), "lines": lines}))
    print(f"Voice: {t:.1f}s, part {part}, base +{RATE_PCT}% rate, voices {VOICE['hero']} / {VOICE['friend']}")

asyncio.run(main())
