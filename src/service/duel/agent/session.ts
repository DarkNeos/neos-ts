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
  act(answer: Answer): "submitted" | "rejected";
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
) {
  let active = true;
  let revision = 0;
  let signature = "";
  let submitted = 0;
  let waiting: ((decision: Decision | null) => void) | undefined;
  let finish!: (reason: StopReason) => void;
  const stopped = new Promise<StopReason>((resolve) => {
    finish = resolve;
  });
  let timer: ReturnType<typeof setTimeout>;
  let deadline: number;
  function arm() {
    clearTimeout(timer);
    deadline = Date.now() + timeoutMs;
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
    const { board, requestId, choices, prompt } = view;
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
  function observe() {
    const view = read();
    return view ? structuredClone(view.snapshot) : null;
  }
  const api: DuelAgent = {
    observe,
    stopped,
    waitForDecision(after = 0) {
      const current = observe();
      if (!current || waiting) return Promise.resolve(null);
      if (current.actions.length && current.requestId !== after)
        return Promise.resolve(current);
      return new Promise((resolve) => {
        waiting = resolve;
      });
    },
    act(answer) {
      if (permission !== "play") return "rejected";
      const view = read();
      if (!view || !answer) return "rejected";
      const { snapshot, choices } = view;
      const index = snapshot.actions.findIndex(
        ({ id }) => id === answer.actionId,
      );
      if (
        index < 0 ||
        snapshot.requestId === submitted ||
        answer.requestId !== snapshot.requestId ||
        answer.revision !== snapshot.revision
      ) {
        stop("changed");
        return "rejected";
      }
      submitted = snapshot.requestId;
      arm();
      try {
        if (choices[index].submit()) return "submitted";
      } catch {
        // The send outcome is uncertain. Never replay a response.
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
      const decision = observe();
      if (!decision?.actions.length) return stop("unsupported");
      arm();
      const resolve = waiting;
      waiting = undefined;
      resolve?.(decision);
    },
  };
}
