import type { SongRuntimeCallEndedPayload } from "@getpaseo/protocol/song-runtime";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";

type CallEnded = Extract<SessionOutboundMessage, { type: "song.runtime.call-ended" }>;

/** Each attached recipient negotiates independently; the emitter retains final authorization. */
export function deliverBotsCallEnded(
  ports: {
    sources: Iterable<object>;
    supports(source?: object): boolean;
    authorize(message: CallEnded): boolean;
    emit(message: CallEnded, source?: object): void;
  },
  payload: SongRuntimeCallEndedPayload,
): void {
  const message: CallEnded = { type: "song.runtime.call-ended", payload };
  if (!ports.authorize(message)) return;
  let attached = false;
  for (const source of ports.sources) {
    attached = true;
    if (ports.supports(source)) ports.emit(message, source);
  }
  if (!attached && ports.supports()) ports.emit(message);
}
