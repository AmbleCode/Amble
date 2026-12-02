import { describe, expect, it } from "vitest";
import { createBotCloudDesktopPort, getBotCloudDesktopPort } from "./cloud-desktop-ports";

describe("bot cloud desktop port", () => {
  it("maps wire results and always sends the bound bot id", async () => {
    const sent: unknown[] = [];
    const port = createBotCloudDesktopPort("bot-a", async (request) => {
      sent.push(request);
      switch (request.action) {
        case "open":
          return { kind: "open", ok: true, url: "https://x.fly.dev/?t=1", expiresAtMs: 5 };
        case "preview":
          return { kind: "preview", frame: { dataBase64: "AA==", mimeType: "image/png" } };
        default:
          return { kind: "status", status: { state: "starting" } };
      }
    });
    expect(await port.ensure()).toEqual({ state: "starting" });
    expect(await port.open()).toEqual({ ok: true, url: "https://x.fly.dev/?t=1" });
    expect(await port.preview()).toEqual({ dataBase64: "AA==" });
    expect(await port.stop()).toEqual({ state: "starting" });
    expect(sent).toEqual([
      { action: "ensure", botId: "bot-a" },
      { action: "open", botId: "bot-a" },
      { action: "preview", botId: "bot-a" },
      { action: "stop", botId: "bot-a" },
    ]);
  });

  it("rejects a result of the wrong kind and keeps ports stable per bot", async () => {
    const port = createBotCloudDesktopPort("bot-a", async () => ({
      kind: "preview",
      frame: null,
    }));
    await expect(port.status()).rejects.toThrow("SONG_BOT_DESKTOP_UNAVAILABLE");
    const request = async () => ({ kind: "preview" as const, frame: null });
    expect(getBotCloudDesktopPort("s", "b", request)).toBe(
      getBotCloudDesktopPort("s", "b", request),
    );
    expect(getBotCloudDesktopPort("s", "b", request)).not.toBe(
      getBotCloudDesktopPort("s", "c", request),
    );
  });
});
