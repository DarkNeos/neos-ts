import { chromium, type Browser, type JSHandle } from "@playwright/test";
import type {
  Decision,
  DuelAgent,
  Permission,
} from "../../../src/service/duel/agent/session.ts";
import { validateHarnessDecision } from "../harness/decision.ts";
import { createLlmClient } from "../llm/client.ts";
import type { AgentConfig, LlmDecisionResponse } from "../types.ts";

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

function uniquePage(browser: Browser, baseURL: string) {
  const pages = browser
    .contexts()
    .flatMap((context) => context.pages())
    .filter((page) => page.url() === `${baseURL}/duel`);
  if (pages.length !== 1) throw new Error("Ambiguous target");
  return pages[0];
}

// CDP evaluations do not have a Playwright action timeout. Bound both the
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

async function play(
  handle: JSHandle<DuelAgent>,
  config: AgentConfig,
  checkTarget: () => void,
) {
  const llm = createLlmClient(config);
  const interrupted = new AbortController();
  let sending = false;
  let stoppedDuringSend: string | undefined;
  const interrupt = () => {
    if (sending && !interrupted.signal.aborted) {
      console.error(
        "Submission in flight. Waiting for the result or deadline. Do not retry.",
      );
    }
    interrupted.abort();
  };
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  let phaseChanged = false;
  const stopped = handle
    .evaluate((api) => api.stopped)
    .then(
      (reason) => {
        phaseChanged = reason === "phase-changed";
        if (sending) stoppedDuringSend = reason;
        else console.log(JSON.stringify({ stopped: reason }));
        interrupted.abort();
      },
      () => interrupted.abort(),
    );
  const step = <T>(fn: (signal: AbortSignal) => Promise<T>) =>
    bounded(config.actionTimeoutMs, fn, interrupted.signal);
  const next = async (after?: number) => {
    try {
      const decision = await step(() =>
        handle.evaluate((api, id) => api.waitForDecision(id), after),
      );
      if (decision) return decision;
      // A null result can overtake the independent stop notification.
      await step(() => stopped);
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
      checkTarget();
      const decision = current;
      const { requestId, revision } = decision;
      const request = buildAttachedRequest(decision);
      const start = performance.now();
      const expiresAt = Date.now() + config.actionTimeoutMs;
      const output = await step((signal) =>
        config.llm.provider === "stub"
          ? Promise.resolve(fixtureDecision(decision))
          : llm.decide(request, [], signal),
      );
      const { actionId } = validateHarnessDecision(output, request);
      const ms = Math.round(performance.now() - start);
      checkTarget();
      interrupted.signal.throwIfAborted();
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) throw new Error("Expired decision");
      // Once queued, CDP cannot recall the send. SIGINT prevents another
      // decision but the current send must settle or reach its own deadline.
      sending = true;
      let result;
      try {
        result = await bounded(remaining, () =>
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
        sending = false;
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
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}

export async function runAttached(config: AgentConfig) {
  if (!config.cdpPort) throw new Error("Missing local port");
  const mode: Permission =
    config.command === "attach-play" ? "play" : "observe";
  const browser = await chromium.connectOverCDP(
    `http://127.0.0.1:${config.cdpPort}`,
    { timeout: 5000 },
  );
  try {
    const page = uniquePage(browser, config.baseURL);
    const checkTarget = () => {
      if (page !== uniquePage(browser, config.baseURL))
        throw new Error("Target changed");
    };
    // A document-bound handle cannot follow a navigation or a new grant.
    const expiresAt = Date.now() + config.actionTimeoutMs;
    const handle = await bounded(config.actionTimeoutMs, () =>
      page.evaluateHandle(
        ({ permission, expiresAt, url }) => {
          if (location.href !== url || Date.now() >= expiresAt)
            throw new Error("Expired or changed target");
          const api = window.neosDuelAgent?.attach(permission);
          if (!api) throw new Error("No matching permission");
          return api;
        },
        { permission: mode, expiresAt, url: page.url() },
      ),
    );
    try {
      checkTarget();
      if (mode === "observe") {
        const state = await bounded(config.actionTimeoutMs, () =>
          handle.evaluate((api) => api.observe()),
        );
        if (!state) throw new Error("No decision");
        console.log(JSON.stringify(state));
      } else await play(handle, config, checkTarget);
    } finally {
      await bounded(1000, () => handle.evaluate((api) => api.stop())).catch(
        () => {},
      );
    }
  } finally {
    // On this connected handle close only disconnects our Playwright client.
    await browser.close();
  }
}
