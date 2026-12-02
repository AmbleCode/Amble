import { expect, test } from "vitest";
import {
  buildCompletionDigestSummary,
  createCompletionDigestQueue,
  type CompletionDigestSummaryCopy,
  type QueuedCompletionNotification,
} from "./queue";

const copy: CompletionDigestSummaryCopy = {
  title: (count) => `${count} completions`,
  more: (count) => `+${count} more`,
  truncated: () => "Earlier completions are not shown.",
};

function completion(
  agentId: string,
  workspaceId: string,
  workspaceLabel?: string,
): QueuedCompletionNotification {
  return {
    payload: {
      title: "Agent finished",
      body: `${agentId} said something`,
      data: { serverId: "host", workspaceId, agentId, reason: "finished" },
    },
    serverId: "host",
    workspaceId,
    ...(workspaceLabel ? { workspaceLabel } : {}),
  };
}

test("a single retained completion keeps its own title, body and click destination", () => {
  const summary = buildCompletionDigestSummary(
    { entries: [completion("a1", "w1", "Amble")], truncated: false },
    copy,
  );
  expect(summary).toEqual({
    title: "Agent finished",
    body: "a1 said something",
    data: { serverId: "host", workspaceId: "w1", agentId: "a1", reason: "finished" },
    count: 1,
  });
});

test("an empty batch sends nothing", () => {
  expect(buildCompletionDigestSummary({ entries: [], truncated: false }, copy)).toBeNull();
  expect(buildCompletionDigestSummary({ entries: [], truncated: true }, copy)).toBeNull();
});

test("several completions become one summary that opens the most recent one", () => {
  const summary = buildCompletionDigestSummary(
    {
      entries: [
        completion("a1", "w1", "Amble"),
        completion("a2", "w2", "Amble web"),
        completion("a3", "w3", "Docs"),
      ],
      truncated: false,
    },
    copy,
  );
  expect(summary?.title).toBe("3 completions");
  expect(summary?.body).toBe("Amble · Amble web · Docs");
  expect(summary?.data).toEqual({
    serverId: "host",
    workspaceId: "w3",
    agentId: "a3",
    reason: "finished",
  });
  expect(summary?.count).toBe(3);
});

test("the count is completions, not distinct agents", () => {
  const summary = buildCompletionDigestSummary(
    {
      entries: [
        completion("a1", "w1", "Amble"),
        completion("a1", "w1", "Amble"),
        completion("a2", "w2", "Docs"),
      ],
      truncated: false,
    },
    copy,
  );
  expect(summary?.title).toBe("3 completions");
  expect(summary?.count).toBe(3);
  expect(summary?.body).toBe("Amble · Docs");
});

test("repeats of one workspace collapse instead of repeating its name", () => {
  const summary = buildCompletionDigestSummary(
    {
      entries: [
        completion("a1", "w1", "Amble"),
        completion("a2", "w1", "Amble"),
        completion("a3", "w1", "Amble"),
      ],
      truncated: false,
    },
    copy,
  );
  expect(summary?.title).toBe("3 completions");
  expect(summary?.body).toBe("Amble");
});

test("a fourth distinct workspace is counted as more rather than named", () => {
  const summary = buildCompletionDigestSummary(
    {
      entries: [
        completion("a1", "w1", "Amble"),
        completion("a2", "w2", "Amble web"),
        completion("a3", "w3", "Docs"),
        completion("a4", "w4", "Infra"),
      ],
      truncated: false,
    },
    copy,
  );
  expect(summary?.body).toBe("Amble · Amble web · Docs · +1 more");
  expect(summary?.count).toBe(4);
});

test("without a resolved workspace name the summary falls back to the latest body", () => {
  const summary = buildCompletionDigestSummary(
    { entries: [completion("a1", "w1"), completion("a2", "w2")], truncated: false },
    copy,
  );
  expect(summary?.body).toBe("a2 said something");
});

test("discarded completions are reported as truncation, never counted", () => {
  const summary = buildCompletionDigestSummary(
    { entries: [completion("a1", "w1", "Amble"), completion("a2", "w2", "Docs")], truncated: true },
    copy,
  );
  // Two retained completions, so the title says two even though five arrived.
  expect(summary?.title).toBe("2 completions");
  expect(summary?.count).toBe(2);
  expect(summary?.body).toBe("Amble · Docs · Earlier completions are not shown.");
});

test("one retained completion plus truncation is still a summary, not that notice", () => {
  const summary = buildCompletionDigestSummary(
    { entries: [completion("a1", "w1", "Amble")], truncated: true },
    copy,
  );
  expect(summary?.title).toBe("1 completions");
  expect(summary?.body).toBe("Amble · Earlier completions are not shown.");
  expect(summary?.data).toEqual({
    serverId: "host",
    workspaceId: "w1",
    agentId: "a1",
    reason: "finished",
  });
});

test("the queue keeps the newest entries and counts what it discarded", () => {
  const queue = createCompletionDigestQueue(2);
  queue.add(completion("a1", "w1", "Amble"));
  queue.add(completion("a2", "w2", "Docs"));
  queue.add(completion("a3", "w3", "Infra"));
  expect(queue.size).toBe(2);

  const batch = queue.drain();
  expect(batch.entries.map((entry) => entry.payload.data?.agentId)).toEqual(["a2", "a3"]);
  expect(batch.droppedCount).toBe(1);

  const summary = buildCompletionDigestSummary(
    { entries: batch.entries, truncated: batch.droppedCount > 0 },
    copy,
  );
  expect(summary?.title).toBe("2 completions");
  expect(summary?.body).toBe("Docs · Infra · Earlier completions are not shown.");

  expect(queue.size).toBe(0);
  expect(queue.drain()).toEqual({ entries: [], droppedCount: 0 });
});

test("the default capacity bounds a client that never delivers its summaries", () => {
  const queue = createCompletionDigestQueue();
  for (let index = 0; index < 250; index += 1) {
    queue.add(completion(`a${index}`, "w1", "Amble"));
  }
  expect(queue.size).toBe(50);
  expect(queue.drain().droppedCount).toBe(200);
});
