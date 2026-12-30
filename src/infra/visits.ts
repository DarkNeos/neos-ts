import { createStore, update, type UseStore } from "idb-keyval";
import { v4 as uuid, validate, version } from "uuid";

import { postCollection } from "./collection.ts";

interface Visitors {
  [day: string]: string;
}

let store: UseStore | undefined;

export function beijingDay(now: number) {
  return new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
}

export function updateVisitors(day: string, now: number, previous?: Visitors) {
  // Match the receiver's grace period. A delayed read from yesterday can
  // finish after another tab has already created today's visitor.
  const today = beijingDay(now);
  const earliest = beijingDay(now - 60_000);
  if (day !== today && day !== earliest) throw new Error("Expired visit");
  const visitors: Visitors = {};
  for (const key of [today, earliest]) {
    const id = previous?.[key];
    if (typeof id === "string" && validate(id) && version(id) === 4)
      visitors[key] = id.toLowerCase();
  }
  visitors[day] ??= uuid();
  return visitors;
}

export async function recordVisit(diagnosticsUrl: string) {
  const day = beijingDay(Date.now());
  // One read-write transaction also covers concurrent first visits across tabs.
  store ??= createStore("neos-visits", "daily");
  let visitor: string | undefined;
  await update<Visitors>(
    "visitor",
    (previous) => {
      const visitors = updateVisitors(day, Date.now(), previous);
      visitor = visitors[day];
      return visitors;
    },
    store,
  );
  if (!visitor) return;
  const endpoint = new URL("/v1/visits", diagnosticsUrl);
  const body = JSON.stringify({
    day,
    event_id: uuid(),
    visitor_id: visitor,
  });
  const response = await postCollection(endpoint, body).catch(() => undefined);
  if (
    response &&
    response.status < 500 &&
    ![408, 429].includes(response.status)
  )
    return;
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await postCollection(endpoint, body);
}
