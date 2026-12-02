import { describe, expect, it } from "vitest";
import {
  DangerousCommandPolicySnapshotSchema,
  type DangerousCommandPolicySnapshot,
} from "./dangerous-commands.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

const snapshot: DangerousCommandPolicySnapshot = {
  effectiveMode: "floor",
  savedMode: "off",
  allowRules: ["shutdown"],
  fileState: "ok",
  environmentOverride: null,
};

describe("dangerous-command policy wire contract", () => {
  it("accepts the read and write requests as sent, and nothing extra", () => {
    expect(
      SessionInboundMessageSchema.parse({
        type: "dangerous.commands.get_policy.request",
        requestId: "read",
      }),
    ).toEqual({ type: "dangerous.commands.get_policy.request", requestId: "read" });
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "dangerous.commands.set_policy.request",
        requestId: "write",
        mode: "off",
      }).success,
    ).toBe(true);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "dangerous.commands.set_policy.request",
        requestId: "write",
        mode: "off",
        allowRules: [],
      }).success,
    ).toBe(false);
  });

  it("refuses a mode outside the two documented values", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "dangerous.commands.set_policy.request",
        requestId: "write",
        mode: "warn",
      }).success,
    ).toBe(false);
  });

  it("reports what runs now separately from the saved mode", () => {
    expect(
      SessionOutboundMessageSchema.parse({
        type: "dangerous.commands.get_policy.response",
        payload: { requestId: "read", policy: snapshot },
      }),
    ).toMatchObject({ payload: { policy: snapshot } });
    expect(
      DangerousCommandPolicySnapshotSchema.safeParse({ ...snapshot, savedMode: null }).success,
    ).toBe(true);
    expect(
      DangerousCommandPolicySnapshotSchema.safeParse({
        ...snapshot,
        environmentOverride: "off",
      }).success,
    ).toBe(true);
  });

  it("rejects a fabricated file state or an unknown key", () => {
    expect(
      DangerousCommandPolicySnapshotSchema.safeParse({ ...snapshot, fileState: "partial" }).success,
    ).toBe(false);
    expect(
      DangerousCommandPolicySnapshotSchema.safeParse({ ...snapshot, path: "/home/x" }).success,
    ).toBe(false);
  });
});
