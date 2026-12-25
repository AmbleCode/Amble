import { describe, expect, it } from "vitest";
import { visibleAccountHandoffMessages } from "@/features/providers/harness-experiments/presentation";
import type { NotificationItem, StreamItem } from "@/types/stream";

// Routing notices are persisted notification items whose text the host writes. The chat renders
// them through the shared notice presentation (agent-stream/view.tsx), so this checks that the
// account-handoff filter, the only presentation filter on them, never hides one.
function notice(level: NotificationItem["level"], message: string, id: string): StreamItem {
  return {
    kind: "notification",
    sourceType: "notification",
    id,
    timestamp: new Date(0),
    level,
    message,
  };
}

describe("Amble Routing chat notices", () => {
  const items = [
    notice(
      "info",
      "Key 2 (GPT) failed: rate limit, resets 3:40 PM. Switched to Key 3 (Claude).",
      "a",
    ),
    notice("info", "Returned to Key 1 (GPT), which can be used again. Left Key 3 (Claude).", "b"),
    notice(
      "info",
      "AMBLE_ROUTING_SWITCHED: Key 2 (GPT) failed: rate limit. Continued with Key 3 (Claude).",
      "e",
    ),
    notice("info", "AMBLE_ROUTING_RETURNED: Returned to Key 1 (GPT).", "f"),
    notice(
      "warning",
      "AMBLE_ROUTING_EXHAUSTED: Key 3 failed: usage. Every other entry was tried.",
      "c",
    ),
    notice("warning", "AMBLE_ROUTING_SWITCH_FAILED: Could not switch from Key 2 to Key 3.", "d"),
  ];

  it("stay visible when the account-handoff messages are hidden", () => {
    expect(visibleAccountHandoffMessages(items, false)).toBe(items);
  });

  it("do not hide a routing switch while hiding a handoff notice", () => {
    const handoff = notice("info", "AGENT_ACCOUNT_FORK: handed off", "h");
    const visible = visibleAccountHandoffMessages([handoff, ...items], false);
    expect(visible.map((item) => item.id)).toEqual(["a", "b", "e", "f", "c", "d"]);
  });
});
