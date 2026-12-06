import type { ProviderInstallSnapshot } from "@/desktop/host";

/**
 * Every stage the host installer can report, in order. Which of them are shown depends on
 * the flow (see `visibleInstallSteps`): hosts without the Node.js consent step keep the
 * original six rows; newer hosts report whether npm was found and ask before installing it.
 * Git is never used.
 */
export const INSTALL_STEP_IDS = [
  "computer",
  "npm",
  "consent",
  "runtime",
  "provider",
  "verify",
  "connect",
  "signin",
] as const;
export type InstallStepId = (typeof INSTALL_STEP_IDS)[number];
export type InstallStepState =
  | "pending"
  | "active"
  | "done"
  | "failed"
  | "cancelled"
  | "waiting"
  | "declined";
export interface InstallStep {
  id: InstallStepId;
  state: InstallStepState;
}
type Job = NonNullable<ProviderInstallSnapshot["job"]>;
type JobRuntime = NonNullable<Job["runtime"]>;
/** The Node.js version a system npm must provide; mirrors the host's probe. */
export const MINIMUM_NODE_VERSION = "22.19";

/** Original flow, which is also what an earlier host reports. */
const LEGACY_STEPS: readonly InstallStepId[] = [
  "computer",
  "runtime",
  "provider",
  "verify",
  "connect",
  "signin",
];
/** npm already on the computer: nothing to install or approve before the provider. */
const FOUND_STEPS: readonly InstallStepId[] = [
  "computer",
  "npm",
  "provider",
  "verify",
  "connect",
  "signin",
];
/** npm missing or unusable: ask, install it, then the provider. */
const ASKED_STEPS: readonly InstallStepId[] = INSTALL_STEP_IDS;

/**
 * Which rows to show. `consentFlow` is true when this client asked the host for the consent
 * flow. Until the host's check has finished the runtime is unknown, so only the rows that
 * apply either way are shown and the two extra rows appear once npm is found missing.
 */
export function visibleInstallSteps(input: {
  consentFlow: boolean;
  runtime: Pick<JobRuntime, "source"> | null | undefined;
}): readonly InstallStepId[] {
  if (!input.consentFlow) return LEGACY_STEPS;
  const source = input.runtime?.source;
  if (!source || source === "checking" || source === "system") return FOUND_STEPS;
  return ASKED_STEPS;
}

/** Maps the host's progress message (identical on earlier hosts) to its stage. */
export function installStageFromJob(
  job: Pick<Job, "phase" | "message"> & { runtime?: Pick<JobRuntime, "source"> | null },
): InstallStepId | null;
export function installStageFromJob(job: null | undefined): null;
export function installStageFromJob(
  job:
    | (Pick<Job, "phase" | "message"> & { runtime?: Pick<JobRuntime, "source"> | null })
    | null
    | undefined,
): InstallStepId | null {
  if (!job) return null;
  if (job.phase === "installed") return "signin";
  if (job.phase === "activating") return "connect";
  if (job.phase !== "installing") return null;
  const message = job.message;
  if (message.startsWith("Checking this computer")) return "computer";
  if (message.startsWith("Checking whether npm is installed")) return "npm";
  if (message.startsWith("Waiting for your OK")) return "consent";
  // npm was found: everything after it is the provider's own install.
  if (/^npm \S+ found on this computer/.test(message)) return "provider";
  if (/Node\.js/.test(message)) return job.runtime?.source === "system" ? "provider" : "runtime";
  if (message.startsWith("Checking the installation")) return "verify";
  if (message.startsWith("Connecting it to Amble")) return "connect";
  if (/^Installing\s/.test(message)) return "provider";
  return null;
}

const FAILURE_STAGE: Record<string, InstallStepId> = {
  PROVIDER_INSTALL_HOST_UNAVAILABLE: "computer",
  PROVIDER_INSTALL_PREFLIGHT: "computer",
  PROVIDER_INSTALL_CONFIGURATION: "computer",
  PROVIDER_INSTALL_NODE_DECLINED: "consent",
  PROVIDER_INSTALL_NODE_CONSENT_EXPIRED: "consent",
  PROVIDER_INSTALL_RUNTIME: "runtime",
  PROVIDER_INSTALL_ARCHIVE: "runtime",
  PROVIDER_INSTALL_ASSETS: "provider",
  PROVIDER_INSTALL_PACKAGE_SETUP: "provider",
  PROVIDER_INSTALL_PACKAGE_CONFLICT: "provider",
  PROVIDER_INSTALL_BINARY: "verify",
  PROVIDER_INSTALL_LAUNCH: "verify",
  PROVIDER_INSTALL_RECEIPT: "verify",
  PROVIDER_INSTALL_CHECK: "verify",
  PROVIDER_INSTALL_CHECK_TIMEOUT: "verify",
  PROVIDER_INSTALL_VERSION_CHECK: "verify",
  PROVIDER_INSTALL_ACTIVATION: "connect",
};

export function installStageFromFailure(code: string | null | undefined): InstallStepId | null {
  return (code && FAILURE_STAGE[code]) || null;
}

/** Furthest stage seen during one attempt. Polling can skip a short stage; never go backwards. */
export function furthestStage(
  previous: InstallStepId | null,
  next: InstallStepId | null,
): InstallStepId | null {
  if (!next) return previous;
  if (!previous) return next;
  return INSTALL_STEP_IDS.indexOf(next) > INSTALL_STEP_IDS.indexOf(previous) ? next : previous;
}

/**
 * Derives the visible step list. `reached` is the furthest stage observed while the attempt
 * ran; it is kept because a failed or cancelled job reports only a failure message.
 * Returns null when there is nothing truthful to show (for example a failure from before
 * this screen opened, whose code does not identify a stage).
 */
export function deriveInstallSteps(input: {
  job: (Pick<Job, "phase" | "code"> & Partial<Pick<Job, "runtime" | "consent">>) | null | undefined;
  reached: InstallStepId | null;
  consentFlow?: boolean;
}): InstallStep[] | null {
  const { job, reached } = input;
  if (!job) return null;
  const visible = visibleInstallSteps({
    consentFlow: Boolean(input.consentFlow),
    runtime: job.runtime,
  });
  let position: InstallStepId | null;
  let current: InstallStepState;
  if (job.phase === "error" || job.phase === "cancelled") {
    position = installStageFromFailure(job.code) ?? reached;
    const declined =
      job.code === "PROVIDER_INSTALL_NODE_DECLINED" ||
      job.code === "PROVIDER_INSTALL_NODE_CONSENT_EXPIRED";
    current = declined ? "declined" : job.phase === "error" ? "failed" : "cancelled";
  } else {
    position = reached ?? "computer";
    current = job.consent && position === "consent" ? "waiting" : "active";
  }
  if (!position) return null;
  // A stage the flow does not show (for example the private runtime row when npm was found)
  // is attributed to the next visible row so a failure never points at a hidden step.
  let index = visible.indexOf(position);
  if (index < 0) {
    const order = INSTALL_STEP_IDS.indexOf(position);
    index = visible.findIndex((id) => INSTALL_STEP_IDS.indexOf(id) > order);
    if (index < 0) index = visible.length - 1;
  }
  return visible.map((id, i) => ({
    id,
    state: i < index ? "done" : i === index ? current : "pending",
  }));
}
