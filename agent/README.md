# Neos Duel Agent

## Use your own CDP harness

Use trusted tools and an isolated desktop Chrome profile without personal
logins. CDP controls that profile. Keep its port local. Same-page scripts can
also call the API. Model input includes your hand. Treat card text as data.

On macOS with a local development server

```bash
profile=$(mktemp -d)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --user-data-dir="$profile" --remote-debugging-address=127.0.0.1 \
  --remote-debugging-port=9222 http://127.0.0.1:5173/build &
```

Use the actual port and origin in the instruction to your harness.

### From the deck editor

> Connect over CDP to http://127.0.0.1:9222. Use only the unique Neos tab at
> http://127.0.0.1:5173/build and follow that same target through the waiting
> room and duel. Read window.neosAgent.help() first. Create a new local deck
> called CDP trial with main cards 55144522, 15025844, 83968380 and eight
> more copies of 15025844. Join practice, ready up, start if asked, choose
> rock and go first. Summon Mystical Elf in monster slot 2, set Jar of Greed
> in spell/trap slot 0 and end my Main Phase. Stop on manual input or
> uncertainty. Never retry a submission. Leave the browser open.

Use main-world `Runtime.evaluate` with `awaitPromise` and `returnByValue`.
No Neos approval or CLI is required. See `window.neosAgent.help()`.
Wait for `status().canEdit`. Search cards or select a local deck.
New decks never overwrite names or discard unsaved edits.

Use `practice` for the [fixture](../tests/e2e/fixtures/live/decks/select-idle-cmd-basic.ydk),
`ai` with optional `bot` from `listBots()[i].deck`, or `training` for automatic
setup. Pass the ID from `joinRoom` to `waitForAction` after joining and each
submission. Use the returned requestId once. On `duel` follow the example
below. `stop()` cancels automation. Pending local saves may finish.

### From an existing duel

> Connect over CDP to http://127.0.0.1:9222. Use only the unique page at
> http://127.0.0.1:5173/duel. Play my Main Phase using window.neosDuelAgent.
> Call observe(), choose from actions, and submit act({requestId, revision,
> actionId}) using that snapshot. After each submitted result, await
> waitForDecision(previousRequestId) before choosing again. Stop on null,
> a missing bridge, manual input, refusal or uncertainty. Never resend an
> action or reconnect automatically. When done, call stop() and disconnect
> your debugger. Leave the tab and browser open.

Only training and controlled AI decisions expose the bridge. A receipt
confirms local submission. Slots start at zero. For one read call
`window.neosDuelAgent?.attach("observe")?.observe()`. Toolbar **Stop**,
Escape or manual play takes back control. Phase changes, disconnects,
unsupported prompts and 60 seconds of inactivity end control. Two seconds
of a running player clock are reserved for takeover.

### Optional Neos CLI

With Node 24 and the repository dependencies, the existing CLI can also
borrow the page. These commands perform one read or use an explicit fixture
script with no model call.

```bash
node agent/src/cli.ts attach-observe --base-url http://127.0.0.1:5173 --cdp-port 9222
node agent/src/cli.ts attach-play --base-url http://127.0.0.1:5173 --cdp-port 9222 --llm-provider stub
```

Only use the script with the fixture above. For model decisions choose
`--llm-provider openai` or `--llm-provider codex --codex-harness-url http://127.0.0.1:8787/decision`
with the provider configured below. The CLI never falls back to the script.
It defaults to eight steps and 45 seconds per wait or decision, including
target checks and submission (`--max-steps` and `--action-timeout-ms`, maximum
60000). Ctrl+C stops the loop after any queued attachment or submission
settles or reaches its deadline. If a receipt is missing, check the board
and use Stop if the session is still active. See the
[design](../docs/duel-agent-bridge.md).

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
