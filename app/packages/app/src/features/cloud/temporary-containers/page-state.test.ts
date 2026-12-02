import { describe, expect, test } from "vitest";
import type { ContainerInventoryState } from "./inventory-model";
import type { TemporaryContainersState } from "./model";
import {
  CONTAINERS_SPLIT_MIN_WIDTH,
  CONTAINERS_TOOLBAR_INLINE_MIN_WIDTH,
  resolveContainersPageState,
} from "./page-state";

const RUNTIME = { available: true, runtime: "docker" as const, version: "27.1.1" };

function management(overrides: Partial<TemporaryContainersState> = {}): TemporaryContainersState {
  return {
    phase: "ready",
    runtime: RUNTIME,
    containers: [],
    image: "alpine:latest",
    name: "",
    formResetKey: 1,
    ttlMinutes: 60,
    isCreating: false,
    removingContainerId: null,
    fieldErrors: {},
    error: null,
    ...overrides,
  };
}

function inventory(overrides: Partial<ContainerInventoryState> = {}): ContainerInventoryState {
  return {
    phase: "ready",
    runtime: RUNTIME,
    containers: [],
    error: null,
    actingContainerId: null,
    actionError: false,
    ...overrides,
  };
}

function resolve(
  overrides: Partial<Parameters<typeof resolveContainersPageState>[0]> = {},
): ReturnType<typeof resolveContainersPageState> {
  return resolveContainersPageState({
    management: management(),
    inventory: inventory(),
    inventorySupported: true,
    isConnected: true,
    activeTab: "running",
    activeCount: 0,
    hasQuery: false,
    contentWidth: 900,
    isCompact: false,
    ...overrides,
  });
}

describe("resolveContainersPageState", () => {
  test("counts come from their owning scope once each list is ready", () => {
    const state = resolve({
      inventory: inventory({
        containers: [
          {
            id: "a",
            name: "a",
            image: "nginx",
            state: "running",
            status: "Up",
            createdAt: null,
            expiresAt: null,
          },
        ],
      }),
      management: management({
        containers: [
          {
            id: "b",
            name: "b",
            image: "alpine",
            state: "running",
            status: "Up",
            createdAt: null,
            expiresAt: "2026-09-22T11:00:00.000Z",
          },
        ],
      }),
    });
    expect(state.runningCount).toBe(1);
    expect(state.temporaryCount).toBe(1);
  });

  test("counts stay unknown while a list is loading, failed or unavailable", () => {
    expect(resolve({ inventory: inventory({ phase: "loading" }) }).runningCount).toBeNull();
    expect(resolve({ inventory: inventory({ error: "load" }) }).runningCount).toBeNull();
    expect(resolve({ inventory: inventory({ error: "denied" }) }).runningCount).toBeNull();
    expect(
      resolve({
        inventory: inventory({ runtime: { available: false, runtime: null, version: null } }),
      }).runningCount,
    ).toBeNull();
    expect(resolve({ inventorySupported: false }).runningCount).toBeNull();
    expect(resolve({ management: management({ error: "load" }) }).temporaryCount).toBeNull();
  });

  test("a missing runtime disables creation and is reported once", () => {
    const unavailable = { available: false, runtime: null, version: null };
    const state = resolve({ inventory: inventory({ runtime: unavailable }) });
    expect(state.runtimeUnavailable).toBe(true);
    expect(state.canCreate).toBe(false);
    // The management model still reports the previous probe; the unavailable one wins.
    expect(state.runtime).toEqual(unavailable);
  });

  test("creation waits for a connection and an idle create", () => {
    expect(resolve({ isConnected: false }).canCreate).toBe(false);
    expect(resolve({ management: management({ isCreating: true }) }).canCreate).toBe(false);
    expect(resolve().canCreate).toBe(true);
  });

  test("the search field appears with rows or a retained query", () => {
    expect(resolve({ activeCount: 2 }).showSearch).toBe(true);
    expect(resolve({ hasQuery: true }).showSearch).toBe(true);
    expect(resolve().showSearch).toBe(false);
  });

  test("layout follows the measured pane, then the compact form factor", () => {
    expect(resolve({ contentWidth: CONTAINERS_SPLIT_MIN_WIDTH }).useSplitLayout).toBe(true);
    expect(resolve({ contentWidth: CONTAINERS_SPLIT_MIN_WIDTH - 1 }).useSplitLayout).toBe(false);
    expect(resolve({ contentWidth: null, isCompact: true }).useSplitLayout).toBe(false);
    expect(resolve({ contentWidth: null, isCompact: false }).useSplitLayout).toBe(true);
    expect(resolve({ contentWidth: CONTAINERS_TOOLBAR_INLINE_MIN_WIDTH }).useInlineToolbar).toBe(
      true,
    );
    expect(
      resolve({ contentWidth: CONTAINERS_TOOLBAR_INLINE_MIN_WIDTH - 1 }).useInlineToolbar,
    ).toBe(false);
  });

  test("only the active scope's operation error is surfaced", () => {
    expect(resolve({ management: management({ error: "remove" }) }).listError).toBeNull();
    expect(
      resolve({ activeTab: "temporary", management: management({ error: "remove" }) }).listError,
    ).toBe("temporary");
    expect(resolve({ inventory: inventory({ error: "load" }) }).listError).toBe("running");
  });
});
