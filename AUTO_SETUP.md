# Daily auto Short: setup (Roman Urdu)

1. Is folder ki saari files (hidden `.github` bhi) apne GitHub repo ke root mein daalein.
2. Repo > Settings > Secrets and variables > Actions mein ye 4 secrets banayein:
   `GEMINI_API_KEY`, `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN`
   (token na ho to: Google Cloud mein YouTube Data API v3 on karein, "Desktop app" OAuth client banayein,
   phir apne PC par `auto/get_token.py` chalayein.) client_secret.json repo mein upload NA karein.
3. Repo > Settings > Actions > General > Workflow permissions: "Read and write".
4. Actions > Daily Roblox Short > Run workflow (post_now = on, privacy = private). Ye test hai.
5. Video theek ho to bas chhor dein: roz 1 short, 8pm-12am PKT ke beech random waqt par public.

Badalne ke liye: time `auto/wait.py` (SLOTS, UTC), voice `TTS_VOICE` (`auto/make_voice.py`), story `auto/make_story.py`.
"Made for Kids" on hai; badalna ho to workflow ke Upload step mein `MADE_FOR_KIDS: "false"` add karein.
