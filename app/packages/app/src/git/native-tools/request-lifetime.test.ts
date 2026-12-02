import { describe, expect, it } from "vitest";
import { createGitRequestLifetime } from "./request-lifetime";

describe("repository request delivery", () => {
  it("rejects hidden delivery and requires a fresh read after resume", () => {
    const lifetime = createGitRequestLifetime();
    expect(lifetime.begin().current()).toBe(false);
    lifetime.activate();
    const first = lifetime.begin();
    expect(first.current()).toBe(true);
    lifetime.pause();
    expect(first.current()).toBe(false);
    lifetime.activate();
    expect(first.current()).toBe(false);
    expect(lifetime.begin().current()).toBe(true);
  });
  it("accepts only the latest read and never another scoped owner's response", () => {
    const firstScope = createGitRequestLifetime();
    const nextScope = createGitRequestLifetime();
    firstScope.activate();
    const old = firstScope.begin();
    const newest = firstScope.begin();
    expect(old.current()).toBe(false);
    expect(newest.current()).toBe(true);
    firstScope.dispose();
    nextScope.activate();
    expect(newest.current()).toBe(false);
    expect(nextScope.begin().current()).toBe(true);
    firstScope.activate();
    expect(firstScope.begin().current()).toBe(false);
  });
});
