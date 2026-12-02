import { toByteArray } from "base64-js";
import { describe, expect, it } from "vitest";
import {
  normalizeStoredHostAppearance,
  resolveHostIcon,
  selectHostBadges,
} from "@/hosts/appearance";
import { HOST_ICON_ICO_FIXTURE } from "@/hosts/uploaded-icon.fixture";
import { readUploadedHostIcon } from "@/hosts/uploaded-icon";
import {
  ambleHostPlatformIcon,
  migrateAmbleStoredAppearance,
  resolveAmbleHostIcon,
  storedUploadedIcon,
  uploadedIconDataUrl,
} from "./host-icon-choice";

const uploaded = readUploadedHostIcon("Computer.ICO", toByteArray(HOST_ICON_ICO_FIXTURE));

describe("Amble host icon choices", () => {
  it("stores an uploaded icon as its data URL and reads it back", () => {
    const stored = storedUploadedIcon(uploaded);
    expect(stored).toBe(uploaded.dataUrl);
    expect(uploadedIconDataUrl(stored)).toBe(stored);
    expect(resolveAmbleHostIcon(stored)).toBe(stored);
  });

  it("rejects a data URL that is not a valid icon PNG", () => {
    expect(uploadedIconDataUrl("data:image/png;base64,AAAA")).toBeNull();
    expect(resolveAmbleHostIcon("data:text/html;base64,PGI+")).toBeNull();
  });

  it("names OS marks and leaves default icon names alone", () => {
    expect(resolveAmbleHostIcon("windows")).toBe("windows");
    expect(resolveAmbleHostIcon("laptop")).toBeNull();
    expect(resolveAmbleHostIcon(undefined)).toBeNull();
    expect(ambleHostPlatformIcon("linux")).toBe("linux");
    expect(ambleHostPlatformIcon(null)).toBeNull();
  });

  it("reads every explicit choice back unchanged, so 0.2.1 and later share one value", () => {
    for (const icon of ["cloud", "windows", "macos", uploaded.dataUrl, "spaceship"]) {
      const saved = { color: "amber", icon, badgeDisplay: null };
      expect(normalizeStoredHostAppearance(saved)).toEqual(saved);
    }
  });

  it("rewrites appearances saved by earlier Amble builds", () => {
    const base = { color: "amber", badgeDisplay: null };
    expect(migrateAmbleStoredAppearance({ ...base, icon: uploaded })).toEqual({
      ...base,
      icon: uploaded.dataUrl,
    });
    expect(migrateAmbleStoredAppearance({ ...base, icon: "automatic" })).toEqual(base);
    expect(migrateAmbleStoredAppearance({ ...base, icon: "monitor" })).toEqual({
      ...base,
      icon: "desktop",
    });
    expect(
      migrateAmbleStoredAppearance({ ...base, icon: { type: "uploaded", dataUrl: "x" } }),
    ).toEqual(base);
    expect(normalizeStoredHostAppearance({ ...base, icon: "automatic" })).toEqual(base);
  });
});

describe("resolveHostIcon with Amble icons", () => {
  const appearance = { color: "none" as const, badgeDisplay: null };

  it("prefers the owner's uploaded icon or OS mark over detection", () => {
    expect(
      resolveHostIcon({
        appearance: { ...appearance, icon: uploaded.dataUrl },
        detectedMachineKind: "laptop",
      }),
    ).toBe(uploaded.dataUrl);
    expect(
      resolveHostIcon({
        appearance: { ...appearance, icon: "macos" },
        detectedMachineKind: "laptop",
      }),
    ).toBe("macos");
  });

  it("draws the reported system for Auto, even when a machine kind is detected", () => {
    for (const platform of ["windows", "macos", "linux"] as const) {
      expect(resolveHostIcon({ appearance, detectedMachineKind: "laptop", platform })).toBe(
        platform,
      );
    }
  });

  it("falls back to the machine kind, then Server, while the system is unknown", () => {
    expect(resolveHostIcon({ appearance, detectedMachineKind: "laptop", platform: null })).toBe(
      "laptop",
    );
    expect(resolveHostIcon({ appearance, platform: null })).toBe("server");
  });

  it("keeps a chosen glyph over the reported system", () => {
    expect(
      resolveHostIcon({
        appearance: { ...appearance, icon: "workstation" },
        detectedMachineKind: "laptop",
        platform: "windows",
      }),
    ).toBe("workstation");
  });

  it("shows Auto computers by system in the sidebar badges", () => {
    const badges = selectHostBadges({
      hosts: [{ serverId: "mac", label: "Mac", platform: "macos", appearance }],
      localServerId: null,
      detectedMachineKindByServerId: new Map([["mac", "mini"]]),
      enabled: true,
    });
    expect(badges.get("mac")?.icon).toBe("macos");
  });
});
