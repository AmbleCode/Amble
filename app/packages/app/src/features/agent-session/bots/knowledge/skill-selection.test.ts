import { expect, it, vi } from "vitest";
import { createBotsSkillSelection } from "./skill-selection";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const first = { id: "codex:a", name: "A", revision: "a".repeat(64), content: "Definition A" };
const second = { id: "codex:b", name: "B", revision: "b".repeat(64), content: "Definition B" };

it("truthfully refuses picking B during the A read instead of dropping its request and displaying A as B", async () => {
  const delayed = deferred<typeof first>();
  const read = vi.fn(async () => delayed.promise);
  const selection = createBotsSkillSelection({ read, canRead: () => true });
  const pendingA = selection.select(first);
  expect(await selection.select(second)).toBe(false);
  expect(selection.getSnapshot().key).toContain("codex:a");
  expect(read).toHaveBeenCalledTimes(1);
  delayed.resolve(first);
  expect(await pendingA).toBe(true);
  expect(selection.getSnapshot().skill).toEqual(first);
});

it("discards an old A response after reset/select B and when its exact target becomes inactive", async () => {
  const delayedA = deferred<typeof first>();
  const delayedB = deferred<typeof second>();
  let current = true;
  const selection = createBotsSkillSelection({
    read: async (skill) => (skill.id === first.id ? delayedA.promise : delayedB.promise),
    canRead: () => current,
  });
  const pendingA = selection.select(first);
  selection.reset();
  const pendingB = selection.select(second);
  delayedB.resolve(second);
  expect(await pendingB).toBe(true);
  delayedA.resolve(first);
  expect(await pendingA).toBe(false);
  expect(selection.getSnapshot().skill).toEqual(second);
  selection.reset();
  current = false;
  expect(await selection.select(first)).toBe(false);
  expect(selection.getSnapshot().skill).toBeNull();
});
