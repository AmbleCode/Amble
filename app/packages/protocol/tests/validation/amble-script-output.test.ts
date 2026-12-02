import { expect, test } from "vitest";
import { WorkspaceScriptPayloadSchema } from "../../src/messages.js";
import { validateWSOutboundMessage } from "../../src/validation/ws-outbound.js";

const script = {
  scriptName: "api",
  type: "service",
  hostname: "api.localhost",
  port: null,
  lifecycle: "stopped",
  health: null,
  exitCode: 23,
  terminalId: "exited-terminal",
};

test("older script status without output remains accepted", () => {
  expect(WorkspaceScriptPayloadSchema.safeParse(script).success).toBe(true);
});

test("the generated client validator preserves retained script output", () => {
  const outputTail = "failure diagnostics";
  const message = {
    type: "script_status_update",
    payload: { workspaceId: "workspace", scripts: [{ ...script, outputTail }] },
  };
  expect(validateWSOutboundMessage({ type: "session", message })).toMatchObject({
    success: true,
    data: { message: { payload: { scripts: [{ outputTail }] } } },
  });
});
