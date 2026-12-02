import { describe, expect, it } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import {
  describeMobilePreviewLaunchError,
  PreviewServiceStoppedError,
  safePreviewScriptDetail,
} from "./launch-error";

function stopped(overrides: Partial<WorkspaceScriptPayload> = {}): PreviewServiceStoppedError {
  return new PreviewServiceStoppedError({
    scriptName: "web",
    type: "service",
    hostname: "web",
    port: 5173,
    proxyUrl: null,
    lifecycle: "stopped",
    health: null,
    exitCode: 1,
    terminalId: "terminal-1",
    ...overrides,
  });
}

describe("phone preview launch errors", () => {
  it("names the observed failed script, exit code and safe port diagnostic", () => {
    const message = describeMobilePreviewLaunchError(
      stopped({
        outputTail:
          "secret TOKEN=private\nError: listen EADDRINUSE: address already in use :::5173",
      }),
    );
    expect(message).toContain("Script “web” failed with error: Port 5173 is already in use.");
    expect(message).toContain("exit code 1; PREVIEW_START_FAILED");
    expect(message).toContain("Port 5173 is already in use.");
    expect(message).not.toContain("private");
  });

  it("describes a clean or unknown exit as stopped, without claiming the script failed", () => {
    expect(describeMobilePreviewLaunchError(stopped({ exitCode: 0 }))).toContain(
      "stopped before the preview was ready (exit code 0; PREVIEW_START_FAILED)",
    );
    expect(describeMobilePreviewLaunchError(stopped({ exitCode: null }))).not.toContain("failed");
  });

  it("does not show raw output, arbitrary secrets or unbounded script names", () => {
    const secret = "do-not-show-credential";
    expect(safePreviewScriptDetail(`TOKEN=${secret}\n${"x".repeat(5000)}`)).toBeNull();
    const message = describeMobilePreviewLaunchError(
      stopped({ scriptName: "../../../private/secret", outputTail: `API_KEY=${secret}` }),
    );
    expect(message).toContain("selected app service");
    expect(message).not.toContain(secret);
    expect(message.length).toBeLessThan(300);
    expect(safePreviewScriptDetail("npm error Missing script: sk_test_secretvalue")).toBe(
      "A package script was not found.",
    );
    expect(safePreviewScriptDetail("EADDRINUSE: token: 12345")).toBe("A port is already in use.");
    expect(safePreviewScriptDetail("EADDRINUSE: token: 12345", 5173)).toBe(
      "Port 5173 is already in use.",
    );
    expect(
      describeMobilePreviewLaunchError(
        stopped({
          outputTail: "Missing script: sk_test_secretvalue",
        }),
      ),
    ).not.toContain("sk_test_secretvalue");
  });

  it("keeps denied, transport and unknown failures separate from script exit", () => {
    expect(describeMobilePreviewLaunchError(new Error("PREVIEW_ACCESS_DENIED"))).toContain(
      "access was denied or revoked",
    );
    expect(describeMobilePreviewLaunchError(new Error("PREVIEW_LIST_FAILED"))).toContain(
      "could not list app services",
    );
    expect(describeMobilePreviewLaunchError(new Error("PREVIEW_NO_SERVICE"))).toContain(
      "No app service is available",
    );
    const message = describeMobilePreviewLaunchError(new Error("TOKEN=secret network reset"));
    expect(message).toContain("Check the host connection");
    expect(message).not.toContain("Script");
    expect(message).not.toContain("secret");
  });
});
