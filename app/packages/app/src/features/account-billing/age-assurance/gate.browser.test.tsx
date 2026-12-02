import React, { act } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { Portal, PortalProvider } from "@gorhom/portal";
import { RegionalAgeAssuranceGate, AgeAssuranceGate } from "./gate";
import type { AgeAssuranceBridge } from "./contracts";
import { useAgeAssuranceAccess } from "./access";

const fixture = vi.hoisted(() => ({ mode: "light", scale: 1, externalInputAllowed: false }));
const frameStyles = {
  light: { display: "flex", height: "100vh", background: "#ffffff" },
  dark: { display: "flex", height: "100vh", background: "#101010" },
};
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
// Actual product components and theme tokens; adapt Unistyles registration for Vite.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

afterEach(() => {
  cleanup();
  fixture.mode = "light";
  fixture.scale = 1;
});

function bridge(status: string) {
  let next = status;
  let notify: (() => void) | undefined;
  const owner: AgeAssuranceBridge = {
    checkAccess: vi.fn(async () => ({ status: next })),
    requestConsent: vi.fn(async () => {
      next = "pending";
      return { status: next };
    }),
    subscribe(callback) {
      notify = callback;
      return () => {
        notify = undefined;
      };
    },
  };
  return {
    owner,
    change(value: string) {
      next = value;
      notify?.();
    },
  };
}

function ExternalInputProbe() {
  const allowed = useAgeAssuranceAccess();
  fixture.externalInputAllowed = allowed;
  return <span>External input {allowed ? "allowed" : "blocked"}</span>;
}

test("retained external input loses authority throughout an Apple recheck", async () => {
  const native = bridge("ready");
  render(
    <RegionalAgeAssuranceGate bridge={native.owner}>
      <ExternalInputProbe />
    </RegionalAgeAssuranceGate>,
  );
  await expect.element(page.getByText("External input allowed")).toBeVisible();
  let finish!: (value: { status: string }) => void;
  native.owner.checkAccess = vi.fn(
    () =>
      new Promise<{ status: string }>((resolve) => {
        finish = resolve;
      }),
  );
  native.change("ready");
  await vi.waitFor(() => expect(fixture.externalInputAllowed).toBe(false));
  finish({ status: "denied" });
  await expect.element(page.getByText("Changes not approved")).toBeVisible();
  expect(fixture.externalInputAllowed).toBe(false);
  native.owner.checkAccess = vi.fn(async () => ({ status: "ready" }));
  native.change("ready");
  await expect.element(page.getByText("External input allowed")).toBeVisible();
  expect(fixture.externalInputAllowed).toBe(true);
});

test("web and non-Apple surfaces remain directly usable", () => {
  const view = render(
    <AgeAssuranceGate>
      <button type="button">Open Library</button>
    </AgeAssuranceGate>,
  );
  expect(view.getByRole("button", { name: "Open Library" })).toBeTruthy();
  expect(view.queryByText("Checking access")).toBeNull();
});

test("a timed-out passive check shows unavailable and retries without admitting its late result", async () => {
  let finish!: (value: { status: string }) => void;
  const native = bridge("ready");
  native.owner.checkAccess = vi.fn(
    () =>
      new Promise<{ status: string }>((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(
    <RegionalAgeAssuranceGate bridge={native.owner}>
      <button type="button">Open Library</button>
    </RegionalAgeAssuranceGate>,
  );
  await expect.element(page.getByTestId("age-assurance-startup")).toBeVisible();
  expect(view.queryByRole("button", { name: "Open Library" })).toBeNull();
  await expect
    .element(page.getByText("AGE_ASSURANCE_UNAVAILABLE"), { timeout: 12_000 })
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Retry access check" })).toBeVisible();
  expect(view.queryByTestId("age-assurance-startup")).toBeNull();
  await act(async () => finish({ status: "ready" }));
  expect(view.queryByRole("button", { name: "Open Library" })).toBeNull();
  let finishRetry!: (value: { status: string }) => void;
  native.owner.checkAccess = vi.fn(
    () =>
      new Promise<{ status: string }>((resolve) => {
        finishRetry = resolve;
      }),
  );
  await page.getByRole("button", { name: "Retry access check" }).click();
  await expect.element(page.getByTestId("age-assurance-startup")).toBeVisible();
  expect(native.owner.checkAccess).toHaveBeenCalledTimes(1);
  expect(view.queryByRole("button", { name: "Open Library" })).toBeNull();
  await act(async () => finishRetry({ status: "ready" }));
  await expect.element(page.getByRole("button", { name: "Open Library" })).toBeVisible();
}, 20_000);

for (const width of [320, 900])
  test(`passive startup checks show only Amble's logo at ${width}px until authority resolves`, async () => {
    fixture.mode = width === 320 ? "light" : "dark";
    await page.viewport(width, 640);
    let finish!: (value: { status: string }) => void;
    const native = bridge("ready");
    native.owner.checkAccess = vi.fn(
      () =>
        new Promise<{ status: string }>((resolve) => {
          finish = resolve;
        }),
    );
    const view = render(
      <div style={frameStyles[fixture.mode as keyof typeof frameStyles]}>
        <RegionalAgeAssuranceGate bridge={native.owner}>
          <button type="button">Open Library</button>
        </RegionalAgeAssuranceGate>
      </div>,
    );
    await expect.element(page.getByTestId("age-assurance-startup")).toBeVisible();
    expect(view.queryByText("Checking access")).toBeNull();
    expect(
      view.queryByText("Amble is checking whether age requirements apply to this Apple account."),
    ).toBeNull();
    expect(view.queryByRole("button", { name: "Open Library" })).toBeNull();
    await expect.element(page.getByTestId("amble-loading-mark")).toBeVisible();
    await page.screenshot({
      path: `../../../../../../../output/chat-scoped-subagents-20261014/startup-${width}.png`,
    });
    finish({ status: "ready" });
    await expect.element(page.getByRole("button", { name: "Open Library" })).toBeVisible();
    expect(view.queryByTestId("age-assurance-startup")).toBeNull();
  });

test("a parental request stays blocked until native approval is rechecked", async () => {
  const native = bridge("parental-consent-required");
  const view = render(
    <RegionalAgeAssuranceGate bridge={native.owner}>
      <button type="button">Change this app</button>
    </RegionalAgeAssuranceGate>,
  );
  await expect.element(page.getByRole("button", { name: "Ask parent or guardian" })).toBeVisible();
  expect(view.queryByRole("button", { name: "Change this app" })).toBeNull();
  await page.getByRole("button", { name: "Ask parent or guardian" }).click();
  await expect.element(page.getByText("Waiting for parent approval")).toBeVisible();
  expect(view.queryByRole("button", { name: "Change this app" })).toBeNull();
  native.change("ready");
  await expect.element(page.getByRole("button", { name: "Change this app" })).toBeVisible();
});

test("a foreground denial hides interaction while preserving the mounted draft", async () => {
  const native = bridge("not-required");
  const closePreview = vi.fn(async () => {});
  const view = render(
    <RegionalAgeAssuranceGate bridge={native.owner} onAccessBlocked={closePreview}>
      <textarea aria-label="Draft" defaultValue="Keep this work" />
    </RegionalAgeAssuranceGate>,
  );
  await expect.element(page.getByRole("textbox", { name: "Draft" })).toBeVisible();
  expect(closePreview).not.toHaveBeenCalled();
  const draft = view.getByRole("textbox", { name: "Draft" }) as HTMLTextAreaElement;
  fireEvent.change(draft, { target: { value: "Keep my edited draft" } });
  native.change("denied");
  await expect.element(page.getByText("Changes not approved")).toBeVisible();
  await vi.waitFor(() => expect(closePreview).toHaveBeenCalledTimes(1));
  expect(view.queryByRole("textbox", { name: "Draft" })).toBeNull();
  native.change("ready");
  await expect.element(page.getByRole("textbox", { name: "Draft" })).toBeVisible();
  expect(view.getByRole("textbox", { name: "Draft" })).toBe(draft);
  expect(draft.value).toBe("Keep my edited draft");
  expect(closePreview).toHaveBeenCalledTimes(1);
});

test("an already open real portal sheet cannot bypass the retained access gate", async () => {
  const native = bridge("not-required");
  const view = render(
    <RegionalAgeAssuranceGate bridge={native.owner}>
      <PortalProvider>
        <Portal name="age-sheet">
          <button type="button">Sheet action</button>
        </Portal>
      </PortalProvider>
    </RegionalAgeAssuranceGate>,
  );
  await expect.element(page.getByRole("button", { name: "Sheet action" })).toBeVisible();
  const sheetAction = view.getByRole("button", { name: "Sheet action" });
  for (const state of ["pending", "denied", "unavailable"]) {
    native.change(state);
    await expect.element(sheetAction).not.toBeVisible();
    expect(view.queryByRole("button", { name: "Sheet action" })).toBeNull();
    native.change("ready");
    await expect.element(page.getByRole("button", { name: "Sheet action" })).toBeVisible();
  }
});

for (const [width, mode, scale] of [
  [320, "light", 1.5],
  [900, "dark", 1],
] as const) {
  test(`real themed access recovery at ${width}px with ${mode} text`, async () => {
    fixture.mode = mode;
    fixture.scale = scale;
    await page.viewport(width, 640);
    const native = bridge("unavailable");
    const frameStyle = frameStyles[mode];
    render(
      <div style={frameStyle}>
        <RegionalAgeAssuranceGate bridge={native.owner}>
          <button type="button">Open Library</button>
        </RegionalAgeAssuranceGate>
      </div>,
    );
    await expect.element(page.getByRole("button", { name: "Retry access check" })).toBeVisible();
    const bounds = document.querySelector("[role='button']")!.getBoundingClientRect();
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(width);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/chat-scoped-subagents-20261014/gate-${width}-${mode}.png`,
    });
  });
}
