export type Permission = "observe" | "play";
export type Side = "self" | "opponent";
export interface CardView {
  side: Side;
  zone: string;
  sequence: number;
  position: string;
  id?: string;
  code?: number;
  name?: string;
  effect?: string;
  attack?: number;
  defense?: number;
}
export interface Board {
  perspective: "first" | "second";
  turn: number;
  phase: string;
  actor: Side;
  life: Record<Side, number>;
  seconds: Record<Side, number | null>;
  counts: Record<Side, { hand: number; deck: number; extra: number }>;
  cards: CardView[];
  chains: { side: Side; cardId?: string; solved: boolean }[];
  events: string[];
}
export interface Candidate {
  id: string;
  description: string;
}
export interface Decision extends Board {
  requestId: number;
  revision: number;
  prompt: "idle" | "place" | "waiting";
  actions: Candidate[];
}
export interface Answer {
  requestId: number;
  revision: number;
  actionId: string;
}
export type StopReason =
  | "stopped"
  | "timeout"
  | "changed"
  | "unsupported"
  | "phase-changed"
  | "retry";
export interface DuelAgent {
  observe(): Decision | null;
  waitForDecision(after?: number): Promise<Decision | null>;
  act(answer: Answer, expiresAt?: number): "submitted" | "rejected";
  stop(): void;
  stopped: Promise<StopReason>;
}

export interface Choice {
  description: string;
  submit: () => boolean;
}
export interface Projection {
  board: Board;
  requestId: number;
  prompt: Decision["prompt"];
  choices: Choice[];
}

/** Keep the capability separate from its owner. Only the four operations and
 * cancellation notification are exposed to a borrowed browser handle. */
export function createSession(
  permission: Permission,
  project: () => Projection | undefined,
  release: () => void,
  timeoutMs = 60_000,
  clockDeadline?: () => number,
) {
  let active = true;
  let revision = 0;
  let signature = "";
  let submitted = 0;
  const issued = new Set<number>();
  let readingAnswer = false;
  let waiting: ((decision: Decision | null) => void) | undefined;
  let finish!: (reason: StopReason) => void;
  const stopped = new Promise<StopReason>((resolve) => {
    finish = resolve;
  });
  let timer: ReturnType<typeof setTimeout>;
  let deadline: number;
  const expires = () => Math.min(deadline, clockDeadline?.() ?? Infinity);
  function reschedule() {
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(
      () => stop("timeout"),
      Math.max(0, expires() - Date.now()),
    );
  }
  function arm() {
    deadline = Date.now() + timeoutMs;
    reschedule();
  }
  function stop(reason: StopReason) {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    release();
    finish(reason);
    waiting?.(null);
    waiting = undefined;
  }
  function read() {
    if (!active) return;
    if (Date.now() >= expires()) return stop("timeout");
    const view = project();
    if (!view) return stop("changed");
    const { board, requestId, choices, prompt } = view;
    if (requestId > 0) issued.add(requestId);
    const actions = choices.map(({ description }, i) => ({
      id: `a${requestId}_${i + 1}`,
      description,
    }));
    // A running clock is informational. All other projected facts and the
    // request generation participate in optimistic concurrency control.
    const next = JSON.stringify({
      ...board,
      seconds: undefined,
      requestId,
      prompt,
      actions,
    });
    if (signature !== next) {
      signature = next;
      revision++;
    }
    const snapshot: Decision = {
      ...board,
      requestId,
      prompt,
      revision,
      actions,
    };
    return { snapshot, choices };
  }
  function snapshot() {
    const view = read();
    return view ? structuredClone(view.snapshot) : null;
  }
  const api: DuelAgent = {
    observe() {
      const current = snapshot();
      if (current && permission === "observe") stop("stopped");
      return current;
    },
    stopped,
    waitForDecision(after) {
      const current = snapshot();
      if (!current || waiting) return Promise.resolve(null);
      // A delayed page evaluation can resolve the global bridge again after
      // manual takeover. Never let it follow a different session's decisions.
      if (
        after !== undefined &&
        (!Number.isSafeInteger(after) ||
          after <= 0 ||
          (after !== submitted && after !== current.requestId))
      )
        return Promise.resolve(null);
      if (current.actions.length && current.requestId !== after) {
        if (permission === "observe") stop("stopped");
        return Promise.resolve(current);
      }
      return new Promise((resolve) => {
        waiting = resolve;
      });
    },
    act(answer, expiresAt) {
      if (!active || permission !== "play") return "rejected";
      // Read untrusted properties before acquiring any submission capability.
      // Accessors may revoke the grant, throw, or try to submit recursively.
      if (!answer || readingAnswer) {
        stop("changed");
        return "rejected";
      }
      let requestId, revision, actionId;
      readingAnswer = true;
      try {
        requestId = answer.requestId;
        // A late global act can reach a replacement session. Only answers
        // for prompts this session issued may invalidate its controller.
        if (
          Number.isSafeInteger(requestId) &&
          requestId > 0 &&
          !issued.has(requestId)
        )
          return "rejected";
        ({ revision, actionId } = answer);
      } catch {
        stop("changed");
        return "rejected";
      } finally {
        readingAnswer = false;
      }
      if (
        !Number.isSafeInteger(requestId) ||
        !Number.isSafeInteger(revision) ||
        typeof actionId !== "string" ||
        (expiresAt !== undefined && !Number.isFinite(expiresAt))
      ) {
        stop("changed");
        return "rejected";
      }
      const view = read();
      if (!view) return "rejected";
      const { snapshot, choices } = view;
      const index = snapshot.actions.findIndex(({ id }) => id === actionId);
      if (
        index < 0 ||
        snapshot.requestId === submitted ||
        requestId !== snapshot.requestId ||
        revision !== snapshot.revision
      ) {
        stop("changed");
        return "rejected";
      }
      // A queued CDP call may outlive the client's timeout while the tab is
      // suspended. Check the trusted local deadline just before dispatch.
      const now = Date.now();
      if (now >= expires() || (expiresAt !== undefined && now >= expiresAt)) {
        stop("timeout");
        return "rejected";
      }
      if (!active) return "rejected";
      submitted = snapshot.requestId;
      try {
        if (choices[index].submit()) {
          arm();
          return "submitted";
        }
      } catch {
        // The caller cannot tell how far dispatch got. Do not expose the
        // underlying error or encourage a retry with a negative receipt.
        stop("changed");
        throw new Error("Submission outcome unknown");
      }
      stop("changed");
      return "rejected";
    },
    stop: () => stop("stopped"),
  };
  arm();
  return {
    api: Object.freeze(api),
    stop,
    reschedule,
    publish() {
      const decision = snapshot();
      if (!decision?.actions.length) return stop("unsupported");
      arm();
      const resolve = waiting;
      waiting = undefined;
      resolve?.(decision);
      if (resolve && permission === "observe") stop("stopped");
    },
  };
}
