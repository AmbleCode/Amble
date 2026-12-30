import type { WatchReply, WatchSnapshot } from "./contract";

export interface WatchBridge {
  start(receive: (request: unknown) => Promise<WatchReply>): Promise<void>;
  publish(snapshot: WatchSnapshot): Promise<void>;
  /**
   * Ring the watch for a live call, or take the ring back with `ended`. The watch decides whether
   * background ringing is allowed.
   */
  ring?(call: {
    id: string;
    title: string;
    state: "ringing" | "active" | "ended";
    /** When the ring began, so a late delivery is ignored. */
    startedAt?: number;
    /** Which Bot's chat it is, so the watch shows that Bot's face. */
    botKey?: string;
  }): Promise<void>;
  /** Asks iOS for time to finish a waiting note after Amble leaves the front. */
  holdForPending?(pending: boolean): Promise<void>;
  stop(): void;
}

/** What the phone's native watch session reports. No credentials or conversation content. */
export interface NativeWatchStatus {
  supported: boolean;
  paired: boolean;
  installed: boolean;
  reachable: boolean;
  lastSnapshotAt: number;
}

/** The optional native module the phone settings section reads. */
export interface NativeWatchModule {
  start(): Promise<void>;
  stop(): Promise<void>;
  publish(snapshot: string): Promise<void>;
  reply(requestId: string, response: string): Promise<void>;
  getStatus(): Promise<NativeWatchStatus>;
  getProblemLog(): Promise<string>;
  exportProblemLog(): Promise<string | null>;
  clearProblemLog(): Promise<void>;
  /** Deliver a call ring/state event. The native side uses transferUserInfo. */
  ring(payload: string): Promise<void>;
  /** Hold or release background time for a waiting note. */
  holdForPending(pending: boolean): Promise<void>;
  addListener(
    event: "onRequest",
    listener: (event: { requestId: string; request: string }) => void,
  ): { remove(): void };
  addListener(event: "onStatus", listener: (event: NativeWatchStatus) => void): { remove(): void };
}
