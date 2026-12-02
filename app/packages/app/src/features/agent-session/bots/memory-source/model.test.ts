import { describe, expect, it } from "vitest";
import type { SongConnectionCatalog } from "@getpaseo/protocol/song-connections";
import {
  captureOperation,
  eligibleOperations,
  expiryFrom,
  parseArguments,
  saveFailure,
  statusKey,
} from "./model";

function tool(name: string, readOnlyHint: boolean, enabled: boolean, requiresApproval: boolean) {
  return { name, title: "", description: "", readOnlyHint, enabled, requiresApproval };
}

const catalog: SongConnectionCatalog = {
  serverName: "mail",
  revision: 3,
  configRevision: "a".repeat(64),
  enabled: true,
  partial: false,
  observedAt: 1,
  tools: [
    tool("list_messages", true, true, false),
    tool("send_message", false, true, false),
    tool("list_events", true, true, true),
    tool("list_drafts", true, false, false),
  ],
  resources: [
    { uri: "mail://inbox", name: "Inbox", enabled: true },
    { uri: "mail://trash", name: "Trash", enabled: false },
  ],
};

describe("what app memory may offer", () => {
  it("offers enabled resources and read-only tools with Ask first off", () => {
    expect(eligibleOperations(catalog).map((row) => row.id)).toEqual([
      "resource:mail://inbox",
      "tool:list_messages",
    ]);
  });

  it("offers nothing without an app or when the app is off", () => {
    expect(eligibleOperations(null)).toEqual([]);
    expect(eligibleOperations({ ...catalog, enabled: false })).toEqual([]);
  });

  it("takes tool settings only as a JSON object", () => {
    expect(parseArguments("")).toEqual({});
    expect(parseArguments('{"mailbox":"inbox"}')).toEqual({ mailbox: "inbox" });
    for (const bad of ["[1]", "7", "null", "{", `{"a":"${"x".repeat(17000)}"}`])
      expect(parseArguments(bad), bad.slice(0, 20)).toBeNull();
    const choice = eligibleOperations(catalog)[1]!;
    expect(captureOperation(choice, "nope")).toBeNull();
    expect(captureOperation(choice, "{}")).toEqual({
      kind: "tool",
      name: "list_messages",
      arguments: {},
    });
  });

  it("never needs settings for a resource", () => {
    expect(captureOperation(eligibleOperations(catalog)[0]!, "nope")).toEqual({
      kind: "resource",
      uri: "mail://inbox",
    });
  });

  it("names every status and save failure", () => {
    expect(
      (["ok", "waiting", "failed", "needs_review", "memory_off"] as const).map((status) =>
        statusKey({ status }),
      ),
    ).toEqual([
      "statusOk",
      "statusWaiting",
      "statusFailed",
      "statusNeedsReview",
      "statusMemoryOff",
    ]);
    expect(saveFailure(new Error("SONG_MEMORY_SOURCE_NOT_ELIGIBLE"))).toBe("notEligible");
    expect(saveFailure(new Error("SONG_MEMORY_SOURCE_LIMIT"))).toBe("limit");
    expect(saveFailure(new Error("timeout"))).toBe("saveFailed");
    expect(expiryFrom(1000, 30)).toBe(1000 + 30 * 86_400_000);
  });
});
