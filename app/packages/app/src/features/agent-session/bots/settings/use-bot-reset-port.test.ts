import { describe, expect, it, vi } from "vitest";
import type { HostSyncController } from "../host-sync/links";
import { applyBotReset } from "./use-bot-reset-port";

vi.mock("@/stores/session-store", () => ({ useSessionStore: {} }));
vi.mock("../host-sync/links", () => ({ useHostLinks: {} }));

const computer = (savedTo: string | null) =>
  ({
    resetPlan: async () => (savedTo === null ? null : {}),
    resetBot: async () => {
      if (!savedTo) throw new Error("DOTS_BOT_RESET_FAILED");
      return savedTo;
    },
  }) as unknown as HostSyncController;

describe("applyBotReset", () => {
  it("names the computer only when there are several", async () => {
    const moved: string[] = [];
    await applyBotReset("a", [computer("/one")], ["desk"], (path) => moved.push(path));
    await applyBotReset("a", [computer(null), computer("/two")], ["desk", "mac"], (path) =>
      moved.push(path),
    );
    expect(moved).toEqual(["/one", "mac: /two"]);
  });

  it("keeps the folders already reported when a later computer fails", async () => {
    const moved: string[] = [];
    await expect(
      applyBotReset("a", [computer("/one"), computer("")], ["desk", "mac"], (path) =>
        moved.push(path),
      ),
    ).rejects.toThrow("DOTS_BOT_RESET_FAILED");
    expect(moved).toEqual(["desk: /one"]);
  });
});
