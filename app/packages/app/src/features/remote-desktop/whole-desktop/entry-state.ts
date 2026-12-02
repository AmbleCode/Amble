import type { AutoOpenTarget } from "./use-auto-open";

export type RemoteDesktopEntryState =
  | { kind: "invalid-host"; captureMode: "none"; streamIntent: null }
  | { kind: "remote-chooser"; serverId: string; captureMode: "user-choice"; streamIntent: null }
  | {
      kind: "explicit-stream";
      serverId: string;
      captureMode: "saved-intent";
      streamIntent: AutoOpenTarget;
    };

export function decideRemoteDesktopEntry(input: {
  serverId: string;
  streamIntent?: AutoOpenTarget;
}): RemoteDesktopEntryState {
  if (!input.serverId.trim())
    return { kind: "invalid-host", captureMode: "none", streamIntent: null };

  // Saved stream actions retain their exact target. The auto-open owner still
  // checks fresh availability and host access before opening a viewer.
  if (input.streamIntent)
    return {
      kind: "explicit-stream",
      serverId: input.serverId,
      captureMode: "saved-intent",
      streamIntent: input.streamIntent,
    };

  // Listing available sources never selects one or starts capture.
  return {
    kind: "remote-chooser",
    serverId: input.serverId,
    captureMode: "user-choice",
    streamIntent: null,
  };
}
