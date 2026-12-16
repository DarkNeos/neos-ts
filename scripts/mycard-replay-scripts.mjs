import { createHash } from "node:crypto";
import JSZip from "jszip";

const official =
  "https://codeload.github.com/mycard/ygopro-scripts/zip/refs/heads/master";
const competitive =
  "https://code.moenext.com/api/v4/projects/627/jobs/artifacts/master/download?job=server_rc";

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw Error(url + " returned HTTP " + response.status);
  return response.arrayBuffer();
}

export async function packageScripts(base, rc) {
  const zip = new JSZip();
  // The job also contains card databases and configuration. Only merge Lua.
  for (const [bytes, root] of [
    [base, "ygopro-scripts-master/"],
    [rc, "server-dist/script/"],
  ]) {
    const source = await JSZip.loadAsync(bytes, { checkCRC32: true });
    let count = 0;
    for (const file of Object.values(source.files)) {
      if (
        file.dir ||
        !file.name.startsWith(root) ||
        !file.name.endsWith(".lua")
      )
        continue;
      const path = file.name.slice(root.length);
      if (
        file.unsafeOriginalName !== file.name ||
        !/^(?:[\w.-]+\/)*[\w.-]+\.lua$/.test(path)
      )
        throw Error("Unexpected script path: " + file.name);
      const body = await file.async("nodebuffer");
      if (!body.length) throw Error("Empty script: " + file.name);
      zip.file(path, body, {
        date: new Date("2000-01-01T00:00:00Z"),
        createFolders: false,
      });
      count++;
    }
    if (!count) throw Error("No Lua scripts under " + root);
  }
  for (const name of ["constant.lua", "utility.lua", "procedure.lua"]) {
    if (!zip.file(name)) throw Error("Missing " + name);
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export async function latestScripts() {
  const [base, rc] = await Promise.all([
    download(official),
    download(competitive),
  ]);
  const source = await packageScripts(base, rc);
  const hash = createHash("sha256").update(source).digest("hex");
  console.log("MyCard server_rc script.zip SHA-256", hash);
  return { source, hash };
}
