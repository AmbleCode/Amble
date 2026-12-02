import { describe, expect, it } from "vitest";
import {
  allowsHostCapability,
  hostCapabilityDenial,
  resolveHostRemoteAccessPolicy,
  type HostCapability,
} from "./host-capabilities.js";

const CAPABILITIES: readonly HostCapability[] = [
  "desktop",
  "desktopControl",
  "models",
  "orchestration",
  "shareApp",
  "publish",
  "wake",
  "files",
];

describe("host capabilities", () => {
  it("allows every capability to Owner and Developer connections, with no host rule", () => {
    for (const capability of CAPABILITIES)
      for (const role of ["owner", "developer"] as const)
        expect(allowsHostCapability(undefined, capability, role)).toBe(true);
  });

  it("keeps a viewer confined to its shared app for every capability", () => {
    for (const capability of CAPABILITIES) {
      expect(allowsHostCapability(undefined, capability, "viewer")).toBe(false);
      expect(hostCapabilityDenial(undefined, capability, "viewer")).toBe("role");
      expect(hostCapabilityDenial(undefined, capability, "owner")).toBeNull();
    }
  });

  it("ignores a saved policy: it can neither disable nor widen anything", () => {
    const saved = {
      desktop: { enabled: false, minimumRole: "owner" },
      files: { enabled: false, minimumRole: "owner" },
      publish: { enabled: true, minimumRole: "viewer" },
    } as const;
    expect(allowsHostCapability(saved, "desktop", "developer")).toBe(true);
    expect(allowsHostCapability(saved, "files", "owner")).toBe(true);
    expect(allowsHostCapability(saved, "publish", "viewer")).toBe(false);
  });

  it("still resolves the persisted orchestration setting without mutating it", () => {
    const saved = { orchestration: { enabled: false, minimumRole: "owner" } } as const;
    expect(resolveHostRemoteAccessPolicy(saved, true)).toEqual(saved);
    expect(resolveHostRemoteAccessPolicy(undefined, false).orchestration?.enabled).toBe(false);
    expect(resolveHostRemoteAccessPolicy(undefined).orchestration?.enabled).toBe(true);
  });
});
