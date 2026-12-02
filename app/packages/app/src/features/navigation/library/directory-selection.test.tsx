// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { create } from "zustand";
import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import { createLibraryDirectorySelector } from "./directory-selection";

afterEach(cleanup);

function session() {
  return {
    agents: new Map<string, Agent>(),
    workspaces: new Map<string, WorkspaceDescriptor>(),
    chunks: 0,
  };
}

test("stream and unrelated-host updates do not rerender the subscribed Library directory", () => {
  const store = create(() => ({ sessions: { selected: session(), other: session() } }));
  const select = createLibraryDirectorySelector(["selected"]);
  let renders = 0;
  const view = renderHook(() => {
    renders++;
    return store(select);
  });
  const original = view.result.current;
  for (let chunk = 0; chunk < 100; chunk++) {
    act(() =>
      store.setState(({ sessions }) => ({
        sessions: {
          selected: { ...sessions.selected, chunks: chunk },
          other: { ...sessions.other, agents: new Map(), chunks: chunk },
        },
      })),
    );
  }
  expect(renders).toBe(1);
  expect(view.result.current).toBe(original);

  const agents = new Map<string, Agent>();
  act(() =>
    store.setState(({ sessions }) => ({
      sessions: {
        ...sessions,
        selected: { ...sessions.selected, agents },
      },
    })),
  );
  expect(renders).toBe(2);
  expect(view.result.current[0]?.agents).toBe(agents);

  const workspaces = new Map<string, WorkspaceDescriptor>();
  act(() =>
    store.setState(({ sessions }) => ({
      sessions: {
        ...sessions,
        selected: { ...sessions.selected, workspaces },
      },
    })),
  );
  expect(renders).toBe(3);
  expect(view.result.current[0]?.workspaces).toBe(workspaces);
});

test("host hydration, removal, ordering and a new selection read the correct directories", () => {
  const a = session(),
    b = session();
  const select = createLibraryDirectorySelector(["b", "missing", "a"]);
  const first = select({ sessions: { a, b } });
  expect(first.map((host) => host.serverId)).toEqual(["b", "a"]);
  expect(select({ sessions: { a, b } })).toBe(first);
  expect(select({ sessions: { a } }).map((host) => host.serverId)).toEqual(["a"]);
  expect(select({ sessions: { a, b, missing: session() } }).map((host) => host.serverId)).toEqual([
    "b",
    "missing",
    "a",
  ]);
  expect(createLibraryDirectorySelector(["a"])({ sessions: { a, b } })[0]?.agents).toBe(a.agents);
  expect(createLibraryDirectorySelector([])({ sessions: { a, b } })).toEqual([]);
});
