import { randomUUID } from "node:crypto";
import type {
  StreamAppLaunchResult,
  StreamResolvedAppLaunchDocument,
} from "@getpaseo/protocol/remote-desktop";
import type {
  StreamEngineLaunchRequest,
  StreamEngineLaunchResponse,
} from "@getpaseo/protocol/stream-engine";

/** Bounded correlation owned by one registered desktop engine. */
export class AppLaunchRequests {
  private readonly pending = new Map<string, (result: StreamAppLaunchResult) => void>();
  private readonly sources = new Map<string, Promise<StreamAppLaunchResult>>();
  constructor(private readonly send: (message: StreamEngineLaunchRequest) => void) {}

  launch(
    sourceId: string,
    document?: StreamResolvedAppLaunchDocument,
  ): Promise<StreamAppLaunchResult> {
    const resolvedDocument = document ? { ...document } : undefined;
    const launchKey = JSON.stringify([
      sourceId,
      resolvedDocument?.projectId,
      resolvedDocument?.kind,
      resolvedDocument?.projectRoot,
      resolvedDocument?.absolutePath,
    ]);
    const existing = this.sources.get(launchKey);
    if (existing) return existing;
    if (this.pending.size >= 8)
      return Promise.resolve({ status: "denied", code: "STREAM_UNAVAILABLE" });
    const requestId = randomUUID();
    const result = new Promise<StreamAppLaunchResult>((resolve) => {
      const finish = (outcome: StreamAppLaunchResult) => {
        clearTimeout(timer);
        this.pending.delete(requestId);
        resolve(outcome);
      };
      const timer = setTimeout(
        () => finish({ status: "denied", code: "STREAM_UNAVAILABLE" }),
        15_000,
      );
      timer.unref?.();
      this.pending.set(requestId, finish);
      try {
        this.send({
          type: "stream.engine.launch.request",
          requestId,
          sourceId,
          ...(resolvedDocument ? { resolvedDocument } : {}),
        });
      } catch {
        finish({ status: "denied", code: "STREAM_UNAVAILABLE" });
      }
    });
    this.sources.set(launchKey, result);
    void result.finally(() => {
      if (this.sources.get(launchKey) === result) this.sources.delete(launchKey);
    });
    return result;
  }

  respond(message: StreamEngineLaunchResponse): void {
    this.pending.get(message.payload.requestId)?.(message.payload.result);
  }

  dispose(): void {
    for (const finish of this.pending.values())
      finish({ status: "denied", code: "STREAM_UNAVAILABLE" });
  }
}
