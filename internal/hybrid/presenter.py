"""One explicit invocation, one scenario. The local mode opens no socket to Render."""
import argparse
import getpass
import http.client
import json
import re
import secrets
import signal
import ssl
import subprocess
import sys
import warnings

HOST = "greenquest-exp01-academic.onrender.com"
PATH = "/api/academic/hybrid-demo"
SCENARIO = {"scenario_id": "hybrid-academic-v1"}
LIMIT = 8192


def local():
    from fastapi.testclient import TestClient
    from ml.experiments.exp01.academic_api import create_demo

    token = secrets.token_urlsafe(32)
    with TestClient(create_demo(token), follow_redirects=False) as client:
        response = client.post(PATH, json=SCENARIO, headers={"Authorization": "Bearer " + token})
        if response.status_code != 200:
            raise ValueError("Unavailable")
        return response.content


def cloud(token):
    if not re.fullmatch(r"[!-~]{32,512}", token):
        raise ValueError("Invalid token")
    # HTTPSConnection makes one request, with no redirect or retry handler.
    conn = http.client.HTTPSConnection(HOST, timeout=90, context=ssl.create_default_context())
    try:
        conn.request("POST", PATH, body=json.dumps(SCENARIO), headers={
            "Content-Type": "application/json", "Authorization": "Bearer " + token,
            "Cache-Control": "no-store",
        })
        response = conn.getresponse()
        if response.status != 200 or response.headers.get_content_type() != "application/json":
            raise ValueError("Unavailable")
        return response.read(LIMIT + 1)
    finally:
        conn.close()


def cancel(*_):
    raise KeyboardInterrupt


def request(mode, token=None):
    # POSIX foreground CLI. Fail closed if a protected prompt or deadline is unavailable.
    try:
        if mode == "offline":
            return None
        if mode == "cloud" and token is None:
            if not sys.stdin.isatty():
                return None
            with warnings.catch_warnings():
                warnings.simplefilter("error", getpass.GetPassWarning)
                token = getpass.getpass("Academic bearer token (hidden): ")
        signal.alarm(90)
        data = local() if mode == "local" else cloud(token)
        if len(data) <= LIMIT:
            return json.loads(data)
    except (Exception, KeyboardInterrupt):
        return None
    finally:
        signal.alarm(0)
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("local", "offline", "cloud"))
    mode = parser.parse_args().mode
    for sig in (signal.SIGALRM, signal.SIGTERM, signal.SIGTSTP, signal.SIGHUP):
        signal.signal(sig, cancel)
    print("GreenQuest | fictional hybrid-academic-v1 |", mode, flush=True)
    rows = request(mode)
    return subprocess.run(["node", "--import", "tsx", "internal/hybrid/rank.mjs"],
                          input=json.dumps(rows), text=True, timeout=15).returncode


if __name__ == "__main__":
    sys.exit(main())
