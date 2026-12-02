import { describe, expect, it } from "vitest";
import { BotsImportService, BotImportError, looksLikeCredentialFile } from "./service.js";
import { createBotsImportRpc } from "./rpc.js";

const pkg = {
  schema: "amble.bot-package/1",
  bot: { name: "Researcher", instructions: "Find sources." },
  schedules: [{ name: "Morning", cron: "0 9 * * *", timezone: "America/Chicago", enabled: true }],
  skills: [{ name: "summarize" }, { name: "id_rsa" }],
  connections: [{ provider: "github", name: "work" }],
  files: [{ path: "notes.md" }, { path: "secrets/.env" }, { path: "server.pem" }],
};

describe("ADR-0319 Bot import preview", () => {
  it("builds a paused draft and excludes credential-looking filenames", () => {
    const service = new BotsImportService();
    const result = service.preview(JSON.stringify(pkg));
    expect(result.type).toBe("draft");
    if (result.type !== "draft") return;
    expect(result.draft.schedules).toEqual([
      { name: "Morning", cron: "0 9 * * *", timezone: "America/Chicago", enabled: false },
    ]);
    expect(result.draft.skills).toEqual([{ name: "summarize", status: "pending_review" }]);
    expect(result.draft.files).toEqual(["notes.md"]);
    expect(result.draft.excluded.map((row) => row.name).sort()).toEqual([
      "id_rsa",
      "secrets/.env",
      "server.pem",
    ]);
    expect(result.draft.instructions).toBe("Find sources.");
  });

  it("rejects unknown package keys and malformed JSON", () => {
    const service = new BotsImportService();
    expect(() => service.preview("{")).toThrow(BotImportError);
    expect(() => service.preview(JSON.stringify({ ...pkg, unexpected: true }))).toThrowError(
      "SONG_BOT_IMPORT_INVALID",
    );
  });

  it("bounds the package at 400 KB of UTF-8", () => {
    const service = new BotsImportService();
    const oversizedText = "a".repeat(400 * 1024 + 1);
    expect(() => service.preview(oversizedText)).toThrowError("SONG_BOT_IMPORT_LIMIT");
    const huge = JSON.stringify({ ...pkg, bot: { name: "x", instructions: "a".repeat(410_000) } });
    expect(() => service.preview(huge)).toThrowError("SONG_BOT_IMPORT_LIMIT");
    // Under the byte bound, the schema's own length rules still apply.
    const tooLong = JSON.stringify({
      ...pkg,
      bot: { name: "x", instructions: "a".repeat(20_000) },
    });
    expect(() => service.preview(tooLong)).toThrowError("SONG_BOT_IMPORT_INVALID");
  });

  it("matches credential names by boundary, not substrings", () => {
    expect(looksLikeCredentialFile(".env")).toBe(true);
    expect(looksLikeCredentialFile("config/.env.local")).toBe(true);
    expect(looksLikeCredentialFile("deploy/private.key")).toBe(true);
    expect(looksLikeCredentialFile(".ssh/id_rsa")).toBe(true);
    expect(looksLikeCredentialFile("auth.json")).toBe(true);
    expect(looksLikeCredentialFile("mcp-tokens/github.json")).toBe(true);
    expect(looksLikeCredentialFile("mem0.json")).toBe(true);
    expect(looksLikeCredentialFile("environment.md")).toBe(false);
    expect(looksLikeCredentialFile("secretary-notes.md")).toBe(false);
    expect(looksLikeCredentialFile("proxying-notes.md")).toBe(false);
  });

  it("refuses a Viewer before parsing the package", async () => {
    const service = new BotsImportService();
    const rpc = createBotsImportRpc(service);
    await expect(
      rpc.execute({ ownerAllowed: () => false }, { action: "preview", json: "not json" }),
    ).rejects.toMatchObject({ code: "SONG_BOT_IMPORT_DENIED" });
  });
});
