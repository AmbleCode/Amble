import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ConnectedCliAgentsSection } from "./section";
import { useCallback, useState } from "react";
import { CliToolFormSheet } from "./tool-form-sheet";
import type { CliToolDraft } from "./tool-form-model";

const state = vi.hoisted(() => ({
  online: true,
  feature: true,
  providerInstallFeature: true,
  lookupFeature: true,
  owner: true,
  local: false,
  profiles: [
    { id: "codex", name: "Codex", command: "codex", args: ["{{{prompt}}}"] },
    { id: "unity", name: "Unity CLI", command: "Unity", args: ["-batchmode"] },
    {
      id: "unity-alt",
      name: "Unity batch",
      command: "C:/Tools/Unity.exe",
      args: ["-batchmode", "-quit"],
    },
  ],
  entries: [] as Array<Record<string, unknown>>,
  discover: vi.fn(async () => ({
    sessions: [
      {
        provider: "codex" as const,
        providerHandleId: "existing-1",
        title: "Review",
        lastActivityAt: "2026-09-22T12:00:00.000Z",
        connected: false,
      },
    ],
    terminals: [{ id: "t-existing", name: "Unity CLI", connected: false }],
    providerErrors: [],
  })),
  find: vi.fn(async (_command?: string) => [
    { name: "Gemini CLI", command: "gemini", status: "found" as "found" | "not-found" | "unknown" },
  ]),
  list: vi.fn(async () => state.entries),
  connect: vi.fn(async () => state.entries),
  start: vi.fn(async (_input: unknown, _requestId?: string) => state.entries),
  attach: vi.fn(async () => state.entries),
  disconnect: vi.fn(async () => []),
  push: vi.fn(),
  confirm: vi.fn(async () => true),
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
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({ t }),
  };
});
vi.mock("expo-router", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@/runtime/host-runtime", async () => {
  const client = {
    discoverCliAgents: state.discover,
    findCliTools: state.find,
    listConnectedCliAgents: state.list,
    connectCliAgent: state.connect,
    startCliAgent: state.start,
    attachCliTerminal: state.attach,
    disconnectCliAgent: state.disconnect,
  };
  return {
    ...(await import("../../../../test-stubs/host-runtime")),
    useHostRuntimeClient: () => client,
    useHostRuntimeIsConnected: () => state.online,
  };
});
vi.mock("@/runtime/host-features", () => ({
  useHostFeatureAvailabilityMap: () => new Map(),
  useHostFeatureMap: (serverIds: readonly string[]) =>
    new Map(serverIds.map((serverId) => [serverId, state.feature])),
  useHostFeature: (_serverId: string, feature: string) => {
    if (feature === "providerInstallation") return state.providerInstallFeature;
    if (feature === "cliToolDiscovery") return state.lookupFeature;
    return state.feature;
  },
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => state.local,
}));
vi.mock("@/features/providers/provider-setup", () => ({
  ProviderSetupSheet: ({ provider, onClose }: { provider: string; onClose: () => void }) => (
    <button type="button" onClick={onClose}>
      Setup {provider}
    </button>
  ),
}));
vi.mock("@/hooks/use-daemon-config", () => {
  return { useDaemonConfig: () => ({ config: { terminalProfiles: state.profiles } }) };
});
vi.mock("@/stores/session-store", () => {
  const workspaces = new Map([
    [
      "w1",
      {
        id: "w1",
        projectId: "p1",
        projectDisplayName: "Project A",
        name: "Main",
        archivingAt: null,
      },
    ],
    [
      "w2",
      {
        id: "w2",
        projectId: "p2",
        projectDisplayName: "Project B",
        name: "Other",
        archivingAt: null,
      },
    ],
  ]);
  return {
    getSessionAgentBase: () => null,
    selectAgentTimelineState: () => null,
    useSessionStore: (select: (value: unknown) => unknown) =>
      select({
        sessions: {
          host: {
            serverInfo: { permissions: state.owner ? ["daemon.manage"] : [] },
            workspaces,
          },
        },
      }),
  };
});
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: state.confirm }));

beforeEach(() => {
  state.online = true;
  state.feature = true;
  state.providerInstallFeature = true;
  state.lookupFeature = true;
  state.find.mockReset();
  state.find.mockImplementation(async () => [
    { name: "Gemini CLI", command: "gemini", status: "found" },
  ]);
  state.owner = true;
  state.local = false;
  state.profiles = [
    { id: "codex", name: "Codex", command: "codex", args: ["{{{prompt}}}"] },
    { id: "unity", name: "Unity CLI", command: "Unity", args: ["-batchmode"] },
    {
      id: "unity-alt",
      name: "Unity batch",
      command: "C:/Tools/Unity.exe",
      args: ["-batchmode", "-quit"],
    },
  ];
  state.entries = [];
  state.discover.mockClear();
  state.list.mockClear();
  state.connect.mockReset();
  state.start.mockReset();
  state.attach.mockReset();
  state.disconnect.mockReset();
  state.push.mockClear();
  state.confirm.mockClear();
  state.connect.mockImplementation(async () => state.entries);
  state.start.mockImplementation(async () => state.entries);
  state.attach.mockImplementation(async () => state.entries);
  state.disconnect.mockImplementation(async () => []);
});
afterEach(cleanup);

test("empty project CLI catalog offers direct add through the existing profile owner", async () => {
  await page.viewport(390, 844);
  state.profiles = [];
  const add = vi.fn();
  const view = render(<ConnectedCliAgentsSection serverId="host" onAddProjectCli={add} />);
  expect(view.getByText(/Add a CLI by name and command/)).toBeTruthy();
  await page.screenshot({
    path: "../../../.vitest-screenshots/connected-cli-empty-add-390.png",
    element: view.container,
  });
  fireEvent.click(view.getByTestId("cli-add-project-profile"));
  expect(add).toHaveBeenCalledOnce();
});

function openOther(view: ReturnType<typeof render>) {
  fireEvent.click(view.getByTestId("cli-other-connections-toggle"));
}

function chooseWorkspace(view: ReturnType<typeof render>, name = "Project A · Main") {
  fireEvent.click(view.getByText(name));
}

function chooseNativeProfile(view: ReturnType<typeof render>) {
  fireEvent.click(view.getByText("Codex"));
  chooseWorkspace(view);
}

function chooseProjectTool(view: ReturnType<typeof render>) {
  fireEvent.click(view.getByText("Unity CLI"));
  chooseWorkspace(view);
}

async function chooseAiSession(view: ReturnType<typeof render>) {
  openOther(view);
  fireEvent.click(view.getByText("Connect existing agent"));
  chooseWorkspace(view);
  await waitFor(() => expect(view.getByText("Review")).toBeTruthy());
  fireEvent.click(view.getByText("Review"));
}

test("reviews workspace scope and shares an existing session without importing control", async () => {
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  await chooseAiSession(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Review the editor" } });
  fireEvent.click(view.getByText("Connect and share work"));
  await waitFor(() =>
    expect(state.connect).toHaveBeenCalledWith({
      workspaceId: "w1",
      provider: "codex",
      providerHandleId: "existing-1",
      taskSummary: "Review the editor",
    }),
  );
  expect(state.start).not.toHaveBeenCalled();
});

test("shows a safe recovery message without exposing raw RPC error text", async () => {
  state.connect.mockRejectedValueOnce(
    Object.assign(new Error("C:/private/account-token"), { code: "CLI_AGENT_SESSION_MISSING" }),
  );
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  await chooseAiSession(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Review" } });
  fireEvent.click(view.getByText("Connect and share work"));
  await waitFor(() =>
    expect(
      view.getByText("This session is no longer in the selected workspace. Refresh the list."),
    ).toBeTruthy(),
  );
  expect(view.container.textContent).not.toContain("account-token");
});

test("starts a saved direct CLI profile and opens only the newly created terminal", async () => {
  state.start.mockImplementation(async () => {
    state.entries = [
      {
        id: "new-link",
        origin: "amble-terminal",
        provider: "codex",
        terminalId: "new-terminal",
        workspaceId: "w1",
        projectId: "p1",
        taskSummary: "Investigate",
        status: "terminal-open",
        lastActivityAt: null,
      },
    ];
    return state.entries;
  });
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Investigate" } });
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() =>
    expect(state.start).toHaveBeenCalledWith(
      {
        workspaceId: "w1",
        profileId: "codex",
        taskSummary: "Investigate",
      },
      expect.any(String),
    ),
  );
  expect(state.push).toHaveBeenCalledWith(expect.stringContaining("terminal%3Anew-terminal"));
});

test("offers a saved project CLI profile without provider installation controls", async () => {
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  expect(view.queryByText("Project A · Main")).toBeNull();
  expect(view.getByText("Codex")).toBeTruthy();
  expect(view.getAllByText("Unity CLI")).toHaveLength(1);
  chooseProjectTool(view);
  expect(view.queryByText("Install or sign in to this provider")).toBeNull();
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Import assets" } });
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() =>
    expect(state.start).toHaveBeenCalledWith(
      {
        workspaceId: "w1",
        profileId: "unity",
        taskSummary: "Import assets",
      },
      expect.any(String),
    ),
  );
});

test("keeps the project tool search draft while visiting secondary connections", () => {
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  fireEvent.change(view.getByLabelText("Search project CLIs"), { target: { value: "unity" } });
  expect(view.getAllByText("Unity CLI")).toHaveLength(1);
  openOther(view);
  fireEvent.click(view.getByText("Connect existing agent"));
  fireEvent.click(within(view.getByTestId("cli-other-connections")).getByText("Project CLIs"));
  expect((view.getByLabelText("Search project CLIs") as HTMLInputElement).value).toBe("unity");
  expect(view.queryByText("Project A · Main")).toBeNull();
});

test("attaches an open project terminal without starting another process", async () => {
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  openOther(view);
  fireEvent.click(view.getByText("Attach open terminal"));
  chooseWorkspace(view);
  await waitFor(() => expect(view.getByRole("radio", { name: "Unity CLI" })).toBeTruthy());
  fireEvent.click(view.getByRole("radio", { name: "Unity CLI" }));
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Import assets" } });
  fireEvent.click(view.getByText("Attach and share work"));
  await waitFor(() =>
    expect(state.attach).toHaveBeenCalledWith({
      workspaceId: "w1",
      terminalId: "t-existing",
      taskSummary: "Import assets",
    }),
  );
  expect(state.start).not.toHaveBeenCalled();
});

test("shows provider and date while keeping long discovered titles short", async () => {
  const longPrompt = "Build a very long project workflow ".repeat(12);
  state.discover.mockResolvedValueOnce({
    sessions: [
      {
        provider: "codex",
        providerHandleId: "long",
        title: longPrompt,
        lastActivityAt: "2026-09-22T12:00:00.000Z",
        connected: false,
      },
    ],
    terminals: [],
    providerErrors: [],
  });
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  openOther(view);
  fireEvent.click(view.getByText("Connect existing agent"));
  chooseWorkspace(view);
  await waitFor(() => expect(view.getByText(/^codex · /u)).toBeTruthy());
  expect(view.container.textContent).not.toContain(longPrompt);
  expect(
    view.getByText(/Build a very long project workflow/u).textContent?.length,
  ).toBeLessThanOrEqual(65);
});

test("offers Amble-managed setup on a local host and keeps the launch draft after a missing binary", async () => {
  state.local = true;
  state.start.mockRejectedValueOnce(
    Object.assign(new Error("missing"), { code: "CLI_AGENT_BINARY_MISSING" }),
  );
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(view);
  expect(view.getByText("Install or sign in to this provider")).toBeTruthy();
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Investigate" } });
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() => expect(view.getByText("Setup codex")).toBeTruthy());
  expect((view.getByLabelText("Work summary") as HTMLInputElement).value).toBe("Investigate");
  fireEvent.click(view.getByText("Setup codex"));
  expect(view.queryByText("Setup codex")).toBeNull();
});

test("offers selected-host setup only when the remote host advertises provider installation", async () => {
  const capable = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(capable);
  expect(capable.getByText("Install or sign in to this provider")).toBeTruthy();
  capable.unmount();

  state.providerInstallFeature = false;
  state.start.mockRejectedValueOnce(
    Object.assign(new Error("private path"), { code: "CLI_AGENT_BINARY_MISSING" }),
  );
  const older = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(older);
  expect(older.queryByText("Install or sign in to this provider")).toBeNull();
  fireEvent.change(older.getByLabelText("Work summary"), { target: { value: "Investigate" } });
  fireEvent.click(older.getByText("Start and share work"));
  await waitFor(() =>
    expect(
      older.getByText(
        "This CLI is missing on the selected computer. Update Amble there to enable managed setup, then choose Start again.",
      ),
    ).toBeTruthy(),
  );
  expect(older.container.textContent).not.toContain("private path");
});

test("explains a known prelaunch profile failure without claiming a terminal may have started", async () => {
  state.start.mockRejectedValueOnce(
    Object.assign(new Error("C:/private/profile"), { code: "CLI_AGENT_PROFILE_MISSING" }),
  );
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Investigate" } });
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() =>
    expect(
      view.getByText("This terminal profile is no longer available. Choose another profile."),
    ).toBeTruthy(),
  );
  expect(view.container.textContent).not.toContain("C:/private/profile");
  expect(
    view.queryByText(
      "Launch result is uncertain. Check connected work and the workspace terminal before trying again.",
    ),
  ).toBeNull();
});

test("keeps an unknown launch result uncertain without exposing transport error text", async () => {
  state.start.mockRejectedValueOnce(new Error("C:/private/launch-log"));
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Investigate" } });
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() =>
    expect(
      view.getByText(
        "Launch result is uncertain. Check connected work and the workspace terminal before trying again.",
      ),
    ).toBeTruthy(),
  );
  expect(view.container.textContent).not.toContain("launch-log");
});

test("retries an uncertain launch with the same request ID", async () => {
  state.start.mockRejectedValueOnce(new Error("timeout"));
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Import assets" } });
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() =>
    expect(
      view.getByText(
        "Launch result is uncertain. Check connected work and the workspace terminal before trying again.",
      ),
    ).toBeTruthy(),
  );
  const firstRequestId = state.start.mock.calls[0]?.[1];
  await waitFor(() =>
    expect(
      (view.getByText("Start and share work").closest("button") as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() => expect(state.start).toHaveBeenCalledTimes(2));
  expect(state.start.mock.calls[1]?.[1]).toBe(firstRequestId);
});

test("ignores a delayed launch result after switching computers", async () => {
  let complete: (value: typeof state.entries) => void = () => undefined;
  state.start.mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Old host work" } });
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() => expect(state.start).toHaveBeenCalledTimes(1));
  view.rerender(<ConnectedCliAgentsSection serverId="other-host" />);
  complete([
    {
      id: "old-link",
      origin: "amble-terminal",
      provider: "codex",
      terminalId: "old-terminal",
      workspaceId: "w1",
      projectId: "p1",
      taskSummary: "Old host work",
      status: "terminal-open",
      lastActivityAt: null,
    },
  ]);
  await waitFor(() =>
    expect(view.getByText("Only people with Full Access can connect CLI work.")).toBeTruthy(),
  );
  expect(view.queryByText("Old host work")).toBeNull();
  expect(state.push).not.toHaveBeenCalled();
});

test("keeps a pending launch guarded while switching workspaces", async () => {
  let complete: (value: typeof state.entries) => void = () => undefined;
  state.start.mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  chooseNativeProfile(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "Investigate" } });
  fireEvent.click(view.getByText("Start and share work"));
  await waitFor(() => expect(state.start).toHaveBeenCalledTimes(1));
  fireEvent.click(view.getByText("Project B · Other"));
  fireEvent.click(view.getByText("Start and share work"));
  expect(state.start).toHaveBeenCalledTimes(1);
  complete([]);
  await waitFor(() =>
    expect(
      (view.getByText("Start and share work").closest("button") as HTMLButtonElement).disabled,
    ).toBe(false),
  );
});

test("denies controls when this host does not grant owner management", () => {
  state.owner = false;
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  expect(view.getByText("Only people with Full Access can connect CLI work.")).toBeTruthy();
  expect(view.queryByText("Unity CLI")).toBeNull();
  expect(state.discover).not.toHaveBeenCalled();
});

test("keeps the project CLI catalog reachable at desktop and compact widths", async () => {
  for (const width of [1180, 390]) {
    await page.viewport(width, 844);
    const view = render(<ConnectedCliAgentsSection serverId="host" />);
    await waitFor(() => expect(view.getByText("Unity CLI")).toBeTruthy());
    const row = view.getByText("Unity CLI").getBoundingClientRect();
    expect(row.left).toBeGreaterThanOrEqual(0);
    expect(row.right).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `.vitest-screenshots/connected-cli-agents-${width}.png` });
    view.unmount();
  }
});

test("keeps last-known work labelled offline without offering terminal control", async () => {
  state.entries = [
    {
      id: "link",
      origin: "amble-terminal",
      provider: "codex",
      terminalId: "terminal",
      workspaceId: "w1",
      projectId: "p1",
      taskSummary: "Investigate",
      status: "terminal-open",
      lastActivityAt: null,
    },
  ];
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  await waitFor(() => expect(view.getByText("Investigate")).toBeTruthy());
  state.online = false;
  view.rerender(<ConnectedCliAgentsSection serverId="host" />);
  expect(
    view.getByText("Computer offline. Showing last known work; status may have changed."),
  ).toBeTruthy();
  expect(view.queryByText("Open terminal")).toBeNull();
});

test("finds an unadded CLI, prefills its name and command, and keeps launch drafts", async () => {
  const add = vi.fn();
  const view = render(<ConnectedCliAgentsSection serverId="host" onAddProjectCli={add} />);
  chooseNativeProfile(view);
  fireEvent.change(view.getByLabelText("Work summary"), { target: { value: "My work" } });
  fireEvent.click(view.getByText("Find CLIs"));
  await waitFor(() => expect(view.getByText("Gemini CLI")).toBeTruthy());
  fireEvent.click(view.getByLabelText("Add Gemini CLI"));
  expect(add).toHaveBeenCalledWith({ name: "Gemini CLI", command: "gemini" });
  expect((view.getByLabelText("Work summary") as HTMLInputElement).value).toBe("My work");
  fireEvent.change(view.getByLabelText("Find another command or executable path"), {
    target: { value: "custom-tool" },
  });
  fireEvent.click(view.getByText("Find command"));
  await waitFor(() => expect(state.find).toHaveBeenLastCalledWith("custom-tool"));
  expect(state.start).not.toHaveBeenCalled();
});

test("manual add stays available on a host without executable discovery", () => {
  state.lookupFeature = false;
  const add = vi.fn();
  const view = render(<ConnectedCliAgentsSection serverId="host" onAddProjectCli={add} />);
  expect(view.queryByText("Find CLIs")).toBeNull();
  fireEvent.click(view.getByTestId("cli-add-project-profile"));
  expect(add).toHaveBeenCalledOnce();
  expect(state.find).not.toHaveBeenCalled();
});

test("ignores lookup results after switching computers and denies non-owner discovery", async () => {
  let finish: (value: Awaited<ReturnType<typeof state.find>>) => void = () => {};
  state.find.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  fireEvent.click(view.getByText("Find CLIs"));
  view.rerender(<ConnectedCliAgentsSection serverId="other-host" />);
  finish([{ name: "Old computer tool", command: "old", status: "found" }]);
  await waitFor(() =>
    expect(view.getByText("Only people with Full Access can connect CLI work.")).toBeTruthy(),
  );
  expect(view.queryByText("Old computer tool")).toBeNull();
  expect(state.find).toHaveBeenCalledOnce();
});

test("lookup errors stay redacted and exact missing commands are distinguishable", async () => {
  state.find.mockRejectedValueOnce(new Error("C:/private/key"));
  const view = render(<ConnectedCliAgentsSection serverId="host" />);
  fireEvent.click(view.getByText("Find CLIs"));
  await waitFor(() => expect(view.getByText(/CLI lookup failed/)).toBeTruthy());
  expect(view.container.textContent).not.toContain("private/key");
  state.find.mockResolvedValueOnce([{ name: "missing", command: "missing", status: "not-found" }]);
  fireEvent.change(view.getByLabelText("Find another command or executable path"), {
    target: { value: "missing" },
  });
  fireEvent.click(view.getByText("Find command"));
  await waitFor(() => expect(view.getByText(/Not found.*missing/)).toBeTruthy());
});

test("Add CLI sheet saves a named prefix and keeps edited values after a failure", async () => {
  const save = vi.fn(async (_draft: CliToolDraft) => {});
  save.mockRejectedValueOnce(new Error("private/account"));
  function Harness() {
    const [draft, setDraft] = useState<CliToolDraft | null>(null);
    const open = useCallback(() => setDraft({ name: "", command: "" }), []);
    const close = useCallback(() => setDraft(null), []);
    return (
      <>
        <ConnectedCliAgentsSection serverId="host" onAddProjectCli={open} />
        {draft ? <CliToolFormSheet initial={draft} onSave={save} onClose={close} /> : null}
      </>
    );
  }
  const view = render(<Harness />);
  fireEvent.click(view.getByText("Add CLI"));
  // A compact sheet mounts its body after the press that opens it.
  const form = within(await view.findByTestId("cli-tool-form-fields"));
  fireEvent.change(await form.findByLabelText("Name"), { target: { value: "My Codex" } });
  fireEvent.change(form.getByLabelText("Command prefix or executable path"), {
    target: { value: "codex" },
  });
  fireEvent.click(form.getByText("Save CLI"));
  await waitFor(() => expect(form.getByText(/This CLI could not be saved/)).toBeTruthy());
  expect((form.getByLabelText("Name") as HTMLInputElement).value).toBe("My Codex");
  expect(view.container.textContent).not.toContain("private/account");
  fireEvent.click(form.getByText("Save CLI"));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save).toHaveBeenLastCalledWith({ name: "My Codex", command: "codex" });
  await waitFor(() => expect(view.queryByTestId("cli-tool-form")).toBeNull());
});

test("hideToolActions removes the duplicate Find CLIs and Add CLI buttons but keeps search", () => {
  const view = render(
    <ConnectedCliAgentsSection serverId="host" onAddProjectCli={vi.fn()} hideToolActions />,
  );
  expect(view.queryByText("Find CLIs")).toBeNull();
  expect(view.queryByTestId("cli-add-project-profile")).toBeNull();
  expect(view.getByLabelText("Search project CLIs")).toBeTruthy();
});
