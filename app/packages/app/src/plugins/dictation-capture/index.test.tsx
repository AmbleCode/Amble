import React, { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, expect, test, vi } from "vitest";
import type { createPluginHosts } from "../hosts";
import type {
  PluginDictationAudioSource,
  PluginDictationAudioSourceConfig,
} from "@amble/plugin/client";

const recorder = vi.hoisted(() => ({
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  volume: 0,
  callbacks: {} as { onPcmSegment?(pcm: string): void },
}));
const visibility = vi.hoisted(() => ({ app: true }));
vi.mock("@/hooks/use-app-visible", () => ({ useAppVisible: () => visibility.app }));
vi.mock("@/components/settings/panel-visibility", () => ({ usePanelVisible: () => true }));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => true }));
vi.mock("@/hooks/use-dictation-audio-source", () => ({
  useDictationAudioSource: (callbacks: typeof recorder.callbacks) => {
    recorder.callbacks = callbacks;
    return recorder;
  },
}));
import { createPluginDictationCapture } from "./index";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("StrictMode replay retains a usable hook; hiding and client replacement retire recording", async () => {
  const dom = new JSDOM("<html><body></body></html>", { url: "https://fixture.test" });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("navigator", dom.window.navigator);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const listeners = new Set<() => void>();
  let connection = {};
  const hosts = {
    getAmbleClient: () => connection,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as ReturnType<typeof createPluginHosts>;
  const client = createPluginDictationCapture(hosts);
  const config: PluginDictationAudioSourceConfig = {
    serverId: "host",
    active: true,
    onPcmSegment: vi.fn(),
    onInterruption: vi.fn(),
  };
  let api!: PluginDictationAudioSource;
  function Harness({ active }: { active: boolean }) {
    api = client.useDictationAudioSource({ ...config, active });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  cleanup = () => {
    act(() => root.unmount());
    dom.window.close();
  };
  act(() =>
    root.render(
      <StrictMode>
        <Harness active />
      </StrictMode>,
    ),
  );
  await act(async () => api.start());
  recorder.callbacks.onPcmSegment?.("AAAA");
  expect(config.onPcmSegment).toHaveBeenCalledExactlyOnceWith("AAAA");
  act(() =>
    root.render(
      <StrictMode>
        <Harness active={false} />
      </StrictMode>,
    ),
  );
  await act(async () => {});
  recorder.callbacks.onPcmSegment?.("AAAA");
  expect(config.onPcmSegment).toHaveBeenCalledTimes(1);
  await expect(api.start()).rejects.toThrow("DICTATION_CAPTURE_UNAVAILABLE");
  act(() =>
    root.render(
      <StrictMode>
        <Harness active />
      </StrictMode>,
    ),
  );
  await act(async () => api.start());
  connection = {};
  act(() => {
    for (const listener of listeners) listener();
  });
  await act(async () => {});
  recorder.callbacks.onPcmSegment?.("AAAA");
  expect(config.onPcmSegment).toHaveBeenCalledTimes(1);
  expect(config.onInterruption).toHaveBeenCalledTimes(2);
  await act(async () => api.start());
  visibility.app = false;
  act(() =>
    root.render(
      <StrictMode>
        <Harness active />
      </StrictMode>,
    ),
  );
  await act(async () => {});
  recorder.callbacks.onPcmSegment?.("AAAA");
  expect(config.onPcmSegment).toHaveBeenCalledTimes(1);
  expect(config.onInterruption).toHaveBeenCalledTimes(3);
  await expect(api.start()).rejects.toThrow("DICTATION_CAPTURE_UNAVAILABLE");
  await client.dispose();
  await expect(api.start()).rejects.toThrow("DICTATION_CAPTURE_UNAVAILABLE");
});
