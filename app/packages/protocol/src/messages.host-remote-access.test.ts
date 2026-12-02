import { expect, test } from "vitest";
import {
  MutableDaemonConfigPatchSchema,
  GetDaemonConfigRequestMessageSchema,
  SetDaemonConfigRequestMessageSchema,
} from "./messages.js";

test("host remote capability policy accepts independent role thresholds", () => {
  for (const minimumRole of ["owner", "developer"])
    expect(
      MutableDaemonConfigPatchSchema.safeParse({
        features: {
          remoteAccess: {
            desktop: { enabled: true, minimumRole: "developer" },
            desktopControl: { enabled: true, minimumRole },
          },
        },
      }).success,
    ).toBe(true);
  for (const rule of [
    { enabled: true, minimumRole: "viewer" },
    { enabled: "true", minimumRole: "owner" },
    { enabled: true },
  ])
    expect(
      MutableDaemonConfigPatchSchema.safeParse({
        features: { remoteAccess: { desktopControl: rule } },
      }).success,
    ).toBe(false);
  expect(
    GetDaemonConfigRequestMessageSchema.parse({
      type: "get_daemon_config_request",
      requestId: "old",
    }).includeDesktopControlPolicy,
  ).toBeUndefined();
  expect(
    SetDaemonConfigRequestMessageSchema.parse({
      type: "set_daemon_config_request",
      requestId: "new",
      config: {},
      includeDesktopControlPolicy: true,
    }).includeDesktopControlPolicy,
  ).toBe(true);
  expect(
    MutableDaemonConfigPatchSchema.parse({
      features: {
        remoteAccess: {
          desktop: { enabled: true, minimumRole: "viewer" },
          models: { enabled: true, minimumRole: "developer" },
          orchestration: { enabled: false, minimumRole: "owner" },
        },
      },
    }).features?.remoteAccess?.desktop?.minimumRole,
  ).toBe("viewer");
  expect(
    MutableDaemonConfigPatchSchema.safeParse({
      features: {
        remoteAccess: {
          models: { enabled: true, minimumRole: "viewer" },
        },
      },
    }).success,
  ).toBe(false);
});

test("wake allows only Owner or Developer with an explicit boolean enablement", () => {
  for (const minimumRole of ["owner", "developer"])
    expect(
      MutableDaemonConfigPatchSchema.safeParse({
        features: { remoteAccess: { wake: { enabled: true, minimumRole } } },
      }).success,
    ).toBe(true);
  for (const rule of [
    { enabled: true, minimumRole: "viewer" },
    { enabled: true, minimumRole: "admin" },
    { enabled: "true", minimumRole: "owner" },
    { minimumRole: "owner" },
  ])
    expect(
      MutableDaemonConfigPatchSchema.safeParse({ features: { remoteAccess: { wake: rule } } })
        .success,
    ).toBe(false);
  expect(
    GetDaemonConfigRequestMessageSchema.parse({
      type: "get_daemon_config_request",
      requestId: "old",
    }).includeHostWakePolicy,
  ).toBeUndefined();
  expect(
    SetDaemonConfigRequestMessageSchema.parse({
      type: "set_daemon_config_request",
      requestId: "new",
      config: {},
      includeHostWakePolicy: true,
    }).includeHostWakePolicy,
  ).toBe(true);
});
