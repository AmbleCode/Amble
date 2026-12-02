import { expect, it } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { recordingTarget } from "./contracts";
const service = {
  type: "service",
  scriptName: "dev",
  port: 3000,
  lifecycle: "running",
  backendMode: "shared",
} as WorkspaceScriptPayload;
const input = {
  local: true,
  active: true,
  connected: true,
  writable: true,
  privatePreview: false,
  url: "http://localhost:3000/app",
  scripts: [service],
};
it("admits only the current registered running local web target", () => {
  expect(recordingTarget(input)).toEqual({ url: input.url, reason: null });
  for (const patch of [
    { local: false },
    { active: false },
    { connected: false },
    { writable: false },
    { privatePreview: true },
    { url: "http://localhost:9000" },
    { url: "https://example.com" },
    { url: "http://user:pass@localhost:3000" },
    { scripts: [] },
    { scripts: [{ ...service, backendMode: "per-client" } as WorkspaceScriptPayload] },
    { scripts: [service, { ...service }] },
  ]) {
    expect(recordingTarget({ ...input, ...patch }).url).toBeNull();
  }
});
