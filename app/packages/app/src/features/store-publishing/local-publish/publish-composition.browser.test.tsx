import React, { act } from "react";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { sha256 } from "@noble/hashes/sha2.js";
import type { Theme } from "@/styles/theme";
import type { LocalPublishSnapshot } from "@getpaseo/protocol/local-publish";
import { i18n } from "@/i18n/i18next";

void i18n;
import { StorePublishSheet } from "@/features/store-publishing/store-publish";

const fixture = vi.hoisted(() => ({
  mode: "light" as "dark" | "light",
  connected: true,
  width: 1280,
  snapshot: null as LocalPublishSnapshot | null,
  localPublish: vi.fn(),
  opened: vi.fn(),
  share: vi.fn(),
}));
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<typeof import("@/constants/platform")>()),
  getIsElectron: () => true,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHosts: () => [],
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        host: {
          serverInfo: {
            features: { localPublish: true, storePublish: true, storePublishWeb: true },
            permissions: ["publish.manage"],
          },
        },
      },
    }),
}));
vi.mock("@/features/store-publishing/store-publish/saved-source", () => ({
  loadSavedPublishSource: async () => null,
  savePublishSource: async () => undefined,
}));
vi.mock("@/features/pairing/pair-device", () => ({
  useShareAppSheet: () => ({ canShare: true, openSheet: fixture.share, sheet: null }),
}));
vi.mock("@/features/app-development/app-preview/viewing/index", () => ({
  openStudioPreview: fixture.opened,
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  const responsive = (value: object): object =>
    Object.fromEntries(
      Object.entries(value).map(([name, style]) => {
        if (!style || typeof style !== "object") return [name, style];
        return [
          name,
          Object.fromEntries(
            Object.entries(style).map(([key, item]) => {
              if (
                !item ||
                typeof item !== "object" ||
                !("xs" in item || "sm" in item || "md" in item)
              )
                return [key, item];
              const entries = item as Record<string, unknown>;
              let selected = entries.xs;
              for (const [breakpoint, min] of [
                ["sm", 576],
                ["md", 720],
                ["lg", 1024],
                ["xl", 1440],
              ] as const)
                if (fixture.width >= min && breakpoint in item) selected = entries[breakpoint];
              return [key, selected];
            }),
          ),
        ];
      }),
    );
  const breakpoint = () => {
    if (fixture.width < 576) return "xs";
    if (fixture.width < 720) return "sm";
    return "md";
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: breakpoint() } }),
    UnistylesRuntime: { themeName: fixture.mode, setTheme: () => undefined },
    withUnistyles: (Component: unknown) => Component,
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
      absoluteFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
      create: (factory: object | ((theme: Theme) => object)) => {
        const values = new Map<string, object>();
        return new Proxy(
          {},
          {
            get: (_target, key) => {
              const cached = values.get(`${fixture.mode}:${fixture.width}`);
              if (cached) return Reflect.get(cached, key);
              const resolved = responsive(
                typeof factory === "function" ? factory(current()) : factory,
              );
              values.set(`${fixture.mode}:${fixture.width}`, resolved);
              return Reflect.get(resolved, key);
            },
          },
        );
      },
    },
  };
});
const closeSheet = () => undefined;
const appName = "Field Notes for the international research and operations team";
function snapshot(): LocalPublishSnapshot {
  return {
    workspaceId: "workspace",
    revision: 4,
    suggestions: [],
    apps: [
      {
        config: {
          appId: "notes",
          name: appName,
          mode: "static",
          outputDirectory: "dist",
          buildCommand: { command: "npm", args: ["run", "build"] },
          cadence: { kind: "interval", minutes: 360 },
        },
        revision: 2,
        target: { workspaceId: "workspace", scriptName: "amble-local-publish:notes" },
        currentReleaseId: "r",
        history: [
          {
            releaseId: "r",
            createdAt: "2026-10-01T10:00:00.000Z",
            mode: "static",
            fileCount: 12,
            totalBytes: 32100,
          },
        ],
        lastBuild: {
          runId: "bad",
          status: "failed",
          startedAt: "2026-10-01T11:00:00.000Z",
          finishedAt: "2026-10-01T11:01:00.000Z",
          code: "LOCAL_PUBLISH_BUILD_FAILED",
        },
        serving: { state: "running", releaseId: "r" },
        automaticBuildsPaused: false,
        nextBuildAt: "2026-10-01T16:00:00.000Z",
      },
    ],
  };
}
test.each([320, 1280])(
  "real Publish sheet composes Local and preserves its draft in Guided at %ipx",
  async (width) => {
    fixture.connected = true;
    fixture.mode = width === 320 ? "light" : "dark";
    fixture.snapshot = snapshot();
    fixture.localPublish
      .mockReset()
      .mockImplementation(async () => ({ snapshot: fixture.snapshot }));
    fixture.width = width;
    await page.viewport(width, 980);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const render = (guided: boolean, visible = true) =>
      root.render(
        <>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <StorePublishSheet
            serverId="host"
            cwd="/projects/Field Notes"
            workspaceId="workspace"
            visible={visible}
            localOnly={guided}
            onClose={closeSheet}
          />
        </>,
      );
    try {
      await act(async () => render(false));
      if (width === 320)
        await userEvent.click(
          page.getByRole("button", { name: "Destination: Mobile", exact: true }),
        );
      await userEvent.click(
        width === 320
          ? page.getByRole("menuitem", { name: "Local", exact: true })
          : page.getByRole("button", { name: "Local", exact: true }),
      );
      await expect
        .element(page.getByRole("button", { name: "Open app", exact: true }))
        .toBeVisible();
      await userEvent.click(page.getByRole("button", { name: "Edit settings", exact: true }));
      await userEvent.fill(
        page.getByRole("textbox", { name: "App name", exact: true }),
        "Draft survives mode change",
      );
      await act(async () => render(true));
      await expect
        .element(page.getByRole("textbox", { name: "App name", exact: true }))
        .toHaveValue("Draft survives mode change");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/local-publish-ui-20261001/publish-guided-composition-${width}.png`,
        fullPage: true,
      });
      await act(async () => render(true, false));
      await expect
        .element(page.getByRole("textbox", { name: "App name", exact: true }))
        .not.toBeInTheDocument();
      await act(async () => render(true));
      await expect
        .element(page.getByRole("textbox", { name: "App name", exact: true }))
        .toHaveValue("Draft survives mode change");
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test("switching a retained Local destination aborts a partial streamed save without committing", async () => {
  fixture.connected = true;
  fixture.mode = "dark";
  fixture.width = 1280;
  fixture.snapshot = snapshot();
  const app = fixture.snapshot.apps[0];
  app.config = {
    appId: "notes",
    name: appName,
    mode: "files",
    outputDirectory: "dist",
    cadence: { kind: "manual" },
  };
  for (const release of app.history) release.mode = "files";
  const bytes = new Uint8Array(32770).fill(1);
  const file = {
    fileId: "a".repeat(64),
    name: "notes.zip",
    size: bytes.length,
    sha256: Array.from(sha256(bytes), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  };
  let finishRead!: () => void;
  let secondRead = false;
  fixture.localPublish
    .mockReset()
    .mockImplementation(async (input: { operation: string; offset?: number; length?: number }) => {
      if (input.operation === "download-files")
        return { snapshot: fixture.snapshot, files: [file] };
      if (input.operation === "download-chunk") {
        const offset = input.offset!;
        if (offset > 0) {
          secondRead = true;
          await new Promise<void>((resolve) => {
            finishRead = resolve;
          });
        }
        return {
          snapshot: fixture.snapshot,
          chunk: {
            releaseId: "r",
            fileId: file.fileId,
            offset,
            totalBytes: bytes.length,
            dataBase64: btoa(String.fromCharCode(...bytes.slice(offset, offset + input.length!))),
          },
        };
      }
      return { snapshot: fixture.snapshot };
    });
  const sink = {
    write: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
  };
  const previousPicker = Object.getOwnPropertyDescriptor(window, "showSaveFilePicker");
  Object.defineProperty(window, "showSaveFilePicker", {
    configurable: true,
    value: vi.fn(async () => ({ createWritable: async () => sink })),
  });
  await page.viewport(1280, 980);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <StorePublishSheet
          serverId="host"
          cwd="/projects/Field Notes"
          workspaceId="workspace"
          visible
          onClose={closeSheet}
        />,
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Local", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "View files", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Download notes.zip", exact: true }));
    await vi.waitFor(() => expect(secondRead).toBe(true));
    expect(sink.write).toHaveBeenCalledOnce();
    await userEvent.click(page.getByRole("button", { name: "Mobile", exact: true }));
    await act(async () => finishRead());
    await vi.waitFor(() => expect(sink.abort).toHaveBeenCalled());
    expect(sink.close).not.toHaveBeenCalled();
    expect(sink.write).toHaveBeenCalledOnce();
    expect(container.querySelector('[data-testid="build-files-list"]')).toBeNull();
  } finally {
    act(() => root.unmount());
    container.remove();
    if (previousPicker) Object.defineProperty(window, "showSaveFilePicker", previousPicker);
    else delete (window as Window & { showSaveFilePicker?: unknown }).showSaveFilePicker;
  }
});
