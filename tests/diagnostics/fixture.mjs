import path from "node:path";
import initSqlJs from "sql.js";

export const origin = "https://neos.moecube.com";
export const endpoint = "https://neos-diagnostics.moecube.com:444/v1/events";
export const root = path.resolve(process.env.NEOS_DIAGNOSTICS_DIST || "dist");

const sql = await initSqlJs();
const db = new sql.Database();
db.run(
  "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT)",
);
const cards = Buffer.from(db.export());
db.close();

export async function serveAsset(route) {
  const req = route.request();
  const url = new URL(req.url());
  if (url.pathname.endsWith(".cdb")) return route.fulfill({ body: cards });
  if (url.pathname.endsWith(".conf"))
    return route.fulfill({ body: "!system 1211 确认" });
  if (url.pathname.endsWith("/version.txt"))
    return route.fulfill({ body: "1792173550" });
  if (url.pathname.endsWith("test-release-v2.json"))
    return route.fulfill({ json: [] });
  if (url.pathname.includes("/api/mdpro3/deck/list"))
    return route.fulfill({
      json: { code: 0, data: { total: 0, records: [] } },
    });
  const filePath = url.pathname.replace(/^\/neos\//, "/");
  if (url.origin !== origin && !filePath.startsWith("/assets/"))
    return route.abort();
  const local = path.resolve(
    root,
    "." + (req.isNavigationRequest() ? "/index.html" : filePath),
  );
  if (!local.startsWith(root + path.sep)) return route.abort();
  try {
    return await route.fulfill({
      path: local,
      headers: { "Access-Control-Allow-Origin": origin },
    });
  } catch {
    return route.abort();
  }
}

export function packet(proto, payload) {
  const body = Buffer.from(payload);
  const data = Buffer.alloc(body.length + 3);
  data.writeUInt16LE(body.length + 1);
  data[2] = proto;
  body.copy(data, 3);
  return data;
}
export async function mockRoom(page, onConnect, onMessage) {
  await page.routeWebSocket(/wss?:\/\//, (socket) => {
    onConnect(socket);
    socket.onMessage((message) => {
      if (Buffer.from(message)[2] !== 18)
        return onMessage?.(Buffer.from(message));
      const room = Buffer.alloc(20);
      room[4] = 5;
      room[16] = 5;
      room[17] = 1;
      room.writeUInt32LE(8000, 12);
      socket.send(Buffer.concat([packet(18, room), packet(19, [0])]));
    });
  });
}
