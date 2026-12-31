import { expect, test } from "vitest";

import { redactPushPayload } from "./redact.js";

const secret = {
  title: "Build of /srv/payroll",
  body: "npm run deploy -- --token=abc",
  categoryId: "agent-permission",
  data: {
    serverId: "host",
    workspaceId: "workspace",
    terminalId: "terminal",
    scriptName: "deploy-payroll",
    cwd: "/srv/payroll",
  },
};

test.each([
  ["a push with no kind", undefined],
  ["a terminal", { kind: "terminal", reason: "needs_input" }],
  ["a plugin", { kind: "plugin", pluginId: "tracker" }],
] as const)("%s keeps no text or path", (_name, kind) => {
  const redacted = JSON.stringify(redactPushPayload(secret, kind));

  expect(redacted).not.toContain("payroll");
  expect(redacted).not.toContain("npm run");
  expect(redacted).not.toContain("categoryId");
  expect(redacted).toContain('"serverId":"host"');
});
