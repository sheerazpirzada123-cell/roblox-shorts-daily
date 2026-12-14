"""Posts out/short.mp4 as an Instagram Reel (Graph API, resumable upload: no public video URL needed).

Secrets / env:
  IG_ACCESS_TOKEN  required. Long-lived Instagram token.
  IG_USER_ID       optional. Instagram account id. Default "me" (works with Instagram Login tokens).
  IG_API_HOST      optional. Default graph.instagram.com (Instagram Login token).
                   Facebook Login / Page token use: graph.facebook.com (and then set IG_USER_ID).
  IG_API_VERSION   optional. Default v21.0
"""
import json, os, sys, time
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
T = ROOT / "skill" / "template"
VIDEO = T / "out" / "short.mp4"

TOKEN = os.environ.get("IG_ACCESS_TOKEN", "").strip()
if not TOKEN:
    print("IG_ACCESS_TOKEN not set: skipping Instagram.")
    raise SystemExit(0)
VER = (os.environ.get("IG_API_VERSION") or "v21.0").strip()
UID = (os.environ.get("IG_USER_ID") or "").strip()
HOST = (os.environ.get("IG_API_HOST") or "").strip()


def detect():
    """Only a token is needed: find out which API it belongs to and which Instagram account it controls."""
    # 1) Instagram Login token (graph.instagram.com)
    try:
        r = requests.get(f"https://graph.instagram.com/{VER}/me", params={"fields": "user_id,username", "access_token": TOKEN}, timeout=60)
        j = r.json()
        if r.status_code < 400 and "error" not in j:
            return "graph.instagram.com", str(j.get("user_id") or j.get("id") or "me")
    except Exception:
        pass
    # 2) Facebook Login / Page token (graph.facebook.com): find the Instagram account linked to a Page
    try:
        r = requests.get(f"https://graph.facebook.com/{VER}/me/accounts",
                         params={"fields": "instagram_business_account,access_token", "access_token": TOKEN}, timeout=60)
        for page in r.json().get("data", []):
            ig = (page.get("instagram_business_account") or {}).get("id")
            if ig:
                return "graph.facebook.com", ig
        r = requests.get(f"https://graph.facebook.com/{VER}/me",
                         params={"fields": "instagram_business_account", "access_token": TOKEN}, timeout=60)
        ig = (r.json().get("instagram_business_account") or {}).get("id")
        if ig:
            return "graph.facebook.com", ig
    except Exception:
        pass
    return None, None


HOST = HOST.replace("https://", "").replace("http://", "").strip("/")
if not HOST:
    # token ki shakal se host pata chal jata hai: IG... = Instagram Login, EAA... = Facebook Login
    HOST = "graph.instagram.com" if TOKEN.startswith("IG") else ("graph.facebook.com" if TOKEN.startswith("EAA") else "")
if not (HOST and UID):
    d_host, d_uid = detect()
    if not d_host and not (HOST and UID):
        print("Instagram: account nahi mila. Token expire hai ya permissions kam hain "
              "(pages_show_list, instagram_basic, instagram_content_publish), "
              "ya Page Business Portfolio mein hai. "
              "FIX: GitHub secret IG_USER_ID mein Instagram account ki numeric ID daalo.")
        raise SystemExit(1)
    HOST, UID = HOST or d_host, UID or d_uid
print(f"Instagram: using {HOST}, account {UID}")
BASE = f"https://{HOST}/{VER}"

story = json.loads((T / "story.json").read_text())
series = story.get("series") or {}
part, of = series.get("part"), series.get("of", 4)

if part and part < of:
    more = f"Part {part}/{of}. Part {part + 1} tomorrow, follow so you don't miss it!"
elif part:
    more = f"Part {part}/{of}: the finale! A brand-new story starts tomorrow."
else:
    more = ""
tags = "#roblox #robloxstory #robloxedit #story #mystery #scary #animation #reels #shorts #fyp"
caption = "\n\n".join(x for x in (story["title"], story.get("description", ""), more, tags) if x)[:2200]


def check(r, what):
    try:
        j = r.json()
    except Exception:
        j = {"raw": r.text[:500]}
    if r.status_code >= 400 or "error" in j:
        print(f"Instagram {what} failed: {r.status_code} {j}")
        raise SystemExit(1)
    return j


# 1) create the Reel container (resumable)
r = requests.post(f"{BASE}/{UID}/media", data={
    "media_type": "REELS", "upload_type": "resumable", "caption": caption,
    "share_to_feed": "true", "access_token": TOKEN}, timeout=60)
j = check(r, "container")
cid = j["id"]
upload_uri = j.get("uri") or f"https://rupload.facebook.com/ig-api-upload/{VER}/{cid}"

# 2) send the video bytes
size = VIDEO.stat().st_size
with open(VIDEO, "rb") as f:
    r = requests.post(upload_uri, headers={
        "Authorization": f"OAuth {TOKEN}", "offset": "0", "file_size": str(size)},
        data=f, timeout=900)
check(r, "video upload")
print(f"Video sent to Instagram ({size // 1024} KB), waiting for processing...")

# 3) wait until Instagram finished processing
for _ in range(60):  # up to ~10 min
    time.sleep(10)
    r = requests.get(f"{BASE}/{cid}", params={"fields": "status_code,status", "access_token": TOKEN}, timeout=60)
    j = check(r, "status")
    code = j.get("status_code")
    if code == "FINISHED":
        break
    if code in ("ERROR", "EXPIRED"):
        print("Instagram processing failed:", j)
        raise SystemExit(1)
else:
    print("Instagram processing timed out.")
    raise SystemExit(1)

# 4) publish
for attempt in range(5):
    r = requests.post(f"{BASE}/{UID}/media_publish", data={"creation_id": cid, "access_token": TOKEN}, timeout=60)
    if r.status_code < 400 and "error" not in r.json():
        break
    print("publish retry:", r.text[:300])
    time.sleep(15)
else:
    print("Instagram publish failed.")
    raise SystemExit(1)

mid = r.json()["id"]
link = requests.get(f"{BASE}/{mid}", params={"fields": "permalink", "access_token": TOKEN}, timeout=60).json().get("permalink", mid)
print("Posted on Instagram:", link)
