"""Free edge-tts voice with exact word times -> voice/voice.mp3 + voice/timing.json."""
import asyncio, json, os, subprocess, wave
from pathlib import Path
import edge_tts

T = Path(__file__).resolve().parent.parent / "skill" / "template"
V = T / "voice"; V.mkdir(exist_ok=True)
VOICE = os.getenv("TTS_VOICE") or "en-US-AnaNeural"
GAP, RATE = 0.1, 44100

async def speak(text, out):
    words = []
    com = edge_tts.Communicate(text, VOICE, rate="+12%", boundary="WordBoundary")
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
        words = await speak(beat["line"], mp3)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-ac", "1", "-ar", str(RATE), str(wav)], check=True)
        with wave.open(str(wav)) as w:
            data = w.readframes(w.getnframes())
        dur = len(data) / 2 / RATE
        lines.append({"index": i, "text": beat["line"], "start": round(t, 3), "end": round(t + dur, 3),
                      "words": [{"word": x, "start": round(t + a, 3), "end": round(t + b, 3)} for x, a, b in words]})
        pcm += data + b"\0\0" * int(GAP * RATE)
        t += len(data) / 2 / RATE + int(GAP * RATE) / RATE
    with wave.open(str(V / "all.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(V / "all.wav"), "-q:a", "2", str(V / "voice.mp3")], check=True)
    (V / "timing.json").write_text(json.dumps({"duration": round(t, 3), "lines": lines}))
    print(f"Voice: {t:.1f}s")

asyncio.run(main())
