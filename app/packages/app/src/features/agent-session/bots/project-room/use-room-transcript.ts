import { useCallback, useEffect, useRef, useState } from "react";
import type {
  RoomTranscriptEntry,
  RoomTranscriptMember,
  SongRoomTranscriptRequest,
  SongRoomTranscriptResult,
} from "@getpaseo/protocol/song-room-transcript";
import { appendOlder, classifyTranscriptError, type TranscriptFailure } from "./transcript-model";

export interface RoomTranscriptClient {
  songRoomTranscript(request: SongRoomTranscriptRequest): Promise<SongRoomTranscriptResult>;
}

export type TranscriptPhase = "loading" | "ready" | TranscriptFailure;

export interface RoomTranscriptModel {
  phase: TranscriptPhase;
  /** Newest first, as the host sends them. */
  entries: RoomTranscriptEntry[];
  members: RoomTranscriptMember[];
  hasOlder: boolean;
  loadingOlder: boolean;
  olderFailed: boolean;
  windowLimited: boolean;
  membersLimited: boolean;
  refresh(): void;
  loadOlder(): void;
}

/**
 * Reads the room's transcript from the host while `active`. One page at a time, no timer: it reads
 * when shown, when asked to refresh, and for an older page when asked. A response that arrives
 * after the room, the computer or the view changed is dropped, so one room's messages never show
 * in another. A host that refuses or cannot answer shows nothing but its reason.
 */
export function useRoomTranscript(input: {
  client: RoomTranscriptClient | null;
  projectId: string;
  active: boolean;
}): RoomTranscriptModel {
  const { client, projectId, active } = input;
  const [phase, setPhase] = useState<TranscriptPhase>("loading");
  const [entries, setEntries] = useState<RoomTranscriptEntry[]>([]);
  const [members, setMembers] = useState<RoomTranscriptMember[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [windowLimited, setWindowLimited] = useState(false);
  const [membersLimited, setMembersLimited] = useState(false);
  const generation = useRef(0);
  const olderBusy = useRef(false);

  const load = useCallback(() => {
    const mine = ++generation.current;
    olderBusy.current = false;
    setLoadingOlder(false);
    setOlderFailed(false);
    if (!client) {
      setPhase("unavailable");
      return;
    }
    setPhase("loading");
    void (async () => {
      try {
        const result = await client.songRoomTranscript({ action: "read", projectId });
        if (mine !== generation.current || result.projectId !== projectId) return;
        setEntries(result.entries);
        setMembers(result.members);
        setCursor(result.nextCursor);
        setWindowLimited(result.windowLimited);
        setMembersLimited(result.membersLimited);
        setPhase("ready");
      } catch (error) {
        if (mine !== generation.current) return;
        setEntries([]);
        setMembers([]);
        setCursor(null);
        setPhase(classifyTranscriptError(error));
      }
    })();
  }, [client, projectId]);

  useEffect(() => {
    if (!active) {
      // Hidden: nothing is read, and a read still in flight is dropped.
      generation.current += 1;
      return undefined;
    }
    load();
    return () => {
      generation.current += 1;
    };
  }, [active, load]);

  const loadOlder = useCallback(() => {
    if (!client || !cursor || olderBusy.current) return;
    olderBusy.current = true;
    const mine = generation.current;
    setLoadingOlder(true);
    setOlderFailed(false);
    void (async () => {
      try {
        const result = await client.songRoomTranscript({ action: "read", projectId, cursor });
        if (mine !== generation.current || result.projectId !== projectId) return;
        setEntries((shown) => appendOlder(shown, result.entries));
        setCursor(result.nextCursor);
        setWindowLimited((was) => was || result.windowLimited);
      } catch {
        if (mine === generation.current) setOlderFailed(true);
      } finally {
        if (mine === generation.current) {
          olderBusy.current = false;
          setLoadingOlder(false);
        }
      }
    })();
  }, [client, cursor, projectId]);

  return {
    phase,
    entries,
    members,
    hasOlder: cursor !== null,
    loadingOlder,
    olderFailed,
    windowLimited,
    membersLimited,
    refresh: load,
    loadOlder,
  };
}
