import { afterEach, describe, expect, it, vi } from "vitest";
import { createStudioCheckpointController } from "./index";
import {
  mountStudioPersistenceCheckpoint,
  STUDIO_PERSISTENCE_CHANNEL,
} from "../../../app/src/features/app-development/vscode-studio/persistence";
function bus() {
  const listeners = new Set<(raw: unknown) => void>();
  return {
    subscribe(listener: (raw: unknown) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    post(raw: unknown) {
      for (const listener of listeners) listener(raw);
    },
  };
}
afterEach(() => vi.useRealTimers());
describe("controlled reload checkpoint", () => {
  it("waits for both real owner ports and keeps source data out of messages", async () => {
    const channel = bus();
    let release!: () => void;
    const flushComposerDrafts = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const flushFileDrafts = vi.fn(async () => {});
    const posted: unknown[] = [];
    const postMessage = (message: unknown) => {
      posted.push(message);
      channel.post(message);
    };
    const app = mountStudioPersistenceCheckpoint({
      sessionId: "panel",
      subscribe: channel.subscribe,
      postMessage,
      flushComposerDrafts,
      flushFileDrafts,
    });
    const extension = createStudioCheckpointController({
      sessionId: "panel",
      subscribe: channel.subscribe,
      postMessage,
    });
    const first = extension.checkpoint();
    expect(extension.checkpoint()).toBe(first);
    expect(flushFileDrafts).not.toHaveBeenCalled();
    release();
    await first;
    expect(flushFileDrafts).toHaveBeenCalledTimes(1);
    expect(posted).toEqual([
      {
        channel: STUDIO_PERSISTENCE_CHANNEL,
        version: 1,
        sessionId: "panel",
        kind: "checkpoint",
        requestId: "persist_1",
      },
      {
        channel: STUDIO_PERSISTENCE_CHANNEL,
        version: 1,
        sessionId: "panel",
        kind: "saved",
        requestId: "persist_1",
      },
    ]);
    app.dispose();
    extension.dispose();
  });
  it("keeps work on flush failure and refuses stale/replayed checkpoint messages", async () => {
    const channel = bus();
    const flushComposerDrafts = vi.fn(async () => {
      throw new Error("source text and private token");
    });
    const app = mountStudioPersistenceCheckpoint({
      sessionId: "panel",
      subscribe: channel.subscribe,
      postMessage: channel.post,
      flushComposerDrafts,
      flushFileDrafts: vi.fn(),
    });
    const extension = createStudioCheckpointController({
      sessionId: "panel",
      subscribe: channel.subscribe,
      postMessage: channel.post,
    });
    await expect(extension.checkpoint()).rejects.toMatchObject({
      code: "AMBLE_STUDIO_PERSISTENCE_FAILED",
      message: "AMBLE_STUDIO_PERSISTENCE_FAILED",
    });
    channel.post({
      channel: STUDIO_PERSISTENCE_CHANNEL,
      version: 1,
      sessionId: "panel",
      kind: "checkpoint",
      requestId: "persist_1",
    });
    channel.post({
      channel: STUDIO_PERSISTENCE_CHANNEL,
      version: 1,
      sessionId: "foreign",
      kind: "checkpoint",
      requestId: "persist_2",
    });
    expect(flushComposerDrafts).toHaveBeenCalledTimes(1);
    app.dispose();
    extension.dispose();
  });
  it("bounds reload wait and rejects pending work on disposal", async () => {
    vi.useFakeTimers();
    const channel = bus();
    const extension = createStudioCheckpointController({
      sessionId: "panel",
      subscribe: channel.subscribe,
      postMessage: vi.fn(),
      timeoutMs: 10,
    });
    const expired = expect(extension.checkpoint()).rejects.toMatchObject({
      code: "AMBLE_STUDIO_PERSISTENCE_TIMEOUT",
    });
    await vi.advanceTimersByTimeAsync(10);
    await expired;
    const disposed = expect(extension.checkpoint()).rejects.toMatchObject({
      code: "AMBLE_STUDIO_PERSISTENCE_DISPOSED",
    });
    extension.dispose();
    await disposed;
  });
});
