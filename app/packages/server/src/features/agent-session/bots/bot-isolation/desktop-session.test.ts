import { describe, expect, it } from "vitest";
import { createFakeDesktop } from "./fake-desktop.js";

describe("bot desktop session port", () => {
  it("ensures, opens a scoped session and stops", async () => {
    const d = createFakeDesktop(() => 1000);
    const ensured = await d.ensure("a");
    expect(ensured.ok && ensured.status.state).toBe("running");
    const opened = await d.open("a");
    expect(opened).toMatchObject({ ok: true, sessionId: "desktop-a", expiresAtMs: 301_000 });
    await d.stop("a");
    expect(await d.open("a")).toEqual({ ok: false, reason: "NOT_RUNNING" });
  });
  it("never opens another bot's session", async () => {
    const d = createFakeDesktop();
    await d.ensure("a");
    expect(await d.open("b")).toEqual({ ok: false, reason: "NOT_RUNNING" });
  });
  it("reports gate reasons without a session", async () => {
    const d = createFakeDesktop();
    d.setUnavailable("WEB_ACCESS_OFF");
    expect(await d.ensure("a")).toEqual({ ok: false, reason: "WEB_ACCESS_OFF" });
    expect(await d.status("a")).toEqual({ state: "unavailable", reason: "WEB_ACCESS_OFF" });
    expect(await d.open("a")).toEqual({ ok: false, reason: "WEB_ACCESS_OFF" });
  });
});
