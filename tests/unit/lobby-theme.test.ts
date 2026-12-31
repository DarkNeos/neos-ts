import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { createLobbyDecoration } from "../../src/themes/LobbyTheme.ts";

test("an empty selection leaves no host in any slot", () => {
  const Decoration = createLobbyDecoration({});
  for (const slot of ["backdrop", "home", "match", "build"] as const) {
    assert.equal(renderToStaticMarkup(createElement(Decoration, { slot })), "");
  }
});

test("a partial theme only renders its selected, inert artwork", () => {
  const Decoration = createLobbyDecoration({
    home: () => createElement("i", null, "home art"),
    build: () => createElement("i", null, "editor art"),
  });
  assert.equal(
    renderToStaticMarkup(createElement(Decoration, { slot: "match" })),
    "",
  );
  const html = renderToStaticMarkup(
    createElement(Decoration, { slot: "build" }),
  );
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /inert=""/);
  assert.match(html, /pointer-events:none/);
  assert.match(html, /editor art/);
  assert.doesNotMatch(html, /home art/);
});
