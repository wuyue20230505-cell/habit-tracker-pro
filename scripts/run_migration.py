"""Execute a Supabase SQL migration using the Management API.

Requires:
  SUPABASE_PROJECT_REF   e.g. glkimrioysdowwygpliq
  SUPABASE_ACCESS_TOKEN  a Supabase personal access token (sbp_...)
"""
import json
import os
import sys
import urllib.error
import urllib.request

PROJECT_REF = os.environ.get("SUPABASE_PROJECT_REF")
MGMT_TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN")

if not PROJECT_REF or not MGMT_TOKEN:
    sys.exit("Set SUPABASE_PROJECT_REF and SUPABASE_ACCESS_TOKEN before running this script.")

if len(sys.argv) != 2:
    sys.exit("Usage: python run_migration.py <migration.sql>")

with open(sys.argv[1], "r", encoding="utf-8") as f:
    sql = f.read()

data = json.dumps({"query": sql}).encode("utf-8")
req = urllib.request.Request(
    f"https://api.supabase.com/v1/projects/{PROJECT_REF}/query",
    data=data,
    headers={"Authorization": f"Bearer {MGMT_TOKEN}", "Content-Type": "application/json"},
)

try:
    resp = urllib.request.urlopen(req)
    body = resp.read().decode()
    print(f"Status: {resp.status}")
    print(f"Response: {body[:1000]}")
except urllib.error.HTTPError as e:
    print(f"Error {e.code}: {e.read().decode()[:500]}")
    sys.exit(1)
