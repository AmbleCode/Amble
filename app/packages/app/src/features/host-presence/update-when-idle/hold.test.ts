import { describe, expect, it } from "vitest";
import { mustHoldUpdate } from "./hold-rules";

const base = { localHostKnown: true, localServerId: "local", setting: true, busyAgents: 0 };

describe("desktop update hold", () => {
  it("holds only while a local agent works and the setting is on", () => {
    expect(mustHoldUpdate(base)).toBe(false);
    expect(mustHoldUpdate({ ...base, busyAgents: 2 })).toBe(true);
    expect(mustHoldUpdate({ ...base, busyAgents: 2, setting: false })).toBe(false);
    expect(mustHoldUpdate({ ...base, localServerId: null, setting: null })).toBe(false);
  });

  it("holds while the host, its settings or its agents are unknown", () => {
    expect(mustHoldUpdate({ ...base, localHostKnown: false })).toBe(true);
    expect(mustHoldUpdate({ ...base, setting: null })).toBe(true);
    expect(mustHoldUpdate({ ...base, busyAgents: null })).toBe(true);
  });
});
