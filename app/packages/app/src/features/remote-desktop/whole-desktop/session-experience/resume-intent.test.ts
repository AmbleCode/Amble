import { describe, expect, it, vi } from "vitest";
import { MAX_RESUME_INTENTS, createResumeIntents } from "./resume-intent";

function setup(windowMs = 1_000) {
  let clock = 10_000;
  const intents = createResumeIntents({ windowMs, now: () => clock });
  return { intents, advance: (ms: number) => (clock += ms) };
}

describe("resume intents", () => {
  it("offers the remembered screen inside the window", () => {
    const { intents, advance } = setup();
    intents.remember("host-a", "screen-2");
    advance(999);
    expect(intents.read("host-a")).toMatchObject({ serverId: "host-a", screenId: "screen-2" });
    expect(intents.remainingMs("host-a")).toBe(1);
  });

  it("lapses exactly at the window end and forgets the entry", () => {
    const { intents, advance } = setup();
    intents.remember("host-a", "screen-2");
    advance(1_000);
    expect(intents.read("host-a")).toBeNull();
    expect(intents.remainingMs("host-a")).toBe(0);
  });

  it("keeps computers apart and replaces an older screen on the same computer", () => {
    const { intents } = setup();
    intents.remember("host-a", "one");
    intents.remember("host-b", "two");
    intents.remember("host-a", "three");
    expect(intents.read("host-a")?.screenId).toBe("three");
    expect(intents.read("host-b")?.screenId).toBe("two");
  });

  it("ignores empty or oversized ids", () => {
    const { intents } = setup();
    intents.remember("", "a");
    intents.remember("host", " ");
    intents.remember("host", "x".repeat(201));
    expect(intents.read("host")).toBeNull();
  });

  it("is bounded and drops the oldest computer first", () => {
    const { intents } = setup(60_000);
    for (let index = 0; index <= MAX_RESUME_INTENTS; index += 1)
      intents.remember(`host-${index}`, "s");
    expect(intents.read("host-0")).toBeNull();
    expect(intents.read(`host-${MAX_RESUME_INTENTS}`)).not.toBeNull();
  });

  it("tells subscribers about remember and forget, and stops after unsubscribe", () => {
    const { intents } = setup();
    const listener = vi.fn();
    const off = intents.subscribe(listener);
    intents.remember("host-a", "s");
    intents.forget("host-a");
    intents.forget("host-a");
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    intents.remember("host-a", "s");
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
