import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/file-previews/device-file-save", () => ({ saveFileToDevice: vi.fn() }));

import {
  BOT_EXPORT_MAX_BYTES,
  BOT_SHARE_EXPORT_MAX_BYTES,
  botExportFileName,
  botExportMarkdown,
  botShareFileName,
  botSharePackage,
  redactSecrets,
} from "./export-bot";
import type { Dot } from "../model";

const dot: Dot = {
  id: "researcher",
  name: "Researcher",
  instructions: "Find sources with token=supersecret123.",
  spaceId: null,
  avatar: { emoji: "🦉", color: "#2255aa" },
  policy: { research: true, memory: true, connectedApps: false, learning: true },
};

describe("bot export", () => {
  it("contains the name and instructions only", () => {
    const markdown = botExportMarkdown({ name: "Ada", instructions: "Review pull requests." });
    expect(markdown).toContain("# Ada");
    expect(markdown).toContain("Review pull requests.");
    expect(markdown).toContain("no Spaces, computer");
  });

  it("redacts common credential shapes", () => {
    const text = "use sk-abcdefghijklmnopqrstuvwx and Bearer abcdefghijklmnop1234";
    expect(redactSecrets(text)).toBe("use [redacted] and [redacted]");
  });

  it("bounds the size and says when it truncated", () => {
    const markdown = botExportMarkdown({ name: "Big", instructions: "é".repeat(60_000) });
    expect(new TextEncoder().encode(markdown).length).toBeLessThanOrEqual(BOT_EXPORT_MAX_BYTES);
    expect(markdown).toContain("Truncated");
  });

  it("makes a safe file name", () => {
    expect(botExportFileName({ name: "../Re:search Bot?" })).toBe("Research-Bot.bot.md");
    expect(botExportFileName({ name: "" })).toBe("bot.bot.md");
    expect(botShareFileName({ name: "../Re:search Bot?" })).toBe("Research-Bot.bot.json");
  });

  it("builds a fuller share file with team, skills, tool settings and memories, secrets blanked", () => {
    const json = botSharePackage(
      dot,
      {
        dots: [dot, { ...dot, id: "writer", name: "Writer" }],
        projects: [{ id: "p", name: "Launch", spaceId: null, dotIds: ["researcher", "writer"] }],
        chats: [],
      },
      {
        skills: [{ name: "summarize", content: "Use password=hunter2 when asked." }],
        memory: [{ title: "Style", text: "Api key: abcdef123456" }],
        runSchedule: { type: "cron", expression: "0 9 * * *", timezone: "UTC" },
        connections: [{ provider: "github", name: "work" }],
      },
    );
    expect(json).not.toContain("supersecret123");
    expect(json).not.toContain("hunter2");
    expect(json).not.toContain("abcdef123456");
    const pkg = JSON.parse(json) as {
      schema: string;
      bot: { look?: { avatarEmoji?: string; avatarColor?: string } };
      schedules: Array<{ name: string; cron: string; timezone?: string }>;
      team: unknown;
      skills: unknown;
      toolSettings: {
        policy: { research: boolean };
        connections: Array<{ provider: string; name?: string }>;
      };
      memory: unknown;
    };
    expect(pkg.schema).toBe("amble.bot-package/2");
    expect(pkg.bot.look).toEqual({ avatarEmoji: "🦉", avatarColor: "#2255aa" });
    expect(pkg.schedules).toEqual([{ name: "Run schedule", cron: "0 9 * * *", timezone: "UTC" }]);
    expect(pkg.toolSettings.connections).toEqual([{ provider: "github", name: "work" }]);
    expect(pkg.team).toEqual([{ project: "Launch", bots: ["Writer"] }]);
    expect(pkg.skills).toHaveLength(1);
    expect(pkg.toolSettings.policy.research).toBe(true);
    expect(pkg.memory).toEqual([{ title: "Style", text: "[redacted]" }]);
  });

  it("bounds the share file to the strict import limit", () => {
    const json = botSharePackage(dot, undefined, {
      memory: Array.from({ length: 128 }, (_v, index) => ({
        title: `Memory ${index}`,
        text: "é".repeat(4000),
      })),
    });
    expect(new TextEncoder().encode(json).length).toBeLessThanOrEqual(BOT_SHARE_EXPORT_MAX_BYTES);
    expect(JSON.parse(json).schema).toBe("amble.bot-package/2");
  });
});
