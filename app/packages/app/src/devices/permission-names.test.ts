import { describe, expect, it } from "vitest";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
import { i18n } from "@/i18n/i18next";
import { deviceListResources } from "@/i18n/resources/device-list";
import { permissionChoices, permissionItems, permissionName } from "./permission-names";

describe("permissionName", () => {
  it.each(DAEMON_PERMISSIONS)("%s reads as words", (permission) => {
    const name = permissionName(permission, i18n.t);
    expect(name).not.toContain(permission);
    expect(name).not.toContain("deviceList.");
    expect(name).not.toBe(deviceListResources.en.permission.other);
  });

  it("gives examples people recognise", () => {
    expect(permissionName("daemon.read", i18n.t)).toBe("See settings");
    expect(permissionName("workspace.write", i18n.t)).toBe("Change files");
  });

  it("does not print a permission this version has never heard of", () => {
    expect(permissionName("future.thing", i18n.t)).toBe("Something newer than this app");
  });

  it.each(Object.keys(deviceListResources))(
    "%s names every permission without a raw code",
    (locale) => {
      const names = deviceListResources[locale as keyof typeof deviceListResources].permission;
      for (const name of Object.values(names)) {
        expect(name.trim()).not.toBe("");
        expect(name).not.toMatch(/^[a-z]+\.[a-z]+$/);
      }
    },
  );
});

describe("permissionItems", () => {
  it("lists every Full Access permission, ticked only when held", () => {
    const items = permissionItems(["daemon.read", "workspace.write"], i18n.t);
    expect(items.map((item) => item.raw)).toEqual(
      DAEMON_PERMISSIONS.filter((permission) => permission !== "app.share"),
    );
    expect(items.filter((item) => item.allowed).map((item) => item.raw)).toEqual([
      "daemon.read",
      "workspace.write",
    ]);
  });

  it("lists app sharing only for a device that was given it", () => {
    expect(permissionItems(["app.share"], i18n.t)).toContainEqual({
      label: "Share apps",
      raw: "app.share",
      allowed: true,
    });
  });

  it("lists a newer computer's permission instead of dropping it", () => {
    expect(permissionItems(["daemon.read", "future.thing"], i18n.t)).toContainEqual({
      label: "Something newer than this app",
      raw: "future.thing",
      allowed: true,
    });
  });
});

describe("permissionChoices", () => {
  it("lists the host's permissions in order and ticks the chosen ones", () => {
    const items = permissionChoices(
      ["workspace.write", "daemon.read", "future.thing"],
      ["daemon.read", "future.thing"],
      i18n.t,
    );
    expect(items).toEqual([
      { label: "See settings", raw: "daemon.read", allowed: true },
      { label: "Change files", raw: "workspace.write", allowed: false },
      { label: "Something newer than this app", raw: "future.thing", allowed: true },
    ]);
  });

  it("does not offer a permission the host does not list", () => {
    expect(permissionChoices(["daemon.read"], ["daemon.read"], i18n.t).map((i) => i.raw)).toEqual([
      "daemon.read",
    ]);
  });
});
