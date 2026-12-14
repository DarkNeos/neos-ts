// Writes only self-authored YRPs, script resources and synthetic SQLite data.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import JSZip from "jszip";
import initSqlJs from "sql.js";
import { requiresCoreResponse } from "../../../src/api/ocgcore/coreMessages.ts";
import {
  finishedReplayFixture,
  localReplayResources,
} from "../../helpers/localReplayResources.ts";
import { replayFixture } from "../../helpers/codecFixtures.ts";
const require = createRequire(import.meta.url);
const { YGOProYrp } = require("ygopro-yrp-encode");
const {
  createOcgcoreWrapper,
  createDuelFromYrp,
  SqljsCardReader,
  ZipScriptReader,
} = require("koishipro-core.js");

export async function generate(directory: string) {
  await mkdir(directory, { recursive: true });
  const resources = await localReplayResources();
  const SQL = await initSqlJs();
  const db = new SQL.Database(new Uint8Array(resources.databases.release));
  db.run(
    "INSERT INTO datas VALUES (90000101,3,0,0,8388641,1100,800,4,1,1,0); INSERT INTO texts VALUES (90000101,'Test Xyz','')",
  );
  db.run(
    "INSERT INTO datas VALUES (90000102,3,46986414,0,17,2500,2100,8,8192,16,0); INSERT INTO texts VALUES (90000102,'Alternate Print','')",
  );
  db.run(
    "INSERT INTO datas VALUES (90000163,3,0,0,4,0,0,0,0,0,0); INSERT INTO texts VALUES (90000163,'Hand Trap','')",
  );
  db.run(
    "INSERT INTO datas VALUES (57312333,3,0,0,2,0,0,0,0,0,0); INSERT INTO texts VALUES (57312333,'Test Activations','')",
  );
  resources.databases.release = db.export().slice().buffer as ArrayBuffer;
  db.close();
  const zip = await JSZip.loadAsync(resources.scripts[0]);

  zip.file(
    "script/c57312333.lua",
    await readFile(new URL("activation-order.lua", import.meta.url)),
  );
  zip.file("script/c90000101.lua", "function c90000101.initial_effect(c) end");
  const archive = () => {
    for (const item of Object.values(zip.files))
      item.date = new Date(Date.UTC(2000, 0, 1));
    return zip.generateAsync({ type: "arraybuffer" });
  };
  resources.scripts[0] = await archive();
  const files: Record<string, ArrayBuffer | string> = {
    "cards.cdb": resources.databases.release,
    "test-release.cdb": resources.databases.preRelease,
    "script.zip": resources.scripts[0],
    "strings.conf": "!system 1000 Test\n",
    "lflist.conf": "!Test\n",
    "zero.yrp": replayFixture({ responses: [], yrp2: true }),
    "finished.yrp": await finishedReplayFixture(resources),
    "tag.yrp": replayFixture({ responses: [], yrp2: true, tag: true }),
    "released.yrp": replayFixture({
      responses: [],
      yrp2: true,
      host: [101000001, 46986414],
    }),
    "idChangelog.jsonp": JSON.stringify({
      101000001: 101000002,
      101000002: 89631139,
      101000003: 12345678,
    }),
  };
  const actions = new YGOProYrp().fromYrp(
    new Uint8Array(
      replayFixture({
        yrp2: true,
        host: [57312333, 89631139, 46986414],
        responses: [Uint8Array.of(5, 0, 1, 0), Uint8Array.of(1, 1)],
      }),
    ),
  );
  actions.header!.headerVersion = 1;
  actions.header!.hash = 1794808641;
  files["historical.yrp"] = actions.toYrp().slice().buffer;
  actions.header!.hash = Date.parse("2026-12-01T00:00:00Z") / 1000;
  files["modern.yrp"] = actions.toYrp().slice().buffer;
  const yrp = new YGOProYrp().fromYrp(
    new Uint8Array(files["zero.yrp"] as ArrayBuffer),
  );

  zip.file(
    "script/special.lua",
    await readFile(new URL("board.lua", import.meta.url)),
  );
  resources.scripts[0] = await archive();
  async function resourceDirectory(name: string, scripts: ArrayBuffer) {
    await mkdir(path.join(directory, name), { recursive: true });
    for (const file of [
      "cards.cdb",
      "test-release.cdb",
      "strings.conf",
      "lflist.conf",
      "script.zip",
    ]) {
      const body = file === "script.zip" ? scripts : files[file];
      await writeFile(
        path.join(directory, name, file),
        typeof body === "string" ? body : new Uint8Array(body),
      );
    }
  }
  await resourceDirectory("board-resources", resources.scripts[0]);
  zip.file(
    "script/special.lua",
    `
local setup=Effect.GlobalEffect()
setup:SetType(0x802)
setup:SetCode(1040)
setup:SetOperation(function(effect)
  effect:Reset()
  for i=1,2400 do Duel.SelectYesNo(0,1) end
end)
Duel.RegisterEffect(setup,0)
`,
  );
  await resourceDirectory("long-resources", await archive());
  files["long.yrp"] = replayFixture({
    yrp2: true,
    responses: Array.from({ length: 2400 }, () => new Uint8Array(4)),
  });
  zip.file("script/c90000163.lua", "function c90000163.initial_effect(c) end");
  zip.file(
    "script/special.lua",
    await readFile(new URL("hand-cost.lua", import.meta.url)),
  );
  await resourceDirectory("hand-cost-resources", await archive());
  files["hand-cost.yrp"] = replayFixture({
    yrp2: true,
    // End turn, pass twice, chain from hand and select spell/trap slot 1.
    responses: [
      Uint8Array.of(7, 0, 0, 0),
      Uint8Array.of(255, 255, 255, 255),
      Uint8Array.of(255, 255, 255, 255),
      new Uint8Array(4),
      Uint8Array.of(0, 8, 1),
    ],
  });
  zip.file(
    "script/special.lua",
    await readFile(new URL("set-turn-cost.lua", import.meta.url)),
  );
  await resourceDirectory("set-turn-cost-resources", await archive());
  files["set-turn-cost.yrp"] = replayFixture({
    yrp2: true,
    responses: [new Uint8Array(4)], // activate the first chain candidate
  });
  const wrapper = await createOcgcoreWrapper();
  const reader = SqljsCardReader(
    SQL,
    new Uint8Array(resources.databases.release),
  );
  wrapper.setMessageHandler((_d: unknown, m: string, t: string) => {
    if (t === "ScriptError") throw Error(m);
  });
  wrapper
    .setCardReader(reader)
    .setScriptReader(await ZipScriptReader(...resources.scripts));
  // Move player 1's chain source, then leave player 0's three cards in order.
  yrp.header!.seedSequence[0] = 35;
  const { duel } = createDuelFromYrp(wrapper, yrp);
  try {
    let ended = false;
    for (let batch = 0; batch < 1000; batch++) {
      const result = duel.process();
      if (
        result.status === 2 ||
        result.messages?.some((m: { identifier: number }) => m.identifier === 5)
      ) {
        ended = true;
        break;
      }
      for (const m of result.messages ?? []) {
        if (m.identifier === 1) throw Error("Invalid generated puzzle input");
        if (!requiresCoreResponse(m.identifier)) continue;
        const value =
          m.identifier === 11 ? 7 : m.identifier === 16 ? -1 : undefined;
        if (value === undefined)
          throw Error("Unexpected puzzle prompt " + m.identifier);
        const bytes = new Uint8Array(4);
        new DataView(bytes.buffer).setInt32(0, value, true);
        yrp.responses.push(bytes);
        duel.setResponse(bytes);
      }
    }
    if (!ended) throw Error("Puzzle did not finish");
    files["board.yrp"] = yrp.toYrp().slice().buffer;
  } finally {
    duel.endDuel();
    reader.finalize?.();
    wrapper.finalize();
  }
  for (const [name, body] of Object.entries(files))
    await writeFile(
      path.join(directory, name),
      typeof body === "string" ? body : new Uint8Array(body),
    );
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await generate(process.argv[2]);
