import { describe, expect, it } from "vitest";
import { cloudDesktopView, safeDesktopUrl } from "./cloud-desktop-model";

describe("cloudDesktopView", () => {
  it("never claims a desktop without host support", () => {
    expect(
      cloudDesktopView({
        supported: false,
        online: true,
        status: { state: "running", sessionId: "s" },
      }),
    ).toEqual({ kind: "unsupported" });
  });
  it("offline wins over stale running status", () => {
    expect(
      cloudDesktopView({
        supported: true,
        online: false,
        status: { state: "running", sessionId: "s" },
      }).kind,
    ).toBe("offline");
  });
  it("maps gate reasons to truthful copy", () => {
    const v = cloudDesktopView({
      supported: true,
      online: true,
      status: { state: "unavailable", reason: "WEB_ACCESS_OFF" },
    });
    expect(v).toMatchObject({ kind: "unavailable", reason: "WEB_ACCESS_OFF" });
  });
  it("treats no status as starting, running as running", () => {
    expect(cloudDesktopView({ supported: true, online: true, status: null }).kind).toBe("starting");
    expect(
      cloudDesktopView({
        supported: true,
        online: true,
        status: { state: "running", sessionId: "s" },
      }).kind,
    ).toBe("running");
  });
});
describe("safeDesktopUrl", () => {
  it("allows https only", () => {
    expect(safeDesktopUrl("https://x.example/d")).toBe("https://x.example/d");
    expect(safeDesktopUrl("http://x")).toBeNull();
    expect(safeDesktopUrl("javascript:alert(1)")).toBeNull();
    expect(safeDesktopUrl("nope")).toBeNull();
  });
});
