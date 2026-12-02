import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { PluginRpcProvider } from "../../../packages/plugin/src/client/rpc-context";
import { darkTheme, lightTheme } from "../../../packages/app/src/styles/theme";
import { toPluginTheme } from "../../../packages/app/src/plugins/theme";
import type { PluginDictationAudioSourceConfig } from "@amble/plugin/client";
import { actionSchema, snapshotSchema, type Snapshot } from "../shared/contracts";
import { DictationPanel } from "./dictation";

const recorder = vi.hoisted(() => ({
  current: null as PluginDictationAudioSourceConfig | null,
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  copy: vi.fn(async (_text: string) => {}),
}));
vi.mock("@amble/plugin/client", async () => ({
  useRpc: (await import("../../../packages/plugin/src/client/rpc-context")).useRpc,
  useDictationAudioSource(config: PluginDictationAudioSourceConfig) {
    recorder.current = config;
    return { start: recorder.start, stop: recorder.stop, volume: 0 };
  },
}));
vi.mock("@amble/plugin/client/react-native", () => ({ copyText: recorder.copy }));
// Real host selector controls; the established app browser adapter supplies Unistyles.
vi.mock("@amble/plugin/client/ui", async () => ({
  SettingsSelect: (await import("../../../packages/app/src/components/settings/index"))
    .SettingsSelect,
}));

test("actual plugin controls survive StrictMode replay, explicit setup/cancel/record/copy and desktop/compact drafts", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  container.style.height = "850px";
  container.style.display = "flex";
  document.body.append(container);
  const root = createRoot(container);
  let value: Snapshot = {
    enabled: false,
    runtimeConfigured: false,
    installed: [],
    operation: null,
    code: null,
  };
  const actions: string[] = [];
  let downloadCount = 0;
  const invoke = async (_name: string, input: unknown) => {
    const action = actionSchema.parse(input);
    actions.push(action.kind);
    if (action.kind === "enable") value = { ...value, enabled: action.enabled };
    if (action.kind === "configure") value = { ...value, runtimeConfigured: true };
    if (action.kind === "download") {
      downloadCount++;
      value = {
        ...value,
        operation:
          downloadCount === 1
            ? {
                id: action.operationId,
                kind: "download",
                model: action.model,
                received: 12_000_000,
                total: 77_691_713,
              }
            : null,
        installed: downloadCount === 1 ? [] : [action.model],
      };
    }
    if (action.kind === "cancel") value = { ...value, operation: null };
    if (action.kind === "transcribe")
      return snapshotSchema.parse({ ...value, transcript: "Привіт, світе!" });
    return snapshotSchema.parse(value);
  };
  const render = async (compact: boolean, visible = true) => {
    await page.viewport(compact ? 390 : 1100, 900);
    container.style.width = compact ? "390px" : "1080px";
    await act(async () =>
      root.render(
        createElement(
          StrictMode,
          {},
          createElement(
            PluginRpcProvider,
            { invoke },
            createElement(DictationPanel, {
              host: { id: "test-host", label: "Test computer with a long readable name" },
              layout: { compact, platform: "web", visible },
              theme: toPluginTheme(compact ? lightTheme : darkTheme),
            }),
          ),
        ),
      ),
    );
  };
  try {
    await render(false);
    await expect
      .element(page.getByText("Local CPU Whisper CLI required", { exact: false }))
      .toBeVisible();
    expect(actions.every((kind) => kind === "status")).toBe(true);
    expect(recorder.start).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("button", { name: "Start dictation", exact: true }))
      .toBeDisabled();
    await page
      .getByRole("textbox", { name: "Whisper CLI absolute path on this computer" })
      .fill("C:/fixture/whisper-cli.exe");
    await page.getByRole("button", { name: "Save CLI path", exact: true }).click();
    await expect
      .element(
        page.getByText("CLI path configured; compatibility checked when used", { exact: false }),
      )
      .toBeVisible();
    await page.getByRole("button", { name: "Enable dictation", exact: true }).click();
    await page
      .getByRole("button", { name: "Download Tiny multilingual (78 MB)", exact: true })
      .click();
    await expect.element(page.getByText("Downloading 15% · 12 MB", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Cancel current operation", exact: true }).click();
    await expect
      .element(
        page.getByRole("button", { name: "Download Tiny multilingual (78 MB)", exact: true }),
      )
      .toBeEnabled();
    await page
      .getByRole("button", { name: "Download Tiny multilingual (78 MB)", exact: true })
      .click();
    await expect
      .element(page.getByRole("button", { name: "Start dictation", exact: true }))
      .toBeEnabled();
    await page
      .getByRole("button", { name: "Spoken language: Detect language", exact: true })
      .click();
    await page.getByText("Українська", { exact: true }).click();
    await page.getByRole("button", { name: "Start dictation", exact: true }).click();
    await act(async () => {
      recorder.current!.onPcmSegment("AAAAAA==");
    });
    await page.getByRole("button", { name: "Stop & transcribe", exact: true }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Editable dictation transcript" }))
      .toHaveValue("Привіт, світе!");
    await page.getByRole("button", { name: "Copy transcript", exact: true }).click();
    expect(recorder.copy).toHaveBeenLastCalledWith("Привіт, світе!");
    await page
      .getByRole("textbox", { name: "Editable dictation transcript" })
      .fill("Draft survives compact presentation");
    await render(true);
    await expect
      .element(page.getByRole("textbox", { name: "Editable dictation transcript" }))
      .toHaveValue("Draft survives compact presentation");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    const button = page.getByRole("button", { name: "Start dictation", exact: true }).element();
    expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: "../../../../.tmp/fork-sharing-20261016/whisper/compact-controls.png",
      fullPage: true,
    });
    await render(false);
    await page.screenshot({
      path: "../../../../.tmp/fork-sharing-20261016/whisper/desktop-controls.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Start dictation", exact: true }).click();
    const previousStops = recorder.stop.mock.calls.length;
    await render(false, false);
    await vi.waitFor(() => expect(recorder.stop.mock.calls.length).toBeGreaterThan(previousStops));
    expect(recorder.current?.active).toBe(false);
    expect(actions.filter((kind) => kind === "download")).toHaveLength(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
