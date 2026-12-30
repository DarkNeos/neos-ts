import { createStore, update, type UseStore } from "idb-keyval";
import { v4 as uuid, validate, version } from "uuid";

import { postCollection } from "./collection.ts";

interface Visitor {
  day: string;
  id: string;
}

let store: UseStore | undefined;

export function beijingDay(now: number) {
  return new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
}

export function visitorForDay(day: string, previous?: Visitor): Visitor {
  if (
    previous?.day === day &&
    validate(previous.id) &&
    version(previous.id) === 4
  )
    return previous;
  return { day, id: uuid() };
}

export async function recordVisit(diagnosticsUrl: string) {
  const day = beijingDay(Date.now());
  // One read-write transaction also covers concurrent first visits across tabs.
  store ??= createStore("neos-visits", "daily");
  let visitor: Visitor | undefined;
  await update<Visitor>(
    "visitor",
    (previous) => {
      // A suspended tab must not overwrite a newer day's identity.
      if (day !== beijingDay(Date.now())) throw new Error("Expired visit");
      visitor = visitorForDay(day, previous);
      return visitor;
    },
    store,
  );
  if (!visitor) return;
  const endpoint = new URL("/v1/visits", diagnosticsUrl);
  const body = JSON.stringify({
    day,
    event_id: uuid(),
    visitor_id: visitor.id,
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
