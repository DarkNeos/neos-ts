import type {
  DuelAction,
  DuelActionInitiator,
} from "../../../stores/duelAction.ts";

export type Permission = "observe" | "play";
export type Side = "self" | "opponent";
export interface CardView {
  side: Side;
  zone: string;
  sequence: number;
  position: string;
  materialCount?: number;
  overlaySequence?: number;
  id?: string;
  code?: number;
  name?: string;
  effect?: string;
  attack?: number;
  defense?: number;
}
export type FieldRef = Pick<CardView, "side" | "zone" | "sequence" | "id">;
export interface Board {
  perspective: "first" | "second";
  turn: number;
  phase: string;
  actor: Side;
  life: Record<Side, number>;
  seconds: Record<Side, number | null>;
  counts: Record<Side, { hand: number; deck: number; extra: number }>;
  cards: CardView[];
  attackDeclaration?: {
    attacker: FieldRef;
    directAttack: boolean;
    target?: FieldRef;
  };
  chains: {
    side: Side;
    cardId?: string;
    solved: boolean;
    negated?: "activation" | "effect";
    targets?: FieldRef[];
  }[];
  events: string[];
}
export interface Candidate {
  id: string;
  description: string;
}
export interface Decision extends Board {
  requestId: number;
  revision: number;
  prompt: DuelAction["kind"] | "waiting";
  question?: string;
  actions: Candidate[];
}
export interface Answer {
  requestId: number;
  revision: number;
  actionId: string;
  model?: string;
}
export type StopReason = "stopped" | "timeout" | "changed" | "finished";
export interface DuelAgent {
  observe(): Decision | null;
  waitForDecision(after?: number): Promise<Decision | null>;
  act(answer: Answer, expiresAt?: number): "submitted" | "rejected";
  stop(): void;
  stopped: Promise<StopReason>;
}

export interface Choice {
  description: string;
  submit: (initiator: DuelActionInitiator, model?: string) => boolean;
  /** A local edit leaves the same server prompt open. */
  local?: boolean;
}
export interface Projection {
  board: Board;
  requestId: number;
  prompt: Decision["prompt"];
  choices: Choice[];
  question?: string;
}

/** Keep the capability separate from its owner. Only the four operations and
 * cancellation notification are exposed to a borrowed browser handle. */
export function createSession(
  permission: Permission,
  project: () => Projection | undefined,
  release: () => void,
  timeoutMs = Infinity,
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
  function arm() {
    if (!active) return;
    deadline = Date.now() + timeoutMs;
    clearTimeout(timer);
    if (Number.isFinite(deadline))
      timer = setTimeout(() => stop("timeout"), timeoutMs);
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
    if (Date.now() >= deadline) return stop("timeout");
    const view = project();
    if (!view) return stop("changed");
    const { board, requestId, choices, prompt, question } = view;
    if (requestId > 0) issued.add(requestId);
    const actions = choices.map(({ description }, i) => ({
      id: `a${requestId}_${i + 1}`,
      description,
    }));
    // Exclude clock ticks from the board revision.
    const next = JSON.stringify({
      ...board,
      seconds: undefined,
      requestId,
      prompt,
      question,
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
      question,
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
      // A delayed global call must never follow a replacement session.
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
      // Getters may revoke, throw or recursively submit.
      if (!answer || readingAnswer) {
        stop("changed");
        return "rejected";
      }
      let requestId, revision, actionId;
      let model: string | undefined;
      readingAnswer = true;
      try {
        requestId = answer.requestId;
        // A stale global act must not revoke a new controller.
        if (
          Number.isSafeInteger(requestId) &&
          requestId > 0 &&
          !issued.has(requestId)
        )
          return "rejected";
        ({ revision, actionId } = answer);
        // CDP sends plain data. Never invoke a getter for a cosmetic hint.
        try {
          model = Object.getOwnPropertyDescriptor(answer, "model")?.value;
        } catch {
          // An unreadable optional hint has the same appearance as an omitted one.
        }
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
      // A stale evaluation must not interrupt a newer decision.
      if (snapshot.requestId !== requestId || submitted === requestId)
        return "rejected";
      const index = snapshot.actions.findIndex(({ id }) => id === actionId);
      if (index < 0 || revision !== snapshot.revision) return "rejected";
      // Chrome can resume a queued call after the CLI deadline.
      const now = Date.now();
      if (now >= deadline || (expiresAt !== undefined && now >= expiresAt)) {
        stop("timeout");
        return "rejected";
      }
      if (!active) return "rejected";
      submitted = snapshot.requestId;
      try {
        if (choices[index].submit("agent", model)) {
          arm();
          return "submitted";
        }
      } catch {
        // Redact failures. The send may already have succeeded.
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
    publish() {
      const decision = snapshot();
      if (!decision?.actions.length) return;
      arm();
      const resolve = waiting;
      waiting = undefined;
      resolve?.(decision);
      if (resolve && permission === "observe") stop("stopped");
    },
  };
}
