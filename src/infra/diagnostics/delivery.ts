import { useConfig } from "@/config";

import { type CaseEvent, createCase, type DiagnosticCase } from "./cases";
import {
  forgetFailure,
  isFatal,
  rememberFailure,
  reportLifetime,
  savedFailures,
} from "./outbox";

const release: string = import.meta.env.NEOS_DIAGNOSTICS_RELEASE;
const minute = 60_000;
const allowedOrigins = ["https://neos.moecube.com", "https://www.neos.moe"];
interface Pending {
  owner: DiagnosticCase;
  release: string;
  data: CaseEvent;
  created: number;
  failures: number;
  next: number;
}
const pending: Pending[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let active = 0;
let regularBusy = false;

function checkpoint(event: CaseEvent["event"]) {
  return (
    event === "phase_changed" || event === "turn_changed" || event === "status"
  );
}

function windowFor(item: Pending, now: number) {
  const times = item.data.error_kind ? item.owner.errors : item.owner.regular;
  while (times.length && times[0] <= now - minute) times.shift();
  // Leave regular slots for a completed game and a subsequent departure.
  const limit = item.data.error_kind
    ? 5
    : checkpoint(item.data.event)
    ? 10
    : 12;
  return {
    times,
    ready:
      times.length < limit ? now : times[times.length - limit] + minute + 1,
  };
}

async function deliver(item: Pending) {
  active++;
  const regular = !item.data.error_kind;
  if (regular) regularBusy = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let retry = true;
  try {
    const response = await fetch(useConfig().diagnosticsUrl, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      signal: controller.signal,
      body: JSON.stringify({
        case_id: item.owner.id,
        release: item.release,
        events: [item.data],
      }),
    });
    retry = response.status >= 500 || [408, 409, 429].includes(response.status);
    if (
      response.status === 400 &&
      item.data.event === "resource_error" &&
      item.data.error_kind?.startsWith("cdb_")
    ) {
      // 旧接收端拒绝新增的分类时，沿用原序号退回通用错误，避免丢失诊断。
      item.data.error_kind = "Error";
      retry = true;
    }
  } catch {
    /* Retry temporary transport failures with the original sequence number. */
  } finally {
    clearTimeout(timeout);
    active--;
    if (regular) regularBusy = false;
  }
  if (!retry) forgetFailure(item.owner.id, item.data);
  if (retry) {
    item.failures++;
    item.next = Date.now() + Math.min(minute, 1000 * 2 ** item.failures);
    if (
      item.next < item.created + reportLifetime &&
      pending.length + active < 20
    )
      pending.push(item);
  }
  flushDiagnostics();
}

export function flushDiagnostics() {
  clearTimeout(timer);
  const now = Date.now();
  let wake = Infinity;
  for (const item of [...pending]) {
    const index = pending.indexOf(item);
    if (index < 0) continue;
    if (now >= item.created + reportLifetime) {
      forgetFailure(item.owner.id, item.data);
      pending.splice(index, 1);
      continue;
    }
    // Fatal errors can start their keepalive request while a regular send is in flight.
    if (regularBusy && !item.data.error_kind) continue;
    const budget = windowFor(item, now);
    const due = Math.max(item.next, item.failures ? now : budget.ready);
    if (due > now) {
      wake = Math.min(wake, due, item.created + reportLifetime);
      continue;
    }
    pending.splice(index, 1);
    if (!item.failures) budget.times.push(now);
    void deliver(item);
  }
  if (Number.isFinite(wake))
    timer = setTimeout(flushDiagnostics, Math.max(0, wake - now));
}

export function enqueue(owner: DiagnosticCase, event: Omit<CaseEvent, "seq">) {
  if (!release || !allowedOrigins.includes(location.origin)) return;
  const now = Date.now();
  const item = {
    owner,
    release,
    data: { ...event, seq: ++owner.seq },
    created: now,
    next: now,
    failures: 0,
  };
  if (checkpoint(event.event) && windowFor(item, now).ready > now) {
    const previous = pending.find(
      (old) =>
        old.owner === owner && !old.failures && checkpoint(old.data.event),
    );
    if (previous) {
      previous.data = item.data;
      previous.created = now;
      return;
    }
  }
  rememberFailure({ id: owner.id, release, created: now, data: item.data });
  if (pending.length + active >= 20) {
    if (checkpoint(event.event)) return;
    let discard = pending.findIndex((old) => checkpoint(old.data.event));
    if (discard < 0 && isFatal(event.event))
      discard = pending.findIndex((old) => !isFatal(old.data.event));
    if (discard < 0) return;
    pending.splice(discard, 1);
  }
  pending.push(item);
  flushDiagnostics();
}

export function resumeDiagnostics() {
  const items = savedFailures();
  if (!allowedOrigins.includes(location.origin)) return;
  for (const { id, release, data, created } of items) {
    pending.push({
      owner: createCase(id),
      release,
      data,
      created,
      next: Date.now(),
      failures: 0,
    });
  }
  flushDiagnostics();
}
