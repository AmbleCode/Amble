import { describe, expect, it } from "vitest";
import {
  parsePreviewQuickAccessAction,
  sanitizePreviewQuickAccessPayload,
  serializePreviewQuickAccessPayload,
} from "./quick-access";

function payload(overrides: Partial<{ projects: unknown[] }> = {}) {
  return {
    projects: overrides.projects ?? [
      {
        serverId: "host-a",
        workspaceId: "ws-a",
        name: "Harbor Kitchen",
        running: true,
        current: true,
      },
    ],
  };
}

describe("quick-access payload", () => {
  it("accepts a bounded display payload", () => {
    expect(sanitizePreviewQuickAccessPayload(payload())).toEqual(payload());
  });

  it("bounds activity metadata and rejects arbitrary display text", () => {
    const activity = { serverId: "h", workspaceId: "w", state: "working" };
    expect(sanitizePreviewQuickAccessPayload({ ...payload(), activity })).toEqual({
      ...payload(),
      activity,
    });
    expect(
      sanitizePreviewQuickAccessPayload({
        ...payload(),
        activity: { ...activity, state: "secret message" },
      }),
    ).toBeNull();
    expect(
      sanitizePreviewQuickAccessPayload({
        ...payload(),
        activity: { ...activity, serverId: "x".repeat(201) },
      }),
    ).toBeNull();
    expect(
      sanitizePreviewQuickAccessPayload({
        ...payload(),
        activity: { ...activity, workspaceId: "" },
      }),
    ).toBeNull();
  });

  it("rejects more projects than the viewer may render", () => {
    const projects = Array.from({ length: 25 }, (_, index) => ({
      serverId: "host-a",
      workspaceId: `ws-${index}`,
      name: `App ${index}`,
      running: false,
      current: false,
    }));
    expect(sanitizePreviewQuickAccessPayload(payload({ projects }))).toBeNull();
  });

  it("rejects names and fields outside the contract", () => {
    expect(
      sanitizePreviewQuickAccessPayload(
        payload({
          projects: [
            {
              serverId: "h",
              workspaceId: "w",
              name: "x".repeat(81),
              running: true,
              current: false,
            },
          ],
        }),
      ),
    ).toBeNull();
    expect(
      sanitizePreviewQuickAccessPayload(payload({ projects: [{ name: "missing ids" }] })),
    ).toBe(null);
    expect(sanitizePreviewQuickAccessPayload({ projects: "not-an-array" })).toBeNull();
  });

  it("serializes only contract payloads", () => {
    expect(serializePreviewQuickAccessPayload(payload())).toBe(JSON.stringify(payload()));
    expect(serializePreviewQuickAccessPayload({ projects: [{}] })).toBeNull();
    expect(serializePreviewQuickAccessPayload({ agent: null })).toBeNull();
  });
});

describe("quick-access actions", () => {
  it("accepts the documented actions", () => {
    expect(parsePreviewQuickAccessAction("refresh", "")).toEqual({ action: "refresh" });
    expect(
      parsePreviewQuickAccessAction(
        "open-project",
        JSON.stringify({ serverId: "host-a", workspaceId: "ws-b" }),
      ),
    ).toEqual({ action: "open-project", serverId: "host-a", workspaceId: "ws-b" });
  });

  it("ignores unknown, malformed and out-of-contract actions", () => {
    expect(parsePreviewQuickAccessAction("tools", JSON.stringify({}))).toBeNull();
    expect(parsePreviewQuickAccessAction("open-project", "{")).toBeNull();
    expect(
      parsePreviewQuickAccessAction("open-project", JSON.stringify({ serverId: "host-a" })),
    ).toBeNull();
    expect(parsePreviewQuickAccessAction("refresh", JSON.stringify({}))).toBeNull();
    expect(
      parsePreviewQuickAccessAction("send-agent", JSON.stringify({ text: "fix it" })),
    ).toBeNull();
    expect(parsePreviewQuickAccessAction("stop-agent", "")).toBeNull();
  });
});
