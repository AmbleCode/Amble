import { randomUUID } from "node:crypto";
import { realpath } from "node:fs/promises";
import {
  ConnectedBuildReceiptSchema,
  type ConnectedBuildReceipt,
} from "@getpaseo/protocol/connected-build";
import {
  NATIVE_ARTIFACT_EXPORT_LIMITS,
  NativeArtifactExportRequestSchema,
  NativeArtifactExportReceiptSchema,
  type NativeArtifactExportRequest,
  type NativeArtifactExportResult,
  type NativeArtifactExportInspection,
  type NativeArtifactExportJob,
  type NativeArtifactExportSelection,
  type NativeArtifactExportMethod,
} from "@getpaseo/protocol/native-artifact-export";
import { NativeArtifactExportArtifactGateway, inspectExportArtifact } from "./artifacts.js";
import {
  NativeArtifactExportJournal,
  NativeArtifactExportError,
  assertExportAuthority,
  fail,
  type StoredExportJob,
} from "./storage.js";
import type {
  IosArtifactExportPort,
  NativeArtifactExportAuthority,
  NativeArtifactExportWorkspace,
  ResolvedIosArtifactExportContext,
} from "./types.js";
import { createNativeBuildTimeline } from "../../app-development/native-app-preview/index.js";

export interface NativeArtifactExportServiceOptions {
  serverId: string;
  directory: string;
  resolveWorkspace(workspaceId: string): Promise<NativeArtifactExportWorkspace | null>;
  resolveSelection(
    workspaceId: string,
    targetId: string,
    authority?: NativeArtifactExportAuthority,
  ): Promise<{ selection: NativeArtifactExportSelection; projectPath: string } | null>;
  verifyTargetReceipt(
    input: { workspaceId: string; receipt: ConnectedBuildReceipt },
    authority: NativeArtifactExportAuthority,
  ): Promise<ConnectedBuildReceipt>;
  acquireMutation(workspaceId: string, signal: AbortSignal): Promise<() => void>;
  /** Construct per originating Session, using its incumbent StoreSubmissionSession. */
  exporter(authority: NativeArtifactExportAuthority): IosArtifactExportPort;
  artifactGateway?: NativeArtifactExportArtifactGateway;
  now?: () => number;
}
interface Review {
  principalId: string;
  context: ResolvedIosArtifactExportContext;
  inspection: NativeArtifactExportInspection;
}
interface RunningJob {
  record: StoredExportJob;
  controller: AbortController;
  task: Promise<void>;
}
export class NativeArtifactExportService {
  private readonly reviews = new Map<string, Review>();
  private readonly running = new Map<string, RunningJob>();
  private pendingReviews = 0;
  private readonly starting = new Map<string, Promise<NativeArtifactExportResult>>();
  private readonly journal: NativeArtifactExportJournal;
  private readonly gateway: NativeArtifactExportArtifactGateway;
  private readonly lifetime = new AbortController();
  private readonly now: () => number;
  constructor(private readonly options: NativeArtifactExportServiceOptions) {
    this.journal = new NativeArtifactExportJournal(options.directory);
    this.gateway = options.artifactGateway ?? new NativeArtifactExportArtifactGateway();
    this.now = options.now ?? Date.now;
  }
  async resolveContext(
    input: {
      workspaceId: string;
      targetId: string;
      method: NativeArtifactExportMethod;
      sourceReceipt: ConnectedBuildReceipt;
    },
    authority: NativeArtifactExportAuthority,
  ): Promise<ResolvedIosArtifactExportContext> {
    await assertExportAuthority(authority);
    const workspace = await this.options.resolveWorkspace(input.workspaceId);
    if (
      !workspace ||
      workspace.workspaceId !== input.workspaceId ||
      input.sourceReceipt.target.serverId !== this.options.serverId ||
      input.sourceReceipt.target.workspaceId !== workspace.workspaceId ||
      input.sourceReceipt.target.projectId !== workspace.projectId
    )
      fail("NATIVE_EXPORT_TARGET_CHANGED");
    if ((await realpath(workspace.root)) !== workspace.root) fail("NATIVE_EXPORT_TARGET_CHANGED");
    const selected = await this.options.resolveSelection(
      input.workspaceId,
      input.targetId,
      authority,
    );
    if (!selected || selected.selection.nativeTargetId !== input.targetId)
      fail("NATIVE_EXPORT_TARGET_CHANGED");
    const receipt = ConnectedBuildReceiptSchema.parse(
      await this.options.verifyTargetReceipt(
        { workspaceId: input.workspaceId, receipt: input.sourceReceipt },
        authority,
      ),
    );
    if (
      JSON.stringify(receipt) !==
      JSON.stringify(ConnectedBuildReceiptSchema.parse(input.sourceReceipt))
    )
      fail("NATIVE_EXPORT_SOURCE_CHANGED");
    await assertExportAuthority(authority);
    const signal = AbortSignal.any([authority.signal, this.lifetime.signal]);
    return {
      scope: { source: receipt.source, target: receipt.target, nativeTargetId: input.targetId },
      workspace: { root: workspace.root, revision: workspace.revision },
      sourceReceipt: receipt,
      verifiedSourceDigest: receipt.digest,
      selection: selected.selection,
      projectPath: selected.projectPath,
      method: input.method,
      signal,
      current: () => !signal.aborted && authority.current(),
      authorize: async () => {
        if (signal.aborted || !authority.current() || !(await authority.authorize())) return false;
        const latest = await this.options.resolveWorkspace(input.workspaceId);
        const selection = await this.options.resolveSelection(
          input.workspaceId,
          input.targetId,
          authority,
        );
        return (
          !signal.aborted &&
          authority.current() &&
          Boolean(
            latest &&
            latest.projectId === workspace.projectId &&
            latest.root === workspace.root &&
            latest.revision === workspace.revision &&
            selection &&
            JSON.stringify(selection) === JSON.stringify(selected),
          )
        );
      },
    };
  }
  private async admittedRecord(
    authority: NativeArtifactExportAuthority,
    workspaceId: string,
    operationId: string,
  ): Promise<StoredExportJob> {
    await assertExportAuthority(authority);
    const record =
      this.running.get(operationId)?.record ??
      (await this.journal.read(authority.principalId, operationId));
    const workspace = await this.options.resolveWorkspace(workspaceId);
    if (
      !record ||
      record.principalId !== authority.principalId ||
      record.workspaceId !== workspaceId ||
      !workspace ||
      record.projectId !== workspace.projectId ||
      record.root !== workspace.root ||
      record.workspaceRevision !== workspace.revision ||
      (await realpath(workspace.root)) !== record.root
    )
      fail("NATIVE_EXPORT_DENIED");
    await assertExportAuthority(authority);
    return record;
  }
  private async inspectRequest(
    workspaceId: string,
    action: Extract<NativeArtifactExportRequest["action"], { kind: "inspect" }>,
    authority: NativeArtifactExportAuthority,
  ): Promise<NativeArtifactExportResult> {
    const context = await this.resolveContext({ workspaceId, ...action }, authority);
    const inspection = await this.options.exporter(authority).inspect(context);
    await assertExportAuthority(context);
    if (
      inspection.sourceDigest !== context.verifiedSourceDigest ||
      JSON.stringify(inspection.scope) !== JSON.stringify(context.scope) ||
      JSON.stringify(inspection.selection) !== JSON.stringify(context.selection) ||
      inspection.method !== context.method
    )
      fail("NATIVE_EXPORT_INVALID");
    this.reviews.set(inspection.reviewId, {
      principalId: authority.principalId,
      context,
      inspection,
    });
    return { kind: "reviewed", inspection };
  }
  private async startRequest(
    workspaceId: string,
    action: Extract<NativeArtifactExportRequest["action"], { kind: "start" }>,
    authority: NativeArtifactExportAuthority,
  ): Promise<NativeArtifactExportResult> {
    const existing =
      this.running.get(action.operationId)?.record ??
      (await this.journal.read(authority.principalId, action.operationId));
    if (existing) {
      await this.admittedRecord(authority, workspaceId, action.operationId);
      const review = this.reviews.get(action.reviewId);
      if (review && review.inspection.planDigest !== existing.planDigest)
        fail("NATIVE_EXPORT_INVALID");
      return { kind: "status", job: this.jobStatus(existing) };
    }
    const review = this.reviews.get(action.reviewId);
    if (
      !review ||
      review.principalId !== authority.principalId ||
      review.context.scope.target.workspaceId !== workspaceId ||
      Date.parse(review.inspection.expiresAt) <= this.now() ||
      !review.inspection.canExport
    )
      fail("NATIVE_EXPORT_REVIEW_EXPIRED");
    await assertExportAuthority(review.context);
    if (this.running.size >= NATIVE_ARTIFACT_EXPORT_LIMITS.jobs) fail("NATIVE_EXPORT_LIMIT");
    this.reviews.delete(action.reviewId);
    const controller = new AbortController();
    const context = {
      ...review.context,
      signal: AbortSignal.any([review.context.signal, controller.signal]),
    };
    const record: StoredExportJob = {
      version: 1,
      principalId: authority.principalId,
      workspaceId,
      projectId: context.scope.target.projectId,
      root: context.workspace.root,
      workspaceRevision: context.workspace.revision,
      planDigest: review.inspection.planDigest,
      job: { operationId: action.operationId, state: "running", code: null, receipt: null },
    };
    if (!(await this.journal.claim(record))) {
      const prior = await this.admittedRecord(authority, workspaceId, action.operationId);
      return { kind: "status", job: this.jobStatus(prior) };
    }
    await assertExportAuthority(context);
    const running: RunningJob = { record, controller, task: Promise.resolve() };
    this.running.set(action.operationId, running);
    running.task = this.execute(running, context, review.inspection, authority);
    return { kind: "status", job: { ...record.job } };
  }
  private async recordRequest(
    workspaceId: string,
    action: Exclude<NativeArtifactExportRequest["action"], { kind: "inspect" | "start" }>,
    authority: NativeArtifactExportAuthority,
  ): Promise<NativeArtifactExportResult> {
    const record = await this.admittedRecord(authority, workspaceId, action.operationId);
    if (action.kind === "status") return { kind: "status", job: this.jobStatus(record) };
    if (action.kind === "cancel") {
      const running = this.running.get(action.operationId);
      running?.controller.abort();
      await running?.task;
      return { kind: "status", job: this.jobStatus(record) };
    }
    const receipt = record.job.receipt;
    if (
      record.job.state !== "completed" ||
      !receipt ||
      receipt.artifactId !== action.artifactId ||
      !record.output
    )
      fail("NATIVE_EXPORT_INCOMPLETE");
    if (action.kind === "prepare-download")
      return {
        kind: "download-ready",
        operationId: action.operationId,
        artifactId: action.artifactId,
        token: await this.gateway.prepare(
          { receipt, ...record.output, path: record.output.path },
          authority,
        ),
      };
    return {
      kind: "download",
      operationId: action.operationId,
      artifactId: action.artifactId,
      result: await this.gateway.request(
        action.operationId,
        action.artifactId,
        action.command,
        authority,
      ),
    };
  }
  async request(
    message: NativeArtifactExportRequest,
    authority: NativeArtifactExportAuthority,
  ): Promise<NativeArtifactExportResult> {
    let finishStart: ((result: NativeArtifactExportResult) => void) | undefined;
    let startKey: string | undefined;
    let finalResult: NativeArtifactExportResult = { kind: "failed", code: "NATIVE_EXPORT_FAILED" };
    let reviewReserved = false;
    try {
      await assertExportAuthority(authority);
      if (this.lifetime.signal.aborted) fail("NATIVE_EXPORT_DENIED");
      const request = NativeArtifactExportRequestSchema.parse(message);
      const action = request.action;
      if (action.kind === "start") {
        startKey = JSON.stringify([authority.principalId, request.workspaceId, action.operationId]);
        const pending = this.starting.get(startKey);
        if (pending) {
          const answer = await pending;
          await assertExportAuthority(authority);
          return structuredClone(answer);
        }
        if (this.starting.size + this.running.size >= NATIVE_ARTIFACT_EXPORT_LIMITS.jobs)
          fail("NATIVE_EXPORT_LIMIT");
        this.starting.set(
          startKey,
          new Promise((resolve) => {
            finishStart = resolve;
          }),
        );
      }
      let result: NativeArtifactExportResult;
      if (action.kind === "inspect") {
        for (const [id, review] of this.reviews)
          if (Date.parse(review.inspection.expiresAt) <= this.now()) this.reviews.delete(id);
        if (this.reviews.size + this.pendingReviews >= NATIVE_ARTIFACT_EXPORT_LIMITS.reviews)
          fail("NATIVE_EXPORT_LIMIT");
        this.pendingReviews++;
        reviewReserved = true;
        result = await this.inspectRequest(request.workspaceId, action, authority);
      } else if (action.kind === "start") {
        result = await this.startRequest(request.workspaceId, action, authority);
      } else {
        result = await this.recordRequest(request.workspaceId, action, authority);
      }
      await assertExportAuthority(authority);
      finalResult = result;
      return result;
    } catch (error) {
      finalResult = {
        kind: "failed",
        code: error instanceof NativeArtifactExportError ? error.code : "NATIVE_EXPORT_FAILED",
      };
      return finalResult;
    } finally {
      if (reviewReserved) this.pendingReviews--;
      if (finishStart && startKey) {
        this.starting.delete(startKey);
        finishStart(finalResult);
      }
    }
  }
  private jobStatus(record: StoredExportJob): NativeArtifactExportJob {
    if (record.job.state === "running" && !this.running.has(record.job.operationId))
      return {
        operationId: record.job.operationId,
        state: "unknown",
        code: "NATIVE_EXPORT_INCOMPLETE",
        receipt: null,
      };
    return structuredClone(record.job);
  }
  private async execute(
    running: RunningJob,
    context: ResolvedIosArtifactExportContext,
    review: NativeArtifactExportInspection,
    authority: NativeArtifactExportAuthority,
  ) {
    let release: (() => void) | undefined;
    let cleanupConfirmed = true;
    let finalized = false;
    const timeline = createNativeBuildTimeline({
      signal: this.lifetime.signal,
      authorize: () => authority.current() && !authority.signal.aborted,
      changed: (value) => {
        running.record.job.timeline = value;
      },
    });
    timeline.begin(running.record.job.operationId);
    context = { ...context, observe: (event) => timeline.step(event) };
    try {
      release = await this.options.acquireMutation(
        context.scope.target.workspaceId,
        context.signal,
      );
      await assertExportAuthority(context);
      await this.options.verifyTargetReceipt(
        { workspaceId: context.scope.target.workspaceId, receipt: context.sourceReceipt },
        authority,
      );
      await this.journal.write(running.record);
      const produced = await this.options
        .exporter(authority)
        .export(context, { operationId: running.record.job.operationId, review });
      await assertExportAuthority(context);
      await this.options.verifyTargetReceipt(
        { workspaceId: context.scope.target.workspaceId, receipt: context.sourceReceipt },
        authority,
      );
      const info = await inspectExportArtifact(
        produced.outputRoot,
        produced.relativePath,
        context.signal,
      );
      if (info.size !== produced.size || info.sha256 !== produced.sha256)
        fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
      const receipt = NativeArtifactExportReceiptSchema.parse({
        version: 1,
        operationId: running.record.job.operationId,
        artifactId: randomUUID(),
        scope: context.scope,
        source: {
          receipt: context.sourceReceipt,
          evidenceKind: "reviewed-source-association",
          compiledSourceAttestation: false,
        },
        selection: context.selection,
        exportMethod: context.method,
        toolchain: produced.toolchain,
        signing: produced.signing,
        artifact: { fileName: produced.fileName, size: produced.size, sha256: produced.sha256 },
        createdAt: new Date(this.now()).toISOString(),
      });
      running.record.output = {
        root: produced.outputRoot,
        path: produced.relativePath,
        revision: info.revision,
      };
      finalized = true;
      running.record.job = {
        operationId: receipt.operationId,
        state: "completed",
        code: null,
        receipt,
      };
      timeline.finish("succeeded");
      running.record.job.timeline = timeline.snapshot();
      await this.journal.write(running.record);
    } catch (error) {
      cleanupConfirmed = !(error instanceof Error && error.message.includes("CLEANUP_FAILED"));
      const outcome = exportFailure(error, context.signal.aborted, !cleanupConfirmed || finalized);
      running.record.job = {
        operationId: running.record.job.operationId,
        ...outcome,
        receipt: null,
      };
      timeline.finish(context.signal.aborted ? "cancelled" : "failed");
      running.record.job.timeline = timeline.snapshot();
      try {
        await this.journal.write(running.record);
      } catch {
        running.record.job.state = "unknown";
        running.record.job.code = "NATIVE_EXPORT_UNKNOWN";
      }
    } finally {
      if (cleanupConfirmed) {
        release?.();
        this.running.delete(running.record.job.operationId);
      }
      timeline.dispose();
      // Unknown process-tree cleanup retains the existing exclusion reservation.
    }
  }
  revokePrincipal(principalId: string) {
    for (const running of this.running.values())
      if (running.record.principalId === principalId) running.controller.abort();
    this.gateway.revokePrincipal(principalId);
    for (const [key, review] of this.reviews)
      if (review.principalId === principalId) this.reviews.delete(key);
  }
  async dispose() {
    this.lifetime.abort();
    for (const running of this.running.values()) running.controller.abort();
    await Promise.allSettled([...this.running.values()].map((r) => r.task));
    this.gateway.dispose();
    this.reviews.clear();
  }
}
function exportFailure(
  error: unknown,
  aborted: boolean,
  uncertain: boolean,
): Pick<NativeArtifactExportJob, "state" | "code"> {
  if (uncertain) return { state: "unknown", code: "NATIVE_EXPORT_UNKNOWN" };
  if (aborted) return { state: "cancelled", code: "NATIVE_EXPORT_CANCELLED" };
  if (error instanceof NativeArtifactExportError) return { state: "failed", code: error.code };
  if (error instanceof Error && /BUSY/u.test(error.message))
    return { state: "failed", code: "NATIVE_EXPORT_BUSY" };
  return { state: "failed", code: "NATIVE_EXPORT_FAILED" };
}
export const createNativeArtifactExportService = (options: NativeArtifactExportServiceOptions) =>
  new NativeArtifactExportService(options);
