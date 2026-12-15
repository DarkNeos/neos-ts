import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { test, type TestContext } from "node:test";

import { NeosAudioContext } from "../../src/infra/audio/core/context.ts";

function suspendedContext(t: TestContext) {
  const events = new EventTarget();
  const resume = t.mock.fn();
  const createSource = t.mock.fn();
  class FakeAudioContext {
    state = "suspended";
    createGain = () => ({ gain: { value: 1 } });
    resume = resume;
    createBufferSource = createSource;
    decodeAudioData = async () => ({});
    close = () => {
      this.state = "closed";
    };
  }
  t.after(() => {
    Reflect.deleteProperty(globalThis, "AudioContext");
    Reflect.deleteProperty(globalThis, "document");
  });
  Object.assign(globalThis, {
    AudioContext: FakeAudioContext,
    document: events,
  });
  return { context: new NeosAudioContext(), events, resume, createSource };
}

test("a gesture can unlock saved music before loading finishes", (t) => {
  const { context, events, resume } = suspendedContext(t);
  events.dispatchEvent(new Event("click"));
  assert.equal(resume.mock.callCount(), 1);
  context.close();
  for (const event of ["click", "keydown"]) {
    assert.equal(getEventListeners(events, event).length, 0);
  }
});

test("a decode finishing after music is disabled cannot create a source", async (t) => {
  const { context, createSource } = suspendedContext(t);
  const playback = context.play(new ArrayBuffer(1));
  context.close();
  await playback;
  assert.equal(createSource.mock.callCount(), 0);
});

test("a context reports closure once even when cleanup overlaps", (t) => {
  const { context } = suspendedContext(t);
  const closed = t.mock.fn();
  context.on("closed", closed);
  context.close();
  context.close();
  assert.equal(closed.mock.callCount(), 1);
});
