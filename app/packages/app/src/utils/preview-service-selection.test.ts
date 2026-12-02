import { describe, expect, it } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { selectPreviewService } from "./preview-service-selection";

function service(scriptName: string): WorkspaceScriptPayload {
  return {
    scriptName,
    type: "service",
    lifecycle: "stopped",
    health: null,
    hostname: "localhost",
    port: 5173,
    proxyUrl: null,
    exitCode: null,
    terminalId: null,
  } as WorkspaceScriptPayload;
}

function command(scriptName: string): WorkspaceScriptPayload {
  return { ...service(scriptName), type: "script" } as WorkspaceScriptPayload;
}

describe("selectPreviewService", () => {
  it("keeps the conventional order when no default is saved", () => {
    expect(selectPreviewService([service("web"), service("preview")])?.scriptName).toBe("preview");
    expect(selectPreviewService([service("web"), service("mobile")])?.scriptName).toBe("mobile");
    expect(selectPreviewService([service("web")])?.scriptName).toBe("web");
  });

  it("uses the saved default whenever the workspace still has that service", () => {
    const scripts = [service("preview"), service("web"), service("mobile")];
    expect(selectPreviewService(scripts, "web")?.scriptName).toBe("web");
    expect(selectPreviewService(scripts, "mobile")?.scriptName).toBe("mobile");
  });

  it("still resolves a single unnamed service", () => {
    expect(selectPreviewService([service("kitchen")], "web")?.scriptName).toBe("kitchen");
  });

  it("falls back when the saved default is no longer a service in this project", () => {
    expect(selectPreviewService([service("preview")], "mobile")?.scriptName).toBe("preview");
    expect(selectPreviewService([], "mobile")).toBeUndefined();
    // A non-service script of the same name is not an app service to start.
    expect(
      selectPreviewService([service("preview"), command("mobile")], "mobile")?.scriptName,
    ).toBe("preview");
  });

  it("leaves an ambiguous workspace unresolved so the picker asks", () => {
    expect(
      selectPreviewService([service("kitchen"), service("admin")], "kitchen")?.scriptName,
    ).toBe("kitchen");
    expect(selectPreviewService([service("kitchen"), service("admin")])).toBeUndefined();
  });
});
