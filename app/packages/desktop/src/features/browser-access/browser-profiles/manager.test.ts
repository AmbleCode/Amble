import { describe, expect, it, vi } from "vitest";
import { BrowserProfilesManager } from "./manager.js";
import { writeCookie } from "./cookies.js";
import { cookie, fixture } from "./testing.js";

describe("named browser identities", () => {
  it.each(["Customer\u0000name", "Customer\u001fname", "Customer\u007fname"])(
    "rejects control characters in profile labels: %j",
    async (name) => {
      const manager = await BrowserProfilesManager.open(fixture().deps);
      await expect(manager.create(name)).rejects.toMatchObject({
        code: "BROWSER_PROFILE_NAME_INVALID",
      });
      expect(manager.list().map((profile) => profile.name)).toEqual(["Default"]);
    },
  );
  it("captures original partition as Default and rejects private, unknown and forged partitions", async () => {
    const manager = await BrowserProfilesManager.open(fixture().deps);
    expect(manager.getProfile("default").partition).toBe("persist:paseo-browser");
    expect(manager.isAllowedPartition("persist:paseo-browser")).toBe(true);
    expect(manager.isAllowedPartition("persist:amble-private-preview-secret")).toBe(false);
    expect(manager.isAllowedPartition("persist:amble-browser-profile-../escape")).toBe(false);
    expect(manager.profileForPartition("persist:unregistered")).toBeNull();
    expect(() => manager.getProfile("missing")).toThrow("unavailable");
  });
  it("persists named profiles across restart and isolates cookie storage", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const a = await manager.create("Admin");
    const b = await manager.create("Customer");
    expect(a.partition).not.toBe(b.partition);
    await env.deps
      .fromPartition(a.partition)
      .cookies.set({ ...cookie("example.com"), url: "https://example.com/" });
    expect(await env.deps.fromPartition(b.partition).cookies.get({})).toEqual([]);
    const reopened = await BrowserProfilesManager.open(env.deps);
    expect(reopened.getProfile(a.id).name).toBe("Admin");
    expect(reopened.getProfile(a.id).partition).toBe(a.partition);
    expect((await reopened.rename(a.id, "Administrator")).name).toBe("Administrator");
    await expect(reopened.create("Customer")).rejects.toMatchObject({
      code: "BROWSER_PROFILE_NAME_EXISTS",
    });
  });
  it("persists, migrates and edits identity colours", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    expect(manager.getProfile("default").color).toBeNull();
    const first = await manager.create("Alpha", "teal");
    const second = await manager.create("Beta");
    expect(first.color).toBe("teal");
    expect(second.color).toBe("violet");
    expect(env.metadata()).toMatchObject({
      profiles: [
        { id: first.id, color: "teal" },
        { id: second.id, color: "violet" },
      ],
    });
    expect((await manager.rename(first.id, "Alpha renamed", "pink")).color).toBe("pink");
    const reopened = await BrowserProfilesManager.open(env.deps);
    expect(reopened.getProfile(first.id).color).toBe("pink");
    expect(reopened.getProfile(second.id).color).toBe("violet");
    const legacyId = "11111111-1111-4111-8111-111111111111";
    const legacy = await BrowserProfilesManager.open(
      fixture({ version: 1, profiles: [{ id: legacyId, name: "Legacy" }] }).deps,
    );
    expect(legacy.getProfile(legacyId).color).toBe("violet");
  });
  it("retains current sign-ins and does not publish failed catalog writes", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const original = manager.getProfile("default");
    const store = env.deps.fromPartition(original.partition).cookies;
    await store.set({ ...cookie("example.com"), url: "https://example.com/" });
    env.failSave();
    await expect(manager.create("Failed")).rejects.toMatchObject({
      code: "BROWSER_PROFILE_STORAGE_FAILED",
    });
    expect(manager.list()).toHaveLength(1);
    expect(await store.get({})).toHaveLength(1);
    await expect(manager.delete("default")).rejects.toMatchObject({
      code: "BROWSER_PROFILE_DEFAULT",
    });
    await expect(manager.rename("default", "x")).rejects.toMatchObject({
      code: "BROWSER_PROFILE_DEFAULT",
    });
  });
  it("removes a profile's data for tabs routed through other computers", async () => {
    const env = fixture();
    const routed: string[] = [];
    const released: string[] = [];
    const manager = await BrowserProfilesManager.open({
      ...env.deps,
      routedPartitions: async () => routed,
      releaseRouted: (id) => released.push(id),
    });
    const profile = await manager.create("Remote");
    routed.push(`persist:paseo-browser-host-${"a".repeat(16)}-profile-${profile.id}`);
    const store = env.deps.fromPartition(routed[0]!).cookies;
    await store.set({ ...cookie("example.com"), url: "https://example.com/" });
    await manager.delete(profile.id);
    expect(await store.get({})).toEqual([]);
    expect(released).toEqual([profile.id]);
  });
  it("denies deletion, cloning and import for active/parked tabs and popup windows", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const profile = await manager.create("Busy");
    env.guests.set(profile.partition, 2);
    const review = manager.reviewImport(1, profile.id, JSON.stringify([cookie("example.com")]));
    await expect(manager.delete(profile.id)).rejects.toMatchObject({
      code: "BROWSER_PROFILE_IN_USE",
    });
    await expect(manager.clone(profile.id, "Clone")).rejects.toMatchObject({
      code: "BROWSER_PROFILE_IN_USE",
    });
    await expect(manager.applyImport(1, review.token, ["example.com"])).rejects.toMatchObject({
      code: "BROWSER_PROFILE_IN_USE",
    });
    expect(manager.getProfile(profile.id).activeTabs).toBe(2);
    env.guests.clear();
    await manager.delete(profile.id);
    expect(manager.isAllowedPartition(profile.partition)).toBe(false);
  });
  it("clears a named profile's site data, keeps the profile and leaves others alone", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const profile = await manager.create("Customer");
    const session = env.deps.fromPartition(profile.partition);
    const cleared = [
      vi.spyOn(session, "clearStorageData"),
      vi.spyOn(session, "clearCache"),
      vi.spyOn(session, "clearAuthCache"),
    ];
    const other = vi.spyOn(
      env.deps.fromPartition(manager.getProfile("default").partition),
      "clearStorageData",
    );
    env.guests.set(profile.partition, 1);
    await expect(manager.clearData(profile.id)).rejects.toMatchObject({
      code: "BROWSER_PROFILE_IN_USE",
    });
    for (const spy of cleared) expect(spy).not.toHaveBeenCalled();
    env.guests.clear();
    await manager.clearData(profile.id);
    for (const spy of cleared) expect(spy).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(manager.getProfile(profile.id).name).toBe("Customer");
    await expect(manager.clearData("default")).rejects.toMatchObject({
      code: "BROWSER_PROFILE_DEFAULT",
    });
  });
  it("binds reviews to a caller, target and expiry, and never reveals cookie values", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const review = manager.reviewImport(
      11,
      "default",
      JSON.stringify([cookie("example.com", "private-name", "secret-value")]),
    );
    expect(JSON.stringify(review)).not.toContain("secret-value");
    expect(JSON.stringify(review)).not.toContain("private-name");
    await expect(manager.applyImport(12, review.token, ["example.com"])).rejects.toMatchObject({
      code: "BROWSER_PROFILE_REVIEW_STALE",
    });
    env.advance(300_001);
    await expect(manager.applyImport(11, review.token, ["example.com"])).rejects.toMatchObject({
      code: "BROWSER_PROFILE_REVIEW_STALE",
    });
    const next = manager.reviewImport(11, "default", JSON.stringify([cookie("example.com")]));
    manager.forgetCaller(11);
    await expect(manager.applyImport(11, next.token, ["example.com"])).rejects.toMatchObject({
      code: "BROWSER_PROFILE_REVIEW_STALE",
    });
  });
  it("clones supported cookies into a new persistent partition with explicit omissions", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const source = manager.getProfile("default");
    const store = env.deps.fromPartition(source.partition).cookies;
    // Electron derives host-only scope from the absence of a domain attribute.
    // Seeding set({...cookie(), domain, hostOnly:true}) describes a domain cookie,
    // since hostOnly is read metadata rather than an Electron set option.
    await writeCookie(store, cookie("example.com", "host-session", "host-value"));
    await writeCookie(store, cookie(".example.com", "domain-session", "domain-value"));
    const sourceCookies = await store.get({});
    const scopes = [
      {
        domain: "example.com",
        hostOnly: true,
        name: "host-session",
        value: "host-value",
        secure: true,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
      {
        domain: ".example.com",
        hostOnly: false,
        name: "domain-session",
        value: "domain-value",
        secure: true,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
    ];
    expect(sourceCookies).toMatchObject(scopes);
    const clone = await manager.clone("default", "Clone");
    expect(clone.profile.partition).not.toBe(source.partition);
    const destination = env.deps.fromPartition(clone.profile.partition).cookies;
    const clonedCookies = await destination.get({});
    expect(clonedCookies).toHaveLength(2);
    expect(clonedCookies).toMatchObject(scopes);
    await writeCookie(destination, cookie("example.com", "host-session", "clone-only-value"));
    expect(await store.get({})).toEqual(sourceCookies);
    expect(clone.omissions[0].reason).toContain("IndexedDB");
  });
  it("rejects cookies that expire after review before clearing any destination cookies", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const review = manager.reviewImport(
      1,
      "default",
      JSON.stringify([{ ...cookie("example.com"), expirationDate: 2_000_000_000_001 / 1000 }]),
    );
    env.advance(2);
    await expect(manager.applyImport(1, review.token, ["example.com"])).rejects.toMatchObject({
      code: "BROWSER_PROFILE_REVIEW_STALE",
    });
    expect(env.sessions.size).toBe(0);
  });
  it("rechecks authority after waiting for a prior catalog operation", async () => {
    const env = fixture();
    let release!: () => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const original = env.deps.initializePartition;
    const manager = await BrowserProfilesManager.open(env.deps);
    env.deps.initializePartition = async (partition) => {
      await original(partition);
      await new Promise<void>((resolve) => {
        release = resolve;
        markStarted();
      });
    };
    const first = manager.create("First");
    await started;
    let allowed = true;
    const second = manager.create("Second", () => {
      if (!allowed) throw new Error("denied");
    });
    allowed = false;
    release();
    await first;
    await expect(second).rejects.toThrow("denied");
    expect(manager.list().map((item) => item.name)).toEqual(["Default", "First"]);
  });
  it("does not publish or persist a new profile after admission ends during partition initialization", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    let allowed = true;
    env.deps.initializePartition = async () => {
      allowed = false;
    };
    await expect(
      manager.create("Withdrawn", () => {
        if (!allowed) throw new Error("denied");
      }),
    ).rejects.toThrow("denied");
    expect(manager.list().map((profile) => profile.name)).toEqual(["Default"]);
    expect(env.metadata()).toBeNull();
  });
  it("does not clone secret cookies after authority ends during the source read", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const source = env.deps.fromPartition(manager.getProfile("default").partition).cookies;
    source.values = [cookie("example.com", "secret", "source-value")];
    const get = source.get.bind(source);
    let allowed = true;
    source.get = async () => {
      const values = await get();
      allowed = false;
      return values;
    };
    await expect(
      manager.clone("default", "Withdrawn clone", () => {
        if (!allowed) throw new Error("denied");
      }),
    ).rejects.toThrow("denied");
    expect(manager.list().map((profile) => profile.name)).toEqual(["Default"]);
    expect(env.sessions.size).toBe(1);
    expect(env.metadata()).toBeNull();
  });
  it("rejects malicious persisted partitions and preserves invalid catalog for recovery", async () => {
    const env = fixture({ version: 1, profiles: [{ id: "../../../private", name: "Bad" }] });
    await expect(BrowserProfilesManager.open(env.deps)).rejects.toMatchObject({
      code: "BROWSER_PROFILE_STORAGE_INVALID",
    });
    expect(env.metadata()).toEqual({
      version: 1,
      profiles: [{ id: "../../../private", name: "Bad" }],
    });
  });
  it("stops a deferred clone after disposal before opening a destination or committing its catalog", async () => {
    const env = fixture();
    const manager = await BrowserProfilesManager.open(env.deps);
    const source = env.deps.fromPartition(manager.getProfile("default").partition).cookies;
    let release!: (value: ReturnType<typeof cookie>[]) => void;
    let started!: () => void;
    const reading = new Promise<void>((resolve) => {
      started = resolve;
    });
    source.get = async () => {
      started();
      return new Promise((resolve) => {
        release = resolve;
      });
    };
    let initialized = 0;
    env.deps.initializePartition = async () => {
      initialized++;
    };
    const pending = manager.clone("default", "Must not exist");
    await reading;
    manager.dispose();
    release([cookie("example.com", "secret", "retained")]);
    await expect(pending).rejects.toMatchObject({ code: "BROWSER_PROFILE_UNAVAILABLE" });
    await manager.whenIdle();
    expect(initialized).toBe(0);
    expect(env.metadata()).toBeNull();
    expect(env.sessions.size).toBe(1);
  });
  describe("orphan partition cleanup hook", () => {
    const ID = "11111111-1111-4111-8111-111111111111";
    it("runs after the catalog validates and before any partition is initialized", async () => {
      const env = fixture({ version: 1, profiles: [{ id: ID, name: "Customer" }] });
      const events: string[] = [];
      let kept: string[] = [];
      const initialize = env.deps.initializePartition;
      await BrowserProfilesManager.open({
        ...env.deps,
        removeOrphanPartitions: async (ids) => {
          events.push("cleanup");
          kept = [...ids].sort();
        },
        initializePartition: async (partition) => {
          events.push("init");
          await initialize(partition);
        },
      });
      expect(events).toEqual(["cleanup", "init", "init"]);
      expect(kept).toEqual([ID, "default"]);
    });
    it("does not run for a missing or invalid catalog, and survives a failing cleanup", async () => {
      let calls = 0;
      const removeOrphanPartitions = async () => {
        calls++;
        throw new Error("locked");
      };
      await BrowserProfilesManager.open({ ...fixture().deps, removeOrphanPartitions });
      await expect(
        BrowserProfilesManager.open({
          ...fixture({ version: 2, profiles: [] }).deps,
          removeOrphanPartitions,
        }),
      ).rejects.toMatchObject({ code: "BROWSER_PROFILE_STORAGE_INVALID" });
      expect(calls).toBe(0);
      const manager = await BrowserProfilesManager.open({
        ...fixture({ version: 1, profiles: [] }).deps,
        removeOrphanPartitions,
      });
      expect(calls).toBe(1);
      expect(manager.list()).toEqual([expect.objectContaining({ id: "default" })]);
    });
  });

  it("keeps a profile's saved logins under its pre-rename partition and uses the current name otherwise", async () => {
    const id = "55555555-5555-4555-8555-555555555555";
    const saved = { version: 1, profiles: [{ id, name: "Customer" }] };
    const open = async (existing: string[]) =>
      BrowserProfilesManager.open({
        ...fixture(saved).deps,
        partitionDirectoryExists: (name) => existing.includes(name),
      });
    // v0.2.0 layout or nothing on disk: the current name, which v0.2.0 reads.
    expect((await open([])).getProfile(id).partition).toBe(`persist:amble-browser-profile-${id}`);
    expect((await open([`amble-browser-profile-${id}`])).getProfile(id).partition).toBe(
      `persist:amble-browser-profile-${id}`,
    );
    // A pre-rename directory (saved logins) still wins.
    expect((await open([`lyre-browser-profile-${id}`])).getProfile(id).partition).toBe(
      `persist:lyre-browser-profile-${id}`,
    );
  });
});
