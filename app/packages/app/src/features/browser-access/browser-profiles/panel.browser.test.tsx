import { createElement, type ElementType } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { cleanup, render, waitFor, fireEvent } from "@testing-library/react";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { BrowserProfilesPanel } from "./panel";
import { RetainedPanelActivity } from "@/components/retained-panel";
import type {
  BrowserIdentity,
  BrowserProfilesBridge,
  BrowserProfilesRequest,
  BrowserProfilesResponse,
} from "./contracts";

const appearance = vi.hoisted(() => ({ mode: "dark" as "dark" | "light", compact: false }));
const confirmations = vi.hoisted(() => ({
  review: vi.fn(async (_input?: { title: string; message: string }) => true),
}));
vi.mock("lucide-react-native", async () => {
  try {
    return await import("lucide-react");
  } catch (error) {
    console.error(
      "[browser-profiles mock: lucide-react-native]",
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
vi.mock("@/desktop/host", () => ({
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
  { id: "default", name: "Default", partition: "persist:paseo-browser", activeTabs: 0 },
  {
    id: "customer",
    name: "Customer account with a long descriptive name for staging",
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
        partition: "persist:created",
        activeTabs: 0,
      };
      profiles = [...profiles, profile];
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

it("shows an honest unavailable state outside the supported desktop bridge", async () => {
  render(<BrowserProfilesPanel scopeKey="unsupported" />);
  await expect.element(page.getByText(/available in the Amble desktop app/)).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Create profile" }))
    .not.toBeInTheDocument();
});

it("keeps the draft through failure/refresh and creates an identity through the real controls", async () => {
  const test = fixture();
  test.fail();
  const view = render(<BrowserProfilesPanel bridge={test.bridge} scopeKey="local" />);
  await waitFor(() => expect(view.getByLabelText("Profile name")).toBeTruthy());
  const input = view.getByLabelText("Profile name");
  fireEvent.change(input, { target: { value: "Customer draft" } });
  fireEvent.click(view.getByRole("button", { name: "Create profile" }));
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("could not be saved"));
  fireEvent.click(view.getByRole("button", { name: "Refresh" }));
  await waitFor(() => expect((input as HTMLInputElement).value).toBe("Customer draft"));
  expect(
    test.request.mock.calls.some(
      ([request]) => request.action === "create" && request.name === "Customer draft",
    ),
  ).toBe(true);
  test.recover();
  fireEvent.click(view.getByRole("button", { name: "Create profile" }));
  await waitFor(() => expect(view.getByText("Created Customer draft.")).toBeTruthy());
});

it("explains active-profile restrictions while retaining naming and new-profile actions", async () => {
  const test = fixture();
  const original = test.request.getMockImplementation()!;
  test.request.mockImplementation(async (input) =>
    input.action === "list"
      ? {
          ok: true,
          data: {
            kind: "profiles",
            profiles: initial.map((profile) => ({
              ...profile,
              activeTabs: profile.id === "customer" ? 3 : 0,
            })),
          },
        }
      : original(input),
  );
  const view = render(
    <BrowserProfilesPanel
      bridge={test.bridge}
      scopeKey="active-profile"
      initialProfileId="customer"
    />,
  );
  await waitFor(() =>
    expect(view.getByRole("button", { name: "Refresh" }).getAttribute("aria-disabled")).not.toBe(
      "true",
    ),
  );
  fireEvent.change(view.getByLabelText("Profile name"), {
    target: { value: "Separate test identity" },
  });
  expect(view.getByText("3 active tabs or windows")).toBeTruthy();
  expect(view.getByText(/Close this profile’s tabs and windows/)).toBeTruthy();
  const sourceName = "Customer account with a long descriptive name for staging";
  expect(
    view.getByText(
      `Copies sign-ins from ${sourceName} into a new profile named above. Other site data stays in ${sourceName}.`,
    ),
  ).toBeTruthy();
  for (const name of ["Clone cookies to new profile", "Import cookie file", "Delete profile"]) {
    expect(view.getByRole("button", { name }).getAttribute("aria-disabled")).toBe("true");
  }
  for (const name of ["Rename", "Create profile"]) {
    expect(view.getByRole("button", { name }).getAttribute("aria-disabled")).not.toBe("true");
  }
  expect(test.request.mock.calls.every(([request]) => request.action === "list")).toBe(true);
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
    await waitFor(() =>
      expect(
        view.getByRole("button", { name: "Use in this tab" }).getAttribute("aria-disabled"),
      ).not.toBe("true"),
    );
    fireEvent.change(view.getByLabelText("Profile name"), {
      target: { value: "Retained identity draft" },
    });
    fireEvent.click(view.getByRole("button", { name: "Use in this tab" }));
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
      expect(view.getByRole("alert").textContent).toContain("BROWSER_PROFILE_SWITCH_STALE"),
    );
    expect(replaceGuest).not.toHaveBeenCalled();
    if (phase === "confirmation")
      expect(test.request.mock.calls.some(([input]) => input.action === "resolve")).toBe(false);
    expect((view.getByLabelText("Profile name") as HTMLInputElement).value).toBe(
      "Retained identity draft",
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
        <BrowserProfilesPanel bridge={test.bridge} scopeKey={mode} initialProfileId="customer" />
      </div>,
    );
    await waitFor(() =>
      expect(
        view.getByRole("button", { name: "Import cookie file" }).getAttribute("aria-disabled"),
      ).not.toBe("true"),
    );
    fireEvent.click(view.getByRole("button", { name: "Import cookie file" }));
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
  "names the clone source and the new profile in the hint, button and confirmation at %ipx",
  async (width) => {
    appearance.mode = "dark";
    appearance.compact = width < 600;
    const test = fixture();
    await page.viewport(width, 1000);
    confirmations.review.mockResolvedValueOnce(false);
    const frameStyle = frameStyleFor(width);
    const view = render(
      <div style={frameStyle}>
        <BrowserProfilesPanel
          bridge={test.bridge}
          scopeKey={`clone-${width}`}
          initialProfileId="customer"
        />
      </div>,
    );
    await waitFor(() =>
      expect(
        view
          .getByRole("button", { name: "Clone cookies to new profile" })
          .getAttribute("aria-disabled"),
      ).toBeTruthy(),
    );
    fireEvent.change(view.getByLabelText("Profile name"), { target: { value: "Staging copy" } });
    const source = "Customer account with a long descriptive name for staging";
    expect(
      view.getByText(
        `Copies sign-ins from ${source} into a new profile named above. Other site data stays in ${source}.`,
      ),
    ).toBeTruthy();
    await page.screenshot({ element: view.container });
    fireEvent.click(view.getByRole("button", { name: "Clone cookies to new profile" }));
    await waitFor(() => expect(confirmations.review).toHaveBeenCalledTimes(1));
    expect(confirmations.review.mock.calls[0]?.[0]?.message).toContain(
      `Copy sign-ins from ${source} to a new profile "Staging copy"?`,
    );
    expect(test.request.mock.calls.some(([input]) => input.action === "clone")).toBe(false);
  },
);
