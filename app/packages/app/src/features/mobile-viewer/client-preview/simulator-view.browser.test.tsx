import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import type { NativeSimulatorChannel } from "./simulator-channel";
import { SimulatorView } from "./simulator-view";
import { RetainedPanel } from "@/components/retained-panel";

// No admitted HostRuntime client belongs to this private viewer fixture.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  useHosts: () => [],
}));
test("hidden retained viewers disconnect without replaying input and preserve their text draft", async () => {
  const channels = [channelFixture(), channelFixture()];
  const connect = vi.fn(async () => channels[Math.min(connect.mock.calls.length - 1, 1)]!);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (active: boolean) =>
    act(async () =>
      root.render(
        <RetainedPanel active={active}>
          <SimulatorView connect={connect} />
        </RetainedPanel>,
      ),
    );
  try {
    await render(true);
    await expect.element(page.getByText("connected")).toBeVisible();
    await page.getByRole("button", { name: "Show keyboard" }).click();
    const input = page.getByRole("textbox");
    await input.fill("draft for this simulator");
    await render(false);
    expect(channels[0]!.close).toHaveBeenCalledOnce();
    const captured = channels[0]!.capture.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(channels[0]!.capture).toHaveBeenCalledTimes(captured);
    expect(channels[0]!.input).not.toHaveBeenCalled();
    await render(true);
    await expect.element(page.getByText("connected")).toBeVisible();
    await expect.element(input).toHaveValue("draft for this simulator");
    expect(connect).toHaveBeenCalledTimes(2);
    expect(channels[1]!.input).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

function frame(size = { width: 2, height: 2 }): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, size.width);
  view.setUint32(20, size.height);
  return bytes;
}

test("policy observation stops with a hidden viewer and ignores its late result", async () => {
  let finish:
    | ((value: { idleSettings: { localMinutes: 0; relayMinutes: 30 } }) => void)
    | undefined;
  const idleStatus = vi.fn(
    () =>
      new Promise<{ idleSettings: { localMinutes: 0; relayMinutes: 30 } }>((resolve) => {
        finish = resolve;
      }),
  );
  const channel = { ...channelFixture(), idleStatus };
  const changed = vi.fn();
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (active: boolean) =>
    act(async () =>
      root.render(
        <RetainedPanel active={active}>
          <SimulatorView connect={connect} onIdleSettingsChange={changed} />
        </RetainedPanel>,
      ),
    );
  try {
    await render(true);
    await expect.poll(() => idleStatus.mock.calls.length).toBe(1);
    await render(false);
    expect(channel.close).toHaveBeenCalledOnce();
    await act(async () => finish!({ idleSettings: { localMinutes: 0, relayMinutes: 30 } }));
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(idleStatus).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalled();
    expect(channel.input).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

function channelFixture(
  grant: "view" | "control" = "control",
  viewport: { width: number; height: number } = { width: 2, height: 2 },
) {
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
    viewport,
    capture: vi.fn(async (_input: { width: number; height: number }) => frame(viewport)),
    input: vi.fn(async (_input: Parameters<NativeSimulatorChannel["input"]>[0]) => {}),
    close: vi.fn(),
  } satisfies NativeSimulatorChannel;
}

test("new keyboard input wakes an idle frame delay without reconnecting", async () => {
  const channel = channelFixture();
  const captures: number[] = [];
  channel.capture.mockImplementation(async () => {
    captures.push(performance.now());
    return frame();
  });
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByText("connected")).toBeVisible();
    // Observe a one-second interval: the unchanged stream has entered its
    // two-second backoff. Input should wake that existing wait immediately.
    await expect
      .poll(() => captures.some((time, index) => index > 0 && time - captures[index - 1]! >= 900), {
        timeout: 6000,
      })
      .toBe(true);
    await page.getByRole("button", { name: "Show keyboard" }).click();
    await page.getByRole("textbox").fill("Input after idle");
    await page.getByRole("button", { name: "Send text" }).click();
    await expect.poll(() => channel.input.mock.calls.length, { timeout: 750 }).toBe(1);
    expect(channel.input).toHaveBeenCalledWith({ kind: "text", text: "Input after idle" });
    expect(connect).toHaveBeenCalledOnce();
    expect(channel.close).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("renders a bounded live frame and disposes the channel on stop", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const channel = channelFixture();
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  container.style.cssText = "width:640px;height:480px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} title="Demo simulator" />));
    await expect.element(page.getByText("connected")).toBeVisible();
    await expect.element(page.getByTestId("simulator-frame")).toBeInTheDocument();
    const viewport = container.querySelector('[data-testid="simulator-viewport"]')!;
    expect(viewport.getBoundingClientRect().height).toBeGreaterThanOrEqual(360);
    expect(viewport.getBoundingClientRect().height).toBeLessThanOrEqual(520);
    await page.getByRole("button", { name: "Stop simulator preview" }).click();
    await expect.element(page.getByText("stopped")).toBeVisible();
    expect(channel.close).toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a view-only paired simulator warns and can explicitly keep its app running", async () => {
  const channel = Object.assign(channelFixture("view"), {
    idleDeadlineAt: Date.now() + 20_000,
    keepRunning: vi.fn(async () => Date.now() + 300_000),
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const connect = vi.fn(async () => channel);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByText(/App stops in/)).toBeVisible();
    await page.getByRole("button", { name: "Keep native app running" }).click();
    expect(channel.keepRunning).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledOnce();
    expect(channel.input).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a still connected simulator can retry Keep running after its deadline", async () => {
  const channel = Object.assign(channelFixture("view"), {
    idleDeadlineAt: Date.now() - 1000,
    keepRunning: vi.fn(async () => Date.now() + 300_000),
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const connect = vi.fn(async () => channel);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByText(/Idle deadline reached/)).toBeVisible();
    await page.getByRole("button", { name: "Keep native app running" }).click();
    expect(channel.keepRunning).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledOnce();
    expect(channel.input).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("fills a tall panel with input controls above the frame and lets the parent own Stop", async () => {
  const channel = channelFixture();
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  container.style.cssText = "display:flex;width:640px;height:900px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} showStopControl={false} />));
    await expect.element(page.getByTestId("simulator-frame")).toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Stop simulator preview" }))
      .not.toBeInTheDocument();
    const viewport = container
      .querySelector('[data-testid="simulator-viewport"]')!
      .getBoundingClientRect();
    const input = container.querySelector(
      'input[aria-label="Simulator text input"]',
    ) as HTMLInputElement;
    expect(input.value).toBe("");
    expect(input.getBoundingClientRect().bottom).toBeLessThanOrEqual(viewport.top);
    expect(viewport.height).toBeGreaterThan(700);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("desktop mouse clicks send scoped touch input through the channel", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const channel = channelFixture("control", { width: 200, height: 400 });
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  container.style.cssText = "display:flex;width:640px;height:640px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByText("connected")).toBeVisible();
    await page.getByTestId("simulator-viewport").click({ position: { x: 1, y: 1 } });
    const capturesAfterMarginTap = channel.capture.mock.calls.length;
    await expect
      .poll(() => channel.capture.mock.calls.length)
      .toBeGreaterThan(capturesAfterMarginTap);
    expect(channel.input).not.toHaveBeenCalled();
    await page.getByTestId("simulator-viewport").click();
    await expect.poll(() => channel.input.mock.calls.length).toBe(2);
    expect(channel.input).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ kind: "touch", action: "down", pointerId: 0 }),
    );
    expect(channel.input).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ kind: "touch", action: "up", pointerId: 0 }),
    );
    for (const [input] of channel.input.mock.calls) {
      if (input.kind !== "touch" || typeof input.x !== "number" || typeof input.y !== "number")
        throw new Error("Expected a scoped touch");
      // Browser click coordinates round to CSS pixels before the target's integer mapping.
      expect(Math.abs(input.x - 100)).toBeLessThanOrEqual(1);
      expect(Math.abs(input.y - 200)).toBeLessThanOrEqual(1);
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
test.each(["hello", "  hello  ", " "])(
  "submits exact control text %j through the channel",
  async (text) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const channel = channelFixture();
    const connect = vi.fn(async () => channel);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<SimulatorView connect={connect} />));
      await expect.element(page.getByText("connected")).toBeVisible();
      await page.getByRole("button", { name: "Show keyboard" }).click();
      await page.getByRole("textbox", { name: "Simulator text input" }).fill(text);
      await page.getByRole("button", { name: "Send text" }).click();
      await expect.poll(() => channel.input.mock.calls.length).toBeGreaterThan(0);
      expect(channel.input).toHaveBeenCalledWith({ kind: "text", text });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("keeps controls disabled for a view-only binding", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const channel = channelFixture("view");
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByText("connected")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Show keyboard" })).toBeDisabled();
    await expect.element(page.getByRole("button", { name: "Change orientation" })).toBeDisabled();
    expect(channel.input).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("clears a rendered frame and redacts a capture failure", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const channel = channelFixture();
  let captures = 0;
  channel.capture.mockImplementation(async () => {
    if (captures++ === 0) return frame();
    throw new Error("private credential details");
  });
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByTestId("simulator-frame")).toBeInTheDocument();
    await expect.element(page.getByText("PREVIEW_CLIENT_FAILED")).toBeVisible();
    await expect.element(page.getByTestId("simulator-frame")).not.toBeInTheDocument();
    expect(channel.close).toHaveBeenCalled();
    await expect.element(page.getByText("private credential details")).not.toBeInTheDocument();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("does not let a superseded connection failure replace the new viewer", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const firstChannel = channelFixture();
  const secondChannel = channelFixture();
  let rejectFirst!: (error: Error) => void;
  const firstConnect = vi.fn(
    () => new Promise<NativeSimulatorChannel>((_, reject) => (rejectFirst = reject)),
  );
  const secondConnect = vi.fn(async () => secondChannel);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={firstConnect} title="First" />));
    await act(async () => root.render(<SimulatorView connect={secondConnect} title="Second" />));
    rejectFirst(new Error("old private details"));
    await expect.element(page.getByText("connected")).toBeVisible();
    await expect.element(page.getByText("old private details")).not.toBeInTheDocument();
    expect(firstChannel.close).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("closes a connection that resolves after stop", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const channel = channelFixture();
  let release!: (value: NativeSimulatorChannel) => void;
  const connect = vi.fn(
    () => new Promise<NativeSimulatorChannel>((resolve) => (release = resolve)),
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await page.getByRole("button", { name: "Stop simulator preview" }).click();
    release(channel);
    await expect.element(page.getByText("stopped")).toBeVisible();
    expect(channel.close).toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("uses swapped dimensions only after an orientation acknowledgement", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const channel = channelFixture("control", { width: 3, height: 2 });
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByText("connected")).toBeVisible();
    channel.capture.mockClear();
    await page.getByRole("button", { name: "Change orientation" }).click();
    await expect.poll(() => channel.input.mock.calls.length).toBeGreaterThan(0);
    await expect
      .poll(() =>
        channel.capture.mock.calls.some(([value]) => value.width === 2 && value.height === 3),
      )
      .toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("reconnects transient disconnects with a fresh channel", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const channel = channelFixture();
  let attempts = 0;
  const connect = vi.fn(async () => {
    if (attempts++ === 0) throw new Error("PREVIEW_DISCONNECTED");
    return channel;
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByText("reconnecting")).toBeVisible();
    await expect.element(page.getByText("connected")).toBeVisible();
    expect(connect).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("PNG renders before background video, which keeps controls and falls back after track loss", async () => {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#008000";
  context.fillRect(0, 0, 2, 2);
  const stream = canvas.captureStream(30);
  let notify!: (stream: MediaStream | null) => void;
  const offVideo = vi.fn();
  const channel = Object.assign(channelFixture(), {
    onVideoStream: (listener: typeof notify) => {
      notify = listener;
      return offVideo;
    },
  });
  const connect = vi.fn(async () => channel);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const pump = setInterval(() => context.fillRect(0, 0, 2, 2), 30);
  try {
    await act(async () => root.render(<SimulatorView connect={connect} />));
    await expect.element(page.getByTestId("simulator-frame")).toBeInTheDocument();
    expect(channel.capture).toHaveBeenCalled();
    expect(container.querySelector("video")).toBeNull();
    await act(async () => notify(stream));
    await expect.element(page.getByTestId("simulator-video")).toBeInTheDocument();
    const video = container.querySelector("video")!;
    expect(video.srcObject).toBe(stream);
    expect(video.muted).toBe(true);
    await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(2);
    await act(async () => video.dispatchEvent(new Event("playing")));
    const captures = channel.capture.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(channel.capture.mock.calls.length).toBe(captures);
    await page.getByRole("button", { name: "Change orientation" }).click();
    await expect.poll(() => channel.input.mock.calls.length).toBeGreaterThan(0);
    await act(async () => stream.getVideoTracks()[0]!.stop());
    await expect.poll(() => channel.capture.mock.calls.length).toBeGreaterThan(captures);
    expect(container.querySelector("video")).toBeNull();
    await expect.element(page.getByTestId("simulator-frame")).toBeInTheDocument();
    await page.getByRole("button", { name: "Stop simulator preview" }).click();
    expect(channel.close).toHaveBeenCalled();
  } finally {
    clearInterval(pump);
    for (const track of stream.getTracks()) track.stop();
    await act(async () => root.unmount());
    container.remove();
  }
});
