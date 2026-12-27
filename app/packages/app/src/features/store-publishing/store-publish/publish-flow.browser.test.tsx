import { createRegistriesRoot } from "@/core-actions/testing";
import React, { act } from "react";

import { beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { page, userEvent } from "vitest/browser";
import { StorePublishButton, StorePublishPanel, StorePublishSheet } from "./index";

// Components read copy through the real i18n instance.
void i18n;

const fixture = vi.hoisted(() => ({
  inspect: vi.fn(),
  publish: vi.fn(),
  client: {} as Record<string, unknown>,
  staticInspection: true,
  configConsent: false,
  permissions: ["publish.manage"] as string[],
  publishAllowed: true,
}));
fixture.client = {
  inspectStoreRelease: fixture.inspect,
  runStoreRelease: fixture.publish,
  installStoreTool: vi.fn(),
  saveStoreCredential: vi.fn(),
  saveStoreAppIdentity: vi.fn(),
  grantStoreProjectCodeConsent: vi.fn(),
};
const modalStyle = { width: "100%", maxWidth: 560 };
const panelHostStyle = { height: 800, display: "flex" } as const;
const closeDeniedSheet = () => undefined;

vi.mock("../setup-assistant", () => ({ SetupAssistantRow: () => null }));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHosts: () => [],
}));
vi.mock("@/stores/session-store", () => ({
  getSessionAgentBase: () => null,
  selectAgentTimelineState: () => null,
  useSessionStore: (selector: (value: unknown) => unknown) =>
    selector({
      sessions: {
        s1: {
          serverInfo: {
            permissions: fixture.permissions,
            features: {
              storePublish: true,
              publishAllowed: fixture.publishAllowed,
              storePublishStaticInspection: fixture.staticInspection,
              storePublishConfigConsent: fixture.configConsent,
              storePublishActions: false,
            },
          },
        },
      },
    }),
}));
vi.mock("@/components/adaptive-modal-sheet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/adaptive-modal-sheet")>()),
  AdaptiveTextInput: (await import("@/components/adaptive-text-input")).AdaptiveTextInput,
  AdaptiveModalSheet: ({
    children,
    visible,
    testID,
    footer,
  }: {
    children: React.ReactNode;
    visible?: boolean;
    testID?: string;
    footer?: React.ReactNode;
  }) =>
    visible ? (
      <div data-testid={testID} style={modalStyle}>
        {children}
        {footer}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  useDropdownMenuClose: () => () => {},
  DropdownMenuSeparator: () => <hr />,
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

const readyPlan = {
  platform: "android",
  status: "ready",
  reason: null,
  nextStep: null,
  confirmLabel: "Make release",
  steps: [{ id: "build", title: "Build signed release", detail: "Builds and uploads the app." }],
  source: {
    githubConnected: true,
    branch: "main",
    dirty: false,
    unpushed: 0,
    branches: ["main", "release"],
  },
  prerequisites: [
    {
      id: "app-identity",
      label: "App identity",
      status: "satisfied",
      detail: "Ready",
      fix: null,
      docUrl: null,
      install: null,
    },
  ],
  requestId: "browser-ready",
};

function mount(width: number) {
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.margin = "0";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  return { container, root };
}

beforeEach(() => {
  fixture.permissions = ["publish.manage"];
  fixture.publishAllowed = true;
  fixture.configConsent = false;
});

test.each([320, 1200])(
  "Publish renders no button or sheet without permission at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    fixture.inspect.mockReset();
    fixture.publish.mockReset();
    const { container, root } = mount(width);
    try {
      for (const denial of ["missing grant", "disabled policy"]) {
        fixture.permissions = denial === "missing grant" ? ["workspace.write"] : ["publish.manage"];
        fixture.publishAllowed = denial !== "disabled policy";
        await act(async () =>
          root.render(
            // The app's sheet hosts add their own elements around the tree, so count inside it.
            <div data-testid="denied">
              <StorePublishButton serverId="s1" cwd="/denied-browser" />
              <StorePublishSheet serverId="s1" cwd="/denied-browser" onClose={closeDeniedSheet} />
            </div>,
          ),
        );
        expect(container.querySelector('[data-testid="denied"]')?.childElementCount).toBe(0);
      }
      expect(fixture.inspect).not.toHaveBeenCalled();
      expect(fixture.publish).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([390, 1280])(
  "Publish shows prepared setup immediately and refreshes in place at %ipx",
  async (width) => {
    fixture.staticInspection = true;
    const missingIdentity = {
      ...readyPlan,
      status: "manual",
      prerequisites: [
        {
          ...readyPlan.prerequisites[0],
          status: "missing",
          detail: "Add an app ID",
          fix: "Save the app ID",
        },
      ],
    };
    fixture.inspect.mockReset().mockResolvedValue(missingIdentity);
    fixture.publish.mockReset();
    let finish!: (value: typeof readyPlan) => void;
    const pending = new Promise<typeof readyPlan>((resolve) => {
      finish = resolve;
    });
    await page.viewport(width, 900);
    const { container, root } = mount(width);
    const render = (visible: boolean) =>
      root.render(
        <StorePublishSheet
          serverId="s1"
          cwd={`/prepared-setup-${width}`}
          visible={visible}
          onClose={vi.fn()}
        />,
      );
    try {
      await act(async () => render(false));
      await vi.waitFor(() => expect(fixture.inspect).toHaveBeenCalledOnce());
      fixture.inspect.mockReturnValueOnce(pending);
      await act(async () => render(true));
      await expect.element(page.getByTestId("store-publish-identity-input")).toBeVisible();
      expect(container.querySelector('[data-testid="store-publish-setup-loading"]')).toBeNull();
      expect(container.textContent).toContain("Showing the last check");
      await expect.element(page.getByTestId("store-publish-review")).toBeDisabled();
      await page.getByTestId("store-publish-identity-input").fill("com.example.kept");
      await act(async () => render(false));
      await act(async () => render(true));
      expect(fixture.inspect).toHaveBeenCalledTimes(2);
      await expect
        .element(page.getByTestId("store-publish-identity-input"))
        .toHaveValue("com.example.kept");
      await act(async () => finish(readyPlan));
      await expect.element(page.getByTestId("store-publish-review")).toBeEnabled();
      expect(container.textContent).toContain("Ready to publish");
      fixture.inspect.mockReturnValueOnce(new Promise(() => undefined));
      await act(async () => render(false));
      await act(async () => render(true));
      expect(container.textContent).toContain("prepared-setup");
      expect(container.textContent).toContain("Showing the last check");
      expect(container.querySelector('[data-testid="store-publish-setup-loading"]')).toBeNull();
      await expect.element(page.getByTestId("store-publish-review")).toBeDisabled();
      expect(fixture.publish).not.toHaveBeenCalled();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test.each([320, 900])(
  "hosts without the consent capability keep the previous automatic read at %ipx",
  async (width) => {
    fixture.staticInspection = true;
    fixture.inspect.mockReset().mockImplementation(async (input) =>
      input.allowProjectCode
        ? readyPlan
        : {
            ...readyPlan,
            status: "manual",
            configurationExecutionRequired: true,
            prerequisites: [
              {
                ...readyPlan.prerequisites[0],
                status: "manual",
                detail: "Executable project configuration has not been read.",
              },
            ],
          },
    );
    await page.viewport(width, 760);
    const { container, root } = mount(width);
    try {
      await act(async () =>
        root.render(<StorePublishButton serverId="s1" cwd={`/project-dynamic-${width}`} />),
      );
      await vi.waitFor(() => expect(fixture.inspect).toHaveBeenCalled());
      expect(fixture.inspect.mock.calls.every(([input]) => !input.allowProjectCode)).toBe(true);
      await act(async () => page.getByTestId("store-publish-button").click());
      await vi.waitFor(() => expect(container.textContent).toContain("Ready to publish"));
      expect(container.textContent).not.toContain("Read project configuration");
      expect(container.querySelector('[data-testid="store-publish-identity-input"]')).toBeNull();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      page.getByTestId("store-publish-review").element().scrollIntoView({ block: "center" });
      await page.screenshot({
        path: `../../../../../../../output/security-fixes-20261003/configuration-${width}.png`,
        fullPage: true,
      });
      expect(fixture.inspect.mock.calls.filter(([input]) => input.allowProjectCode)).toHaveLength(
        1,
      );
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test("opening Publish asks before reading dynamic configuration at 560px", async () => {
  fixture.staticInspection = true;
  fixture.configConsent = true;
  fixture.inspect.mockReset().mockImplementation(async (input) =>
    input.allowProjectCode
      ? { ...readyPlan, projectCodeConsent: { status: "granted", configHash: "hash" } }
      : {
          ...readyPlan,
          status: "manual",
          configurationExecutionRequired: true,
          projectCodeConsent: { status: "required", configHash: "hash" },
          // A host that needs consent leaves the app identity unchecked.
          prerequisites: [
            {
              ...readyPlan.prerequisites[0],
              status: "manual",
              detail: "Executable project configuration has not been read.",
            },
          ],
        },
  );
  const grant = fixture.client.grantStoreProjectCodeConsent as ReturnType<typeof vi.fn>;
  grant.mockReset().mockResolvedValue({
    status: "saved",
    configHash: "hash",
    message: "Saved",
    requestId: "consent",
  });
  await page.viewport(560, 760);
  const { container, root } = mount(560);
  try {
    await act(async () => root.render(<StorePublishButton serverId="s1" cwd="/project-consent" />));
    expect(fixture.inspect.mock.calls.every(([input]) => !input.allowProjectCode)).toBe(true);
    await act(async () => page.getByTestId("store-publish-button").click());
    await vi.waitFor(() =>
      expect(container.textContent).toContain("Read this project's configuration?"),
    );
    expect(container.textContent).toContain("Read configuration");
    expect(fixture.inspect.mock.calls.every(([input]) => !input.allowProjectCode)).toBe(true);
    await act(async () => page.getByTestId("store-publish-consent").click());
    await vi.waitFor(() => expect(container.textContent).toContain("Ready to publish"));
    expect(grant).toHaveBeenCalledWith({ cwd: "/project-consent", configHash: "hash" });
    expect(fixture.inspect.mock.calls.at(-1)?.[0].allowProjectCode).toBe(true);
  } finally {
    fixture.configConsent = false;
    act(() => root.unmount());
    container.remove();
  }
});

test("legacy host configuration is checked automatically when Publish opens", async () => {
  fixture.staticInspection = false;
  fixture.inspect.mockReset().mockResolvedValue(readyPlan);
  const { container, root } = mount(560);
  try {
    await act(async () =>
      root.render(<StorePublishButton serverId="s1" cwd="/project-legacy-opening" />),
    );
    expect(fixture.inspect).not.toHaveBeenCalled();
    await act(async () => page.getByTestId("store-publish-button").click());
    await vi.waitFor(() => expect(container.textContent).toContain("Ready to publish"));
    expect(fixture.inspect).toHaveBeenCalledOnce();
    expect(fixture.inspect.mock.calls[0][0].allowProjectCode).toBe(true);
    expect(container.textContent).not.toContain("Read project configuration");
  } finally {
    fixture.staticInspection = true;
    act(() => root.unmount());
    container.remove();
  }
});

test("retained Publish sheet evaluates once per opening and does not retry failed checks by rendering", async () => {
  fixture.inspect.mockReset().mockResolvedValue(readyPlan);
  const { container, root } = mount(560);
  const render = (visible: boolean) =>
    root.render(
      <StorePublishSheet
        serverId="s1"
        cwd="/project-retained-opening"
        visible={visible}
        onClose={vi.fn()}
      />,
    );
  try {
    await act(async () => render(false));
    await vi.waitFor(() => expect(fixture.inspect).toHaveBeenCalledOnce());
    expect(fixture.inspect.mock.calls[0][0].allowProjectCode).toBeUndefined();
    await act(async () => render(true));
    await vi.waitFor(() => expect(container.textContent).toContain("Ready to publish"));
    await act(async () => render(true));
    expect(fixture.inspect).toHaveBeenCalledTimes(2);
    await act(async () => render(false));
    fixture.inspect.mockRejectedValueOnce(new Error("offline"));
    await act(async () => render(true));
    await expect.element(page.getByTestId("store-publish-retry")).toBeVisible();
    await act(async () => render(true));
    expect(fixture.inspect).toHaveBeenCalledTimes(3);
    await act(async () => page.getByTestId("store-publish-retry").click());
    await vi.waitFor(() => expect(container.textContent).toContain("Ready to publish"));
    expect(fixture.inspect).toHaveBeenCalledTimes(4);
    expect(fixture.inspect.mock.calls.slice(1).every(([input]) => input.allowProjectCode)).toBe(
      true,
    );
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test.each([320, 560])(
  "publish surface fits %ipx and shows GitHub branch choices directly",
  async (width) => {
    fixture.inspect.mockResolvedValue(readyPlan);
    fixture.publish.mockResolvedValue({
      platform: "android",
      status: "completed",
      message: "Uploaded as an internal draft.",
      requestId: "browser-publish",
    });
    await page.viewport(width, 700);
    const { container, root } = mount(width);
    try {
      await act(async () => root.render(<StorePublishButton serverId="s1" cwd="/project" />));
      await act(async () => page.getByTestId("store-publish-button").click());
      await act(async () => Promise.resolve());
      expect(container.textContent).toContain("Where do you want to publish?");
      expect(container.textContent).toContain("Build from");
      expect(container.textContent).toContain("A different branch");
      expect(container.textContent).not.toContain("Advanced settings");
      expect(container.textContent).not.toContain("technical details");
      expect(container.textContent).not.toContain("public URL");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      for (const control of container.querySelectorAll<HTMLElement>("button, [role=button]")) {
        expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
      }
      await page.screenshot({
        path: `../../../../../../../output/ui-main-20260921/publish-deploy-round-3/current/publish-setup-review-component-${width}.png`,
        fullPage: true,
      });
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

const LONG_BRANCH = "feature/a-very-long-branch-name-that-cannot-fit-on-one-phone-line-2026";

test.each([
  { name: "a short branch", branch: "main", shown: "main", truncated: false },
  { name: "a long branch", branch: LONG_BRANCH, shown: LONG_BRANCH, truncated: true },
  { name: "no branch", branch: null, shown: "Choose a branch", truncated: false },
])("the branch selector shows $name at phone width", async ({ name, branch, shown, truncated }) => {
  fixture.inspect.mockResolvedValue({
    ...readyPlan,
    source: { ...readyPlan.source, branch, branches: ["main", "release", LONG_BRANCH] },
  });
  await page.viewport(320, 700);
  const { container, root } = mount(320);
  try {
    // The model remembers the chosen source per folder, so each case gets its own folder.
    await act(async () =>
      root.render(<StorePublishButton serverId="s1" cwd={`/project-branch-${name}`} />),
    );
    await act(async () => page.getByTestId("store-publish-button").click());
    await act(async () => page.getByTestId("store-publish-source-branch").click());
    const trigger = page.getByTestId("store-publish-branch-trigger");
    await expect.element(trigger).toHaveTextContent(shown);
    const label = [...trigger.element().querySelectorAll<HTMLElement>("*")].find(
      (element) => element.textContent === shown,
    )!;
    // A zero flex basis still draws on web, but collapses the name to nothing on phones.
    expect(getComputedStyle(label).flexBasis).toBe("auto");
    expect(label.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(label.scrollWidth > label.clientWidth).toBe(truncated);
    expect(trigger.element().getBoundingClientRect().right).toBeLessThanOrEqual(321);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test("keyboard activates the single primary Publish action after readiness", async () => {
  fixture.inspect.mockResolvedValue(readyPlan);
  fixture.publish.mockResolvedValue({
    platform: "android",
    status: "completed",
    message: "Uploaded as an internal draft.",
    requestId: "keyboard-publish",
  });
  await page.viewport(560, 700);
  const { container, root } = mount(560);
  try {
    await act(async () => root.render(<StorePublishButton serverId="s1" cwd="/project" />));
    await act(async () => page.getByTestId("store-publish-button").click());
    await act(async () => Promise.resolve());
    await act(async () => page.getByTestId("store-publish-review").click());
    const publish = page.getByTestId("store-publish-confirm");
    await expect(publish).toHaveTextContent("Upload draft");
    publish.element().focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() =>
      expect(fixture.publish).toHaveBeenCalledWith({
        cwd: "/project",
        platform: "android",
        sourceChoice: "current-tree",
      }),
    );
    expect(container.textContent).toContain("Uploaded successfully");
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test.each([320, 560])(
  "release choices fit %ipx and production needs keyboard confirmation",
  async (width) => {
    fixture.inspect.mockImplementation(async (input) => ({
      ...readyPlan,
      release: {
        ...(input.androidRelease ?? { track: "internal", releaseStatus: "draft" }),
        appIdentifier: "net.example.app",
        versionName: "2.0.0",
        versionCode: 42,
        versionCodeWillIncrement: true,
      },
    }));
    fixture.publish.mockClear();
    await page.viewport(width, 850);
    const { container, root } = mount(width);
    try {
      await act(async () =>
        root.render(<StorePublishButton serverId="s1" cwd={`/release-${width}`} />),
      );
      await act(async () => page.getByTestId("store-publish-button").click());
      await act(async () => page.getByTestId("store-publish-review").click());
      await act(async () => page.getByTestId("store-publish-track-production").click());
      await act(async () => page.getByTestId("store-publish-status-completed").click());
      await expect(page.getByTestId("store-publish-confirm")).toBeDisabled();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      for (const control of container.querySelectorAll<HTMLElement>(
        "button, [role=radio], [role=checkbox]",
      )) {
        expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
      }
      await page.screenshot({
        path: `../../../../../../../output/ui-main-20260921/publish-deploy-round-3/current/publish-release-component-${width}.png`,
        fullPage: true,
      });
      page.getByTestId("store-publish-public-ack").element().focus();
      await userEvent.keyboard("{Enter}");
      await expect(page.getByTestId("store-publish-confirm")).toBeEnabled();
      expect(fixture.publish).not.toHaveBeenCalled();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test("real source radios: single tab stop, ArrowDown moves selection + focus, Space keeps (Home/End covered by the radio-keyboard unit test)", async () => {
  fixture.inspect.mockResolvedValue(readyPlan);
  await page.viewport(560, 700);
  const { container, root } = mount(560);
  try {
    await act(async () => root.render(<StorePublishButton serverId="s1" cwd="/project" />));
    await act(async () => page.getByTestId("store-publish-button").click());
    await act(async () => Promise.resolve());

    const current = page.getByTestId("store-publish-source-current");
    const branch = page.getByTestId("store-publish-source-branch");
    await expect.element(current).toBeVisible();
    await expect.element(current).toHaveAttribute("role", "radio");
    const checked = container.querySelector<HTMLElement>(
      '[data-testid^="store-publish-source-"][aria-checked="true"]',
    );
    expect(checked).not.toBeNull();
    const first = checked?.dataset.testid === "store-publish-source-branch" ? branch : current;
    const other = first === current ? branch : current;
    // Single tab stop: only the checked source is tabbable.
    expect(first.element().getAttribute("tabindex")).toBe("0");
    expect(other.element().getAttribute("tabindex")).toBe("-1");

    first.element().focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(other).toHaveAttribute("aria-checked", "true");
    expect(document.activeElement).toBe(other.element());
    expect(other.element().getAttribute("tabindex")).toBe("0");

    // Space keeps the newly focused option selected.
    await userEvent.keyboard(" ");
    await expect.element(other).toHaveAttribute("aria-checked", "true");
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test.each([
  { platform: "android", width: 320 },
  { platform: "android", width: 1280 },
  { platform: "ios", width: 320 },
  { platform: "ios", width: 1280 },
])(
  "$platform setup keeps fastlane first and identity input actionable at $width px",
  async ({ platform, width }) => {
    const plan = {
      ...readyPlan,
      platform,
      status: "manual",
      prerequisites: [
        {
          id: "app-identity",
          label: "App identity",
          status: "missing",
          detail: "This project needs an app ID before it can publish.",
          fix: "Enter an app ID such as com.example.app.",
          docUrl: null,
          install: null,
        },
        {
          id: "credentials",
          label: "Store credentials",
          status: "missing",
          detail: "Connect the store key.",
          fix: "Save the store key.",
          docUrl: null,
          install: null,
        },
        {
          id: "fastlane",
          label: "fastlane",
          status: "missing",
          detail: "The upload tool, fastlane, is not installed on this computer.",
          fix: "Install fastlane once, then check again.",
          docUrl: null,
          install: null,
        },
        { ...readyPlan.prerequisites[0], id: "build-tools", label: "Build tools" },
      ],
    };
    fixture.inspect.mockReset().mockResolvedValue(plan);
    await page.viewport(width, 900);
    const { container, root } = mount(width);
    const requirementIds = () =>
      Array.from(container.querySelectorAll('[data-testid^="store-publish-prereq-"]')).map((row) =>
        row.getAttribute("data-testid")?.replace("store-publish-prereq-", ""),
      );
    try {
      await act(async () =>
        root.render(
          <StorePublishButton serverId="s1" cwd={`/project-setup-${platform}-${width}`} />,
        ),
      );
      await act(async () => page.getByTestId("store-publish-button").click());
      if (platform === "ios") {
        await page.getByTestId("store-publish-platform-ios").click();
      }
      const input = page.getByTestId("store-publish-identity-input");
      await expect.element(input).toBeVisible();
      expect(requirementIds()).toEqual(["fastlane", "app-identity", "credentials"]);
      expect(plan.prerequisites.map((item) => item.id)).toEqual([
        "app-identity",
        "credentials",
        "fastlane",
        "build-tools",
      ]);
      await input.fill("not an app id");
      await expect.element(page.getByTestId("store-publish-identity-save")).toBeDisabled();
      expect(container.textContent).toContain("app ID");
      await page.getByTestId("store-publish-recheck").click();
      await expect.element(page.getByTestId("store-publish-recheck")).toBeEnabled();
      expect(requirementIds()).toEqual(["fastlane", "app-identity", "credentials"]);
      await expect.element(input).toHaveValue("not an app id");
      fixture.inspect.mockResolvedValue({
        ...plan,
        prerequisites: plan.prerequisites.map((item) =>
          item.id === "fastlane" ? Object.assign({}, item, { status: "satisfied" }) : item,
        ),
      });
      await page.getByTestId("store-publish-recheck").click();
      await expect
        .element(page.getByTestId("store-publish-prereq-fastlane"))
        .not.toBeInTheDocument();
      expect(requirementIds()).toEqual(["app-identity", "credentials"]);
      await expect.element(input).toHaveValue("not an app id");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test.each([280, 1200])("shows Publish inline as an Explorer tab at %ipx", async (width) => {
  fixture.inspect.mockReset().mockResolvedValue(readyPlan);
  fixture.publish.mockReset();
  await page.viewport(width, 900);
  const { container, root } = mount(width);
  try {
    await act(async () =>
      root.render(
        <div style={panelHostStyle}>
          <StorePublishPanel serverId="s1" cwd={`/explorer-tab-${width}`} active />
        </div>,
      ),
    );
    await expect.element(page.getByTestId("store-publish-panel")).toBeVisible();
    await expect.element(page.getByTestId("store-publish-review")).toBeEnabled();
    // Inline: no dialog and no close action of its own.
    expect(container.querySelector('[data-testid="store-publish-sheet"]')).toBeNull();
    expect(container.querySelector('[data-testid="store-publish-done"]')).toBeNull();
    expect(container.scrollWidth).toBeLessThanOrEqual(width);
    expect(fixture.publish).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("hides the inline Publish panel when publishing is not permitted", async () => {
  fixture.permissions = [];
  fixture.inspect.mockReset().mockResolvedValue(readyPlan);
  const { container, root } = mount(600);
  try {
    await act(async () =>
      root.render(<StorePublishPanel serverId="s1" cwd="/explorer-tab-denied" active />),
    );
    expect(container.querySelector('[data-testid="store-publish-panel"]')).toBeNull();
    expect(fixture.inspect).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([300, 1200])(
  "Explorer tab goes from setup to review to a result inline at %ipx",
  async (width) => {
    fixture.inspect.mockReset().mockResolvedValue(readyPlan);
    fixture.publish.mockReset().mockResolvedValue({
      platform: "android",
      status: "completed",
      message: "Uploaded as an internal draft.",
      requestId: `panel-publish-${width}`,
    });
    await page.viewport(width, 900);
    const { container, root } = mount(width);
    const fit = () => expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    try {
      await act(async () =>
        root.render(
          <div style={panelHostStyle}>
            <StorePublishPanel serverId="s1" cwd={`/panel-flow-${width}`} active />
          </div>,
        ),
      );
      const review = page.getByTestId("store-publish-review");
      await expect.element(review).toBeEnabled();
      expect(container.textContent).toContain("Ready to publish");
      fit();
      await page.screenshot({
        path: `../../../../../../../output/publish-explorer-tab-20261107/panel-ready-${width}.png`,
      });
      await act(async () => review.click());
      const confirm = page.getByTestId("store-publish-confirm");
      await expect.element(confirm).toBeEnabled();
      expect(fixture.publish).not.toHaveBeenCalled();
      fit();
      await page.screenshot({
        path: `../../../../../../../output/publish-explorer-tab-20261107/panel-review-${width}.png`,
      });
      await act(async () => confirm.click());
      await vi.waitFor(() => expect(container.textContent).toContain("Uploaded successfully"));
      expect(fixture.publish).toHaveBeenCalledOnce();
      // The tab has no dialog to dismiss, so there is no Done action; "another" returns to setup.
      expect(container.querySelector('[data-testid="store-publish-done"]')).toBeNull();
      fit();
      await page.screenshot({
        path: `../../../../../../../output/publish-explorer-tab-20261107/panel-result-${width}.png`,
      });
      await act(async () => page.getByTestId("store-publish-update").click());
      await expect.element(page.getByTestId("store-publish-review")).toBeVisible();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);
