import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";

export interface FastlaneLaneEnvironment {
  exists(path: string): boolean;
  join(...parts: string[]): string;
}

/**
 * fastlane evaluates a project `Fastfile` (top-level Ruby) when the CLI starts, even
 * for a built-in action. The curated registry must never run a user lane, so refuse a
 * project that ships one instead of letting the CLI load it (ADR-0021, P43-SEC-02).
 */
const PROJECT_LANE_FILES = [
  ["Fastfile"],
  ["Pluginfile"],
  ["fastlane", "Fastfile"],
  ["fastlane", "Pluginfile"],
] as const;

export function hasProjectLane(env: FastlaneLaneEnvironment, cwd: string): boolean {
  return PROJECT_LANE_FILES.some((parts) => env.exists(env.join(cwd, ...parts)));
}

export function assertNoProjectLane(env: FastlaneLaneEnvironment, cwd: string): void {
  if (!hasProjectLane(env, cwd)) return;
  throw new StoreSubmissionError(
    STORE_SUBMISSION_CODES.projectLane,
    "This project contains a fastlane lane, so Amble will not run store tools in it.",
    "Move the project's Fastfile or Pluginfile out of the way. Amble runs only its own curated actions, never a user-authored lane.",
  );
}
