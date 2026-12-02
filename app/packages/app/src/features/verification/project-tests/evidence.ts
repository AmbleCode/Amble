import { Buffer } from "buffer";
import { sha256 } from "@noble/hashes/sha2.js";
import { z } from "zod";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { TEST_EVIDENCE_SCRIPT } from "./evidence-script";
import { selectedTestPath } from "./selection";

export type TestEvidenceClient = Pick<
  DaemonClient,
  "createTerminal" | "readFile" | "deleteFileEntry" | "listTerminals"
>;
export interface ContentIdentity {
  revision: string;
  content: string;
}
export interface TestFailure {
  id: string;
  label: string;
  file: string | null;
}
export interface TestEvidence {
  version: 1;
  runId: string;
  reporter: "npm-exit" | "vitest-json" | "playwright-json";
  /** Present only when the runner was restricted to this project-relative file. */
  selection?: string;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "passed" | "failed" | "cancelled" | "unknown";
  exitCode: number | null;
  counts: {
    passed: number;
    failed: number;
    skipped: number;
    total: number;
  } | null;
  failures: TestFailure[];
  before: ContentIdentity | null;
  after: ContentIdentity | null;
}
export interface TestEvidenceRun {
  runId: string;
  terminalId: string;
  path: string;
}
export function changedContentFingerprint<File extends { path: string }>(payload: {
  files: File[];
  error: unknown;
  diffTooLarge?: boolean;
}): string | null {
  if (payload.error || payload.diffTooLarge) return null;
  const serialized = JSON.stringify(
    payload.files
      .filter((file) => !EVIDENCE_FOLDER.test(file.path.replace(/\\/g, "/")))
      .sort((a, b) => a.path.localeCompare(b.path)),
  );
  if (serialized.length > 8 * 1024 * 1024) return null;
  return Buffer.from(sha256(Buffer.from(serialized))).toString("hex");
}
const MAX_BYTES = 16_384;
const EVIDENCE_FOLDER = /^\.(?:amble|lyre)\/review-evidence\//;
/** New runs write under `.amble/`; a run saved by an earlier build keeps its `.lyre/` path. */
export function isEvidencePath(path: string, runId: string): boolean {
  return (
    path === `.amble/review-evidence/${runId}.json` ||
    path === `.lyre/review-evidence/${runId}.json`
  );
}
export function supportedReporter(manifest: string): TestEvidence["reporter"] {
  try {
    const script = JSON.parse(manifest).scripts?.test?.trim();
    if (script === "vitest run") return "vitest-json";
    return script === "playwright test" ? "playwright-json" : "npm-exit";
  } catch {
    return "npm-exit";
  }
}
export async function startTestEvidence(input: {
  client: TestEvidenceClient;
  cwd: string;
  workspaceId: string;
  runId: string;
  reporter: TestEvidence["reporter"];
  identityOnly?: boolean;
  selectedFile?: string;
  selectedContentHash?: string;
}) {
  if (!/^[a-f0-9]{32}$/.test(input.runId)) throw new Error("PROJECT_TESTS_RUN_ID_INVALID");
  if (
    input.selectedFile !== undefined &&
    (selectedTestPath(input.selectedFile) !== input.selectedFile ||
      input.reporter !== "playwright-json" ||
      input.identityOnly)
  )
    throw new Error("PROJECT_TESTS_SELECTION_UNSUPPORTED");
  if (input.selectedFile && !/^[a-f0-9]{64}$/.test(input.selectedContentHash ?? ""))
    throw new Error("PROJECT_TESTS_SELECTION_UNSUPPORTED");
  const result = await input.client.createTerminal(
    input.cwd,
    input.identityOnly ? "Review content" : "Tests",
    undefined,
    {
      command: "node",
      args: [
        "-e",
        TEST_EVIDENCE_SCRIPT,
        input.runId,
        input.reporter,
        input.identityOnly ? "identity" : "test",
        ...(input.selectedFile ? [input.selectedFile, input.selectedContentHash!] : []),
      ],
      workspaceId: input.workspaceId,
    },
  );
  if (!result.terminal) throw new Error("PROJECT_TESTS_TERMINAL_UNAVAILABLE");
  return {
    runId: input.runId,
    terminalId: result.terminal.id,
    path: `.amble/review-evidence/${input.runId}.json`,
    terminal: result.terminal,
  };
}
function identity(value: unknown): ContentIdentity | null {
  if (typeof value !== "object" || !value) return null;
  const v = value as ContentIdentity;
  return typeof v.revision === "string" &&
    typeof v.content === "string" &&
    /^[a-f0-9]{40,64}$/.test(v.revision) &&
    /^[a-f0-9]{64}$/.test(v.content)
    ? { revision: v.revision, content: v.content }
    : null;
}
const timestamp = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const receiptHeader = z
  .object({
    version: z.literal(1),
    runId: z.string().regex(/^[a-f0-9]{32}$/),
    reporter: z.enum(["npm-exit", "vitest-json", "playwright-json"]),
    status: z.enum(["running", "passed", "failed", "cancelled", "unknown"]),
    startedAt: timestamp,
    finishedAt: timestamp.nullable(),
    exitCode: z.number().refine(Number.isSafeInteger).nullable(),
  })
  .refine((value) => value.status !== "passed" || value.exitCode === 0)
  .refine((value) => value.status === "running" || value.finishedAt !== null);
const testCounts = z
  .object({
    passed: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  })
  .refine((value) => value.passed + value.failed + value.skipped === value.total);
function supportedCounts(
  value: unknown,
  reporter: TestEvidence["reporter"],
): TestEvidence["counts"] {
  if (reporter === "npm-exit") return null;
  const parsed = testCounts.safeParse(value);
  return parsed.success ? parsed.data : null;
}
function safeFailureFile(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  if (
    /^(?:[\\/]|[a-z]:)/i.test(value) ||
    /[:\r\n]/.test(value) ||
    value.includes("\0") ||
    value.replace(/\\/g, "/").split("/").includes("..")
  )
    return null;
  return value;
}
function sanitizedFailures(value: unknown, status: TestEvidence["status"]): TestFailure[] {
  const failures: TestFailure[] = [];
  if (Array.isArray(value))
    for (const [index, entry] of value.slice(0, 20).entries()) {
      const candidate =
        typeof entry === "object" && entry ? (entry as Record<string, unknown>) : {};
      failures.push({
        id: `failure-${index + 1}`,
        label: `Failed check ${index + 1}`,
        file: safeFailureFile(candidate.file),
      });
    }
  if (status === "failed" && !failures.length)
    failures.push({ id: "process", label: "Test command failed", file: null });
  return failures;
}
/** Project-produced data is untrusted. Export only bounded metadata, never reporter messages/source. */
export function parseTestEvidence(bytes: Uint8Array, runId: string): TestEvidence | null {
  if (bytes.length > MAX_BYTES) return null;
  try {
    const raw: unknown = JSON.parse(Buffer.from(bytes).toString("utf8"));
    const parsed = receiptHeader.safeParse(raw);
    if (!parsed.success || parsed.data.runId !== runId) return null;
    const header = parsed.data;
    const metadata = raw as Record<string, unknown>;
    const selection =
      metadata.selection === undefined ? undefined : selectedTestPath(metadata.selection);
    if (selection === null || (selection && header.reporter !== "playwright-json")) return null;
    const counts = supportedCounts(metadata.counts, header.reporter);
    let status =
      counts && counts.failed > 0 && header.status === "passed" ? "failed" : header.status;
    if (
      header.reporter === "playwright-json" &&
      status === "passed" &&
      (!counts || counts.total === 0 || counts.passed === 0)
    )
      status = "unknown";
    return {
      ...header,
      ...(selection ? { selection } : {}),
      startedAt: new Date(header.startedAt).toISOString(),
      finishedAt: header.finishedAt ? new Date(header.finishedAt).toISOString() : null,
      status,
      counts,
      failures: sanitizedFailures(metadata.failures, status),
      before: identity(metadata.before),
      after: identity(metadata.after),
    };
  } catch {
    return null;
  }
}
export async function readTestEvidence(
  client: TestEvidenceClient,
  cwd: string,
  run: TestEvidenceRun,
) {
  if (!/^[a-f0-9]{32}$/.test(run.runId) || !isEvidencePath(run.path, run.runId)) return null;
  try {
    const file = await client.readFile(cwd, run.path, undefined, MAX_BYTES);
    return parseTestEvidence(file.bytes, run.runId);
  } catch {
    return null;
  }
}
export function evidenceFreshness(
  evidence: TestEvidence,
  current: ContentIdentity | null,
): "current" | "stale" | "unknown" {
  if (!evidence.before || !evidence.after || !current) return "unknown";
  return evidence.before.content === evidence.after.content &&
    evidence.after.content === current.content &&
    evidence.before.revision === evidence.after.revision &&
    evidence.after.revision === current.revision
    ? "current"
    : "stale";
}
export async function removeTestEvidence(
  client: TestEvidenceClient,
  cwd: string,
  run: TestEvidenceRun,
) {
  if (!/^[a-f0-9]{32}$/.test(run.runId) || !isEvidencePath(run.path, run.runId))
    throw new Error("PROJECT_TESTS_EVIDENCE_PATH_INVALID");
  // Delete only this generated exact path, through the same authorized filesystem gateway.
  const deleted = await client.deleteFileEntry({ cwd, path: run.path });
  if (deleted.error) throw new Error("PROJECT_TESTS_EVIDENCE_CLEANUP_FAILED");
}
