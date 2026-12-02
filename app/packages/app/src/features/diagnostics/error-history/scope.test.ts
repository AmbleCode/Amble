import { describe, expect, test } from "vitest";
import { filterAuthorizedEntries, isEmptyScope, scopeAllowsEntry } from "./scope";
import type { DeviceErrorEntry } from "./types";

function entry(overrides: Partial<DeviceErrorEntry>): DeviceErrorEntry {
  return {
    id: "e1",
    at: "2026-06-01T00:00:00.000Z",
    deviceKind: "host",
    deviceId: "host:a",
    deviceLabel: "Computer A",
    code: "PREVIEW_LAUNCH_FAILED",
    severity: "error",
    projectId: null,
    sessionId: null,
    workspaceId: null,
    transport: "unknown",
    resolutionState: "open",
    userMessage: "Unable to open the app.",
    context: {},
    ...overrides,
  };
}

describe("error history authorized scope", () => {
  test("passes everything through when no scope is supplied", () => {
    const entries = [entry({}), entry({ id: "e2", projectId: "p9" })];
    expect(filterAuthorizedEntries(entries, null)).toHaveLength(2);
  });

  test("keeps entries whose project or session is authorized", () => {
    const entries = [
      entry({ id: "project", projectId: "p1" }),
      entry({ id: "session", sessionId: "s1" }),
      entry({ id: "other", projectId: "p2", sessionId: "s2" }),
    ];
    const filtered = filterAuthorizedEntries(entries, { projectIds: ["p1"], sessionIds: ["s1"] });
    expect(filtered.map((value) => value.id)).toEqual(["project", "session"]);
  });

  test("fails closed for entries with no project or session", () => {
    const entries = [entry({ id: "unscoped" })];
    expect(filterAuthorizedEntries(entries, { projectIds: ["p1"], sessionIds: [] })).toHaveLength(
      0,
    );
  });

  test("detects an empty scope", () => {
    expect(isEmptyScope({ projectIds: [], sessionIds: [] })).toBe(true);
    expect(isEmptyScope({ projectIds: ["p1"], sessionIds: [] })).toBe(false);
    expect(
      scopeAllowsEntry(entry({ projectId: "p1" }), { projectIds: ["p1"], sessionIds: [] }),
    ).toBe(true);
  });
});
