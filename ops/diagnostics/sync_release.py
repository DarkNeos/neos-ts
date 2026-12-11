"""Register the release manifest served by the team's static site."""
import json
import os
import re
import tempfile
from pathlib import Path
from time import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, build_opener

URL = "https://neos.moecube.com/diagnostics-release.json"
STATE = Path("/var/lib/neos-diagnostic-releases/current.json")
PATTERN = re.compile(r"neos-(?:[0-9a-f]{12}-)?[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")


class SameEndpoint(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def sync():
    now = int(time())
    try:
        with build_opener(SameEndpoint).open(f"{URL}?minute={now // 60}", timeout=8) as response:
            data = response.read(1025)
    except HTTPError as error:
        if error.code == 404:
            return  # The first instrumented build has not been published yet.
        raise
    if len(data) > 1024 or not data.lstrip().startswith(b"{"):
        return  # The static site's SPA fallback may serve index.html.
    release = json.loads(data)["release"]
    if not isinstance(release, str) or not PATTERN.fullmatch(release):
        raise ValueError("Invalid site release manifest")
    previous = json.loads(STATE.read_text()) if STATE.exists() else {}
    versions = {key: seen for key, seen in previous.items() if seen > now - 7 * 86400}
    versions[release] = now
    with tempfile.NamedTemporaryFile(mode="w", dir=STATE.parent, delete=False) as f:
        json.dump(versions, f)
    os.chmod(f.name, 0o644)
    os.replace(f.name, STATE)


if __name__ == "__main__":
    sync()
