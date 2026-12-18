import { describe, expect, it } from "vitest";
import {
  basicComputerPolicy,
  classifyHost,
  basicRefusesTarget,
  isMetadataHost,
} from "./basic-policy.js";
import { evaluateComputerAction, wideningComputerPolicy } from "./evaluator.js";
import { changeComputerPolicy } from "./change.js";
import type { ComputerPolicy } from "./evaluator.js";

const basic = basicComputerPolicy([6767, 7000]);
const decide = (kind: "navigate" | "interact" | "command" | "upload" | "file", url?: string) =>
  evaluateComputerAction(basic, { kind, ...(url ? { url } : {}) });

describe("classifyHost", () => {
  it.each([
    ["example.com", "public"],
    ["8.8.8.8", "public"],
    ["172.32.0.1", "public"],
    ["[2606:4700::1111]", "public"],
    ["localhost", "loopback"],
    ["app.localhost", "loopback"],
    ["127.0.0.1", "loopback"],
    ["[::1]", "loopback"],
    ["10.0.0.1", "private"],
    ["172.16.5.5", "private"],
    ["192.168.0.1", "private"],
    ["169.254.169.254", "private"],
    ["100.64.0.1", "private"],
    ["0.0.0.0", "private"],
    ["[fd12::1]", "private"],
    ["[fe80::1]", "private"],
    ["[::]", "private"],
    ["[::ffff:a00:1]", "private"],
    ["[::ffff:7f00:1]", "loopback"],
    ["[64:ff9b::a00:1]", "private"],
    ["[64:ff9b:1::a9fe:a9fe]", "private"],
    ["printer.local", "private"],
    ["db.internal", "private"],
    ["nas", "private"],
  ])("%s is %s", (host, expected) => {
    expect(classifyHost(host)).toBe(expected);
  });
});

describe("BASIC policy", () => {
  it("keeps the public web and unprotected loopback ports open", () => {
    expect(decide("navigate", "https://example.com/").effect).toBe("allow");
    expect(decide("interact", "http://localhost:3000/").effect).toBe("allow");
  });
  it("refuses other computers and the daemon's own ports", () => {
    expect(decide("navigate", "http://192.168.1.2/").effect).toBe("deny");
    expect(decide("interact", "http://localhost:6767/").effect).toBe("deny");
    expect(decide("navigate", "http://127.0.0.1:7000/").effect).toBe("deny");
    expect(basicRefusesTarget("localhost", "6767", [6767])).toBe(true);
  });
  it("reports the refusal as a default decision so the owner may allow it", () => {
    expect(decide("navigate", "http://nas/")).toMatchObject({ reason: "default", ruleIndex: null });
  });
  it("refuses hostless commands and uploads, and leaves files to their own scoping", () => {
    expect(decide("command").effect).toBe("deny");
    expect(decide("upload").effect).toBe("deny");
    expect(decide("file").effect).toBe("allow");
  });
  it("is never produced by parsing, so it cannot be stored", () => {
    expect(basic.revision).toBe(0);
  });
});

describe("first policy over BASIC", () => {
  const saved = (extra: Partial<ComputerPolicy>): ComputerPolicy => ({
    revision: 0,
    rules: [],
    ...extra,
  });
  it("is not loosening when it keeps everything BASIC refuses", () => {
    expect(wideningComputerPolicy(null, saved({ defaultEffect: "deny" }))).toBe(false);
  });
  it("is loosening when it would open another computer", () => {
    expect(wideningComputerPolicy(null, saved({}))).toBe(true);
  });
  it("opening more goes through the existing owner approval, never a direct save", async () => {
    const prepared: unknown[] = [];
    const written: unknown[] = [];
    const result = await changeComputerPolicy(
      {
        read: async () => null,
        write: async (_id, policy) => {
          written.push(policy);
          return { ...policy, revision: 1 };
        },
        prepare: async (record) => {
          prepared.push(record);
          return { id: "approval", expiresAt: 5 };
        },
      },
      { agentId: "a", expectedRevision: 0, policy: { rules: [] }, preparedBy: "a", summary: "s" },
    );
    expect(result).toMatchObject({ status: "awaiting_owner_approval", approvalId: "approval" });
    expect(written).toEqual([]);
    expect(prepared).toHaveLength(1);
  });
});

it.each(["168.63.129.16", "[::ffff:a83f:8110]", "[64:ff9b:1::a9fe:a9fe]"])(
  "treats %s as a metadata host",
  (host) => {
    expect(isMetadataHost(host)).toBe(true);
  },
);
