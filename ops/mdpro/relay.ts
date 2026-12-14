import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import https from "node:https";
import { rootCertificates } from "node:tls";

// The upstream serves only its leaf. Complete the chain to ISRG Root X2.
const ca = [
  ...rootCertificates,
  readFileSync(new URL("./issuers.pem", import.meta.url), "utf8"),
];
const servername = "zgai.tech";
const port = 38443;
const read = /^\/api\/mdpro3\/(deck\/[\w-]+|sync\/\d+\/nodel)$/;
const write = /^\/api\/mdpro3\/(deck\/public|sync\/(single|multi))$/;

export function relayDecks(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) {
  const path = req.url ?? "";
  const route = path.split("?", 1)[0];
  if (!route.startsWith("/api/mdpro3/")) return next();

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const fail = (status: number) => {
    if (res.headersSent) return res.destroy();
    res.writeHead(status).end();
  };
  const post = req.method === "POST";
  const allowed = post
    ? write.test(route) && req.headers["content-type"] === "application/json"
    : req.method === "GET" && read.test(route);
  if (
    req.headers.reqsource !== "MDPro3" ||
    req.headers.clientsource !== "Web" ||
    !allowed
  )
    return fail(400);

  // Only use the deck server's DNS name for routing. Verify the original TLS identity.
  const upstream = https.request({
    hostname: "rarnu.xyz",
    servername,
    port,
    ca,
    signal: AbortSignal.timeout(30_000),
    path,
    method: req.method,
    headers: {
      Host: `${servername}:${port}`,
      ReqSource: "MDPro3",
      ClientSource: "Web",
      ...(req.headers.token && { token: req.headers.token }),
      ...(post && { "Content-Type": "application/json" }),
    },
  });
  upstream.on("error", (error) =>
    fail(error.name === "AbortError" ? 504 : 502),
  );
  res.on("close", () => upstream.destroy());
  upstream.on("response", (reply) => {
    const status = reply.statusCode ?? 502;
    if (status >= 300 && status < 400) {
      reply.destroy();
      return fail(502);
    }
    reply.on("error", () => res.destroy());
    res.writeHead(status);
    reply.pipe(res);
  });
  if (post) req.pipe(upstream);
  else upstream.end();
}
