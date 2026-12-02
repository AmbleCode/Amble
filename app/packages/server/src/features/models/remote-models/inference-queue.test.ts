import { expect, it } from "vitest";
import { RemoteInferenceQueue } from "./inference-queue.js";

it("removes canceled waiters promptly and does not release a newer slot twice", async () => {
  const queue = new RemoteInferenceQueue();
  const releaseFirst = await queue.acquire(new AbortController().signal);
  const canceled = new AbortController();
  const pending = queue.acquire(canceled.signal);
  const denial = expect(pending).rejects.toThrow("deadline");
  canceled.abort(new Error("deadline"));
  await denial;
  let started = false;
  const next = queue.acquire(new AbortController().signal).then((release) => {
    started = true;
    return release;
  });
  releaseFirst();
  const releaseNext = await next;
  releaseFirst();
  let thirdStarted = false;
  const third = queue.acquire(new AbortController().signal).then((release) => {
    thirdStarted = true;
    return release;
  });
  await Promise.resolve();
  expect(started).toBe(true);
  expect(thirdStarted).toBe(false);
  releaseNext();
  (await third)();
});
