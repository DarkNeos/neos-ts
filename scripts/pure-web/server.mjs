import { execFileSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { createServer } from "node:http";
import { createServer as secure } from "node:https";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { once } from "node:events";

const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".txt": "text/plain",
  ".conf": "text/plain",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
};
const spa = ["/", "/match", "/build", "/duel", "/waitroom"];
// Chrome disables the HTTP cache when using Playwright request interception.
// Serve the frozen upstream paths via DNS overrides in this browser only.
export function serve(root, build, missing, log) {
  return (req, res) => {
    const url = new URL(req.url, "http://localhost");
    // Include worker requests that are absent from window.performance.
    // Bind at request arrival. A finish event can outlive its page.
    const responses = log?.current;
    if (responses)
      res.on("finish", () => {
        responses.push([
          url.pathname,
          res.statusCode,
          req.method === "HEAD"
            ? 0
            : Number(res.getHeader("Content-Length") ?? 0),
          performance.timeOrigin + performance.now(),
        ]);
      });
    let path = url.pathname.replace(/^\/cdn\//, "/");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Timing-Allow-Origin", "*");
    res.setHeader("Access-Control-Expose-Headers", "Content-Range,ETag");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    if (req.method === "OPTIONS") return res.end();
    if (url.pathname.startsWith("/cdn/"))
      res.setHeader("x-neos-cdn-proxy", "1");
    if (path === "/api/mdpro3/deck/list") {
      const body = JSON.stringify({ code: 0, data: { total: 0, records: [] } });
      res.setHeader("Content-Length", Buffer.byteLength(body));
      return res.end(body);
    }
    const local = build && !url.pathname.startsWith("/cdn/");
    if (local && spa.includes(path)) path = "/index.html";
    const file =
      path === "/api/v0/idChangelog.jsonp"
        ? "tests/e2e/fixtures/replays/idChangelog.json"
        : join(root, local ? build + "/dist" : "assets", path);
    if (!existsSync(file) || !statSync(file).isFile()) {
      missing.add(path);
      res.writeHead(404);
      return res.end();
    }
    const bytes = readFileSync(file);
    res.setHeader(
      "Cache-Control",
      path === "/index.html" ? "no-store" : "public, max-age=3600",
    );
    res.setHeader(
      "Content-Type",
      mime[extname(path)] ?? "application/octet-stream",
    );
    const range = /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range ?? "");
    if (req.method === "GET" && range && (range[1] || range[2])) {
      const [, first, last] = range;
      const start = first
        ? Number(first)
        : Math.max(0, bytes.length - Number(last));
      const end =
        first && last
          ? Math.min(Number(last), bytes.length - 1)
          : bytes.length - 1;
      if (start > end) {
        res.writeHead(416, { "Content-Range": "bytes */" + bytes.length });
        return res.end();
      }
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${bytes.length}`);
      res.setHeader("ETag", '"frozen"');
      res.setHeader("Content-Length", end - start + 1);
      return res.end(bytes.subarray(start, end + 1));
    }
    res.setHeader("Content-Length", bytes.length);
    res.end(bytes);
  };
}

export async function servers(root) {
  const dir = mkdtempSync(join(tmpdir(), "neos-perf-"));
  let key, cert;
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        dir + "/key",
        "-out",
        dir + "/cert",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
      ],
      { stdio: "ignore" },
    );
    key = readFileSync(dir + "/key");
    cert = readFileSync(dir + "/cert");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const hash = createHash("sha256")
    .update(
      new X509Certificate(cert).publicKey.export({
        type: "spki",
        format: "der",
      }),
    )
    .digest("base64");
  const missing = new Set();
  const services = [];
  const responses = { current: [] };
  const listen = async (server) => {
    services.push(server);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return server.address().port;
  };
  const port = await listen(
    secure({ key, cert }, serve(root, null, missing, responses)),
  );
  const origins = {};
  for (const name of ["main", "parity"])
    origins[name] =
      "http://127.0.0.1:" +
      (await listen(createServer(serve(root, name, missing, responses))));
  const maps = ["*.moecube.com", "rarnu.xyz"].map(
    (host) => "MAP " + host + " 127.0.0.1:" + port,
  );
  return {
    missing,
    origins,
    responses,
    args: [
      "--no-proxy-server",
      "--ignore-certificate-errors-spki-list=" + hash,
      "--host-resolver-rules=" +
        maps.join(", ") +
        ", EXCLUDE 127.0.0.1, MAP * ~NOTFOUND",
    ],
    close: () => services.forEach((s) => s.close()),
  };
}
