import { expect, test } from "vitest";
import * as settings from "./host-settings.js";
import * as messages from "./messages.js";
import * as permissions from "./daemon-permissions.js";
import { OwnerApprovalSchema } from "./remote-access.js";

test("light permission entry retains identity and owner approval denial", () => {
  expect(messages.DAEMON_PERMISSIONS).toBe(permissions.DAEMON_PERMISSIONS);
  expect(messages.DaemonPermissionSchema).toBe(permissions.DaemonPermissionSchema);
  expect(OwnerApprovalSchema.safeParse({ permissions: ["unknown.permission"] }).success).toBe(
    false,
  );
  expect(OwnerApprovalSchema.safeParse({ permissions: [] }).success).toBe(false);
  expect(OwnerApprovalSchema.parse({ permissions: ["daemon.manage"] })).toEqual({
    permissions: ["daemon.manage"],
  });
});

test("messages preserves the existing schema identities and settings defaults", () => {
  for (const name of [
    "RemoteDesktopStreamAppSchema",
    "RemoteDesktopEncoderSchema",
    "RemoteDesktopConfigSchema",
    "RemoteDesktopConfigPatchSchema",
    "OrchestrationModelRefSchema",
  ] as const) {
    expect(messages[name]).toBe(settings[name]);
  }
  expect(settings.RemoteDesktopConfigSchema.parse({})).toEqual({
    enabled: false,
    binaryPath: "",
    hostAddress: "127.0.0.1",
    port: 47990,
    encoder: "auto",
    bitrateMbps: 30,
    streamApps: [],
    iceServers: [],
  });
});

test("light settings retain partial updates and malformed configuration denials", () => {
  expect(settings.RemoteDesktopConfigPatchSchema.parse({ enabled: true })).toEqual({
    enabled: true,
  });
  expect(settings.RemoteDesktopConfigSchema.safeParse({ port: 0 }).success).toBe(false);
  expect(
    settings.RemoteDesktopConfigSchema.safeParse({
      iceServers: Array(9).fill({ urls: "stun:example.invalid" }),
    }).success,
  ).toBe(false);
  expect(settings.OrchestrationModelRefSchema.safeParse({ provider: "", model: "m" }).success).toBe(
    false,
  );
  expect(
    settings.OrchestrationModelRefSchema.parse({ provider: "p", model: "m", future: true }),
  ).toEqual({ provider: "p", model: "m", future: true });
});
