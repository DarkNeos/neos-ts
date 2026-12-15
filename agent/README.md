# Neos Duel Agent

## Attach to one live desktop Chrome tab

Use a separate disposable profile with no personal accounts. CDP grants the
local operator access to the entire profile. Keep the endpoint on loopback,
trust the Neos origin and provider, and do not share the port. Start Chrome
**before** joining. For example on macOS, with a running Neos server:

```bash
profile=$(mktemp -d)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --user-data-dir="$profile" --remote-debugging-address=127.0.0.1 \
  --remote-debugging-port=9222 http://127.0.0.1:5173/match &
```

1. In that profile, use deck training, single player, or a controlled single
   game with the srvpro AI rule. For the trial, import
   [this deck](../tests/e2e/fixtures/live/decks/select-idle-cmd-basic.ydk)
   in the deck editor, then start training with five cards, going first and
   no shuffle. Keep exactly one tab at the specified origin's `/duel` with
   no query or fragment. An unrelated tab can stay open.
2. On your Main Phase prompt choose **Agent → Observe once** in the duel
   toolbar. In another terminal from the repository with Node 24 and the
   installed dependencies, run the following command. Replace the origin
   and local port throughout if using another preview or Chrome instance.

   ```bash
   node agent/src/cli.ts attach-observe --base-url http://127.0.0.1:5173 --cdp-port 9222
   ```

   Check perspective, turn, cards, legal actions and zero-based slots. The
   page revokes read permission after one snapshot, which the CLI prints locally.
3. For the fixture, choose **Agent → Play this Main Phase** and run:

   ```bash
   node agent/src/cli.ts attach-play --base-url http://127.0.0.1:5173 --cdp-port 9222 --llm-provider stub
   ```

   This explicit script summons Mystical Elf in monster slot 2, sets Jar of
   Greed in spell/trap slot 0 and ends the phase. No model call is made.
   For model decisions choose `--llm-provider openai` or
   `--llm-provider codex --codex-harness-url http://127.0.0.1:8787/decision`
   with the provider configured below. The selected provider receives the
   visible position **including your hand**, card text and candidate list.
   Do not use the script on an unrelated board. The model can make different
   choices. Attach never falls back to the script.
4. Stop with the highlighted toolbar control, take a manual action, or use
   Ctrl+C. If an attachment or submission is already in flight, the CLI waits
   for its result or deadline so it can release the permission before exiting.
   Check the board if the outcome is uncertain. Keep playing on the same page.
   If the CLI loses the attachment receipt or cannot confirm release,
   it exits with an error. Check the tab
   and press Stop if the grant is still active. Each permission is single-use,
   expires after 60 seconds without progress and ends on a new phase, lost
   connection, unsupported interaction or changed player. When your own finite
   server clock is running, play stops with two seconds reserved for you.
   The CLI defaults to eight steps and 45 seconds per wait or decision,
   including target checks and submission (`--max-steps` and
   `--action-timeout-ms`, maximum 60000). A `submitted` record means the
   browser sent once. Look for a fresh prompt or phase feedback before
   assuming the server accepted it. If uncertain, check the board manually.
   Close the disposable browser and remove its temporary profile after play.

The bridge handle comes from `window.neosDuelAgent.attach("observe" | "play")`
after a matching grant. Use `observe()` for a detached state or
`waitForDecision(previousRequestId?)` for the current or next decision.
Only play permission accepts `act({requestId, revision, actionId})`.
`stop()` revokes the handle and wakes waiters with null. `stopped` resolves
with the reason. Direct summons, sets, unambiguous activations, single-zone
placement and phase controls are supported. Handle other interactions
yourself, including interactive chains. Ordinary player chain settings remain
in effect. See the [design](../docs/duel-agent-bridge.md).

## Launch a new browser

The intended control path is:

```text
Neos browser page
    <-> Playwright
Duel Agent
    <-> LLM backend
```

The Agent owns browser automation, MyCard session reuse, prompt construction,
LLM authentication, decision validation, and translation from `actionId` to
Playwright actions. Neos still owns the real duel UI and the ygopro protocol.

### Launch commands

Start Neos separately:

```bash
npm run dev
```

Capture or refresh a MyCard browser session:

```bash
npm run agent:auth -- --mode headed --storage .agent/state/mycard.json
```

Run one dry Agent loop against the current page:

```bash
npm run agent:play -- --mode headed --storage .agent/state/mycard.json --max-steps 1 --dry-run
```

Inspect whether OpenAI/Codex auth is detectable without printing secrets:

```bash
npm run agent -- auth-status
```

Run the fastest local Codex credential-cache check:

```bash
npm run agent:codex-auth-check
```

Run a provider health check without opening Neos:

```bash
npm run agent:llm-check -- --llm-provider stub
```

Quickly verify the Codex harness path:

```bash
npm run agent:codex-check
```

Start the built-in Codex harness:

```bash
npm run agent:codex-harness
```

## LLM Auth

The first implementation uses a provider boundary:

- `stub`: deterministic fallback decisions, no network calls.
- `openai`: OpenAI Responses API transport, gated behind credentials.
- `codex`: an external Codex harness transport. The harness owns Codex/OAuth
  auth; the Agent does not send Codex cached tokens to the OpenAI Responses API.

By default, `play` uses the `stub` provider so the skeleton can run without
network access or secrets:

```bash
npm run agent:play -- --llm-provider stub
```

To experiment with OpenAI credentials:

```bash
NEOS_AGENT_LLM_PROVIDER=openai NEOS_AGENT_OPENAI_API_KEY=... npm run agent:play
```

To use a Codex-backed harness:

```bash
NEOS_AGENT_LLM_PROVIDER=codex \
NEOS_AGENT_CODEX_HARNESS_URL=http://127.0.0.1:8787/decision \
npm run agent:play
```

The built-in harness can be started in a separate terminal:

```bash
npm run agent:codex-harness
```

It listens on `http://127.0.0.1:8787/decision` by default. Each decision
request is converted into a pure JSON decision prompt and executed through
`codex exec` with `--ephemeral`, `--sandbox read-only`,
`--config approval_policy="never"`, and an output schema. This verifies that
the Codex CLI login can perform a real non-interactive model request without
giving the Agent direct access to Codex cached tokens.

By default, the Codex provider does not pass `--model` to `codex exec`; it uses
the model selected by your Codex CLI account/config. Pass `--model <name>` only
when you know that model is supported by your Codex login method.

For a faster auth/provider smoke test, run `npm run agent:codex-check` with
the harness running. That command sends a one-action semantic health-check
request to `http://127.0.0.1:8787/decision` and exits non-zero if Codex cannot
return a valid `actionId`.

For an even faster local-only check, run `npm run agent:codex-auth-check`. It
only verifies whether the Agent can see a Codex credential cache, so it does
not prove that a real model request can be made.

Codex caches login details in `~/.codex/auth.json` or an OS credential store.
That file contains access tokens; never commit it, print it, or put it into
logs. This Agent only reports whether a supported credential field exists.

The Codex provider follows the OpenClaw-style split between OpenAI API-key
transport and Codex runtime transport:

- OpenAI API key calls go through `--llm-provider openai`.
- Codex auth is treated as a separate runtime/harness profile.
- The Agent can detect Codex CLI login state for diagnostics, but it does not
  reuse those cached tokens as bearer tokens for `/v1/responses`.

The harness endpoint should accept:

```json
{
  "runtime": "codex",
  "authProfile": "codex-cli",
  "model": "gpt-5.1",
  "request": {
    "version": 1,
    "duelId": "...",
    "stepId": 1,
    "gameState": {},
    "legalActions": []
  }
}
```

It may return the decision directly:

```json
{
  "version": 1,
  "stepId": 1,
  "actionId": "a_001",
  "reason": "..."
}
```

or wrapped as `{ "decision": { ... } }`.
