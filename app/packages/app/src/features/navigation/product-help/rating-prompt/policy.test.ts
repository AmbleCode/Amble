import { describe, expect, test } from "vitest";
import {
  createRatingPrompt,
  MIN_INSTALL_AGE_MS,
  MIN_SUCCESSFUL_PREVIEWS,
  QUIET_AFTER_FAILURE_MS,
} from "./policy";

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
  /** Installed three days ago with three successful previews, so only the rule under test holds. */
  const seasoned = () => {
    world.saved = JSON.stringify({
      installedAt: world.now - MIN_INSTALL_AGE_MS,
      successfulPreviews: MIN_SUCCESSFUL_PREVIEWS - 1,
    });
  };
  return { world, prompt, create, seasoned };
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
    expect(Object.keys(prompt).sort()).toEqual(["failed", "previewSucceeded", "start"]);
  });

  test("does not ask on day one, however many previews succeed", async () => {
    const { world, prompt } = harness();
    await prompt.start();
    for (let i = 0; i < 5; i++) await prompt.previewSucceeded();
    expect(world.requests).toBe(0);
  });

  test("does not ask after three days with fewer than three successful previews", async () => {
    const { world, prompt } = harness();
    await prompt.start();
    world.now += MIN_INSTALL_AGE_MS;
    await prompt.previewSucceeded();
    await prompt.previewSucceeded();
    expect(world.requests).toBe(0);
  });

  test("asks on the third successful preview once installed for three days", async () => {
    const { world, prompt } = harness();
    await prompt.start();
    await prompt.previewSucceeded();
    await prompt.previewSucceeded();
    world.now += MIN_INSTALL_AGE_MS - 1;
    await prompt.previewSucceeded();
    expect(world.requests).toBe(0);
    world.now += 1;
    await prompt.previewSucceeded();
    expect(world.requests).toBe(1);
  });

  test("previews held back by other rules still count", async () => {
    const { world, prompt, seasoned } = harness();
    seasoned();
    world.active = false;
    await prompt.previewSucceeded();
    world.active = true;
    await prompt.previewSucceeded();
    expect(world.requests).toBe(1);
  });

  test("start keeps the first install time across launches", async () => {
    const { world, prompt, create } = harness();
    await prompt.start();
    const first = JSON.parse(world.saved as string).installedAt;
    world.now += 10 * DAY;
    await create().start();
    expect(JSON.parse(world.saved as string).installedAt).toBe(first);
  });

  test("asks once per app version, also after a restart", async () => {
    const { world, prompt, seasoned, create } = harness();
    seasoned();
    await prompt.previewSucceeded();
    await prompt.previewSucceeded();
    await create().previewSucceeded();
    expect(world.requests).toBe(1);
    world.version = "0.2.3";
    await prompt.previewSucceeded();
    expect(world.requests).toBe(2);
  });

  test("stays within three requests a year", async () => {
    const { world, prompt, seasoned } = harness();
    seasoned();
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
    const { world, prompt, seasoned } = harness();
    seasoned();
    prompt.failed();
    await prompt.previewSucceeded();
    expect(world.requests).toBe(0);
    world.now += QUIET_AFTER_FAILURE_MS;
    await prompt.previewSucceeded();
    expect(world.requests).toBe(1);
  });

  test("waits for a later success when the app is in the background or cannot ask", async () => {
    const { world, prompt, seasoned } = harness();
    seasoned();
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
    expect(world.requests).toBe(0);
    expect(JSON.parse(world.saved).successfulPreviews).toBe(1);
  });
});
