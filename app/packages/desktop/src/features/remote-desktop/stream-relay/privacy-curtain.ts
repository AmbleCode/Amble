import type {
  StreamDesktopPrivacyCurtainAction,
  StreamDesktopPrivacyCurtainResult,
} from "@getpaseo/protocol/whole-desktop";

/**
 * Host side of Hide this computer's screen. One helper process covers the physical displays and
 * nothing else: capture keeps reading the real screen, so the viewer still sees it. The cover
 * belongs to the helper's lifetime, so every way the helper can end shows the screen again.
 *
 * Helper protocol, one line each way:
 * - stdout `covered`: every display is hidden. `denied`: nothing could be hidden.
 * - stdout `lifted`: the person at the machine dismissed it with the emergency key.
 * - stdin `release`, or stdin closing: lift the cover and exit.
 */
export interface CurtainHelperProcess {
  stdin: { write(chunk: string): unknown; end(): unknown };
  stdout: { on(event: "data", listener: (chunk: Buffer | string) => void): unknown };
  kill(): unknown;
  on(event: "exit" | "error", listener: () => void): unknown;
}

export interface PrivacyCurtain {
  request(action: StreamDesktopPrivacyCurtainAction): Promise<StreamDesktopPrivacyCurtainResult>;
  /** Lifts the cover for good; later requests start a new helper. */
  close(): void;
}

/** The daemon renews an engaged cover every few seconds; a silent daemon lets it lift by itself. */
export const PRIVACY_CURTAIN_LEASE_MS = 15_000;
const ENGAGE_TIMEOUT_MS = 5_000;

const unavailable = (): StreamDesktopPrivacyCurtainResult => ({
  status: "denied",
  code: "STREAM_UNAVAILABLE",
  reason: "unavailable",
});

export function createPrivacyCurtain(options: {
  spawnHelper(): CurtainHelperProcess;
  leaseMs?: number;
  engageTimeoutMs?: number;
}): PrivacyCurtain {
  const leaseMs = options.leaseMs ?? PRIVACY_CURTAIN_LEASE_MS;
  const engageTimeoutMs = options.engageTimeoutMs ?? ENGAGE_TIMEOUT_MS;
  let helper: CurtainHelperProcess | null = null;
  let covered = false;
  let lease: ReturnType<typeof setTimeout> | undefined;
  let engaging: Promise<StreamDesktopPrivacyCurtainResult> | null = null;
  let abandonEngage: (() => void) | null = null;

  const stop = () => {
    clearTimeout(lease);
    lease = undefined;
    covered = false;
    const child = helper;
    helper = null;
    abandonEngage?.();
    if (!child) return;
    try {
      child.stdin.write("release\n");
      child.stdin.end();
    } catch {
      /* The helper lifts the cover on its own when its input closes or it exits. */
    }
    try {
      child.kill();
    } catch {
      /* Already gone. */
    }
  };
  const renew = () => {
    clearTimeout(lease);
    lease = setTimeout(stop, leaseMs);
    lease.unref?.();
  };
  const engage = (): Promise<StreamDesktopPrivacyCurtainResult> => {
    if (covered) {
      renew();
      return Promise.resolve({ status: "applied", active: true });
    }
    if (engaging) return engaging;
    engaging = new Promise<StreamDesktopPrivacyCurtainResult>((resolve) => {
      let child: CurtainHelperProcess;
      try {
        child = options.spawnHelper();
      } catch {
        resolve(unavailable());
        return;
      }
      helper = child;
      let output = "";
      let settled = false;
      const settle = (result: StreamDesktopPrivacyCurtainResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (result.status === "applied" && result.active) {
          covered = true;
          renew();
        } else if (helper === child) stop();
        resolve(result);
      };
      const timer = setTimeout(() => settle(unavailable()), engageTimeoutMs);
      timer.unref?.();
      abandonEngage = () => settle(unavailable());
      const ended = () => {
        if (helper !== child) return;
        // A helper that ends for any reason shows the screen again; nothing is left to lift.
        helper = null;
        covered = false;
        clearTimeout(lease);
        lease = undefined;
        settle(unavailable());
      };
      child.stdout.on("data", (chunk) => {
        if (helper !== child) return;
        output += chunk.toString();
        if (output.length > 1024) output = output.slice(-256);
        let newline = output.indexOf("\n");
        while (newline >= 0) {
          const line = output.slice(0, newline).trim();
          output = output.slice(newline + 1);
          if (line === "covered") settle({ status: "applied", active: true });
          else if (line === "denied") settle(unavailable());
          else if (line === "lifted") ended();
          newline = output.indexOf("\n");
        }
      });
      child.on("error", ended);
      child.on("exit", ended);
    }).finally(() => {
      engaging = null;
      abandonEngage = null;
    });
    return engaging;
  };

  return {
    async request(action) {
      if (action === "status") return { status: "applied", active: covered };
      if (action === "release") {
        stop();
        return { status: "applied", active: false };
      }
      return engage();
    },
    close: stop,
  };
}
