import { useCallback, useEffect, useRef, useState } from "react";
import type {
  SongTracking,
  SongTrackingInput,
  SongTrackingRequest,
  SongTrackingResult,
} from "@getpaseo/protocol/song-tracking";
import { classifyTrackingError, type TrackingFailure } from "./model";

export interface TrackingClient {
  songTracking(request: SongTrackingRequest): Promise<SongTrackingResult>;
}

export type TrackingPhase = "loading" | "ready" | "unavailable" | "denied" | "error";
/** How often the list is read again while the panel is open, so scheduled checks show up. */
export const TRACKING_REFRESH_MS = 30_000;

function failedPhase(kind: TrackingFailure): TrackingPhase {
  if (kind === "unavailable") return "unavailable";
  return kind === "errDenied" ? "denied" : "error";
}
const without = (id: string) => (list: SongTracking[]) => list.filter((entry) => entry.id !== id);

export interface TrackingsModel {
  phase: TrackingPhase;
  trackings: SongTracking[];
  /** The Tracking an action is running for, or "create". Only one runs at a time. */
  pending: string | null;
  failure: TrackingFailure | null;
  /** Set when a sign-in help request was raised (requested) or could not be (unavailable). */
  signIn: { id: string; status: "requested" | "unavailable" } | null;
  refresh(): void;
  create(input: SongTrackingInput): Promise<boolean>;
  setStatus(id: string, status: "paused" | "active"): Promise<void>;
  check(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  requestSignIn(id: string): Promise<void>;
}

export function useTrackings(client: TrackingClient, botId: string): TrackingsModel {
  const [phase, setPhase] = useState<TrackingPhase>("loading");
  const [trackings, setTrackings] = useState<SongTracking[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<TrackingFailure | null>(null);
  const [signIn, setSignIn] = useState<TrackingsModel["signIn"]>(null);
  const generation = useRef(0);
  const busy = useRef(false);

  const load = useCallback(
    (quiet: boolean) => {
      const mine = ++generation.current;
      if (!quiet) setPhase("loading");
      void (async () => {
        try {
          const result = await client.songTracking({ action: "list", botId });
          if (mine !== generation.current) return;
          if (result.type !== "list") {
            setPhase("error");
            return;
          }
          setTrackings(result.trackings.filter((entry) => entry.botId === botId));
          setPhase("ready");
        } catch (error) {
          if (mine !== generation.current) return;
          const kind = classifyTrackingError(error);
          if (quiet && kind !== "unavailable" && kind !== "errDenied") return;
          setPhase(failedPhase(kind));
        }
      })();
    },
    [client, botId],
  );

  useEffect(() => {
    load(false);
    const timer = setInterval(() => {
      if (!busy.current) load(true);
    }, TRACKING_REFRESH_MS);
    return () => {
      clearInterval(timer);
      generation.current += 1;
    };
  }, [load]);

  const replace = useCallback((next: SongTracking) => {
    setTrackings((current) =>
      current.some((entry) => entry.id === next.id)
        ? current.map((entry) => (entry.id === next.id ? next : entry))
        : [...current, next],
    );
  }, []);

  const run = useCallback(async (key: string, action: () => Promise<void>): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    generation.current += 1;
    setPending(key);
    setFailure(null);
    try {
      await action();
      return true;
    } catch (error) {
      setFailure(classifyTrackingError(error));
      return false;
    } finally {
      busy.current = false;
      setPending(null);
    }
  }, []);

  const create = useCallback(
    (input: SongTrackingInput) =>
      run("create", async () => {
        const result = await client.songTracking({ action: "create", tracking: input });
        if (result.type !== "tracking") throw new Error("SONG_TRACKING_UNAVAILABLE");
        replace(result.tracking);
      }),
    [client, replace, run],
  );
  const setStatus = useCallback(
    async (id: string, status: "paused" | "active") => {
      await run(id, async () => {
        const result = await client.songTracking({ action: "set_status", id, status });
        if (result.type !== "tracking") throw new Error("SONG_TRACKING_UNAVAILABLE");
        replace(result.tracking);
      });
    },
    [client, replace, run],
  );
  const check = useCallback(
    async (id: string) => {
      await run(id, async () => {
        setSignIn(null);
        const result = await client.songTracking({ action: "check", id });
        if (result.type !== "tracking") throw new Error("SONG_TRACKING_UNAVAILABLE");
        replace(result.tracking);
      });
    },
    [client, replace, run],
  );
  const remove = useCallback(
    async (id: string) => {
      await run(id, async () => {
        const result = await client.songTracking({ action: "remove", id });
        if (result.type !== "removed") throw new Error("SONG_TRACKING_UNAVAILABLE");
        setTrackings(without(result.id));
      });
    },
    [client, run],
  );
  const requestSignIn = useCallback(
    async (id: string) => {
      await run(id, async () => {
        const result = await client.songTracking({ action: "request_sign_in", id });
        if (result.type !== "sign_in") throw new Error("SONG_TRACKING_UNAVAILABLE");
        setSignIn({ id: result.id, status: result.status });
      });
    },
    [client, run],
  );
  const refresh = useCallback(() => load(false), [load]);

  return {
    phase,
    trackings,
    pending,
    failure,
    signIn,
    refresh,
    create,
    setStatus,
    check,
    remove,
    requestSignIn,
  };
}
