import { afterEach, expect, test, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { startProjectPreview, type PreviewClient } from "../../app-development/app-preview/startup";
import { listProjectPreviewOptions } from "./project-preview-options";

function service(scriptName: string, port: number | null = 5173): WorkspaceScriptPayload {
  return {
    scriptName,
    port,
    type: "service",
    hostname: "localhost",
    lifecycle: "stopped",
    health: null,
    proxyUrl: null,
    exitCode: null,
    terminalId: null,
  };
}

afterEach(() => vi.useRealTimers());

test("keeps endpoint order and excludes plain commands and addressless running services", () => {
  const web = service("web");
  const docs = service("docs", null);
  docs.localProxyUrl = "http://docs--project.localhost:6767";
  const noEndpoint = { ...service("worker", null), lifecycle: "running" as const };
  const terminal = { ...service("terminal"), type: "script" as const };
  expect(listProjectPreviewOptions([web, noEndpoint, terminal, docs])).toEqual([web, docs]);
});

test("missing and non-web endpoints do not turn a background service into a preview", () => {
  const invalid = service("worker", null);
  invalid.proxyUrl = "file:///tmp/output";
  invalid.localProxyUrl = "not a URL";
  expect(listProjectPreviewOptions([invalid])).toEqual([]);
});

test("a stopped auto-port service remains selectable through its advertised preview route", () => {
  const automatic = service("app", null);
  automatic.publicProxyUrl = "https://app.example.test";
  expect(listProjectPreviewOptions([automatic])).toEqual([automatic]);
});

// Exact service shape asserted by server/script-status-projection.auto-port.test.ts
// with daemonPort=null, serviceProxyPublicBaseUrl=null and no configured port.
function noTcpAutoPortProjection(): WorkspaceScriptPayload {
  return {
    scriptName: "preview",
    type: "service",
    hostname: "preview--auto-port.localhost",
    port: null,
    localProxyUrl: null,
    publicProxyUrl: null,
    proxyUrl: null,
    lifecycle: "stopped",
    health: null,
    exitCode: null,
    terminalId: null,
  };
}

test("offers stopped auto-port previews without admitting plain background commands", () => {
  const preview = noTcpAutoPortProjection();
  const background = { ...preview, scriptName: "background", type: "script" as const };
  expect(listProjectPreviewOptions([background, preview])).toEqual([preview]);
  // Optional URL fields may be absent on older peers; transport metadata is not
  // a separate declaration that a stopped service is terminal-only.
  const olderPeer = service("preview", null);
  expect(listProjectPreviewOptions([olderPeer])).toEqual([olderPeer]);
});

test("starts a selected auto-port preview and waits for the host-assigned port", async () => {
  vi.useFakeTimers();
  const preview = noTcpAutoPortProjection();
  const warming = { ...preview, lifecycle: "running" as const, health: "healthy" as const };
  const ready = { ...warming, port: 49152 };
  const host: PreviewClient = {
    readProjectPreviewPlan: vi.fn(),
    writeProjectConfig: vi.fn(),
    listWorkspaceScripts: vi
      .fn()
      .mockResolvedValueOnce({
        requestId: "list",
        workspaceId: "auto-port",
        scripts: [preview],
        error: null,
      })
      .mockResolvedValueOnce({
        requestId: "list",
        workspaceId: "auto-port",
        scripts: [warming],
        error: null,
      })
      .mockResolvedValue({
        requestId: "list",
        workspaceId: "auto-port",
        scripts: [ready],
        error: null,
      }),
    startWorkspaceScript: vi.fn().mockResolvedValue({
      requestId: "start",
      workspaceId: "auto-port",
      scriptName: "preview",
      error: null,
    }),
  };
  const selected = listProjectPreviewOptions([preview])[0];
  expect(selected).toBe(preview);
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
  let completed = false;
  const startup = startProjectPreview({
    client: host,
    workspaceId: "auto-port",
    scriptName: selected!.scriptName,
    isActive: () => true,
    onStatus: vi.fn(),
  }).then((result) => {
    completed = true;
    return result;
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(host.startWorkspaceScript).toHaveBeenCalledExactlyOnceWith("auto-port", "preview");
  expect(completed).toBe(false);
  await vi.advanceTimersByTimeAsync(750);
  expect(await startup).toEqual(ready);
});
