// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { app, type BrowserWindow, powerMonitor } from "electron";

// COMPAT(compositorWatchdog): generalized from the macOS-only
// darwinCompositorWatchdog (added v0.1.78) after a Windows GPU-helper wedge on
// 2026-11-24. Both are the same stall: the window stops producing frames while
// every process stays alive. Re-test when Electron/Chromium is upgraded.
// Diagnostic code: DESKTOP_GPU_WEDGED.

// How often the main process probes the renderer for frame production.
const FRAME_PROBE_INTERVAL_MS = 2000;
// A probed frame must arrive within this window or the probe counts as stalled.
const FRAME_PROBE_DEADLINE_MS = 300;
// Consecutive stalled probes before the watchdog restarts the GPU process (~6 s).
const FRAME_STALL_CHECKS_TO_RECOVER = 3;
// Minimum gap between GPU-process restarts.
const COMPOSITOR_RECOVERY_COOLDOWN_MS = 60_000;
// Grace period for Chromium to relaunch the GPU process before probing resumes.
const GPU_RELAUNCH_GRACE_MS = 5_000;
// Stop restarting the GPU process after this many tries without frames returning.
const MAX_CONSECUTIVE_RECOVERIES = 3;

// Resolves { producedFrame, visibilityState } for the renderer. The frame is
// requested with requestAnimationFrame; setTimeout (not vsync-driven) bounds the
// wait so the probe always resolves even when frame production has stopped.
const FRAME_PROBE_SOURCE = `new Promise((resolve) => {
  let settled = false;
  const finish = (producedFrame) => {
    if (settled) return;
    settled = true;
    resolve({ producedFrame, visibilityState: document.visibilityState });
  };
  requestAnimationFrame(() => finish(true));
  setTimeout(() => finish(false), ${FRAME_PROBE_DEADLINE_MS});
})`;

interface FrameStallState {
  stalledChecks: number;
  recovering: boolean;
  msSinceLastRecovery: number;
  consecutiveRecoveries: number;
}

export function shouldRecoverFromFrameStall(state: FrameStallState): boolean {
  return (
    state.stalledChecks >= FRAME_STALL_CHECKS_TO_RECOVER &&
    !state.recovering &&
    state.msSinceLastRecovery >= COMPOSITOR_RECOVERY_COOLDOWN_MS &&
    state.consecutiveRecoveries < MAX_CONSECUTIVE_RECOVERIES
  );
}

export interface FrameProbeGuard {
  destroyed: boolean;
  recovering: boolean;
  screenLocked: boolean;
  suspended: boolean;
  visible: boolean;
  minimized: boolean;
  focused: boolean;
}

/**
 * A visible, focused window is the only case where "no frame in 300 ms" means the compositor is
 * wedged. Minimized, occluded (unfocused), sleeping and locked windows legitimately stop drawing,
 * so probing them would restart a healthy GPU process.
 */
export function shouldProbeFrameProduction(state: FrameProbeGuard): boolean {
  return (
    !state.destroyed &&
    !state.recovering &&
    !state.screenLocked &&
    !state.suspended &&
    state.visible &&
    !state.minimized &&
    state.focused
  );
}

function findGpuProcessPid(): number | null {
  for (const metric of app.getAppMetrics()) {
    if (metric.type === "GPU") {
      return metric.pid;
    }
  }
  return null;
}

// A display-sleep transition (seen on macOS) or a wedged GPU helper (seen on
// Windows) can leave Chromium's display link stuck. The compositor then stops
// producing frames and the window looks frozen: unresponsive to clicks and keys
// even though the renderer and every process stay alive. Ctrl+R does not fix it
// because the renderer is healthy; restarting the GPU process does. This
// watchdog polls frame production and, on a sustained stall, restarts the GPU
// process so Chromium rebuilds the display link.
export function setupCompositorWatchdog(win: BrowserWindow): void {

  // Deliberately do NOT call win.webContents.setBackgroundThrottling(false) here.
  // Disabling background throttling keeps Chromium's compositor producing frames
  // continuously, which pins ProMotion displays at their max refresh rate (120Hz)
  // forever and drains the battery even while the app sits idle. The probe does
  // not need it: the visibility guards below (screen lock / isVisible /
  // isMinimized / document.visibilityState) already skip windows that legitimately
  // stop producing frames, so throttling cannot fool the probe into a false stall.
  // The freeze this watchdog targets happens while the window is visible and
  // focused (just after display wake), where background throttling never applies.

  let stalledChecks = 0;
  let recovering = false;
  let lastRecoveryAt = 0;
  let consecutiveRecoveries = 0;
  let screenLocked = false;
  let suspended = false;

  const recoverCompositor = async () => {
    recovering = true;
    lastRecoveryAt = Date.now();
    consecutiveRecoveries += 1;
    stalledChecks = 0;
    const gpuPid = findGpuProcessPid();
    console.warn(
      `[compositor-watchdog] code=DESKTOP_GPU_WEDGED Desktop window stopped producing frames; ` +
        `restarting GPU process (pid=${gpuPid ?? "unknown"}, attempt ${consecutiveRecoveries}) ` +
        `to recover`,
    );
    if (gpuPid !== null) {
      try {
        process.kill(gpuPid, "SIGKILL");
      } catch (error) {
        console.warn(
          "[compositor-watchdog] code=DESKTOP_GPU_WEDGED could not restart GPU process",
          error,
        );
      }
    }
    await new Promise((resolve) => setTimeout(resolve, GPU_RELAUNCH_GRACE_MS));
    recovering = false;
  };

  const probeFrameProduction = async () => {
    if (
      !shouldProbeFrameProduction({
        destroyed: win.isDestroyed(),
        recovering,
        screenLocked,
        suspended,
        visible: win.isVisible(),
        minimized: win.isMinimized(),
        focused: win.isFocused(),
      })
    ) {
      stalledChecks = 0;
      return;
    }

    let result: { producedFrame?: unknown; visibilityState?: unknown } | null;
    try {
      result = await win.webContents.executeJavaScript(FRAME_PROBE_SOURCE);
    } catch {
      return;
    }
    if (!result || result.visibilityState !== "visible") {
      stalledChecks = 0;
      return;
    }
    if (result.producedFrame === true) {
      stalledChecks = 0;
      consecutiveRecoveries = 0;
      return;
    }

    stalledChecks += 1;
    if (
      shouldRecoverFromFrameStall({
        stalledChecks,
        recovering,
        msSinceLastRecovery: Date.now() - lastRecoveryAt,
        consecutiveRecoveries,
      })
    ) {
      void recoverCompositor();
    }
  };

  const probeTimer = setInterval(() => void probeFrameProduction(), FRAME_PROBE_INTERVAL_MS);
  const handleScreenLocked = () => {
    screenLocked = true;
    stalledChecks = 0;
  };
  const handleScreenUnlocked = () => {
    screenLocked = false;
    stalledChecks = 0;
  };
  // A suspended machine stops drawing on purpose; do not treat the gap as a wedge.
  const handleSuspend = () => {
    suspended = true;
    stalledChecks = 0;
  };
  const handleResume = () => {
    suspended = false;
    stalledChecks = 0;
  };
  powerMonitor.on("lock-screen", handleScreenLocked);
  powerMonitor.on("unlock-screen", handleScreenUnlocked);
  powerMonitor.on("suspend", handleSuspend);
  powerMonitor.on("resume", handleResume);

  win.once("closed", () => {
    clearInterval(probeTimer);
    powerMonitor.off("lock-screen", handleScreenLocked);
    powerMonitor.off("unlock-screen", handleScreenUnlocked);
    powerMonitor.off("suspend", handleSuspend);
    powerMonitor.off("resume", handleResume);
  });
}

/** Kept for callers from releases before the Windows generalization. */
export const setupDarwinCompositorWatchdog = setupCompositorWatchdog;
