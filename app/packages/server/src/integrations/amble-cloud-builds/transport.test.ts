import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  CLOUD_BUILD_CODES,
  cloudBuildManifestHash,
  type CloudBuildManifest,
} from "../../features/cloud/cloud-builds/index.js";
import { createAmbleCloudBuildTransport } from "./index.js";

const controlOrigin = "https://control.amble.test";
const previewDomain = "preview.amble.test";
const accountId = "account-owner";
const credential = { accountId, accessToken: "fixture-account-token" };
const accountOptions = { accountId, assertAccountAuthorized: () => {} };
const requestId = "10000000-0000-4000-8000-000000000001";
const uploadId = "1".repeat(32);
const deploymentId = "2".repeat(32);
const bytes = Buffer.from("export default {};\n");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const manifest: CloudBuildManifest = {
  version: 1,
  projectKey: "3".repeat(64),
  releaseId: "10000000-0000-4000-8000-000000000002",
  mode: "server",
  files: [{ name: "server.js", size: bytes.length, sha256 }],
  spaFallback: false,
  runtime: { kind: "node", entrypoint: "server.js", args: [] },
  database: { kind: "postgres", isolation: "app", transport: "tls" },
};
const manifestSha256 = cloudBuildManifestHash(manifest);
const deployment = {
  deploymentId,
  releaseId: manifest.releaseId,
  manifestSha256,
  visibility: "private" as const,
  previewUrl: `https://${deploymentId}.${previewDomain}/`,
  status: "uploaded" as const,
};
const activation = { uploadId, requestId, manifestSha256, visibility: "private" as const };
const staged = { requestId, manifest, manifestSha256 };
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const empty = () => new Response(null, { status: 204 });

function fixture(fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(deployment))) {
  const getAccessToken = vi.fn(async () => credential);
  const transport = createAmbleCloudBuildTransport({
    controlOrigin,
    previewDomain,
    getAccessToken,
    fetch: fetcher,
    ...accountOptions,
  });
  return { transport, fetcher, getAccessToken };
}

describe("Amble cloud build HTTPS transport", () => {
  it("stages a server/database manifest privately, uploads checked bytes and activates the exact choice", async () => {
    const { transport, fetcher } = fixture(
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(json({ uploadId }, 201))
        .mockResolvedValueOnce(empty())
        .mockResolvedValueOnce(json({ ...deployment, visibility: "public", status: "available" })),
    );
    await expect(transport.stage(staged)).resolves.toEqual({ uploadId });
    await transport.upload({ uploadId, fileIndex: 0, bytes, sha256 });
    await expect(transport.activate({ ...activation, visibility: "public" })).resolves.toEqual({
      ...deployment,
      visibility: "public",
      status: "available",
    });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      `${controlOrigin}/v1/cloud-builds/uploads`,
      `${controlOrigin}/v1/cloud-builds/uploads/${uploadId}/files/0`,
      `${controlOrigin}/v1/cloud-builds/uploads/${uploadId}/activate`,
    ]);
    for (const [, init] of fetcher.mock.calls) {
      expect(init?.redirect).toBe("error");
      expect(init?.credentials).toBe("omit");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fixture-account-token");
    }
    expect(JSON.parse(fetcher.mock.calls[0]![1]!.body as string)).toEqual({
      ...staged,
      visibility: "private",
    });
    expect(Buffer.from(fetcher.mock.calls[1]![1]!.body as Uint8Array)).toEqual(bytes);
    expect(new Headers(fetcher.mock.calls[1]![1]!.headers).get("x-content-sha256")).toBe(sha256);
    expect(JSON.parse(fetcher.mock.calls[2]![1]!.body as string)).toEqual({
      requestId,
      manifestSha256,
      visibility: "public",
    });
  });

  it("checks and removes only fixed identities on the control API", async () => {
    const { transport, fetcher } = fixture(
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(json(deployment))
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(empty())
        .mockResolvedValueOnce(empty()),
    );
    await expect(transport.inspect({ requestId })).resolves.toEqual(deployment);
    await expect(transport.inspect({ requestId })).resolves.toBeNull();
    await transport.discard({ uploadId });
    await transport.revoke({ deploymentId, requestId });
    expect(fetcher.mock.calls[2]).toEqual([
      `${controlOrigin}/v1/cloud-builds/uploads/${uploadId}`,
      expect.objectContaining({ method: "DELETE" }),
    ]);
    expect(fetcher.mock.calls[3]).toEqual([
      `${controlOrigin}/v1/cloud-builds/deployments/${deploymentId}`,
      expect.objectContaining({ method: "DELETE", body: JSON.stringify({ requestId }) }),
    ]);
    expect(fetcher.mock.calls.every(([url]) => String(url).startsWith(`${controlOrigin}/`))).toBe(
      true,
    );
  });

  it.each([
    "http://control.amble.test",
    "https://control.amble.test/",
    "https://control.amble.test/path",
    "https://user:secret@control.amble.test",
    "https://control.amble.test:444",
    "https://127.0.0.1",
    "https://preview.amble.test",
    `https://${deploymentId}.${previewDomain}`,
  ])("rejects unsafe control configuration %s without retrieving credentials", (invalidOrigin) => {
    const getAccessToken = vi.fn(async () => credential);
    expect(() =>
      createAmbleCloudBuildTransport({
        controlOrigin: invalidOrigin,
        previewDomain,
        getAccessToken,
        ...accountOptions,
      }),
    ).toThrow("Check the cloud build settings.");
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  it("denies edited manifests, path injection and tampered bytes before network access", async () => {
    const { transport, fetcher, getAccessToken } = fixture();
    await expect(
      transport.stage({ ...staged, manifestSha256: "0".repeat(64) }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.INVALID_INPUT });
    await expect(
      transport.stage({
        ...staged,
        manifest: { ...manifest, runtime: { ...manifest.runtime!, entrypoint: "../server.js" } },
      }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.INVALID_INPUT });
    await expect(
      transport.upload({ uploadId: "../outside", fileIndex: 0, bytes, sha256 }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.INVALID_INPUT });
    await expect(
      transport.upload({ uploadId, fileIndex: 0, bytes: Buffer.from("changed"), sha256 }),
    ).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.INVALID_INPUT });
    expect(fetcher).not.toHaveBeenCalled();
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  it("keeps reviewed bytes immutable while waiting for credentials", async () => {
    let resolveToken!: (value: typeof credential) => void;
    const token = new Promise<typeof credential>((resolve) => {
      resolveToken = resolve;
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(empty());
    const transport = createAmbleCloudBuildTransport({
      controlOrigin,
      previewDomain,
      getAccessToken: () => token,
      fetch: fetcher,
      ...accountOptions,
    });
    const source = Uint8Array.from(bytes);
    const pending = transport.upload({ uploadId, fileIndex: 0, bytes: source, sha256 });
    source.fill(0);
    resolveToken(credential);
    await pending;
    expect(Buffer.from(fetcher.mock.calls[0]![1]!.body as Uint8Array)).toEqual(bytes);
  });

  it("binds token acquisition to the reviewed account and checks live account authority after it resolves", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const getAccessToken = vi.fn(async (expectedAccount: string) => ({
      accountId: expectedAccount,
      accessToken: credential.accessToken,
    }));
    const assertAccountAuthorized = vi.fn(() => {
      throw new Error("account changed /secret");
    });
    const transport = createAmbleCloudBuildTransport({
      controlOrigin,
      previewDomain,
      accountId,
      getAccessToken,
      assertAccountAuthorized,
      fetch: fetcher,
    });
    expect(transport.accountId).toBe(accountId);
    await expect(transport.stage(staged)).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.UNAVAILABLE,
    });
    expect(getAccessToken).toHaveBeenCalledWith(accountId);
    expect(assertAccountAuthorized).toHaveBeenCalledWith(accountId);
    expect(fetcher).not.toHaveBeenCalled();
    const swapped = createAmbleCloudBuildTransport({
      controlOrigin,
      previewDomain,
      ...accountOptions,
      getAccessToken: async () => ({ ...credential, accountId: "other-account" }),
      fetch: fetcher,
    });
    await expect(swapped.stage(staged)).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.SCOPE_DENIED,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("retains original activation expectations when the caller mutates its input while credentials await", async () => {
    let resolveToken!: (value: typeof credential) => void;
    const token = new Promise<typeof credential>((resolve) => {
      resolveToken = resolve;
    });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ ...deployment, visibility: "public" }));
    const transport = createAmbleCloudBuildTransport({
      controlOrigin,
      previewDomain,
      ...accountOptions,
      getAccessToken: () => token,
      fetch: fetcher,
    });
    const input = { ...activation, visibility: "private" as "private" | "public" };
    const pending = transport.activate(input);
    input.visibility = "public";
    resolveToken(credential);
    await expect(pending).rejects.toMatchObject({ code: CLOUD_BUILD_CODES.RESULT_UNKNOWN });
    expect(JSON.parse(fetcher.mock.calls[0]![1]!.body as string).visibility).toBe("private");
    expect(Object.isFrozen(transport)).toBe(true);
  });

  it.each([
    { ...deployment, previewUrl: "https://attacker.test/" },
    { ...deployment, previewUrl: `https://${deploymentId}.${previewDomain}/path` },
    { ...deployment, previewUrl: `https://${deploymentId}.${previewDomain}/?token=secret` },
    { ...deployment, previewUrl: `https://${"4".repeat(32)}.${previewDomain}/` },
    { ...deployment, deploymentId: "../escape" },
    { ...deployment, releaseId: "untrusted" },
    { ...deployment, bearer: "secret" },
    null,
  ])("denies malformed or unsafe deployment receipts", async (receipt) => {
    const { transport } = fixture(vi.fn<typeof fetch>().mockResolvedValue(json(receipt)));
    await expect(transport.inspect({ requestId })).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.TRANSPORT_DENIED,
    });
  });

  it.each([
    { ...deployment, visibility: "public" },
    { ...deployment, manifestSha256: "0".repeat(64) },
  ])(
    "preserves unknown outcome when activation does not match reviewed content or visibility",
    async (receipt) => {
      const { transport, fetcher } = fixture(
        vi.fn<typeof fetch>().mockResolvedValue(json(receipt)),
      );
      await expect(transport.activate(activation)).rejects.toMatchObject({
        code: CLOUD_BUILD_CODES.RESULT_UNKNOWN,
      });
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    () => new Response(null, { status: 302, headers: { location: "https://attacker.test/" } }),
    () => Object.defineProperty(json(deployment), "url", { value: "https://attacker.test/" }),
    () => Object.defineProperty(json(deployment), "redirected", { value: true }),
    () => new Response("{}", { headers: { "content-type": "text/plain" } }),
    () =>
      new Response("{}", {
        headers: { "content-type": "application/json", "content-length": "65537" },
      }),
    () =>
      new Response("{}", {
        headers: { "content-type": "application/json", "content-length": "bad" },
      }),
  ])("rejects redirects and untrusted reply formats", async (response) => {
    const { transport } = fixture(vi.fn<typeof fetch>().mockResolvedValue(response()));
    await expect(transport.inspect({ requestId })).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.TRANSPORT_DENIED,
    });
  });

  it("bounds streamed response bytes without relying on content-length", async () => {
    const cancel = vi.fn();
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(65_537));
        },
        cancel,
      }),
      { headers: { "content-type": "application/json" } },
    );
    const { transport } = fixture(vi.fn<typeof fetch>().mockResolvedValue(response));
    await expect(transport.inspect({ requestId })).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.TRANSPORT_DENIED,
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("redacts credential and provider failures and never retries uncertain activation/revocation", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("secret bearer /private/path"));
    const { transport } = fixture(fetcher);
    await expect(transport.activate(activation)).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.RESULT_UNKNOWN,
      message: "The cloud result is unknown. Check this upload before trying again.",
    });
    await expect(transport.revoke({ deploymentId, requestId })).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.RESULT_UNKNOWN,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const credentials = createAmbleCloudBuildTransport({
      controlOrigin,
      previewDomain,
      getAccessToken: async () => {
        throw new Error("secret credential failure");
      },
      fetch: fetcher,
      ...accountOptions,
    });
    await expect(credentials.inspect({ requestId })).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.UNAVAILABLE,
      message: "Cloud hosting is unavailable. Your local build is retained.",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("denies malformed credentials and HTTP account denials without reading response content", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("secret error", { status: 403 }));
    const invalid = createAmbleCloudBuildTransport({
      controlOrigin,
      previewDomain,
      getAccessToken: async () => ({ accountId, accessToken: "token\nsecret" }),
      fetch: fetcher,
      ...accountOptions,
    });
    await expect(invalid.inspect({ requestId })).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.SCOPE_DENIED,
    });
    expect(fetcher).not.toHaveBeenCalled();
    const { transport } = fixture(fetcher);
    await expect(transport.activate(activation)).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.SCOPE_DENIED,
    });
  });

  it("cancels before credentials are requested when caller already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const { transport, fetcher, getAccessToken } = fixture();
    await expect(transport.inspect({ requestId, signal: controller.signal })).rejects.toMatchObject(
      { code: CLOUD_BUILD_CODES.CANCELED },
    );
    expect(fetcher).not.toHaveBeenCalled();
    // Request setup does not await or expose a token once cancellation is observed.
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  it("times out ignored cancellation during credential retrieval and streamed reads", async () => {
    const create = (
      getAccessToken: () => Promise<typeof credential | null>,
      fetcher: typeof fetch,
    ) =>
      createAmbleCloudBuildTransport({
        controlOrigin,
        previewDomain,
        getAccessToken,
        fetch: fetcher,
        timeoutMs: 10,
        ...accountOptions,
      });
    const blockedCredential = create(() => new Promise(() => {}), vi.fn<typeof fetch>());
    await expect(blockedCredential.inspect({ requestId })).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.UNAVAILABLE,
    });
    const cancel = vi.fn();
    const stalled = new Response(new ReadableStream({ cancel }), {
      headers: { "content-type": "application/json" },
    });
    const blockedBody = create(
      async () => credential,
      vi.fn<typeof fetch>().mockResolvedValue(stalled),
    );
    await expect(blockedBody.activate(activation)).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.RESULT_UNKNOWN,
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("retains an unknown result for a sent request and disposes a late ignored-abort fetch response", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const transport = createAmbleCloudBuildTransport({
      controlOrigin,
      previewDomain,
      ...accountOptions,
      getAccessToken: async () => credential,
      fetch: fetcher,
      timeoutMs: 10,
    });
    await expect(transport.activate(activation)).rejects.toMatchObject({
      code: CLOUD_BUILD_CODES.RESULT_UNKNOWN,
    });
    const cancel = vi.fn();
    resolveFetch(new Response(new ReadableStream({ cancel })));
    await Promise.resolve();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
