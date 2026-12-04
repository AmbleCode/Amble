import { expect, test } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import {
  botsBrowserHelpOutcome,
  botsBrowserHelpReason,
  botsCredentialHandoff,
} from "./timeline-card";

function detail(output: unknown): ToolCallDetail {
  return { type: "unknown", output } as ToolCallDetail;
}

function call(input: unknown, output: unknown = null): ToolCallDetail {
  return { type: "unknown", input, output } as ToolCallDetail;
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

test("reads the Bot's worded reason from the tool input, object or JSON text", () => {
  expect(
    botsBrowserHelpReason("mcp__amble__request_browser_help", call({ reason: "Sign in here" })),
  ).toBe("Sign in here");
  expect(
    botsBrowserHelpReason(
      "mcp__amble__request_browser_help",
      call(JSON.stringify({ reason: "  Solve the CAPTCHA  " })),
    ),
  ).toBe("Solve the CAPTCHA");
  expect(
    botsBrowserHelpReason("mcp__amble__request_browser_help", call({ reason: "   " })),
  ).toBeNull();
  // Not this tool, not this detail shape.
  expect(botsBrowserHelpReason("mcp__amble__computer_click", call({ reason: "x" }))).toBeNull();
  expect(
    botsBrowserHelpReason("mcp__amble__request_browser_help", detail({ reason: "output only" })),
  ).toBeNull();
});

test("maps the host's answer to finished help states", () => {
  const output = (status: string) => detail({ content: [], structuredContent: { status } });
  expect(
    botsBrowserHelpOutcome("mcp__amble__request_browser_help", "completed", output("handed_back")),
  ).toBe("handed_back");
  expect(
    botsBrowserHelpOutcome("mcp__amble__request_browser_help", "completed", output("expired")),
  ).toBe("expired");
  expect(
    botsBrowserHelpOutcome("mcp__amble__request_browser_help", "completed", output("cancelled")),
  ).toBe("cancelled");
  expect(
    botsBrowserHelpOutcome("mcp__amble__request_browser_help", "completed", output("interrupted")),
  ).toBe("interrupted");
  // A call still waiting has no outcome yet, and an unknown answer is not shown as one.
  expect(
    botsBrowserHelpOutcome("mcp__amble__request_browser_help", "running", output("expired")),
  ).toBeNull();
  expect(
    botsBrowserHelpOutcome("mcp__amble__request_browser_help", "completed", output("other")),
  ).toBeNull();
  // A refused call (no live channel) is an unavailable outcome with nothing to poll.
  expect(botsBrowserHelpOutcome("mcp__amble__request_browser_help", "failed", detail(null))).toBe(
    "unavailable",
  );
  expect(botsBrowserHelpOutcome("mcp__amble__request_browser_help", "canceled", detail(null))).toBe(
    "interrupted",
  );
});
