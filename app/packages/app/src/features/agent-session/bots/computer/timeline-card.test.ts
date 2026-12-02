import { expect, test } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { botsCredentialHandoff } from "./timeline-card";

function detail(output: unknown): ToolCallDetail {
  return { type: "unknown", output } as ToolCallDetail;
}

test("recognises the host's credential hand-off and keeps its host", () => {
  expect(
    botsCredentialHandoff(
      "mcp__lyre__computer_type",
      "completed",
      detail({
        code: "BOT_ACTION_CREDENTIAL_HANDOFF",
        detail: {
          status: "owner_must_do",
          actionKind: "credential_change",
          planned: { kind: "credential_change", host: "example.com", detail: "Do it yourself." },
        },
      }),
    ),
  ).toEqual({ host: "example.com" });
});

test("an ordinary refusal is not a hand-off", () => {
  expect(
    botsCredentialHandoff(
      "mcp__lyre__computer_type",
      "completed",
      detail({
        code: "SONG_COMPUTER_APPROVAL_REQUIRED",
        detail: { status: "awaiting_owner_approval" },
      }),
    ),
  ).toBeNull();
  expect(botsCredentialHandoff("mcp__lyre__computer_type", "failed", detail({}))).toBeNull();
});

test("an error result still shows the hand-off", () => {
  expect(
    botsCredentialHandoff(
      "mcp__lyre__computer_type",
      "failed",
      detail({
        code: "BOT_ACTION_CREDENTIAL_HANDOFF",
        detail: {
          status: "owner_must_do",
          planned: { kind: "credential_change", host: "example.com" },
        },
      }),
    ),
  ).toEqual({ host: "example.com" });
});
