/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useCopyAction } from "./use-copy-action";

afterEach(cleanup);
it("drops pending feedback and releases the button when its source is replaced", async () => {
  let finish!: () => void;
  const write = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const view = renderHook(
    ({ identity }: { identity: string }) => useCopyAction({ write }, identity),
    { initialProps: { identity: "member A" } },
  );
  act(() => {
    void view.result.current.copy("Original A");
  });
  expect(view.result.current.pending).toBe(true);
  view.rerender({ identity: "member B" });
  expect(view.result.current.pending).toBe(false);
  await act(async () => {
    finish();
  });
  expect(view.result.current.outcome).toBeNull();
  expect(write).toHaveBeenCalledWith("Original A");
});
it("does not carry completed feedback into a new source", async () => {
  const view = renderHook(
    ({ identity }: { identity: string }) => useCopyAction({ write: async () => {} }, identity),
    { initialProps: { identity: "A" } },
  );
  await act(async () => {
    await view.result.current.copy("A");
  });
  expect(view.result.current.outcome?.status).toBe("copied");
  view.rerender({ identity: "B" });
  expect(view.result.current.outcome).toBeNull();
});
it("keeps newer copy feedback when an older write completes late", async () => {
  let finish!: () => void;
  const write = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(undefined);
  const view = renderHook(() => useCopyAction({ write }));
  act(() => {
    void view.result.current.copy("old");
  });
  await act(async () => {
    await view.result.current.copy("newer text");
  });
  expect(view.result.current.outcome).toEqual({ status: "copied", length: 10 });
  await act(async () => {
    finish();
  });
  expect(view.result.current.outcome).toEqual({ status: "copied", length: 10 });
});
