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

## Saga (Saturday Show) edition
- Naya scene `skill/template/scenes/saga.js`: stage (giant host + crowd + shelf, show.js se), Nora ka ghar (pink sofa, window, 4 rubber ducks) aur town street. Nora Part 1 mein khud apna intro deti hai ("My name is Nora").
- Pehla test: Actions > Daily Roblox Short > Run workflow: `ready_story` = on, privacy = private. Ye mera likha hua Part 1 (`story.saga.json`) render karta hai, Gemini nahi chalta.
- Aam roz: `ready_story` off; Gemini usi cast (Nora, Kip, Ivy, giant) ki agli parts likhta hai.
- Awaz: default `en-US-AriaNeural` (`TTS_VOICE`, `TTS_PITCH`, `TTS_RATE` se badlein).

## Instagram Reels
- Har public short YouTube ke baad automatically Instagram Reel bhi banta hai (`auto/insta.py`). Private test runs Instagram par post nahi hote.
- Secret: `IG_ACCESS_TOKEN` (long-lived token). Optional: `IG_USER_ID` (khali chhor dein to "me" use hota hai, Instagram Login token ke saath theek hai).
- Agar token Facebook Login / Page wala hai: `IG_USER_ID` secret daalein aur repo Variable `IG_API_HOST` = `graph.facebook.com` set karein.
- Account Business/Creator hona chahiye. Token 60 din mein expire hota hai, refresh karte rahein.
