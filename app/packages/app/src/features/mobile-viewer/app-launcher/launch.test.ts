import { expect, test, vi } from "vitest";
import { WorkspaceScriptPayloadSchema } from "@getpaseo/protocol/messages";
import { createAppLauncher } from "./launch";
import { filterPreparedWorkspacePlacements, selectLaunchService } from "./catalog";
import type { PreviewClient } from "@/features/app-development/app-preview";
const service = (scriptName = "preview") =>
  WorkspaceScriptPayloadSchema.parse({
    scriptName,
    port: 5173,
    hostname: "localhost",
    lifecycle: "running",
    health: "healthy",
  });
const client = {} as PreviewClient;
const input = () => ({
  client,
  serverId: "host",
  workspaceId: "app",
  scriptName: "preview",
  onStatus: vi.fn(),
  open: vi.fn().mockResolvedValue(undefined),
});

test("shows one tile per project, prefers its primary checkout and preserves same-name apps", () => {
  const task = {
    workspaceKey: "task",
    serverId: "host",
    workspaceId: "task",
    projectViewKey: "harbor",
    projectName: "harbor-kitchen",
    projectKind: "directory" as const,
    workspaceKind: "worktree" as const,
    name: "Run tests",
  };
  const primary = {
    ...task,
    workspaceKey: "main",
    workspaceId: "main",
    workspaceKind: "local_checkout" as const,
  };
  const otherApp = {
    ...primary,
    workspaceKey: "other",
    workspaceId: "other",
    projectViewKey: "other-project",
  };
  expect(
    filterPreparedWorkspacePlacements([task, primary, otherApp], () => ({ scripts: [service()] })),
  ).toEqual([primary, otherApp]);
  expect(
    filterPreparedWorkspacePlacements([primary, task], (_, id) => ({
      scripts: id === "main" ? [] : [service()],
    })),
  ).toEqual([task]);
});
test("selects saved preview and refuses ambiguous services", () => {
  expect(selectLaunchService([service("api"), service()])?.scriptName).toBe("preview");
  expect(selectLaunchService([service("one"), service("two")])).toBeUndefined();
  expect(selectLaunchService([])).toBeUndefined();
});

test("selects an auto-port preview before the host starts its service", () => {
  const preview = { ...service(), lifecycle: "stopped" as const, port: null };
  expect(selectLaunchService([service("api"), preview])).toEqual(preview);
  expect(selectLaunchService([{ ...preview, type: "script" as const }])).toBeUndefined();
});

test("lists only workspace placements with a prepared app service", () => {
  const ready = {
    workspaceKey: "ready",
    serverId: "host",
    workspaceId: "ready",
    projectViewKey: "ready-project",
    projectName: "Ready",
    projectKind: "directory" as const,
    workspaceKind: "local_checkout" as const,
    name: "ready",
  };
  const missing = { ...ready, workspaceKey: "missing", workspaceId: "missing" };
  const unprepared = { ...ready, workspaceKey: "unprepared", workspaceId: "unprepared" };
  const workspaces = new Map([
    ["ready", { scripts: [service()] }],
    ["unprepared", { scripts: [] }],
  ]);
  expect(
    filterPreparedWorkspacePlacements(
      [ready, missing, unprepared],
      (_serverId, workspaceId) => workspaces.get(workspaceId) ?? null,
    ),
  ).toEqual([ready]);
});
test("opens exact healthy target and coalesces repeated taps", async () => {
  const start = vi.fn().mockResolvedValue(service());
  const launcher = createAppLauncher({ start });
  const request = input();
  const first = launcher.launch(request);
  expect(launcher.launch(request)).toBe(first);
  expect(await first).toEqual({ status: "opened" });
  expect(start).toHaveBeenCalledTimes(1);
  expect(request.open).toHaveBeenCalledWith(
    { serverId: "host", workspaceId: "app", scriptName: "preview" },
    expect.any(Function),
  );
});
test("cancel suppresses a pending open", async () => {
  let resolve!: (value: ReturnType<typeof service>) => void;
  const launcher = createAppLauncher({
    start: () =>
      new Promise((done) => {
        resolve = done;
      }),
  });
  const request = input();
  const result = launcher.launch(request);
  await Promise.resolve();
  launcher.cancel();
  resolve(service());
  expect(await result).toEqual({ status: "cancelled" });
  expect(request.open).not.toHaveBeenCalled();
});

test("keeps loading until startup confirms health and never opens an unhealthy app", async () => {
  let finish!: (value: ReturnType<typeof service>) => void;
  const launcher = createAppLauncher({
    start: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const request = input();
  const pending = launcher.launch(request);
  await Promise.resolve();
  expect(request.onStatus).toHaveBeenCalledWith(expect.objectContaining({ phase: "starting" }));
  expect(request.open).not.toHaveBeenCalled();
  finish({ ...service(), health: "unhealthy" });
  expect(await pending).toEqual(expect.objectContaining({ status: "error" }));
  expect(request.open).not.toHaveBeenCalled();
});
test("failure is sanitized and retry works", async () => {
  const start = vi
    .fn()
    .mockRejectedValueOnce(new Error("secret/path"))
    .mockResolvedValue(service());
  const launcher = createAppLauncher({ start });
  const request = input();
  expect(await launcher.launch(request)).toEqual({
    status: "error",
    message: expect.stringContaining("PREVIEW_LAUNCH_FAILED"),
  });
  expect(request.open).not.toHaveBeenCalled();
  expect(await launcher.launch(request)).toEqual({ status: "opened" });
});

test("keeps a preview permission error actionable", async () => {
  const launcher = createAppLauncher({
    start: vi.fn().mockResolvedValue(service()),
  });
  const request = input();
  request.open.mockRejectedValueOnce(new Error("native bridge: PREVIEW_CLIENT_UNAVAILABLE"));
  const result = await launcher.launch(request);
  expect(result).toEqual({
    status: "error",
    message: expect.stringContaining("Devices & Access"),
  });
});

test("explains a denied remote preview lease without hiding its cause", async () => {
  const launcher = createAppLauncher({ start: vi.fn().mockResolvedValue(service()) });
  const request = input();
  request.open.mockRejectedValueOnce(new Error("PREVIEW_PAID_REQUIRED"));
  expect(await launcher.launch(request)).toEqual({
    status: "error",
    message:
      "PREVIEW_PAID_REQUIRED: Remote viewing is unavailable. Check the host connection and sign-in. Remote viewing off the local network is available on Amble Premium and above; the local network still works.",
  });
});

test("explains the iOS update required for the native viewer boundary", async () => {
  const launcher = createAppLauncher({ start: vi.fn().mockResolvedValue(service()) });
  const request = input();
  request.open.mockRejectedValueOnce(new Error("RUNTIME_PROFILE_UNSUPPORTED"));
  expect(await launcher.launch(request)).toEqual({
    status: "error",
    message:
      "RUNTIME_PROFILE_UNSUPPORTED: App previews on iPhone require iOS 18.4 or later. Update iOS to continue.",
  });
});

test("explains how to repair a host linked without preview credentials", async () => {
  const launcher = createAppLauncher({
    start: vi.fn(async () => service()),
  });
  const request = input();
  request.open.mockRejectedValueOnce(new Error("secure store: OWNER_REPAIR_REQUIRED"));
  const result = await launcher.launch(request);
  expect(result).toEqual({
    status: "error",
    message: expect.stringContaining("add this phone again"),
  });
});
