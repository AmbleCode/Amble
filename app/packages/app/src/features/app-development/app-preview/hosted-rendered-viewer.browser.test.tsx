import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";

import { page, userEvent } from "vitest/browser";
import {
  HostedRenderedViewer,
  renderedPreviewPoint,
  type RenderedPreviewInput,
} from "./hosted-rendered-viewer";

import type { Theme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({ mode: "dark" as "dark" | "light" }));
const emptyFrame = async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const ignoreInput = async () => undefined;
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: (theme: Theme) => object) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              Reflect.get(factory(fixture.mode === "dark" ? darkTheme : lightTheme), key),
          },
        ),
    },
  };
});

async function mountKeyboardPreview() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.cssText = "display:flex;flex-direction:column;width:100%;height:360px";
  document.body.append(container);
  const root = createRoot(container);
  const input = vi.fn<(event: RenderedPreviewInput) => Promise<void>>(async () => undefined);
  // A valid frame exercises real layout/image loading while input remains a
  // scoped transport fixture. It is not installed-host or phone acceptance.
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const context = canvas.getContext("2d")!;
  context.fillStyle = fixture.mode === "dark" ? "#18181b" : "#ffffff";
  context.fillRect(0, 0, 1280, 720);
  context.fillStyle = fixture.mode === "dark" ? "#fafafa" : "#18181b";
  context.font = "32px sans-serif";
  context.fillText("App preview", 48, 70);
  context.strokeStyle = "#888888";
  context.strokeRect(48, 110, 600, 64);
  context.fillText("Write a message", 68, 152);
  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((value) => resolve(value!), "image/jpeg"),
  );
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const frame = vi.fn(async () => bytes);
  await act(async () =>
    root.render(<HostedRenderedViewer width={1280} height={720} frame={frame} input={input} />),
  );
  const image = container.querySelector("img")!;
  await image.decode();
  const keyboard = container.querySelector("textarea")!;
  return {
    container,
    image,
    keyboard,
    input,
    async close() {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

test("clicking the preview types through the device keyboard without a Keyboard button", async () => {
  const mounted = await mountKeyboardPreview();
  const outside = document.createElement("input");
  document.body.append(outside);
  try {
    expect(mounted.container.querySelector("button")).toBeNull();
    expect(document.activeElement).not.toBe(mounted.keyboard);
    await userEvent.click(mounted.image);
    expect(document.activeElement).toBe(mounted.keyboard);
    await userEvent.keyboard("Hello{Backspace}{Enter}{Tab}");
    await vi.waitFor(() => expect(mounted.input).toHaveBeenCalledWith({ kind: "text", text: "o" }));
    expect(mounted.input.mock.calls.flat()).toEqual(
      expect.arrayContaining([
        { kind: "key", action: "down", key: "Backspace", code: "Backspace" },
        { kind: "key", action: "down", key: "Enter", code: "Enter" },
        { kind: "key", action: "down", key: "Tab", code: "Tab" },
      ]),
    );
    expect(document.activeElement).toBe(mounted.keyboard);
    const calls = mounted.input.mock.calls.map(([event]) => event);
    const lastPointerUp = calls.findIndex(
      (event) => event.kind === "pointer" && event.action === "up",
    );
    expect(lastPointerUp).toBeGreaterThanOrEqual(0);
    expect(calls.findIndex((event) => event.kind === "text")).toBeGreaterThan(lastPointerUp);
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).not.toBe(mounted.keyboard);
    await userEvent.click(outside);
    const count = mounted.input.mock.calls.length;
    await userEvent.keyboard("Elsewhere");
    expect(mounted.input).toHaveBeenCalledTimes(count);
  } finally {
    outside.remove();
    await mounted.close();
  }
});

test("a touch click focuses synchronously and software text, deletion and IME commits are forwarded once", async () => {
  const mounted = await mountKeyboardPreview();
  try {
    const rect = mounted.image.getBoundingClientRect();
    await act(async () => {
      mounted.image.dispatchEvent(
        new PointerEvent("click", {
          bubbles: true,
          pointerType: "touch",
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        }),
      );
      expect(document.activeElement).toBe(mounted.keyboard);
    });
    const inputText = (value: string, inputType: string, isComposing = false) => {
      mounted.keyboard.value = value;
      mounted.keyboard.dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType, isComposing }),
      );
    };
    await act(async () => {
      inputText("\u200bHello", "insertText");
      inputText("", "deleteContentBackward");
      inputText("\u200b\n", "insertLineBreak");
      mounted.keyboard.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      inputText("\u200bに", "insertCompositionText", true);
    });
    expect(mounted.input).not.toHaveBeenCalledWith({ kind: "text", text: "に" });
    await act(async () => {
      mounted.keyboard.value = "\u200b日本";
      mounted.keyboard.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true, data: "日本" }),
      );
      mounted.keyboard.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertFromComposition",
          data: "日本",
        }),
      );
    });
    expect(mounted.input.mock.calls.map(([event]) => event)).toEqual([
      { kind: "text", text: "Hello" },
      { kind: "key", action: "down", key: "Backspace", code: "Backspace" },
      { kind: "key", action: "up", key: "Backspace", code: "Backspace" },
      { kind: "key", action: "down", key: "Enter", code: "Enter" },
      { kind: "key", action: "up", key: "Enter", code: "Enter" },
      { kind: "text", text: "日本" },
    ]);
  } finally {
    await mounted.close();
  }
});

test("letterbox clicks do not open the keyboard and blur releases held keys", async () => {
  const mounted = await mountKeyboardPreview();
  try {
    vi.spyOn(mounted.image, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 800,
      height: 800,
    } as DOMRect);
    await act(async () => {
      mounted.image.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: 400, clientY: 5 }),
      );
    });
    expect(document.activeElement).not.toBe(mounted.keyboard);
    await act(async () => {
      mounted.image.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: 400, clientY: 400 }),
      );
      mounted.keyboard.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Shift", code: "ShiftLeft" }),
      );
      mounted.keyboard.blur();
    });
    expect(mounted.input.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", action: "down", key: "Shift", code: "ShiftLeft" },
      { kind: "key", action: "up", key: "Shift", code: "ShiftLeft" },
    ]);
    await act(async () => {
      mounted.keyboard.focus();
      mounted.keyboard.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Alt", code: "AltLeft" }),
      );
      window.dispatchEvent(new Event("blur"));
    });
    expect(mounted.input).toHaveBeenLastCalledWith({
      kind: "key",
      action: "up",
      key: "Alt",
      code: "AltLeft",
    });
    await act(async () => {
      for (const code of ["ShiftLeft", "ShiftRight"]) {
        mounted.keyboard.dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, key: "Shift", code }),
        );
      }
      mounted.keyboard.dispatchEvent(
        new KeyboardEvent("keyup", { bubbles: true, key: "Shift", code: "ShiftLeft" }),
      );
      mounted.keyboard.blur();
    });
    expect(mounted.input.mock.calls.slice(-2).map(([event]) => event)).toEqual([
      { kind: "key", action: "up", key: "Shift", code: "ShiftLeft" },
      { kind: "key", action: "up", key: "Shift", code: "ShiftRight" },
    ]);
  } finally {
    await mounted.close();
  }
});

test("preview fills the former keyboard row at desktop and compact sizes in both themes", async () => {
  for (const mode of ["dark", "light"] as const) {
    fixture.mode = mode;
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
    ]) {
      await page.viewport(width, height);
      const mounted = await mountKeyboardPreview();
      try {
        await userEvent.click(mounted.image);
        expect(mounted.image.getBoundingClientRect().top).toBe(
          mounted.container.getBoundingClientRect().top,
        );
        expect(mounted.image.getBoundingClientRect().height).toBe(360);
        await page.screenshot({
          path: `../../../../../../../output/preview-keyboard-20260930/${mode}-${width}.png`,
        });
      } finally {
        await mounted.close();
      }
    }
  }
  fixture.mode = "dark";
});

test("letterboxed pointer coordinates map to the host viewport, not the surrounding pane", () => {
  const rect = { left: 10, top: 20, width: 800, height: 800 };
  expect(renderedPreviewPoint(410, 420, rect, 1280, 720)).toEqual({ x: 640, y: 360 });
  expect(renderedPreviewPoint(410, 30, rect, 1280, 720)).toBeNull();
});

test("rendered preview shows host frames and forwards scoped scroll input", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const input = vi.fn(async () => undefined);
  try {
    await act(async () =>
      root.render(
        <HostedRenderedViewer width={1280} height={720} frame={emptyFrame} input={input} />,
      ),
    );
    const image = container.querySelector("img")!;
    expect(image).not.toBeNull();
    vi.spyOn(image, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 640,
      height: 360,
    } as DOMRect);
    await act(async () => {
      image.dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, clientX: 320, clientY: 180, deltaY: 5000 }),
      );
    });
    expect(input).toHaveBeenCalledWith({ kind: "scroll", x: 640, y: 360, deltaX: 0, deltaY: 4096 });
    Object.defineProperty(image, "setPointerCapture", { value: () => undefined });
    await act(async () => {
      image.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          clientX: 320,
          clientY: 180,
          button: 2,
          pointerId: 1,
        }),
      );
      image.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: 330,
          clientY: 185,
          pointerId: 1,
        }),
      );
      image.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 }));
    });
    expect(input).toHaveBeenCalledWith({
      kind: "pointer",
      action: "move",
      x: 660,
      y: 370,
      button: "right",
    });
    expect(input).toHaveBeenCalledWith({
      kind: "pointer",
      action: "up",
      x: 660,
      y: 370,
      button: "right",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("pointer up waits for a delayed down on the encrypted input channel", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let releaseDown!: () => void;
  const delayedDown = new Promise<void>((resolve) => {
    releaseDown = resolve;
  });
  const received: string[] = [];
  const input = vi.fn(async (event: RenderedPreviewInput) => {
    if (event.kind !== "pointer") return;
    received.push(`${event.action}:${event.x}`);
    if (event.action === "down") await delayedDown;
  });
  try {
    await act(async () =>
      root.render(
        <HostedRenderedViewer width={1280} height={720} frame={emptyFrame} input={input} />,
      ),
    );
    const image = container.querySelector("img")!;
    vi.spyOn(image, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 640,
      height: 360,
    } as DOMRect);
    Object.defineProperty(image, "setPointerCapture", { value: () => undefined });
    await act(async () => {
      image.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          clientX: 100,
          clientY: 100,
          pointerId: 1,
        }),
      );
      image.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: 110,
          clientY: 110,
          pointerId: 1,
        }),
      );
      image.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: 115,
          clientY: 115,
          pointerId: 1,
        }),
      );
      image.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, clientX: 120, clientY: 120, pointerId: 1 }),
      );
      await Promise.resolve();
    });
    expect(received).toEqual(["down:200"]);
    await act(async () => {
      releaseDown();
      await delayedDown;
      await Promise.resolve();
    });
    expect(received).toEqual(["down:200", "move:220", "move:240", "up:240"]);
  } finally {
    releaseDown?.();
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("an immediate click avoids duplicate moves while retaining standalone hover", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const input = vi.fn(async (_event: RenderedPreviewInput) => undefined);
  const frame = async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  try {
    await act(async () =>
      root.render(<HostedRenderedViewer width={1280} height={720} frame={frame} input={input} />),
    );
    const image = container.querySelector("img")!;
    vi.spyOn(image, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 640,
      height: 360,
    } as DOMRect);
    Object.defineProperty(image, "setPointerCapture", { value: () => undefined });
    await act(async () => {
      for (const type of ["pointermove", "pointerdown", "pointerup"])
        image.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            clientX: 100,
            clientY: 100,
            pointerId: 1,
          }),
        );
    });
    expect(
      input.mock.calls.map(([event]) => (event.kind === "pointer" ? event.action : event.kind)),
    ).toEqual(["down", "up"]);
    await new Promise((resolve) => setTimeout(resolve, 70));
    await act(async () =>
      image.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: 120,
          clientY: 100,
          pointerId: 1,
        }),
      ),
    );
    await vi.waitFor(() =>
      expect(input).toHaveBeenCalledWith({
        kind: "pointer",
        action: "move",
        x: 240,
        y: 200,
      }),
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("a lost authorized frame removes the last image and reports disconnection", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onFailure = vi.fn();
  let frames = 0;
  const frame = vi.fn(async () => {
    if (frames++ === 0) return new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    throw new Error("PREVIEW_ACCESS_REVOKED");
  });
  try {
    await act(async () =>
      root.render(
        <HostedRenderedViewer
          width={1280}
          height={720}
          frame={frame}
          input={ignoreInput}
          onFailure={onFailure}
        />,
      ),
    );
    expect(container.querySelector("img")).not.toBeNull();
    await vi.waitFor(() => expect(container.querySelector("img")).toBeNull());
    expect(onFailure).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("App disconnected");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("plays a real canvas video track, pauses JPEG capture and resumes after track loss", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ff0000";
  context.fillRect(0, 0, 1280, 720);
  const stream = canvas.captureStream(30);
  const frame = vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
  const input = vi.fn(async () => undefined);
  const pump = setInterval(() => {
    context.fillRect(0, 0, 1280, 720);
  }, 30);
  try {
    await act(async () =>
      root.render(
        <HostedRenderedViewer
          width={1280}
          height={720}
          frame={frame}
          frameDelayMs={20}
          videoStream={stream}
          input={input}
        />,
      ),
    );
    const video = container.querySelector("video")!;
    expect(video.srcObject).toBe(stream);
    expect(video.muted).toBe(true);
    await vi.waitFor(() => expect(video.readyState).toBeGreaterThanOrEqual(2));
    await act(async () => {
      video.dispatchEvent(new Event("playing"));
    });
    const calls = frame.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(frame.mock.calls.length).toBe(calls);
    // A local peer close calls track.stop(), which does not dispatch "ended".
    await act(async () => {
      stream.getVideoTracks()[0]!.stop();
    });
    await vi.waitFor(() => expect(container.querySelector("video")).toBeNull(), { timeout: 2500 });
    await vi.waitFor(() => expect(frame.mock.calls.length).toBeGreaterThan(calls));
    expect(container.querySelector("img")).not.toBeNull();
  } finally {
    clearInterval(pump);
    for (const track of stream.getTracks()) track.stop();
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("legacy data-only browser accepts the added empty video slot", async () => {
  const host = new RTCPeerConnection({ iceServers: [] });
  const legacy = new RTCPeerConnection({ iceServers: [] });
  const incoming: RTCDataChannel[] = [];
  const channel = host.createDataChannel("amble-preview-v1", { ordered: true });
  const video = host.addTransceiver("video", { direction: "sendonly" });
  legacy.ondatachannel = ({ channel: admitted }) => incoming.push(admitted);
  const gather = (peer: RTCPeerConnection) =>
    new Promise<void>((resolve) => {
      if (peer.iceGatheringState === "complete") return resolve();
      peer.onicegatheringstatechange = () => {
        if (peer.iceGatheringState === "complete") resolve();
      };
    });
  try {
    await host.setLocalDescription(await host.createOffer());
    await gather(host);
    await legacy.setRemoteDescription(host.localDescription!);
    await legacy.setLocalDescription(await legacy.createAnswer());
    await gather(legacy);
    await host.setRemoteDescription(legacy.localDescription!);
    await vi.waitFor(() => expect(channel.readyState).toBe("open"));
    await vi.waitFor(() => expect(incoming).toHaveLength(1));
    expect(video.sender.track).toBeNull();
    expect(incoming[0]!.label).toBe("amble-preview-v1");
  } finally {
    host.close();
    legacy.close();
  }
});
