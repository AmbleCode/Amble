import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import { sanitizeSample, type StoredSample } from "./renderer-samples.js";

const EVENTS = new Set([
  "unresponsive",
  "responsive",
  "render-process-gone",
  "did-fail-load",
  "child-process-gone",
  "reload-auto",
  "reload-manual",
  "reload-failed",
  "reload-timeout",
  "window-loaded",
  "dialog-failed",
  "wait",
  "close",
  "crash-dumps-local",
  "crash-dumps-unavailable",
  "main-uncaught-exception",
  "renderer-samples",
]);
const REASONS = new Set([
  "clean-exit",
  "abnormal-exit",
  "killed",
  "crashed",
  "oom",
  "launch-failed",
  "integrity-failure",
  "memory-eviction",
]);
const ORIGINS = new Set(["uncaughtException", "unhandledRejection"]);
const PROCESS_TYPES = new Set([
  "Utility",
  "Zygote",
  "Sandbox helper",
  "GPU",
  "Pepper Plugin",
  "Pepper Plugin Broker",
  "Unknown",
]);
const MAX_CRASH_LOG_BYTES = 1024 * 1024;
const MAX_SAMPLES = 12;

export interface CrashEvent {
  event: string;
  windowId?: number;
  reason?: string;
  exitCode?: number;
  errorCode?: number;
  processType?: string;
  origin?: string;
  /** Latest renderer health samples, validated again before they are written. */
  samples?: unknown[];
}

export type CrashWriter = (entry: CrashEvent) => boolean;

// Construct records from an allowlist. Never serialize native error/details objects,
// paths, URLs, service names, renderer content or credentials, even on I/O failure.
export function createCrashLog(options: {
  directory: () => string;
  appVersion: string;
  now?: () => number;
}): CrashWriter {
  const version = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]{1,40})?$/.test(options.appVersion)
    ? options.appVersion
    : "unknown";
  return (entry) => {
    if (!EVENTS.has(entry.event)) return false;
    const numeric = (value: unknown) =>
      typeof value === "number" && Number.isSafeInteger(value) ? value : undefined;
    const samples =
      entry.event === "renderer-samples" && Array.isArray(entry.samples)
        ? entry.samples
            .slice(-MAX_SAMPLES)
            .map((sample) => sanitizeSample(sample))
            .filter((sample): sample is StoredSample => sample !== null)
        : undefined;
    const record = {
      timestamp: new Date((options.now ?? Date.now)()).toISOString(),
      appVersion: version,
      event: entry.event,
      windowId: numeric(entry.windowId),
      reason:
        entry.reason === undefined
          ? undefined
          : REASONS.has(entry.reason)
            ? entry.reason
            : "unknown",
      exitCode: numeric(entry.exitCode),
      errorCode: numeric(entry.errorCode),
      processType:
        entry.processType === undefined
          ? undefined
          : PROCESS_TYPES.has(entry.processType)
            ? entry.processType
            : "Unknown",
      samples,
      origin:
        entry.origin === undefined
          ? undefined
          : ORIGINS.has(entry.origin)
            ? entry.origin
            : "unknown",
    };
    try {
      const directory = options.directory();
      mkdirSync(directory, { recursive: true });
      const file = path.join(directory, "crash.log");
      const line = JSON.stringify(record) + "\n";
      if (existsSync(file) && statSync(file).size + Buffer.byteLength(line) > MAX_CRASH_LOG_BYTES) {
        const previous = path.join(directory, "crash.old.log");
        if (existsSync(previous)) unlinkSync(previous);
        renameSync(file, previous);
      }
      appendFileSync(file, line, { mode: 0o600 });
      return true;
    } catch {
      return false;
    }
  };
}
