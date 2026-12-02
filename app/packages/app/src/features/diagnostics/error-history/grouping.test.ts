import { expect, it } from "vitest";
import { groupRepeatedIssues, representativeIssueEntry } from "./grouping";
import type { DeviceErrorEntry } from "./types";

function entry(overrides: Partial<DeviceErrorEntry> = {}): DeviceErrorEntry {
  return {
    id: "first",
    at: "2026-10-02T00:00:00.000Z",
    code: "PREVIEW_START_FAILED",
    deviceKind: "host",
    deviceId: "host:one",
    deviceLabel: "Computer",
    projectId: "project",
    workspaceId: "workspace",
    sessionId: "session",
    severity: "error",
    resolutionState: "open",
    transport: "direct",
    userMessage: "The app could not start.",
    context: {},
    ...overrides,
  };
}

it("groups recurring codes across session, context, transport and status changes", () => {
  const original = entry({ resolutionState: "superseded" });
  const latest = entry({
    id: "latest",
    sessionId: "new",
    transport: "relay",
    context: { attempt: "2" },
  });
  const groups = groupRepeatedIssues([original, latest]);
  expect(groups).toHaveLength(1);
  expect(groups[0].entries).toEqual([latest, original]);
  expect(groupRepeatedIssues([latest])[0].key).toBe(groups[0].key);
});

it("keeps different error codes, devices, projects and workspaces separate", () => {
  expect(
    groupRepeatedIssues([
      entry(),
      entry({ code: "PREVIEW_ACCESS_REVOKED" }),
      entry({ deviceId: "host:two" }),
      entry({ deviceKind: "viewer" }),
      entry({ projectId: "other" }),
      entry({ workspaceId: "other" }),
    ]),
  ).toHaveLength(6);
});

it("uses the latest unresolved occurrence even if a later occurrence was resolved", () => {
  const open = entry();
  const resolved = entry({
    id: "resolved",
    resolutionState: "resolved",
    at: "2026-10-02T01:00:00.000Z",
  });
  const [group] = groupRepeatedIssues([open, resolved]);
  expect(group.entries).toEqual([resolved, open]);
  expect(representativeIssueEntry(group.entries)).toBe(open);
  expect(representativeIssueEntry([resolved])).toBe(resolved);
});
