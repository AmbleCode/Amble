import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FindCliButton, findCliViewState } from "./find-cli-dialog";

const state = vi.hoisted(() => ({
  online: true,
  lookupFeature: true,
  profiles: [{ id: "codex", name: "Codex", command: "codex", args: [] }] as Array<
    Record<string, unknown>
  >,
  find: vi.fn(async (_command?: string) => [] as Array<Record<string, unknown>>),
  patch: vi.fn(async (_patch: unknown) => true),
}));
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const t = (key: string, values?: Record<string, string>) => {
    const message = key
      .split(".")
      .reduce<unknown>(
        (value, part) =>
          value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined,
        en,
      );
    return typeof message === "string"
      ? message.replace(/\{\{(\w+)\}\}/gu, (_, name: string) => values?.[name] ?? "")
      : key;
  };
  return { useTranslation: () => ({ t }) };
});
vi.mock("@/runtime/host-runtime", () => {
  const client = {
    findCliTools: state.find,
    getDaemonConfig: async () => ({ config: { terminalProfiles: state.profiles } }),
  };
  return { useHostRuntimeClient: () => client, useHostRuntimeIsConnected: () => state.online };
});
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => state.lookupFeature,
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: { terminalProfiles: state.profiles },
    patchConfig: state.patch,
  }),
}));

beforeEach(() => {
  state.online = true;
  state.lookupFeature = true;
  state.profiles = [{ id: "codex", name: "Codex", command: "codex", args: [] }];
  state.find.mockReset();
  state.find.mockImplementation(async () => []);
  state.patch.mockClear();
});
afterEach(cleanup);
const noop = () => {};

test("view state keeps offline, unsupported, loading, failed, empty and results distinct", () => {
  const base = { online: true, supported: true, status: "idle" as const, unaddedCount: 0 };
  expect(findCliViewState({ ...base, online: false })).toBe("offline");
  expect(findCliViewState({ ...base, supported: false })).toBe("unsupported");
  expect(findCliViewState({ ...base, status: "pending" })).toBe("loading");
  expect(findCliViewState({ ...base, status: "failed" })).toBe("failed");
  expect(findCliViewState({ ...base, status: "complete" })).toBe("empty");
  expect(findCliViewState({ ...base, status: "complete", unaddedCount: 2 })).toBe("results");
});

test("lists found CLIs that are not saved and adds one only on request", async () => {
  state.find.mockImplementation(async () => [
    { name: "Codex", command: "codex", status: "found" },
    { name: "Gemini CLI", command: "gemini", status: "found" },
    { name: "Aider", command: "aider", status: "not-found" },
  ]);
  const onAdd = vi.fn();
  const view = render(<FindCliButton serverId="host" onAdd={onAdd} />);
  fireEvent.click(view.getByTestId("find-cli-button"));
  await waitFor(() => expect(view.getByTestId("find-cli-results")).toBeTruthy());
  expect(view.getByText("Gemini CLI")).toBeTruthy();
  expect(view.queryByText("Aider")).toBeNull();
  expect(onAdd).not.toHaveBeenCalled();
  fireEvent.click(view.getByLabelText("Add Gemini CLI"));
  expect(onAdd).toHaveBeenCalledWith({ name: "Gemini CLI", command: "gemini" });
  expect(view.queryByTestId("find-cli-dialog")).toBeNull();
});

test("shows an empty state when nothing new is found", async () => {
  state.find.mockImplementation(async () => [{ name: "Codex", command: "codex", status: "found" }]);
  const view = render(<FindCliButton serverId="host" onAdd={noop} />);
  fireEvent.click(view.getByTestId("find-cli-button"));
  await waitFor(() => expect(view.getByTestId("find-cli-empty")).toBeTruthy());
});

test("shows a retryable failure distinct from empty", async () => {
  state.find.mockImplementationOnce(async () => {
    throw new Error("boom");
  });
  const view = render(<FindCliButton serverId="host" onAdd={noop} />);
  fireEvent.click(view.getByTestId("find-cli-button"));
  await waitFor(() => expect(view.getByTestId("find-cli-failed")).toBeTruthy());
  expect(view.queryByTestId("find-cli-empty")).toBeNull();
});

test("explains an unsupported host without searching", async () => {
  state.lookupFeature = false;
  const view = render(<FindCliButton serverId="host" onAdd={noop} />);
  fireEvent.click(view.getByTestId("find-cli-button"));
  expect(view.getByTestId("find-cli-unsupported")).toBeTruthy();
  expect(state.find).not.toHaveBeenCalled();
});

test("explains an offline host", () => {
  state.online = false;
  const view = render(<FindCliButton serverId="host" onAdd={noop} />);
  fireEvent.click(view.getByTestId("find-cli-button"));
  expect(view.getByTestId("find-cli-offline")).toBeTruthy();
});
