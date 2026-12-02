import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/file-previews/device-file-save", () => ({ saveFileToDevice: vi.fn() }));

import {
  BOT_EXPORT_MAX_BYTES,
  botExportFileName,
  botExportMarkdown,
  redactSecrets,
} from "./export-bot";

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
  });
});
