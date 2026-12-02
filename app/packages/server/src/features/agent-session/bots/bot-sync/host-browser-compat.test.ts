import { describe, expect, it } from "vitest";
import { z } from "zod";
import { SongBotDocumentSchema, downgradeHostBrowserSources } from "@getpaseo/protocol/song-bots";

// COMPAT(songHostBrowser): the computer-source union as older peers parse it (no host-browser).
const legacySource = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("desktop"), screenId: z.string() }),
  z.strictObject({ kind: z.literal("host-app"), sourceId: z.string() }),
  z.strictObject({ kind: z.literal("device-browser"), browserId: z.string() }),
]);
const LegacyDocument = z.strictObject({
  version: z.literal(1),
  bots: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      instructions: z.string(),
      spaceId: z.string().nullable(),
      computerBinding: z
        .strictObject({
          serverId: z.string(),
          workspaceId: z.string().nullable(),
          source: legacySource.nullable(),
        })
        .optional(),
    }),
  ),
  spaces: z.array(z.unknown()),
  projects: z.array(z.unknown()),
  chats: z.array(z.unknown()),
});
const bot = (id: string, source: unknown) => ({
  id,
  name: id,
  instructions: "",
  spaceId: null,
  computerBinding: { serverId: "h", workspaceId: "w", source },
});
const document = {
  version: 1 as const,
  bots: [bot("a", { kind: "host-browser" }), bot("b", { kind: "device-browser", browserId: "x" })],
  spaces: [],
  projects: [],
  chats: [],
};

describe("host-browser source downgrade for older peers", () => {
  it("an older consumer rejects the raw document but parses the downgraded one", () => {
    expect(SongBotDocumentSchema.safeParse(document).success).toBe(true);
    expect(LegacyDocument.safeParse(document).success).toBe(false);
    const downgraded = downgradeHostBrowserSources(document);
    expect(LegacyDocument.safeParse(downgraded).success).toBe(true);
    expect(SongBotDocumentSchema.safeParse(downgraded).success).toBe(true);
    expect(downgraded.bots[0]?.computerBinding.source).toBeNull();
    expect(downgraded.bots[1]).toBe(document.bots[1]);
  });

  it("returns the same document when nothing needs downgrading", () => {
    const plain = { ...document, bots: [document.bots[1]!] };
    expect(downgradeHostBrowserSources(plain)).toBe(plain);
  });
});
