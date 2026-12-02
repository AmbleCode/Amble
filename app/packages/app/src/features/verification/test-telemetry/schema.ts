import { isTestWorkflowId, type TestWorkflowId } from "./catalog";

export const TEST_CASES = [
  "happy-path",
  "denial",
  "reconnect",
  "revocation",
  "recovery",
  "desktop",
  "compact",
  "compatibility",
  "performance",
] as const;
export const MANUAL_OUTCOMES = ["pass", "fail", "blocked", "not-run", "unsupported"] as const;
export const DIAGNOSTIC_OUTCOMES = ["completed", "partial", "failed", "unknown"] as const;
export const DESTINATIONS = [
  "library",
  "workspace",
  "activity",
  "schedules",
  "settings",
  "app-preview",
  "remote-desktop",
  "other",
] as const;
export type TestCase = (typeof TEST_CASES)[number];
export type ManualOutcome = (typeof MANUAL_OUTCOMES)[number];
export type DiagnosticOutcome = (typeof DIAGNOSTIC_OUTCOMES)[number];
export type Destination = (typeof DESTINATIONS)[number];

export type TestObservation =
  | { kind: "manual"; feature: TestWorkflowId; case: TestCase; outcome: ManualOutcome }
  | { kind: "diagnostics"; feature: "PERF-01"; outcome: DiagnosticOutcome; durationMs: number }
  | { kind: "navigation"; feature: "NAV-01"; destination: Destination }
  | {
      kind: "client-frame";
      feature: "PERF-01";
      samples: number;
      meanGapMs: number;
      maxGapMs: number;
      slowGaps: number;
      excludedGaps: number;
    }
  | {
      kind: "availability";
      feature: "PERF-01";
      source: "client-frame";
      availability: "unavailable";
    };

export const MAX_SESSION_MS = 20 * 60 * 1000;

function member<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && values.includes(value as T);
}

function number(value: unknown, maximum: number, integer = false): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= maximum &&
    (!integer || Number.isSafeInteger(value))
  );
}

/** No arbitrary strings, nested context, accessors, symbols or extra fields enter the recorder. */
export function parseTestObservation(input: unknown): TestObservation | null {
  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const prototype = Object.getPrototypeOf(input);
    if (prototype !== null && prototype !== Object.prototype) return null;
    const descriptors = Object.getOwnPropertyDescriptors(input);
    if (
      Reflect.ownKeys(input).some(
        (key) => typeof key !== "string" || !("value" in descriptors[key]!),
      )
    )
      return null;
    const value = Object.fromEntries(
      Object.entries(descriptors).map(([key, descriptor]) => [key, descriptor.value]),
    ) as Record<string, unknown>;
    const exact = (keys: string[]) =>
      Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
    if (
      value.kind === "manual" &&
      exact(["kind", "feature", "case", "outcome"]) &&
      isTestWorkflowId(value.feature) &&
      member(TEST_CASES, value.case) &&
      member(MANUAL_OUTCOMES, value.outcome)
    ) {
      return { kind: "manual", feature: value.feature, case: value.case, outcome: value.outcome };
    }
    if (
      value.kind === "diagnostics" &&
      exact(["kind", "feature", "outcome", "durationMs"]) &&
      value.feature === "PERF-01" &&
      member(DIAGNOSTIC_OUTCOMES, value.outcome) &&
      number(value.durationMs, MAX_SESSION_MS)
    ) {
      return {
        kind: "diagnostics",
        feature: "PERF-01",
        outcome: value.outcome,
        durationMs: value.durationMs,
      };
    }
    if (
      value.kind === "navigation" &&
      exact(["kind", "feature", "destination"]) &&
      value.feature === "NAV-01" &&
      member(DESTINATIONS, value.destination)
    ) {
      return { kind: "navigation", feature: "NAV-01", destination: value.destination };
    }
    if (
      value.kind === "availability" &&
      exact(["kind", "feature", "source", "availability"]) &&
      value.feature === "PERF-01" &&
      value.source === "client-frame" &&
      value.availability === "unavailable"
    ) {
      return {
        kind: "availability",
        feature: "PERF-01",
        source: "client-frame",
        availability: "unavailable",
      };
    }
    if (
      value.kind === "client-frame" &&
      exact(["kind", "feature", "samples", "meanGapMs", "maxGapMs", "slowGaps", "excludedGaps"]) &&
      value.feature === "PERF-01" &&
      number(value.samples, 100_000, true) &&
      number(value.meanGapMs, 60_000) &&
      number(value.maxGapMs, 60_000) &&
      value.meanGapMs <= value.maxGapMs &&
      number(value.slowGaps, value.samples, true) &&
      number(value.excludedGaps, 100_000, true) &&
      (value.samples > 0 ||
        (value.excludedGaps > 0 && value.meanGapMs === 0 && value.maxGapMs === 0))
    ) {
      return {
        kind: "client-frame",
        feature: "PERF-01",
        samples: value.samples,
        meanGapMs: value.meanGapMs,
        maxGapMs: value.maxGapMs,
        slowGaps: value.slowGaps,
        excludedGaps: value.excludedGaps,
      };
    }
  } catch {
    // Malformed/proxy input cannot affect the operation being observed.
  }
  return null;
}

export function isTestTelemetryBuild(input: {
  development: boolean;
  profile: boolean;
  appVersion: string | null;
}): boolean {
  return (
    input.development === true ||
    input.profile === true ||
    /^\d+\.\d+\.\d+-test(?:\.\d+)?$/.test(input.appVersion ?? "")
  );
}

/** Classify only fixed route segments; paths/parameters never enter an observation. */
export function navigationDestination(pathname: string): Destination {
  const segments = pathname.split("/").filter(Boolean);
  if (segments[0] === "h") {
    if (segments[2] === "workspace" || segments[2] === "agent") return "workspace";
    if (segments[2] === "settings") return "settings";
    if (segments.length === 2) return "library";
    return "other";
  }
  if (segments[0] === "settings") return "settings";
  if (segments[0] === "activity") return "activity";
  if (segments[0] === "schedules") return "schedules";
  if (["preview", "local-preview", "shared-app", "viewer"].includes(segments[0] ?? ""))
    return "app-preview";
  if (segments[0] === "remote-desktop") return "remote-desktop";
  if (segments[0] === "library" || segments.length === 0) return "library";
  return "other";
}
