import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

import initSqlJs from "sql.js";
import { YGOProLFList } from "ygopro-lflist-encode";

import { languageLocales } from "../../src/infra/language.ts";

// https://ocg1103nexus.com/environment/1103-201103-v8/manifest.json
const hashes = {
  "zh-CN": "11b9df8a0830ac75211b17fb63b80d3039eeac66dc65b055f531bab863a0adc7",
  "en-US": "1d7592ed53ceb024a87447f88862138a8f18db8ef66c3769f6cf4ce7db37e46d",
  "ja-JP": "b69cf96130069c943f877b4e5ac02aec6e48c3e438249adfe4af012b5fbd15fd",
};

test("every editor locale has the pinned 1103 pool, including historical artwork", async () => {
  const SQL = await initSqlJs();
  for (const locale of new Set(
    Object.values(languageLocales).map((l) => l.cards),
  )) {
    const bytes = await readFile(`src/assets/1103/${locale}.cdb`);
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      hashes[locale],
    );
    const db = new SQL.Database(bytes);
    try {
      assert.deepEqual(
        db.exec(
          "SELECT COUNT(*), SUM((type & 16384) != 0) FROM datas JOIN texts USING(id)",
        )[0].values,
        [[5392, 78]],
      );
      assert.deepEqual(
        db.exec(
          "SELECT id, alias FROM datas WHERE id IN (83764719, 14558127)",
        )[0].values,
        [[83764719, 83764718]],
      );
    } finally {
      db.close();
    }
  }
});

test("the 1103 list reproduces the live room hash and all three limits", async () => {
  const bytes = await readFile("src/assets/1103/lflist.conf");
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    "ea375c0874c8674aac515e6020aa7db85b372608eebeb15e6896fc108143a1cc",
  );
  const { items } = new YGOProLFList().fromText(bytes.toString("utf8"));
  assert.equal(items.length, 1);
  const [list] = items;
  assert.equal(list.name, "2011.3.1");
  assert.equal(list.getHash(), 0x73ec4051);
  assert.deepEqual(
    [0, 1, 2].map(
      (limit) => list.entries.filter((entry) => entry.limit === limit).length,
    ),
    [50, 66, 18],
  );
});
