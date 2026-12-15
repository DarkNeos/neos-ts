import type {
  Decision,
  Permission,
} from "../../../src/service/duel/agent/session.ts";
import { validateHarnessDecision } from "../harness/decision.ts";
import { createLlmClient } from "../llm/client.ts";
import type { AgentConfig, LlmDecisionResponse } from "../types.ts";

import { openDuelPage, type GrantHandle } from "./duelPage.ts";
import { buildAttachedRequest } from "./attachedRequest.ts";

/** Explicit demonstration policy for the documented live deck. Never use as
 * recovery for an invalid or unavailable model. */
export function fixtureDecision(snapshot: Decision): LlmDecisionResponse {
  const { cards, actions, requestId } = snapshot;
  const cardAction = (kind: string, code: number) =>
    actions.find(({ description }) =>
      cards.some(
        (card) =>
          card.side === "self" &&
          card.zone === "HAND" &&
          card.code === code &&
          description.startsWith(`${kind} ${card.id} `),
      ),
    );
  const action =
    snapshot.prompt === "place"
      ? actions.find(({ description }) =>
          ["PLACE self MZONE[2]", "PLACE self SZONE[0]"].includes(description),
        )
      : cardAction("SUMMON", 15025844) ??
        cardAction("SSET", 83968380) ??
        actions.find(
          ({ description }) =>
            description === "PHASE end" &&
            cards.some(
              (c) =>
                c.side === "self" && c.zone === "MZONE" && c.code === 15025844,
            ),
        );
  if (!action) throw new Error("No fixture action");
  return {
    version: 1,
    stepId: requestId,
    actionId: action.id,
    reason: "Fixture script",
  };
}

// CDP evaluations can stall indefinitely. Bound both the
// round trip and the browser-side send, including a suspended renderer.
async function bounded<T>(
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>,
  cancel?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = cancel ? AbortSignal.any([cancel, timeout]) : timeout;
  signal.throwIfAborted();
  let reject!: () => void;
  const cancelled = new Promise<never>((_, fail) => {
    reject = () => fail(new Error("Cancelled"));
  });
  signal.addEventListener("abort", reject, { once: true });
  try {
    return await Promise.race([fn(signal), cancelled]);
  } finally {
    signal.removeEventListener("abort", reject);
  }
}

function remaining(expiresAt: number) {
  const ms = expiresAt - Date.now();
  if (ms <= 0) throw new Error("Deadline expired");
  return ms;
}

interface Control {
  interrupted: AbortController;
  sending: boolean;
}

async function play(
  handle: GrantHandle,
  config: AgentConfig,
  checkTarget: (signal: AbortSignal) => Promise<void>,
  control: Control,
) {
  const llm = createLlmClient(config);
  const { interrupted } = control;
  let stoppedDuringSend: string | undefined;
  let phaseChanged = false;
  const stopped = handle
    .evaluate((api) => api.stopped)
    .then(
      (reason) => {
        phaseChanged = reason === "phase-changed";
        if (control.sending) stoppedDuringSend = reason;
        else console.log(JSON.stringify({ stopped: reason }));
        interrupted.abort();
      },
      () => interrupted.abort(),
    );
  const step = <T>(
    expiresAt: number,
    fn: (signal: AbortSignal) => Promise<T>,
  ) => bounded(remaining(expiresAt), fn, interrupted.signal);
  const next = async (after?: number) => {
    try {
      const deadline = Date.now() + config.actionTimeoutMs;
      const decision = await step(deadline, () =>
        handle.evaluate((api, id) => api.waitForDecision(id), after),
      );
      if (decision) return decision;
      // A null result can overtake the independent stop notification.
      await step(deadline, () => stopped);
      throw new Error("Control revoked");
    } catch (error) {
      // Only feedback after a positive receipt can complete a phase. A phase
      // notification must never mask a failed or unconfirmed submission.
      if (after !== undefined && phaseChanged) return null;
      throw error;
    }
  };
  try {
    let current = await next();
    for (let i = 0; current && i < config.maxSteps; i++) {
      const expiresAt = Date.now() + config.actionTimeoutMs;
      await step(expiresAt, checkTarget);
      const decision = current;
      const { requestId, revision } = decision;
      const request = buildAttachedRequest(decision);
      const start = performance.now();
      const output = await step(expiresAt, (signal) =>
        config.llm.provider === "stub"
          ? Promise.resolve(fixtureDecision(decision))
          : llm.decide(request, [], signal),
      );
      const { actionId } = validateHarnessDecision(output, request);
      const ms = Math.round(performance.now() - start);
      await step(expiresAt, checkTarget);
      interrupted.signal.throwIfAborted();
      const sendBudget = remaining(expiresAt);
      // Once queued, CDP cannot recall the send. SIGINT prevents another
      // decision but the current send must settle or reach its own deadline.
      control.sending = true;
      let result;
      try {
        result = await bounded(sendBudget, () =>
          handle.evaluate(
            (api, { answer, expiresAt }) => api.act(answer, expiresAt),
            { answer: { requestId, revision, actionId }, expiresAt },
          ),
        );
      } catch (error) {
        console.error(
          "Submission outcome unknown. Check the board before acting.",
        );
        throw error;
      } finally {
        control.sending = false;
      }
      console.log(
        JSON.stringify({
          requestId,
          revision,
          provider: config.llm.provider,
          candidates: request.legalActions,
          actionId,
          ms,
          result,
        }),
      );
      if (result !== "submitted") throw new Error("Rejected");
      current = await next(requestId);
      if (current) {
        if (current.requestId === requestId)
          throw new Error("Duplicate prompt");
        console.log(
          JSON.stringify({
            feedback: current.prompt,
            requestId: current.requestId,
            hand: current.counts.self.hand,
          }),
        );
      }
    }
  } finally {
    if (stoppedDuringSend)
      console.log(JSON.stringify({ stopped: stoppedDuringSend }));
  }
}

// A lost acquisition receipt can leave the page attached without giving
// the CLI a handle. Never reconnect to find it or stop another session.
function unconfirmedRelease(): never {
  console.error(
    "Could not confirm disconnection. Check the duel tab and press Stop if your session is still active.",
  );
  throw new Error("Unconfirmed release");
}

export async function runAttached(config: AgentConfig, connect = openDuelPage) {
  if (!config.cdpPort) throw new Error("Missing local port");
  const mode: Permission =
    config.command === "attach-play" ? "play" : "observe";
  const port = config.cdpPort;
  const interrupted = new AbortController();
  const control: Control = { interrupted, sending: false };
  const interrupt = () => {
    if (control.sending && !interrupted.signal.aborted) {
      console.error(
        "Submission in flight. Waiting for the result or deadline. Do not retry.",
      );
    }
    interrupted.abort();
  };
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    const page = await bounded(
      5000,
      (signal) => connect(port, config.baseURL + "/duel", signal),
      interrupted.signal,
    );
    try {
      interrupted.signal.throwIfAborted();
      // Once queued, attachment can start a session. Wait for the original
      // handle or its deadline even on interrupt so we can release it.
      const expiresAt = Date.now() + config.actionTimeoutMs;
      const handle = await bounded(config.actionTimeoutMs, () =>
        page.attach(mode, expiresAt),
      ).catch(unconfirmedRelease);
      if (!handle) throw new Error("Attachment refused");
      try {
        await bounded(
          remaining(expiresAt),
          page.checkTarget,
          interrupted.signal,
        );
        if (mode === "observe") {
          const state = await bounded(
            remaining(expiresAt),
            () => handle.evaluate((api) => api.observe()),
            interrupted.signal,
          );
          interrupted.signal.throwIfAborted();
          if (!state) throw new Error("No decision");
          console.log(JSON.stringify(state));
        } else await play(handle, config, page.checkTarget, control);
      } finally {
        await bounded(1000, () => handle.evaluate((api) => api.stop())).catch(
          unconfirmedRelease,
        );
      }
    } finally {
      page.close();
    }
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}
