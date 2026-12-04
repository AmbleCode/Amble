import type {
  SongLiveBrowserRequest,
  SongLiveBrowserResult,
} from "@getpaseo/protocol/song-live-browser";
import type { LiveBrowserPorts, TeachRecorderStop } from "./live-browser";

const toUpdate = (result: SongLiveBrowserResult) => ({
  frame: result.frame,
  paused: result.paused === "secret",
});

/** Frame pull cadence while streaming; the host holds only the newest unacked frame. */
const PULL_INTERVAL_MS = 80;

function unavailable(): never {
  throw new Error("SONG_LIVE_UNAVAILABLE");
}

/** Builds view ports over a request function bound to one host and one bot. */
export function createLiveBrowserPorts(
  botId: string,
  rawRequest: (request: SongLiveBrowserRequest) => Promise<SongLiveBrowserResult>,
  /** COMPAT(songTeachRecorder): true only for a host that advertises it; otherwise the actions are never sent. */
  recorderSupported = false,
  /** COMPAT(songLiveBrowserHelpCancel): true only for a host that can end a waiting request. */
  cancelSupported = false,
): LiveBrowserPorts {
  // ADR-0167: the generation of the state this view last showed, sent with hand-back so a stale view
  // cannot end a newer hold. Hosts without the feature never send one, so nothing is sent.
  let seenGeneration: number | undefined;
  const request = (req: SongLiveBrowserRequest) =>
    rawRequest(req).then((result) => {
      seenGeneration = result.state.generation;
      return result;
    });
  return {
    state: () => request({ action: "state", botId }),
    async screenshot() {
      const update = toUpdate(await request({ action: "screenshot", botId }));
      return update.frame || update.paused ? update : unavailable();
    },
    async take() {
      await request({ action: "take", botId });
    },
    ...(cancelSupported
      ? {
          async cancel() {
            await request({ action: "cancel", botId });
          },
        }
      : {}),
    async release() {
      await request({
        action: "release",
        botId,
        ...(seenGeneration === undefined ? {} : { expectedGeneration: seenGeneration }),
      });
    },
    async acknowledgeRecovery() {
      await request({ action: "acknowledge", botId });
    },
    async nextFrame(signal) {
      while (!signal.aborted) {
        const result = await request({ action: "pull_frame", botId });
        if (!result.heldByYou) unavailable();
        if (result.frame) return toUpdate(result);
        if (result.paused === "secret") {
          await new Promise((resolve) => setTimeout(resolve, PULL_INTERVAL_MS * 4));
          return toUpdate(result);
        }
        await new Promise((resolve) => setTimeout(resolve, PULL_INTERVAL_MS));
      }
      return unavailable();
    },
    ackFrame(frameId) {
      void request({ action: "ack", botId, frameId }).catch(() => undefined);
    },
    async sendInput(event) {
      await request({ action: "input", botId, event });
    },
    ...(recorderSupported
      ? {
          recorder: {
            async start() {
              await request({ action: "record_start", botId });
            },
            async stop(): Promise<TeachRecorderStop> {
              const result = await request({ action: "record_stop", botId });
              if (!result.recorded) throw new Error("SONG_LIVE_UNAVAILABLE");
              return { recorded: result.recorded, draft: result.teachDraftSummary };
            },
          },
        }
      : {}),
  };
}
