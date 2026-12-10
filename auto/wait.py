"""Sleeps until a random slot (UTC hour) with random minute and second."""
import datetime as dt, random, time

SLOTS = [15, 16, 17, 18, 19]  # UTC; 8pm-12am Pakistan time
now = dt.datetime.now(dt.timezone.utc)
target = now.replace(hour=random.choice(SLOTS), minute=random.randrange(60), second=random.randrange(60))
secs = max(0, (target - now).total_seconds())
print(f"Posting at {max(target, now):%H:%M:%S} UTC (waiting {secs / 60:.0f} min)", flush=True)
time.sleep(secs)
