import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { preloadDeckImages } from "../../src/ui/WaitRoom/preloadDeckImages.ts";

function captureImages(t: TestContext) {
  const images: ImageStub[] = [];
  class ImageStub {
    fetchPriority = "auto";
    onload?: () => void;
    onerror?: () => void;
    url = "";

    set src(url: string) {
      assert.equal(this.fetchPriority, "low");
      this.url = url;
      images.push(this);
    }

    removeAttribute(name: string) {
      assert.equal(name, "src");
      this.url = "";
    }
  }
  Object.assign(globalThis, { Image: ImageStub });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "Image");
  });
  return images;
}

test("two slots drain distinct Main then Extra URLs through errors", (t) => {
  const images = captureImages(t);
  const deck = {
    main: [0, -1, 1, 1, 2, NaN, 1.5, 3, 4, 5, 6, 7],
    extra: [2, 8, 9],
    side: [10],
  };
  preloadDeckImages(
    deck,
    (code) => {
      if (code === 3) return undefined;
      return code === 4 ? "1.webp" : code === 9 ? "9.jpg" : code + ".webp";
    },
    () => true,
  );
  assert.equal(images.length, 2);
  images[1].onerror!();
  assert.equal(images.length, 3);
  // Hold the first request while the other slot works through the queue.
  for (let i = 2; i < images.length; i++) images[i].onload!();
  images[0].onload!();
  assert.deepEqual(
    images.map((image) => image.url),
    ["1.webp", "2.webp", "5.webp", "6.webp", "7.webp", "8.webp", "9.jpg"],
  );
});

test("retired callbacks cannot refill slots in either queue", (t) => {
  const images = captureImages(t);
  const deck = { main: [1, 2, 3], extra: [] };
  const stop = preloadDeckImages(deck, String, () => true);
  const staleLoad = images[0].onload!;
  const staleError = images[1].onerror!;
  stop();
  let current = true;
  const finish = preloadDeckImages(deck, String, () => current);
  staleLoad();
  staleError();
  assert.deepEqual(
    images.map((image) => image.url),
    ["", "", "1", "2"],
  );
  current = false;
  images[2].onload!();
  finish(true);
  assert.equal(images.length, 4);
  assert.equal(images[3].url, "2");
  assert.equal(images[3].onerror, null);
});
