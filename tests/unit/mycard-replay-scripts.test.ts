import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { ZipScriptReader } from "koishipro-core.js";
import { packageScripts } from "../../scripts/mycard-replay-scripts.mjs";

async function archive(root: string, files: Record<string, string>) {
  const zip = new JSZip();
  for (const [name, body] of Object.entries(files)) zip.file(root + name, body);
  return zip.generateAsync({ type: "nodebuffer" });
}
const official = archive("ygopro-scripts-master/", {
  "constant.lua": "-- unchanged",
  "procedure.lua": "-- base procedure",
  "utility.lua": "-- helpers",
  "c1.lua": "-- base",
  LICENSE: "not Lua",
});

test("uses server_rc Lua verbatim for both replacements and additions", async () => {
  const rc = await archive("server-dist/", {
    "script/procedure.lua": "-- competitive",
    "script/c1.lua": "-- 新效果\r\n",
    "script/c2.lua": "-- prerelease",
    "script/sub/helper.lua": "-- nested",
    "test-release.cdb": "data",
    "other.lua": "-- outside script root",
  });
  const bytes = await packageScripts(await official, rc);
  const out = await JSZip.loadAsync(bytes, { createFolders: false });
  assert.deepEqual(Object.keys(out.files).sort(), [
    "c1.lua",
    "c2.lua",
    "constant.lua",
    "procedure.lua",
    "sub/helper.lua",
    "utility.lua",
  ]);
  const read = await ZipScriptReader(bytes);
  for (const [filename, content] of Object.entries({
    "constant.lua": "-- unchanged",
    "procedure.lua": "-- competitive",
    "c1.lua": "-- 新效果\r\n",
    "c2.lua": "-- prerelease",
    "sub/helper.lua": "-- nested",
  }))
    assert.equal(
      new TextDecoder().decode(read("./script/" + filename) as Uint8Array),
      content,
    );
  assert.deepEqual(await packageScripts(await official, rc), bytes);
});

test("an incomplete or malformed competitive package fails the build", async () => {
  const empty = await archive("server-dist/", { "test-release.cdb": "data" });
  await assert.rejects(packageScripts(await official, empty), /No Lua scripts/);
  await assert.rejects(
    packageScripts(await official, Buffer.from("not a zip")),
  );
  const invalid = await archive("server-dist/script/", { "c2.lua": "" });
  await assert.rejects(packageScripts(await official, invalid), /Empty script/);
  const partial = await archive("ygopro-scripts-master/", {
    "c1.lua": "-- incomplete",
  });
  const rc = await archive("server-dist/script/", {
    "c1.lua": "-- replacement",
  });
  await assert.rejects(packageScripts(partial, rc), /Missing constant/);
  const corrupt = Buffer.from(rc);
  const offset = corrupt.indexOf("-- replacement");
  assert.ok(offset > 0);
  corrupt[offset] ^= 1;
  await assert.rejects(packageScripts(await official, corrupt), /CRC32/);
});
