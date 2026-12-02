import { describe, expect, it } from "vitest";
import {
  BotCheckpointSummarySchema,
  BotCheckpointsRequestSchema,
  BotCheckpointsResultSchema,
} from "./song-bot-checkpoints.js";
import { BotCuratorRequestSchema, BotCuratorResultSchema } from "./song-bot-curator.js";
import {
  BotImportPackageSchema,
  BotImportRequestSchema,
  BotImportResultSchema,
} from "./song-bot-import.js";

const checkpoint = {
  id: "0123456789abcdef",
  botId: "bot-1",
  createdAt: 1,
  trigger: "turn_start" as const,
  files: 3,
  bytes: 120,
};

describe("ADR-0319 checkpoint wire", () => {
  it("requires an explicit confirmation to restore", () => {
    expect(
      BotCheckpointsRequestSchema.safeParse({
        action: "restore",
        botId: "bot-1",
        checkpointId: checkpoint.id,
        confirm: false,
      }).success,
    ).toBe(false);
    expect(
      BotCheckpointsRequestSchema.safeParse({
        action: "restore",
        botId: "bot-1",
        checkpointId: checkpoint.id,
        confirm: true,
      }).success,
    ).toBe(true);
  });

  it("keeps the checkpoint list bounded", () => {
    expect(BotCheckpointSummarySchema.safeParse(checkpoint).success).toBe(true);
    expect(
      BotCheckpointsResultSchema.safeParse({
        type: "checkpoints",
        checkpoints: Array.from({ length: 51 }, () => checkpoint),
      }).success,
    ).toBe(false);
  });
});

describe("ADR-0319 curator wire", () => {
  it("accepts a preview and rejects an unknown action", () => {
    expect(BotCuratorRequestSchema.safeParse({ action: "preview" }).success).toBe(true);
    expect(BotCuratorRequestSchema.safeParse({ action: "delete_all" }).success).toBe(false);
    expect(
      BotCuratorResultSchema.safeParse({
        type: "preview",
        settings: { enabled: false, staleDays: 14, archiveDays: 30 },
        candidates: [],
        skipped: [],
      }).success,
    ).toBe(true);
  });
});

describe("ADR-0319 import wire", () => {
  it("rejects unknown package keys instead of guessing", () => {
    expect(
      BotImportPackageSchema.safeParse({
        schema: "amble.bot-package/1",
        bot: { name: "Helper" },
        extra: true,
      }).success,
    ).toBe(false);
  });

  it("accepts a draft-only preview request and result", () => {
    expect(BotImportRequestSchema.safeParse({ action: "preview", json: "{}" }).success).toBe(true);
    expect(
      BotImportResultSchema.safeParse({
        type: "draft",
        draft: {
          name: "Helper",
          instructions: "",
          schedules: [],
          skills: [],
          connections: [],
          files: [],
          excluded: [],
        },
      }).success,
    ).toBe(true);
  });
});
