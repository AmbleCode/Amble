import { describe, expect, test } from "vitest";
import { authorizedScopeFromConnections, deriveAuthorizedScope } from "./authorization";
import { filterAuthorizedEntries } from "./scope";
import type { DeviceErrorEntry } from "./types";

function entry(overrides: Partial<DeviceErrorEntry>): DeviceErrorEntry {
  return {
    id: "e1",
    at: "2026-06-01T00:00:00.000Z",
    deviceKind: "app",
    deviceId: "client:a",
    deviceLabel: "Phone",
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

describe("error history authorized scope derivation", () => {
  test("normalizes, trims and de-duplicates existing ids", () => {
    const scope = deriveAuthorizedScope({
      projectIds: [" p1 ", "p1", "", null, undefined, "p2"],
      sessionIds: ["s1", "s1", "  "],
    });
    expect(scope.projectIds).toEqual(["p1", "p2"]);
    expect(scope.sessionIds).toEqual(["s1"]);
  });

  test("fails closed when authorization is absent", () => {
    expect(deriveAuthorizedScope(null)).toEqual({ projectIds: [], sessionIds: [] });
    expect(deriveAuthorizedScope(undefined)).toEqual({ projectIds: [], sessionIds: [] });
  });

  test("derives the scope from admitted paired-client connections", () => {
    const scope = authorizedScopeFromConnections([
      { connectionId: "conn-a", projectId: "p1" },
      { connectionId: "conn-b" },
      { connectionId: "conn-b" },
      { connectionId: "conn-c", sessionId: "s3" },
    ]);
    expect(scope.projectIds).toEqual(["p1"]);
    expect(scope.sessionIds).toEqual(["conn-a", "conn-b", "s3"]);
  });

  test("shows an entry whose project or session is authorized and hides the rest", () => {
    const entries = [
      entry({ id: "project", projectId: "p1" }),
      entry({ id: "session", sessionId: "conn-b" }),
      entry({ id: "unscoped" }),
      entry({ id: "other", projectId: "p9", sessionId: "conn-z" }),
    ];
    const scope = authorizedScopeFromConnections([
      { connectionId: "conn-a", projectId: "p1" },
      { connectionId: "conn-b" },
    ]);
    expect(filterAuthorizedEntries(entries, scope).map((value) => value.id)).toEqual([
      "project",
      "session",
    ]);
  });

  test("keeps nothing when no connection is admitted", () => {
    const entries = [entry({ id: "project", projectId: "p1" }), entry({ id: "session" })];
    const scope = authorizedScopeFromConnections([]);
    expect(filterAuthorizedEntries(entries, scope)).toHaveLength(0);
  });
});
