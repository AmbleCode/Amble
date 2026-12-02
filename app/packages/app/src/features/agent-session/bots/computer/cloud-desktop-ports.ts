import type {
  SongBotDesktopRequest,
  SongBotDesktopResult,
} from "@getpaseo/protocol/song-bot-desktop";
import type { BotCloudDesktopPort, BotDesktopStatus } from "./cloud-desktop-model";

type Request = (request: SongBotDesktopRequest) => Promise<SongBotDesktopResult>;

function expectKind<K extends SongBotDesktopResult["kind"]>(
  result: SongBotDesktopResult,
  kind: K,
): Extract<SongBotDesktopResult, { kind: K }> {
  if (result.kind !== kind) throw new Error("SONG_BOT_DESKTOP_UNAVAILABLE");
  return result as Extract<SongBotDesktopResult, { kind: K }>;
}

/** Binds the host request function to one bot. Holds no credentials or endpoints. */
export function createBotCloudDesktopPort(botId: string, request: Request): BotCloudDesktopPort {
  const status = async (action: "ensure" | "status" | "stop"): Promise<BotDesktopStatus> =>
    expectKind(await request({ action, botId }), "status").status;
  return {
    ensure: () => status("ensure"),
    status: () => status("status"),
    async open() {
      const result = expectKind(await request({ action: "open", botId }), "open");
      return result.ok ? { ok: true, url: result.url } : { ok: false, reason: result.reason };
    },
    async preview() {
      const result = expectKind(await request({ action: "preview", botId }), "preview");
      return result.frame ? { dataBase64: result.frame.dataBase64 } : null;
    },
    stop: () => status("stop"),
  };
}

const cache = new Map<string, BotCloudDesktopPort>();

/**
 * Stable port per (computer, bot): the desktop section restarts its request cycle whenever the
 * port identity changes, so it must not be rebuilt on each render. The port is stateless.
 */
export function getBotCloudDesktopPort(
  serverId: string,
  botId: string,
  request: Request,
): BotCloudDesktopPort {
  const key = JSON.stringify([serverId, botId]);
  let port = cache.get(key);
  if (!port) {
    port = createBotCloudDesktopPort(botId, request);
    cache.set(key, port);
  }
  return port;
}
