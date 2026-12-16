import type { ComputerStats } from "@getpaseo/protocol/computer-stats";
import { startSampler } from "./sampler.js";

// Sampling runs only while an app is showing the row.
const IDLE_STOP_MS = 30_000;

let sampler: ReturnType<typeof startSampler> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

export function readComputerStats(): ComputerStats {
  sampler ??= startSampler();
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    sampler?.stop();
    sampler = null;
    idleTimer = null;
  }, IDLE_STOP_MS);
  idleTimer.unref();
  return sampler.read();
}
