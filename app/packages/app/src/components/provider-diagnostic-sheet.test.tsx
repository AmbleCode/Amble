/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { ProviderDiagnosticSheet } from "./provider-diagnostic-sheet";
import { hiddenModelsForScope, useModelVisibilityStore } from "@/stores/model-visibility-store";

const state = vi.hoisted(() => ({
  entries: [] as ProviderSnapshotEntry[],
  refresh: vi.fn<(providers: string[]) => Promise<void>>(),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({
    entries: state.entries,
    refresh: state.refresh,
    isRefreshing: false,
  }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: null, patchConfig: vi.fn() }),
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => null }));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => ({}) };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  useUnistyles: () => ({ theme: { iconSize: { md: 20 }, colors: {} } }),
}));
vi.mock("@/styles/settings", () => ({ settingsStyles: {} }));
vi.mock("@/components/ui/scrollable-code-surface", () => ({
  ScrollableCodeSurface: () => null,
  SurfaceCard: () => null,
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    children,
    footer,
  }: {
    visible: boolean;
    children: React.ReactNode;
    footer?: React.ReactNode;
  }) =>
    visible ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null,
  AdaptiveTextInput: () => null,
  // The diagnostic text sheet's header copy and refresh controls; this suite uses the body's.
  SheetHeaderIconButton: () => null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
  }: {
    children: React.ReactNode;
    disabled?: boolean;
    onPress: () => void;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.entries = [
    {
      provider: "codex",
      status: "ready",
      enabled: true,
      models: [{ provider: "codex", id: "fixture", label: "Cached model" }],
    },
  ];
  state.refresh.mockReset();
  useModelVisibilityStore.setState({ hiddenByScope: {} });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
async function render(provider = "codex", visible = true) {
  await act(async () =>
    root.render(
      <ProviderDiagnosticSheet
        provider={provider}
        serverId="host"
        visible={visible}
        onClose={noop}
      />,
    ),
  );
}
function refreshButton() {
  const button = Array.from(container.querySelectorAll("button")).find((item) =>
    item.textContent?.startsWith("settings.providers.diagnostic.refresh"),
  );
  if (!button) throw new Error("Refresh control missing");
  return button;
}
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

it("keeps cached models and offers safe recovery after refresh fails, then clears failure on retry", async () => {
  const request = deferred();
  state.refresh.mockReturnValueOnce(request.promise).mockResolvedValueOnce();
  await render();
  await act(async () => refreshButton().click());
  expect(refreshButton().disabled).toBe(true);
  expect(container.textContent).toContain("Cached model");
  await act(async () => request.reject(new Error("secret-token /private/auth.json")));
  expect(container.textContent).toContain("PROVIDER_REFRESH_FAILED");
  expect(container.textContent).not.toContain("secret-token");
  expect(container.textContent).toContain("Cached model");
  expect(refreshButton().disabled).toBe(false);
  await act(async () => refreshButton().click());
  expect(container.textContent).not.toContain("PROVIDER_REFRESH_FAILED");
  expect(state.refresh.mock.calls).toEqual([[["codex"]], [["codex"]]]);
});

it("admits only one refresh before React commits pending feedback", async () => {
  const request = deferred();
  state.refresh.mockReturnValue(request.promise);
  await render();
  await act(async () => {
    refreshButton().click();
    refreshButton().click();
  });
  expect(state.refresh).toHaveBeenCalledTimes(1);
  await act(async () => request.resolve());
  expect(refreshButton().disabled).toBe(false);
});

it("retains cached models when a refreshed snapshot reports failure without exposing provider output", async () => {
  await render();
  state.entries = [
    { provider: "codex", enabled: true, status: "error", error: "private-login-url" },
  ];
  await render();
  expect(container.textContent).toContain("Cached model");
  expect(container.textContent).toContain("PROVIDER_REFRESH_FAILED");
  expect(container.textContent).not.toContain("private-login-url");
});

it("shows recovery for a failed first check with no cached models", async () => {
  state.entries = [];
  state.refresh.mockRejectedValue(new Error("private-login-url"));
  await render();
  await act(async () => refreshButton().click());
  expect(container.textContent).toContain("PROVIDER_REFRESH_FAILED");
  expect(container.textContent).toContain("settings.providers.models.retry");
  expect(container.textContent).not.toContain("private-login-url");
});

it("ignores an old provider rejection while the new provider is refreshing", async () => {
  const oldRequest = deferred();
  const newRequest = deferred();
  state.refresh.mockReturnValueOnce(oldRequest.promise).mockReturnValueOnce(newRequest.promise);
  await render();
  await act(async () => refreshButton().click());
  state.entries = [{ provider: "claude", enabled: true, status: "ready", models: [] }];
  await render("claude");
  await act(async () => refreshButton().click());
  await act(async () => oldRequest.reject(new Error("private-old-provider")));
  expect(refreshButton().disabled).toBe(true);
  expect(container.textContent).not.toContain("PROVIDER_REFRESH_FAILED");
  expect(container.textContent).not.toContain("Cached model");
  await act(async () => newRequest.resolve());
  expect(refreshButton().disabled).toBe(false);
});

it("ignores completion after the sheet is hidden and reopened", async () => {
  const request = deferred();
  state.refresh.mockReturnValue(request.promise);
  await render();
  await act(async () => refreshButton().click());
  await render("codex", false);
  await render();
  await act(async () => request.reject(new Error("private-late-result")));
  expect(container.textContent).not.toContain("PROVIDER_REFRESH_FAILED");
  expect(refreshButton().disabled).toBe(false);
});

it("consumes a rejection after unmount without publishing recovery into a new sheet", async () => {
  const request = deferred();
  state.refresh.mockReturnValue(request.promise);
  await render();
  await act(async () => refreshButton().click());
  await act(async () => root.render(null));
  await act(async () => request.reject(new Error("private-unmounted-result")));
  await render();
  expect(container.textContent).not.toContain("PROVIDER_REFRESH_FAILED");
  expect(refreshButton().disabled).toBe(false);
});

it("hides a model from the picker with one button and restores it", async () => {
  await render();
  const button = (text: string) =>
    Array.from(container.querySelectorAll("button")).find((item) => item.textContent === text);
  const hide = button("settings.providers.models.hide");
  if (!hide) throw new Error("Hide control missing");

  await act(async () => hide.click());
  expect(
    hiddenModelsForScope(useModelVisibilityStore.getState().hiddenByScope, "host", "codex"),
  ).toEqual(["fixture"]);

  const show = button("settings.providers.models.show");
  if (!show) throw new Error("Show control missing");
  await act(async () => show.click());
  expect(
    hiddenModelsForScope(useModelVisibilityStore.getState().hiddenByScope, "host", "codex"),
  ).toEqual([]);
});

function noop() {}
