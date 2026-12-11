"""Install or update the single-user launchd worker from a trusted checkout."""
import argparse
import datetime
import json
import os
import plistlib
import shutil
import subprocess
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only-pr", type=int)
    parser.add_argument("--auto-push", action="store_true")
    parser.add_argument("--workflow", default="publish-codex-review.yml")
    parser.add_argument("--ref", default="main")
    args = parser.parse_args()
    os.umask(0o077)
    base = Path.home() / "Library/Application Support/neos-codex-review"
    base.mkdir(mode=0o700, parents=True, exist_ok=True)
    source = Path(__file__).resolve().parent
    for name in ("worker.py", "review.py", "common.py"):
        tmp = base / (name + ".new")
        shutil.copyfile(source / name, tmp)
        tmp.replace(base / name)
    key = base / "signer"
    if not key.exists():
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C",
                        "neos-codex-review", "-f", str(key)], check=True)
    config = base / "config.json"
    cli = shutil.which("codex")
    gh = shutil.which("gh")
    if not cli or not gh:
        raise SystemExit("Add the installed codex and gh executables to PATH.")
    start = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if config.exists():
        old = json.loads(config.read_bytes())
        if old.get("only_pr") == args.only_pr:
            start = old["start_at"]
    cfg = {"codex": cli, "codex_home": str(Path.home() / ".codex"), "signing_key": str(key),
           "ref": args.ref, "workflow": args.workflow, "only_pr": args.only_pr,
           "auto_push": args.auto_push, "start_at": start}
    tmp = base / "config.new"
    tmp.write_text(json.dumps(cfg, indent=2))
    tmp.replace(config)
    label = "org.darkneos.codex-review"
    plist = Path.home() / "Library/LaunchAgents" / (label + ".plist")
    plist.parent.mkdir(exist_ok=True)
    path = os.pathsep.join([str(Path(cli).parent), str(Path(gh).parent), "/usr/bin", "/bin"])
    plist.write_bytes(plistlib.dumps({
        "Label": label, "ProgramArguments": ["/usr/bin/python3", str(base / "worker.py"), str(config)],
        "StartInterval": 45, "RunAtLoad": True, "EnvironmentVariables": {"PATH": path},
        "StandardOutPath": str(base / "audit.jsonl"), "StandardErrorPath": str(base / "errors.log")
    }))
    domain = f"gui/{os.getuid()}"
    if subprocess.run(["launchctl", "print", f"{domain}/{label}"], stdout=subprocess.DEVNULL,
                      stderr=subprocess.DEVNULL).returncode == 0:
        subprocess.run(["launchctl", "bootout", f"{domain}/{label}"], check=True)
    subprocess.run(["launchctl", "bootstrap", domain, str(plist)], check=True)
    print("Installed", label, "with public signer", (base / "signer.pub").read_text().strip())


if __name__ == "__main__":
    main()
