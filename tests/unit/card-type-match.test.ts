import assert from "node:assert/strict";
import test from "node:test";

import initSqlJs from "sql.js";

import {
  typeCondition,
  type TypeMatch,
} from "../../src/middleware/sqlite/typeCondition.ts";

test("type filtering checks each selected flag and allows extra flags", async () => {
  const { Database } = await initSqlJs();
  const db = new Database();
  try {
    const monster = 1,
      spell = 2,
      trap = 4,
      tuner = 0x1000,
      synchro = 0x2000;
    db.run("CREATE TABLE cards (type INTEGER)");
    for (const type of [
      spell,
      trap,
      monster | tuner,
      monster | synchro,
      monster | tuner | synchro | 0x20,
    ])
      db.run("INSERT INTO cards VALUES (?)", [type]);

    const count = (types: number[], mode?: TypeMatch) => {
      const condition = typeCondition(types, mode);
      return db.exec(
        "SELECT count(*) FROM cards" + (condition ? " WHERE " + condition : ""),
      )[0].values[0][0];
    };
    assert.equal(count([tuner, synchro]), 3);
    assert.equal(count([tuner, synchro], "any"), 3);
    assert.equal(count([tuner, synchro], "all"), 1);
    assert.equal(count([spell, trap], "all"), 0);
    for (const mode of ["any", "all"] as const) {
      assert.equal(count([], mode), 5);
      assert.equal(count([tuner], mode), 2);
    }
  } finally {
    db.close();
  }
});
