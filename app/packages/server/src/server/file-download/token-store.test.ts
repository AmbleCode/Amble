import { describe, expect, it, vi } from "vitest";
import { DownloadTokenStore, MAX_PENDING_DOWNLOAD_TOKENS } from "./token-store.js";

const fixture = (
  overrides: Partial<Parameters<typeof DownloadTokenStore.prototype.issueToken>[0]> = {},
) => ({
  path: "notes.txt",
  absolutePath: "/workspace/notes.txt",
  fileName: "notes.txt",
  mimeType: "text/plain",
  size: 12,
  ...overrides,
});

describe("DownloadTokenStore issuer revocation", () => {
  it("bounds pending issuance without evicting already issued concurrent downloads", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    store.setIssuerAuthority(() => true);
    const issued = Array.from({ length: MAX_PENDING_DOWNLOAD_TOKENS }, (_, index) =>
      store.issueToken(fixture(index % 2 ? { issuerPrincipalId: "device-a" } : {})),
    );
    expect(() => store.issueToken(fixture())).toThrow("Too many pending downloads");
    for (const entry of issued) expect(store.consumeToken(entry.token)?.path).toBe("notes.txt");
    expect(store.consumeToken(store.issueToken(fixture()).token)).not.toBeNull();
  });

  it("reclaims capacity on expiry before checking the pending limit", () => {
    let now = 1000;
    const store = new DownloadTokenStore({ ttlMs: 60_000, now: () => now });
    const expired = Array.from({ length: MAX_PENDING_DOWNLOAD_TOKENS }, () =>
      store.issueToken(fixture()),
    );
    now += 60_000;
    const current = store.issueToken(fixture());
    expect(store.consumeToken(expired[0].token)).toBeNull();
    expect(store.consumeToken(current.token)).not.toBeNull();
  });

  it("reclaims capacity on revocation without stopping other issuers' active downloads", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    store.setIssuerAuthority(() => true);
    const other = store.issueToken(fixture({ issuerPrincipalId: "device-b" }));
    const otherStream = vi.fn();
    store.observeStream("device-b", otherStream);
    for (let index = 1; index < MAX_PENDING_DOWNLOAD_TOKENS; index++)
      store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    expect(() => store.issueToken(fixture())).toThrow("Too many pending downloads");
    expect(store.revokeForPrincipal("device-a")).toBe(MAX_PENDING_DOWNLOAD_TOKENS - 1);
    expect(otherStream).not.toHaveBeenCalled();
    expect(store.consumeToken(other.token)).not.toBeNull();
    expect(store.issueToken(fixture()).token).toBeTypeOf("string");
  });

  it("keeps an unbound capability working, as the local owner session issues", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    const entry = store.issueToken(fixture());
    expect(entry.issuerPrincipalId).toBeUndefined();
    expect(store.consumeToken(entry.token)?.absolutePath).toBe("/workspace/notes.txt");
  });

  it("redeems a bound capability while its issuer still holds the grant", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    store.setIssuerAuthority(() => true);
    const entry = store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    expect(store.consumeToken(entry.token)?.path).toBe("notes.txt");
  });

  it("denies a bound capability once its issuer loses the grant", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    let authorized = true;
    store.setIssuerAuthority(() => authorized);
    const entry = store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    authorized = false;
    expect(store.consumeToken(entry.token)).toBeNull();
  });

  it("denies a bound capability while no authority is installed", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    const entry = store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    expect(store.consumeToken(entry.token)).toBeNull();
  });

  it("treats authority that throws as no authority", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    store.setIssuerAuthority(() => {
      throw new Error("OWNER_CREDENTIAL_DENIED");
    });
    const entry = store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    expect(store.consumeToken(entry.token)).toBeNull();
  });

  it("spends a denied capability exactly like an expired one", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    let authorized = true;
    store.setIssuerAuthority(() => authorized);
    const entry = store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    authorized = false;
    expect(store.consumeToken(entry.token)).toBeNull();
    // A denied token cannot be retried once the issuer is authorized again.
    authorized = true;
    expect(store.consumeToken(entry.token)).toBeNull();
  });

  it("withdraws only the revoked principal's outstanding capabilities", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    store.setIssuerAuthority(() => true);
    const mine = store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    const other = store.issueToken(fixture({ issuerPrincipalId: "device-b" }));
    expect(store.revokeForPrincipal("device-a")).toBe(1);
    expect(store.consumeToken(mine.token)).toBeNull();
    expect(store.consumeToken(other.token)?.path).toBe("notes.txt");
  });

  it("leaves the local owner capability untouched by device revocation", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    store.setIssuerAuthority(() => true);
    const local = store.issueToken(fixture());
    expect(store.revokeForPrincipal("device-a")).toBe(0);
    expect(store.consumeToken(local.token)?.path).toBe("notes.txt");
  });

  it("stops only the affected in-flight stream", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    store.setIssuerAuthority(() => true);
    const mine = vi.fn();
    const other = vi.fn();
    store.observeStream("device-a", mine);
    store.observeStream("device-b", other);
    store.revokeForPrincipal("device-a");
    expect(mine).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it("a stream whose stop throws does not block the remaining teardown", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    const second = vi.fn();
    store.observeStream("device-a", () => {
      throw new Error("stream already closed");
    });
    store.observeStream("device-a", second);
    expect(() => store.revokeForPrincipal("device-a")).not.toThrow();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("releases bound stream state on deregistration", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    const stop = vi.fn();
    const release = store.observeStream("device-a", stop);
    release();
    release();
    store.revokeForPrincipal("device-a");
    expect(stop).not.toHaveBeenCalled();
  });

  it("a release predating a revocation does not orphan a later stream", () => {
    // The captured registration set outlives the map entry the revocation deleted,
    // so every old release must run before the next revocation is trusted. After A
    // and B are revoked, A's release leaves the old set at size 1, and B's release
    // empties it -- which is the moment that must not delete the newer registration.
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    const first = vi.fn();
    const second = vi.fn();
    const later = vi.fn();
    const releaseFirst = store.observeStream("device-a", first);
    const releaseSecond = store.observeStream("device-a", second);
    expect(store.revokeForPrincipal("device-a")).toBe(0);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    store.observeStream("device-a", later);
    releaseFirst();
    releaseSecond();

    // The re-registered stream must still be reachable by the next revocation.
    expect(store.revokeForPrincipal("device-a")).toBe(0);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("a single stale release cannot orphan a later stream either", () => {
    const store = new DownloadTokenStore({ ttlMs: 60_000 });
    const stale = vi.fn();
    const later = vi.fn();
    const releaseStale = store.observeStream("device-a", stale);
    expect(store.revokeForPrincipal("device-a")).toBe(0);

    store.observeStream("device-a", later);
    releaseStale();

    expect(store.revokeForPrincipal("device-a")).toBe(0);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("keeps single-use and expiry behavior for a bound capability", () => {
    let now = 1_000;
    const store = new DownloadTokenStore({ ttlMs: 60_000, now: () => now });
    store.setIssuerAuthority(() => true);
    const entry = store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    expect(store.consumeToken(entry.token)).not.toBeNull();
    expect(store.consumeToken(entry.token)).toBeNull();
    const second = store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    now += 60_001;
    expect(store.consumeToken(second.token)).toBeNull();
  });

  it("keeps the issuer index consistent when issuance prunes an expired capability", () => {
    let now = 1_000;
    const store = new DownloadTokenStore({ ttlMs: 60_000, now: () => now });
    store.setIssuerAuthority(() => true);
    store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    now += 60_001;
    // This issuance prunes the expired entry, so revocation must not count it.
    store.issueToken(fixture({ issuerPrincipalId: "device-a" }));
    expect(store.revokeForPrincipal("device-a")).toBe(1);
    expect(store.revokeForPrincipal("device-a")).toBe(0);
  });
});
