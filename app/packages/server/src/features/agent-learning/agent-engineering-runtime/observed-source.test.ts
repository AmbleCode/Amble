import { describe, expect, it, vi } from "vitest";
import type {
  FileObserverCallback,
  FileObserverSubscription,
} from "../../../server/file-observer/index.js";
import type { ProjectReviewSourceAccess } from "../../review/project-review/index.js";
import type { RunEvidenceSource } from "../../verification/run-evidence/index.js";
import {
  createEngineeringObservedSource,
  type EngineeringSourceObservationPorts,
} from "./index.js";

function fixture() {
  let current = true,
    allowed = true;
  let callback: FileObserverCallback | null = null,
    metadataCallback: (() => void) | null = null;
  let source: RunEvidenceSource = { revision: "source", policyRevision: "policy" };
  const unsubscribe = vi.fn(async () => {}),
    metadataUnsubscribe = vi.fn(async () => {});
  const subscribe = vi.fn<EngineeringSourceObservationPorts["subscribe"]>(
    async (_root, listener) => {
      callback = listener;
      return { unsubscribe, updateIgnore: async () => {} };
    },
  );
  const metadata = vi.fn(async (changed: () => void) => {
    metadataCallback = changed;
    return { unsubscribe: metadataUnsubscribe };
  });
  const access: ProjectReviewSourceAccess = {
    root: process.cwd(),
    current: () => current,
    authorize: async () => allowed,
    writeCurrent: () => false,
  };
  const read = vi.fn(async (_access: ProjectReviewSourceAccess, _signal?: AbortSignal) => ({
    ...source,
  }));
  const owner = createEngineeringObservedSource(access, { subscribe, metadata }, read);
  return {
    owner,
    subscribe,
    metadata,
    read,
    unsubscribe,
    metadataUnsubscribe,
    change: (path = ".amble/review-presets.json") => callback?.(null, [{ path, type: "update" }]),
    fail: () => callback?.(new Error("native watch failed"), []),
    metadataChanged: () => metadataCallback?.(),
    unknown: () => {
      source = { revision: null, policyRevision: null };
    },
    revoke: () => {
      current = false;
    },
    deny: () => {
      allowed = false;
    },
  };
}

describe("explicit advisory source observation", () => {
  it("does no work until explicit inspection and rereads after installing existing watches", async () => {
    const f = fixture();
    expect(f.read).not.toHaveBeenCalled();
    expect(f.subscribe).not.toHaveBeenCalled();
    expect(f.owner.observed()).toBeNull();
    const first = await f.owner.refresh();
    expect(f.read).toHaveBeenCalledTimes(2);
    expect(f.subscribe).toHaveBeenCalledOnce();
    expect(f.metadata).toHaveBeenCalledOnce();
    expect(f.owner.observed()).toEqual(first);
    const copy = f.owner.observed()!;
    copy.revision = "mutation";
    expect(f.owner.observed()?.revision).toBe("source");
    expect(f.owner.current(first)).toBe(true);
    f.owner.dispose();
    await f.owner.settled();
    expect(f.unsubscribe).toHaveBeenCalledOnce();
    expect(f.metadataUnsubscribe).toHaveBeenCalledOnce();
  });
  it("invalidates on policy/file events immediately without scanning and requires an explicit refresh to requalify", async () => {
    const f = fixture(),
      initial = await f.owner.refresh(),
      generation = f.owner.generation();
    f.change();
    expect(f.owner.observed()).toBeNull();
    expect(f.owner.current(initial)).toBe(false);
    expect(f.owner.generation()).toBeGreaterThan(generation);
    expect(f.read).toHaveBeenCalledTimes(2);
    await f.owner.read();
    expect(f.owner.observed()).toBeNull();
    await f.owner.refresh();
    expect(f.owner.observed()).toEqual(initial);
    expect(f.subscribe).toHaveBeenCalledOnce();
    f.metadataChanged();
    expect(f.owner.observed()).toBeNull();
    f.owner.dispose();
    await f.owner.settled();
  });
  it("does not create a watcher for unknown or oversized bounded source reads", async () => {
    const f = fixture();
    f.unknown();
    expect(await f.owner.refresh()).toEqual({ revision: null, policyRevision: null });
    expect(f.subscribe).not.toHaveBeenCalled();
    expect(f.metadata).not.toHaveBeenCalled();
    expect(f.owner.observed()).toBeNull();
    f.owner.dispose();
    await f.owner.settled();
  });
  it("retires failed watches and does not automatically rescan or recover", async () => {
    const f = fixture();
    await f.owner.refresh();
    f.fail();
    expect(f.owner.observed()).toBeNull();
    expect(f.read).toHaveBeenCalledTimes(2);
    await f.owner.settled();
    expect(f.unsubscribe).toHaveBeenCalledOnce();
    expect(f.metadataUnsubscribe).toHaveBeenCalledOnce();
    expect(f.subscribe).toHaveBeenCalledOnce();
    await f.owner.refresh();
    expect(f.subscribe).toHaveBeenCalledTimes(2);
    f.owner.dispose();
    await f.owner.settled();
  });
  it("does not qualify a subscription that reports failure before setup resolves", async () => {
    const f = fixture();
    f.subscribe.mockImplementation(async (_root, callback) => {
      callback(new Error("watch unavailable"), []);
      return { unsubscribe: f.unsubscribe, updateIgnore: async () => {} };
    });
    await f.owner.refresh();
    expect(f.owner.observed()).toBeNull();
    await f.owner.settled();
    expect(f.unsubscribe).toHaveBeenCalledOnce();
    f.owner.dispose();
    await f.owner.settled();
  });
  it("rejects a changed read during the subscribe/reread boundary", async () => {
    const f = fixture();
    f.read
      .mockImplementationOnce(async () => ({ revision: "source", policyRevision: "policy" }))
      .mockImplementationOnce(async () => {
        f.change("actual-file.ts");
        return { revision: "source", policyRevision: "policy" };
      });
    await expect(f.owner.refresh()).rejects.toThrow("AGENT_ENGINEERING_SOURCE_CHANGED");
    expect(f.owner.observed()).toBeNull();
    f.owner.dispose();
    await f.owner.settled();
  });
  it("denies before reading/watching and suppresses already-observed data on current access loss", async () => {
    const f = fixture();
    f.deny();
    await expect(f.owner.refresh()).rejects.toThrow("AGENT_ENGINEERING_SOURCE_DENIED");
    expect(f.read).not.toHaveBeenCalled();
    expect(f.subscribe).not.toHaveBeenCalled();
    f.owner.dispose();
    await f.owner.settled();
    const g = fixture();
    await g.owner.refresh();
    g.revoke();
    expect(g.owner.observed()).toBeNull();
    g.owner.dispose();
    await g.owner.settled();
  });
  it("closes a late subscription on disposal without touching foreign observer state", async () => {
    const f = fixture();
    let finish!: (subscription: FileObserverSubscription) => void;
    f.subscribe.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const pending = f.owner.refresh();
    await vi.waitFor(() => expect(f.subscribe).toHaveBeenCalledOnce());
    f.owner.dispose();
    finish({ unsubscribe: f.unsubscribe, updateIgnore: async () => {} });
    await expect(pending).rejects.toThrow("AGENT_ENGINEERING_SOURCE_DENIED");
    await f.owner.settled();
    expect(f.unsubscribe).toHaveBeenCalledOnce();
    expect(f.metadata).not.toHaveBeenCalled();
    expect(f.owner.observed()).toBeNull();
  });
});
