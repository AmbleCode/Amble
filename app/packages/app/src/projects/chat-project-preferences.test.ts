import { describe, expect, test, vi } from "vitest";
import {
  remapProjectGroups,
  remapProjectKeys,
  remapProjectRecord,
  watchProjectPreferenceAliases,
} from "./chat-project-preferences";

const aliases = new Map([
  ["laptop", "chats"],
  ["desktop", "chats"],
]);

describe("Chats presentation preferences", () => {
  test("retains the first saved group position, pins and filter selections without duplicates", () => {
    expect(remapProjectKeys(["other", "desktop", "last", "laptop"], aliases)).toEqual([
      "other",
      "chats",
      "last",
    ]);
    expect(remapProjectKeys(["laptop", "desktop"], aliases)).toEqual(["chats"]);
  });

  test("merges saved workspace orders and preserves an explicit new-group label setting", () => {
    expect(
      remapProjectRecord(
        { laptop: ["l:2", "l:1"], desktop: ["d:1"], other: ["o:1"] },
        aliases,
        (current, previous) => [...new Set([...current, ...previous])],
      ),
    ).toEqual({ chats: ["l:2", "l:1", "d:1"], other: ["o:1"] });
    expect(remapProjectRecord({ laptop: true, chats: false, other: true }, aliases)).toEqual({
      chats: false,
      other: true,
    });
  });

  test("keeps the first named group and other memberships when Chats placements coalesce", () => {
    const groups = [
      { id: "one", name: "One", keys: ["laptop", "other"] },
      { id: "two", name: "Two", keys: ["desktop", "last"] },
    ];
    expect(remapProjectGroups(groups, aliases)).toEqual([
      { id: "one", name: "One", keys: ["chats", "other"] },
      { id: "two", name: "Two", keys: ["last"] },
    ]);
  });

  test("waits for hydration, applies synced aliases once, retains collapse sets and disposes", () => {
    let hydrated = false;
    let state = { keys: new Set(["laptop", "other"]) };
    const listeners = new Set<() => void>();
    const hydrators = new Set<() => void>();
    const setState = vi.fn((patch: Partial<typeof state>) => {
      state = { ...state, ...patch };
      for (const notify of listeners) notify();
    });
    const subscribe = (callbacks: Set<() => void>, listener: () => void) => {
      callbacks.add(listener);
      return () => {
        callbacks.delete(listener);
      };
    };
    const stop = watchProjectPreferenceAliases(
      {
        getState: () => state,
        setState,
        subscribe: (listener) => subscribe(listeners, listener),
        persist: {
          hasHydrated: () => hydrated,
          onFinishHydration: (listener) => subscribe(hydrators, listener),
        },
      },
      (snapshot) => ({ keys: new Set(remapProjectKeys([...snapshot.keys], aliases)) }),
    );
    expect(setState).not.toHaveBeenCalled();
    hydrated = true;
    hydrators.forEach((notify) => notify());
    expect([...state.keys]).toEqual(["chats", "other"]);
    expect(setState).toHaveBeenCalledTimes(1);
    hydrators.forEach((notify) => notify());
    expect(setState).toHaveBeenCalledTimes(1);
    setState({ keys: new Set(["desktop"]) });
    expect([...state.keys]).toEqual(["chats"]);
    expect(setState).toHaveBeenCalledTimes(3);
    stop();
    expect(listeners.size).toBe(0);
    expect(hydrators.size).toBe(0);
  });
});
