import { expect, test, vi } from "vitest";
import { observeCommittedVoiceCaptions } from "./committed-captions";
import { processAgentStreamEvent, type TimelineCursor } from "@/timeline/session-stream-reducers";
import type { StreamItem } from "@/types/stream";

test("only accepted canonical commits after the current call baseline update captions", () => {
  let changed = () => {};
  let voice = {
    phase: "disabled",
    activeServerId: "host",
    activeAgentId: "agent",
    callStartedAt: null as number | null,
  };
  let state = {
    epoch: "epoch-one",
    endSeq: 5,
    items: [
      {
        kind: "assistant_message",
        text: "Previous call",
        timelineCursor: { epoch: "epoch-one", seq: 5 },
      },
    ],
  };
  const onAssistantMessage = vi.fn();
  const stop = vi.fn();
  const observer = observeCommittedVoiceCaptions({
    serverId: "host",
    read: () => state,
    voice: {
      getSnapshot: () => voice,
      subscribe(fn) {
        changed = fn;
        return stop;
      },
      onAssistantMessage,
    },
  });
  voice = { ...voice, phase: "listening", callStartedAt: 10 };
  changed();
  observer.committed("agent");
  expect(onAssistantMessage).not.toHaveBeenCalled();
  state = {
    ...state,
    endSeq: 7,
    items: [
      ...state.items,
      {
        kind: "assistant_message",
        text: "Current answer",
        timelineCursor: { epoch: "epoch-one", seq: 7 },
      },
    ],
  };
  observer.committed("agent");
  expect(onAssistantMessage).toHaveBeenLastCalledWith("host", "agent", "Current answer");
  // Rejected stale seq/epoch events do not change the canonical state.
  observer.committed("agent");
  observer.committed("another-agent");
  expect(onAssistantMessage).toHaveBeenCalledOnce();
  state = {
    epoch: "epoch-two",
    endSeq: 30,
    items: [
      {
        kind: "assistant_message",
        text: "Restored history",
        timelineCursor: { epoch: "epoch-two", seq: 30 },
      },
    ],
  };
  observer.committed("agent");
  expect(onAssistantMessage).toHaveBeenCalledOnce();
  state = {
    ...state,
    endSeq: 31,
    items: [
      ...state.items,
      {
        kind: "assistant_message",
        text: "New epoch response",
        timelineCursor: { epoch: "epoch-two", seq: 31 },
      },
    ],
  };
  observer.committed("agent");
  expect(onAssistantMessage).toHaveBeenLastCalledWith("host", "agent", "New epoch response");
  voice = { ...voice, callStartedAt: 20 };
  changed();
  observer.committed("agent");
  expect(onAssistantMessage).toHaveBeenCalledTimes(2);
  observer.dispose();
  expect(stop).toHaveBeenCalledOnce();
  observer.committed("agent");
  changed();
  expect(onAssistantMessage).toHaveBeenCalledTimes(2);
});

test("inactive or other-computer calls never consume this host's timeline", () => {
  const onAssistantMessage = vi.fn();
  const read = vi.fn(() => null);
  const observer = observeCommittedVoiceCaptions({
    serverId: "host",
    read,
    voice: {
      getSnapshot: () => ({
        phase: "listening",
        activeServerId: "other-host",
        activeAgentId: "agent",
        callStartedAt: 1,
      }),
      subscribe: () => () => {},
      onAssistantMessage,
    },
  });
  observer.committed("agent");
  expect(read).not.toHaveBeenCalled();
  expect(onAssistantMessage).not.toHaveBeenCalled();
  observer.dispose();
});

test("actual canonical reducer rejects stale sequence and epoch before voice receives captions", () => {
  let tail: StreamItem[] = [];
  let head: StreamItem[] = [];
  let cursor: TimelineCursor = { epoch: "current", startSeq: 1, endSeq: 5 };
  const onAssistantMessage = vi.fn();
  const observer = observeCommittedVoiceCaptions({
    serverId: "host",
    read: () => ({
      epoch: cursor.epoch,
      endSeq: cursor.endSeq,
      items: [...tail, ...head],
    }),
    voice: {
      getSnapshot: () => ({
        phase: "listening",
        activeServerId: "host",
        activeAgentId: "agent",
        callStartedAt: 1,
      }),
      subscribe: () => () => {},
      onAssistantMessage,
    },
  });
  const receive = (epoch: string, seq: number, text: string) => {
    const result = processAgentStreamEvent({
      currentTail: tail,
      currentHead: head,
      currentCursor: cursor,
      hasAuthoritativeBaseline: true,
      event: { type: "timeline", provider: "claude", item: { type: "assistant_message", text } },
      epoch,
      seq,
      timestamp: new Date(1000 + seq),
    });
    tail = result.tail;
    head = result.head;
    cursor = result.cursor ?? cursor;
    observer.committed("agent");
    return result;
  };
  receive("current", 6, "Current answer");
  expect(onAssistantMessage).toHaveBeenLastCalledWith("host", "agent", "Current answer");
  const staleSequence = receive("current", 5, "Old sequence must not replace captions");
  const staleEpoch = receive("retired", 99, "Old epoch must not replace captions");
  expect(staleSequence.changedHead || staleSequence.changedTail).toBe(false);
  expect(staleEpoch.changedHead || staleEpoch.changedTail).toBe(false);
  expect(onAssistantMessage).toHaveBeenCalledOnce();
  receive("current", 7, "Latest accepted answer");
  expect(onAssistantMessage).toHaveBeenLastCalledWith(
    "host",
    "agent",
    expect.stringContaining("Latest accepted answer"),
  );
  observer.dispose();
});
