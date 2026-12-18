import { describe, expect, it } from "vitest";
import {
  formatAgentMessage,
  formatSystemNotificationPrompt,
} from "../../../server/agent/agent-messages/index.js";
import type { AgentTimelineRow } from "../../../server/agent/agent-timeline-store-types.js";
import { formatGuestPrompt } from "../workspace-share/collab/guest-envelope.js";
import { collectPersonPromptsFromRows, extractPersonPromptsFromText } from "./history.js";

function userRow(
  seq: number,
  text: string,
  extras: Partial<AgentTimelineRow> = {},
): AgentTimelineRow {
  return {
    epoch: "ep-1",
    seq,
    turnId: `turn-${seq}`,
    timestamp: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
    item: { type: "user_message", text, clientMessageId: `msg-${seq}` },
    ...extras,
  };
}

describe("prompt-search history collector", () => {
  it("extracts person-sent messages and excludes agent-sent, scheduled, notification, system, and guest messages", () => {
    const agentMsg = formatAgentMessage({
      id: "a1",
      source: { kind: "agent-message", agentId: "worker-1", title: "Worker" },
      text: "Worker finished its task",
    });
    const notifyMsg = formatAgentMessage({
      id: "a2",
      source: { kind: "agent-notification", agentId: "child-1", event: "finished" },
      text: "Child finished",
    });
    const scheduleMsg = formatSystemNotificationPrompt("Schedule fired");
    const guestMsg = formatGuestPrompt("Guest 1", "Guest request");
    const combinedWithPerson = [
      formatAgentMessage({
        id: "a3",
        source: { kind: "agent-message", agentId: "worker-2" },
        text: "Report from worker-2",
      }),
      formatAgentMessage({
        id: "u-marked",
        source: null,
        text: "Person prompt with <paseo-system>example</paseo-system> text",
      }),
    ].join("\n");

    expect(extractPersonPromptsFromText("Fix the login test")).toEqual(["Fix the login test"]);
    expect(extractPersonPromptsFromText("<spoken-input>Deploy staging</spoken-input>")).toEqual([
      "Deploy staging",
    ]);
    expect(extractPersonPromptsFromText(agentMsg)).toEqual([]);
    expect(extractPersonPromptsFromText(notifyMsg)).toEqual([]);
    expect(extractPersonPromptsFromText(scheduleMsg)).toEqual([]);
    expect(extractPersonPromptsFromText("<paseo-system>internal wakeup</paseo-system>")).toEqual(
      [],
    );
    expect(extractPersonPromptsFromText(guestMsg)).toEqual([]);
    expect(extractPersonPromptsFromText(combinedWithPerson)).toEqual([
      "Person prompt with <paseo-system>example</paseo-system> text",
    ]);
  });

  it("collects newest-first across rows, skipping assistant rows and deduplicating client ids", () => {
    const rows: AgentTimelineRow[] = [
      userRow(1, "First prompt"),
      {
        epoch: "ep-1",
        seq: 2,
        turnId: "turn-1",
        timestamp: "2024-01-01T00:00:02.000Z",
        item: { type: "assistant_message", text: "Answer" },
      },
      userRow(
        3,
        formatAgentMessage({
          id: "agent-1",
          source: { kind: "agent-message", agentId: "bot-1" },
          text: "Sent by bot",
        }),
      ),
      userRow(4, "Second prompt"),
      userRow(5, "First prompt duplicate", {
        item: { type: "user_message", text: "First prompt duplicate", clientMessageId: "msg-1" },
      }),
    ];

    const result = collectPersonPromptsFromRows({
      agentId: "agt-1",
      workspaceId: "ws-1",
      projectId: "prj-1",
      rows,
    });

    expect(result.map((entry) => entry.text)).toEqual(["First prompt duplicate", "Second prompt"]);
    expect(result[0]).toMatchObject({ agentId: "agt-1", workspaceId: "ws-1", projectId: "prj-1" });
  });
});
