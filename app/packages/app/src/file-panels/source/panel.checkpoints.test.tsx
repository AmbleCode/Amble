/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { PluginFilePanelProps } from "@getpaseo/plugin/client";
import { TextFilePanel } from "./panel";

const host = vi.hoisted(() => ({
  web: false,
  state: {
    sessions: {
      host: {
        serverInfo: { features: { workspaceFileCheckpoints: true } },
        workspaces: new Map([["workspace", { workspaceDirectory: "/project" }]]),
      },
    },
  },
}));
const Passthrough = vi.hoisted(
  () =>
    ({ children }: { children?: ReactNode }) =>
      children ?? null,
);
vi.mock("@/constants/platform", () => ({
  get isWeb() {
    return host.web;
  },
  get isNative() {
    return !host.web;
  },
}));
vi.mock("react-native", () => ({ View: Passthrough, Text: Passthrough, ScrollView: Passthrough }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: () => () => null,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@getpaseo/plugin/client", () => ({
  useFileText: () => ({ status: "ready", text: "current" }),
  PluginFileConflictError: class extends Error {},
  PluginFileDeletedError: class extends Error {},
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) => select(host.state),
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => ({}) }));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({ settings: { vimKeybindings: false } }),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => false }));
vi.mock("@/components/retained-panel", () => ({ RetainedPanel: Passthrough }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children }: { children?: ReactNode }) => <button type="button">{children}</button>,
}));
vi.mock("./editor/view", () => ({ FileEditorView: () => null }));
vi.mock("./readonly/view", () => ({ FileSourceView: () => null }));
vi.mock("./toolbar", () => ({ TextFileToolbar: () => null }));
vi.mock("../loading", () => ({ FilePanelLoading: () => null }));

afterEach(cleanup);

const props = {
  file: {
    size: 7,
    watch: () => () => {},
    readText: async () => "current",
    writeText: async () => {},
  },
  tab: { setModified: () => {} },
  params: { path: "main.ts" },
  revision: 0,
  workspaceId: "workspace",
  host: { id: "host" },
} as unknown as PluginFilePanelProps;

it.each([
  ["read-only", false],
  ["editable", true],
])("does not show file checkpoints on the %s source view", async (_name, web) => {
  host.web = web;
  render(<TextFilePanel {...props} />);
  await Promise.resolve();
  expect(screen.queryByText("File checkpoints")).toBeNull();
});
