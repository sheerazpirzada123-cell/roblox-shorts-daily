"""Run once on your own computer:  pip install google-auth-oauthlib ; python get_token.py client_secret.json"""
import sys
from google_auth_oauthlib.flow import InstalledAppFlow
c = InstalledAppFlow.from_client_secrets_file(sys.argv[1], ["https://www.googleapis.com/auth/youtube.upload"]).run_local_server(port=0)
print("YT_CLIENT_ID =", c.client_id, "\nYT_CLIENT_SECRET =", c.client_secret, "\nYT_REFRESH_TOKEN =", c.refresh_token)
