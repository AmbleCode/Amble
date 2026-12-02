import { describe, expect, it } from "vitest";
import { createFakeDesktop } from "./fake-desktop.js";
import { BotDesktopDeniedError, createBotDesktopService } from "./desktop-service.js";

const owner = { ownerAllowed: () => true };

describe("song bot desktop service", () => {
  it("denies a non-owner before touching the port", async () => {
    const desktop = createFakeDesktop();
    const service = createBotDesktopService(desktop);
    await expect(
      service.execute({ ownerAllowed: () => false }, { action: "ensure", botId: "a" }),
    ).rejects.toBeInstanceOf(BotDesktopDeniedError);
    expect(desktop.calls).toEqual([]);
  });

  it("maps ensure, open, preview and stop to wire results without endpoints", async () => {
    const service = createBotDesktopService(createFakeDesktop(() => 10));
    const ensured = await service.execute(owner, { action: "ensure", botId: "a" });
    expect(ensured).toEqual({
      kind: "status",
      status: { state: "running", sessionId: "desktop-a" },
    });
    expect(JSON.stringify(ensured)).not.toContain("fake://");
    expect(await service.execute(owner, { action: "open", botId: "a" })).toMatchObject({
      kind: "open",
      ok: true,
    });
    expect(await service.execute(owner, { action: "preview", botId: "a" })).toMatchObject({
      kind: "preview",
      frame: { mimeType: "image/png" },
    });
    const stopped = await service.execute(owner, { action: "stop", botId: "a" });
    expect(stopped).toMatchObject({ kind: "status" });
    expect(await service.execute(owner, { action: "open", botId: "a" })).toEqual({
      kind: "open",
      ok: false,
      reason: "NOT_RUNNING",
    });
  });

  it("reports gate reasons as results", async () => {
    const desktop = createFakeDesktop();
    desktop.setUnavailable("NO_ENTITLEMENT");
    const service = createBotDesktopService(desktop);
    expect(await service.execute(owner, { action: "ensure", botId: "a" })).toEqual({
      kind: "status",
      status: { state: "unavailable", reason: "NO_ENTITLEMENT" },
    });
  });
});
