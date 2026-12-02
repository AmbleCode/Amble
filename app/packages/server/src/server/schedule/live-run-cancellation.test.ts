import { expect, test } from "vitest";
import type { AgentRunController } from "../agent/agent-prompt.js";
import type { AgentStreamEvent } from "../agent/agent-sdk-types.js";
import {
  ScheduleLiveRunAttempt,
  type ScheduleForegroundRunReceipt,
} from "./live-run-cancellation.js";

function attempt() {
  return new ScheduleLiveRunAttempt(
    {
      scheduleId: "schedule",
      runId: "run",
      agentId: "original-agent",
      workspaceId: "original-workspace",
    },
    { scheduledFor: "2026-01-01T00:00:00.000Z", startedAt: "2026-01-01T00:00:00.000Z" },
  );
}

function controller(iterator: AsyncGenerator<AgentStreamEvent>): AgentRunController {
  return {
    getAgent: () => null,
    reloadAgentSession: async () => {},
    tryRunOutOfBand: () => false,
    hasInFlightRun: () => false,
    reloadStalePluginSession: async () => {},
    streamAgent: () => iterator,
    replaceAgentRun: async () => iterator,
    steerOrReplaceActiveTurn: async () => ({ status: "inactive" }),
  };
}

function observe(
  owner: ScheduleLiveRunAttempt,
  iterator: AsyncGenerator<AgentStreamEvent>,
  clientMessageId = owner.clientMessageId,
) {
  return owner
    .controller(controller(iterator))
    .streamAgent("original-agent", "Task", { clientMessageId });
}

test.each(["turn_completed", "turn_canceled", "turn_failed"] as const)(
  "a different turn's %s cannot supply this attempt's completion",
  async (terminal) => {
    const owner = attempt();
    let receipt: ScheduleForegroundRunReceipt | undefined;
    void owner.completion.then((value) => {
      receipt = value;
      return undefined;
    });
    const stream = observe(
      owner,
      (async function* (): AsyncGenerator<AgentStreamEvent> {
        yield { type: "turn_started", provider: "codex", turnId: "original-turn" };
        if (terminal === "turn_failed") {
          yield {
            type: terminal,
            provider: "codex",
            turnId: "other-turn",
            error: "Other turn failure",
          };
        } else if (terminal === "turn_canceled") {
          yield { type: terminal, provider: "codex", turnId: "other-turn", reason: "interrupted" };
        } else {
          yield { type: terminal, provider: "codex", turnId: "other-turn" };
        }
        yield { type: "turn_completed", provider: "codex", turnId: "original-turn" };
      })(),
    );
    await stream.next();
    await stream.next();
    expect(owner.current()?.turnId).toBe("original-turn");
    expect(receipt).toBeUndefined();
    await stream.next();
    expect(await owner.completion).toEqual({
      status: "recorded",
      turnId: "original-turn",
      terminal: "turn_completed",
    });
    expect(Object.isFrozen(await owner.completion)).toBe(true);
    expect(owner.current()).toBeNull();
    await stream.return(undefined);
  },
);

test("a terminal without an accepted foreground start is unavailable", async () => {
  const owner = attempt();
  const stream = observe(
    owner,
    (async function* (): AsyncGenerator<AgentStreamEvent> {
      yield { type: "turn_completed", provider: "codex", turnId: "unowned-turn" };
    })(),
  );
  for await (const _ of stream) {
    /* Consume the existing iterator. */
  }
  expect(await owner.completion).toEqual({ status: "unavailable" });
  expect(owner.current()).toBeNull();
});

test("an iterator under another request ID cannot mint a capability or completion", async () => {
  const owner = attempt();
  const stream = observe(
    owner,
    (async function* (): AsyncGenerator<AgentStreamEvent> {
      yield { type: "turn_started", provider: "codex", turnId: "other-turn" };
      yield { type: "turn_completed", provider: "codex", turnId: "other-turn" };
    })(),
    "other-request",
  );
  for await (const _ of stream) {
    /* Consume the existing iterator. */
  }
  expect(await owner.completion).toEqual({ status: "unavailable" });
  expect(owner.current()).toBeNull();
});

test("detaching an iterator ends ownership and cannot resurrect it on a later iterator", async () => {
  const owner = attempt();
  const events = async function* (): AsyncGenerator<AgentStreamEvent> {
    yield { type: "turn_started", provider: "codex", turnId: "original-turn" };
    yield { type: "turn_completed", provider: "codex", turnId: "original-turn" };
  };
  const first = observe(owner, events());
  await first.next();
  expect(owner.current()).toBeTruthy();
  await first.return(undefined);
  expect(await owner.completion).toEqual({ status: "unavailable" });
  const later = observe(owner, events());
  for await (const _ of later) {
    /* No second ownership after disposal. */
  }
  expect(owner.current()).toBeNull();
  expect(await owner.completion).toEqual({ status: "unavailable" });
});

test("an uncorrelated terminal cannot complete an accepted turn", async () => {
  const owner = attempt();
  let receipt: ScheduleForegroundRunReceipt | undefined;
  void owner.completion.then((value) => {
    receipt = value;
    return undefined;
  });
  const stream = observe(
    owner,
    (async function* (): AsyncGenerator<AgentStreamEvent> {
      yield { type: "turn_started", provider: "codex", turnId: "original-turn" };
      yield { type: "turn_canceled", provider: "codex", reason: "interrupted" };
      yield {
        type: "turn_canceled",
        provider: "codex",
        turnId: "original-turn",
        reason: "interrupted",
      };
    })(),
  );
  await stream.next();
  await stream.next();
  expect(receipt).toBeUndefined();
  expect(owner.current()?.turnId).toBe("original-turn");
  await stream.next();
  expect(await owner.completion).toEqual({
    status: "recorded",
    turnId: "original-turn",
    terminal: "turn_canceled",
  });
  await stream.return(undefined);
});

test.each([undefined, ""])(
  "a missing or empty start ID (%j) cannot own an uncorrelated terminal or a later execution",
  async (turnId) => {
    const owner = attempt();
    const stream = observe(
      owner,
      (async function* (): AsyncGenerator<AgentStreamEvent> {
        yield { type: "turn_started", provider: "codex", turnId };
        yield { type: "turn_canceled", provider: "codex", turnId, reason: "interrupted" };
        yield { type: "turn_started", provider: "codex", turnId: "later-turn" };
        yield { type: "turn_completed", provider: "codex", turnId: "later-turn" };
      })(),
    );
    await stream.next();
    expect(owner.current()).toBeNull();
    await stream.next();
    expect(await owner.completion).toEqual({ status: "unavailable" });
    await stream.next();
    expect(owner.current()).toBeNull();
    await stream.next();
    expect(await owner.completion).toEqual({ status: "unavailable" });
    await stream.return(undefined);
  },
);

test("a genuine valid start before any terminal can establish the same open iterator's ownership", async () => {
  const owner = attempt();
  const stream = observe(
    owner,
    (async function* (): AsyncGenerator<AgentStreamEvent> {
      yield { type: "turn_started", provider: "codex" };
      yield { type: "turn_started", provider: "codex", turnId: "original-turn" };
      yield { type: "turn_completed", provider: "codex", turnId: "original-turn" };
    })(),
  );
  await stream.next();
  expect(owner.current()).toBeNull();
  await stream.next();
  expect(owner.current()?.turnId).toBe("original-turn");
  await stream.next();
  expect(await owner.completion).toEqual({
    status: "recorded",
    turnId: "original-turn",
    terminal: "turn_completed",
  });
  await stream.return(undefined);
});

test.each(["", "   "])(
  "an empty canonical terminal ID (%j) cannot settle an accepted turn",
  async (turnId) => {
    const owner = attempt();
    let receipt: ScheduleForegroundRunReceipt | undefined;
    void owner.completion.then((value) => {
      receipt = value;
      return undefined;
    });
    const stream = observe(
      owner,
      (async function* (): AsyncGenerator<AgentStreamEvent> {
        yield { type: "turn_started", provider: "codex", turnId: "original-turn" };
        yield { type: "turn_completed", provider: "codex", turnId };
        yield { type: "turn_completed", provider: "codex", turnId: "original-turn" };
      })(),
    );
    await stream.next();
    await stream.next();
    expect(receipt).toBeUndefined();
    expect(owner.current()?.turnId).toBe("original-turn");
    await stream.next();
    expect(await owner.completion).toEqual({
      status: "recorded",
      turnId: "original-turn",
      terminal: "turn_completed",
    });
    await stream.return(undefined);
  },
);
