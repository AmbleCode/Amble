import { expect, test } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { workspaceProjectCapabilities } from "./model";

function script(scriptName: string, type: "script" | "service" = "script"): WorkspaceScriptPayload {
  return { scriptName, type, lifecycle: "stopped" } as WorkspaceScriptPayload;
}

test("ordinary documents have neither command nor app controls", () => {
  expect(workspaceProjectCapabilities([])).toEqual({ hasScripts: false, hasApp: false });
});

test("configured tasks do not turn a project into an app", () => {
  expect(workspaceProjectCapabilities([script("test"), script("typecheck")])).toEqual({
    hasScripts: true,
    hasApp: false,
  });
});

test.each([script("web", "service"), script("desktop")])(
  "configured app previews retain app controls: $scriptName",
  (preview) => {
    expect(workspaceProjectCapabilities([preview])).toEqual({ hasScripts: true, hasApp: true });
  },
);
