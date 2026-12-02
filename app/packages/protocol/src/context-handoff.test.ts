import { expect, test } from "vitest";
import {
  MutableDaemonConfigSchema,
  MutableDaemonConfigPatchSchema,
  SessionInboundMessageSchema,
} from "./messages.js";

test.each(["autoArchiveFinishedSubagents", "loadOnlyVisibleChats"] as const)(
  "%s is optional and rejects invalid values",
  (field) => {
    expect(
      MutableDaemonConfigSchema.parse({ mcp: { injectIntoAgents: false } })[field],
    ).toBeUndefined();
    for (const value of [false, true]) {
      expect(MutableDaemonConfigPatchSchema.parse({ [field]: value })).toEqual({ [field]: value });
    }
    for (const value of [1, "true", null, {}]) {
      expect(MutableDaemonConfigPatchSchema.safeParse({ [field]: value }).success).toBe(false);
    }
  },
);

test("old hosts remain absence-distinct; new config and patches are optional strict booleans", () => {
  const old = MutableDaemonConfigSchema.parse({ mcp: { injectIntoAgents: false } });
  expect(old.autoContextHandoff).toBeUndefined();
  for (const value of [false, true]) {
    expect(
      MutableDaemonConfigSchema.parse({ ...old, autoContextHandoff: value }).autoContextHandoff,
    ).toBe(value);
    expect(MutableDaemonConfigPatchSchema.parse({ autoContextHandoff: value })).toEqual({
      autoContextHandoff: value,
    });
  }
  expect(
    MutableDaemonConfigSchema.omit({ autoContextHandoff: true }).parse({
      ...old,
      autoContextHandoff: true,
    }).relay,
  ).toEqual(old.relay);
  expect(MutableDaemonConfigPatchSchema.parse({ appendSystemPrompt: "older client" })).toEqual({
    appendSystemPrompt: "older client",
  });
  for (const value of [1, "true", null, {}]) {
    expect(MutableDaemonConfigPatchSchema.safeParse({ autoContextHandoff: value }).success).toBe(
      false,
    );
    expect(MutableDaemonConfigSchema.safeParse({ ...old, autoContextHandoff: value }).success).toBe(
      false,
    );
  }
});
test("uses the existing owner-only daemon config request; no new RPC", () => {
  const request = {
    type: "set_daemon_config_request",
    requestId: "setting",
    config: { autoContextHandoff: true },
  };
  expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
  expect(
    SessionInboundMessageSchema.safeParse({ ...request, config: { autoContextHandoff: "true" } })
      .success,
  ).toBe(false);
});
