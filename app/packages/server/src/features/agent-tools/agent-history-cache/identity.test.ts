import { describe, expect, it } from "vitest";
import { resolveAgentHistoryCacheIdentity } from "./index.js";

const record = {
  provider: "codex",
  cwd: "/project",
  workspaceId: "workspace",
  persistence: {
    provider: "codex",
    sessionId: "session",
    nativeHandle: { b: 2, a: 1 },
    metadata: { codexHome: "/home/account", token: "secret", nested: { b: 2, a: 1 } },
  },
};
describe("persisted record identity", () => {
  it("canonicalizes object handles/config and retains scope without raw persistence", () => {
    const identity = resolveAgentHistoryCacheIdentity(record, "project");
    expect(identity).not.toBeNull();
    expect(JSON.stringify(identity)).not.toContain("secret");
    expect(JSON.stringify(identity)).not.toContain("/home/account");
    expect(
      resolveAgentHistoryCacheIdentity(
        {
          ...record,
          persistence: {
            ...record.persistence,
            nativeHandle: { a: 1, b: 2 },
            metadata: { nested: { a: 1, b: 2 }, token: "secret", codexHome: "/home/account" },
          },
        },
        "project",
      ),
    ).toEqual(identity);
  });
  it.each(["codexHome", "claudeConfigDir", "configDir", "account", "token"])(
    "invalidates on %s config changes",
    (field) => {
      expect(
        resolveAgentHistoryCacheIdentity(
          {
            ...record,
            persistence: {
              ...record.persistence,
              metadata: { ...record.persistence.metadata, [field]: "changed" },
            },
          },
          "project",
        ),
      ).not.toEqual(resolveAgentHistoryCacheIdentity(record, "project"));
    },
  );
  it("falls back to session ID without a native handle and denies missing/unsafe persistence", () => {
    expect(
      resolveAgentHistoryCacheIdentity(
        { ...record, persistence: { provider: "codex", sessionId: "session" } },
        null,
      ),
    ).not.toBeNull();
    expect(resolveAgentHistoryCacheIdentity({ ...record, persistence: null }, null)).toBeNull();
    expect(
      resolveAgentHistoryCacheIdentity(
        { ...record, persistence: { ...record.persistence, sessionId: "" } },
        null,
      ),
    ).toBeNull();
    expect(
      resolveAgentHistoryCacheIdentity(
        { ...record, persistence: { ...record.persistence, nativeHandle: () => "unsafe" } },
        null,
      ),
    ).toBeNull();
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(
      resolveAgentHistoryCacheIdentity(
        { ...record, persistence: { ...record.persistence, nativeHandle: circular } },
        null,
      ),
    ).toBeNull();
  });
});
