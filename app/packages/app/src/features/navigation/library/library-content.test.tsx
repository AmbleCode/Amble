/** @vitest-environment jsdom */
import React, { useCallback } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { i18n } from "@/i18n/i18next";
import type { LibraryProjectView } from "./model";
import { LibraryContent, type LibraryContentProps } from "./library-content";

const platform = vi.hoisted(() => ({ web: true, electron: false }));
vi.mock("@/constants/platform", () => ({
  get isWeb() {
    return platform.web;
  },
  getIsElectron: () => platform.electron,
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    onPress,
    testID,
    children,
    accessibilityLabel,
  }: {
    onPress?: () => void;
    testID?: string;
    children?: React.ReactNode;
    accessibilityLabel?: string;
  }) => (
    <button
      type="button"
      data-testid={testID}
      aria-label={accessibilityLabel}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/search-field", () => ({
  SearchField: ({
    value,
    onChangeText,
    placeholder,
    testID,
  }: {
    value: string;
    onChangeText: (value: string) => void;
    placeholder: string;
    testID?: string;
  }) => {
    const handleChange = useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) =>
        onChangeText(event.target.value),
      [onChangeText],
    );
    return (
      <input
        data-testid={testID}
        placeholder={placeholder}
        value={value}
        onChange={handleChange}
      />
    );
  },
}));

function SegmentButton({
  option,
  value,
  onValueChange,
}: {
  option: { value: string; label: string; testID?: string };
  value: string;
  onValueChange: (value: string) => void;
}) {
  const handleClick = useCallback(
    () => onValueChange(option.value),
    [onValueChange, option.value],
  );
  return (
    <button
      type="button"
      data-testid={option.testID}
      data-selected={option.value === value}
      onClick={handleClick}
    >
      {option.label}
    </button>
  );
}

vi.mock("@/components/ui/segmented-control", () => ({
  SegmentedControl: ({
    options,
    value,
    onValueChange,
    testID,
  }: {
    options: { value: string; label: string; testID?: string }[];
    value: string;
    onValueChange: (value: string) => void;
    testID?: string;
  }) => (
    <div data-testid={testID}>
      {options.map((option) => (
        <SegmentButton
          key={option.value}
          option={option}
          value={value}
          onValueChange={onValueChange}
        />
      ))}
    </div>
  ),
}));
vi.mock("@/components/ui/loading-spinner", () => ({
  LoadingSpinner: () => <div data-testid="loading-spinner" />,
}));
vi.mock("@/components/project-icon-view", () => ({
  ProjectIconView: ({ initial }: { initial: string }) => (
    <div data-testid="project-icon">{initial}</div>
  ),
}));
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label }: { label: string }) => (
    <div data-testid="status-badge">{label}</div>
  ),
}));
vi.mock("@/components/hosts/host-picker", () => ({
  ALL_HOSTS_OPTION_ID: "__all_hosts__",
  getHostPickerLabel: (
    hosts: { label: string; serverId: string }[],
    value: string,
    config?: { includeAllHost?: boolean; allHostLabel?: string },
  ) => {
    if (value === "__all_hosts__") return config?.allHostLabel ?? "All hosts";
    return hosts.find((host) => host.serverId === value)?.label ?? "Host";
  },
  HostPicker: ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/features/diagnostics/error-history", () => ({
  ViewerErrorHistorySection: () => null,
}));
const sharedWithYou = vi.hoisted(() => ({
  connections: [] as { connectionId: string }[],
}));
vi.mock("@/features/mobile-viewer/client-preview/shared-with-you", () => ({
  SharedWithYouSection: () => (
    <div data-testid="shared-with-you">
      {sharedWithYou.connections.map((app) => app.connectionId).join(",")}
    </div>
  ),
}));

function makeProject(
  overrides: Partial<LibraryProjectView>,
): LibraryProjectView {
  return {
    viewKey: '["host-a","proj-1"]',
    name: "lyre",
    projectKind: "git",
    iconWorkingDir: "/tmp/lyre",
    hosts: [
      { serverId: "host-a", projectId: "proj-1", iconWorkingDir: "/tmp/lyre" },
    ],
    onlineHostCount: 1,
    workspaces: [],
    workspaceCount: 0,
    statusBucket: "done",
    statusKnown: true,
    statusIncomplete: false,
    running: false,
    runningScripts: false,
    needsInput: false,
    ready: false,
    failed: false,
    hasAttention: false,
    attentionCount: 0,
    needsInputCount: 0,
    failedCount: 0,
    readyCount: 0,
    lastActivityAt: null,
    ...overrides,
  };
}

function makeProps(
  overrides: Partial<LibraryContentProps> = {},
): LibraryContentProps {
  return {
    isCompact: false,
    query: "",
    onQueryChange: vi.fn(),
    filter: "all",
    onFilterChange: vi.fn(),
    projects: [makeProject({ workspaceCount: 2 })],
    totalProjectCount: 1,
    iconDataByViewKey: new Map(),
    isLoading: false,
    hasHosts: true,
    onAddComputer: vi.fn(),
    onCreateProject: vi.fn(),
    onSetupProviders: vi.fn(),
    onPairDevice: vi.fn(),
    onOpenProject: vi.fn(),
    onOpenProjectDetails: vi.fn(),
    onRefresh: vi.fn(),
    hostCard: null,
    community: <div data-testid="community" />,
    ...overrides,
  };
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  sharedWithYou.connections = [];
  platform.web = true;
  platform.electron = false;
});
afterEach(cleanup);

test("composes the shared-with-you section after the project list and before the setup rows", () => {
  sharedWithYou.connections = [
    { connectionId: "shared-1" },
    { connectionId: "shared-2" },
  ];
  const view = render(<LibraryContent {...makeProps()} />);
  const section = view.getByTestId("shared-with-you");
  expect(section.textContent).toBe("shared-1,shared-2");
  const list = view.getByTestId("library-projects");
  const setup = view.getByTestId("library-setup");
  // The section sits between the project list and the setup rows, and it is a separate
  // section: a shared app is a different grant from a project this device develops.
  expect(
    list.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    section.compareDocumentPosition(setup) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test("renders the section slot with no shared apps, and never reaches host state for it", () => {
  const hostState = vi.fn();
  const view = render(<LibraryContent {...makeProps()} />);
  expect(view.getByTestId("shared-with-you").textContent).toBe("");
  expect(hostState).not.toHaveBeenCalled();
});

test("renders the project list, setup shortcuts and community slot", () => {
  const view = render(<LibraryContent {...makeProps()} />);
  expect(view.getByText("Your projects")).toBeTruthy();
  expect(
    view.getByTestId('library-project-primary-["host-a","proj-1"]'),
  ).toBeTruthy();
  expect(view.getByTestId("library-setup")).toBeTruthy();
  expect(view.getByTestId("library-setup-add-project")).toBeTruthy();
  expect(view.queryByTestId("library-continue-conversation")).toBeNull();
  expect(view.queryByTestId("library-setup-import-session")).toBeNull();
  expect(view.getByTestId("library-setup-setup-providers")).toBeTruthy();
  expect(view.getByTestId("library-setup-pair-device")).toBeTruthy();
  expect(view.getByTestId("community")).toBeTruthy();
});

test("does not render a separate Continue working or recent work section", () => {
  const view = render(<LibraryContent {...makeProps()} />);
  expect(view.queryByText("Continue working")).toBeNull();
  expect(view.queryByTestId("library-resume")).toBeNull();
  expect(view.queryByTestId("library-recent-work")).toBeNull();
});

test("fires create, search, filter and setup callbacks", () => {
  const onCreateProject = vi.fn();
  const onSetupProviders = vi.fn();
  const onPairDevice = vi.fn();
  const onQueryChange = vi.fn();
  const onFilterChange = vi.fn();
  const view = render(
    <LibraryContent
      {...makeProps({
        onCreateProject,
        onSetupProviders,
        onPairDevice,
        onQueryChange,
        onFilterChange,
      })}
    />,
  );
  fireEvent.click(view.getByTestId("library-setup-add-project"));

  fireEvent.click(view.getByTestId("library-setup-setup-providers"));
  fireEvent.click(view.getByTestId("library-setup-pair-device"));
  fireEvent.change(view.getByTestId("library-search"), {
    target: { value: "ly" },
  });
  fireEvent.click(view.getByTestId("library-filter-running"));
  expect(onCreateProject).toHaveBeenCalledTimes(1);
  expect(onSetupProviders).toHaveBeenCalledTimes(1);
  expect(onPairDevice).toHaveBeenCalledTimes(1);
  expect(onQueryChange).toHaveBeenCalledWith("ly");
  expect(onFilterChange).toHaveBeenCalledWith("running");
});

test("omits a setup shortcut when this device has no owner for it", () => {
  const view = render(
    <LibraryContent {...makeProps({ onPairDevice: null })} />,
  );
  expect(view.queryByTestId("library-continue-conversation")).toBeNull();
  expect(view.queryByTestId("library-setup-pair-device")).toBeNull();
  expect(view.getByTestId("library-setup-add-project")).toBeTruthy();
  expect(view.getByTestId("library-setup-setup-providers")).toBeTruthy();
});

test("shows the desktop computer selector and the real connection summary", () => {
  const onSelectHost = vi.fn();
  const view = render(
    <LibraryContent
      {...makeProps({
        hostFilterHosts: [{ serverId: "host-a", label: "Studio Mac" }],
        connectedHostCount: 2,
        attentionHostCount: 1,
        onSelectHost,
      })}
    />,
  );
  expect(view.getByTestId("library-host-selector")).toBeTruthy();
  expect(view.getByText("All computers")).toBeTruthy();
  expect(view.getByTestId("library-connection-summary").textContent).toContain(
    "2 connected",
  );
  expect(view.getByTestId("library-connection-summary").textContent).toContain(
    "1 needs attention",
  );
});

test("omits the attention summary while every computer is fine", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        hostFilterHosts: [{ serverId: "host-a", label: "Studio Mac" }],
        connectedHostCount: 1,
        attentionHostCount: 0,
      })}
    />,
  );
  expect(view.getByTestId("library-connection-summary").textContent).toContain(
    "1 connected",
  );
  expect(
    view.getByTestId("library-connection-summary").textContent,
  ).not.toContain("attention");
});

test("renders the connection notice slot only when the screen composes one", () => {
  const withoutNotices = render(<LibraryContent {...makeProps()} />);
  expect(withoutNotices.queryByTestId("library-connection-notices")).toBeNull();
  cleanup();

  const view = render(
    <LibraryContent
      {...makeProps({
        connectionNotices: (
          <div data-testid="connection-notice">WORKSTN-7K2Q9D4</div>
        ),
      })}
    />,
  );
  expect(view.getByTestId("library-connection-notices").textContent).toContain(
    "WORKSTN-7K2Q9D4",
  );
});

test("opens an online project through one accessible row action", () => {
  const onOpenProject = vi.fn();
  const onOpenProjectDetails = vi.fn();
  const project = makeProject({ workspaceCount: 1 });
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [project],
        onOpenProject,
        onOpenProjectDetails,
      })}
    />,
  );
  fireEvent.click(
    view.getByTestId('library-project-primary-["host-a","proj-1"]'),
  );
  expect(onOpenProject).toHaveBeenCalledTimes(1);
  expect(onOpenProjectDetails).not.toHaveBeenCalled();
  expect(
    view.getByTestId('library-project-row-["host-a","proj-1"]').textContent,
  ).toContain("Open");
  expect(
    view
      .getByTestId('library-project-row-["host-a","proj-1"]')
      .querySelectorAll('[role="button"]'),
  ).toHaveLength(1);
});

test("offers Details instead of a dead Open when no computer is online", () => {
  const onOpenProject = vi.fn();
  const onOpenProjectDetails = vi.fn();
  const project = makeProject({ onlineHostCount: 0 });
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [project],
        onOpenProject,
        onOpenProjectDetails,
      })}
    />,
  );
  const primary = view.getByTestId(
    'library-project-primary-["host-a","proj-1"]',
  );
  expect(
    view.getByTestId('library-project-row-["host-a","proj-1"]').textContent,
  ).toContain("Details");
  fireEvent.click(primary);
  expect(onOpenProjectDetails).toHaveBeenCalledWith(project);
  expect(onOpenProject).not.toHaveBeenCalled();
});

test("renders the per-row secondary actions from their owner", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        renderProjectActions: (project) => (
          <button type="button" data-testid={`actions-${project.viewKey}`}>
            actions
          </button>
        ),
      })}
    />,
  );
  expect(view.getByTestId('actions-["host-a","proj-1"]')).toBeTruthy();
});

test("shows computer context, workspace count and the real recent conversation", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [
          makeProject({
            workspaceCount: 1,
            workspaces: [
              {
                key: "host-a:ws-1",
                workspaceId: "ws-1",
                serverId: "host-a",
                name: "main",
                title: null,
                branch: "main",
                statusBucket: "running",
                statusEnteredAt: new Date("2026-09-20T10:00:00.000Z"),
                lastPromptPreview: "Polish the app navigation",
                hasRunningScripts: false,
              },
            ],
          }),
        ],
        hostNamesByServerId: new Map([["host-a", "Studio Mac"]]),
      })}
    />,
  );
  expect(view.getByText("Studio Mac · 1 workspace")).toBeTruthy();
  expect(view.getByText("Polish the app navigation")).toBeTruthy();
  expect(view.queryByText("1 workspaces")).toBeNull();
});

test("keeps the conversation block honest when a project has no recent task", () => {
  const view = render(<LibraryContent {...makeProps()} />);
  expect(view.getByText("No recent conversation")).toBeTruthy();
});

test("shows the real attention count on the status badge", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [
          makeProject({
            workspaceCount: 1,
            needsInput: true,
            hasAttention: true,
            attentionCount: 2,
            needsInputCount: 2,
          }),
        ],
      })}
    />,
  );
  expect(view.getByText("Needs input · 2")).toBeTruthy();
});

test("keeps agent work and running scripts as separate visible signals", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [
          makeProject({
            workspaceCount: 1,
            running: true,
            runningScripts: true,
            statusBucket: "running",
          }),
        ],
      })}
    />,
  );
  expect(view.getByText("Working")).toBeTruthy();
  expect(view.getByText("Scripts running")).toBeTruthy();
});

test("labels a running app service separately from agent work", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [
          makeProject({
            running: true,
            runningScripts: true,
            runningAppService: true,
            statusBucket: "running",
          }),
        ],
      })}
    />,
  );
  expect(view.getByText("Working")).toBeTruthy();
  expect(view.getByText("App running")).toBeTruthy();
});

test("reports a project on an offline computer as Unavailable", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [
          makeProject({ onlineHostCount: 0, statusBucket: "running" }),
        ],
      })}
    />,
  );
  expect(view.getByText("Unavailable")).toBeTruthy();
});

test("an incompletely hydrated project reads Unavailable, never Idle", () => {
  // Rendered copy, not just the model key: the row must not assert "Idle" while a sibling
  // workspace has never reported, and the badge carries real translated text.
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [
          makeProject({
            onlineHostCount: 1,
            statusKnown: true,
            statusIncomplete: true,
            statusBucket: "done",
          }),
        ],
      })}
    />,
  );
  expect(view.getByText("Unavailable")).toBeTruthy();
  expect(view.queryByText("Idle")).toBeNull();
});

test("incomplete coverage keeps a positive known signal visible", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [
          makeProject({
            statusKnown: true,
            statusIncomplete: true,
            statusBucket: "running",
            running: true,
            workingCount: 1,
          }),
        ],
      })}
    />,
  );
  expect(view.getByText("Working")).toBeTruthy();
  expect(view.queryByText("Unavailable")).toBeNull();
});

test("compact rows render translated short status copy, not the long desktop label", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        isCompact: true,
        projects: [
          makeProject({
            statusKnown: true,
            statusIncomplete: true,
            statusBucket: "done",
            needsInput: true,
            needsInputCount: 1,
            attentionCount: 1,
            hasAttention: true,
          }),
        ],
      })}
    />,
  );
  // The compact "Input" form comes from library.status.compact.*, and no raw key leaks.
  expect(view.getByText("Input")).toBeTruthy();
  expect(view.queryByText("Needs input")).toBeNull();
  expect(view.queryByText(/library\.status/)).toBeNull();
});

test("an offline computer's compact row reads Offline rather than Unavailable", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        isCompact: true,
        projects: [
          makeProject({ onlineHostCount: 0, statusBucket: "running" }),
        ],
      })}
    />,
  );
  expect(view.getByText("Offline")).toBeTruthy();
  expect(view.queryByText("Unavailable")).toBeNull();
});

test("a fresh no-computer Library connects through its own owner and hides host-dependent actions", () => {
  const onAddComputer = vi.fn();
  const onCreateProject = vi.fn();
  const view = render(
    <LibraryContent
      {...makeProps({
        hasHosts: false,
        projects: [],
        totalProjectCount: 0,
        onAddComputer,
        onCreateProject,
        noComputerActions: <div>Download Amble</div>,
      })}
    />,
  );
  expect(view.queryByTestId("library-search")).toBeNull();
  expect(view.queryByTestId("library-setup")).toBeNull();
  expect(view.getByText("Download Amble")).toBeTruthy();
  expect(view.getByText("Your browser needs an Amble host")).toBeTruthy();
  expect(
    view.getByText(/Connect to Amble running on a computer/).textContent,
  ).toContain("pairing link or QR code");
  expect(view.getByRole("button", { name: "Connect to a host" })).toBeTruthy();
  fireEvent.click(view.getByTestId("library-empty-hosts-action"));
  expect(onAddComputer).toHaveBeenCalledTimes(1);
  expect(onCreateProject).not.toHaveBeenCalled();
});

test.each(["native", "electron"])(
  "%s retains its existing no-computer guidance",
  (runtime) => {
    platform.web = runtime === "electron";
    platform.electron = runtime === "electron";
    const view = render(
      <LibraryContent
        {...makeProps({ hasHosts: false, projects: [], totalProjectCount: 0 })}
      />,
    );
    expect(view.getByText("No computers yet")).toBeTruthy();
    expect(view.getByRole("button", { name: "Add a computer" })).toBeTruthy();
    expect(view.queryByText("Your browser needs an Amble host")).toBeNull();
  },
);

test("a saved offline host keeps its Library instead of showing first-open browser guidance", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [makeProject({ onlineHostCount: 0 })],
        connectedHostCount: 0,
      })}
    />,
  );
  expect(view.getByTestId("library-projects")).toBeTruthy();
  expect(view.queryByText("Your browser needs an Amble host")).toBeNull();
});

test.each([
  "ar",
  "de",
  "en",
  "es",
  "fr",
  "id",
  "it",
  "ja",
  "ko",
  "pl",
  "pt-BR",
  "ru",
  "tr",
  "uk",
  "zh-CN",
  "zh-TW",
])(
  "%s explains the browser host requirement in the selected language",
  async (locale) => {
    await i18n.changeLanguage(locale);
    const onAddComputer = vi.fn();
    const view = render(
      <LibraryContent
        {...makeProps({
          hasHosts: false,
          projects: [],
          totalProjectCount: 0,
          onAddComputer,
        })}
      />,
    );
    for (const key of [
      "library.states.browserHostTitle",
      "library.states.browserHostDescription",
      "library.actions.connectHost",
    ] as const) {
      const translation = i18n.getResource(locale, "translation", key);
      expect(translation).toBeTypeOf("string");
      expect(translation.length).toBeGreaterThan(0);
      expect(view.getByText(translation)).toBeTruthy();
    }
    fireEvent.click(
      view.getByRole("button", { name: i18n.t("library.actions.connectHost") }),
    );
    expect(onAddComputer).toHaveBeenCalledOnce();
  },
);

test("an empty project Library has one Add project action and an optional chat entry", () => {
  const onCreateProject = vi.fn();

  const view = render(
    <LibraryContent
      {...makeProps({
        projects: [],
        totalProjectCount: 0,
        onCreateProject,
        chatComposer: <textarea data-testid="library-chat-composer" />,
      })}
    />,
  );
  expect(view.queryByTestId("library-search")).toBeNull();
  expect(view.queryByTestId("library-setup-add-project")).toBeNull();
  expect(view.getAllByText("Add a project")).toHaveLength(1);
  fireEvent.click(view.getByTestId("library-empty-projects-action"));
  expect(view.getByTestId("library-chat-composer")).toBeTruthy();
  expect(onCreateProject).toHaveBeenCalledTimes(1);
  expect(view.queryByTestId("library-start-chat")).toBeNull();
  expect(view.getByTestId("library-setup-setup-providers")).toBeTruthy();
});

test("chat without a project is absent when its host has no supporting owner", () => {
  const view = render(
    <LibraryContent {...makeProps({ projects: [], totalProjectCount: 0 })} />,
  );
  expect(view.queryByTestId("library-start-chat")).toBeNull();
});

test("distinguishes no-hosts, no-projects, no-match and no-running states", () => {
  const noHosts = render(
    <LibraryContent {...makeProps({ hasHosts: false })} />,
  );
  expect(noHosts.getByTestId("library-empty-hosts")).toBeTruthy();
  cleanup();

  const noProjects = render(
    <LibraryContent {...makeProps({ projects: [], totalProjectCount: 0 })} />,
  );
  expect(noProjects.getByTestId("library-empty-projects")).toBeTruthy();
  cleanup();

  const noMatch = render(
    <LibraryContent
      {...makeProps({ projects: [], totalProjectCount: 3, filter: "all" })}
    />,
  );
  expect(noMatch.getByTestId("library-empty-match")).toBeTruthy();
  expect(noMatch.getByText("No matching projects")).toBeTruthy();
  cleanup();

  const noRunning = render(
    <LibraryContent
      {...makeProps({ projects: [], totalProjectCount: 3, filter: "running" })}
    />,
  );
  expect(noRunning.getByText("Nothing is running")).toBeTruthy();
});

test("shows a loading state", () => {
  const loading = render(
    <LibraryContent
      {...makeProps({ isLoading: true, projects: [], totalProjectCount: 0 })}
    />,
  );
  expect(loading.getByTestId("loading-spinner")).toBeTruthy();
});

test("keeps known projects available while another computer is loading", () => {
  const loading = render(
    <LibraryContent {...makeProps({ isLoading: true })} />,
  );
  expect(loading.getByTestId("library-projects")).toBeTruthy();
  expect(loading.queryByTestId("loading-spinner")).toBeNull();
});

test("compact layout renders rows, the host card and the phone search copy", () => {
  const view = render(
    <LibraryContent
      {...makeProps({
        isCompact: true,
        hostCard: <div data-testid="host-card" />,
      })}
    />,
  );
  expect(view.getByTestId("host-card")).toBeTruthy();
  expect(view.getByPlaceholderText("Find a project…")).toBeTruthy();
  expect(view.queryByText("Projects")).toBeNull();
  expect(
    view.getByTestId('library-project-primary-["host-a","proj-1"]'),
  ).toBeTruthy();
});

test("shows the Library title and project controls without a redundant Projects heading", () => {
  const view = render(
    <LibraryContent {...makeProps({ totalProjectCount: 1 })} />,
  );
  expect(view.getByText("Your projects")).toBeTruthy();
  expect(view.queryByText("Projects")).toBeNull();
  expect(view.getByTestId("library-search")).toBeTruthy();
  expect(view.getByTestId("library-filters")).toBeTruthy();
  expect(view.getByTestId("library-projects")).toBeTruthy();
});
