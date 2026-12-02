import { createHash } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  CHECKPOINT_CODES,
  createConfiguredCloudCheckpointBindingResolver,
  validateCheckpointBundle,
  type CheckpointBundle,
  type CheckpointScope,
} from "./index.js";

function pendingUntilAborted(init?: RequestInit) {
  return new Promise<Response>((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  });
}

const digest = (text: string) => createHash("sha256").update(text).digest("hex");
const scope: CheckpointScope = {
  principalId: "account",
  projectId: "cloud-project",
  workspaceId: "transfer-workspace",
  cloudComputerId: "cloud",
};
const expiresAt = "2026-10-22T16:00:00.000Z";
const input = {
  actorPrincipalId: "local-device",
  localWorkspaceId: "local-workspace",
  localProjectId: "local-project",
  cloudComputerId: "cloud",
  bindingToken: "b".repeat(43),
};
const now = () => Date.parse("2026-10-22T15:00:00Z");
const verify = () => ({ scope, expiresAt, allowedActions: ["verify", "put", "get"] });
function bundle(): CheckpointBundle {
  const manifest = {
    version: 1 as const,
    scope,
    createdAt: "2026-10-22T15:00:00.000Z",
    parentRevision: null,
    git: { head: null, branch: null, dirty: false, statusHash: digest("non-git") },
    continuation: null,
    files: [{ path: "app.ts", bytes: 4, sha256: digest("code") }],
    totalBytes: 4,
  };
  return validateCheckpointBundle({
    revision: digest(JSON.stringify(manifest)),
    manifest,
    contents: { "app.ts": "Y29kZQ==" },
    continuationText: null,
  });
}
const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
function fixture() {
  const snapshot = bundle();
  const fetcher = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const action = new URL(String(url)).pathname.split("/").at(-1);
    if (action === "verify") return json(verify());
    if (action === "get") return json(snapshot);
    return json({ revision: snapshot.revision, syncedAt: "2026-10-22T15:00:00.000Z" });
  });
  const resolve = createConfiguredCloudCheckpointBindingResolver({
    endpoint: "https://control.example",
    hostId: "source-host",
    fetch: fetcher,
    now,
  });
  return { snapshot, fetcher, resolve };
}
afterEach(() => vi.useRealTimers());

describe("configured checkpoint broker transport", () => {
  test("exposes an automatic sync grant only when verify reports one and maps quota to a limit", async () => {
    const f = fixture();
    expect((await f.resolve(input)).automaticSync).toBeUndefined();
    f.fetcher.mockImplementation(async (url: string | URL | Request) => {
      const action = new URL(String(url)).pathname.split("/").at(-1);
      if (action === "verify")
        return json({
          ...verify(),
          automaticSync: { grantId: "grant-1", renewAfter: "2026-10-22T15:30:00.000Z" },
        });
      return json({ code: "CLOUD_WORKSPACE_QUOTA" }, 402);
    });
    const binding = await f.resolve({ ...input, bindingToken: "lsg_" + "g".repeat(40) });
    expect(binding.automaticSync?.grantId).toBe("grant-1");
    expect(binding.automaticSync?.credential()).toEqual({
      token: "lsg_" + "g".repeat(40),
      grantId: "grant-1",
      expiresAt,
      renewAfter: "2026-10-22T15:30:00.000Z",
    });
    await expect(binding.transport.put(scope, f.snapshot)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.STORAGE_LIMIT,
    });
  });
  test("reads the existing scoped latest route without exposing tokens and validates its receipt", async () => {
    const f = fixture();
    const binding = await f.resolve(input);
    expect(await binding.transport.latest!(scope)).toEqual({
      revision: f.snapshot.revision,
      syncedAt: "2026-10-22T15:00:00.000Z",
    });
    const [url, init] = f.fetcher.mock.calls.at(-1)!;
    expect(url).toBe("https://control.example/v1/cloud-checkpoint-bindings/latest");
    expect(init?.body).toBe("{}");
    expect(init?.headers).toMatchObject({ authorization: `Bearer ${input.bindingToken}` });
    f.fetcher.mockResolvedValueOnce(json(null));
    expect(await binding.transport.latest!(scope)).toBeNull();
    f.fetcher.mockResolvedValueOnce(json({ revision: "wrong", syncedAt: "bad" }));
    await expect(binding.transport.latest!(scope)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.TAMPERED,
    });
    const calls = f.fetcher.mock.calls.length;
    await expect(
      binding.transport.latest!({ ...scope, projectId: "foreign" }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.DENIED });
    expect(f.fetcher).toHaveBeenCalledTimes(calls);
  });
  test("uses only the fixed HTTPS origin, exact host mapping and scoped capability header", async () => {
    const f = fixture();
    const binding = await f.resolve(input);
    expect(binding.scope).toEqual(scope);
    const [url, init] = f.fetcher.mock.calls[0]!;
    expect(url).toBe("https://control.example/v1/cloud-checkpoint-bindings/verify");
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      headers: {
        authorization: `Bearer ${input.bindingToken}`,
        "content-type": "application/json",
      },
    });
    expect(JSON.parse(init!.body as string)).toEqual({
      sourceHostId: "source-host",
      localWorkspaceId: "local-workspace",
      localProjectId: "local-project",
    });
    expect(init!.body).not.toContain(input.bindingToken);
    expect(JSON.stringify(binding)).not.toContain(input.bindingToken);
    expect(await binding.authorize("capture")).toBe(true);
    expect(await binding.transport.put(scope, f.snapshot)).toEqual({
      revision: f.snapshot.revision,
    });
    expect(await binding.transport.get(scope, f.snapshot.revision)).toEqual(f.snapshot);
  });
  test.each([
    "http://control.example",
    "https://user:password@control.example",
    "https://control.example/path",
    "https://control.example/?token=secret",
    "file:///tmp/control",
  ])("rejects unsafe configured endpoint %s before any request", (endpoint) => {
    const fetcher = vi.fn();
    expect(() =>
      createConfiguredCloudCheckpointBindingResolver({
        endpoint,
        hostId: "source-host",
        fetch: fetcher,
      }),
    ).toThrow(CHECKPOINT_CODES.INVALID);
    expect(fetcher).not.toHaveBeenCalled();
  });
  test("denies invalid, expired and wrong-target capabilities without exposing broker bodies", async () => {
    const f = fixture();
    await expect(f.resolve({ ...input, bindingToken: "short" })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(f.fetcher).not.toHaveBeenCalled();
    for (const response of [
      json({ private: input.bindingToken }, 403),
      json({ ...verify(), expiresAt: "2026-10-21T00:00:00Z" }),
      json({ ...verify(), scope: { ...scope, cloudComputerId: "other" } }),
    ]) {
      f.fetcher.mockResolvedValueOnce(response);
      await expect(f.resolve(input)).rejects.toSatisfy((error: Error & { code: string }) => {
        expect(error.code).toBe(CHECKPOINT_CODES.DENIED);
        expect(error.message).not.toContain(input.bindingToken);
        return true;
      });
    }
  });
  test("rechecks broker authority and denies revoked or remapped scopes and missing actions", async () => {
    const f = fixture();
    const binding = await f.resolve(input);
    f.fetcher.mockResolvedValueOnce(json({}, 401));
    expect(await binding.authorize("upload")).toBe(false);
    f.fetcher.mockResolvedValueOnce(json({ ...verify(), scope: { ...scope, projectId: "other" } }));
    expect(await binding.authorize("restore")).toBe(false);
    f.fetcher.mockResolvedValueOnce(json({ ...verify(), allowedActions: ["verify", "get"] }));
    expect(await binding.authorize("upload")).toBe(false);
    f.fetcher.mockResolvedValueOnce(json({ ...verify(), expiresAt: "2026-10-22T17:00:00Z" }));
    expect(await binding.authorize("read")).toBe(false);
  });
  test("blocks cross-scope calls before egress and checks every received byte hash", async () => {
    const f = fixture();
    const binding = await f.resolve(input);
    const count = f.fetcher.mock.calls.length;
    await expect(
      binding.transport.get({ ...scope, projectId: "other" }, f.snapshot.revision),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.DENIED });
    await expect(
      binding.transport.put({ ...scope, projectId: "other" }, f.snapshot),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.DENIED });
    expect(f.fetcher).toHaveBeenCalledTimes(count);
    f.fetcher.mockResolvedValueOnce(json({ ...f.snapshot, contents: { "app.ts": "YmFk" } }));
    await expect(binding.transport.get(scope, f.snapshot.revision)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.TAMPERED,
    });
    f.fetcher.mockResolvedValueOnce(json({ revision: "f".repeat(64), syncedAt: expiresAt }));
    await expect(binding.transport.put(scope, f.snapshot)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.INCOMPLETE,
    });
  });
  test("bounds announced and streamed responses, rejects redirects and redacts malformed failures", async () => {
    const f = fixture();
    f.fetcher.mockResolvedValueOnce(json(verify(), 200, { "content-length": "8193" }));
    await expect(f.resolve(input)).rejects.toMatchObject({ code: CHECKPOINT_CODES.BLOCKED });
    f.fetcher.mockResolvedValueOnce(new Response("x".repeat(8193), { status: 200 }));
    await expect(f.resolve(input)).rejects.toMatchObject({ code: CHECKPOINT_CODES.BLOCKED });
    const redirected = json(verify());
    Object.defineProperty(redirected, "redirected", { value: true });
    f.fetcher.mockResolvedValueOnce(redirected);
    await expect(f.resolve(input)).rejects.toMatchObject({ code: CHECKPOINT_CODES.UNAVAILABLE });
    f.fetcher.mockResolvedValueOnce(new Response(`broken JSON ${input.bindingToken}`));
    await expect(f.resolve(input)).rejects.toSatisfy(
      (error: Error) => !error.message.includes(input.bindingToken),
    );
    f.fetcher.mockRejectedValueOnce(new Error(`private transport detail ${input.bindingToken}`));
    await expect(f.resolve(input)).rejects.toMatchObject({ message: CHECKPOINT_CODES.UNAVAILABLE });
  });
  test("owns and aborts its bounded request timeout", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn((_url: string | URL | Request, init?: RequestInit) =>
      pendingUntilAborted(init),
    );
    const resolve = createConfiguredCloudCheckpointBindingResolver({
      endpoint: "https://control.example",
      hostId: "source-host",
      fetch: fetcher,
      timeoutMs: 100,
      now,
    });
    const rejected = expect(resolve(input)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.UNAVAILABLE,
    });
    await vi.advanceTimersByTimeAsync(100);
    await rejected;
  });
});
