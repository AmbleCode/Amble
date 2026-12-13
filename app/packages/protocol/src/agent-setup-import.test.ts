import { expect, test } from "vitest";
import {
  AgentSetupScanRequestSchema,
  AgentSetupScanResponseSchema,
  AgentSetupScanResultSchema,
} from "./agent-setup-import.js";

const entry = {
  id: "a".repeat(64),
  title: "House style",
  text: "Prefer small commits.",
  source: "claude-code" as const,
  origin: { path: "CLAUDE.md", heading: "House style" },
};

test("accepts one scan of three known sources and rejects an unknown one", () => {
  expect(
    AgentSetupScanRequestSchema.safeParse({
      type: "agent.setup.scan.request",
      requestId: "r",
      sources: ["claude-code", "codex", "cursor"],
    }).success,
  ).toBe(true);
  expect(
    AgentSetupScanRequestSchema.safeParse({
      type: "agent.setup.scan.request",
      requestId: "r",
      sources: ["other"],
    }).success,
  ).toBe(false);
});

test("round-trips a bounded plan and refuses an absolute origin path", () => {
  const result = AgentSetupScanResultSchema.parse({
    sources: [
      {
        source: "claude-code",
        found: true,
        location: "~/.claude",
        memory: [entry],
        skills: [],
        skipped: [{ kind: "file", path: ".credentials.json", reason: "Not read." }],
      },
    ],
    notices: ["Only text is read."],
  });
  expect(
    AgentSetupScanResponseSchema.safeParse({
      type: "agent.setup.scan.response",
      payload: { requestId: "r", ...result },
    }).success,
  ).toBe(true);
  expect(
    AgentSetupScanResultSchema.safeParse({
      ...result,
      sources: [
        {
          ...result.sources[0]!,
          memory: [{ ...entry, origin: { ...entry.origin, path: "C:\\x" } }],
        },
      ],
    }).success,
  ).toBe(false);
});
