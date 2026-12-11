"""Verify the host signature and publish with the workflow's repository token."""
import json
import os
import subprocess
import tempfile
from pathlib import Path

from common import BOT, CONTEXT, NAMESPACE, ReviewError, acknowledged, api, checked_identity, description, run, tag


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
    pr = api(f"pulls/{number}")
    if pr["state"] != "open" or pr["draft"] or pr["head"]["sha"] != sha or acknowledged(data):
        return
    run_url = f"https://github.com/DarkNeos/neos-ts/actions/runs/{os.environ['GITHUB_RUN_ID']}"
    target = run_url
    if data["ok"]:
        marker = tag(event)
        reviews = api(f"pulls/{number}/reviews?per_page=100", pages=True)
        existing = next((r for r in reviews if r["user"]["login"] == BOT and r["commit_id"] == sha
                         and marker in r["body"]), None)
        if existing:
            target = existing["html_url"]
        else:
            comments = data["comments"]
            summary = f"{len(comments)} inline finding(s)." if comments else "No actionable findings in this diff."
            body = f"Codex reviewed `{sha}`. {summary}\n\n{marker}"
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
