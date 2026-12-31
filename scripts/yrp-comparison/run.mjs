import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  readFile,
  writeFile,
  open,
  mkdtemp,
  rm,
  mkdir,
  rename,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { createServer } from "vite";
import { parseYrp } from "../../src/api/ocgcore/yrp.ts";
import { compareCheckpoint } from "./compare.mjs";
import { guardAgainstLeakedHandles, shutdown } from "./shutdown.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const inventory = {
  "rule, players.life, chains":
    "WASM queryFieldInfo (unresolved links by MSG_CHAIN_SOLVED index, cleared at MSG_WIN) / matStore, roomStore and rendered LP. Neos does not retain the numeric rule or effect description.",
  "players.zones":
    "Uncached queryFieldCard(0xefffff) / cardStore and duel-card DOM at each controller, zone and slot. Materials are ordered by overlay sequence.",
  "card owner, reason, reasonCard":
    "Core only. Sleeve ownership is separately recorded. Targets are sorted by address; material order is significant.",
  "turn, phase, winner, attack, chainHistory, prompt":
    "Raw core messages and field-query removal of resolving negated activations / matStore. A seek skips replay interaction and victory dialogs. A raw prompt payload includes every candidate and constraint on the core side.",
  observations:
    "Presentation and store metadata. Rendered card code is a diagnostic attribute that can reveal a hidden identity. Display and preview flags describe the rendered layer.",
  teams:
    "YRP seats and MSG_TAG_SWAP / replay deck names and current roomStore player. Each tag team shares its field.",
};
async function run({ input, output, resources, port }) {
  input = path.resolve(input);
  output = path.resolve(output);
  resources = path.resolve(resources);
  if (input === output || path.extname(output).toLowerCase() !== ".json")
    throw Error("Choose a separate .json output");
  await mkdir(path.dirname(output), { recursive: true });
  const temp = await mkdtemp(path.join(tmpdir(), "neos-yrp-"));
  const staging = await mkdtemp(
    path.join(path.dirname(output), ".yrp-report-"),
  );
  const report = await open(path.join(staging, "report"), "wx", 0o600);
  const meta = {
    format: 1,
    input: { name: path.basename(input) },
    versions: {},
    resources: {},
    perspective: "engine controller 0 at bottom, unswapped replay",
    sources: inventory,
    checkpointCount: 0,
    firstDifference: null,
    termination: "execution-error",
    coverage: {
      compared: 0,
      unpaired: 0,
      events: {},
      features: {},
      singleSided: [
        "rule",
        "winner",
        "prompt",
        "owner",
        "reason",
        "reasonCard",
        "chain description",
        "presentation metadata",
      ],
      unsupported: [
        "inactive tag partner private field queries",
        "unqueried engine-internal flags",
        "mid-batch board snapshots",
      ],
    },
  };
  const spool = [];
  let browser,
    activePage,
    server,
    next = 0,
    paired = 0,
    termination,
    inspectionError,
    interruption;
  const pointFile = (i) => path.join(temp, String(i));
  // The inspection timeout can fire while a binding is writing a checkpoint.
  // Drain only file work, never a pending Playwright acknowledgement.
  let collecting = true;
  let pending = Promise.resolve();
  function collect(write) {
    if (!collecting) return;
    const task = pending.then(write);
    pending = task.catch((error) => {
      inspectionError ??= error.message;
    });
    return task;
  }
  async function append(checkpoint, neosState, error) {
    const { coreState, responses, ...where } = checkpoint;
    const point = {
      ...where,
      coreState,
      neosState,
      ...(error ? { error } : {}),
    };
    compareCheckpoint(point, meta.checkpointCount, meta);
    if (error) meta.coverage.unpaired++;
    else {
      meta.coverage.compared++;
      paired++;
    }
    const index = meta.checkpointCount++;
    meta.responses = responses;
    termination = where.termination ?? termination;
    for (const event of where.events)
      meta.coverage.events[event.id] =
        (meta.coverage.events[event.id] ?? 0) + 1;
    const flags = {
      counters: false,
      modifiedAttack: false,
      modifiedDefense: false,
      nonzeroStatus: false,
      equip: false,
      materials: false,
      multiLink: coreState.chains.length > 1,
    };
    for (const p of coreState.players)
      for (const slots of Object.values(p.zones))
        for (const c of slots)
          if (c) {
            flags.counters ||= Object.keys(c.counters).length > 0;
            flags.nonzeroStatus ||= c.status !== 0;
            flags.modifiedAttack ||= c.attack !== c.baseAttack;
            flags.modifiedDefense ||= c.defense !== c.baseDefense;
            flags.equip ||= !!c.equipTarget;
            flags.materials ||= c.materials.length > 0;
          }
    for (const [k, hit] of Object.entries(flags)) {
      if (hit) meta.coverage.features[k] = neosState ? "compared" : "core-only";
      else meta.coverage.features[k] ??= "sample-not-triggered";
    }
    await report.writeFile((index ? ",\n" : "") + JSON.stringify(point));
  }
  let interrupted = false;
  function interrupt() {
    if (!collecting) return;
    interrupted = true;
    collecting = false;
    // Closing the page rejects the pending navigation, wait or evaluation.
    activePage?.close().catch((error) => console.warn(error.message));
  }
  process.on("SIGINT", interrupt);
  try {
    await report.writeFile('{"checkpoints":[\n');
    const bytes = await readFile(input);
    meta.input.sha256 = hash(bytes);
    meta.versions.neos = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    const coreDir = path.join(root, "node_modules/koishipro-core.js");
    meta.versions.core = JSON.parse(
      await readFile(path.join(coreDir, "package.json")),
    ).version;
    meta.versions.wasm = hash(
      await readFile(
        path.join(coreDir, "dist/vendor/wasm_esm/libocgcore.wasm"),
      ),
    );
    meta.responses = parseYrp(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    ).responses.length;
    const files = new Map();
    for (const name of [
      "cards.cdb",
      "test-release.cdb",
      "script.zip",
      "strings.conf",
      "lflist.conf",
    ]) {
      const data = await readFile(path.join(resources, name));
      files.set(name, data);
      meta.resources[name] = hash(data);
    }
    for (const name of [
      "idChangelog.jsonp",
      "test-release-v2.json",
      "version.txt",
    ]) {
      try {
        const data = await readFile(path.join(resources, name));
        files.set(name, data);
        meta.resources[name] = hash(data);
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
    }
    const wrapper = fileURLToPath(new URL("worker.mjs", import.meta.url));
    const plugin = {
      name: "observe-lobby-yrp",
      enforce: "pre",
      resolveId(id, importer) {
        if (
          id === "./localReplayEngine" &&
          importer?.split("?")[0].endsWith("/replayYrp.worker.ts")
        )
          return wrapper;
      },
    };
    server = await createServer({
      root,
      cacheDir: path.join(temp, "vite"),
      server: {
        host: "127.0.0.1",
        port,
        strictPort: true,
        hmr: false,
        fs: { allow: [root, path.join(temp, "vite")] },
      },
      plugins: [plugin],
      logLevel: "error",
    });
    await server.listen();
    const origin = "http://127.0.0.1:" + server.httpServer.address().port;
    if (interrupted) throw Error("Interrupted by SIGINT");
    browser = await chromium.launch({
      channel: "chrome",
      headless: true,
      handleSIGINT: false,
      executablePath:
        process.platform === "darwin"
          ? fileURLToPath(new URL("chrome-mac.sh", import.meta.url))
          : undefined,
    });
    const upload = {
      name: meta.input.name,
      mimeType: "application/octet-stream",
      buffer: bytes,
    };
    const complete = await inspect(origin, files, upload);
    if (!complete) await inspect(origin, files, upload, true);
    if (interruption) throw Error(interruption);
    if (!paired || paired !== spool.length || !termination)
      throw Error("Incomplete replay comparison");
  } catch (e) {
    meta.error = e.message;
  }

  async function inspect(origin, files, upload, recovering = false) {
    const page = await browser.newPage({
      locale: "zh-CN",
      serviceWorkers: "block",
    });
    if (interrupted) throw Error("Interrupted by SIGINT");
    activePage = page;
    let checked = 0;
    let changed = false;
    page.on("pageerror", (e) => {
      if (page === activePage) inspectionError ??= e.message;
    });
    await page.context().route("**/*", async (route) => {
      const u = new URL(route.request().url());
      // Serve the selected inspection bundle before allowing same-origin Vite assets.
      if (u.pathname.endsWith("/script-zip/script.zip"))
        return route.fulfill({ body: files.get("script.zip") });
      if (u.origin === origin) {
        if (u.pathname !== "/__yrp_checkpoint") return route.continue();
        if (!collecting || page !== activePage) return route.abort();
        try {
          const sample = route.request().postDataJSON();
          if (Object.hasOwn(sample, "inputResponses")) {
            if (!recovering) meta.responses = sample.inputResponses;
            return route.fulfill({ status: 200, body: "ok" });
          }
          if (sample.interruption) {
            interruption = sample.interruption;
            return route.fulfill({ status: 200, body: "ok" });
          }
          await collect(async () => {
            const serialized = JSON.stringify(sample);
            // A missing script can restart the core. Only the final run counts.
            if (recovering) {
              if (sample.batch === -1) {
                checked = 0;
                changed = false;
              }
              changed ||=
                checked >= spool.length ||
                serialized !== (await readFile(pointFile(checked), "utf8"));
              checked++;
              return;
            }
            if (sample.batch === -1) spool.length = 0;
            await writeFile(pointFile(spool.length), serialized);
            spool.push(sample.record);
          });
          return await route.fulfill({ status: 200, body: "ok" });
        } catch (e) {
          inspectionError ??= e.message;
          return route.abort();
        }
      }
      const name = u.pathname.split("/").at(-1);
      if (files.has(name)) return route.fulfill({ body: files.get(name) });
      if (name === "version.txt") return route.fulfill({ body: "1" });
      if (name === "test-release-v2.json") return route.fulfill({ json: [] });
      if (/^[a-zA-Z0-9_.-]+\.lua$/.test(name)) {
        try {
          const data = await readFile(
            path.join(resources, "pre-release", name),
          );
          files.set(name, data);
          meta.resources["pre-release/" + name] = hash(data);
          return await route.fulfill({ body: data });
        } catch {
          return route.fulfill({ status: 404, body: "missing script" });
        }
      }
      return route.abort();
    });
    await page.addInitScript(() =>
      localStorage.setItem(
        "__neo_setting_config__",
        JSON.stringify({ animation: { enabled: false, speed: 0.7 } }),
      ),
    );
    await page.exposeFunction("receiveNeos", (record, neos) => {
      if (page !== activePage) return;
      return collect(async () => {
        if (spool[next] !== record)
          throw Error("Out-of-order rendered record " + record);
        while (next < spool.length && spool[next] === record) {
          await append(
            JSON.parse(await readFile(pointFile(next), "utf8")),
            neos,
          );
          next++;
        }
      });
    });
    await page.exposeFunction("lastWrittenRecord", async () => {
      // One rendered record can cover multiple batches. Wait for the whole
      // collection task before reading the cursor, including any write failure.
      await pending;
      if (inspectionError) throw Error(inspectionError);
      return collecting && page === activePage && next > 0
        ? spool[next - 1]
        : null;
    });
    await page.goto(origin + "/match");
    await page.evaluate(async () => {
      (await import("/scripts/yrp-comparison/neos.mjs")).install();
    });
    await page.getByText("录像回放", { exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles(upload);
    await page.getByRole("button", { name: "开始回放", exact: true }).click();
    await page.waitForFunction(
      () => window.importError() || location.pathname.includes("/duel"),
      null,
      { timeout: 140000 },
    );
    const error = await page.evaluate(() => window.importError());
    if (error) throw Error(error);
    if (!spool.length) throw Error("No WASM checkpoints");
    const codes = await page.evaluate(async () =>
      (await import("/scripts/yrp-comparison/neos.mjs")).releasedCardCodes(),
    );
    if (recovering) {
      if (interruption) throw Error(interruption);
      if (
        changed ||
        checked !== spool.length ||
        JSON.stringify(codes) !== JSON.stringify(meta.releasedCardCodes)
      )
        throw Error("Replay reference changed during recovery");
    } else meta.releasedCardCodes = codes;
    // Surface page and binding failures even if the dispatch loop no longer resolves a seek.
    let timer;
    try {
      let observed = next,
        last = Date.now();
      await Promise.race([
        page
          .getByTestId("replay-toggle")
          .waitFor({ state: "attached", timeout: 0 })
          .then(() =>
            page.evaluate(
              (records) => window.inspectTimeline(records),
              spool.slice(next),
            ),
          ),
        new Promise((_, reject) => {
          timer = setInterval(() => {
            if (next !== observed) {
              observed = next;
              last = Date.now();
            }
            if (inspectionError || Date.now() - last > 45000)
              reject(
                Error(
                  inspectionError ?? "No rendered checkpoint for 45 seconds",
                ),
              );
          }, 500);
        }),
      ]);
      return true;
    } catch (error) {
      if (
        recovering ||
        interrupted ||
        interruption ||
        inspectionError ||
        !/^page\.evaluate: Execution context was destroyed, most likely because of a navigation\.?$/.test(
          error.message,
        )
      )
        throw error;

      // Retire the old bindings before draining writes. A lost evaluation
      // can race the write of several checkpoints sharing a single record.
      activePage = undefined;
      await page.close();
      await pending;
      if (inspectionError) throw Error(inspectionError);
      if (interrupted || next === spool.length) throw error;
      return false;
    } finally {
      clearInterval(timer);
    }
  }

  collecting = false;
  if (interrupted) meta.error = "Interrupted by SIGINT";
  try {
    try {
      await pending;
      // The last write or page error can arrive between watchdog ticks.
      meta.error ??= inspectionError;
      if (!meta.error) meta.termination = termination;
      while (next < spool.length) {
        const sample = JSON.parse(await readFile(pointFile(next++), "utf8"));
        await append(
          sample,
          null,
          meta.error ?? "Replay import did not produce this board",
        );
      }
      meta.result = meta.error
        ? "execution-error"
        : meta.firstDifference
        ? "different"
        : "equal";
      await report.writeFile("\n]," + JSON.stringify(meta).slice(1));
    } finally {
      await report.close();
    }
    await rename(path.join(staging, "report"), output);
    console.log(
      JSON.stringify({
        output,
        result: meta.result,
        checkpoints: meta.checkpointCount,
        error: meta.error,
      }),
    );
    if (interrupted) return 130;
    return meta.error ? 2 : meta.firstDifference ? 1 : 0;
  } finally {
    await shutdown(browser, server);
    const cleanup = await Promise.allSettled(
      [staging, temp].map((dir) => rm(dir, { recursive: true, force: true })),
    );
    for (const result of cleanup)
      if (result.status === "rejected")
        console.warn("Failed to remove temporary directory:", result.reason);
    process.off("SIGINT", interrupt);
    if (server) await guardAgainstLeakedHandles();
  }
}

async function recheck(input, output) {
  if (
    path.resolve(input) === path.resolve(output) ||
    path.extname(output) !== ".json"
  )
    throw Error("Choose a separate .json output");
  let doc = {
    format: 1,
    checkpoints: [],
    checkpointCount: 0,
    termination: "execution-error",
  };
  try {
    const original = JSON.parse(await readFile(input, "utf8"));
    if (
      original.format !== 1 ||
      !Array.isArray(original.checkpoints) ||
      !original.checkpoints.length ||
      original.checkpointCount !== original.checkpoints.length
    )
      throw Error("Missing or inconsistent checkpoints");
    doc = original;
    doc.firstDifference = null;
    for (const [index, point] of doc.checkpoints.entries()) {
      compareCheckpoint(point, index, doc);
      if (point.outcome === "execution-error")
        doc.error ??= "Incomplete checkpoint";
    }
  } catch (e) {
    doc.error = e.message;
  }
  doc.result = doc.error
    ? "execution-error"
    : doc.firstDifference
    ? "different"
    : "equal";
  await mkdir(path.dirname(output), { recursive: true });
  const dir = await mkdtemp(path.join(path.dirname(output), ".yrp-recheck-"));
  try {
    await writeFile(path.join(dir, "report"), JSON.stringify(doc), {
      mode: 0o600,
    });
    await rename(path.join(dir, "report"), output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  console.log(
    JSON.stringify({
      output,
      result: doc.result,
      checkpoints: doc.checkpointCount,
    }),
  );
  return doc.error ? 2 : doc.firstDifference ? 1 : 0;
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      recheck: { type: "boolean" },
      output: { type: "string" },
      resources: { type: "string" },
      port: { type: "string" },
    },
  });
  if (
    positionals.length !== 1 ||
    !values.output ||
    (!values.recheck && !values.resources)
  )
    throw Error(
      "Usage: npm run replay:compare -- game.yrp --resources DIR --output report.json [--port PORT]",
    );
  process.exitCode = values.recheck
    ? await recheck(positionals[0], values.output)
    : await run({
        input: positionals[0],
        ...values,
        port: Number(values.port ?? 0),
      });
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
}
