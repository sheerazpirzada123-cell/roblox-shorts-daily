"""Uploads out/short.mp4 as a Short, then records the day and topic."""
import datetime, json, os
from pathlib import Path
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

ROOT = Path(__file__).resolve().parent.parent
T = ROOT / "skill" / "template"
story = json.loads((T / "story.json").read_text())

creds = Credentials(None, refresh_token=os.environ["YT_REFRESH_TOKEN"], client_id=os.environ["YT_CLIENT_ID"],
                    client_secret=os.environ["YT_CLIENT_SECRET"], token_uri="https://oauth2.googleapis.com/token")
yt = build("youtube", "v3", credentials=creds)
body = {
    "snippet": {"title": f"{story['title'][:90]} #Shorts", "categoryId": "24",
                "description": f"{story['description']}\n\n#shorts #story #animation",
                "tags": ["shorts", "story", "animation", "in this town"]},
    "status": {"privacyStatus": os.getenv("PRIVACY") or "public",
               "selfDeclaredMadeForKids": (os.getenv("MADE_FOR_KIDS") or "true") == "true"},
}
req = yt.videos().insert(part="snippet,status", body=body,
                         media_body=MediaFileUpload(str(T / "out" / "short.mp4"), resumable=True))
res = None
while res is None:
    _, res = req.next_chunk(num_retries=5)
print("Uploaded: https://youtube.com/shorts/" + res["id"])

if body["status"]["privacyStatus"] != "public":
    raise SystemExit(0)  # test uploads do not count as today's short
for name, item in (("used_topics.json", story["idea"]), ("posted.json", datetime.date.today().isoformat())):
    p = ROOT / "auto" / name
    data = json.loads(p.read_text()) if p.exists() else []
    p.write_text(json.dumps((data + [item])[-300:], indent=1))
