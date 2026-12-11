import { useConfig } from "@/config";

import type { CaseEvent, DiagnosticCase } from "./cases";

const release: string = import.meta.env.NEOS_DIAGNOSTICS_RELEASE;
const lifetime = 300_000;
interface Pending {
  id: string;
  data: CaseEvent;
  created: number;
  failures: number;
  next: number;
}
const pending: Pending[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let busy = false;

function schedule() {
  clearTimeout(timer);
  if (!busy && pending.length) {
    const earliest = Math.min(...pending.map((item) => item.next));
    timer = setTimeout(() => void flush(), Math.max(0, earliest - Date.now()));
  }
}

async function flush() {
  if (busy) return;
  const now = Date.now();
  const i = pending.findIndex((item) => item.next <= now);
  if (i < 0) return schedule();
  const [item] = pending.splice(i, 1);
  busy = true;
  try {
    if (now - item.created >= lifetime) return;
    const response = await fetch(useConfig().diagnosticsUrl, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ case_id: item.id, release, events: [item.data] }),
    });
    if (
      response.ok ||
      (response.status < 500 &&
        response.status !== 409 &&
        response.status !== 429 &&
        response.status !== 408)
    )
      return;
  } catch {
    /* Offline and temporary transport errors share the bounded retry path. */
  } finally {
    busy = false;
    schedule();
  }
  item.failures++;
  item.next = Date.now() + Math.min(60_000, 1000 * 2 ** item.failures);
  if (item.next - item.created < lifetime && pending.length < 20)
    pending.push(item);
  schedule();
}

export function enqueue(c: DiagnosticCase, event: Omit<CaseEvent, "seq">) {
  if (
    !release ||
    !["https://neos.moecube.com", "https://www.neos.moe"].includes(
      location.origin,
    )
  )
    return;
  const now = Date.now();
  const times = event.error_kind ? c.errors : c.regular;
  while (times.length && times[0] <= now - 60_000) times.shift();
  const limit = event.error_kind ? 5 : 12;
  const data = { ...event, seq: ++c.seq };
  if (times.length >= limit) {
    if (
      !event.error_kind &&
      ["phase_changed", "turn_changed", "status"].includes(event.event)
    ) {
      const previous = pending.find(
        (item) =>
          item.id === c.id &&
          item.next > now &&
          !item.failures &&
          ["phase_changed", "turn_changed", "status"].includes(item.data.event),
      );
      if (previous) previous.data = data;
      else if (pending.length < 19)
        pending.push({
          id: c.id,
          data,
          created: now,
          failures: 0,
          next: times[0] + 60_001,
        });
      schedule();
    }
    return;
  }
  times.push(now);
  if (pending.length + Number(busy) >= 20) {
    if (!event.error_kind) return;
    const i = pending.findIndex((item) => !item.data.error_kind);
    if (i < 0) return;
    pending.splice(i, 1);
  }
  pending.push({ id: c.id, data, created: now, next: now, failures: 0 });
  void flush();
}

export function flushDiagnostics() {
  void flush();
}
