/** @vitest-environment jsdom */
import React from "react";
import { i18n } from "@/i18n/i18next";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { StorePublishButton, StorePublishSheet } from "./index";

// Components read copy through the real i18n instance.
void i18n;

const closeConnectedPublish = () => undefined;

const state = vi.hoisted(() => ({
  client: {
    inspectStoreRelease: vi.fn(),
    runStoreRelease: vi.fn(),
    installStoreTool: vi.fn(),
    saveStoreCredential: vi.fn(),
    saveStoreAppIdentity: vi.fn(),
    grantStoreProjectCodeConsent: vi.fn(),
  },
  open: vi.fn(),
  hosts: [] as { serverId: string; label: string }[],
  permissions: ["publish.manage"] as string[],
  features: {
    storePublish: true,
    publishAllowed: true,
    appActionPolicy: undefined as boolean | undefined,
    storePublishStaticInspection: true,
    storePublishWeb: false,
    deploymentTarget: false,
  },
}));

const mockTheme = vi.hoisted(() => ({
  colors: {
    foreground: "#111111",
    foregroundMuted: "#666666",
    accent: "#2563eb",
    accentForeground: "#ffffff",
    accentTint: "rgba(37, 99, 235, 0.08)",
    destructive: "#dc2626",
    statusSuccess: "#15803d",
    statusWarning: "#d97706",
    statusDanger: "#b91c1c",
    surface0: "#ffffff",
    surface1: "#fafafa",
    surface2: "#f4f4f5",
    surface3: "#e4e4e7",
    border: "#e4e4e7",
    borderAccent: "#a1a1aa",
    palette: {
      blue: { 300: "#93c5fd" },
      amber: { 500: "#f59e0b" },
      zinc: { 600: "#52525b" },
    },
  },
  iconSize: { xs: 12, sm: 14, md: 16, lg: 20 },
}));

function MockEditingTextInput({
  onChangeText,
  testID,
  initialValue,
  placeholder,
}: {
  onChangeText?: (text: string) => void;
  testID?: string;
  initialValue?: string;
  placeholder?: string;
}) {
  const handleChange = React.useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => onChangeText?.(event.currentTarget.value),
    [onChangeText],
  );
  return (
    <textarea
      data-testid={testID}
      defaultValue={initialValue}
      placeholder={placeholder}
      onChange={handleChange}
    />
  );
}

vi.mock("../setup-assistant", () => ({ SetupAssistantRow: () => null }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => state.client,
  useHosts: () => state.hosts,
}));
vi.mock("./saved-source", () => ({
  loadSavedPublishSource: () => Promise.resolve(null),
  savePublishSource: () => Promise.resolve(),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (store: unknown) => unknown) =>
    selector({
      sessions: {
        s1: { serverInfo: { features: state.features, permissions: state.permissions } },
      },
    }),
}));
vi.mock("@/components/ui/combobox", () => ({
  Combobox: (props: {
    open?: boolean;
    options: { id: string; label: string }[];
    value: string;
    onSelect: (id: string) => void;
    renderOption: (input: {
      option: { id: string; label: string };
      selected: boolean;
      active: boolean;
      onPress: () => void;
    }) => unknown;
  }) =>
    props.open
      ? props.options.map((option) =>
          props.renderOption({
            option,
            selected: option.id === props.value,
            active: false,
            onPress: () => props.onSelect(option.id),
          }),
        )
      : null,
  ComboboxItem: (props: { testID?: string; label: string; onPress: () => void }) => (
    <button type="button" data-testid={props.testID} onClick={props.onPress}>
      {props.label}
    </button>
  ),
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: (Component: unknown) => Component,
  useUnistyles: () => ({ theme: mockTheme, rt: { breakpoint: "md" } }),
}));
vi.mock("lucide-react-native", () => {
  const StubIcon = () => null;
  return {
    AlertTriangle: StubIcon,
    ArrowLeft: StubIcon,
    ArrowRight: StubIcon,
    ArrowUpRight: StubIcon,
    Check: StubIcon,
    CheckCircle2: StubIcon,
    ChevronDown: StubIcon,
    ChevronRight: StubIcon,
    CircleAlert: StubIcon,
    CircleCheck: StubIcon,
    CircleHelp: StubIcon,
    CircleX: StubIcon,
    ClipboardCheck: StubIcon,
    ExternalLink: StubIcon,
    FolderTree: StubIcon,
    GitBranch: StubIcon,
    Image: StubIcon,
    Info: StubIcon,
    Rocket: StubIcon,
    Send: StubIcon,
    ShieldCheck: StubIcon,
    Tag: StubIcon,
    Upload: StubIcon,
    XCircle: StubIcon,
  };
});
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    onSelect,
    testID,
  }: {
    children: React.ReactNode;
    onSelect?: () => void;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onSelect}>
      {children}
    </button>
  ),
  DropdownMenuTrigger: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <button type="button" data-testid={testID}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => children,
  TooltipTrigger: ({
    children,
    onPress,
    testID,
    disabled,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    testID?: string;
    disabled?: boolean;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
  TooltipContent: () => null,
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: state.open }));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    children,
    visible,
    onClose,
    header,
    footer,
  }: {
    children: React.ReactNode;
    visible: boolean;
    onClose: () => void;
    header?: { title?: React.ReactNode; subtitle?: React.ReactNode };
    footer?: React.ReactNode;
  }) =>
    visible ? (
      <div>
        <div data-testid="mock-sheet-title">{header?.title}</div>
        <div data-testid="mock-sheet-subtitle">{header?.subtitle}</div>
        <button type="button" data-testid="mock-close-sheet" onClick={onClose}>
          Close sheet
        </button>
        {children}
        {footer}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/scroll-view", () => ({
  ScrollView: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: MockEditingTextInput,
}));
vi.mock("./store-publish-graphic", () => ({
  StorePublishGraphic: () => null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    testID,
  }: {
    children: React.ReactNode;
    onPress: () => void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));

const readyPrerequisites = [
  {
    id: "app-identity",
    label: "App identity",
    status: "satisfied",
    detail: "This project publishes as net.example.app.",
    fix: null,
    docUrl: null,
    install: null,
  },
];

const readyPlan = {
  platform: "android",
  status: "ready",
  reason: null,
  nextStep: null,
  confirmLabel: "Make release",
  steps: [
    { id: "build", title: "Build a signed Android release", detail: "Compiles the App Bundle." },
  ],
  source: {
    githubConnected: true,
    branch: "main",
    dirty: false,
    unpushed: 0,
    branches: ["main", "release/2.0"],
  },
  prerequisites: readyPrerequisites,
  requestId: "r1",
};

const blockedPlan = {
  ...readyPlan,
  status: "manual",
  reason: "The store upload tool, fastlane, is not installed on this computer.",
  nextStep: "Install fastlane once (free, open source), then try again.",
  confirmLabel: null,
  steps: [],
  prerequisites: [
    {
      id: "fastlane",
      label: "fastlane",
      status: "missing",
      detail: "The upload tool, fastlane, is not installed on this computer.",
      fix: "Install fastlane once (free, open source), then check again. Run: gem install fastlane",
      docUrl: "https://docs.fastlane.tools/#installing-fastlane",
      install: {
        recipeId: "fastlane-gem",
        label: "Install fastlane with RubyGems",
        command: "gem install fastlane",
      },
    },
  ],
};

beforeEach(() => {
  state.permissions = ["publish.manage"];
  state.features.publishAllowed = true;
  state.features.appActionPolicy = undefined;
  state.hosts = [];
  state.features.storePublish = true;
  state.features.storePublishWeb = false;
  state.features.deploymentTarget = false;
  vi.stubGlobal("React", React);
  state.client.inspectStoreRelease.mockReset().mockResolvedValue(readyPlan);
  state.client.runStoreRelease.mockReset().mockResolvedValue({
    platform: "android",
    status: "completed",
    message: "Release uploaded. Check the store for processing.",
    requestId: "r2",
  });
  state.client.installStoreTool.mockReset().mockResolvedValue({
    recipeId: "fastlane-gem",
    status: "completed",
    message: "Tool installed. Check again to continue.",
    requestId: "r3",
  });
  state.client.saveStoreCredential.mockReset().mockResolvedValue({
    platform: "android",
    status: "saved",
    message: "Saved to .amble/store/play-service-account.json on this computer.",
    requestId: "r4",
  });
  state.client.saveStoreAppIdentity.mockReset().mockResolvedValue({
    platform: "android",
    status: "saved",
    message: "Saved com.example.demo as expo.android.package in app.json.",
    requestId: "r5",
  });
  state.open.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

let project = 0;
function open() {
  project += 1;
  const cwd = "/proj-" + project;
  const view = render(<StorePublishButton serverId="s1" cwd={cwd} />);
  fireEvent.click(view.getByTestId("store-publish-button"));
  return { ...view, cwd };
}

async function enterPublishStep(view: ReturnType<typeof open>) {
  await waitFor(() => {
    const next = view.queryByTestId("store-publish-review");
    if (next) fireEvent.click(next);
    expect(view.getByTestId("store-publish-confirm")).toBeTruthy();
  });
}

test("publishing needs the explicit grant as well as host support", () => {
  state.permissions = ["workspace.write", "daemon.read"];
  const view = render(<StorePublishButton serverId="s1" cwd="/denied" />);
  expect(view.queryByTestId("store-publish-button")).toBeNull();
  state.permissions = ["publish.manage"];
  state.features.publishAllowed = false;
  view.rerender(<StorePublishButton serverId="s1" cwd="/denied" />);
  expect(view.queryByTestId("store-publish-button")).toBeNull();
  expect(state.client.inspectStoreRelease).not.toHaveBeenCalled();
});

test.each(["missing grant", "disabled policy"])(
  "a directly mounted Publish sheet renders nothing with %s",
  (denial) => {
    if (denial === "missing grant") state.permissions = ["workspace.write"];
    else state.features.publishAllowed = false;
    const view = render(<StorePublishSheet serverId="s1" cwd="/denied-sheet" onClose={vi.fn()} />);
    expect(view.container.childElementCount).toBe(0);
    expect(state.client.inspectStoreRelease).not.toHaveBeenCalled();
    expect(state.client.runStoreRelease).not.toHaveBeenCalled();
  },
);

test("withdrawal of publishing authority removes the open sheet and its entry", async () => {
  const view = open();
  await waitFor(() => expect(view.queryByTestId("mock-sheet-title")).not.toBeNull());
  state.permissions = ["workspace.write"];
  view.rerender(<StorePublishButton serverId="s1" cwd={view.cwd} />);
  expect(view.queryByTestId("store-publish-button")).toBeNull();
  expect(view.queryByTestId("mock-sheet-title")).toBeNull();
  expect(state.client.runStoreRelease).not.toHaveBeenCalled();
});

test("previous-host owners keep publishing through daemon.manage; current hosts require explicit action authority", () => {
  state.permissions = ["daemon.manage"];
  const view = render(<StorePublishButton serverId="s1" cwd="/legacy-owner" />);
  expect(view.queryByTestId("store-publish-button")).not.toBeNull();
  state.features.appActionPolicy = true;
  view.rerender(<StorePublishButton serverId="s1" cwd="/legacy-owner" />);
  expect(view.queryByTestId("store-publish-button")).toBeNull();
});

test("names the project and selected computer in the sheet header and marks radios checked", async () => {
  state.hosts = [{ serverId: "s1", label: "Studio Mac" }];
  const view = open();
  const projectLabel = view.cwd.replace(/^\//, "");
  await waitFor(() =>
    expect(view.getByTestId("mock-sheet-subtitle").textContent).toBe(
      `${projectLabel} · Studio Mac`,
    ),
  );
  // role="radio" state is aria-checked, not aria-selected.
  const android = view.getByTestId("store-publish-platform-android");
  expect(android.getAttribute("aria-checked")).toBe("true");
  expect(android.getAttribute("aria-selected")).toBeNull();
});

test("Dokploy capability does not expose a Self destination", async () => {
  state.features.deploymentTarget = true;
  const view = open();
  expect(view.queryByTestId("store-publish-target-self")).toBeNull();
  expect(view.queryByTestId("self-deployment-panel")).toBeNull();
  expect(view.queryByTestId("deployment-target-sheet")).toBeNull();
});

test("a host with only Dokploy capability has no Publish entry", async () => {
  state.features.storePublish = false;
  state.features.deploymentTarget = true;
  project += 1;
  const view = render(<StorePublishButton serverId="s1" cwd={`/proj-${project}`} />);
  expect(view.queryByTestId("store-publish-button")).toBeNull();
  expect(state.client.inspectStoreRelease).not.toHaveBeenCalled();
});

test("a host with only web publishing opens Publish directly to Web", async () => {
  state.features.storePublish = false;
  state.features.storePublishWeb = true;
  const view = open();
  expect(view.getByTestId("store-publish-target-web")).toBeTruthy();
  expect(view.queryByTestId("store-publish-target-mobile")).toBeNull();
  expect(state.client.inspectStoreRelease).not.toHaveBeenCalled();
});

test("automatically checks current files and presents a concise review", async () => {
  const view = open();
  await waitFor(() => expect(view.getByText("Ready to publish")).toBeTruthy());
  expect(state.client.inspectStoreRelease).toHaveBeenCalledWith({
    cwd: view.cwd,
    platform: "android",
    sourceChoice: "current-tree",
    allowProjectCode: true,
  });
  expect(state.client.runStoreRelease).not.toHaveBeenCalled();
  expect(view.queryByTestId("store-publish-ack")).toBeNull();
  expect(view.queryByText("Build a signed Android release")).toBeNull();
  expect(view.getByText(/Nothing is uploaded yet/)).toBeTruthy();
});

test("step three reviews the selected production release and requires public-release acknowledgment", async () => {
  state.client.runStoreRelease.mockResolvedValue({
    status: "completed",
    message: "Submitted",
    androidRelease: { track: "production", releaseStatus: "completed" },
  });
  state.client.inspectStoreRelease.mockImplementation(async (input) => ({
    ...readyPlan,
    release: {
      ...(input.androidRelease ?? { track: "internal", releaseStatus: "draft" }),
      appIdentifier: "net.example.app",
      versionName: "2.0.0",
      versionCode: 42,
      versionCodeWillIncrement: true,
    },
  }));
  const view = open();
  await enterPublishStep(view);
  expect(view.getByText("net.example.app")).toBeTruthy();
  expect(view.getByText("2.0.0")).toBeTruthy();
  expect(view.getByText("42")).toBeTruthy();
  expect(state.client.runStoreRelease).not.toHaveBeenCalled();
  fireEvent.click(view.getByTestId("store-publish-track-production"));
  await enterPublishStep(view);
  fireEvent.click(view.getByTestId("store-publish-status-completed"));
  await enterPublishStep(view);
  expect(view.getByTestId("store-publish-confirm").hasAttribute("disabled")).toBe(true);
  fireEvent.click(view.getByTestId("store-publish-public-ack"));
  fireEvent.click(view.getByTestId("store-publish-confirm"));
  await waitFor(() =>
    expect(state.client.runStoreRelease).toHaveBeenCalledWith({
      cwd: view.cwd,
      platform: "android",
      sourceChoice: "current-tree",
      androidRelease: { track: "production", releaseStatus: "completed" },
    }),
  );
  await waitFor(() =>
    expect(view.getByText(/Your build was submitted to production/)).toBeTruthy(),
  );
  expect(view.queryByText(/draft on the internal/)).toBeNull();
});

test("older computers cannot select production", async () => {
  const view = open();
  await enterPublishStep(view);
  expect(view.getByText(/supports internal drafts only/)).toBeTruthy();
  fireEvent.click(view.getByTestId("store-publish-track-production"));
  expect(view.queryByTestId("store-publish-public-ack")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-confirm"));
  await waitFor(() =>
    expect(state.client.runStoreRelease).toHaveBeenCalledWith({
      cwd: view.cwd,
      platform: "android",
      sourceChoice: "current-tree",
    }),
  );
});

test("connected GitHub branches appear directly without technical details", async () => {
  const view = open();
  await waitFor(() => expect(view.getByTestId("store-publish-source-branch")).toBeTruthy());
  expect(view.queryByTestId("store-publish-advanced")).toBeNull();
  expect(view.queryByTestId("store-publish-details")).toBeNull();
  expect(view.queryByText("Build a signed Android release")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-source-branch"));
  await waitFor(() => expect(view.getByTestId("store-publish-branch-trigger")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-branch-trigger"));
  await waitFor(() => expect(view.getByTestId("store-publish-branch-release/2.0")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-branch-release/2.0"));
  await enterPublishStep(view);
  fireEvent.click(view.getByTestId("store-publish-confirm"));
  await waitFor(() =>
    expect(state.client.runStoreRelease).toHaveBeenCalledWith({
      cwd: view.cwd,
      platform: "android",
      sourceChoice: "branch",
      branch: "release/2.0",
    }),
  );
});

test("connected build Publish pins current workspace and hides branch actions", async () => {
  const view = render(
    <StorePublishSheet
      serverId="s1"
      cwd="/synced-current-tree"
      sourceLock="current-tree"
      onClose={closeConnectedPublish}
    />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-source-locked")).toBeTruthy());
  expect(view.queryByTestId("store-publish-source-branch")).toBeNull();
  expect(view.getByText("Synchronized current workspace on this Mac")).toBeTruthy();
  expect(state.client.inspectStoreRelease).toHaveBeenLastCalledWith(
    expect.objectContaining({ cwd: "/synced-current-tree", sourceChoice: "current-tree" }),
  );
});

test.each([
  { githubConnected: false, branches: ["main", "release"] },
  { githubConnected: true, branches: ["main"] },
  { githubConnected: true, branches: [] },
  { githubConnected: undefined, branches: ["main", "release"] },
])("hides branch choices without connected GitHub and multiple branches: %j", async (source) => {
  state.client.inspectStoreRelease.mockResolvedValue({
    ...readyPlan,
    source: { ...readyPlan.source, ...source },
  });
  const view = open();
  await enterPublishStep(view);
  expect(view.queryByTestId("store-publish-source-branch")).toBeNull();
  expect(view.queryByText("Build from")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-confirm"));
  await waitFor(() =>
    expect(state.client.runStoreRelease).toHaveBeenCalledWith({
      cwd: view.cwd,
      platform: "android",
      sourceChoice: "current-tree",
    }),
  );
});

test("shows only missing requirements and installs a host-advertised tool", async () => {
  state.client.inspectStoreRelease
    .mockResolvedValueOnce({
      ...blockedPlan,
      prerequisites: [...readyPrerequisites, ...blockedPlan.prerequisites],
    })
    .mockResolvedValueOnce(readyPlan);
  const view = open();
  await waitFor(() => expect(view.getByTestId("store-publish-install-fastlane")).toBeTruthy());
  expect(view.queryByTestId("store-publish-prereq-app-identity")).toBeNull();
  expect(view.getByText(/not installed on this computer/)).toBeTruthy();
  expect(view.getByTestId("store-publish-review").hasAttribute("disabled")).toBe(true);
  expect(view.getByText("1 setup step remaining")).toBeTruthy();
  expect(view.getByTestId("store-publish-recheck")).toBeTruthy();
  expect(view.getByText(/Next: Install fastlane once/)).toBeTruthy();
  fireEvent.click(view.getByTestId("store-publish-install-fastlane"));
  await waitFor(() => expect(view.getByText("Ready to publish")).toBeTruthy());
  expect(view.getByTestId("store-publish-review").hasAttribute("disabled")).toBe(false);
  expect(state.client.installStoreTool).toHaveBeenCalledWith({
    cwd: view.cwd,
    recipeId: "fastlane-gem",
  });
});

test("guide pages remain available and return to setup", async () => {
  state.client.inspectStoreRelease.mockResolvedValue(blockedPlan);
  const view = open();
  await waitFor(() => expect(view.getByTestId("store-publish-guide-fastlane")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-guide-fastlane"));
  expect(view.getByText("gem install fastlane")).toBeTruthy();
  expect(view.getByTestId("store-publish-doc-fastlane")).toBeTruthy();
  fireEvent.click(view.getByTestId("store-publish-guide-back"));
  expect(view.getByTestId("store-publish-prereq-fastlane")).toBeTruthy();
});

function requireIdentity() {
  state.client.inspectStoreRelease.mockResolvedValue({
    ...blockedPlan,
    prerequisites: [
      {
        id: "app-identity",
        label: "App identity",
        status: "missing",
        detail: "An app ID is needed",
        fix: "Set the ID",
        docUrl: null,
        install: null,
      },
    ],
  });
}

test("validates app IDs inline and preserves draft across guide and recheck", async () => {
  requireIdentity();
  const view = open();
  await waitFor(() => expect(view.getByTestId("store-publish-identity-input")).toBeTruthy());
  expect((view.getByTestId("store-publish-identity-input") as HTMLTextAreaElement).value).toBe("");
  expect(
    (view.getByTestId("store-publish-identity-input") as HTMLTextAreaElement).placeholder,
  ).toBe("com.yourcompany.app");
  fireEvent.change(view.getByTestId("store-publish-identity-input"), {
    target: { value: "bad id" },
  });
  expect(view.getByText(/Use an app ID such as/)).toBeTruthy();
  expect((view.getByTestId("store-publish-identity-save") as HTMLButtonElement).disabled).toBe(
    true,
  );
  fireEvent.change(view.getByTestId("store-publish-identity-input"), {
    target: { value: "com.example.demo" },
  });
  fireEvent.click(view.getByTestId("store-publish-guide-app-identity"));
  fireEvent.click(view.getByTestId("store-publish-guide-back"));
  expect((view.getByTestId("store-publish-identity-input") as HTMLTextAreaElement).value).toBe(
    "com.example.demo",
  );
  fireEvent.click(view.getByTestId("store-publish-recheck"));
  await waitFor(() => expect(view.getByTestId("store-publish-identity-input")).toBeTruthy());
  expect((view.getByTestId("store-publish-identity-input") as HTMLTextAreaElement).value).toBe(
    "com.example.demo",
  );
  fireEvent.click(view.getByTestId("store-publish-identity-save"));
  await waitFor(() =>
    expect(state.client.saveStoreAppIdentity).toHaveBeenCalledWith({
      cwd: view.cwd,
      platform: "android",
      identifier: "com.example.demo",
    }),
  );
});

test("validates credentials before saving and does not discard a failed paste", async () => {
  state.client.inspectStoreRelease.mockResolvedValue({
    ...blockedPlan,
    prerequisites: [
      {
        id: "credentials",
        label: "Store key",
        status: "missing",
        detail: "Connect your store",
        fix: "Paste the key",
        docUrl: null,
        install: null,
      },
    ],
  });
  state.client.saveStoreCredential.mockResolvedValue({
    status: "invalid",
    message: "Download the correct key",
  });
  const view = open();
  await waitFor(() => expect(view.getByTestId("store-publish-credential-input")).toBeTruthy());
  fireEvent.change(view.getByTestId("store-publish-credential-input"), { target: { value: "{" } });
  expect((view.getByTestId("store-publish-credential-save") as HTMLButtonElement).disabled).toBe(
    true,
  );
  const key = '{"client_email":"a@b","private_key":"k"}';
  fireEvent.change(view.getByTestId("store-publish-credential-input"), { target: { value: key } });
  fireEvent.click(view.getByTestId("store-publish-credential-save"));
  await waitFor(() => expect(view.getByText("Download the correct key")).toBeTruthy());
  expect((view.getByTestId("store-publish-credential-input") as HTMLTextAreaElement).value).toBe(
    key,
  );
});

test("one explicit publish leads to a conclusive upload result and store action", async () => {
  const view = open();
  await enterPublishStep(view);
  fireEvent.click(view.getByTestId("store-publish-confirm"));
  await waitFor(() => expect(view.getByText("Uploaded successfully")).toBeTruthy());
  expect(view.getByText(/not public yet/)).toBeTruthy();
  fireEvent.click(view.getByTestId("store-publish-console"));
  expect(state.open).toHaveBeenCalledWith("https://play.google.com/console");
  fireEvent.click(view.getByTestId("store-publish-update"));
  await waitFor(() => expect(view.getByText("Ready to publish an update")).toBeTruthy());
  expect(state.client.runStoreRelease).toHaveBeenCalledTimes(1);
});

test("known publish failure preserves settings and retry first checks readiness", async () => {
  state.client.runStoreRelease.mockResolvedValue({
    status: "failed",
    message: "Build failed. Check signing.",
  });
  const view = open();
  await enterPublishStep(view);
  fireEvent.click(view.getByTestId("store-publish-confirm"));
  await waitFor(() => expect(view.getByText(/Signing failed/)).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-retry"));
  await enterPublishStep(view);
  expect(state.client.runStoreRelease).toHaveBeenCalledTimes(1);
});

test("lost upload response requires user recovery and cannot silently retry", async () => {
  state.client.runStoreRelease.mockRejectedValue(new Error("timeout /private/path"));
  const view = open();
  await enterPublishStep(view);
  fireEvent.click(view.getByTestId("store-publish-confirm"));
  await waitFor(() => expect(view.getByText("Waiting for confirmation")).toBeTruthy());
  expect(view.queryByTestId("store-publish-confirm")).toBeNull();
  expect(view.queryByText(/private\/path/)).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-resolve"));
  await enterPublishStep(view);
  expect(state.client.runStoreRelease).toHaveBeenCalledTimes(1);
});

test("iOS shows the setup checklist instead of a cloud lane", async () => {
  const view = open();
  await waitFor(() => expect(view.getByTestId("store-publish-review")).toBeTruthy());
  state.client.inspectStoreRelease.mockResolvedValue({
    ...blockedPlan,
    platform: "ios",
    reason: "Xcode is not available on this Mac.",
    nextStep: "Install Xcode and its command line tools, open it once, then try again.",
    prerequisites: [
      ...blockedPlan.prerequisites,
      {
        id: "ios-host",
        label: "Apple hardware",
        status: "satisfied",
        detail: "This Mac can sign and upload the iOS build.",
        fix: null,
        docUrl: null,
        install: null,
      },
      {
        id: "ios-artifact",
        label: "iOS build",
        status: "missing",
        detail: "Xcode and its command line tools are needed to build and sign the iOS app.",
        fix: "Install Xcode, open it once, and sign in with your Apple ID, then check again.",
        docUrl: null,
        install: null,
      },
    ],
  });
  fireEvent.click(view.getByTestId("store-publish-platform-ios"));
  await waitFor(() => expect(view.getByTestId("store-publish-prereq-fastlane")).toBeTruthy());
  expect(view.queryByTestId("store-publish-confirm")).toBeNull();
});

test("older hosts without a checklist show their blocker and next action", async () => {
  state.client.inspectStoreRelease.mockResolvedValue({ ...blockedPlan, prerequisites: undefined });
  const view = open();
  await waitFor(() =>
    expect(view.getAllByText(/fastlane, is not installed/).length).toBeGreaterThan(0),
  );
  expect(view.getByText(/Install fastlane once/)).toBeTruthy();
  expect(view.getByTestId("store-publish-recheck")).toBeTruthy();
});

test("closing and reopening during a run preserves progress and prevents another publish", async () => {
  let finish!: (result: unknown) => void;
  state.client.runStoreRelease.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const view = open();
  await enterPublishStep(view);
  fireEvent.click(view.getByTestId("store-publish-confirm"));
  expect(view.getByText("Building and uploading…")).toBeTruthy();
  fireEvent.click(view.getByTestId("mock-close-sheet"));
  fireEvent.click(view.getByTestId("store-publish-button"));
  expect(view.getByText("Building and uploading…")).toBeTruthy();
  expect(state.client.runStoreRelease).toHaveBeenCalledTimes(1);
  finish({ status: "completed", message: "Uploaded" });
  await waitFor(() => expect(view.getByText("Uploaded successfully")).toBeTruthy());
});

test("switching project cannot display the previous project's late inspection", async () => {
  let finish!: (result: unknown) => void;
  state.client.inspectStoreRelease.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const view = open();
  await waitFor(() => expect(state.client.inspectStoreRelease).toHaveBeenCalledTimes(1));
  view.rerender(<StorePublishButton serverId="s1" cwd="/other-project" />);
  fireEvent.click(view.getByTestId("store-publish-button"));
  await waitFor(() => expect(view.getByText("Ready to publish")).toBeTruthy());
  finish(blockedPlan);
  await waitFor(() => expect(view.getAllByText("other-project").length).toBeGreaterThan(0));
  expect(view.queryByTestId("store-publish-prereq-fastlane")).toBeNull();
});
