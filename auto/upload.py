"""Uploads out/short.mp4 as a Short, then records the day, the topic and the series progress (Part 1-4)."""
import datetime, json, os
from pathlib import Path
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

ROOT = Path(__file__).resolve().parent.parent
T = ROOT / "skill" / "template"
story = json.loads((T / "story.json").read_text())
series = story.get("series") or {}
part, of = series.get("part"), series.get("of", 4)

creds = Credentials(None, refresh_token=os.environ["YT_REFRESH_TOKEN"], client_id=os.environ["YT_CLIENT_ID"],
                    client_secret=os.environ["YT_CLIENT_SECRET"], token_uri="https://oauth2.googleapis.com/token")
yt = build("youtube", "v3", credentials=creds)

tail = f" (Part {part}/{of}) #Shorts" if part else " #Shorts"
title = story["title"][: 100 - len(tail)].rstrip() + tail          # YouTube titles are 100 characters at most
if part and part < of:
    more = f"Part {part} of {of}. Part {part + 1} comes tomorrow, follow so you don't miss it!"
elif part:
    more = f"Part {part} of {of}: the finale! A brand-new mystery story starts tomorrow."
else:
    more = ""
body = {
    "snippet": {"title": title, "categoryId": "24",
                "description": f"{story['description']}\n\n{more}\n\n#shorts #roblox #robloxstory #scary #mystery #story #animation".replace("\n\n\n", "\n\n"),
                "tags": ["shorts", "roblox", "roblox story", "story", "animation", "scary story", "roblox horror", "mystery", "creepy story"] + ([f"part {part}"] if part else []) + ([story["genre"].lower()] if story.get("genre") else [])},
    "status": {"privacyStatus": os.getenv("PRIVACY") or "public",
               "selfDeclaredMadeForKids": (os.getenv("MADE_FOR_KIDS") or "false") == "true"},
}
req = yt.videos().insert(part="snippet,status", body=body,
                         media_body=MediaFileUpload(str(T / "out" / "short.mp4"), resumable=True))
res = None
while res is None:
    _, res = req.next_chunk(num_retries=5)
print("Uploaded: https://youtube.com/shorts/" + res["id"])

if body["status"]["privacyStatus"] != "public":
    raise SystemExit(0)  # test uploads do not count as today's short (and do not burn a part of the series)
for name, item in (("used_topics.json", story["idea"]), ("posted.json", datetime.date.today().isoformat())):
    p = ROOT / "auto" / name
    data = json.loads(p.read_text()) if p.exists() else []
    if name == "used_topics.json" and item in data:
        continue                                              # the series premise was already stored when the series started
    p.write_text(json.dumps((data + [item])[-300:], indent=1))

# advance the series: Part 1 -> 2 -> 3 -> 4, then reset so the next run writes a brand-new "In This Town..." story
if part:
    sp = ROOT / "auto" / "series.json"
    state = json.loads(sp.read_text()) if sp.exists() else {"series": None, "part": 1}
    ser = state.get("series")
    if ser and ser.get("id") == series.get("id"):
        ser.setdefault("done", []).append({"part": part, "lines": [b["line"] for b in story["beats"]]})
        if part >= of:
            state["series"], state["part"] = None, 1
            print("Series finished: the next run starts a new story.")
        else:
            state["part"] = part + 1
            print(f"Next run: Part {part + 1}/{of}")
        sp.write_text(json.dumps(state, indent=1))
