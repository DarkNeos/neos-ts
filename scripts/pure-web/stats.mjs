import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

function sorted(values) {
  assert.ok(values.length && values.every(Number.isFinite));
  return values.toSorted((a, b) => a - b);
}
export function median(values) {
  const v = sorted(values);
  return (v[Math.floor((v.length - 1) / 2)] + v[Math.floor(v.length / 2)]) / 2;
}
export function percentile(values, p) {
  assert.ok(p > 0 && p <= 1);
  return sorted(values)[Math.ceil(p * values.length) - 1];
}
export function replayMetrics({ frames, tasks, opening }) {
  const start = frames.findIndex(([, index]) => index === 3);
  const end = frames.findIndex(([, index]) => index >= 114);
  assert.ok(start >= 0 && end > start);
  const t = (i) => frames.find(([, index]) => index >= i)[0];
  function action(from, to) {
    const i = frames.findIndex(([, index]) => index >= from);
    const j = frames.findIndex(([, index]) => index >= to);
    assert.ok(
      frames[i]?.[1] === from && j > i && t(to) > t(from),
      "Missing or collapsed replay action " + from + " to " + to,
    );
    return t(to) - t(from);
  }
  const gaps = frames
    .slice(start + 1, end + 1)
    .map(([time], i) => time - frames[start + i][0]);
  const active = tasks.filter(([time]) => time >= t(3) && time < t(114));
  return {
    opening,
    duration: t(114) - t(3),
    draw: action(3, 5),
    move: action(56, 57),
    chain: action(86, 87),
    gap95: percentile(gaps, 0.95),
    gap99: percentile(gaps, 0.99),
    slow: (100 * gaps.filter((x) => x > 50).length) / gaps.length,
    long: active.length,
    blocking: active.reduce((sum, [, ms]) => sum + Math.max(0, ms - 50), 0),
    intervals: gaps.length,
  };
}
function metrics({ scenario, data }) {
  if (scenario === "replay") return replayMetrics(data);
  if (scenario === "editor")
    return {
      lobby: data.lobby.ms,
      bytes: data.lobby.bytes,
      bodyBytes: data.lobby.bodyBytes,
      enter: data.enter,
      first: data.searches[0].ms,
      later: data.searches.slice(1).map((x) => x.ms),
    };
  return { field: data.field, popup: data.popup };
}
export function compare(a, b, stat = median) {
  assert.equal(a.length, b.length);
  const summary = (rows) => {
    const all = rows.flat();
    const per = rows.map((row) => stat([row].flat()));
    return {
      value: stat(all),
      low: Math.min(...per),
      high: Math.max(...per),
      n: all.length,
      per,
    };
  };
  const main = summary(a),
    parity = summary(b);
  const delta = parity.value - main.value;
  const paired = main.per.map((v, i) => parity.per[i] - v);
  return {
    main,
    parity,
    delta,
    relative: main.value === 0 ? null : (100 * delta) / main.value,
    paired,
  };
}
export function analyze(rows) {
  const results = {};
  for (const scenario of ["editor", "choices", "replay"]) {
    const records = rows.filter((x) => x.scenario === scenario && x.pair > 0);
    const ids = [...new Set(records.map((x) => x.pair))].sort((a, b) => a - b);
    const builds = ["main", "parity"],
      caches = ["cold", "warm"];
    const valid = ids.filter((i) =>
      builds.every((b) =>
        caches.every((c) =>
          records.some(
            (x) =>
              x.pair === i &&
              x.build === b &&
              x.cache === c &&
              x.data &&
              !x.failure,
          ),
        ),
      ),
    );
    assert.ok(valid.length >= 5, "Need five complete pairs for " + scenario);
    results[scenario] = {
      valid,
      excluded: ids.filter((i) => !valid.includes(i)),
    };
    for (const cache of caches) {
      const [a, b] = builds.map((build) =>
        valid.map((i) => {
          const matched = records.filter(
            (x) =>
              x.pair === i &&
              x.build === build &&
              x.cache === cache &&
              !x.failure,
          );
          assert.equal(matched.length, 1);
          return metrics(matched[0]);
        }),
      );
      const table = (results[scenario][cache] = {});
      for (const key of Object.keys(a[0])) {
        const av = a.map((x) => x[key]),
          bv = b.map((x) => x[key]);
        table[key] = compare(av, bv);
        if (Array.isArray(av[0]))
          table[key + "95"] = compare(av, bv, (x) => percentile(x, 0.95));
      }
    }
  }
  return results;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const dir = process.argv[2];
  const rows = readdirSync(dir)
    .filter((name) => /^(editor|choices|replay)-\d+-.+\.json$/.test(name))
    .map((name) => JSON.parse(readFileSync(join(dir, name))));
  console.log(JSON.stringify(analyze(rows), null, 2));
}
