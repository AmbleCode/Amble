// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { attachDesktopKeyboardCapture } from "./keyboard-capture";

const cleanups: Array<() => void> = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function fixture() {
  const element = document.createElement("div");
  const video = document.createElement("video");
  video.tabIndex = 0;
  element.append(video);
  document.body.append(element);
  let fullscreen: Element | null = null;
  let allowed = true;
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => fullscreen,
  });
  cleanups.push(() => {
    Reflect.deleteProperty(document, "fullscreenElement");
  });
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const keyboard = { lock: vi.fn(async () => {}), unlock: vi.fn() };
  const denied = vi.fn();
  const captured = vi.fn();
  const owner = attachDesktopKeyboardCapture(element, keyboard, () => allowed, denied, captured);
  cleanups.push(owner.detach);
  return {
    ...owner,
    element,
    video,
    keyboard,
    denied,
    captured,
    fullscreen(value: Element | null) {
      fullscreen = value;
      document.dispatchEvent(new Event("fullscreenchange"));
    },
    allow(value: boolean) {
      allowed = value;
      owner.update();
    },
  };
}

test("locks only the focused fullscreen controlled viewer and releases on focus/authority loss", async () => {
  const f = fixture();
  f.video.focus();
  expect(f.keyboard.lock).not.toHaveBeenCalled();
  f.fullscreen(document.body);
  expect(f.keyboard.lock).not.toHaveBeenCalled();
  f.fullscreen(f.element);
  await vi.waitFor(() => expect(f.keyboard.lock).toHaveBeenCalledOnce());
  f.video.blur();
  expect(f.keyboard.unlock).toHaveBeenCalled();
  f.video.focus();
  await vi.waitFor(() => expect(f.keyboard.lock).toHaveBeenCalledTimes(2));
  f.allow(false);
  const requests = f.keyboard.lock.mock.calls.length;
  f.video.focus();
  f.update();
  expect(f.keyboard.lock).toHaveBeenCalledTimes(requests);
  f.allow(true);
  await vi.waitFor(() => expect(f.keyboard.lock).toHaveBeenCalledTimes(3));
  f.fullscreen(null);
  expect(f.keyboard.unlock).toHaveBeenCalledTimes(3);
});

test("permission rejection is reported, while retired pending requests cannot restore capture", async () => {
  const f = fixture();
  f.keyboard.lock.mockRejectedValueOnce(new Error("permission denied"));
  f.video.focus();
  f.fullscreen(f.element);
  await vi.waitFor(() => expect(f.denied).toHaveBeenCalledOnce());
  let resolve!: () => void;
  f.keyboard.lock.mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  f.update();
  await vi.waitFor(() => expect(f.keyboard.lock).toHaveBeenCalledTimes(2));
  f.detach();
  resolve();
  await vi.waitFor(() => expect(f.keyboard.unlock).toHaveBeenCalledTimes(2));
  expect(f.keyboard.lock).toHaveBeenCalledTimes(2);
  expect(f.denied).toHaveBeenCalledOnce();
});

test("hidden and unfocused windows cannot request capture", async () => {
  const f = fixture();
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  f.video.focus();
  f.fullscreen(f.element);
  await Promise.resolve();
  expect(f.keyboard.lock).not.toHaveBeenCalled();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  f.update();
  await Promise.resolve();
  expect(f.keyboard.lock).not.toHaveBeenCalled();
});

test("a focus change before the queued request starts still captures the current viewer", async () => {
  const f = fixture();
  f.video.focus();
  f.fullscreen(f.element);
  f.video.blur();
  f.video.focus();
  await vi.waitFor(() => expect(f.captured).toHaveBeenCalledOnce());
  expect(f.keyboard.lock).toHaveBeenCalledOnce();
  expect(f.denied).not.toHaveBeenCalled();
});

test("an aborted old request cannot suppress a new eligible capture", async () => {
  const f = fixture();
  let reject!: (error: Error) => void;
  f.keyboard.lock.mockImplementationOnce(
    () =>
      new Promise<void>((_resolve, fail) => {
        reject = fail;
      }),
  );
  f.video.focus();
  f.fullscreen(f.element);
  await vi.waitFor(() => expect(f.keyboard.lock).toHaveBeenCalledOnce());
  f.allow(false);
  f.allow(true);
  reject(new Error("aborted old request"));
  await vi.waitFor(() => expect(f.captured).toHaveBeenCalledOnce());
  expect(f.keyboard.lock).toHaveBeenCalledTimes(2);
  expect(f.denied).not.toHaveBeenCalled();
});
