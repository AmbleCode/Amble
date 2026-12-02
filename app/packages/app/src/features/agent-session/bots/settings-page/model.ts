import type {
  SongBotAccessRequest,
  SongBotAccessResult,
  SongBotAccessSnapshot,
  SongBotConnectionMode,
} from "@getpaseo/protocol/song-connections";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import type { DotsData } from "../model";

type Mutation = Exclude<SongBotAccessRequest, { action: "access_read" }>;
/** One edit, without the revision: the model sends it against the view it was made on. */
export type BotAccessChange = Mutation extends infer Request
  ? Request extends Mutation
    ? Omit<Request, "expectedRevision">
    : never
  : never;

export interface BotAccessState {
  status: "loading" | "loaded" | "failed";
  access: SongBotAccessSnapshot | null;
  /** The change being saved; controls stay disabled until the computer answers. */
  pending: BotAccessChange | null;
  /** A diagnostic code from the last read or save. */
  error: string | null;
}

const UNAVAILABLE = "SONG_CONNECTIONS_UNAVAILABLE";
const code = (error: unknown) =>
  error instanceof Error && /^SONG_[A-Z_]+$/.test(error.message) ? error.message : UNAVAILABLE;

/** One computer's Bot settings for one mounted page. The computer owns every value shown. */
export function createBotAccessModel(ports: {
  request(request: SongBotAccessRequest): Promise<SongBotAccessResult>;
}) {
  let state: BotAccessState = { status: "loading", access: null, pending: null, error: null };
  let disposed = false;
  let generation = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<BotAccessState>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const read = async (keptError: string | null) => {
    const current = ++generation;
    try {
      const result = await ports.request({ action: "access_read" });
      if (current === generation)
        publish({ status: "loaded", access: result.access, error: keptError });
    } catch (error) {
      // A view that cannot be refreshed is never left looking current.
      if (current === generation)
        publish({ status: "failed", access: null, error: keptError ?? code(error) });
    }
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load: () => {
      if (state.pending) return Promise.resolve();
      if (state.status === "failed") publish({ status: "loading", error: null });
      return read(null);
    },
    async change(change: BotAccessChange) {
      if (disposed || state.pending || !state.access) return;
      const current = ++generation;
      publish({ pending: change, error: null });
      try {
        const result = await ports.request({
          ...change,
          expectedRevision: state.access.revision,
        } as Mutation);
        if (current === generation) publish({ access: result.access });
      } catch (error) {
        // The save may or may not have applied: show what the computer has now, send nothing again.
        await read(code(error));
      } finally {
        publish({ pending: null });
      }
    },
    /** A mounted page may be shown again after disposal in strict effects. */
    activate() {
      disposed = false;
    },
    dispose() {
      disposed = true;
      generation += 1;
      // A save in flight is abandoned with the view; a later mount reads what the computer has.
      state = { ...state, pending: null };
    },
  };
}
export type BotAccessModel = ReturnType<typeof createBotAccessModel>;

const STRICTNESS: Record<SongBotConnectionMode, number> = { off: 2, ask: 1, allowed: 0 };
/** The computer and Bot settings both apply, so the stricter one decides. */
export function effectiveBotMode(
  host: SongBotConnectionMode,
  bot: SongBotConnectionMode,
): SongBotConnectionMode {
  return STRICTNESS[host] >= STRICTNESS[bot] ? host : bot;
}

export interface BotSettingsRow {
  dotId: string;
  /** Null when this device does not know the Bot the computer holds settings for. */
  name: string | null;
  mode: SongBotConnectionMode;
  effective: SongBotConnectionMode;
  connectionsOn: number;
}

/**
 * The Bots this computer's settings are about: those that run here, those not placed on any computer
 * yet, and any other the computer already holds settings for.
 */
export function botSettingsRows(input: {
  data: DotsData;
  serverId: string;
  access: SongBotAccessSnapshot | null;
}): BotSettingsRow[] {
  const { data, serverId, access } = input;
  const saved = new Map(access?.bots.map((bot) => [bot.dotId, bot]));
  const row = (dotId: string, name: string | null): BotSettingsRow => {
    const bot = saved.get(dotId);
    const mode = bot?.mode ?? "off";
    return {
      dotId,
      name,
      mode,
      effective: effectiveBotMode(access?.host.mode ?? "off", mode),
      connectionsOn: bot?.connections.filter((entry) => entry.enabled).length ?? 0,
    };
  };
  const known = new Set(data.dots.map((dot) => dot.id));
  const local = data.dots.filter((dot) => {
    const runsOn = resolveDotComputerServerId(dot, data.chats, data.runsOn);
    return runsOn === null || runsOn === serverId || saved.has(dot.id);
  });
  return [
    ...local.map((dot) => row(dot.id, dot.name)),
    ...(access?.bots ?? [])
      .filter((bot) => !known.has(bot.dotId))
      .map((bot) => row(bot.dotId, null)),
  ];
}
