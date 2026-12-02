import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import type { StoreSubmissionPlan } from "./types.js";

export interface StoreSubmissionRunnerResult {
  stdout: string;
  stderr: string;
}

export interface StoreSubmissionRunnerOptions {
  cwd?: string;
  env: Record<string, string>;
}

export type StoreSubmissionRunner = (
  command: string,
  args: string[],
  options: StoreSubmissionRunnerOptions,
) => Promise<StoreSubmissionRunnerResult>;

interface RunStoreSubmissionFacts {
  plan: StoreSubmissionPlan;
  runner: StoreSubmissionRunner;
  cwd?: string;
}

export async function runStoreSubmission({
  plan,
  runner,
  cwd,
}: RunStoreSubmissionFacts): Promise<StoreSubmissionRunnerResult> {
  if (plan.status !== "ready") {
    throw new StoreSubmissionError(STORE_SUBMISSION_CODES.notReady, plan.reason, plan.nextStep);
  }
  try {
    return await runner(plan.command.command, plan.command.args, {
      cwd,
      env: plan.command.env,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.fastlaneFailed,
      `The ${plan.platform === "ios" ? "App Store" : "Google Play"} upload failed: ${detail}`,
      "Check the store credentials and that the build is signed with the matching identity.",
    );
  }
}
