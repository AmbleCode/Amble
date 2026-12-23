// Amble: asks the Amble Desktop app that launched this daemon to update itself.
import { readAmbleEnv } from "../../../utils/amble-env.js";
import type { DaemonSelfUpdatePhase } from "./daemon-self-updater.js";

export interface DesktopUpdateResult {
  success: boolean;
  error: string | null;
  newVersion: string | null;
  /** The desktop app is quitting to install, so the daemon must not restart itself. */
  restarting: boolean;
}

export interface DesktopUpdateBridgeClient {
  update(onProgress: (phase: DaemonSelfUpdatePhase) => void): Promise<DesktopUpdateResult>;
}

const PHASES: ReadonlySet<string> = new Set(["starting", "downloading", "installing", "complete"]);

export const DESKTOP_UPDATE_UNREACHABLE_ERROR =
  "Amble Desktop on this host isn't reachable for updates. Open Amble Desktop on the host and try again.";

export function resolveDesktopUpdateBridgeClient(
  env: Readonly<NodeJS.ProcessEnv> = process.env,
  fetchImpl: typeof fetch = fetch,
): DesktopUpdateBridgeClient | null {
  const url = readAmbleEnv(env, "DESKTOP_UPDATE_BRIDGE_URL");
  const token = readAmbleEnv(env, "DESKTOP_UPDATE_BRIDGE_TOKEN");
  if (!url || !token) return null;
  // Only the loopback address the desktop app opened is ever contacted.
  const parsed = new URL(url);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1") return null;

  return {
    async update(onProgress) {
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
        });
      } catch {
        return failure(DESKTOP_UPDATE_UNREACHABLE_ERROR);
      }
      if (response.status === 409) return failure("An update is already in progress");
      if (!response.ok || !response.body) return failure(DESKTOP_UPDATE_UNREACHABLE_ERROR);

      let result: DesktopUpdateResult | null = null;
      const handle = (line: string) => {
        if (!line.trim()) return;
        let event: unknown;
        try {
          event = JSON.parse(line);
        } catch {
          return;
        }
        if (typeof event !== "object" || event === null) return;
        const e = event as Record<string, unknown>;
        if (e.kind === "phase" && typeof e.phase === "string" && PHASES.has(e.phase)) {
          onProgress(e.phase as DaemonSelfUpdatePhase);
        } else if (e.kind === "result") {
          result = {
            success: e.success === true,
            error: typeof e.error === "string" ? e.error : null,
            newVersion: typeof e.newVersion === "string" ? e.newVersion : null,
            restarting: e.restarting === true,
          };
        }
      };

      try {
        const decoder = new TextDecoder();
        let buffered = "";
        for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
          buffered += decoder.decode(chunk, { stream: true });
          const lines = buffered.split("\n");
          buffered = lines.pop() ?? "";
          lines.forEach(handle);
        }
        handle(buffered);
      } catch {
        // The app quits to install, which ends the stream. A recorded result still stands.
      }
      return result ?? failure(DESKTOP_UPDATE_UNREACHABLE_ERROR);
    },
  };
}

function failure(error: string): DesktopUpdateResult {
  return { success: false, error, newVersion: null, restarting: false };
}
