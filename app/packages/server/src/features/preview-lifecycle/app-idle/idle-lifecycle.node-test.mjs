import assert from "node:assert/strict";
import test from "node:test";
import { APP_IDLE_TIMEOUT_MS, createAppIdleLifecycle } from "./idle-lifecycle.ts";

test("real activity postpones idle stop while reads do not", async () => {
  let now = 0;
  let stops = 0;
  const tasks = new Set();
  const idle = createAppIdleLifecycle({
    now: () => now,
    schedule(callback, delay) {
      const task = { at: now + delay, callback };
      tasks.add(task);
      return () => tasks.delete(task);
    },
    stop: async () => {
      stops++;
    },
    changed: () => {},
  });
  async function advance(to) {
    for (;;) {
      const next = [...tasks].sort((a, b) => a.at - b.at)[0];
      if (!next || next.at > to) break;
      tasks.delete(next);
      now = next.at;
      next.callback();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }
    now = to;
  }
  idle.start();
  const original = idle.snapshot().deadlineAt;
  assert.equal(original, 2 * 60 * 60_000);
  await advance(5 * 60_000);
  assert.equal(stops, 0);
  assert.equal(idle.snapshot().warning, false);
  idle.snapshot();
  await advance(APP_IDLE_TIMEOUT_MS - 1000);
  assert.equal(idle.snapshot().warning, true);
  assert.equal(idle.snapshot().deadlineAt, original);
  assert.equal(idle.activity(), true);
  assert.ok(idle.snapshot().deadlineAt > original);
  await advance(original);
  assert.equal(stops, 0);
  await advance(idle.snapshot().deadlineAt);
  await Promise.resolve();
  assert.equal(stops, 1);
  assert.equal(idle.snapshot().stoppedForIdle, true);
  assert.equal(idle.activity(), false);
});

test("a synchronous stop exception becomes a visible failed state", async () => {
  let now = 0;
  let scheduled;
  const idle = createAppIdleLifecycle({
    now: () => now,
    schedule(callback) {
      scheduled = callback;
      return () => {
        scheduled = undefined;
      };
    },
    stop() {
      throw new Error("stop failed");
    },
    changed: () => {},
  });
  idle.start();
  now = APP_IDLE_TIMEOUT_MS;
  scheduled();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(idle.snapshot().stopFailed, true);
  assert.equal(idle.snapshot().stoppedForIdle, false);
  assert.equal(idle.activity(), true);
  assert.ok(idle.snapshot().deadlineAt > now);
});
