/** @vitest-environment jsdom */
import { useLayoutEffect } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { FindSource } from "./find-model";
import { useReaderFind } from "./use-reader-find";

afterEach(cleanup);
const source = (id: string, text: string): FindSource => ({
  count: 1,
  id: () => id,
  read: () => text,
});

it("never commits a previous source's matches for a replacement source", async () => {
  const first = source("first", "needle");
  const commits: { id: string | null; query: string }[] = [];
  const view = renderHook(
    ({ input }: { input: FindSource }) => {
      const find = useReaderFind({ source: input });
      useLayoutEffect(() => {
        commits.push({ id: find.currentMatch?.itemId ?? null, query: find.query });
      });
      return find;
    },
    { initialProps: { input: first } },
  );
  act(() => {
    view.result.current.openFind();
    view.result.current.setQuery("needle");
  });
  await waitFor(() => expect(view.result.current.currentMatch?.itemId).toBe("first"));
  commits.length = 0;
  view.rerender({ input: source("replacement", "needle") });
  expect(commits[0]).toEqual({ id: null, query: "needle" });
  await waitFor(() => expect(view.result.current.currentMatch?.itemId).toBe("replacement"));
});

it("hides results immediately while keeping query and selected ordinal for the same source", async () => {
  const input = source("retained", "needle needle");
  const commits: number[] = [];
  const view = renderHook(
    ({ enabled }: { enabled: boolean }) => {
      const find = useReaderFind({ source: input, enabled });
      useLayoutEffect(() => {
        commits.push(find.total);
      });
      return find;
    },
    { initialProps: { enabled: true } },
  );
  act(() => {
    view.result.current.openFind();
    view.result.current.setQuery("needle");
  });
  await waitFor(() => expect(view.result.current.total).toBe(2));
  act(() => view.result.current.next());
  expect(view.result.current.current).toBe(1);
  commits.length = 0;
  view.rerender({ enabled: false });
  expect(commits[0]).toBe(0);
  expect(view.result.current.query).toBe("needle");
  view.rerender({ enabled: true });
  await waitFor(() => expect(view.result.current.current).toBe(1));
});
