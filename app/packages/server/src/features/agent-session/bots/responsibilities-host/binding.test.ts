import { expect, onTestFinished, test, vi } from "vitest";
import { BotsPagesError, BotsPagesService } from "../pages/index.js";
import type { BotsResponsibilityAccess } from "../responsibilities/index.js";
import { createResponsibilityAuthority } from "./authority.js";
import { agentId, fixture, target } from "./fixture.test-support.js";

/** Actual Pages serialization, with the same original-binding self authorization
 * used by the host tools. Other authority owners keep their injected fixtures. */
async function bindingFixture() {
  const f = fixture();
  let stored: unknown = null;
  let authorizationDepth = 0;
  let asyncAllowed = true;
  let releaseLookup: (() => void) | undefined;
  let lookupEntered: (() => void) | undefined;
  let heldLookup: Promise<void> | undefined;
  const pages = new BotsPagesService({
    persistence: {
      load: async () => {
        if (heldLookup && authorizationDepth === 0) {
          const held = heldLookup;
          heldLookup = undefined;
          lookupEntered?.();
          await held;
        }
        return structuredClone(stored);
      },
      save: async (_ownerId, state) => {
        stored = structuredClone(state);
      },
    },
  });
  onTestFinished(() => {
    releaseLookup?.();
    pages.dispose();
    f.runtime.dispose();
  });
  await pages.execute(f.owner, {
    action: "bind_agent",
    agentId,
    dotId: "dot",
    spaceIds: [],
    defaultSpaceId: null,
    mode: "read",
    expectedRevision: 0,
  });
  const base: BotsResponsibilityAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: f.owner.authorize,
    assertCurrent: () => {
      if (!f.owner.current()) throw new Error("SESSION_REVOKED");
    },
  };
  const authority = createResponsibilityAuthority({
    ...f.ports,
    pages,
    assertOpen: () => {},
    generation: f.generation,
  });
  const original = await authority.resolve(base, target);
  const access: BotsResponsibilityAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId,
    authorize: async () => {
      authorizationDepth++;
      try {
        if (!asyncAllowed) return false;
        await authority.resolve(base, target);
        return true;
      } finally {
        authorizationDepth--;
      }
    },
    assertCurrent: () => {
      base.assertCurrent();
      original.assertCurrent();
    },
  };
  return {
    ...f,
    pages,
    authority,
    access,
    denyAsyncScope: () => {
      asyncAllowed = false;
    },
    holdBindingLookup: () => {
      const entered = new Promise<void>((resolve) => {
        lookupEntered = resolve;
      });
      heldLookup = new Promise<void>((resolve) => {
        releaseLookup = resolve;
      });
      return { entered, release: () => releaseLookup?.() };
    },
  };
}

test("real Pages binding lookup permits full original-binding self authorization without lane reentry", async () => {
  const f = await bindingFixture();
  const resolved = await f.authority.resolve(f.access, target);
  expect(resolved.snapshot).toMatchObject({ principalId: "original-device", target });
  expect(resolved.assertCurrent).not.toThrow();
  f.revoke();
  await expect(f.access.authorize()).rejects.toMatchObject({
    code: "SONG_RESPONSIBILITY_DENIED",
  });
});

test.each(["original-principal", "current-scope", "async-scope"] as const)(
  "held real Pages lookup still denies %s revocation",
  async (kind) => {
    const f = await bindingFixture();
    const held = f.holdBindingLookup();
    const operation = f.authority.resolve(f.access, target);
    const denied = expect(operation).rejects.toThrow(
      kind === "current-scope" ? "SESSION_REVOKED" : "SONG_RESPONSIBILITY_DENIED",
    );
    await held.entered;
    if (kind === "original-principal") f.revoke();
    if (kind === "current-scope") f.denySession();
    if (kind === "async-scope") f.denyAsyncScope();
    held.release();
    await denied;
    expect(f.ports.schedules.reserveResponsibilityWake).not.toHaveBeenCalled();
  },
);

test.each(["arbitrary", "unavailable"] as const)(
  "current caller preserves the original %s Pages error identity",
  async (kind) => {
    const f = await bindingFixture();
    const failure =
      kind === "unavailable"
        ? new BotsPagesError("SONG_PAGES_UNAVAILABLE")
        : new Error("UNEXPECTED_PAGE_OWNER_FAILURE");
    vi.spyOn(f.pages, "execute").mockRejectedValueOnce(failure);
    await expect(f.authority.resolve(f.access, target)).rejects.toBe(failure);
  },
);
