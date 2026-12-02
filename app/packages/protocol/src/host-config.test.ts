import { describe, expect, expectTypeOf, test } from "vitest";
import * as host from "./host-config.js";
import * as wire from "./messages.js";
import * as owner from "./owner-lan.js";

describe("host configuration public entry", () => {
  test("shares schema object and type identity with existing wire exports", () => {
    for (const name of [
      "RemoteDesktopStreamAppSchema",
      "RemoteDesktopEncoderSchema",
      "RemoteDesktopConfigSchema",
      "RemoteDesktopConfigPatchSchema",
      "OrchestrationModelRefSchema",
    ] as const) {
      expect(host[name]).toBe(wire[name]);
    }
    expectTypeOf<host.RemoteDesktopConfig>().toEqualTypeOf<wire.RemoteDesktopConfig>();
    expectTypeOf<host.RemoteDesktopConfigPatch>().toEqualTypeOf<wire.RemoteDesktopConfigPatch>();
    expectTypeOf<host.RemoteDesktopStreamApp>().toEqualTypeOf<wire.RemoteDesktopStreamApp>();
    expectTypeOf<host.RemoteDesktopEncoder>().toEqualTypeOf<wire.RemoteDesktopEncoder>();
    expectTypeOf<host.OrchestrationModelRef>().toEqualTypeOf<wire.OrchestrationModelRef>();
  });

  test("retains desktop defaults, passthrough and patches without defaults", () => {
    expect(host.RemoteDesktopConfigSchema.parse({ futureSetting: true })).toEqual({
      enabled: false,
      binaryPath: "",
      hostAddress: "127.0.0.1",
      port: 47990,
      encoder: "auto",
      bitrateMbps: 30,
      streamApps: [],
      iceServers: [],
      futureSetting: true,
    });
    expect(host.RemoteDesktopConfigPatchSchema.parse({ enabled: true })).toEqual({ enabled: true });
    expect(host.RemoteDesktopConfigPatchSchema.parse({})).toEqual({});
  });

  test("retains stream application fields, ICE configuration and unknown model fields", () => {
    const streamApp = {
      id: "unity",
      kind: "unity-project",
      targetRef: "/project",
      projectIds: ["p"],
      displayLabel: "Unity",
      future: 1,
    };
    const iceServers = [{ urls: ["stun:example.com"] }];
    expect(
      host.RemoteDesktopConfigSchema.parse({ streamApps: [streamApp], iceServers }),
    ).toMatchObject({ streamApps: [streamApp], iceServers });
    expect(
      host.OrchestrationModelRefSchema.parse({ provider: "codex", model: "model", future: true }),
    ).toEqual({ provider: "codex", model: "model", future: true });
  });

  test.each([
    { port: 0 },
    { port: 65536 },
    { bitrateMbps: 121 },
    { encoder: "unknown" },
    { iceServers: Array.from({ length: 9 }, () => ({ urls: ["stun:example.com"] })) },
  ])("retains desktop configuration denials for %j", (value) => {
    expect(host.RemoteDesktopConfigSchema.safeParse(value).success).toBe(false);
    expect(host.RemoteDesktopConfigPatchSchema.safeParse(value).success).toBe(false);
  });

  test.each([{ provider: "", model: "m" }, { provider: "p", model: "" }, { model: "m" }])(
    "retains required model identity denial for %j",
    (value) => {
      expect(host.OrchestrationModelRefSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("Owner LAN configuration public entry", () => {
  test("shares the original owner-lan schema objects and inferred types", () => {
    expect(host.OwnerLanSelectionSchema).toBe(owner.OwnerLanSelectionSchema);
    expect(host.OwnerLanConfigSchema).toBe(owner.OwnerLanConfigSchema);
    expectTypeOf<host.OwnerLanSelection>().toEqualTypeOf<owner.OwnerLanSelection>();
    expectTypeOf<host.OwnerLanConfig>().toEqualTypeOf<owner.OwnerLanConfig>();
  });
  test("retains explicit disablement and complete private LAN enablement", () => {
    expect(host.OwnerLanConfigSchema.parse({ enabled: false })).toEqual({ enabled: false });
    for (const address of ["10.2.3.4", "172.16.0.1", "172.31.255.255", "192.168.1.2"]) {
      expect(
        host.OwnerLanConfigSchema.parse({
          enabled: true,
          interfaceName: " Ethernet ",
          address,
          port: 6792,
        }),
      ).toEqual({ enabled: true, interfaceName: "Ethernet", address, port: 6792 });
    }
    expect(host.OwnerLanConfigSchema.safeParse({ enabled: true }).success).toBe(false);
    expect(
      host.OwnerLanConfigSchema.safeParse({ enabled: false, credential: "ungranted" }).success,
    ).toBe(false);
  });
  test.each([
    "127.0.0.1",
    "0.0.0.0",
    "8.8.8.8",
    "172.15.1.2",
    "172.32.1.2",
    "192.168.001.2",
    "host.local",
    "192.168.1.999",
  ])("retains private LAN denial for %s", (address) => {
    const selection = { interfaceName: "Ethernet", address, port: 6792 };
    expect(host.OwnerLanSelectionSchema.safeParse(selection).success).toBe(false);
    expect(host.OwnerLanConfigSchema.safeParse({ enabled: true, ...selection }).success).toBe(
      false,
    );
  });
  test.each([
    { port: 0 },
    { port: 65536 },
    { interfaceName: "" },
    { interfaceName: "a".repeat(201) },
    { credential: "ungranted" },
  ])("retains strict selection and bound denial for %j", (patch) => {
    const selection = { interfaceName: "Ethernet", address: "192.168.1.2", port: 6792, ...patch };
    expect(host.OwnerLanSelectionSchema.safeParse(selection).success).toBe(false);
    expect(host.OwnerLanConfigSchema.safeParse({ enabled: true, ...selection }).success).toBe(
      false,
    );
  });
});
