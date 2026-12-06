import { expect, it, vi } from "vitest";
import {
  openSessionLinkForm,
  type SessionLinkDependencies,
  type CreatedSessionLink,
} from "./link-model";
import { serializeSessionBundle, type SessionBundle } from "./format";

const record = {
  id: "a".repeat(32),
  title: "Review",
  createdAt: "2026-10-16T12:00:00.000Z",
  expiresAt: "2026-10-17T12:00:00.000Z",
};
const url = `https://app.lyrestudio.net/share/${record.id}#${"s".repeat(43)}`;
const bundle = (): SessionBundle => ({
  format: "amble-session-reference",
  version: 1,
  purpose: "human-review-only",
  exportedAt: record.createdAt,
  title: "Review",
  provider: "codex",
  model: null,
  transcript: [{ kind: "user_message", timestamp: record.createdAt, text: "Review this" }],
  selection: { partial: true, description: "Selected visible messages" },
  workingTreeDiff: null,
  verification: [],
  redactions: 0,
});
function fixture(overrides: Partial<SessionLinkDependencies> = {}) {
  const dependencies: SessionLinkDependencies = {
    create: vi.fn(async () => ({ ...record, url })),
    list: vi.fn(async () => [record]),
    revoke: vi.fn(async () => {}),
    authorizeSource: vi.fn(async () => {}),
    requestId: vi.fn(() => "11111111-1111-4111-8111-111111111111"),
    copy: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    ...overrides,
  };
  const model = openSessionLinkForm(dependencies);
  return { dependencies, model };
}
it("opening, previewing and changing selection upload nothing; create sends the exact redacted snapshot once", async () => {
  const { model, dependencies } = fixture();
  const raw = serializeSessionBundle({
    ...bundle(),
    transcript: [{ kind: "user_message", timestamp: "now", text: '{"token":"private-value"}' }],
  });
  model.setPreview("a", raw);
  model.setLifetime(3600);
  expect(dependencies.create).not.toHaveBeenCalled();
  expect(JSON.parse(raw).transcript[0].text).toBe('{"token":"[REDACTED]"}');
  await model.create();
  await model.create();
  expect(dependencies.authorizeSource).toHaveBeenCalledExactlyOnceWith("a");
  expect(dependencies.create).toHaveBeenCalledExactlyOnceWith({
    requestId: "11111111-1111-4111-8111-111111111111",
    bundle: raw,
    expiresIn: 3600,
  });
  expect(dependencies.copy).not.toHaveBeenCalled();
  expect(dependencies.open).not.toHaveBeenCalled();
  await model.copy();
  await model.open();
  expect(dependencies.copy).toHaveBeenCalledExactlyOnceWith(url);
  expect(dependencies.open).toHaveBeenCalledExactlyOnceWith(url);
});
it("host denial prevents upload and cannot reveal a created link", async () => {
  const { model, dependencies } = fixture({
    authorizeSource: vi.fn(async () => {
      throw Error("revoked");
    }),
  });
  model.setPreview("a", serializeSessionBundle(bundle()));
  await model.create();
  expect(dependencies.create).not.toHaveBeenCalled();
  expect(model.getState().created).toBeNull();
  expect(model.getState().unknownCreation).toBe(false);
});
it.each(["ACCOUNT_AUTH_REQUIRED", "SESSION_LINK_SETUP_REQUIRED", "SESSION_LINK_LIMIT"])(
  "shows actionable known denial %s without claiming an unknown creation",
  async (code) => {
    const { model } = fixture({
      create: vi.fn(async () => {
        throw Error(code);
      }),
    });
    model.setPreview("a", serializeSessionBundle(bundle()));
    await model.create();
    expect(model.getState().error).toContain(code);
    expect(model.getState().unknownCreation).toBe(false);
    expect(model.getState().created).toBeNull();
  },
);
it.each(["selection", "close"])(
  "ignores stale authorization and does not upload after %s",
  async (kind) => {
    let release!: () => void;
    const { model, dependencies } = fixture({
      authorizeSource: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      ),
    });
    model.setPreview("a", serializeSessionBundle(bundle()));
    const work = model.create();
    if (kind === "close") model.close();
    else model.setPreview("b", serializeSessionBundle({ ...bundle(), title: "B" }));
    release();
    await work;
    expect(dependencies.create).not.toHaveBeenCalled();
    expect(model.getState().created).toBeNull();
  },
);
it.each(["selection", "close"])("ignores a late creation response after %s", async (kind) => {
  let release!: (value: typeof record & { url: string }) => void;
  const { model, dependencies } = fixture({
    create: vi.fn(
      () =>
        new Promise<CreatedSessionLink>((resolve) => {
          release = resolve;
        }),
    ),
  });
  model.setPreview("a", serializeSessionBundle(bundle()));
  const work = model.create();
  await vi.waitFor(() => expect(dependencies.create).toHaveBeenCalledTimes(1));
  if (kind === "close") model.close();
  else model.setPreview("b", serializeSessionBundle({ ...bundle(), title: "B" }));
  release({ ...record, url });
  await work;
  expect(model.getState().created).toBeNull();
});
it("unknown outcomes require refresh and reuse the same idempotency key", async () => {
  const create = vi
    .fn()
    .mockRejectedValueOnce(Error("connection lost"))
    .mockResolvedValueOnce({ ...record, url });
  const { model, dependencies } = fixture({ create });
  model.setPreview("a", serializeSessionBundle(bundle()));
  await model.create();
  await model.create();
  expect(create).toHaveBeenCalledTimes(1);
  expect(model.getState().unknownCreation).toBe(true);
  await model.refresh();
  await model.create();
  expect(create).toHaveBeenCalledTimes(2);
  expect(dependencies.requestId).toHaveBeenCalledTimes(1);
  expect(create.mock.calls[0][0]).toEqual(create.mock.calls[1][0]);
});
it("a duplicate pending create cannot hide an unknown upload outcome", async () => {
  let reject!: (reason: Error) => void;
  const create = vi.fn(
    () =>
      new Promise<CreatedSessionLink>((_resolve, fail) => {
        reject = fail;
      }),
  );
  const { model } = fixture({ create });
  model.setPreview("a", serializeSessionBundle(bundle()));
  const work = model.create();
  await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  await model.create();
  reject(Error("network lost"));
  await work;
  expect(create).toHaveBeenCalledTimes(1);
  expect(model.getState().unknownCreation).toBe(true);
});
it("lists metadata and removes only a confirmed own link", async () => {
  const { model, dependencies } = fixture();
  await model.refresh();
  await model.revoke("unlisted");
  expect(dependencies.revoke).not.toHaveBeenCalled();
  await model.revoke(record.id);
  expect(model.getState().links).toEqual([]);
  expect(dependencies.revoke).toHaveBeenCalledExactlyOnceWith(record.id);
});
it("confirmed revocation permits a fresh create intent while unknown retries keep their key", async () => {
  const { model, dependencies } = fixture({
    requestId: vi
      .fn()
      .mockReturnValueOnce("11111111-1111-4111-8111-111111111111")
      .mockReturnValueOnce("22222222-2222-4222-8222-222222222222"),
  });
  model.setPreview("a", serializeSessionBundle(bundle()));
  await model.create();
  await model.revoke(record.id);
  await model.create();
  expect(dependencies.create).toHaveBeenCalledTimes(2);
  expect(dependencies.requestId).toHaveBeenCalledTimes(2);
  expect(vi.mocked(dependencies.create).mock.calls[0][0].requestId).not.toBe(
    vi.mocked(dependencies.create).mock.calls[1][0].requestId,
  );
});
it("an ambiguous created link discovered and revoked through management permits a fresh create", async () => {
  const create = vi
    .fn()
    .mockRejectedValueOnce(Error("response lost"))
    .mockResolvedValueOnce({ ...record, url });
  const { model, dependencies } = fixture({
    create,
    requestId: vi
      .fn()
      .mockReturnValueOnce("11111111-1111-4111-8111-111111111111")
      .mockReturnValueOnce("22222222-2222-4222-8222-222222222222"),
  });
  model.setPreview("a", serializeSessionBundle(bundle()));
  await model.create();
  await model.refresh();
  await model.revoke(record.id);
  await model.create();
  expect(dependencies.requestId).toHaveBeenCalledTimes(2);
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[0][0].requestId).not.toBe(create.mock.calls[1][0].requestId);
});
it("rejects non-hosted URL responses and cannot copy or open them", async () => {
  const { model, dependencies } = fixture({
    create: vi.fn(async () => ({ ...record, url: "https://evil.invalid/share" })),
  });
  model.setPreview("a", serializeSessionBundle(bundle()));
  await model.create();
  await model.copy();
  await model.open();
  expect(model.getState().created).toBeNull();
  expect(dependencies.copy).not.toHaveBeenCalled();
  expect(dependencies.open).not.toHaveBeenCalled();
});
