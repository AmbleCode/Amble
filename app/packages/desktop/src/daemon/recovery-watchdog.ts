import { setInterval, clearInterval } from "node:timers";

// Select the Node overload when React Native timer globals are present.
const scheduleNodeInterval: (callback: () => void, intervalMs: number) => NodeJS.Timeout =
  setInterval;

export interface DaemonRecoveryWatchdog {
  start(): void;
  stop(): Promise<void>;
}

export function createDaemonRecoveryWatchdog(input: {
  checkAndRecover: () => Promise<void>;
  onError: (error: unknown) => void;
  intervalMs?: number;
}): DaemonRecoveryWatchdog {
  let timer: ReturnType<typeof scheduleNodeInterval> | null = null;
  let inFlight: Promise<void> | null = null;
  let stopped = false;

  const tick = () => {
    if (stopped || inFlight) return;
    const recovery = Promise.resolve().then(input.checkAndRecover).catch(input.onError);
    inFlight = recovery;
    void recovery.finally(() => {
      if (inFlight === recovery) inFlight = null;
    });
  };

  return {
    start() {
      if (stopped || timer) return;
      timer = scheduleNodeInterval(tick, input.intervalMs ?? 5_000);
      timer.unref?.();
    },
    async stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
      await inFlight;
    },
  };
}
