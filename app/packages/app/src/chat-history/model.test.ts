import { describe, expect, it } from "vitest";
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { createUserMessage } from "@/types/stream";
import {
  buildDraftChatHistoryTabTarget,
  buildSentChatHistoryTabTarget,
  chatHistorySnapshotText,
  findSentChatHistorySnapshot,
  selectEntriesAtForkBoundary,
} from "./model";

type TextAttachment = Extract<AgentAttachment, { type: "text" }>;

const snapshot: TextAttachment = {
  type: "text",
  mimeType: "text/plain",
  contextKind: "chat_history",
  title: "Chat history",
  text: "<chat-history-summary>\nChat history from a previous Amble agent.\n\nUser: hi\n</chat-history-summary>",
};

describe("chat history tab targets", () => {
  it("names the sent message and the forked conversation", () => {
    expect(
      buildSentChatHistoryTabTarget({
        agentId: "owner",
        messageId: "client-1",
        attachment: {
          ...snapshot,
          chatHistorySource: {
            agentId: "source",
            boundaryCursor: { epoch: "epoch-1", seq: 9 },
          },
        },
      }),
    ).toEqual({
      kind: "chat_history",
      snapshot: { kind: "message", agentId: "owner", messageId: "client-1" },
      source: { agentId: "source", boundaryCursor: { epoch: "epoch-1", seq: 9 } },
    });
  });

  it("opens only the snapshot for messages sent without a source", () => {
    expect(
      buildSentChatHistoryTabTarget({ agentId: "owner", messageId: "m", attachment: snapshot }),
    ).toEqual({
      kind: "chat_history",
      snapshot: { kind: "message", agentId: "owner", messageId: "m" },
    });
  });

  it("names a composer draft attachment", () => {
    expect(
      buildDraftChatHistoryTabTarget({
        kind: "chat_history",
        id: "chat_history:draft-1",
        attachment: snapshot,
        source: { serverId: "server", agentId: "source", boundaryCursor: null },
      }),
    ).toEqual({
      kind: "chat_history",
      snapshot: { kind: "draft", attachmentId: "chat_history:draft-1" },
      source: { agentId: "source", boundaryCursor: null },
    });
  });
});

describe("chat history snapshots", () => {
  it("finds the saved attachment by any identity of its message", () => {
    const message = createUserMessage({
      clientMessageId: "client-1",
      messageId: "provider-1",
      text: "Continue",
      timestamp: new Date(0),
      attachments: [snapshot],
    });

    expect(findSentChatHistorySnapshot([message], "client-1")).toBe(snapshot);
    expect(findSentChatHistorySnapshot([message], "provider-1")).toBe(snapshot);
    expect(findSentChatHistorySnapshot([message], "other")).toBeNull();
  });

  it("shows the saved text without the model wrapper", () => {
    expect(chatHistorySnapshotText(snapshot)).toBe(
      "Chat history from a previous Amble agent.\n\nUser: hi",
    );
  });
});

describe("fork boundary", () => {
  it("keeps entries at or before the boundary and refuses one that crosses it", () => {
    const entries = [
      { seqStart: 1, seqEnd: 2 },
      { seqStart: 3, seqEnd: 5 },
      { seqStart: 6, seqEnd: 6 },
    ];
    expect(selectEntriesAtForkBoundary(entries, 5)).toEqual(entries.slice(0, 2));
    expect(selectEntriesAtForkBoundary(entries, 4)).toBeNull();
  });
});
