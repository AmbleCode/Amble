import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  localPublishTarget,
  LocalPublishError,
  LOCAL_PUBLISH_CODES,
} from "../../store-publishing/local-publish/index.js";
import type { PublishedBuildSource } from "../../store-publishing/local-publish/index.js";
import { CloudBuildError, CLOUD_BUILD_CODES } from "./errors.js";
import { assertCloudBuildEgress } from "./egress.js";
import {
  CLOUD_BUILD_LIMITS,
  cloudBuildDigest,
  cloudBuildManifestHash,
  cloudBuildUuid,
  validateCloudBuildManifest,
} from "./manifest.js";
import type {
  CloudBuildDeployment,
  CloudBuildManifest,
  CloudBuildOptions,
  CloudBuildReview,
  CloudBuildReviewInput,
  CloudBuildVisibility,
} from "./types.js";

const identity = z.string().min(1).max(200);
const reviewInput = z
  .object({
    workspaceId: identity,
    appId: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
    releaseId: cloudBuildUuid,
    visibility: z.enum(["private", "public"]).optional(),
    runtime: z.unknown().optional(),
    database: z.unknown().optional(),
  })
  .strict();
interface Approved {
  review: CloudBuildReview;
  accountId: string;
  expiresAt: number;
}
interface Attempt {
  approved: Approved;
  result: CloudBuildDeployment | null;
  unknown: boolean;
}
function failure(
  error: unknown,
  fallback = CLOUD_BUILD_CODES.UNAVAILABLE as string,
): CloudBuildError {
  if (error instanceof CloudBuildError) return error;
  if (error instanceof LocalPublishError) {
    if (error.code === LOCAL_PUBLISH_CODES.OUTPUT_CHANGED)
      return new CloudBuildError(CLOUD_BUILD_CODES.OUTPUT_CHANGED);
    if (error.code === LOCAL_PUBLISH_CODES.OUTPUT_DENIED)
      return new CloudBuildError(CLOUD_BUILD_CODES.OUTPUT_DENIED);
    return new CloudBuildError(CLOUD_BUILD_CODES.SCOPE_DENIED);
  }
  return new CloudBuildError(fallback as ConstructorParameters<typeof CloudBuildError>[0]);
}
export function createCloudBuildService(options: CloudBuildOptions) {
  const now = options.now ?? Date.now;
  const approvals = new Map<string, Approved>();
  const attempts = new Map<string, Attempt>();
  const active = new Map<
    string,
    { controller: AbortController; done: Promise<CloudBuildDeployment> }
  >();
  let disposed = false;
  const slotFor = (input: { workspaceId: string; appId: string }) =>
    JSON.stringify([input.workspaceId, input.appId]);
  async function authorize(
    workspaceId: string,
    visibility: CloudBuildVisibility,
    expectedAccount?: string,
  ) {
    if (disposed) throw new CloudBuildError(CLOUD_BUILD_CODES.CANCELED);
    try {
      await options.assertAuthorized(workspaceId, visibility);
      const accountId = await options.accountId();
      if (
        !identity.safeParse(accountId).success ||
        accountId !== options.transport.accountId ||
        (expectedAccount && accountId !== expectedAccount)
      )
        throw new Error("denied");
      await options.assertAuthorized(workspaceId, visibility);
      return accountId;
    } catch {
      throw new CloudBuildError(CLOUD_BUILD_CODES.SCOPE_DENIED);
    }
  }
  function manifest(
    source: PublishedBuildSource,
    approved: Pick<Approved, "accountId">,
    input: CloudBuildReviewInput,
  ): CloudBuildManifest {
    return validateCloudBuildManifest({
      version: 1,
      projectKey: cloudBuildDigest(
        JSON.stringify([approved.accountId, input.workspaceId, input.appId]),
      ),
      releaseId: source.release.releaseId,
      mode: source.release.mode,
      files: source.release.files,
      spaFallback: source.release.mode === "static" && source.release.spaFallback,
      ...(input.runtime ? { runtime: input.runtime } : {}),
      ...(input.database ? { database: input.database } : {}),
    });
  }
  async function review(input: CloudBuildReviewInput): Promise<CloudBuildReview> {
    // Scope admission precedes detailed parsing and any filesystem access.
    const accountId = await authorize(input?.workspaceId, input?.visibility ?? "private");
    const parsed = reviewInput.safeParse(input);
    if (!parsed.success) throw new CloudBuildError(CLOUD_BUILD_CODES.INVALID_INPUT);
    input = structuredClone(parsed.data) as CloudBuildReviewInput;
    await authorize(input.workspaceId, input.visibility ?? "private", accountId);
    for (const [token, approved] of approvals)
      if (approved.expiresAt <= now()) approvals.delete(token);
    if (approvals.size >= CLOUD_BUILD_LIMITS.reviews)
      throw new CloudBuildError(CLOUD_BUILD_CODES.CAPACITY);
    const visibility = input.visibility ?? "private";
    const assertAuthorized = async () => {
      await authorize(input.workspaceId, visibility, accountId);
    };
    try {
      return await options.builds.withBuildRelease(
        localPublishTarget(input.workspaceId, input.appId),
        input.releaseId,
        assertAuthorized,
        async (source) => {
          const checked = manifest(source, { accountId }, input);
          assertCloudBuildEgress(Buffer.from(JSON.stringify(checked)));
          const expiresAt = now() + CLOUD_BUILD_LIMITS.reviewMs;
          const result: CloudBuildReview = {
            approval: randomBytes(32).toString("hex"),
            requestId: randomUUID(),
            workspaceId: input.workspaceId,
            appId: input.appId,
            releaseId: input.releaseId,
            visibility,
            manifest: checked,
            manifestSha256: cloudBuildManifestHash(checked),
            totalBytes: checked.files.reduce((sum, file) => sum + file.size, 0),
            expiresAt: new Date(expiresAt).toISOString(),
          };
          await source.assertCurrent();
          await assertAuthorized();
          if (approvals.size >= CLOUD_BUILD_LIMITS.reviews)
            throw new CloudBuildError(CLOUD_BUILD_CODES.CAPACITY);
          approvals.set(result.approval, { review: structuredClone(result), accountId, expiresAt });
          return structuredClone(result);
        },
      );
    } catch (error) {
      throw failure(error);
    }
  }
  function verifyReceipt(receipt: CloudBuildDeployment, approved: Approved): CloudBuildDeployment {
    const expected = approved.review;
    let url: URL;
    try {
      url = new URL(receipt.previewUrl);
    } catch {
      throw new CloudBuildError(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
    }
    if (
      !/^[a-f0-9]{32}$/.test(receipt.deploymentId) ||
      receipt.releaseId !== expected.releaseId ||
      receipt.manifestSha256 !== expected.manifestSha256 ||
      receipt.visibility !== expected.visibility ||
      !["uploaded", "available"].includes(receipt.status) ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      url.hostname !== `${receipt.deploymentId}.${options.transport.previewDomain}`
    )
      throw new CloudBuildError(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
    return structuredClone(receipt);
  }
  async function upload(
    input: { approval: string; confirm: boolean; confirmPublic?: boolean },
    signal?: AbortSignal,
  ): Promise<CloudBuildDeployment> {
    input = structuredClone(input);
    const approved = approvals.get(input?.approval);
    if (!approved) throw new CloudBuildError(CLOUD_BUILD_CODES.REVIEW_EXPIRED);
    const selected = approved.review;
    await authorize(selected.workspaceId, selected.visibility, approved.accountId);
    if (approvals.get(input.approval) !== approved)
      throw new CloudBuildError(CLOUD_BUILD_CODES.REVIEW_EXPIRED);
    if (
      input.confirm !== true ||
      (selected.visibility === "public" && input.confirmPublic !== true)
    )
      throw new CloudBuildError(CLOUD_BUILD_CODES.CONFIRMATION_REQUIRED);
    if (approved.expiresAt <= now()) {
      approvals.delete(input.approval);
      throw new CloudBuildError(CLOUD_BUILD_CODES.REVIEW_EXPIRED);
    }
    const slot = slotFor(selected);
    if (active.has(slot) || active.size >= CLOUD_BUILD_LIMITS.uploads)
      throw new CloudBuildError(CLOUD_BUILD_CODES.BUSY);
    if (attempts.size >= CLOUD_BUILD_LIMITS.attempts)
      throw new CloudBuildError(CLOUD_BUILD_CODES.CAPACITY);
    // Consume once before network writes. Lost results must be inspected, never replayed.
    approvals.delete(input.approval);
    const controller = new AbortController();
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const attempt: Attempt = { approved, result: null, unknown: false };
    attempts.set(selected.requestId, attempt);
    const assertAuthorized = async () => {
      if (combined.aborted) throw new CloudBuildError(CLOUD_BUILD_CODES.CANCELED);
      await authorize(selected.workspaceId, selected.visibility, approved.accountId);
      if (combined.aborted) throw new CloudBuildError(CLOUD_BUILD_CODES.CANCELED);
    };
    const run = async () => {
      let uploadId: string | undefined;
      let activationStarted = false;
      try {
        return await options.builds.withBuildRelease(
          localPublishTarget(selected.workspaceId, selected.appId),
          selected.releaseId,
          assertAuthorized,
          async (source) => {
            const current = manifest(source, approved, {
              ...selected,
              runtime: selected.manifest.runtime,
              database: selected.manifest.database,
            });
            if (cloudBuildManifestHash(current) !== selected.manifestSha256)
              throw new CloudBuildError(CLOUD_BUILD_CODES.OUTPUT_CHANGED);
            assertCloudBuildEgress(Buffer.from(JSON.stringify(current)));
            await assertAuthorized();
            ({ uploadId } = await options.transport.stage({
              requestId: selected.requestId,
              manifest: current,
              manifestSha256: selected.manifestSha256,
              signal: combined,
            }));
            if (!/^[a-f0-9]{32}$/.test(uploadId))
              throw new CloudBuildError(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
            for (const [fileIndex, file] of current.files.entries()) {
              await assertAuthorized();
              const bytes = await source.readFile(file.name, combined);
              if (bytes.byteLength !== file.size || cloudBuildDigest(bytes) !== file.sha256)
                throw new CloudBuildError(CLOUD_BUILD_CODES.OUTPUT_CHANGED);
              assertCloudBuildEgress(bytes);
              await assertAuthorized();
              await options.transport.upload({
                uploadId,
                fileIndex,
                bytes,
                sha256: file.sha256,
                signal: combined,
              });
            }
            await source.assertCurrent();
            await assertAuthorized();
            activationStarted = true;
            const receipt = verifyReceipt(
              await options.transport.activate({
                uploadId,
                requestId: selected.requestId,
                manifestSha256: selected.manifestSha256,
                visibility: selected.visibility,
                signal: combined,
              }),
              approved,
            );
            attempt.result = receipt;
            await source.assertCurrent();
            await assertAuthorized();
            return receipt;
          },
        );
      } catch (error) {
        if (activationStarted) {
          if (attempt.result) {
            try {
              await options.transport.revoke({
                deploymentId: attempt.result.deploymentId,
                requestId: selected.requestId,
                signal: AbortSignal.timeout(5000),
              });
              attempt.result = null;
              activationStarted = false;
            } catch {
              attempt.unknown = true;
              throw new CloudBuildError(CLOUD_BUILD_CODES.RESULT_UNKNOWN, selected.requestId);
            }
          } else {
            attempt.unknown = true;
            throw new CloudBuildError(CLOUD_BUILD_CODES.RESULT_UNKNOWN, selected.requestId);
          }
        }
        if (!activationStarted && uploadId && /^[a-f0-9]{32}$/.test(uploadId)) {
          await options.transport
            .discard({ uploadId, signal: AbortSignal.timeout(5000) })
            .catch(() => {});
        }
        throw failure(error);
      }
    };
    const done = Promise.resolve().then(run);
    active.set(slot, { controller, done });
    try {
      return await done;
    } finally {
      if (active.get(slot)?.done === done) active.delete(slot);
    }
  }
  async function inspect(
    input: { workspaceId: string; requestId: string },
    signal?: AbortSignal,
  ): Promise<CloudBuildDeployment | null> {
    input = structuredClone(input);
    await authorize(input.workspaceId, "private");
    const attempt = attempts.get(input.requestId);
    if (!attempt || attempt.approved.review.workspaceId !== input.workspaceId)
      throw new CloudBuildError(CLOUD_BUILD_CODES.SCOPE_DENIED);
    const approved = attempt.approved;
    await authorize(input.workspaceId, approved.review.visibility, approved.accountId);
    try {
      const response = await options.transport.inspect({ requestId: input.requestId, signal });
      await authorize(input.workspaceId, approved.review.visibility, approved.accountId);
      if (!response) return null;
      const receipt = verifyReceipt(response, approved);
      attempt.result = receipt;
      attempt.unknown = false;
      return receipt;
    } catch (error) {
      throw failure(error);
    }
  }
  return {
    review,
    upload,
    inspect,
    async dispose() {
      disposed = true;
      approvals.clear();
      for (const operation of active.values()) operation.controller.abort();
      await Promise.allSettled([...active.values()].map((operation) => operation.done));
    },
  };
}
