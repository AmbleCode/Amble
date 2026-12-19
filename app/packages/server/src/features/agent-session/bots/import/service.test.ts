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

  it("previews the fuller share file with team, skills, tool settings and memories", () => {
    const service = new BotsImportService();
    const full = {
      schema: "amble.bot-package/2",
      bot: { name: "Researcher", instructions: "Find sources.", look: { avatarEmoji: "🦉" } },
      schedules: [{ name: "Morning", cron: "0 9 * * *", timezone: "UTC", enabled: true }],
      team: [{ project: "Launch", bots: ["Writer"] }],
      skills: [{ name: "summarize", content: "Steps to summarize." }],
      toolSettings: {
        policy: { research: true, memory: true, connectedApps: false, learning: true },
        connections: [{ provider: "github", name: "work" }],
      },
      memory: [{ title: "Style", text: "Keep answers short." }],
    };
    const result = service.preview(JSON.stringify(full));
    expect(result.type).toBe("draft");
    if (result.type !== "draft") return;
    expect(result.draft.team).toEqual([{ project: "Launch", bots: ["Writer"] }]);
    expect(result.draft.schedules).toEqual([
      { name: "Morning", cron: "0 9 * * *", timezone: "UTC", enabled: false },
    ]);
    expect(result.draft.look).toEqual({ avatarEmoji: "🦉" });
    expect(result.draft.connections).toEqual([{ provider: "github", name: "work" }]);
    expect(result.draft.skills).toEqual([{ name: "summarize", status: "pending_review" }]);
    expect(result.draft.memory).toEqual([{ title: "Style", text: "Keep answers short." }]);
    expect(result.draft.toolSettings?.policy?.research).toBe(true);
    const tooManyMemories = JSON.stringify({
      ...full,
      memory: Array.from({ length: 129 }, () => ({ title: "x", text: "y" })),
    });
    expect(() => service.preview(tooManyMemories)).toThrowError("BOT_IMPORT_INVALID");
    expect(() =>
      service.preview(JSON.stringify({ ...full, toolSettings: { env: { KEY: "secret" } } })),
    ).toThrowError("BOT_IMPORT_INVALID");
  });

  it("rejects unknown package keys and malformed JSON", () => {
    const service = new BotsImportService();
    expect(() => service.preview("{")).toThrow(BotImportError);
    expect(() => service.preview(JSON.stringify({ ...pkg, unexpected: true }))).toThrowError(
      "BOT_IMPORT_INVALID",
    );
  });

  it("bounds the package at 400 KB of UTF-8", () => {
    const service = new BotsImportService();
    const oversizedText = "a".repeat(400 * 1024 + 1);
    expect(() => service.preview(oversizedText)).toThrowError("BOT_IMPORT_LIMIT");
    const huge = JSON.stringify({ ...pkg, bot: { name: "x", instructions: "a".repeat(410_000) } });
    expect(() => service.preview(huge)).toThrowError("BOT_IMPORT_LIMIT");
    // Under the byte bound, the schema's own length rules still apply.
    const tooLong = JSON.stringify({
      ...pkg,
      bot: { name: "x", instructions: "a".repeat(20_000) },
    });
    expect(() => service.preview(tooLong)).toThrowError("BOT_IMPORT_INVALID");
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
    ).rejects.toMatchObject({ code: "BOT_IMPORT_DENIED" });
  });
});
