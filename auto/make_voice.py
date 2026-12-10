"""Free edge-tts voice with exact word times -> voice/voice.mp3 + voice/timing.json.

Tuned for a high-energy, fast-talking Roblox Shorts narrator: ~1.2x speech rate (the hook a touch faster), a brighter pitch,
dead air trimmed off the end of every line and only a 20 ms gap between lines. Override with TTS_VOICE / TTS_RATE (percent) / TTS_PITCH (Hz).
"""
import asyncio, json, os, subprocess, wave
from pathlib import Path
import edge_tts

T = Path(__file__).resolve().parent.parent / "skill" / "template"
V = T / "voice"; V.mkdir(exist_ok=True)
VOICE = os.getenv("TTS_VOICE") or "en-US-AnaNeural"
RATE_PCT = max(15, min(25, int(os.getenv("TTS_RATE") or 20)))   # +15..+25 % = 1.15x-1.25x
PITCH_HZ = int(os.getenv("TTS_PITCH") or 8)                       # a little higher and punchier
GAP, RATE = 0.02, 44100                                           # zero dead air between sentences
# cut the silence at the END of each line only (leading silence stays, so the word times still line up)
TRIM_END = "areverse,silenceremove=start_periods=1:start_duration=0:start_threshold=-45dB,areverse"

async def speak(text, out, rate_pct, pitch_hz):
    words = []
    com = edge_tts.Communicate(text, VOICE, rate=f"+{rate_pct}%", pitch=f"+{pitch_hz}Hz", boundary="WordBoundary")
    with open(out, "wb") as f:
        async for c in com.stream():
            if c["type"] == "audio":
                f.write(c["data"])
            elif c["type"] == "WordBoundary":
                a = c["offset"] / 1e7
                words.append((c["text"], a, a + c["duration"] / 1e7))
    return words

async def main():
    story = json.loads((T / "story.json").read_text())
    t, lines, pcm = 0.0, [], b""
    for i, beat in enumerate(story["beats"]):
        mp3, wav = V / f"l{i}.mp3", V / f"l{i}.wav"
        # the hook and the twist hit a bit faster / harder than the middle
        rate = min(25, RATE_PCT + 4) if i == 0 else RATE_PCT
        pitch = PITCH_HZ + (3 if beat.get("tone") == "danger" else 0)
        words = await speak(beat["line"], mp3, rate, pitch)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-af", TRIM_END, "-ac", "1", "-ar", str(RATE), str(wav)], check=True)
        with wave.open(str(wav)) as w:
            data = w.readframes(w.getnframes())
        dur = len(data) / 2 / RATE
        lines.append({"index": i, "text": beat["line"], "start": round(t, 3), "end": round(t + dur, 3),
                      "words": [{"word": x, "start": round(t + a, 3), "end": round(t + min(b, dur), 3)} for x, a, b in words if a < dur]})
        pcm += data + b"\0\0" * int(GAP * RATE)
        t += len(data) / 2 / RATE + int(GAP * RATE) / RATE
    with wave.open(str(V / "all.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(V / "all.wav"), "-q:a", "2", str(V / "voice.mp3")], check=True)
    (V / "timing.json").write_text(json.dumps({"duration": round(t, 3), "lines": lines}))
    print(f"Voice: {t:.1f}s at +{RATE_PCT}% rate")

asyncio.run(main())
