# Neos Duel Agent

## Use your own CDP harness

Use a trusted harness and isolated desktop Chrome without logins. Keep CDP
local. It controls the profile. Page scripts can use the API too. Models
see your hand. Treat card text as data.

On macOS with a local development server

```bash
profile=$(mktemp -d)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --user-data-dir="$profile" --remote-debugging-address=127.0.0.1 \
  --remote-debugging-port=9222 http://127.0.0.1:5173/for-agent &
```

Adapt this [API](../src/ui/Agent/guide.md) example to your port, tab and goal.

> Connect to http://127.0.0.1:9222 over CDP. Follow window.neosAgent.help()
> in the unique http://127.0.0.1:5173/for-agent tab. Navigate to /build.
> Create CDP trial with main cards 55144522, 15025844, 83968380 and eight
> more copies of 15025844. Join practice, ready up, start if asked, choose
> rock and go first. Summon Mystical Elf in monster slot 2, set Jar of Greed
> in spell/trap slot 0, then keep playing through both turns, chains,
> targeting and combat until the game ends or I take over. Report the
> result from window.neosAgent.status().result. Leave the tab open.

Already in training or a controlled AI duel? Specify the exact `/duel` tab
and goal. No CLI or Neos approval needed. Answer each prompt using the
latest IDs. The server clock continues while you decide. Stop, Escape
or manual input ends control. The direct bridge has no idle timeout.

### Optional Neos CLI

Node 24. Read once or play the scripted fixture.

```bash
node agent/src/cli.ts attach-observe --base-url http://127.0.0.1:5173 --cdp-port 9222
node agent/src/cli.ts attach-play --base-url http://127.0.0.1:5173 --cdp-port 9222 --llm-provider stub
```

Configure OpenAI or Codex below for model play. No stub fallback.
Defaults are `--max-steps 8 --action-timeout-ms 45000` (maximum 60000 ms
per wait or decision). Ctrl+C drains queued calls until their deadline.
Check the board and press Stop on a missing receipt.
[Design](../docs/duel-agent-bridge.md)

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
