import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TerminalProfileCliActions } from "./terminal-profile-actions";

interface Profile {
  id: string;
  name: string;
  command: string;
  args?: string[];
}

const state = vi.hoisted(() => ({
  profiles: [] as Profile[],
  /** What a fresh read returns, which can be ahead of the rendered config. */
  latest: null as Profile[] | null,
  find: vi.fn(async (_command?: string) => [
    { name: "Gemini CLI", command: "gemini", status: "found" as const },
  ]),
  patch: vi.fn(async (_patch: unknown) => ({}) as object | undefined),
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
    getDaemonConfig: async () => ({ config: { terminalProfiles: state.latest ?? state.profiles } }),
  };
  return { useHostRuntimeClient: () => client, useHostRuntimeIsConnected: () => true };
});
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: { terminalProfiles: state.profiles },
    patchConfig: state.patch,
  }),
}));

const codex: Profile = { id: "codex", name: "Codex", command: "codex", args: ["{{{prompt}}}"] };

beforeEach(() => {
  state.profiles = [codex];
  state.latest = null;
  state.find.mockClear();
  state.patch.mockReset();
  state.patch.mockImplementation(async () => ({}));
});
afterEach(cleanup);

function renderActions(serverId = "host") {
  return render(
    <TerminalProfileCliActions serverId={serverId}>
      <button type="button" data-testid="terminal-profiles-add-button">
        +
      </button>
    </TerminalProfileCliActions>,
  );
}

async function openFoundForm(view: ReturnType<typeof render>) {
  fireEvent.click(view.getByTestId("find-cli-button"));
  await waitFor(() => expect(view.getByTestId("find-cli-results")).toBeTruthy());
  fireEvent.click(view.getByLabelText("Add Gemini CLI"));
  return within(view.getByTestId("cli-tool-form"));
}

test("shows Find CLIs before the profile add button", () => {
  const view = renderActions();
  const find = view.getByTestId("find-cli-button");
  const add = view.getByTestId("terminal-profiles-add-button");
  expect(find.textContent).toBe("Find CLIs");
  expect(find.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(state.find).not.toHaveBeenCalled();
});

test("adds a found CLI to the latest profile list only after the person saves it", async () => {
  const other: Profile = { id: "other", name: "Other", command: "other" };
  state.latest = [codex, other];
  const view = renderActions();
  const form = await openFoundForm(view);
  expect((form.getByLabelText("Name") as HTMLInputElement).value).toBe("Gemini CLI");
  expect(state.patch).not.toHaveBeenCalled();
  fireEvent.click(form.getByText("Save CLI"));
  await waitFor(() => expect(view.queryByTestId("cli-tool-form")).toBeNull());
  expect(state.patch).toHaveBeenCalledOnce();
  const patch = state.patch.mock.calls[0]?.[0] as { terminalProfiles: Profile[] };
  expect(patch.terminalProfiles.slice(0, 2)).toEqual([codex, other]);
  expect(patch.terminalProfiles[2]).toMatchObject({
    name: "Gemini CLI",
    command: "gemini",
    args: [],
  });
  expect(patch.terminalProfiles[2]?.id).toMatch(/^profile_/u);
});

test("does not duplicate an identical profile saved in the meantime", async () => {
  state.latest = [codex, { id: "gemini", name: "Gemini CLI", command: "gemini", args: [] }];
  const view = renderActions();
  const form = await openFoundForm(view);
  fireEvent.click(form.getByText("Save CLI"));
  await waitFor(() => expect(view.queryByTestId("cli-tool-form")).toBeNull());
  expect(state.patch).not.toHaveBeenCalled();
});

test("keeps the form and its profile id when a save fails", async () => {
  state.patch.mockImplementationOnce(async () => undefined);
  const view = renderActions();
  const form = await openFoundForm(view);
  fireEvent.click(form.getByText("Save CLI"));
  await waitFor(() => expect(form.getByText(/This CLI could not be saved/u)).toBeTruthy());
  fireEvent.click(form.getByText("Save CLI"));
  await waitFor(() => expect(view.queryByTestId("cli-tool-form")).toBeNull());
  const ids = state.patch.mock.calls.map(
    (call) => (call[0] as { terminalProfiles: Profile[] }).terminalProfiles.at(-1)?.id,
  );
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
});

test("drops an open add form when the computer changes", async () => {
  const view = renderActions();
  await openFoundForm(view);
  view.rerender(
    <TerminalProfileCliActions serverId="other-host">
      <span />
    </TerminalProfileCliActions>,
  );
  expect(view.queryByTestId("cli-tool-form")).toBeNull();
});
