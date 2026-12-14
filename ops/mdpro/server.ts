import { createServer } from "node:http";

import { relayDecks } from "./relay.ts";

createServer((req, res) => {
  relayDecks(req, res, () => res.writeHead(404).end());
}).listen(38444, "127.0.0.1");
