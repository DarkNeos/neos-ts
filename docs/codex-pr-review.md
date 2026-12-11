# Codex pull request review

A macOS LaunchAgent on the designated review host observes open pull requests on DarkNeos/neos-ts. It reviews newly opened, ready pull requests and transitions from draft to ready. A maintainer can post `/codex-review` as a new PR conversation comment to review the current head, including after a fix or a failure. Set `auto_push` to true in the host configuration to review new heads of ready pull requests. A superseded head gives way to the current head.

The host reads changed files from GitHub, checks the head around the read and sends numbered patch data to the installed Codex CLI. PR code is never checked out or executed. The isolated invocation receives no GitHub credential or SSH agent. The model returns structured findings on added or deleted lines. The worker validates line anchors and limits the size of results before sending them. Binary changes are listed as metadata. An incomplete or oversized textual diff produces a visible failure.

The worker signs each result with a host-specific SSH signing key and dispatches the publisher on a trusted ref using its configured GitHub CLI identity. The GitHub-hosted job authenticates the result with the configured public key and writes one COMMENT review using the repository's short-lived Actions bot token. A commit status shows the outcome. The signed event ID, PR number and reviewed SHA connect each review to the worker log. The publisher serializes duplicate deliveries and reconciles the bot-authored review marker before posting. SQLite retains received requests and signed results through service restarts.

## Verification

Exercise a boundary regression in a draft test PR, mark it ready and inspect Files changed for the bot's suggested fix. Push the fix and request another review from the conversation. Correlate both review commits with the CLI completion records on the host. Make the configured CLI unavailable for a test request, inspect the failure status and retry after restoring it. Submit the same signed result twice and count matching reviews.

## Install and operate

On the review Mac, sign in to Codex CLI and configure GitHub CLI for read access to PRs, collaborator permissions and statuses, and write access to workflow dispatches. Use the trusted machine configuration. The host login dispatches work and the Actions token authors reviews. Make both CLIs available on PATH. From a trusted checkout, run:

```sh
python3 scripts/codex-review/install.py
```

Set the repository Actions variable `CODEX_REVIEW_SIGNER` to the printed Ed25519 **public** key. The private key stays in the worker's mode-0700 application support directory. GitHub-hosted Actions must be enabled. The macOS user must be logged in for its LaunchAgent to run. No inbound connection or repository SSH secret is required.

The worker checks for changes every 45 seconds. An initial installation starts with new events. To include pushes to ready PRs, rerun the installer with `--auto-push`. A new `/codex-review` comment from a user with repository write access requests a fresh review. A pending opening, ready or manual request follows the current head and target until delivery. A push-specific request expires when a newer push replaces it. An unavailable CLI, invalid result, missing patch or input above 240,000 encoded bytes yields a failed **Codex PR review** commit status. Restore the CLI and post the comment again. Opening the status links to the publisher run or submitted review.

Inspect `~/Library/Application Support/neos-codex-review/audit.jsonl` on the review host for the PR, head SHA, event ID, hostname, UTC time, CLI version and result count. The service discards CLI stdout and stderr. Keep this directory private. Reinstalling updates the worker and keeps the signing key and delivery ledger. To stop it, run `launchctl bootout gui/$(id -u)/org.darkneos.codex-review`.
