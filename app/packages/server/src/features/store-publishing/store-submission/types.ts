export type StorePlatform = "ios" | "android";
export interface AndroidRelease {
  track: "internal" | "alpha" | "beta" | "production";
  releaseStatus: "draft" | "completed";
}

export interface StoreSubmissionFacts {
  platform: StorePlatform;
  appIdentifier: string | null;
  artifactPath: string | null;
  artifactExists: boolean;
  fastlaneInstalled: boolean;
  /** Resolved fastlane executable; defaults to `fastlane` on PATH. */
  fastlaneCommand?: string;
  /** Environment the resolved fastlane needs (vendored Ruby + gems). */
  fastlaneEnv?: Record<string, string>;
  credentialsPath: string | null;
  hostPlatform: NodeJS.Platform;
  track?: string;
  releaseStatus?: "draft" | "completed" | "halted" | "inProgress";
}

export interface StoreSubmissionCommand {
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd?: string;
}

export type StoreSubmissionPlan =
  | {
      status: "ready";
      platform: StorePlatform;
      summary: string;
      command: StoreSubmissionCommand;
    }
  | {
      status: "manual";
      platform: StorePlatform;
      reason: string;
      nextStep: string;
    };
