"""Operations shared by the trusted worker and the GitHub-hosted publisher."""
import json
import re
import subprocess

REPO = "repos/DarkNeos/neos-ts"
CONTEXT = "Codex PR review"
BOT = "github-actions[bot]"
NAMESPACE = "neos-pr-review-v1"


class ReviewError(Exception):
    """Fixed diagnostic suitable for a status or an operator log."""


def run(args, *, data=None, timeout=90, **kwargs):
    try:
        return subprocess.run(args, input=data, check=True, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=timeout, **kwargs).stdout
    except (OSError, subprocess.SubprocessError):
        raise ReviewError("Command unavailable or unsuccessful") from None


def api(path, *, pages=False, body=None):
    args = ["gh", "api", "--hostname", "github.com"]
    if pages:
        args += ["--paginate", "--slurp"]
    if body is not None:
        args += ["--method", "POST", "--input", "-"]
    output = run(args + [f"{REPO}/{path}"], data=encode(body) if body is not None else None)
    result = json.loads(output) if output.strip() else None
    return [item for page in result for item in page] if pages else result


def encode(value):
    return json.dumps(value, ensure_ascii=True, separators=(",", ":")).encode()


def tag(event):
    return f"<!-- neos-codex:{event} -->"


def description(event, ok):
    return ("Reviewed " if ok else "Review failed ") + event


def checked_identity(data):
    if (type(data["pr"]) is not int or data["pr"] < 1
            or not re.fullmatch(r"[0-9a-f]{40}", data["sha"])
            or not re.fullmatch(r"(open|ready|comment|push)-[a-zA-Z0-9-]{1,70}", data["event"])):
        raise ReviewError("Invalid review identity")


def current_diff(pr, data):
    return (pr["head"]["sha"] == data["sha"] and pr["base"]["sha"] == data.get("base_sha")
            and pr["base"]["ref"] == data.get("base_ref"))


def published_review(number, event):
    reviews = api(f"pulls/{number}/reviews?per_page=100", pages=True)
    return next((r for r in reviews if r["user"]["login"] == BOT and r["state"] == "COMMENTED"
                 and (r["body"] or "").endswith(tag(event))), None)


def acknowledged(data):
    expected = description(data["event"], data["ok"])
    statuses = api(f"commits/{data['sha']}/statuses?per_page=100", pages=True)
    return any(s["context"] == CONTEXT and s["description"] == expected
               and s["creator"]["login"] == BOT for s in statuses)
