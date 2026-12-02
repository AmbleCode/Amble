import { describe, expect, it } from "vitest";
import { BotsComputerBindingSchema, BotsComputerSourceSchema } from "../model";
import { SongBotSchema } from "@getpaseo/protocol/song-bots";
import { selectBotsHostBrowser } from "./sources";
import { createBotsComputerActions, type BotsComputerPorts } from "./controller";

describe("host-browser source", () => {
  it("is additive: legacy kinds still parse and host-browser needs a workspace", () => {
    for (const source of [
      { kind: "desktop", screenId: "s" },
      { kind: "host-app", sourceId: "app" },
      { kind: "device-browser", browserId: "b" },
      { kind: "host-browser" },
    ])
      expect(BotsComputerSourceSchema.safeParse(source).success).toBe(true);
    expect(
      BotsComputerSourceSchema.safeParse({ kind: "host-browser", browserId: "x" }).success,
    ).toBe(false);
    const binding = { serverId: "h", source: { kind: "host-browser" } };
    expect(BotsComputerBindingSchema.safeParse({ ...binding, workspaceId: null }).success).toBe(
      false,
    );
    expect(BotsComputerBindingSchema.safeParse({ ...binding, workspaceId: "w" }).success).toBe(
      true,
    );
  });

  it("is accepted by the shared bot document schema only with a workspace", () => {
    const bot = (workspaceId: string | null) => ({
      id: "b",
      name: "Bot",
      instructions: "",
      spaceId: null,
      computerBinding: { serverId: "h", workspaceId, source: { kind: "host-browser" } },
    });
    expect(SongBotSchema.safeParse(bot("w")).success).toBe(true);
    expect(SongBotSchema.safeParse(bot(null)).success).toBe(false);
  });

  it("is offered only when the host advertises the capability", () => {
    expect(selectBotsHostBrowser(false)).toEqual([]);
    expect(selectBotsHostBrowser(true)).toEqual([
      expect.objectContaining({ source: { kind: "host-browser" }, available: true }),
    ]);
  });

  it("is never opened as a native tab", async () => {
    const target = {
      dotId: "d",
      binding: { serverId: "h", workspaceId: "w", source: { kind: "host-browser" as const } },
    };
    const actions = createBotsComputerActions({
      current: () => true,
      client: () => ({
        workspaces: async () => ({ items: [], nextCursor: null }),
        sources: async () => ({ items: [], notes: [] }),
        terminals: async () => [],
      }),
      online: () => true,
      save: async () => {},
      browsers: () => selectBotsHostBrowser(true),
      openSource: () => {
        throw new Error("must not open");
      },
      openWorkspace: () => {},
    } satisfies BotsComputerPorts);
    await expect(actions.openSource(target)).rejects.toThrow("SONG_COMPUTER_SOURCE_NOT_OPENABLE");
    expect((await actions.sources(target)).items).toHaveLength(1);
  });
});
