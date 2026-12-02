import { expect, test } from "vitest";
import {
  WorkspaceNotificationMutesSchema,
  isWorkspaceNotificationMuted,
} from "./workspace-notifications";
import { ClientHeartbeatMessageSchema, RegisterPushTokenMessageSchema } from "./messages";

test.each([15, 60, 120, 480, 1440])(
  "%i minute mute expires at the exact deadline without a cleanup task",
  (minutes) => {
    const start = 1_000_000;
    const until = start + minutes * 60_000;
    const mutes = { workspace: until };
    expect(isWorkspaceNotificationMuted(mutes, "workspace", start)).toBe(true);
    expect(isWorkspaceNotificationMuted(mutes, "workspace", until - 1)).toBe(true);
    expect(isWorkspaceNotificationMuted(mutes, "workspace", until)).toBe(false);
    expect(isWorkspaceNotificationMuted(mutes, "other", start)).toBe(false);
  },
);

test("off is indefinite; absent workspace IDs and legacy preferences remain enabled", () => {
  expect(
    isWorkspaceNotificationMuted({ workspace: null }, "workspace", Number.MAX_SAFE_INTEGER),
  ).toBe(true);
  expect(isWorkspaceNotificationMuted(undefined, "workspace")).toBe(false);
  expect(isWorkspaceNotificationMuted({ workspace: null }, undefined)).toBe(false);
  expect(isWorkspaceNotificationMuted({}, "toString")).toBe(false);
});

test.each([-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, "off", {}])(
  "rejects invalid deadline %s",
  (value) => {
    expect(WorkspaceNotificationMutesSchema.safeParse({ workspace: value }).success).toBe(false);
  },
);

test("workspace IDs and map size are bounded", () => {
  expect(WorkspaceNotificationMutesSchema.safeParse({ "": null }).success).toBe(false);
  expect(WorkspaceNotificationMutesSchema.safeParse({ ["x".repeat(513)]: null }).success).toBe(
    false,
  );
  const entries = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`w${i}`, null]));
  expect(WorkspaceNotificationMutesSchema.safeParse(entries).success).toBe(true);
  expect(WorkspaceNotificationMutesSchema.safeParse({ ...entries, extra: null }).success).toBe(
    false,
  );
});

test("old/new heartbeat and push registration messages keep optional mute compatibility", () => {
  const heartbeat = {
    type: "client_heartbeat",
    deviceType: "mobile",
    focusedAgentId: null,
    lastActivityAt: "2026-10-02T00:00:00.000Z",
    appVisible: false,
  };
  const token = { type: "register_push_token", token: "ExponentPushToken[test]" };
  for (const [schema, message] of [
    [ClientHeartbeatMessageSchema, heartbeat],
    [RegisterPushTokenMessageSchema, token],
  ] as const) {
    expect(schema.parse(message).workspaceNotificationMutes).toBeUndefined();
    expect(
      schema.parse({ ...message, workspaceNotificationMutes: { workspace: null } })
        .workspaceNotificationMutes,
    ).toEqual({ workspace: null });
    expect(
      schema
        .omit({ workspaceNotificationMutes: true })
        .parse({ ...message, workspaceNotificationMutes: { workspace: null } }),
    ).toEqual(schema.parse(message));
    expect(
      schema.safeParse({ ...message, workspaceNotificationMutes: { workspace: -1 } }).success,
    ).toBe(false);
  }
});
