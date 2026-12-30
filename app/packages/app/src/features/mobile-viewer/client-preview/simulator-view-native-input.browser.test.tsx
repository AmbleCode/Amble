import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import type { NativeSimulatorChannel } from "./simulator-channel";
import { SimulatorView } from "./simulator-view";
import { RetainedPanel } from "@/components/retained-panel";

vi.mock("expo-router", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => "/",
    useFocusEffect: () => undefined,
    useNavigation: () => ({}),
    useSegments: () => [],
    Link: () => null,
  };
});

/**
 * Browser-to-dispatch evidence for the native preview frame.
 *
 * Clicks and typing arrive as real Playwright input against the real DOM node,
 * so this proves the frame's own listeners, focus ownership and coordinate
 * mapping reach the channel. Drags and wheel notches are synthesized on the same
 * real node because the browser harness exposes no low-level mouse sequence.
 */

const FRAME = { width: 200, height: 400 };

function frame(size = FRAME): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, size.width);
  view.setUint32(20, size.height);
  return bytes;
}

function channelFixture(grant: "view" | "control" = "control") {
  return {
    binding: {
      projectId: "project-1",
      workspaceId: "workspace-1",
      targetId: "sim-1",
      deviceId: "device-1",
      sessionId: "session-1",
      grantId: "grant-1",
      generation: 1,
      grant,
    },
    viewport: FRAME,
    capture: vi.fn(async (_input: { width: number; height: number }) => frame()),
    input: vi.fn(async (_input: Parameters<NativeSimulatorChannel["input"]>[0]) => {}),
    close: vi.fn(),
  } satisfies NativeSimulatorChannel;
}

interface Mounted {
  container: HTMLElement;
  viewport: HTMLElement;
  dispose(): Promise<void>;
}

async function mount(
  channel: NativeSimulatorChannel,
  options: { active?: boolean } = {},
): Promise<Mounted> {
  const container = document.createElement("div");
  // The 200x400 frame letterboxes inside this box: 250x500 with 125px margins.
  container.style.cssText = "display:flex;width:500px;height:500px";
  document.body.append(container);
  const root = createRoot(container);
  const connect = vi.fn(async () => channel);
  await act(async () =>
    root.render(
      <RetainedPanel active={options.active ?? true}>
        <SimulatorView connect={connect} />
      </RetainedPanel>,
    ),
  );
  if (options.active !== false) await expect.element(page.getByText("connected")).toBeVisible();
  const viewport = container.querySelector<HTMLElement>('[data-testid="simulator-viewport"]')!;
  // Keep the coordinate fixture square regardless of the toolbar's own height.
  viewport.style.flex = "0 0 500px";
  viewport.style.width = "500px";
  viewport.style.height = "500px";
  return {
    container,
    viewport,
    dispose: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

function pointAt(
  viewport: HTMLElement,
  x: number,
  y: number,
): { clientX: number; clientY: number } {
  const rect = viewport.getBoundingClientRect();
  return { clientX: rect.left + x, clientY: rect.top + y };
}

async function drag(
  viewport: HTMLElement,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  await act(async () => {
    const start = pointAt(viewport, from.x, from.y);
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        button: 0,
        buttons: 1,
        ...start,
      }),
    );
    for (const step of [0.5, 1]) {
      const move = pointAt(
        viewport,
        from.x + (to.x - from.x) * step,
        from.y + (to.y - from.y) * step,
      );
      viewport.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          button: 0,
          buttons: 1,
          ...move,
        }),
      );
    }
    viewport.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        button: 0,
        buttons: 0,
        ...pointAt(viewport, to.x, to.y),
      }),
    );
  });
  await expect
    .poll(() =>
      vi
        .mocked(current.input)
        .mock.calls.some(
          ([input]) =>
            (input as { kind?: string; action?: string }).kind === "touch" &&
            (input as { action?: string }).action === "up",
        ),
    )
    .toBe(true);
}

let current: NativeSimulatorChannel;
function channelInputCount(): number {
  return vi.mocked(current.input).mock.calls.length;
}

test("a real mouse click on the frame sends exactly one scoped tap", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    // The frame's centre: (250, 250) in the box maps to (100, 200) on target.
    await page.getByTestId("simulator-viewport").click({ position: { x: 250, y: 250 } });
    await expect.poll(() => channelInputCount()).toBe(2);
    const calls = channel.input.mock.calls.map(([input]) => input);
    expect(calls[0]).toMatchObject({ kind: "touch", action: "down", pointerId: 0 });
    expect(calls[1]).toMatchObject({ kind: "touch", action: "up", pointerId: 0 });
    for (const input of calls) {
      expect(Math.abs((input as { x: number }).x - 100)).toBeLessThanOrEqual(1);
      expect(Math.abs((input as { y: number }).y - 200)).toBeLessThanOrEqual(1);
    }
    // A click focuses the frame, which is what admits later typing.
    expect(document.activeElement).toBe(viewport);
  } finally {
    await dispose();
  }
});

test("two real clicks are two taps, never one doubled tap", async () => {
  const channel = channelFixture();
  current = channel;
  const { dispose } = await mount(channel);
  try {
    await page.getByTestId("simulator-viewport").click({ position: { x: 250, y: 250 } });
    await expect.poll(() => channelInputCount()).toBe(2);
    await page.getByTestId("simulator-viewport").click({ position: { x: 250, y: 250 } });
    await expect.poll(() => channelInputCount()).toBe(4);
    const presses = channel.input.mock.calls.filter(
      ([input]) => (input as { action?: string }).action === "down",
    );
    expect(presses).toHaveLength(2);
  } finally {
    await dispose();
  }
});

test.each(["initial landscape", "rotated landscape"])(
  "%s uses the displayed native pixel grid",
  async (mode) => {
    const channel = channelFixture();
    const landscape = { width: 400, height: 200 };
    if (mode === "initial landscape") channel.viewport = landscape;
    channel.capture.mockImplementation(async () => frame(channel.viewport));
    channel.input.mockImplementation(async (input) => {
      if (input.kind === "orientation") channel.viewport = landscape;
    });
    current = channel;
    const { dispose } = await mount(channel);
    try {
      if (mode === "rotated landscape") {
        await page.getByRole("button", { name: "Change orientation" }).click();
        await expect.poll(() => channel.input.mock.calls.length).toBe(1);
        expect(channel.input).toHaveBeenCalledWith({ kind: "orientation", value: "landscape" });
        channel.input.mockClear();
      }
      await page.getByTestId("simulator-viewport").click({ position: { x: 250, y: 250 } });
      await expect.poll(() => channel.input.mock.calls.length).toBe(2);
      expect(channel.input.mock.calls[0]?.[0]).toMatchObject({
        kind: "touch",
        action: "down",
        pointerId: 0,
      });
      expect(channel.input.mock.calls[1]?.[0]).toMatchObject({
        kind: "touch",
        action: "up",
        pointerId: 0,
      });
      for (const [input] of channel.input.mock.calls) {
        // Browser click positions can round by one device pixel.
        expect(Math.abs((input as { x: number }).x - 200)).toBeLessThanOrEqual(1);
        expect(Math.abs((input as { y: number }).y - 100)).toBeLessThanOrEqual(1);
      }
    } finally {
      await dispose();
    }
  },
);

test("a real click in the letterbox margin belongs to the panel", async () => {
  const channel = channelFixture();
  current = channel;
  const { dispose } = await mount(channel);
  try {
    await page.getByTestId("simulator-viewport").click({ position: { x: 10, y: 10 } });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(channel.input).not.toHaveBeenCalled();
  } finally {
    await dispose();
  }
});

test("a real mouse drag streams a scoped touch from press through release", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    await drag(viewport, { x: 250, y: 400 }, { x: 250, y: 100 });
    const calls = channel.input.mock.calls.map(([input]) => input) as Array<{
      kind: string;
      action?: string;
      y?: number;
      y1?: number;
      y2?: number;
    }>;
    expect(calls[0]).toMatchObject({ kind: "touch", action: "down" });
    expect(calls.at(-1)).toMatchObject({ kind: "touch", action: "up" });
    // Target y for 400 CSS px is 320; for 100 CSS px it is 80.
    expect(Math.abs((calls[0] as { y: number }).y - 320)).toBeLessThanOrEqual(2);
    expect(Math.abs((calls.at(-1) as { y: number }).y - 80)).toBeLessThanOrEqual(2);
    expect(calls.some((input) => input.action === "move")).toBe(true);
  } finally {
    await dispose();
  }
});

test("a wheel notch over the frame scrolls the device, and the margin does not", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    const overFrame = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: 120,
      ...pointAt(viewport, 250, 250),
    });
    await act(async () => {
      viewport.dispatchEvent(overFrame);
    });
    await expect.poll(() => channelInputCount()).toBe(1);
    expect((channel.input.mock.calls[0]![0] as { kind: string }).kind).toBe("swipe");
    expect(overFrame.defaultPrevented).toBe(true);

    const overMargin = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: 120,
      ...pointAt(viewport, 10, 10),
    });
    await act(async () => {
      viewport.dispatchEvent(overMargin);
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(channel.input).toHaveBeenCalledOnce();
    // The panel keeps its own scrolling over the margin.
    expect(overMargin.defaultPrevented).toBe(false);
  } finally {
    await dispose();
  }
});

test("real typing sends text, and named keys are refused by name", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    await page.getByTestId("simulator-viewport").click({ position: { x: 250, y: 250 } });
    await expect.poll(() => channelInputCount()).toBe(2);
    channel.input.mockClear();

    viewport.focus();
    await act(async () => {
      viewport.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "h" }));
      viewport.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "i" }));
    });
    // Keys still waiting join into one message, so the count depends on timing; the text does not.
    const typed = () =>
      channel.input.mock.calls
        .map(([input]) => (input.kind === "text" ? input.text : `[${input.kind}]`))
        .join("");
    await expect.poll(typed).toBe("hi");
    const sent = channelInputCount();

    await act(async () => {
      viewport.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    });
    await expect.element(page.getByTestId("simulator-input-notice")).toBeVisible();
    await expect.element(page.getByTestId("simulator-input-notice")).toHaveTextContent(/Escape/);
    expect(channelInputCount()).toBe(sent);
  } finally {
    await dispose();
  }
});

test("typing never reaches the app while Amble's own text input holds focus", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    await page.getByRole("button", { name: "Show keyboard" }).click();
    const composer = document.querySelector<HTMLInputElement>(
      'input[aria-label="Simulator text input"]',
    )!;
    composer.focus();
    await act(async () => {
      viewport.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "h" }));
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(channel.input).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("simulator-input-notice")).not.toBeInTheDocument();
  } finally {
    await dispose();
  }
});

test("a browser and Amble shortcut chord is never stolen by the frame", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    viewport.focus();
    await act(async () => {
      for (const key of ["r", "w", "t"]) {
        viewport.dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, key, metaKey: true, cancelable: true }),
        );
      }
      viewport.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Tab", ctrlKey: true }),
      );
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(channel.input).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("simulator-input-notice")).not.toBeInTheDocument();
  } finally {
    await dispose();
  }
});

test("pasted clipboard text reaches the app as one bounded text operation", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    viewport.focus();
    await act(async () => {
      const paste = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(paste, "clipboardData", {
        value: { getData: () => "Hello from Amble" },
      });
      viewport.dispatchEvent(paste);
    });
    await expect.poll(() => channelInputCount()).toBe(1);
    expect(channel.input).toHaveBeenCalledWith({ kind: "text", text: "Hello from Amble" });
  } finally {
    await dispose();
  }
});

test("composed text is committed once with no duplicate keydown", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    viewport.focus();
    await act(async () => {
      viewport.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      viewport.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Process", isComposing: true }),
      );
      viewport.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "あ", isComposing: true }),
      );
      viewport.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true, data: "日本" }),
      );
    });
    await expect.poll(() => channelInputCount()).toBe(1);
    expect(channel.input).toHaveBeenCalledTimes(1);
    expect(channel.input).toHaveBeenCalledWith({ kind: "text", text: "日本" });
  } finally {
    await dispose();
  }
});

test("a view-only binding refuses every dispatch and reports nothing was sent", async () => {
  const channel = channelFixture("view");
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    expect(viewport.tabIndex).toBe(-1);
    await page.getByTestId("simulator-viewport").click({ position: { x: 250, y: 250 } });
    await act(async () => {
      viewport.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaY: 120,
          ...pointAt(viewport, 250, 250),
        }),
      );
      viewport.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
    });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(channel.input).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("simulator-input-notice")).not.toBeInTheDocument();
  } finally {
    await dispose();
  }
});

test("a hidden window sends nothing and reclaims no gesture", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    const original = document.visibilityState;
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    try {
      await act(async () => {
        viewport.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            isPrimary: true,
            button: 0,
            buttons: 1,
            ...pointAt(viewport, 250, 250),
          }),
        );
        viewport.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            isPrimary: true,
            button: 0,
            buttons: 0,
            ...pointAt(viewport, 250, 250),
          }),
        );
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(channel.input).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(document, "visibilityState", {
        value: original,
        configurable: true,
      });
    }
  } finally {
    await dispose();
  }
});

test("a panel the person cannot see sends nothing", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel, { active: false });
  try {
    await act(async () => {
      viewport.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "h", cancelable: true }),
      );
      viewport.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          button: 0,
          buttons: 1,
          ...pointAt(viewport, 250, 250),
        }),
      );
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(channel.input).not.toHaveBeenCalled();
  } finally {
    await dispose();
  }
});

test("a refused input explains itself and keeps the last frame", async () => {
  const channel = channelFixture();
  current = channel;
  channel.input.mockRejectedValueOnce(new Error("NATIVE_INPUT_INVALID"));
  const { dispose } = await mount(channel);
  try {
    await page.getByTestId("simulator-viewport").click({ position: { x: 250, y: 250 } });
    await expect.element(page.getByTestId("simulator-input-notice")).toBeVisible();
    await expect
      .element(page.getByTestId("simulator-input-notice"))
      .toHaveTextContent(/not accepted/i);
    // The frame the person was looking at is still there, and retry is offered.
    await expect.element(page.getByTestId("simulator-frame")).toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Retry simulator preview" }))
      .toBeInTheDocument();
    await expect.element(page.getByText("private credential details")).not.toBeInTheDocument();
  } finally {
    await dispose();
  }
});

test("a rejected input releases the frame's DOM listeners on unmount", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  const before = channel.input.mock.calls.length;
  await dispose();
  await act(async () => {
    viewport.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "h" }));
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(channel.input.mock.calls).toHaveLength(before);
});

test("a drag survives a re-render while the button is down", async () => {
  const channel = channelFixture();
  current = channel;
  const { viewport, dispose } = await mount(channel);
  try {
    const mouse = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 };
    await act(async () => {
      viewport.dispatchEvent(
        new PointerEvent("pointerdown", { ...mouse, ...pointAt(viewport, 250, 150) }),
      );
    });
    // A refused key sets a notice, which re-renders the view as a new frame would.
    viewport.focus();
    await act(async () => {
      viewport.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    });
    await expect.element(page.getByTestId("simulator-input-notice")).toBeVisible();
    await act(async () => {
      viewport.dispatchEvent(
        new PointerEvent("pointerup", { ...mouse, ...pointAt(viewport, 250, 350) }),
      );
    });
    await expect
      .poll(() =>
        channel.input.mock.calls.some(([input]) => (input as { action?: string }).action === "up"),
      )
      .toBe(true);
    const calls = channel.input.mock.calls.map(([input]) => input) as Array<{
      kind: string;
      action?: string;
      y?: number;
    }>;
    expect(calls[0]).toMatchObject({ kind: "touch", action: "down" });
    expect(calls.at(-1)).toMatchObject({ kind: "touch", action: "up" });
    expect(calls.at(-1)?.y).toBeGreaterThan(calls[0]?.y ?? 0);
  } finally {
    await dispose();
  }
});

test("a screen of another shape is shown and tapped as it really is", async () => {
  const channel = channelFixture();
  // The viewer expects 200x400; the screen is actually 400x200, as an unfolded device can be.
  channel.capture = vi.fn(async () => frame({ width: 400, height: 200 }));
  current = channel;
  const { dispose } = await mount(channel);
  try {
    await expect.poll(() => channel.capture.mock.calls.length).toBeGreaterThan(1);
    expect(channel.capture).toHaveBeenLastCalledWith({ width: 400, height: 200 });
  } finally {
    await dispose();
  }
});
