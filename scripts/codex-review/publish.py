"""Verify the host signature and publish with the workflow's repository token."""
import json
import os
import subprocess
import tempfile
from pathlib import Path

from common import CONTEXT, NAMESPACE, ReviewError, acknowledged, api, checked_identity, current_diff, description, published_review, run, tag


def verified_result():
    inputs = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())["inputs"]
    raw = inputs["result"].encode()
    key = os.environ["SIGNER"].strip()
    if "\n" in key or not key.startswith("ssh-ed25519 "):
        raise ReviewError("Missing review host public key")
    with tempfile.TemporaryDirectory() as folder:
        allowed = Path(folder) / "allowed"
        allowed.write_text("review-host " + key + "\n")
        sig = Path(folder) / "signature"
        sig.write_text(inputs["signature"])
        run(["ssh-keygen", "-Y", "verify", "-f", str(allowed), "-I", "review-host",
             "-n", NAMESPACE, "-s", str(sig)], data=raw)
    data = json.loads(raw)
    checked_identity(data)
    if str(data["pr"]) != inputs["pr"]:
        raise ReviewError("Invalid concurrency group")
    return data


def publish(data):
    number, sha, event = data["pr"], data["sha"], data["event"]
    existing = published_review(number, event) if data["ok"] else None
    if existing:
        sha = existing["commit_id"]
    if acknowledged(dict(data, sha=sha)):
        return
    target = f"https://github.com/DarkNeos/neos-ts/actions/runs/{os.environ['GITHUB_RUN_ID']}"
    if existing:
        target = existing["html_url"]
    else:
        current = api(f"pulls/{number}")
        if current["state"] != "open" or current["draft"] or not current_diff(current, data):
            return
        if data["ok"]:
            comments = data["comments"]
            summary = f"{len(comments)} inline finding(s)." if comments else "No actionable findings in this diff."
            body = f"Codex reviewed `{sha}`. {summary}\n\n{tag(event)}"
            result = api(f"pulls/{number}/reviews", body={"commit_id": sha, "event": "COMMENT",
                         "body": body, "comments": comments})
            target = result["html_url"]
    api(f"statuses/{sha}", body={"state": "success" if data["ok"] else "failure",
        "context": CONTEXT, "description": description(event, data["ok"]), "target_url": target})
    if not data["ok"]:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
            summary.write(f"Codex could not review PR #{number} at `{sha}`. "
                          "Post `/codex-review` in the PR conversation to retry.\n")


if __name__ == "__main__":
    try:
        publish(verified_result())
    except (ReviewError, KeyError, ValueError, OSError, subprocess.SubprocessError):
        raise SystemExit("Could not verify or publish the review result.")
