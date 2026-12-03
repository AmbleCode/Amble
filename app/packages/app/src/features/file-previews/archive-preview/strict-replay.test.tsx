/** @vitest-environment jsdom */
import { StrictMode, useEffect, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { WebViewProps } from "react-native-webview";
import { useArchiveRuntime } from "./use-archive-runtime";
import { useArchiveRuntime as useNativeRuntime } from "./use-archive-runtime.native";
import { SaveMember } from "./save-member";
import type { ArchiveDecoderRuntime } from "./libarchive-adapter";
import type { ArchiveText } from "./strings";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";

const native = vi.hoisted(() => ({ views: [] as WebViewProps[] }));
vi.mock("./runtime", async () => await import("./runtime.web"));
vi.mock("@/constants/platform", () => ({ isWeb: true }));
vi.mock("react-native-webview", () => ({
  WebView: (props: WebViewProps) => {
    native.views.push(props);
    return null;
  },
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
  }: {
    children: ReactNode;
    disabled?: boolean;
    onPress(): void;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/features/file-previews/device-file-save", async (original) => {
  const actual = await original<typeof import("@/features/file-previews/device-file-save")>();
  return { ...actual, saveFileToDevice: vi.fn(actual.saveFileToDevice) };
});

class WorkerDouble {
  static all: WorkerDouble[] = [];
  listeners = new Map<string, (event: MessageEvent) => void>();
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor() {
    WorkerDouble.all.push(this);
  }
  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.set(type, listener);
  }
  complete() {
    this.listeners.get("message")?.({
      data: { ok: true, result: { members: [] } },
    } as MessageEvent);
  }
}
const bytes = new Uint8Array([1, 2, 3]);
const active = () => true;
const text: ArchiveText = (key) => key;
const errorCode = (error: { code: string }) => error.code;
beforeEach(async () => {
  const actual = await vi.importActual<typeof import("@/features/file-previews/device-file-save")>(
    "@/features/file-previews/device-file-save",
  );
  vi.mocked(saveFileToDevice).mockReset().mockImplementation(actual.saveFileToDevice);
  WorkerDouble.all = [];
  native.views = [];
  vi.stubGlobal("Worker", WorkerDouble);
});
afterEach(() => {
  cleanup();
  if (vi.isFakeTimers()) vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("web scan remains usable after StrictMode effect replay without changing source props", async () => {
  const view = renderHook(() => useArchiveRuntime(bytes, true, "book.7z"), {
    reactStrictMode: true,
  });
  const result = view.result.current.runtime.scan(bytes).catch((error) => error.code);
  expect(WorkerDouble.all).toHaveLength(1);
  WorkerDouble.all[0].complete();
  expect(await result).toEqual({ members: [] });
});

it("web replay aborts the first setup's scan and gives the second setup a fresh signal", async () => {
  const attempts: Promise<unknown>[] = [];
  renderHook(
    () => {
      const value = useArchiveRuntime(bytes, true, "book.rar");
      useEffect(() => {
        attempts.push(value.runtime.scan(bytes).catch(errorCode));
      }, [value.runtime]);
    },
    { reactStrictMode: true },
  );
  expect(attempts).toHaveLength(2);
  expect(await attempts[0]).toBe("ARCHIVE_CANCELLED");
  expect(WorkerDouble.all).toHaveLength(2);
  expect(WorkerDouble.all[0].terminate).toHaveBeenCalledOnce();
  WorkerDouble.all[1].complete();
  expect(await attempts[1]).toEqual({ members: [] });
});

it("web hide/source replacement/unmount keep old runtimes cancelled", async () => {
  const view = renderHook(({ enabled, name }) => useArchiveRuntime(bytes, enabled, name), {
    initialProps: { enabled: true, name: "first.rar" },
    reactStrictMode: true,
  });
  const old = view.result.current.runtime;
  const pending = old.scan(bytes).catch((error) => error.code);
  view.rerender({ enabled: false, name: "first.rar" });
  expect(await pending).toBe("ARCHIVE_CANCELLED");
  await expect(view.result.current.runtime.scan(bytes)).rejects.toMatchObject({
    code: "ARCHIVE_CANCELLED",
  });
  view.rerender({ enabled: true, name: "second.rar" });
  await expect(old.scan(bytes)).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
  const current = view.result.current.runtime;
  await expect(current.scan(bytes.slice())).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
  const next = current.scan(bytes);
  WorkerDouble.all.at(-1)!.complete();
  expect(await next).toEqual({ members: [] });
  view.unmount();
  await expect(current.scan(bytes)).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
});

function nativeHarness() {
  const current: { runtime?: ArchiveDecoderRuntime } = {};
  function Harness({ enabled = true }: { enabled?: boolean }) {
    const value = useNativeRuntime(bytes, enabled, "book.rar");
    current.runtime = value.runtime;
    return value.decoderSurface;
  }
  const view = render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
  return { view, current, Harness };
}
function completeNative(id: number) {
  native.views.at(-1)!.onMessage?.({
    nativeEvent: { data: JSON.stringify({ id, ok: true, members: [] }) },
  } as Parameters<NonNullable<WebViewProps["onMessage"]>>[0]);
}
it("native scan presents a decoder and delivers its result after StrictMode replay", async () => {
  const { current } = nativeHarness();
  let result!: Promise<unknown>;
  act(() => {
    result = current.runtime!.scan(bytes).catch((error) => error.code);
  });
  expect(native.views.length).toBeGreaterThan(0);
  await act(async () => {
    completeNative(1);
    expect(await result).toEqual({ members: [] });
  });
});

it("native replay cancels its first effect scan and completes the second without reviving it", async () => {
  const attempts: Promise<unknown>[] = [];
  function Harness() {
    const value = useNativeRuntime(bytes, true, "book.7z");
    useEffect(() => {
      attempts.push(value.runtime.scan(bytes).catch((error) => error.code));
    }, [value.runtime]);
    return value.decoderSurface;
  }
  render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
  expect(attempts).toHaveLength(2);
  expect(await attempts[0]).toBe("ARCHIVE_CANCELLED");
  expect(native.views.length).toBeGreaterThan(0);
  await act(async () => {
    completeNative(2);
    expect(await attempts[1]).toEqual({ members: [] });
  });
  expect(await attempts[0]).toBe("ARCHIVE_CANCELLED");
});

it("native hide/show cancels pending work and stale callbacks cannot settle the fresh request", async () => {
  const { view, current, Harness } = nativeHarness();
  const oldRuntime = current.runtime!;
  let first!: Promise<unknown>;
  act(() => {
    first = oldRuntime.scan(bytes).catch((error) => error.code);
  });
  expect(native.views.length).toBeGreaterThan(0);
  const stale = native.views.at(-1)!;
  view.rerender(
    <StrictMode>
      <Harness enabled={false} />
    </StrictMode>,
  );
  expect(await first).toBe("ARCHIVE_CANCELLED");
  view.rerender(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
  await expect(oldRuntime.scan(bytes)).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
  let second!: Promise<unknown>,
    finished = false;
  act(() => {
    second = current
      .runtime!.scan(bytes)
      .then((value) => {
        finished = true;
        return value;
      })
      .catch((error) => error.code);
  });
  act(() => {
    stale.onError?.({} as Parameters<NonNullable<WebViewProps["onError"]>>[0]);
    stale.onContentProcessDidTerminate?.(
      {} as Parameters<NonNullable<WebViewProps["onContentProcessDidTerminate"]>>[0],
    );
  });
  expect(finished).toBe(false);
  await act(async () => {
    completeNative(2);
    expect(await second).toEqual({ members: [] });
  });
  const last = current.runtime!;
  view.unmount();
  await expect(last.scan(bytes)).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
});

it("ordinary Save file after StrictMode replay hands the original bytes to the real browser saver", async () => {
  vi.useFakeTimers();
  const create = vi.fn((_blob: Blob) => "blob:member"),
    revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  const downloads: string[] = [];
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
  render(
    <StrictMode>
      <SaveMember bytes={bytes} path="folder/member.txt" isActive={active} text={text} />
    </StrictMode>,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "archive.save.action" }));
  });
  expect(create).toHaveBeenCalledOnce();
  expect(create.mock.calls[0][0]).toMatchObject({ size: 3 });
  expect(click).toHaveBeenCalledOnce();
  expect(downloads).toEqual(["member.txt"]);
  expect(vi.mocked(saveFileToDevice).mock.calls.at(-1)?.[0]).toBe(bytes);
  expect(screen.getByText("archive.save.downloadStarted")).toBeTruthy();
});

it("pending saves from the first replay lifetime never regain activity or overwrite newer feedback", async () => {
  const requests: { active(): boolean; resolve(value: "shared"): void }[] = [];
  vi.mocked(saveFileToDevice).mockImplementation(
    (_bytes, _path, options) =>
      new Promise((resolve) => {
        requests.push({ active: options.isActive, resolve });
      }),
  );
  function AutoSave() {
    useEffect(() => {
      fireEvent.click(screen.getByRole("button", { name: "archive.save.action" }));
    }, []);
    return <SaveMember bytes={bytes} path="member.txt" isActive={active} text={text} />;
  }
  const view = render(
    <StrictMode>
      <AutoSave />
    </StrictMode>,
  );
  expect(requests).toHaveLength(2);
  expect(requests[0].active()).toBe(false);
  expect(requests[1].active()).toBe(true);
  await act(async () => {
    requests[0].resolve("shared");
  });
  expect(screen.queryByText("archive.save.shareOpened")).toBeNull();
  await act(async () => {
    requests[1].resolve("shared");
  });
  expect(screen.getByText("archive.save.shareOpened")).toBeTruthy();
  view.unmount();
  expect(requests[1].active()).toBe(false);
});
