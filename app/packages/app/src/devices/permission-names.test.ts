import { describe, expect, it } from "vitest";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
import { i18n } from "@/i18n/i18next";
import { deviceListResources } from "@/i18n/resources/device-list";
import { permissionName } from "./permission-names";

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
