import assert from "node:assert/strict";
import test from "node:test";

import { errorRecovery } from "../../src/ui/Shared/Diagnostics/recovery.ts";

test("only the current live duel gets persistent lobby recovery", () => {
  assert.equal(errorRecovery("duel", "game", "game"), "lobby");
  assert.equal(errorRecovery("duel", "replay", undefined), "redirect");
  assert.equal(errorRecovery("duel", "old", "new"), "redirect");
  assert.equal(errorRecovery("waiting_room", "game", "game"), "redirect");
  assert.equal(errorRecovery("home", "page", undefined), "reload");
});
