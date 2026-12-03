import type { TestEvidence } from "@/features/verification/project-tests";

/** Reuse Amble's translated check outcomes; historical unfinished/unknown runs imply no live state. */
export function verificationOutcomeCopy(status: TestEvidence["status"]) {
  switch (status) {
    case "passed":
      return { key: "workspace.git.pr.accessibility.checkStatus.passed", defaultValue: "Passed" };
    case "failed":
      return { key: "workspace.git.pr.accessibility.checkStatus.failed", defaultValue: "Failed" };
    case "cancelled":
      return {
        key: "workspace.git.pr.accessibility.checkStatus.cancelled",
        defaultValue: "Cancelled",
      };
    case "running":
    case "unknown":
      return { key: "verificationRuns.pending", defaultValue: "Result not reported" };
  }
}
