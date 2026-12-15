import { expect, test } from "vitest";
import {
  AgentSetupScanRequestSchema,
  AgentSetupScanResponseSchema,
  AgentSetupScanResultSchema,
} from "./agent-setup-import.js";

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
          skills: [
            {
              id: "a".repeat(64),
              name: "team-review",
              description: "Review.",
              source: "claude-code",
              origin: { path: "C:\\x", heading: null },
              files: [{ path: "SKILL.md", content: "x" }],
              omitted: [],
              blockedReason: null,
            },
          ],
        },
      ],
    }).success,
  ).toBe(false);
});

test("a scan result carries no memory field and the schema drops one if sent", () => {
  const parsed = AgentSetupScanResultSchema.parse({
    sources: [
      {
        source: "codex",
        found: true,
        location: "~/.codex",
        memory: [{ id: "a".repeat(64), title: "t", text: "secret memory" }],
        skills: [],
        skipped: [],
      },
    ],
    notices: [],
  });
  expect(JSON.stringify(parsed)).not.toContain("memory");
  expect(
    AgentSetupScanResultSchema.safeParse({
      sources: [
        {
          source: "codex",
          found: true,
          location: "~/.codex",
          skills: [],
          skipped: [{ kind: "memory", path: "a", reason: "r" }],
        },
      ],
      notices: [],
    }).success,
  ).toBe(false);
});
