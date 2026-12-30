import { describe, expect, test } from "vitest";
import { WatchMemoryScopes, isWatchMemoryScope, type WatchMemoryPersistence } from "./memory.js";

const SCOPE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const LETTERS = "abcdefab-abcd-4bcd-8bcd-abcdefabcdef";

function disk(): WatchMemoryPersistence & { saved: Record<string, number>; failing: boolean } {
  const state = {
    saved: {} as Record<string, number>,
    failing: false,
    async read() {
      return { ...state.saved };
    },
    async write(levels: Record<string, number>) {
      if (state.failing) throw new Error("disk full");
      state.saved = { ...levels };
    },
  };
  return state;
}

describe("watch call memory scopes", () => {
  test("a scope is admitted at the level asked for (hermes-conduit: context, recall)", async () => {
    const scopes = new WatchMemoryScopes(disk());
    expect(await scopes.admit(SCOPE, false)).toBe(1);
    expect(await scopes.admit(OTHER, true)).toBe(2);
    expect(await scopes.current(SCOPE)).toBe(1);
    expect(await scopes.current(OTHER)).toBe(2);
  });

  test("a scope that was never admitted is off", async () => {
    expect(await new WatchMemoryScopes(disk()).current(SCOPE)).toBe(0);
  });

  test("switching it off survives a renewal, a new grant and a restart (hermes-conduit: off never comes back)", async () => {
    const persistence = disk();
    const scopes = new WatchMemoryScopes(persistence);
    await scopes.admit(SCOPE, true);
    expect(await scopes.revoke(SCOPE)).toBe(true);
    expect(await scopes.admit(SCOPE, true)).toBe(0);
    expect(await scopes.current(SCOPE)).toBe(0);
    // The tombstone holds a digest, never the scope itself.
    expect(JSON.stringify(persistence.saved)).not.toContain(SCOPE);
    const afterRestart = new WatchMemoryScopes(persistence);
    expect(await afterRestart.admit(SCOPE, true)).toBe(0);
  });

  test("a veto before the grant arrives still holds (hermes-conduit: phone revocation before setup)", async () => {
    const persistence = disk();
    const scopes = new WatchMemoryScopes(persistence);
    await scopes.revoke(SCOPE);
    expect(await new WatchMemoryScopes(persistence).admit(SCOPE, false)).toBe(0);
    // Another call's scope is not affected.
    expect(await scopes.admit(OTHER, false)).toBe(1);
  });

  test("a scope can only narrow, even when requests arrive out of order (hermes-conduit)", async () => {
    const scopes = new WatchMemoryScopes(disk());
    expect(await scopes.admit(SCOPE, false)).toBe(1);
    // Recall cannot be widened by asking again.
    expect(await scopes.admit(SCOPE, true)).toBe(1);
    expect(await scopes.current(SCOPE)).toBe(1);
  });

  test("two racing writes merge as the lower level", async () => {
    const scopes = new WatchMemoryScopes(disk());
    const [a, b] = await Promise.all([scopes.admit(SCOPE, true), scopes.revoke(SCOPE)]);
    expect([a, b]).toEqual([2, true]);
    expect(await scopes.current(SCOPE)).toBe(0);
  });

  test("a level that cannot be saved is refused rather than risked (hermes-conduit: storage failure)", async () => {
    const persistence = disk();
    persistence.failing = true;
    const scopes = new WatchMemoryScopes(persistence);
    expect(await scopes.admit(SCOPE, true)).toBe(0);
    expect(await scopes.revoke(SCOPE)).toBe(false);
    // In memory the scope is off all the same, so nothing reads it.
    expect(await scopes.current(SCOPE)).toBe(0);
  });

  test("a damaged file reads as no scopes", async () => {
    const scopes = new WatchMemoryScopes({
      read: async () => {
        throw new Error("corrupt");
      },
      write: async () => {},
    });
    expect(await scopes.admit(SCOPE, false)).toBe(1);
  });

  test("malformed scopes are never accepted (hermes-conduit: malformed scope never grants recall)", () => {
    for (const bad of ["", "not-a-uuid", LETTERS.toUpperCase(), `${SCOPE}x`, 5, null, undefined])
      expect(isWatchMemoryScope(bad), String(bad)).toBe(false);
    expect(isWatchMemoryScope(SCOPE)).toBe(true);
  });

  test("the file stays bounded", async () => {
    const persistence = disk();
    const scopes = new WatchMemoryScopes(persistence, 8);
    for (let index = 0; index < 20; index += 1)
      await scopes.admit(`00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, false);
    expect(Object.keys(persistence.saved).length).toBe(8);
    // The oldest are the ones that go.
    expect(await scopes.current("00000000-0000-4000-8000-000000000000")).toBe(0);
    expect(await scopes.current("00000000-0000-4000-8000-000000000019")).toBe(1);
  });
});
