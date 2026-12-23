import { describe, expect, it } from "vitest";
import { buildToolCallPresentation } from "@/tool-calls/presentation";
import { connectorOutcomeUnknown } from "./outcome";

const failed = (toolName: string, error: unknown, extra: object = {}) => ({
  toolName,
  status: "failed",
  error,
  ...extra,
});

// hermes-conduit: connector call outcomes (apps/desktop fallback-model.test.ts, fcddfa11f7)
describe("connectorOutcomeUnknown (hermes-conduit)", () => {
  it("labels a call that may have run apart from one that failed", () => {
    expect(
      connectorOutcomeUnknown(
        failed("mcp__amble__run_bot_connection_action", "BOT_CONNECTIONS_UNKNOWN"),
      ),
    ).toBe(true);
    expect(
      connectorOutcomeUnknown(
        failed("mcp__amble__run_bot_connection_action", "BOT_CONNECTIONS_DENIED"),
      ),
    ).toBe(false);
  });

  it("keeps a plain terminal failure as an ordinary error row", () => {
    expect(connectorOutcomeUnknown(failed("terminal", { message: "boom" }))).toBe(false);
  });
});

describe("connectorOutcomeUnknown", () => {
  it.each([
    "mcp__amble__run_bot_connection_action",
    "amble.run_bot_connection_action",
    "run_bot_connection_action",
    "mcp__amble-connector-gmail__send_email",
    "amble-connector-gmail.send_email",
  ])("matches %s", (toolName) => {
    expect(connectorOutcomeUnknown(failed(toolName, "BOT_CONNECTIONS_UNKNOWN"))).toBe(true);
  });

  it("reads the code from a structured error or from the call output", () => {
    expect(
      connectorOutcomeUnknown(
        failed("mcp__amble__run_bot_connection_action", {
          structuredContent: { code: "BOT_CONNECTIONS_UNKNOWN" },
        }),
      ),
    ).toBe(true);
    expect(
      connectorOutcomeUnknown(
        failed("mcp__amble__run_bot_connection_action", null, {
          detail: {
            type: "unknown",
            input: null,
            output: { structuredContent: { code: "BOT_CONNECTIONS_UNKNOWN" } },
          },
        }),
      ),
    ).toBe(true);
  });

  it("never relabels another tool, a call that did not fail, or a call without the code", () => {
    expect(connectorOutcomeUnknown(failed("Bash", "BOT_CONNECTIONS_UNKNOWN"))).toBe(false);
    expect(
      connectorOutcomeUnknown({
        toolName: "mcp__amble__run_bot_connection_action",
        status: "completed",
        error: "BOT_CONNECTIONS_UNKNOWN",
      }),
    ).toBe(false);
    expect(
      connectorOutcomeUnknown(failed("mcp__amble__run_bot_connection_action", "timeout")),
    ).toBe(false);
  });
});

describe("the opened row of a call that may have run", () => {
  const present = (error: unknown) =>
    buildToolCallPresentation({
      toolName: "mcp__amble__run_bot_connection_action",
      status: "failed",
      error,
      resolveIcon: () => () => null,
    });

  it("leads with the check-before-retrying sentence and keeps the code", () => {
    const presentation = present("BOT_CONNECTIONS_UNKNOWN");
    expect(presentation.outcomeLabel).toBe("Outcome unknown");
    expect(presentation.errorText).toMatch(
      /^No answer came back, so this may already have happened in the app\. Check there before trying again\./,
    );
    expect(presentation.errorText).toContain("BOT_CONNECTIONS_UNKNOWN");
  });

  it("leaves every other failure as the plain error", () => {
    const presentation = present("BOT_CONNECTIONS_DENIED");
    expect(presentation.outcomeLabel).toBeUndefined();
    expect(presentation.errorText).toBe("BOT_CONNECTIONS_DENIED");
  });
});
