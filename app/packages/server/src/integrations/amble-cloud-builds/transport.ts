import { createHash } from "node:crypto";
import { createCloudBuildRequester, CLOUD_BUILD_NOT_FOUND } from "./http.js";
import {
  CLOUD_BUILD_CODES,
  CLOUD_BUILD_LIMITS,
  CloudBuildError,
  cloudBuildManifestHash,
  validateCloudBuildManifest,
  type CloudBuildDeployment,
  type CloudBuildTransport,
} from "../../features/cloud/cloud-builds/index.js";

const OPAQUE_ID = /^[a-f0-9]{32}$/u;
const SHA256 = /^[a-f0-9]{64}$/u;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;
const MAX_RESPONSE_BYTES = 65_536;

export interface AmbleCloudBuildTransportOptions {
  /** Trusted deployment configuration, never supplied by a project or API reply. */
  readonly controlOrigin: string;
  readonly previewDomain: string;
  readonly accountId: string;
  readonly getAccessToken: (expectedAccountId: string) => Promise<{
    accountId: string;
    accessToken: string;
  } | null>;
  readonly assertAccountAuthorized: (accountId: string) => void | Promise<void>;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
  readonly maxResponseBytes?: number;
}

function failure(
  code: (typeof CLOUD_BUILD_CODES)[keyof typeof CLOUD_BUILD_CODES],
): CloudBuildError {
  return new CloudBuildError(code);
}

function requireInput(condition: boolean): void {
  if (!condition) throw failure(CLOUD_BUILD_CODES.INVALID_INPUT);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function optionalInteger(value: number | undefined, maximum: number): boolean {
  return value === undefined || (Number.isInteger(value) && value >= 1 && value <= maximum);
}

function validateOptions(options: AmbleCloudBuildTransportOptions): string {
  requireInput(isRecord(options));
  let origin: URL;
  try {
    origin = new URL(options.controlOrigin);
  } catch {
    throw failure(CLOUD_BUILD_CODES.INVALID_INPUT);
  }
  requireInput(
    origin.protocol === "https:" &&
      origin.origin === options.controlOrigin &&
      origin.username === "" &&
      origin.password === "" &&
      origin.port === "" &&
      DOMAIN.test(origin.hostname) &&
      DOMAIN.test(options.previewDomain) &&
      options.previewDomain.length <= 220 &&
      origin.hostname !== options.previewDomain &&
      !origin.hostname.endsWith(`.${options.previewDomain}`) &&
      typeof options.accountId === "string" &&
      /^[A-Za-z0-9_-]{1,128}$/u.test(options.accountId) &&
      typeof options.getAccessToken === "function" &&
      typeof options.assertAccountAuthorized === "function" &&
      (options.fetch === undefined || typeof options.fetch === "function") &&
      optionalInteger(options.timeoutMs, 120_000) &&
      optionalInteger(options.maxResponseBytes, MAX_RESPONSE_BYTES),
  );
  return origin.origin;
}

function parseDeployment(value: unknown, previewDomain: string): CloudBuildDeployment {
  if (
    !isRecord(value) ||
    !exactKeys(value, [
      "deploymentId",
      "releaseId",
      "manifestSha256",
      "visibility",
      "previewUrl",
      "status",
    ]) ||
    typeof value.deploymentId !== "string" ||
    !OPAQUE_ID.test(value.deploymentId) ||
    typeof value.releaseId !== "string" ||
    !UUID.test(value.releaseId) ||
    typeof value.manifestSha256 !== "string" ||
    !SHA256.test(value.manifestSha256) ||
    (value.visibility !== "private" && value.visibility !== "public") ||
    (value.status !== "uploaded" && value.status !== "available") ||
    value.previewUrl !== `https://${value.deploymentId}.${previewDomain}/`
  ) {
    throw failure(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
  }
  return {
    deploymentId: value.deploymentId,
    releaseId: value.releaseId,
    manifestSha256: value.manifestSha256,
    visibility: value.visibility,
    previewUrl: value.previewUrl as string,
    status: value.status,
  };
}

/** A planned control API adapter; construction does not provision or contact a service. */
export function createAmbleCloudBuildTransport(
  options: AmbleCloudBuildTransportOptions,
): CloudBuildTransport {
  const origin = validateOptions(options);
  const fetcher = options.fetch ?? fetch;
  const previewDomain = options.previewDomain;
  const accountId = options.accountId;
  const accessToken = options.getAccessToken;
  const assertAccountAuthorized = options.assertAccountAuthorized;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const responseLimit = options.maxResponseBytes ?? MAX_RESPONSE_BYTES;

  const request = createCloudBuildRequester({
    origin,
    accountId,
    getAccessToken: accessToken,
    assertAccountAuthorized,
    fetcher,
    timeoutMs,
    responseLimit,
  });

  const transport: CloudBuildTransport = {
    accountId,
    previewDomain,
    async stage(input) {
      requireInput(UUID.test(input.requestId) && SHA256.test(input.manifestSha256));
      const manifest = validateCloudBuildManifest(input.manifest);
      requireInput(cloudBuildManifestHash(manifest) === input.manifestSha256);
      const result = await request(
        "uploads",
        "POST",
        201,
        {
          requestId: input.requestId,
          manifest,
          manifestSha256: input.manifestSha256,
          visibility: "private",
        },
        input.signal,
      );
      if (
        !isRecord(result) ||
        !exactKeys(result, ["uploadId"]) ||
        typeof result.uploadId !== "string" ||
        !OPAQUE_ID.test(result.uploadId)
      ) {
        throw failure(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
      }
      return { uploadId: result.uploadId };
    },
    async upload(input) {
      requireInput(
        OPAQUE_ID.test(input.uploadId) &&
          Number.isSafeInteger(input.fileIndex) &&
          input.fileIndex >= 0 &&
          input.fileIndex < CLOUD_BUILD_LIMITS.files &&
          input.bytes instanceof Uint8Array &&
          input.bytes.byteLength <= CLOUD_BUILD_LIMITS.fileBytes &&
          SHA256.test(input.sha256),
      );
      // Keep reviewed bytes immutable while credential retrieval awaits.
      const bytes = Uint8Array.from(input.bytes);
      requireInput(createHash("sha256").update(bytes).digest("hex") === input.sha256);
      await request(
        `uploads/${input.uploadId}/files/${input.fileIndex}`,
        "PUT",
        204,
        bytes,
        input.signal,
        false,
        input.sha256,
      );
    },
    async activate(input) {
      const { uploadId, requestId, manifestSha256, visibility, signal } = input;
      requireInput(
        OPAQUE_ID.test(uploadId) &&
          UUID.test(requestId) &&
          SHA256.test(manifestSha256) &&
          (visibility === "private" || visibility === "public"),
      );
      const result = await request(
        `uploads/${uploadId}/activate`,
        "POST",
        200,
        {
          requestId,
          manifestSha256,
          visibility,
        },
        signal,
        true,
      );
      try {
        const deployment = parseDeployment(result, previewDomain);
        if (deployment.manifestSha256 !== manifestSha256 || deployment.visibility !== visibility) {
          throw failure(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
        }
        return deployment;
      } catch {
        throw failure(CLOUD_BUILD_CODES.RESULT_UNKNOWN);
      }
    },
    async inspect(input) {
      requireInput(UUID.test(input.requestId));
      const result = await request(
        `deployments/by-request/${input.requestId}`,
        "GET",
        200,
        undefined,
        input.signal,
      );
      return result === CLOUD_BUILD_NOT_FOUND ? null : parseDeployment(result, previewDomain);
    },
    async discard(input) {
      requireInput(OPAQUE_ID.test(input.uploadId));
      await request(`uploads/${input.uploadId}`, "DELETE", 204, undefined, input.signal);
    },
    async revoke(input) {
      requireInput(OPAQUE_ID.test(input.deploymentId) && UUID.test(input.requestId));
      await request(
        `deployments/${input.deploymentId}`,
        "DELETE",
        204,
        { requestId: input.requestId },
        input.signal,
        true,
      );
    },
  };
  return Object.freeze(transport);
}
