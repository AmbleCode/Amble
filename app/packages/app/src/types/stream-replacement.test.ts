import { describe, expect, it } from "vitest";
import {
  processTimelineResponse,
  type ProcessTimelineResponseInput,
} from "@/timeline/session-stream-reducers";
import {
  createUserMessage,
  replaceWithCanonicalStream,
  type CanonicalStreamReplacementInput,
  type StreamItem,
} from "./stream";

function activity(seq: number, text = `Work ${seq}`): StreamItem {
  return {
    kind: "assistant_message",
    id: `activity-${seq}`,
    messageId: `activity-${seq}`,
    text,
    timestamp: new Date(seq),
    timelineCursor: { epoch: "epoch", seq, anchorSeq: seq },
  };
}

function replace(overrides: Partial<CanonicalStreamReplacementInput>) {
  return replaceWithCanonicalStream({
    canonical: [],
    previousTail: [],
    previousHead: [],
    sendingClientMessageIds: [],
    preserveContinuity: true,
    canonicalCoverage: { epoch: "epoch", endSeq: 100 },
    ...overrides,
  });
}

describe("local prompt position when returning to a conversation", () => {
  const prompt = createUserMessage({
    clientMessageId: "local-prompt",
    text: "Please inspect this file",
    // The client clock must not order the prompt after host activity.
    timestamp: new Date(999_999),
    attachments: [
      { type: "text", mimeType: "text/plain", title: "file.txt", text: "saved context" },
    ],
  });

  it.each(["tail", "head"] as const)(
    "keeps a %s prompt before the activity that already followed it",
    (lane) => {
      const response = activity(2);
      const newer = activity(3);
      const result = replace({
        previousTail: lane === "tail" ? [prompt, response] : [],
        previousHead: lane === "head" ? [prompt, response] : [],
        canonical: [response, newer],
      });
      expect(result.tail).toEqual([prompt, response, newer]);
      expect(result.tail[0]).toBe(prompt);
      expect(result.head).toEqual([]);
      expect(result.acknowledgedClientMessageIds).toEqual([]);
    },
  );

  it("keeps a prompt before a bounded page newer than its known following activity", () => {
    const newest = activity(100);
    const result = replace({ previousTail: [prompt, activity(2)], canonical: [newest] });
    expect(result.tail).toEqual([prompt, newest]);
    const refreshed = replace({ previousTail: result.tail, canonical: [newest, activity(101)] });
    expect(refreshed.tail).toEqual([prompt, newest, activity(101)]);
  });

  it("retains multiple prompt positions without sorting by device timestamps", () => {
    const second = createUserMessage({
      clientMessageId: "second",
      text: "Continue",
      timestamp: new Date(0),
    });
    const firstResponse = activity(2);
    const secondResponse = activity(4);
    const result = replace({
      previousTail: [prompt, firstResponse, second, secondResponse],
      canonical: [firstResponse, secondResponse, activity(5)],
      sendingClientMessageIds: [prompt.clientMessageId!],
    });
    expect(result.tail).toEqual([prompt, firstResponse, second, secondResponse, activity(5)]);
  });

  it("keeps a newly sent prompt at the end when no later activity is known", () => {
    const response = activity(2);
    expect(replace({ previousTail: [response, prompt], canonical: [response] }).tail).toEqual([
      response,
      prompt,
    ]);
    const result = replace({ previousHead: [prompt], canonical: [response] });
    expect(result.tail).toEqual([response]);
    expect(result.head).toEqual([prompt]);
  });

  it("does not carry positional anchors across a destructive epoch replacement", () => {
    const newerEpoch = {
      ...activity(2),
      timelineCursor: { epoch: "new-epoch", seq: 2, anchorSeq: 2 },
    };
    const input = {
      previousTail: [prompt, activity(2)],
      canonical: [newerEpoch],
      preserveContinuity: false,
      canonicalCoverage: { epoch: "new-epoch", endSeq: 2 },
    };
    expect(replace(input).tail).toEqual([newerEpoch]);
    expect(replace({ ...input, sendingClientMessageIds: [prompt.clientMessageId!] }).tail).toEqual([
      newerEpoch,
      prompt,
    ]);
  });

  it("reconciles an older-host echo once and preserves local attachments", () => {
    const response = activity(2);
    const refreshed = replace({ previousTail: [prompt, response], canonical: [response] });
    const canonicalPrompt = createUserMessage({
      messageId: "legacy-provider-id",
      text: prompt.text,
      timestamp: new Date(1),
      timelineCursor: { epoch: "epoch", seq: 1, anchorSeq: 1 },
    });
    const result = replace({
      previousTail: refreshed.tail,
      canonical: [canonicalPrompt, response],
    });
    expect(result.tail).toHaveLength(2);
    expect(result.tail[0]).toMatchObject({
      id: prompt.id,
      attachments: prompt.attachments,
      timelineCursor: canonicalPrompt.timelineCursor,
    });
    expect(result.acknowledgedClientMessageIds).toEqual([prompt.clientMessageId]);
  });

  it.each(["tail", "head"] as const)(
    "preserves the %s prompt through refresh and older-page reconciliation",
    (lane) => {
      const input: ProcessTimelineResponseInput = {
        currentTail: lane === "tail" ? [prompt, activity(2)] : [],
        currentHead: lane === "head" ? [prompt, activity(2)] : [],
        currentCursor: { epoch: "epoch", startSeq: 2, endSeq: 2 },
        sendingClientMessageIds: [],
        isInitializing: false,
        hasActiveInitDeferred: false,
        initRequestDirection: "tail",
        payload: {
          agentId: "agent",
          direction: "tail",
          projection: "projected",
          reset: true,
          epoch: "epoch",
          window: { minSeq: 1, maxSeq: 3, nextSeq: 4 },
          startCursor: { seq: 2 },
          endCursor: { seq: 3 },
          hasOlder: true,
          hasNewer: false,
          error: null,
          entries: [2, 3].map((seq) => ({
            seqStart: seq,
            seqEnd: seq,
            provider: "codex",
            item: {
              type: "assistant_message" as const,
              messageId: `activity-${seq}`,
              text: `Work ${seq}`,
            },
            timestamp: new Date(seq).toISOString(),
          })),
        },
      };
      const refreshed = processTimelineResponse(input);
      expect(refreshed.commit).toBe("apply");
      expect(
        [...refreshed.tail, ...refreshed.head].filter((item) => item.kind === "user_message"),
      ).toEqual([prompt]);
      expect(refreshed.tail[0]).toBe(prompt);
      const older = processTimelineResponse({
        ...input,
        currentTail: refreshed.tail,
        currentHead: refreshed.head,
        currentCursor: refreshed.cursor ?? undefined,
        payload: {
          ...input.payload,
          direction: "before",
          reset: false,
          startCursor: { seq: 1 },
          endCursor: { seq: 1 },
          hasOlder: false,
          entries: [
            {
              seqStart: 1,
              seqEnd: 1,
              provider: "codex",
              timestamp: new Date(1).toISOString(),
              item: { type: "user_message", messageId: "legacy-provider-id", text: prompt.text },
            },
          ],
        },
      });
      const prompts = [...older.tail, ...older.head].filter((item) => item.kind === "user_message");
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toMatchObject({
        id: prompt.id,
        attachments: prompt.attachments,
        timelineCursor: { epoch: "epoch", seq: 1, anchorSeq: 1 },
      });
      expect(older.tail[0]).toBe(prompts[0]);
    },
  );
});
