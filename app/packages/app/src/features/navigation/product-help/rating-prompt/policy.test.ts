import { describe, expect, test } from "vitest";
import { createRatingPrompt, QUIET_AFTER_FAILURE_MS } from "./policy";

const DAY = 24 * 60 * 60_000;

function harness() {
  const world = {
    now: 1_000_000_000_000,
    version: "0.2.2" as string | null,
    active: true,
    available: true,
    saved: null as string | null,
    failWrites: false,
    requests: 0,
  };
  const create = () =>
    createRatingPrompt({
      version: () => world.version,
      now: () => world.now,
      isAppActive: () => world.active,
      read: async () => world.saved,
      write: async (value) => {
        if (world.failWrites) throw new Error("disk full");
        world.saved = value;
      },
      isAvailable: async () => world.available,
      request: async () => {
        world.requests += 1;
      },
    });
  const prompt = create();
  return { world, prompt, create };
}

describe("rating prompt", () => {
  test("does nothing until a preview succeeds, including across launches", () => {
    const { world, create } = harness();
    world.saved = JSON.stringify({ completedTasks: 9, previewSucceeded: true });
    create();
    expect(world.requests).toBe(0);
  });

  test("has no way to ask from agent tasks", () => {
    const { prompt } = harness();
    expect(Object.keys(prompt).sort()).toEqual(["failed", "previewSucceeded"]);
  });

  test("asks after the first successful preview", async () => {
    const { world, prompt } = harness();
    await prompt.previewSucceeded();
    expect(world.requests).toBe(1);
  });

  test("asks once per app version, also after a restart", async () => {
    const { world, prompt, create } = harness();
    await prompt.previewSucceeded();
    await prompt.previewSucceeded();
    await create().previewSucceeded();
    expect(world.requests).toBe(1);
    world.version = "0.2.3";
    await prompt.previewSucceeded();
    expect(world.requests).toBe(2);
  });

  test("stays within three requests a year", async () => {
    const { world, prompt } = harness();
    for (const version of ["1", "2", "3", "4"]) {
      world.version = version;
      await prompt.previewSucceeded();
      world.now += DAY;
    }
    expect(world.requests).toBe(3);
    world.now += 365 * DAY;
    await prompt.previewSucceeded();
    expect(world.requests).toBe(4);
  });

  test("stays quiet after a failure", async () => {
    const { world, prompt } = harness();
    prompt.failed();
    await prompt.previewSucceeded();
    expect(world.requests).toBe(0);
    world.now += QUIET_AFTER_FAILURE_MS;
    await prompt.previewSucceeded();
    expect(world.requests).toBe(1);
  });

  test("waits for a later success when the app is in the background or cannot ask", async () => {
    const { world, prompt } = harness();
    world.active = false;
    await prompt.previewSucceeded();
    world.active = true;
    world.available = false;
    await prompt.previewSucceeded();
    world.available = true;
    world.version = null;
    await prompt.previewSucceeded();
    expect(world.requests).toBe(0);
    world.version = "0.2.2";
    await prompt.previewSucceeded();
    expect(world.requests).toBe(1);
  });

  test("never asks when it cannot remember that it asked", async () => {
    const { world, prompt } = harness();
    world.failWrites = true;
    await expect(prompt.previewSucceeded()).resolves.toBeUndefined();
    expect(world.requests).toBe(0);
  });

  test("recovers from unreadable saved history", async () => {
    const { world, prompt } = harness();
    world.saved = "{not json";
    await prompt.previewSucceeded();
    expect(world.requests).toBe(1);
  });
});
