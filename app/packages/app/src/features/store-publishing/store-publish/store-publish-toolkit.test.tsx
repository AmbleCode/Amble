/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { releaseToolsRecovery } from "./release-tools-recovery";
import { scriptRunRecovery } from "./script-run-recovery";
import {
  CustomScriptPanel,
  DesktopReleasePanel,
  ReleaseToolsPage,
  ReleaseToolsRow,
  StoreTargetControl,
} from "./store-publish-toolkit";

const state = vi.hoisted(() => ({
  client: {
    listPublishScripts: vi.fn(),
    inspectScreenshotScaffolds: vi.fn(),
    inspectDesktopRelease: vi.fn(),
    runStoreAction: vi.fn(),
    writeScreenshotScaffold: vi.fn(),
    runPublishScript: vi.fn(),
    runDesktopRelease: vi.fn(),
    saveStoreSigningCredential: vi.fn(),
    grantStoreProjectCodeConsent: vi.fn(),
    listStoreActions: vi.fn(),
    savePublishScript: vi.fn(),
    deletePublishScript: vi.fn(),
    savePublishVersionStep: vi.fn(),
  },
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => state.client,
  useHosts: () => [],
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (store: unknown) => unknown) =>
    selector({
      sessions: {
        s1: { serverInfo: { features: { storePublishStaticInspection: true } } },
        owned: { serverInfo: { features: { storePublishOwnerScripts: true } } },
      },
    }),
}));
vi.mock("@/components/ui/switch", () => ({ Switch: () => null }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: (Component: unknown) => Component,
  useUnistyles: () => ({ theme: {} }),
}));
vi.mock("lucide-react-native", async (importOriginal) => {
  const Stub = () => null;
  const Check = () => React.createElement("span", { "data-testid": "icon-check" });
  // Shared UI imports further icons; keep the real ones and stub only the icons this suite asserts on.
  return {
    ...(await importOriginal<typeof import("lucide-react-native")>()),
    ArrowLeft: Stub,
    Check,
    ChevronRight: Stub,
    ClipboardCheck: Stub,
    Image: Stub,
    Send: Stub,
    ShieldCheck: Stub,
    Tag: Stub,
    Upload: Stub,
  };
});
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    testID,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/segmented-control", () => {
  function SegmentButton({
    option,
    selected,
    onValueChange,
  }: {
    option: { value: string; label: string; testID?: string; disabled?: boolean };
    selected: boolean;
    onValueChange: (value: string) => void;
  }) {
    const handleClick = React.useCallback(
      () => onValueChange(option.value),
      [onValueChange, option.value],
    );
    return (
      <button
        type="button"
        data-testid={option.testID ?? `segment-${option.value}`}
        aria-pressed={selected}
        disabled={option.disabled}
        onClick={handleClick}
      >
        {option.label}
      </button>
    );
  }
  return {
    SegmentedControl: ({
      options,
      value,
      onValueChange,
      testID,
    }: {
      options: readonly { value: string; label: string; testID?: string; disabled?: boolean }[];
      value: string;
      onValueChange: (value: string) => void;
      testID?: string;
    }) => (
      <div data-testid={testID}>
        {options.map((option) => (
          <SegmentButton
            key={option.value}
            option={option}
            selected={option.value === value}
            onValueChange={onValueChange}
          />
        ))}
      </div>
    ),
  };
});
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label }: { label: string }) => <span>{label}</span>,
}));
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));
vi.mock("@/components/ui/alert", () => ({
  Alert: ({
    title,
    description,
    testID,
    children,
  }: {
    title: string;
    description: React.ReactNode;
    testID?: string;
    children?: React.ReactNode;
  }) => (
    <div data-testid={testID ?? "alert"}>
      <span>{title}</span>
      <div>{description}</div>
      {children}
    </div>
  ),
}));
vi.mock("@/components/ui/scroll-view", () => ({
  ScrollView: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/text-input", () => {
  function MockTextInput({
    testID,
    onChangeText,
  }: {
    testID?: string;
    onChangeText?: (text: string) => void;
  }) {
    const handleChange = React.useCallback(
      (event: React.ChangeEvent<HTMLTextAreaElement>) => onChangeText?.(event.currentTarget.value),
      [onChangeText],
    );
    return <textarea data-testid={testID} onChange={handleChange} />;
  }
  return { EditingTextInput: MockTextInput };
});

beforeEach(() => {
  releaseToolsRecovery.clear();
  scriptRunRecovery.clear();
  state.client.listPublishScripts.mockReset().mockResolvedValue({
    scripts: [
      { id: "deploy", label: "Deploy", command: "npm run deploy" },
      { id: "seed", label: "Seed", command: "npm run seed" },
    ],
    requestId: "r1",
  });
  state.client.inspectScreenshotScaffolds.mockReset().mockResolvedValue({
    items: [
      {
        id: "ios-snapfile",
        label: "iOS Snapfile",
        path: "fastlane/Snapfile",
        exists: false,
        content: 'scheme("YourApp")',
      },
    ],
    requestId: "r2",
  });
  state.client.inspectDesktopRelease.mockReset().mockResolvedValue({
    status: "ready",
    reason: null,
    nextStep: null,
    configPath: "electron-builder.yml",
    requestId: "r3",
  });
  state.client.runStoreAction.mockReset().mockResolvedValue({
    target: "mobile",
    actionId: "android.supply",
    registryVersion: 1,
    status: "completed",
    message: "done",
    requestId: "r4",
  });
  state.client.writeScreenshotScaffold.mockReset().mockResolvedValue({
    scaffoldId: "ios-snapfile",
    status: "written",
    message: "Wrote Snapfile.",
    requestId: "r5",
  });
  state.client.runPublishScript.mockReset().mockResolvedValue({
    scriptId: "deploy",
    status: "completed",
    message: "done",
    requestId: "r6",
  });
  state.client.runDesktopRelease.mockReset().mockResolvedValue({
    status: "completed",
    message: "done",
    requestId: "r7",
  });
  state.client.saveStoreSigningCredential.mockReset().mockResolvedValue({
    kind: "signing-repo",
    status: "saved",
    message: "Saved to .amble/store/signing-repo.json on this computer.",
    requestId: "r8",
  });
  state.client.listStoreActions.mockReset().mockRejectedValue(new Error("unsupported"));
});

afterEach(() => {
  cleanup();
});

test("selecting a release target reports it", () => {
  const handleChange = vi.fn();
  const view = render(<StoreTargetControl value="mobile" onChange={handleChange} />);
  fireEvent.click(view.getByTestId("store-publish-target-desktop"));
  expect(handleChange).toHaveBeenCalledWith("desktop");
});

test("the web target appears only when the host supports it", () => {
  const view = render(<StoreTargetControl value="mobile" onChange={vi.fn()} />);
  expect(view.queryByTestId("store-publish-target-web")).toBeNull();
  view.rerender(<StoreTargetControl value="mobile" onChange={vi.fn()} showWeb />);
  expect(view.getByTestId("store-publish-target-web")).toBeTruthy();
});

test("the destination control has no self-hosted option", () => {
  const view = render(<StoreTargetControl value="mobile" onChange={vi.fn()} showWeb />);
  expect(view.queryByTestId("store-publish-target-self")).toBeNull();
  expect(view.getByTestId("store-publish-target-web")).toBeTruthy();
});

test("the release tools row drills in", () => {
  const handleOpen = vi.fn();
  const view = render(<ReleaseToolsRow onPress={handleOpen} />);
  fireEvent.click(view.getByTestId("store-publish-tools"));
  expect(handleOpen).toHaveBeenCalled();
});

test("desktop release inspects, requires acknowledgement, then runs", async () => {
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-desktop")).toBeTruthy());
  expect(state.client.inspectDesktopRelease).toHaveBeenCalledWith({ cwd: "/proj" });
  expect(view.getByText("Ready")).toBeTruthy();

  const run = view.getByTestId("store-publish-desktop-run") as HTMLButtonElement;
  expect(run.disabled).toBe(true);
  // The unchecked box has no mark; the checked box renders a visible themed checkmark.
  expect(view.queryAllByTestId("icon-check")).toHaveLength(0);
  fireEvent.click(view.getByTestId("store-publish-desktop-ack"));
  await waitFor(() => expect(run.disabled).toBe(false));
  expect(view.getAllByTestId("icon-check").length).toBeGreaterThan(0);
  fireEvent.click(run);
  await waitFor(() =>
    expect(state.client.runDesktopRelease).toHaveBeenCalledWith({ cwd: "/proj" }),
  );
});

test("desktop release explains a missing configuration", async () => {
  state.client.inspectDesktopRelease.mockResolvedValue({
    status: "manual",
    reason: "This project has no electron-builder configuration.",
    nextStep: "Add one.",
    configPath: null,
    requestId: "r3",
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByText(/no electron-builder configuration/)).toBeTruthy());
  expect(view.queryByTestId("store-publish-desktop-run")).toBeNull();
});

test("desktop build options are hidden on hosts without the capability", async () => {
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-desktop")).toBeTruthy());
  expect(view.queryByTestId("store-publish-desktop-target-win")).toBeNull();
  expect(view.queryByTestId("store-publish-desktop-signing")).toBeNull();
});

test("desktop build options default to the host platform and pass selections", async () => {
  state.client.inspectDesktopRelease.mockResolvedValue({
    status: "ready",
    reason: null,
    nextStep: null,
    configPath: "electron-builder.yml",
    hostPlatform: "linux",
    targets: [
      { id: "win", supported: true, detail: null },
      { id: "mac", supported: false, detail: "macOS builds require a Mac." },
      { id: "linux", supported: true, detail: null },
    ],
    signing: { configured: false, detail: "No signing credentials were detected." },
    outputDir: "dist",
    requestId: "r3",
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" optionsSupported />);
  await waitFor(() => expect(view.getByTestId("store-publish-desktop")).toBeTruthy());
  expect(view.getByText("macOS builds require a Mac.")).toBeTruthy();

  fireEvent.click(view.getByTestId("store-publish-desktop-target-mac"));
  fireEvent.click(view.getByTestId("store-publish-desktop-signing-skip"));
  fireEvent.click(view.getByTestId("store-publish-desktop-destination-local"));
  fireEvent.click(view.getByTestId("store-publish-desktop-ack"));
  fireEvent.click(view.getByTestId("store-publish-desktop-run"));
  await waitFor(() =>
    expect(state.client.runDesktopRelease).toHaveBeenCalledWith({
      cwd: "/proj",
      targets: ["linux"],
      signing: "skip",
      destination: "local",
    }),
  );
});

test("desktop defaults to installers-only when the project declares no publish destination", async () => {
  state.client.inspectDesktopRelease.mockResolvedValue({
    status: "ready",
    reason: null,
    nextStep: null,
    configPath: "electron-builder.yml",
    hostPlatform: "win32",
    targets: [
      { id: "win", supported: true, detail: null },
      { id: "mac", supported: false, detail: "macOS builds require a Mac." },
      { id: "linux", supported: true, detail: null },
    ],
    signing: { configured: true, detail: "Signing credentials are present." },
    publish: { provider: null, opaque: false },
    outputDir: "dist",
    requestId: "r3",
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" optionsSupported />);
  await waitFor(() => expect(view.getByTestId("store-publish-desktop-destination")).toBeTruthy());
  const upload = view.getByTestId("store-publish-desktop-destination-upload") as HTMLButtonElement;
  expect(upload.disabled).toBe(true);
  await waitFor(() =>
    expect(
      view.getByTestId("store-publish-desktop-destination-local").getAttribute("aria-pressed"),
    ).toBe("true"),
  );
  expect(view.getByText(/declares no publish destination/)).toBeTruthy();

  fireEvent.click(view.getByTestId("store-publish-desktop-ack"));
  fireEvent.click(view.getByTestId("store-publish-desktop-run"));
  await waitFor(() =>
    expect(state.client.runDesktopRelease).toHaveBeenCalledWith({
      cwd: "/proj",
      targets: ["win"],
      signing: "sign",
      destination: "local",
    }),
  );
});

test("desktop names the project's publish destination", async () => {
  state.client.inspectDesktopRelease.mockResolvedValue({
    status: "ready",
    reason: null,
    nextStep: null,
    configPath: "electron-builder.yml",
    hostPlatform: "win32",
    targets: [{ id: "win", supported: true, detail: null }],
    signing: { configured: true, detail: "Signing credentials are present." },
    publish: { provider: "github", opaque: false },
    outputDir: "dist",
    requestId: "r3",
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" optionsSupported />);
  await waitFor(() => expect(view.getByText("Uploads to GitHub Releases.")).toBeTruthy());
  expect(
    (view.getByTestId("store-publish-desktop-destination-upload") as HTMLButtonElement).disabled,
  ).toBe(false);
});

test("desktop marks a skip-signing build as unsigned before running", async () => {
  state.client.inspectDesktopRelease.mockResolvedValue({
    status: "ready",
    reason: null,
    nextStep: null,
    configPath: "electron-builder.yml",
    hostPlatform: "win32",
    targets: [{ id: "win", supported: true, detail: null }],
    signing: { configured: false, detail: "No signing credentials were detected." },
    publish: { provider: "github", opaque: false },
    outputDir: "dist",
    requestId: "r3",
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" optionsSupported />);
  await waitFor(() => expect(view.getByTestId("store-publish-desktop-signing")).toBeTruthy());
  expect(view.queryByText("Unsigned")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-desktop-signing-skip"));
  await waitFor(() => expect(view.getByText("Unsigned")).toBeTruthy());
  expect(view.getByText(/uploads unsigned installers/)).toBeTruthy();
});

test("custom script lists, selects, acknowledges, then runs", async () => {
  const view = render(<CustomScriptPanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-script-deploy")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-script-seed"));
  expect(view.queryAllByTestId("icon-check")).toHaveLength(0);
  fireEvent.click(view.getByTestId("store-publish-script-ack"));
  expect(view.getAllByTestId("icon-check").length).toBeGreaterThan(0);
  fireEvent.click(view.getByTestId("store-publish-script-run"));
  await waitFor(() =>
    expect(state.client.runPublishScript).toHaveBeenCalledWith({
      cwd: "/proj",
      scriptId: "seed",
    }),
  );
});

function ownerList(canEdit: boolean) {
  return {
    scripts: [],
    owner: {
      canEdit,
      versionStep: null,
      versionStepSuggestion: null,
      suggestions: [
        {
          id: "ship",
          label: "Ship web",
          program: "node",
          args: ["scripts/ship it.mjs"],
          command: 'node "scripts/ship it.mjs"',
          desktop: false,
          status: "new",
        },
      ],
    },
    requestId: "owner",
  };
}

test("a suggestion is saved only after the Owner reviews it, with its exact arguments", async () => {
  state.client.listPublishScripts.mockResolvedValue(ownerList(true));
  state.client.savePublishScript.mockResolvedValue({ status: "saved", message: "Saved" });
  const view = render(<CustomScriptPanel serverId="owned" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-suggestion-add-ship")).toBeTruthy());
  expect(view.queryByTestId("store-publish-script-run")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-suggestion-add-ship"));
  expect(state.client.savePublishScript).not.toHaveBeenCalled();
  fireEvent.click(view.getByTestId("store-publish-owner-script-save"));
  await waitFor(() =>
    expect(state.client.savePublishScript).toHaveBeenCalledWith({
      cwd: "/proj",
      scriptId: "ship",
      label: "Ship web",
      program: "node",
      args: ["scripts/ship it.mjs"],
      desktop: false,
    }),
  );
  expect(state.client.runPublishScript).not.toHaveBeenCalled();
});

test("a connection that cannot edit sees suggestions without add or create controls", async () => {
  state.client.listPublishScripts.mockResolvedValue(ownerList(false));
  const view = render(<CustomScriptPanel serverId="owned" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-script-suggestions")).toBeTruthy());
  expect(view.queryByTestId("store-publish-suggestion-add-ship")).toBeNull();
  expect(view.queryByTestId("store-publish-owner-script-new")).toBeNull();
});

test("an older computer keeps its list and is told to update to create scripts", async () => {
  const view = render(<CustomScriptPanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-script-deploy")).toBeTruthy());
  expect(view.getByTestId("store-publish-script-update-host")).toBeTruthy();
  expect(view.queryByTestId("store-publish-owner-scripts")).toBeNull();
});

test("desktop commands show their actual invocation and use the confirmed script flow", async () => {
  state.client.inspectDesktopRelease.mockResolvedValue({
    status: "manual",
    reason: "Use project commands",
    nextStep: "Use Custom on older clients",
    configPath: "amble.publish.json#desktop",
    requestId: "desktop-scripts",
    scripts: [
      {
        id: "build-win",
        label: "Build Windows locally",
        command: "node scripts/release.mjs build-windows",
      },
      {
        id: "publish",
        label: "Publish reviewed Windows and Linux release",
        command: "node scripts/release.mjs publish-release",
      },
    ],
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" optionsSupported />);
  await waitFor(() => expect(view.getByTestId("store-publish-script-build-win")).toBeTruthy());
  expect(view.queryByText("Desktop release is not configured")).toBeNull();
  expect(view.getByText("node scripts/release.mjs build-windows")).toBeTruthy();
  expect(view.queryByTestId("store-publish-desktop-signing")).toBeNull();
  expect((view.getByTestId("store-publish-script-run") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(view.getByTestId("store-publish-script-ack"));
  fireEvent.click(view.getByTestId("store-publish-script-publish"));
  expect((view.getByTestId("store-publish-script-run") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(view.getByTestId("store-publish-script-ack"));
  fireEvent.click(view.getByTestId("store-publish-script-run"));
  await waitFor(() =>
    expect(state.client.runPublishScript).toHaveBeenCalledWith({
      cwd: "/proj",
      scriptId: "publish",
    }),
  );
  expect(state.client.runDesktopRelease).not.toHaveBeenCalled();
  expect(state.client.listPublishScripts).not.toHaveBeenCalled();
  await waitFor(() => expect(view.getByText("Desktop command completed")).toBeTruthy());
});

test("desktop command lost replies require reinspection and do not imply publication", async () => {
  const script = { id: "build", label: "Build locally", command: "npm run package" };
  state.client.inspectDesktopRelease.mockResolvedValue({ status: "manual", scripts: [script] });
  state.client.runPublishScript.mockRejectedValue(new Error("disconnected"));
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-script-build")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-script-ack"));
  fireEvent.click(view.getByTestId("store-publish-script-run"));
  await waitFor(() => expect(view.getByText(/result is unknown/)).toBeTruthy());
  expect((view.getByTestId("store-publish-script-run") as HTMLButtonElement).disabled).toBe(true);
  state.client.inspectDesktopRelease.mockResolvedValue({ status: "manual", scripts: [] });
  fireEvent.click(view.getByTestId("store-publish-script-retry"));
  await waitFor(() => expect(view.getByText("No desktop commands")).toBeTruthy());
  expect(state.client.runPublishScript).toHaveBeenCalledTimes(1);
});

test("Desktop and Custom share pending and unknown execution guards across navigation", async () => {
  const script = { id: "release", label: "Upload reviewed release", command: "npm run release" };
  state.client.inspectDesktopRelease.mockResolvedValue({ status: "manual", scripts: [script] });
  state.client.listPublishScripts.mockResolvedValue({ scripts: [script] });
  let loseReply!: (error: Error) => void;
  state.client.runPublishScript.mockImplementation(
    () =>
      new Promise((_resolve, reject) => {
        loseReply = reject;
      }),
  );
  const view = render(
    <>
      <section data-testid="desktop-panel">
        <DesktopReleasePanel serverId="s1" cwd="/proj" />
      </section>
      <section data-testid="custom-panel">
        <CustomScriptPanel serverId="s1" cwd="/proj" />
      </section>
    </>,
  );
  const desktop = within(view.getByTestId("desktop-panel"));
  const custom = within(view.getByTestId("custom-panel"));
  await waitFor(() => expect(desktop.getByTestId("store-publish-script-run")).toBeTruthy());
  fireEvent.click(custom.getByTestId("store-publish-script-ack"));
  fireEvent.click(desktop.getByTestId("store-publish-script-ack"));
  fireEvent.click(desktop.getByTestId("store-publish-script-run"));
  expect((custom.getByTestId("store-publish-script-run") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(custom.getByTestId("store-publish-script-run"));
  expect(state.client.runPublishScript).toHaveBeenCalledTimes(1);
  loseReply(new Error("connection lost"));
  await waitFor(() => expect(custom.getByTestId("store-publish-script-retry")).toBeTruthy());
  expect((custom.getByTestId("store-publish-script-run") as HTMLButtonElement).disabled).toBe(true);
  view.unmount();
  const reopened = render(<CustomScriptPanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(reopened.getByTestId("store-publish-script-retry")).toBeTruthy());
  fireEvent.click(reopened.getByTestId("store-publish-script-retry"));
  await waitFor(() => expect(reopened.queryByTestId("store-publish-script-retry")).toBeNull());
  expect((reopened.getByTestId("store-publish-script-run") as HTMLButtonElement).disabled).toBe(
    true,
  );
});

test("an earlier Desktop success cannot acknowledge a later unknown Custom command", async () => {
  const script = { id: "release", label: "Release", command: "npm run release" };
  state.client.inspectDesktopRelease.mockResolvedValue({ status: "manual", scripts: [script] });
  state.client.listPublishScripts.mockResolvedValue({ scripts: [script] });
  const view = render(
    <>
      <section data-testid="desktop-panel">
        <DesktopReleasePanel serverId="s1" cwd="/proj" />
      </section>
      <section data-testid="custom-panel">
        <CustomScriptPanel serverId="s1" cwd="/proj" />
      </section>
    </>,
  );
  const desktop = within(view.getByTestId("desktop-panel"));
  const custom = within(view.getByTestId("custom-panel"));
  await waitFor(() => expect(desktop.getByTestId("store-publish-script-run")).toBeTruthy());
  fireEvent.click(desktop.getByTestId("store-publish-script-ack"));
  fireEvent.click(desktop.getByTestId("store-publish-script-run"));
  await waitFor(() => expect(desktop.getByText("Desktop command completed")).toBeTruthy());
  state.client.runPublishScript.mockRejectedValue(new Error("reply lost"));
  fireEvent.click(custom.getByTestId("store-publish-script-ack"));
  fireEvent.click(custom.getByTestId("store-publish-script-run"));
  await waitFor(() => expect(desktop.getByTestId("store-publish-script-retry")).toBeTruthy());
  expect(desktop.queryByText("Review another command")).toBeNull();
  expect(desktop.queryByText("Desktop command failed")).toBeNull();
  expect(desktop.queryByText("done")).toBeNull();
  expect((desktop.getByTestId("store-publish-script-run") as HTMLButtonElement).disabled).toBe(
    true,
  );
  expect(scriptRunRecovery.get(JSON.stringify(["s1", "/proj"]))?.pending).toBe(false);
});

test("custom script shows an empty state when none are declared", async () => {
  state.client.listPublishScripts.mockResolvedValue({ scripts: [], requestId: "r1" });
  const view = render(<CustomScriptPanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-script-empty")).toBeTruthy());
  expect(view.getByText("No publish scripts")).toBeTruthy();
});

test("release tools shows the platform actions and runs one with parameters", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
  expect(view.queryByTestId("store-publish-action-ios.deliver")).toBeNull();
  expect(view.getByTestId("store-publish-tools-anchor-upload")).toBeTruthy();
  expect(view.getAllByText("Upload").length).toBeGreaterThan(0);

  fireEvent.click(view.getByTestId("store-publish-action-android.supply"));
  await waitFor(() =>
    expect(state.client.runStoreAction).toHaveBeenCalledWith({
      cwd: "/proj",
      target: "mobile",
      actionId: "android.supply",
      parameters: { track: "internal", releaseStatus: "draft" },
    }),
  );
  await waitFor(() => expect(view.getByText("Finished")).toBeTruthy());
});

test("a failed action says so instead of reading like a finished upload", async () => {
  state.client.runStoreAction.mockResolvedValue({
    target: "mobile",
    actionId: "android.supply",
    registryVersion: 1,
    status: "failed",
    message: "Upload to Google Play failed. supply exited 1",
    requestId: "r4",
  });
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-action-android.supply"));
  await waitFor(() => expect(view.getByText("Failed")).toBeTruthy());
  expect(view.queryByText("Finished")).toBeNull();
  // The host's message can carry process output, so the sheet shows its own copy.
  expect(view.queryByText(/supply exited 1/)).toBeNull();
  expect(view.getByText(/The upload did not finish/)).toBeTruthy();
});

test("a lost response is an unknown result, and Run waits for the destination", async () => {
  state.client.runStoreAction.mockRejectedValue(new Error("socket closed"));
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-action-android.supply"));
  await waitFor(() => expect(view.getByText("Result unknown")).toBeTruthy());
  expect(view.queryByText("Failed")).toBeNull();

  expect(view.queryByTestId("store-publish-action-android.supply")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-result-android.supply-recheck"));
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
  expect(view.queryByText("Result unknown")).toBeNull();
});

test("a reporting action shows the value the host read", async () => {
  state.client.runStoreAction.mockResolvedValue({
    target: "mobile",
    actionId: "android.track_version_codes",
    registryVersion: 1,
    status: "completed",
    message: "Read Play track version codes finished.",
    value: "[41, 42]",
    requestId: "r4",
  });
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() =>
    expect(view.getByTestId("store-publish-tools-anchor-versioning")).toBeTruthy(),
  );
  fireEvent.click(view.getByTestId("store-publish-tools-anchor-versioning"));
  await waitFor(() =>
    expect(view.getByTestId("store-publish-action-android.track_version_codes")).toBeTruthy(),
  );
  fireEvent.click(view.getByTestId("store-publish-action-android.track_version_codes"));
  await waitFor(() =>
    expect(view.getByTestId("store-publish-result-android.track_version_codes-value")).toBeTruthy(),
  );
  expect(view.getByText("[41, 42]")).toBeTruthy();
});

test("an action keeps its own result when the group changes", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-action-android.supply"));
  await waitFor(() => expect(view.getByText("Finished")).toBeTruthy());

  fireEvent.click(view.getByTestId("store-publish-tools-anchor-quality-checks"));
  await waitFor(() => expect(view.queryByText("Finished")).toBeNull());
  fireEvent.click(view.getByTestId("store-publish-tools-anchor-upload"));
  await waitFor(() => expect(view.getByText("Finished")).toBeTruthy());
});

test("an action says what this project still needs before Run", async () => {
  state.client.listStoreActions.mockResolvedValue({
    registryVersion: 1,
    actions: [
      {
        id: "android.supply",
        targets: ["mobile"],
        platform: "android",
        group: "Upload",
        label: "Upload to Google Play",
        summary: "Uploads the built bundle to a Play track.",
        parameters: ["track", "releaseStatus"],
        requiredParameters: ["track", "releaseStatus"],
        risk: "irreversible",
        unmet:
          "No signed Android bundle is in this project yet. Build it in Publish, then run this.",
      },
    ],
    requestId: "c1",
  });
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByText("Not ready")).toBeTruthy());
  expect(view.getByTestId("store-publish-unmet-android.supply")).toBeTruthy();
  expect(view.getByText(/No signed Android bundle/)).toBeTruthy();
  expect(view.queryByTestId("store-publish-action-android.supply")).toBeNull();
  expect(view.queryByTestId("store-publish-parameter-android.supply-track")).toBeNull();
});

function blockedCatalog(actions: { id: string; unmet: string }[]) {
  state.client.listStoreActions.mockResolvedValue({
    registryVersion: 2,
    actions: actions.map(({ id, unmet }) => ({
      id,
      targets: ["mobile"],
      platform: "android",
      group: "Quality checks",
      label: id,
      summary: "Checks the project.",
      parameters: [],
      requiredParameters: [],
      risk: "reversible",
      unmet,
    })),
    requestId: "blocked",
  });
}

test("a requirement Setup resolves offers Open Setup", async () => {
  blockedCatalog([
    {
      id: "android.validate_credentials",
      unmet: "Connect the Google Play service-account key in Setup, then check again.",
    },
  ]);
  const onBack = vi.fn();
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/setup" platform="android" onBack={onBack} />,
  );
  const fix = await waitFor(() =>
    view.getByTestId("store-publish-unmet-android.validate_credentials-fix"),
  );
  expect(fix.textContent).toBe("Open Setup");
  fireEvent.click(fix);
  expect(onBack).toHaveBeenCalledTimes(1);
});

test("actions waiting for the same thing share one notice and one re-check", async () => {
  const unmet = "Start an Android emulator or connect and authorize a device, then check again.";
  blockedCatalog([
    { id: "android.validate_credentials", unmet },
    { id: "android.track_version_codes", unmet },
  ]);
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/shared" platform="android" onBack={vi.fn()} />,
  );
  const fix = await waitFor(() => view.getByTestId("store-publish-unmet-group-fix"));
  expect(view.getAllByText("Not ready")).toHaveLength(1);
  expect(fix.textContent).toBe("Check again");
  const checks = state.client.listStoreActions.mock.calls.length;
  fireEvent.click(fix);
  await waitFor(() =>
    expect(state.client.listStoreActions.mock.calls.length).toBeGreaterThan(checks),
  );
  expect(state.client.runStoreAction).not.toHaveBeenCalled();
});

test("an action without host readiness claims nothing about being ready", async () => {
  state.client.listStoreActions.mockResolvedValue({
    registryVersion: 1,
    actions: [
      {
        id: "android.supply",
        targets: ["mobile"],
        platform: "android",
        group: "Upload",
        label: "Upload to Google Play",
        summary: "Uploads the built bundle to a Play track.",
        parameters: ["track", "releaseStatus"],
        requiredParameters: ["track", "releaseStatus"],
        risk: "irreversible",
      },
    ],
    requestId: "c1",
  });
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByText("Upload to Google Play")).toBeTruthy());
  expect(view.queryByText("Not ready")).toBeNull();
  expect(view.queryByText("Ready")).toBeNull();
});

test("an irreversible upload requires a target-naming confirmation", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
  const trackControl = view.getByTestId("store-publish-parameter-android.supply-track");
  const statusControl = view.getByTestId("store-publish-parameter-android.supply-release-status");
  fireEvent.click(within(trackControl).getByText("Production"));
  fireEvent.click(within(statusControl).getByText("Completed"));
  fireEvent.click(view.getByTestId("store-publish-action-android.supply"));

  expect(state.client.runStoreAction).not.toHaveBeenCalled();
  expect(view.getByTestId("store-publish-action-warning")).toBeTruthy();
  expect(view.getByText(/production track/)).toBeTruthy();
  expect(view.getByText(/cannot be undone/)).toBeTruthy();

  fireEvent.click(view.getByTestId("store-publish-action-confirm"));
  await waitFor(() =>
    expect(state.client.runStoreAction).toHaveBeenCalledWith({
      cwd: "/proj",
      target: "mobile",
      actionId: "android.supply",
      parameters: { track: "production", releaseStatus: "completed" },
    }),
  );
});

test("a double-tap runs an action only once", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() =>
    expect(view.getByTestId("store-publish-tools-anchor-quality-checks")).toBeTruthy(),
  );
  fireEvent.click(view.getByTestId("store-publish-tools-anchor-quality-checks"));
  await waitFor(() =>
    expect(view.getByTestId("store-publish-action-android.validate_credentials")).toBeTruthy(),
  );
  const run = view.getByTestId("store-publish-action-android.validate_credentials");
  fireEvent.click(run);
  fireEvent.click(run);
  await waitFor(() => expect(state.client.runStoreAction).toHaveBeenCalledTimes(1));
});

test("a double-tap on the irreversible confirmation runs once", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
  const trackControl = view.getByTestId("store-publish-parameter-android.supply-track");
  const statusControl = view.getByTestId("store-publish-parameter-android.supply-release-status");
  fireEvent.click(within(trackControl).getByText("Production"));
  fireEvent.click(within(statusControl).getByText("Completed"));
  fireEvent.click(view.getByTestId("store-publish-action-android.supply"));

  const confirm = view.getByTestId("store-publish-action-confirm");
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(state.client.runStoreAction).toHaveBeenCalledTimes(1));
});

test("expanding options sends the chosen optional parameter", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
  expect(view.queryByTestId("store-publish-option-android.supply-changelog")).toBeNull();

  fireEvent.click(view.getByTestId("store-publish-options-android.supply"));
  fireEvent.change(view.getByTestId("store-publish-option-android.supply-changelog"), {
    target: { value: "Bug fixes" },
  });
  fireEvent.click(view.getByTestId("store-publish-action-android.supply"));
  await waitFor(() =>
    expect(state.client.runStoreAction).toHaveBeenCalledWith({
      cwd: "/proj",
      target: "mobile",
      actionId: "android.supply",
      parameters: { track: "internal", releaseStatus: "draft", changelog: "Bug fixes" },
    }),
  );
});

test("release tools previews and confirms a missing screenshot starter", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="ios" onBack={vi.fn()} />,
  );
  await waitFor(() =>
    expect(view.getByTestId("store-publish-tools-anchor-screenshots")).toBeTruthy(),
  );
  fireEvent.click(view.getByTestId("store-publish-tools-anchor-screenshots"));
  await waitFor(() => expect(view.getByTestId("store-publish-scaffold-ios-snapfile")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-scaffold-ios-snapfile"));
  expect(view.getByTestId("store-publish-scaffold-preview")).toBeTruthy();
  expect(state.client.writeScreenshotScaffold).not.toHaveBeenCalled();
  fireEvent.click(view.getByTestId("store-publish-scaffold-confirm"));
  await waitFor(() =>
    expect(state.client.writeScreenshotScaffold).toHaveBeenCalledWith({
      cwd: "/proj",
      scaffoldId: "ios-snapfile",
    }),
  );
});

test("release tools prefers the host-advertised catalog", async () => {
  state.client.listStoreActions.mockResolvedValue({
    registryVersion: 1,
    actions: [
      {
        id: "ios.deliver",
        targets: ["mobile"],
        group: "Upload",
        label: "Ship to App Store",
        summary: "Host-owned summary.",
        parameters: [],
        requiredParameters: [],
        risk: "reversible",
      },
    ],
    requestId: "r9",
  });
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="ios" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByText("Ship to App Store")).toBeTruthy());
  expect(view.queryByTestId("store-publish-action-android.supply")).toBeNull();
});

test("release tools saves iOS signing credentials", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="ios" onBack={vi.fn()} />,
  );
  await waitFor(() =>
    expect(view.getByTestId("store-publish-tools-anchor-code-signing")).toBeTruthy(),
  );
  fireEvent.click(view.getByTestId("store-publish-tools-anchor-code-signing"));
  await waitFor(() => expect(view.getByTestId("store-publish-signing-repo-input")).toBeTruthy());
  fireEvent.change(view.getByTestId("store-publish-signing-repo-input"), {
    target: { value: '{"url":"git@example.com:certs.git","branch":"main"}' },
  });
  fireEvent.click(view.getByTestId("store-publish-signing-repo-save"));
  await waitFor(() =>
    expect(state.client.saveStoreSigningCredential).toHaveBeenCalledWith({
      cwd: "/proj",
      kind: "signing-repo",
      credential: '{"url":"git@example.com:certs.git","branch":"main"}',
    }),
  );
});

test("desktop reports a failed host result", async () => {
  state.client.runDesktopRelease.mockResolvedValue({
    status: "failed",
    message: "Upload rejected",
    requestId: "failed",
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-desktop-run")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-desktop-ack"));
  fireEvent.click(view.getByTestId("store-publish-desktop-run"));
  await waitFor(() => expect(view.getByText("Publishing failed")).toBeTruthy());
});

test("desktop retries inspection after an inspection failure", async () => {
  state.client.inspectDesktopRelease
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({
      status: "ready",
      reason: null,
      nextStep: null,
      configPath: "builder.yml",
      requestId: "again",
    });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-desktop-inspect-retry")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-desktop-inspect-retry"));
  await waitFor(() => expect(view.getByText("Ready")).toBeTruthy());
  expect(state.client.inspectDesktopRelease).toHaveBeenCalledTimes(2);
});

test("desktop disables duplicate submissions before the first render settles", async () => {
  let resolve: ((value: unknown) => void) | undefined;
  state.client.runDesktopRelease.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-desktop-run")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-desktop-ack"));
  const run = view.getByTestId("store-publish-desktop-run");
  fireEvent.click(run);
  fireEvent.click(run);
  expect(state.client.runDesktopRelease).toHaveBeenCalledTimes(1);
  resolve?.({ status: "completed", message: "done", requestId: "once" });
});

test("custom scripts report unknown outcomes and require an explicit re-check", async () => {
  state.client.runPublishScript.mockRejectedValue(new Error("timeout"));
  const view = render(<CustomScriptPanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-script-run")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-script-ack"));
  fireEvent.click(view.getByTestId("store-publish-script-run"));
  await waitFor(() => expect(view.getByText(/result is unknown/)).toBeTruthy());
  expect(view.getByText(/I checked the destination/)).toBeTruthy();
});

test("custom script selection is locked while running", async () => {
  let resolve: ((value: unknown) => void) | undefined;
  state.client.runPublishScript.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const view = render(<CustomScriptPanel serverId="s1" cwd="/proj" />);
  await waitFor(() => expect(view.getByTestId("store-publish-script-run")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-script-ack"));
  fireEvent.click(view.getByTestId("store-publish-script-run"));
  expect(view.getByTestId("store-publish-script-seed").getAttribute("aria-disabled")).toBe("true");
  resolve?.({ status: "completed", message: "done", requestId: "locked" });
});

test("custom publish explains when the host is disconnected", () => {
  const original = state.client;
  (state as unknown as { client: null }).client = null;
  const view = render(<CustomScriptPanel serverId="s1" cwd="/proj" />);
  expect(view.getByText("Connect to publish")).toBeTruthy();
  (state as unknown as { client: typeof original }).client = original;
});

test("release tools exposes every group and keeps each group's actions reachable", async () => {
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="android" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-tools-anchor-upload")).toBeTruthy());
  expect(view.getByText("Send a build to the store for processing.")).toBeTruthy();

  fireEvent.click(view.getByTestId("store-publish-tools-anchor-quality-checks"));
  await waitFor(() =>
    expect(view.getByTestId("store-publish-action-android.validate_credentials")).toBeTruthy(),
  );

  fireEvent.click(view.getByTestId("store-publish-tools-anchor-versioning"));
  await waitFor(() =>
    expect(view.getByTestId("store-publish-action-android.track_version_codes")).toBeTruthy(),
  );
  // The upload action is out of view in the other group but still one click away.
  expect(view.queryByTestId("store-publish-action-android.supply")).toBeNull();
  fireEvent.click(view.getByTestId("store-publish-tools-anchor-upload"));
  await waitFor(() => expect(view.getByTestId("store-publish-action-android.supply")).toBeTruthy());
});

test("desktop release summarises the build targets, host and destination", async () => {
  state.client.inspectDesktopRelease.mockResolvedValue({
    status: "ready",
    reason: null,
    nextStep: null,
    configPath: "electron-builder.yml",
    hostPlatform: "win32",
    targets: [{ id: "win", supported: true, detail: null }],
    signing: { configured: true, detail: "Signing credentials are present." },
    publish: { provider: null, opaque: false },
    outputDir: "dist",
    requestId: "r3",
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" optionsSupported />);
  await waitFor(() =>
    expect(view.getByText("Build Windows installers on this Windows PC")).toBeTruthy(),
  );
  expect(view.getByText(/No upload destination selected/)).toBeTruthy();
});

test("desktop release summary names the upload destination", async () => {
  state.client.inspectDesktopRelease.mockResolvedValue({
    status: "ready",
    reason: null,
    nextStep: null,
    configPath: "electron-builder.yml",
    hostPlatform: "darwin",
    targets: [{ id: "mac", supported: true, detail: null }],
    signing: { configured: true, detail: "Signing credentials are present." },
    publish: { provider: "github", opaque: false },
    outputDir: "dist",
    requestId: "r3",
  });
  const view = render(<DesktopReleasePanel serverId="s1" cwd="/proj" optionsSupported />);
  await waitFor(() => expect(view.getByText("Build macOS installers on this Mac")).toBeTruthy());
  expect(view.getByText("Uploads the installers to GitHub Releases.")).toBeTruthy();
});

test("external TestFlight groups require notes and a truthful review confirmation", async () => {
  state.client.listStoreActions.mockResolvedValue({
    registryVersion: 2,
    actions: [
      {
        id: "ios.pilot",
        platform: "ios",
        targets: ["mobile"],
        group: "TestFlight",
        label: "Distribute to TestFlight",
        summary: "Uploads to TestFlight",
        parameters: ["changelog", "groups", "testers"],
        requiredParameters: [],
        risk: "reversible",
      },
    ],
  });
  const view = render(
    <ReleaseToolsPage serverId="s1" cwd="/proj" platform="ios" onBack={vi.fn()} />,
  );
  await waitFor(() => expect(view.getByTestId("store-publish-options-ios.pilot")).toBeTruthy());
  fireEvent.click(view.getByTestId("store-publish-options-ios.pilot"));
  expect(view.queryByTestId("store-publish-option-ios.pilot-testers")).toBeNull();
  fireEvent.change(view.getByTestId("store-publish-option-ios.pilot-groups"), {
    target: { value: "QA, Beta" },
  });
  expect((view.getByTestId("store-publish-action-ios.pilot") as HTMLButtonElement).disabled).toBe(
    true,
  );
  expect(
    view.getByText(
      "Add What to Test notes in Changelog before distributing to external TestFlight groups.",
    ),
  ).toBeTruthy();
  fireEvent.change(view.getByTestId("store-publish-option-ios.pilot-changelog"), {
    target: { value: "Test the home screen" },
  });
  fireEvent.click(view.getByTestId("store-publish-action-ios.pilot"));
  expect(state.client.runStoreAction).not.toHaveBeenCalled();
  expect(view.getByText(/may send it to Apple for Beta App Review/)).toBeTruthy();
  fireEvent.click(view.getByTestId("store-publish-action-confirm"));
  await waitFor(() =>
    expect(state.client.runStoreAction).toHaveBeenCalledExactlyOnceWith({
      cwd: "/proj",
      target: "mobile",
      actionId: "ios.pilot",
      parameters: { groups: ["QA", "Beta"], changelog: "Test the home screen" },
    }),
  );
});
