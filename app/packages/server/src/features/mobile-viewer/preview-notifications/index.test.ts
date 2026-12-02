import { describe, expect, it } from "vitest";
import {
  createPreviewNotificationDispatcher,
  detectPreviewNotificationEvents,
  type PreviewScriptPayloadInput,
  type PreviewScriptSnapshot,
} from "./index.js";

const WORKSPACE_ID = "workspace-1";

function service(
  overrides: Partial<PreviewScriptPayloadInput> & Pick<PreviewScriptPayloadInput, "scriptName">,
): PreviewScriptPayloadInput {
  return {
    type: "service",
    lifecycle: "running",
    health: "healthy",
    exitCode: null,
    port: 5173,
    ...overrides,
  };
}

function snapshot(overrides: Partial<PreviewScriptSnapshot> = {}): PreviewScriptSnapshot {
  return {
    lifecycle: "running",
    health: "healthy",
    exitCode: null,
    port: 5173,
    ...overrides,
  };
}

describe("detectPreviewNotificationEvents", () => {
  it("records the first observation without notifying", () => {
    const result = detectPreviewNotificationEvents({
      previous: new Map(),
      workspaceId: WORKSPACE_ID,
      scripts: [service({ scriptName: "preview" })],
    });

    expect(result.events).toEqual([]);
    expect(result.snapshot.get("preview")).toEqual(snapshot());
  });

  it("emits ready when a service becomes running and healthy", () => {
    const previous = new Map([
      ["preview", snapshot({ lifecycle: "stopped", health: null, port: null })],
    ]);

    const result = detectPreviewNotificationEvents({
      previous,
      workspaceId: WORKSPACE_ID,
      scripts: [service({ scriptName: "preview" })],
    });

    expect(result.events).toEqual([
      {
        workspaceId: WORKSPACE_ID,
        scriptName: "preview",
        state: "ready",
        port: 5173,
        exitCode: null,
      },
    ]);
  });

  it("prefers the default preview script when several services become ready", () => {
    const previous = new Map([
      ["api", snapshot({ lifecycle: "stopped", health: null })],
      ["preview", snapshot({ lifecycle: "stopped", health: null })],
    ]);

    const result = detectPreviewNotificationEvents({
      previous,
      workspaceId: WORKSPACE_ID,
      scripts: [service({ scriptName: "api", port: 3001 }), service({ scriptName: "preview" })],
    });

    expect(result.events.map((event) => event.scriptName)).toEqual(["preview"]);
  });

  it("emits failed only for a non-zero exit after running", () => {
    const previous = new Map([["preview", snapshot()]]);

    const failed = detectPreviewNotificationEvents({
      previous,
      workspaceId: WORKSPACE_ID,
      scripts: [
        service({ scriptName: "preview", lifecycle: "stopped", health: null, exitCode: 7 }),
      ],
    });
    expect(failed.events).toEqual([
      {
        workspaceId: WORKSPACE_ID,
        scriptName: "preview",
        state: "failed",
        port: 5173,
        exitCode: 7,
      },
    ]);

    const cleanExit = detectPreviewNotificationEvents({
      previous,
      workspaceId: WORKSPACE_ID,
      scripts: [
        service({ scriptName: "preview", lifecycle: "stopped", health: null, exitCode: 0 }),
      ],
    });
    expect(cleanExit.events).toEqual([]);
  });

  it("does not repeat ready while the service stays healthy", () => {
    const previous = new Map([["preview", snapshot()]]);

    const result = detectPreviewNotificationEvents({
      previous,
      workspaceId: WORKSPACE_ID,
      scripts: [service({ scriptName: "preview" })],
    });

    expect(result.events).toEqual([]);
  });

  it("ignores plain script entries", () => {
    const result = detectPreviewNotificationEvents({
      previous: new Map([["typecheck", snapshot({ lifecycle: "stopped", health: null })]]),
      workspaceId: WORKSPACE_ID,
      scripts: [
        {
          scriptName: "typecheck",
          type: "script",
          lifecycle: "running",
          health: null,
          port: null,
        },
      ],
    });

    expect(result.events).toEqual([]);
    expect(result.snapshot.has("typecheck")).toBe(false);
  });
});

describe("createPreviewNotificationDispatcher", () => {
  it("sends one ready payload after the baseline and remembers workspace state", () => {
    const sent: unknown[] = [];
    const dispatch = createPreviewNotificationDispatcher({
      serverId: "srv-1",
      send: (payload) => {
        sent.push(payload);
      },
    });

    dispatch("workspace-1", [
      service({ scriptName: "preview", lifecycle: "stopped", health: null }),
    ]);
    expect(sent).toEqual([]);

    dispatch("workspace-1", [service({ scriptName: "preview" })]);
    expect(sent).toEqual([
      {
        title: "Preview ready",
        body: "Ready on port 5173.",
        data: {
          serverId: "srv-1",
          workspaceId: "workspace-1",
          scriptName: "preview",
          preview: "ready",
        },
      },
    ]);
  });

  it("reports send failures to the host without throwing", async () => {
    const errors: unknown[] = [];
    const dispatch = createPreviewNotificationDispatcher({
      serverId: "srv-1",
      send: () => Promise.reject(new Error("offline")),
      onError: (error) => errors.push(error),
    });

    dispatch("workspace-1", [
      service({ scriptName: "preview", lifecycle: "stopped", health: null }),
    ]);
    dispatch("workspace-1", [service({ scriptName: "preview" })]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(errors).toHaveLength(1);
  });
});
