import { describe, expect, it } from "vitest";
import { isGroupableToolCall } from "@/tool-calls/detail-level/grouping";
import type { StreamItem } from "@/types/stream";
import { retiredCardCallText } from "./model";

const shown = (component: string, value: unknown) => ({ type: "shown", component, value });

describe("an old card call", () => {
  it("reads as words wherever the provider put the result", () => {
    const envelope = shown("show_choices", {
      title: "Which?",
      options: [{ label: "Staging" }, { label: "Production" }],
    });
    for (const output of [
      envelope,
      { structuredContent: envelope },
      [{ type: "text", text: JSON.stringify(envelope) }],
    ]) {
      expect(
        retiredCardCallText("mcp__amble__show_choices", "completed", { type: "unknown", output }),
      ).toBe("Which?\n- Staging\n- Production");
    }
  });

  it("falls back to what the tool was asked when the result is unreadable", () => {
    expect(
      retiredCardCallText("show_notice", "completed", {
        type: "unknown",
        input: { title: "Done", body: "All good." },
        output: "shown",
      }),
    ).toBe("Done\nAll good.");
  });

  it("adds nothing for a pending, failed or unrelated call", () => {
    const detail = { type: "unknown", input: { title: "x" } };
    expect(retiredCardCallText("show_quote", "running", detail)).toBeNull();
    expect(retiredCardCallText("show_quote", "failed", detail)).toBeNull();
    expect(retiredCardCallText("request_login", "completed", detail)).toBeNull();
    expect(retiredCardCallText("show_quote", "completed", undefined)).toBeNull();
  });

  it("stays outside collapsed tool groups", () => {
    const item = {
      kind: "tool_call",
      payload: {
        source: "agent",
        data: {
          name: "show_table",
          status: "completed",
          detail: { type: "unknown", input: { title: "Totals" }, output: null },
        },
      },
    } as unknown as StreamItem;
    expect(isGroupableToolCall(item)).toBe(false);
  });
});
