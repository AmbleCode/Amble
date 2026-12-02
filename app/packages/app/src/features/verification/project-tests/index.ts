export { detectTestCommand } from "./detect";
export type { DeclaredTestCommand } from "./detect";
export { PROJECT_TESTS_TERMINAL_NAME, runProjectTests } from "./run";
export type { ProjectTestsClient } from "./run";
export { selectedTestPath } from "./selection";
export {
  startTestEvidence,
  readTestEvidence,
  removeTestEvidence,
  supportedReporter,
  parseTestEvidence,
  evidenceFreshness,
  isEvidencePath,
  changedContentFingerprint,
} from "./evidence";
export type {
  TestEvidence,
  TestEvidenceClient,
  TestEvidenceRun,
  TestFailure,
  ContentIdentity,
} from "./evidence";
export { useTestEvidenceStore, testEvidenceKey } from "./store";
export type { TestEvidenceScope, TestEvidenceRecord } from "./store";
