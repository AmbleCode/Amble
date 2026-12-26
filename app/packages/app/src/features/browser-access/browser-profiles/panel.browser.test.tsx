import { createElement, type ElementType } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { cleanup, waitFor, fireEvent } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { BrowserProfilesPanel } from "./panel";
import { i18n } from "@/i18n/i18next";
import { RetainedPanelActivity } from "@/components/retained-panel";
import type {
  BrowserIdentity,
  BrowserProfilesBridge,
  BrowserProfilesRequest,
  BrowserProfilesResponse,
} from "./contracts";

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

const appearance = vi.hoisted(() => ({ mode: "dark" as "dark" | "light", compact: false }));
const confirmations = vi.hoisted(() => ({
  review: vi.fn(async (_input?: { title: string; message: string }) => true),
}));
vi.mock("@/desktop/host", async (original) => ({
  ...(await original<typeof import("@/desktop/host")>()),
  getDesktopHost: () => null,
  isElectronRuntime: () => false,
  isElectronRuntimeMac: () => false,
}));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: (input: { title: string; message: string }) => confirmations.review(input),
}));
vi.mock("@/constants/layout", async (original) => {
  try {
    return {
      ...(await original<typeof import("@/constants/layout")>()),
      useIsCompactFormFactor: () => appearance.compact,
    };
  } catch (error) {
    console.error(
      "[browser-profiles mock: constants/layout original]",
      error instanceof Error
        ? {
            name: error.name.slice(0, 80),
            message: error.message.slice(0, 1000),
            stack: error.stack
              ?.split("\n")
              .slice(0, 3)
              .map((line) => line.slice(0, 300))
              .join("\n"),
          }
        : String(error).slice(0, 1000),
    );
    throw error;
  }
});
vi.mock("react-native-unistyles", async () => {
  try {
    const themes = await import("@/styles/theme");
    const theme = () => (appearance.mode === "dark" ? themes.darkTheme : themes.lightTheme);
    return {
      useUnistyles: () => ({
        theme: theme(),
        rt: { insets: { top: 0, bottom: 0, left: 0, right: 0 } },
      }),
      UnistylesRuntime: {
        get themeName() {
          return appearance.mode;
        },
      },
      withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
        function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
          return createElement(Component, {
            ...props,
            ...mapping?.(theme()),
            ...uniProps?.(theme()),
          });
        },
      StyleSheet: {
        create: (styles: Record<string, unknown> | ((value: Theme) => Record<string, unknown>)) =>
          typeof styles === "function"
            ? new Proxy({}, { get: (_target, key) => Reflect.get(styles(theme()), key) })
            : styles,
      },
    };
  } catch (error) {
    console.error(
      "[browser-profiles mock: react-native-unistyles]",
      error instanceof Error
        ? {
            name: error.name.slice(0, 80),
            message: error.message.slice(0, 1000),
            stack: error.stack
              ?.split("\n")
              .slice(0, 3)
              .map((line) => line.slice(0, 300))
              .join("\n"),
          }
        : String(error).slice(0, 1000),
    );
    throw error;
  }
});

afterEach(() => {
  cleanup();
  appearance.mode = "dark";
  appearance.compact = false;
  confirmations.review.mockReset().mockResolvedValue(true);
});
const initial: BrowserIdentity[] = [
  {
    id: "default",
    name: "Default",
    color: null,
    partition: "persist:paseo-browser",
    activeTabs: 0,
  },
  {
    id: "customer",
    name: "Customer account with a long descriptive name for staging",
    color: "sky",
    partition: "persist:customer",
    activeTabs: 0,
  },
];

const reviewFrameStyles = {
  dark: { width: 720, padding: 16, background: darkTheme.colors.surface1 },
  light: { width: 360, padding: 16, background: lightTheme.colors.surface1 },
};

function frameStyleFor(width: number) {
  return { ...reviewFrameStyles.dark, width: width - 32 };
}

function retainedSwitchTarget(replaceGuest: () => Promise<void>) {
  return { browserId: "browser", currentProfileId: "default", isCurrent: () => true, replaceGuest };
}

function fixture() {
  let profiles = [...initial];
  let fail = false;
  const request = vi.fn(async (input: BrowserProfilesRequest): Promise<BrowserProfilesResponse> => {
    if (input.action === "list") return { ok: true, data: { kind: "profiles", profiles } };
    if (input.action === "create") {
      if (fail)
        return {
          ok: false,
          code: "BROWSER_PROFILE_STORAGE_FAILED",
          message: "Browser profiles could not be saved. Try again.",
        };
      const profile = {
        id: "created",
        name: input.name,
        color: input.color ?? "violet",
        partition: "persist:created",
        activeTabs: 0,
      };
      profiles = [...profiles, profile];
      return { ok: true, data: { kind: "profile", profile } };
    }
    if (input.action === "rename") {
      const current = profiles.find((profile) => profile.id === input.profileId);
      if (!current) return { ok: false, code: "NOT_FOUND", message: "Not found." };
      const profile = { ...current, name: input.name, color: input.color ?? current.color ?? null };
      profiles = profiles.map((item) => (item.id === profile.id ? profile : item));
      return { ok: true, data: { kind: "profile", profile } };
    }
    if (input.action === "review-import")
      return {
        ok: true,
        data: {
          kind: "review",
          review: {
            token: "review-token",
            profileId: input.profileId,
            expiresAt: Date.now() + 300000,
            domains: [
              { domain: "customer.example.test", count: 2 },
              { domain: "admin.example.test", count: 1 },
            ],
            omissions: [
              {
                reason: "Partitioned cookies and their domains are preserved; sign in directly.",
                count: 1,
              },
            ],
          },
        },
      };
    if (input.action === "apply-import")
      return { ok: true, data: { kind: "imported", count: 2, domains: input.domains } };
    return { ok: false, code: "DENIED", message: "Access denied." };
  });
  return {
    bridge: { request } satisfies BrowserProfilesBridge,
    request,
    fail: () => {
      fail = true;
    },
    recover: () => {
      fail = false;
    },
  };
}

/** Opens a profile's own menu and picks one of its actions. */
async function chooseAction(view: ReturnType<typeof render>, profileId: string, action: string) {
  const trigger = await waitFor(() => {
    const node = view.getByTestId(`browser-profile-menu-${profileId}`);
    expect(node.getAttribute("aria-disabled")).not.toBe("true");
    return node;
  });
  await page.elementLocator(trigger).click();
  await page.getByTestId(`browser-profile-${action}-${profileId}`).click();
}

/** An open menu covers its trigger with a backdrop; pressing that closes it. */
function closeMenu(view: ReturnType<typeof render>, profileId: string) {
  fireEvent.click(view.getByTestId(`browser-profile-menu-${profileId}-content-backdrop`));
}

function profilesWithOpenTabs(tabs: Record<string, number>): BrowserProfilesResponse {
  const profiles = initial.map((profile) => ({ ...profile, activeTabs: tabs[profile.id] ?? 0 }));
  return { ok: true, data: { kind: "profiles", profiles } };
}

it("shows an honest unavailable state outside the supported desktop bridge", async () => {
  render(<BrowserProfilesPanel scopeKey="unsupported" />);
  await expect.element(page.getByText(/available in the Amble desktop app/)).toBeVisible();
  await expect.element(page.getByRole("button", { name: "New profile" })).not.toBeInTheDocument();
});

it("keeps the draft through a failed create and creates a coloured identity through the Paseo editor", async () => {
  const test = fixture();
  test.fail();
  const view = render(<BrowserProfilesPanel bridge={test.bridge} scopeKey="local" />);
  fireEvent.click(await waitFor(() => view.getByRole("button", { name: "New profile" })));
  const input = view.getByTestId("settings-browser-profile-name-input");
  expect(input.getAttribute("placeholder")).toBe("Profile name");
  fireEvent.change(input, { target: { value: "Customer draft" } });
  fireEvent.click(view.getByTestId("workspace-label-swatch-emerald"));
  fireEvent.click(view.getByTestId("settings-browser-profile-modal-submit"));
  await waitFor(() =>
    expect(view.getByTestId("settings-browser-profile-name-field-error").textContent).toContain(
      "could not be saved",
    ),
  );
  expect((input as HTMLInputElement).value).toBe("Customer draft");
  test.recover();
  fireEvent.click(view.getByTestId("settings-browser-profile-modal-submit"));
  await waitFor(() => expect(view.getByText("Created Customer draft.")).toBeTruthy());
  await waitFor(() => expect(view.queryByTestId("settings-browser-profile-name-input")).toBeNull());
  expect(test.request).toHaveBeenCalledWith(
    expect.objectContaining({ action: "create", name: "Customer draft", color: "emerald" }),
  );
});

it("edits a profile name and colour through the Paseo editor", async () => {
  const test = fixture();
  const view = render(<BrowserProfilesPanel bridge={test.bridge} scopeKey="edit-color" />);
  await chooseAction(view, "customer", "rename");
  const input = await waitFor(() => view.getByTestId("settings-browser-profile-name-input"));
  expect((input as HTMLInputElement).value).toBe(
    "Customer account with a long descriptive name for staging",
  );
  fireEvent.change(input, { target: { value: "Customer renamed" } });
  fireEvent.click(view.getByTestId("workspace-label-swatch-pink"));
  fireEvent.click(view.getByTestId("settings-browser-profile-modal-submit"));
  await waitFor(() =>
    expect(test.request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "rename",
        profileId: "customer",
        name: "Customer renamed",
        color: "pink",
      }),
    ),
  );
  await waitFor(() => expect(view.getByText("Customer renamed")).toBeTruthy());
});

it("offers each profile only what it allows and says how to free an open one", async () => {
  const test = fixture();
  const original = test.request.getMockImplementation()!;
  let open: Record<string, number> = { customer: 3 };
  test.request.mockImplementation(async (input) =>
    input.action === "list" ? profilesWithOpenTabs(open) : original(input),
  );
  const view = render(<BrowserProfilesPanel bridge={test.bridge} scopeKey="active-profile" />);
  await waitFor(() => expect(view.getByText("Open in 3 tabs or windows")).toBeTruthy());
  expect(
    view.getByText(
      "Close them to clone this profile, import cookies, clear its data or delete it.",
    ),
  ).toBeTruthy();
  await page.elementLocator(view.getByTestId("browser-profile-menu-customer")).click();
  await expect.element(page.getByTestId("browser-profile-rename-customer")).toBeVisible();
  for (const action of ["clone", "import", "clear", "delete"])
    expect(document.querySelector(`[data-testid="browser-profile-${action}-customer"]`)).toBeNull();
  closeMenu(view, "customer");

  await page.elementLocator(view.getByTestId("browser-profile-menu-default")).click();
  await expect.element(page.getByTestId("browser-profile-clone-default")).toBeVisible();
  await expect.element(page.getByTestId("browser-profile-import-default")).toBeVisible();
  for (const action of ["rename", "delete"])
    expect(document.querySelector(`[data-testid="browser-profile-${action}-default"]`)).toBeNull();
  closeMenu(view, "default");

  open = {};
  fireEvent.click(view.getByRole("button", { name: "Check again" }));
  await waitFor(() => expect(view.queryByText("Open in 3 tabs or windows")).toBeNull());
  expect(test.request.mock.calls.every(([request]) => request.action === "list")).toBe(true);
});

it("asks before deleting a profile and keeps it when the answer is no", async () => {
  const test = fixture();
  confirmations.review.mockResolvedValueOnce(false);
  const view = render(<BrowserProfilesPanel bridge={test.bridge} scopeKey="delete" />);
  await chooseAction(view, "customer", "delete");
  await waitFor(() => expect(confirmations.review).toHaveBeenCalledTimes(1));
  expect(confirmations.review.mock.calls[0]?.[0]).toMatchObject({
    title: "Delete browser profile?",
    confirmLabel: "Delete profile",
    destructive: true,
  });
  expect(test.request.mock.calls.some(([input]) => input.action === "delete")).toBe(false);
});

it("clears a named profile's data only after the question is answered yes", async () => {
  const test = fixture();
  confirmations.review.mockResolvedValueOnce(true);
  const view = render(<BrowserProfilesPanel bridge={test.bridge} scopeKey="clear" />);
  await chooseAction(view, "customer", "clear");
  await waitFor(() =>
    expect(test.request.mock.calls.some(([input]) => input.action === "clear-data")).toBe(true),
  );
  expect(confirmations.review.mock.calls[0]?.[0]).toMatchObject({ confirmLabel: "Clear data" });
});

it.each(["confirmation", "resolve"] as const)(
  "invalidates a pending %s across hide/reveal and preserves the retained form draft",
  async (phase) => {
    const test = fixture();
    let releaseConfirmation!: (value: boolean) => void;
    let releaseResolve!: (value: BrowserProfilesResponse) => void;
    if (phase === "confirmation")
      confirmations.review.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseConfirmation = resolve;
          }),
      );
    const original = test.request.getMockImplementation()!;
    test.request.mockImplementation(async (input) =>
      input.action === "resolve"
        ? new Promise((resolve) => {
            releaseResolve = resolve;
          })
        : original(input),
    );
    const replaceGuest = vi.fn(async () => {});
    const target = retainedSwitchTarget(replaceGuest);
    const content = (active: boolean) => (
      <RetainedPanelActivity active={active}>
        <BrowserProfilesPanel
          bridge={test.bridge}
          scopeKey="retained-pane"
          initialProfileId="customer"
          switchTarget={target}
        />
      </RetainedPanelActivity>
    );
    const view = render(content(true));
    const use = await waitFor(() => {
      const node = view.getByRole("button", { name: /in this tab$/ });
      expect(node.getAttribute("aria-disabled")).not.toBe("true");
      return node;
    });
    fireEvent.click(view.getByRole("button", { name: "New profile" }));
    fireEvent.change(view.getByTestId("settings-browser-profile-name-input"), {
      target: { value: "Retained identity draft" },
    });
    fireEvent.click(use);
    await waitFor(() =>
      phase === "confirmation"
        ? expect(releaseConfirmation).toBeTypeOf("function")
        : expect(releaseResolve).toBeTypeOf("function"),
    );
    view.rerender(content(false));
    view.rerender(content(true));
    if (phase === "confirmation") releaseConfirmation(true);
    else releaseResolve({ ok: true, data: { kind: "profile", profile: initial[1] } });
    await waitFor(() =>
      expect(view.getByTestId("settings-browser-profile-name-field-error").textContent).toContain(
        "BROWSER_PROFILE_SWITCH_STALE",
      ),
    );
    expect(replaceGuest).not.toHaveBeenCalled();
    if (phase === "confirmation")
      expect(test.request.mock.calls.some(([input]) => input.action === "resolve")).toBe(false);
    await waitFor(() =>
      expect(
        (view.getByTestId("settings-browser-profile-name-input") as HTMLInputElement).value,
      ).toBe("Retained identity draft"),
    );
  },
);

it.each(["dark", "light"] as const)(
  "reviews explicit omissions and domain selection with themed %s desktop and compact controls",
  async (mode) => {
    appearance.mode = mode;
    appearance.compact = mode === "light";
    const test = fixture();
    const width = mode === "light" ? 360 : 720;
    await page.viewport(width, 1000);
    const view = render(
      <div style={reviewFrameStyles[mode]}>
        <BrowserProfilesPanel bridge={test.bridge} scopeKey={mode} />
      </div>,
    );
    await chooseAction(view, "customer", "import");
    await waitFor(() =>
      expect(view.getByText(/Partitioned cookies and their domains/)).toBeTruthy(),
    );
    await page.getByRole("switch", { name: "Replace admin.example.test" }).click();
    await page.screenshot({ element: view.container });
    fireEvent.click(view.getByRole("button", { name: "Replace selected cookies" }));
    await waitFor(() =>
      expect(
        test.request.mock.calls.some(
          ([request]) =>
            request.action === "apply-import" &&
            request.domains.length === 1 &&
            request.domains[0] === "customer.example.test",
        ),
      ).toBe(true),
    );
    await expect.element(page.getByText("Imported 2 cookies across 1 domains.")).toBeVisible();
  },
);

it.each([720, 390] as const)(
  "names the clone source and the new profile in the hint and confirmation at %ipx",
  async (width) => {
    appearance.mode = "dark";
    appearance.compact = width < 600;
    const test = fixture();
    await page.viewport(width, 1000);
    confirmations.review.mockResolvedValueOnce(false);
    const frameStyle = frameStyleFor(width);
    const view = render(
      <div style={frameStyle}>
        <BrowserProfilesPanel bridge={test.bridge} scopeKey={`clone-${width}`} />
      </div>,
    );
    await chooseAction(view, "customer", "clone");
    fireEvent.change(view.getByLabelText("Name for the copy"), {
      target: { value: "Staging copy" },
    });
    const source = "Customer account with a long descriptive name for staging";
    expect(
      view.getByText(
        `Copies sign-ins from ${source} into the new profile. Other site data stays in ${source}.`,
      ),
    ).toBeTruthy();
    await page.screenshot({ element: view.container });
    fireEvent.click(view.getByRole("button", { name: "Clone cookies" }));
    await waitFor(() => expect(confirmations.review).toHaveBeenCalledTimes(1));
    expect(confirmations.review.mock.calls[0]?.[0]?.message).toContain(
      `Copy sign-ins from ${source} to a new profile "Staging copy"?`,
    );
    expect(test.request.mock.calls.some(([input]) => input.action === "clone")).toBe(false);
    // Declining keeps the field and its draft.
    expect((view.getByLabelText("Name for the copy") as HTMLInputElement).value).toBe(
      "Staging copy",
    );
  },
);

const clearDataButton = <button type="button">Clear data</button>;

it("keeps the default profile's action and menu on one line", async () => {
  const test = fixture();
  const view = render(
    <BrowserProfilesPanel
      bridge={test.bridge}
      scopeKey="row-layout"
      defaultAction={clearDataButton}
    />,
  );
  const menu = await waitFor(() => view.getByTestId("browser-profile-menu-default"));
  const action = view.getByRole("button", { name: "Clear data" }).getBoundingClientRect();
  const trigger = menu.getBoundingClientRect();
  expect(trigger.left).toBeGreaterThanOrEqual(action.right);
  expect(
    Math.abs(trigger.top + trigger.height / 2 - (action.top + action.height / 2)),
  ).toBeLessThan(2);
});
