import { describe, expect, it } from "vitest";
import { contextControlAvailability, type ContextControlInput } from "./model";

const ready: ContextControlInput = {
  connected: true,
  writable: true,
  status: "idle",
  archived: false,
  pendingPermission: false,
  commands: [{ name: "compact", kind: "command" }],
};

describe("context action capability evidence", () => {
  it("allows only reported native compaction", () => {
    expect(contextControlAvailability(ready)).toEqual({ compact: null });
    expect(
      contextControlAvailability({ ...ready, commands: [{ name: "/compact", kind: "command" }] })
        .compact,
    ).toBeNull();
    for (const commands of [[], [{ name: "compact", kind: "skill" }], [{ name: "compact" }]]) {
      expect(contextControlAvailability({ ...ready, commands }).compact).toBe("compactUnavailable");
    }
  });
  it.each([
    [{ writable: false }, "readOnly"],
    [{ connected: false }, "offline"],
    [{ archived: true }, "inactive"],
    [{ status: "closed" }, "inactive"],
    [{ status: undefined }, "inactive"],
  ] as const)("blocks compaction for %j", (change, reason) => {
    expect(contextControlAvailability({ ...ready, ...change })).toEqual({ compact: reason });
  });
  it("blocks compaction during work or approval", () => {
    for (const change of [{ status: "running" }, { pendingPermission: true }]) {
      expect(contextControlAvailability({ ...ready, ...change })).toEqual({ compact: "busy" });
    }
  });
});
