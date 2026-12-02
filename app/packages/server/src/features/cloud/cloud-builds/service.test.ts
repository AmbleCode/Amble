import { createHash } from "node:crypto";
import { describe, expect, test, vi } from "vitest";
import {
  createCloudBuildService,
  CLOUD_BUILD_CODES,
  CLOUD_BUILD_LIMITS,
  validateCloudBuildManifest,
  cloudBuildManifestHash,
  type CloudBuildTransport,
  type CloudBuildReviewInput,
} from "./index.js";
import type { PublishedBuildSource } from "../../store-publishing/local-publish/index.js";

const releaseId = "a7e815c3-72fa-4ba4-8e93-e366e06cb100";
const uploadId = "1".repeat(32);
const deploymentId = "2".repeat(32);
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
function fixture(content = "console.log('server');") {
  let accountId = "account-a";
  let allowed = true;
  let current = true;
  let now = 0;
  let bytes = Buffer.from(content);
  const source: PublishedBuildSource = {
    release: {
      releaseId,
      createdAt: new Date(0).toISOString(),
      mode: "server",
      spaFallback: false,
      files: [{ name: "server.cjs", size: bytes.length, sha256: digest(bytes) }],
    },
    assertCurrent: vi.fn(async () => {
      if (!current) throw new Error("private filesystem details");
    }),
    readFile: vi.fn(async () => bytes),
  };
  const transport: CloudBuildTransport = {
    accountId: "account-a",
    previewDomain: "preview.example",
    stage: vi.fn(async () => ({ uploadId })),
    upload: vi.fn(async () => {}),
    activate: vi.fn(async (input) => ({
      deploymentId,
      releaseId,
      manifestSha256: input.manifestSha256,
      visibility: input.visibility,
      previewUrl: `https://${deploymentId}.preview.example/`,
      status: "available" as const,
    })),
    inspect: vi.fn(async () => null),
    discard: vi.fn(async () => {}),
    revoke: vi.fn(async () => {}),
  };
  const assertAuthorized = vi.fn(async () => {
    if (!allowed) throw new Error("secret account details");
  });
  const service = createCloudBuildService({
    builds: {
      async withBuildRelease(_target, _releaseId, assert, consume) {
        await assert();
        const result = await consume(source);
        await source.assertCurrent();
        await assert();
        return result;
      },
    },
    transport,
    assertAuthorized,
    accountId: async () => accountId,
    now: () => now,
  });
  const input: CloudBuildReviewInput = {
    workspaceId: "workspace",
    appId: "app",
    releaseId,
    runtime: { kind: "node", entrypoint: "server.cjs", args: [] },
    database: { kind: "postgres", isolation: "app", transport: "tls" },
  };
  return {
    service,
    transport,
    source,
    input,
    assertAuthorized,
    account(value: string) {
      accountId = value;
    },
    deny() {
      allowed = false;
    },
    stale() {
      current = false;
    },
    time(value: number) {
      now = value;
    },
    tamper() {
      bytes = Buffer.from("changed");
    },
  };
}
describe("cloud build upload authorization and exact review", () => {
  test("server build and isolated database settings are reviewed; upload defaults private", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    expect(reviewed.visibility).toBe("private");
    expect(reviewed.manifest.database).toEqual(f.input.database);
    expect(reviewed.manifest.runtime).toEqual(f.input.runtime);
    expect(f.transport.stage).not.toHaveBeenCalled();
    const receipt = await f.service.upload({ approval: reviewed.approval, confirm: true });
    expect(receipt.visibility).toBe("private");
    expect(f.transport.upload).toHaveBeenCalledWith(
      expect.objectContaining({ fileIndex: 0, sha256: reviewed.manifest.files[0]!.sha256 }),
    );
    expect(f.transport.activate).toHaveBeenCalledWith(
      expect.objectContaining({ manifestSha256: reviewed.manifestSha256, visibility: "private" }),
    );
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.REVIEW_EXPIRED });
  });
  test("public upload requires explicit public confirmation and remains a separate review", async () => {
    const f = fixture();
    const reviewed = await f.service.review({ ...f.input, visibility: "public" });
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.CONFIRMATION_REQUIRED });
    expect(f.transport.stage).not.toHaveBeenCalled();
    expect(
      (await f.service.upload({ approval: reviewed.approval, confirm: true, confirmPublic: true }))
        .visibility,
    ).toBe("public");
  });

  test("a delayed duplicate cannot replay an approval after the first upload completes", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    let releaseSecond!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    let checks = 0;
    f.assertAuthorized.mockImplementation(async () => {
      if (++checks === 2) await gate;
    });
    const first = f.service.upload({ approval: reviewed.approval, confirm: true });
    const second = f.service.upload({ approval: reviewed.approval, confirm: true });
    await first;
    releaseSecond();
    await expect(second).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.REVIEW_EXPIRED });
    expect(f.transport.stage).toHaveBeenCalledTimes(1);
    expect(f.transport.activate).toHaveBeenCalledTimes(1);
  });
  test("denied publishing precedes source reads and provider calls", async () => {
    const f = fixture();
    f.deny();
    await expect(f.service.review(f.input)).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.SCOPE_DENIED,
    });
    expect(f.source.assertCurrent).not.toHaveBeenCalled();
    expect(f.transport.stage).not.toHaveBeenCalled();
  });
  test("review cannot be used under another account or after expiration", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    f.account("account-b");
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.SCOPE_DENIED });
    f.account("account-a");
    f.time(CLOUD_BUILD_LIMITS.reviewMs);
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.REVIEW_EXPIRED });
    expect(f.transport.stage).not.toHaveBeenCalled();
  });
  test("reviewed manifest is insulated from caller mutations", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    f.input.runtime!.entrypoint = "other.cjs";
    reviewed.manifest.runtime!.entrypoint = "different.cjs";
    reviewed.manifest.files[0]!.sha256 = "0".repeat(64);
    await f.service.upload({ approval: reviewed.approval, confirm: true });
    expect(f.transport.stage).toHaveBeenCalledWith(
      expect.objectContaining({
        manifest: expect.objectContaining({
          runtime: expect.objectContaining({ entrypoint: "server.cjs" }),
        }),
      }),
    );
  });
  test("tampered output is not uploaded or activated, and private staging is discarded", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    f.tamper();
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.OUTPUT_CHANGED });
    expect(f.transport.upload).not.toHaveBeenCalled();
    expect(f.transport.activate).not.toHaveBeenCalled();
    expect(f.transport.discard).toHaveBeenCalled();
  });
  test("embedded credentials are rejected without leaking them", async () => {
    const f = fixture("const key = '-----BEGIN PRIVATE KEY-----';");
    const reviewed = await f.service.review(f.input);
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.OUTPUT_DENIED });
    expect(f.transport.upload).not.toHaveBeenCalled();
    expect(f.transport.activate).not.toHaveBeenCalled();
  });
  test.each([
    "postgres://user:password@db/app",
    "--password=sensitive-value",
    "--token=sensitive-value",
    "--api-key=sensitive-value",
    "--password sensitive-value",
    "argument --token=sensitive-value",
    "custom://user:pass@host/",
  ])("credentials cannot leave in runtime argument %s", async (credential) => {
    const f = fixture();
    await expect(
      f.service.review({
        ...f.input,
        runtime: { ...f.input.runtime!, args: [credential] },
      }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.OUTPUT_DENIED });
    expect(f.transport.stage).not.toHaveBeenCalled();
  });
  test("revocation during upload stops promotion and discards private staging", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    vi.mocked(f.transport.upload).mockImplementation(async () => f.deny());
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.SCOPE_DENIED });
    expect(f.transport.activate).not.toHaveBeenCalled();
    expect(f.transport.discard).toHaveBeenCalled();
  });
  test.each(["authority", "source"])(
    "%s withdrawn during activation revokes the deployment",
    async (what) => {
      const f = fixture();
      const reviewed = await f.service.review(f.input);
      vi.mocked(f.transport.activate).mockImplementation(async (input) => {
        if (what === "authority") f.deny();
        else f.stale();
        return {
          deploymentId,
          releaseId,
          manifestSha256: input.manifestSha256,
          visibility: input.visibility,
          previewUrl: `https://${deploymentId}.preview.example/`,
          status: "available",
        };
      });
      await expect(
        f.service.upload({ approval: reviewed.approval, confirm: true }),
      ).rejects.toBeInstanceOf(Error);
      expect(f.transport.revoke).toHaveBeenCalledWith(
        expect.objectContaining({ deploymentId, requestId: reviewed.requestId }),
      );
    },
  );
  test("unknown activation is inspected without replay or destructive cleanup", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    vi.mocked(f.transport.activate).mockRejectedValue(new Error("connection lost: token=secret"));
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.RESULT_UNKNOWN,
      requestId: reviewed.requestId,
    });
    expect(f.transport.discard).not.toHaveBeenCalled();
    expect(
      await f.service.inspect({ workspaceId: "workspace", requestId: reviewed.requestId }),
    ).toBeNull();
    expect(f.transport.activate).toHaveBeenCalledTimes(1);
    await expect(
      f.service.inspect({ workspaceId: "different", requestId: reviewed.requestId }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.SCOPE_DENIED });
  });
  test("failed compensation has an unknown result and never assumes revocation succeeded", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    vi.mocked(f.transport.activate).mockImplementation(async (input) => {
      f.deny();
      return {
        deploymentId,
        releaseId,
        manifestSha256: input.manifestSha256,
        visibility: input.visibility,
        previewUrl: `https://${deploymentId}.preview.example/`,
        status: "available",
      };
    });
    vi.mocked(f.transport.revoke).mockRejectedValue(new Error("lost"));
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.RESULT_UNKNOWN });
    expect(f.transport.discard).not.toHaveBeenCalled();
  });
  test("canceled upload makes no provider call", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    const controller = new AbortController();
    controller.abort();
    await expect(
      f.service.upload({ approval: reviewed.approval, confirm: true }, controller.signal),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.CANCELED });
    expect(f.transport.stage).not.toHaveBeenCalled();
  });
});
describe("bounded server manifest", () => {
  test("runtime and database changes affect approval hash", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    expect(cloudBuildManifestHash({ ...reviewed.manifest, database: undefined })).not.toBe(
      reviewed.manifestSha256,
    );
    expect(
      cloudBuildManifestHash({
        ...reviewed.manifest,
        runtime: { ...reviewed.manifest.runtime!, args: ["other"] },
      }),
    ).not.toBe(reviewed.manifestSha256);
  });
  test.each([
    "../../outside.js",
    "/absolute.js",
    "dist\\server.js",
    ".env",
    "credentials.json",
    "secrets/key.json",
    "local.sqlite",
    "private.pem",
  ])("rejects %s", async (name) => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    expect(() =>
      validateCloudBuildManifest({
        ...reviewed.manifest,
        files: [{ ...reviewed.manifest.files[0], name }],
      }),
    ).toThrow();
  });
  test("rejects arbitrary shell runtime and unbounded uploads", async () => {
    const f = fixture();
    const reviewed = await f.service.review(f.input);
    expect(() =>
      validateCloudBuildManifest({
        ...reviewed.manifest,
        runtime: { kind: "shell", command: "curl secret" },
      }),
    ).toThrow();
    expect(() =>
      validateCloudBuildManifest({
        ...reviewed.manifest,
        files: [{ ...reviewed.manifest.files[0], size: CLOUD_BUILD_LIMITS.fileBytes + 1 }],
      }),
    ).toThrow();
    expect(() =>
      validateCloudBuildManifest({
        ...reviewed.manifest,
        files: [...reviewed.manifest.files, ...reviewed.manifest.files],
      }),
    ).toThrow();
  });
});
