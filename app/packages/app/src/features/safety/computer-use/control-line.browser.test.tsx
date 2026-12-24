// The computer-control pill with Stop, inside the real composer track bar, in a real browser.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ElementType, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Text, View } from "react-native";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { composerPillStyles } from "@/composer/pill-styles";
import { ComposerTrackBar, ComposerTrackPill } from "@/composer/tracks";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { MobilePanelsProvider } from "@/mobile-panels/provider";
import { darkTheme, lightTheme } from "@/styles/theme";
import { ComputerControlPill } from "./control-line";

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  status: "running",
  features: {} as Record<string, unknown>,
  client: {
    getComputerControl: vi.fn(),
    stopComputerControl: vi.fn(),
  },
}));

// The real palettes, switched between renders, so the pill is checked in both appearances.
vi.mock("react-native-unistyles", async () => {
  const React = (await import("react")).default;
  const { darkTheme: dark, lightTheme: light } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? dark : light);
  type Styles = Record<string, unknown>;
  const absoluteFill = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined, getTheme: () => current() },
    StyleSheet: {
      absoluteFill,
      absoluteFillObject: absoluteFill,
      hairlineWidth: 1,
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
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...mapping?.(current()),
          ...uniProps?.(current()),
          ...props,
        });
      },
  };
});

// The app's i18n entry bundles every extension; this surface needs one namespace's strings.
vi.mock("react-i18next", async () => {
  const { computerControlResources } = await import("@/i18n/resources/computer-control");
  const translate = (key: string, values?: Record<string, string>): string => {
    // The real resource is mounted as the `computerControl` namespace.
    const entry = key.replace(/^computerControl\./, "");
    const text = (computerControlResources.en as Record<string, string>)[entry];
    if (typeof text !== "string") return key;
    return text.replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => values?.[name] ?? `{{${name}}}`,
    );
  };
  return {
    useTranslation: () => ({ t: translate }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
    Trans: ({ children }: { children?: ReactNode }) => children,
    I18nextProvider: ({ children }: { children?: ReactNode }) => children,
  };
});

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeClient: () => fixture.client,
}));

vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          agents: new Map([["a1", { id: "a1", status: fixture.status }]]),
          agentDetails: new Map(),
          serverInfo: { hostname: "Studio PC", features: fixture.features },
        },
      },
    }),
}));

let root: Root;
let container: HTMLDivElement;

async function show(children: ReactNode) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(<QueryClientProvider client={queries}>{children}</QueryClientProvider>),
  );
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.mode = "dark";
  fixture.status = "running";
  fixture.features = { computerControlStop: true, computerUse: { enabled: true } };
  for (const mock of Object.values(fixture.client)) mock.mockReset();
  container = document.createElement("div");
  container.style.cssText = "height: 480px; width: 100%;";
  document.body.append(container);
  root = createRegistriesRoot(container);
  await page.viewport(1200, 700);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.style.background = "";
});

function byTestID(testID: string): HTMLElement {
  const element = document.querySelector(`[data-testid="${testID}"]`);
  if (!(element instanceof HTMLElement)) throw new Error(`${testID} did not render`);
  return element;
}

function rect(testID: string): DOMRect {
  return byTestID(testID).getBoundingClientRect();
}

function overlaps(a: DOMRect, b: DOMRect): boolean {
  const inset = 0.5;
  return (
    a.left < b.right - inset &&
    a.right > b.left + inset &&
    a.top < b.bottom - inset &&
    a.bottom > b.top + inset
  );
}

const ROW_HOST_STYLE = { position: "relative", width: "100%", height: 420 } as const;
const TRANSCRIPT_STYLE = {
  position: "absolute",
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
} as const;

function Row() {
  return (
    <MobilePanelsProvider>
      <View style={ROW_HOST_STYLE}>
        <View testID="transcript" style={TRANSCRIPT_STYLE} />
        <ComposerTrackBar>
          <ComputerControlPill serverId="host" agentId="a1" />
          <ComposerTrackPill
            testID="subagents-pill"
            segments={[{ bucket: null, text: "7 subagents" }]}
            panelTitle="Subagents"
          >
            <Text>rows</Text>
          </ComposerTrackPill>
          <ComposerTrackPill
            testID="artifacts-pill"
            segments={[{ bucket: null, text: "Artifacts" }]}
            panelTitle="Artifacts"
          >
            <Text>files</Text>
          </ComposerTrackPill>
          <View style={composerPillStyles.body} testID="background-pill">
            <Text style={composerPillStyles.label}>1 background task</Text>
          </View>
        </ComposerTrackBar>
      </View>
    </MobilePanelsProvider>
  );
}

async function showRow(mode: "dark" | "light", width: number) {
  fixture.mode = mode;
  await page.viewport(width, 700);
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.surface0;
  fixture.client.getComputerControl.mockResolvedValue({ app: "TextEdit", error: null });
  await show(<Row />);
  await expect.element(page.getByTestId("computer-control-line")).toBeVisible();
}

for (const mode of ["dark", "light"] as const) {
  for (const width of [1200, 390]) {
    test(`the control pill joins the row without overlap, ${mode} ${width}`, async () => {
      await showRow(mode, width);

      const control = rect("computer-control-line");
      for (const sibling of ["subagents-pill", "artifacts-pill", "background-pill"]) {
        expect(overlaps(control, rect(sibling)), `${sibling} overlaps the control pill`).toBe(
          false,
        );
        expect(Math.abs(control.height - rect(sibling).height)).toBeLessThanOrEqual(1);
      }

      const scroller = rect("composer-track-scroll");
      expect(control.top).toBeGreaterThanOrEqual(scroller.top - 1);
      expect(control.bottom).toBeLessThanOrEqual(scroller.bottom + 1);
      const stop = rect("computer-control-stop");
      expect(stop.left).toBeGreaterThanOrEqual(control.left);
      expect(stop.right).toBeLessThanOrEqual(control.right);
      expect(stop.top).toBeGreaterThanOrEqual(control.top);
      expect(stop.bottom).toBeLessThanOrEqual(control.bottom);

      await page.screenshot({
        path: `.vitest-screenshots/computer-control-pill-${mode}-${width}.png`,
      });
    });
  }
}

test("Stop takes the pill away at once", async () => {
  fixture.client.getComputerControl.mockResolvedValue({ app: "TextEdit", error: null });
  fixture.client.stopComputerControl.mockImplementation(async () => {
    fixture.client.getComputerControl.mockResolvedValue({ app: null, error: null });
    return { stopped: true, error: null };
  });
  await show(<Row />);
  await expect
    .element(page.getByLabelText("This agent is controlling TextEdit on Studio PC"))
    .toBeVisible();
  await expect.element(page.getByText("Controlling TextEdit")).toBeVisible();
  await page.getByTestId("computer-control-stop").click();
  await expect.element(page.getByTestId("computer-control-line")).not.toBeInTheDocument();
  expect(fixture.client.stopComputerControl).toHaveBeenCalledWith("a1");
});

test("a Stop that did not arrive brings the pill back saying so", async () => {
  fixture.client.getComputerControl.mockResolvedValue({ app: "TextEdit", error: null });
  fixture.client.stopComputerControl.mockRejectedValue(new Error("offline"));
  await show(<ComputerControlPill serverId="host" agentId="a1" />);
  await page.getByTestId("computer-control-stop").click();
  await expect.element(page.getByTestId("computer-control-failed")).toBeVisible();
  await expect
    .element(page.getByTestId("computer-control-failed"))
    .toHaveTextContent("Couldn’t stop it. Try again.");
  await expect.element(page.getByTestId("computer-control-line")).toBeVisible();
});

test("a long app name truncates and keeps the full sentence for assistive technology", async () => {
  const app = "Visual Studio Code — Insiders with an unusually long workspace profile";
  fixture.client.getComputerControl.mockResolvedValue({ app, error: null });
  fixture.mode = "light";
  await page.viewport(390, 700);
  await show(<Row />);
  await expect.element(page.getByTestId("computer-control-line")).toBeVisible();

  const label = byTestID("computer-control-label");
  expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
  expect(label.getAttribute("aria-label")).toBe(`This agent is controlling ${app} on Studio PC`);
  expect(rect("computer-control-line").width).toBeLessThanOrEqual(340.5);
  await expect.element(page.getByLabelText(`Stop controlling ${app} on Studio PC`)).toBeVisible();
});

test("nothing is asked between turns or while computer use is off", async () => {
  fixture.status = "idle";
  await show(<ComputerControlPill serverId="host" agentId="a1" />);
  fixture.status = "running";
  fixture.features = { computerControlStop: true, computerUse: { enabled: false } };
  await show(<ComputerControlPill serverId="host" agentId="a1" />);
  fixture.features = { computerUse: { enabled: true } };
  await show(<ComputerControlPill serverId="host" agentId="a1" />);
  expect(fixture.client.getComputerControl).not.toHaveBeenCalled();
});

test("a hidden pane does not poll", async () => {
  await show(
    <RetainedPanelActivity active={false}>
      <ComputerControlPill serverId="host" agentId="a1" />
    </RetainedPanelActivity>,
  );
  expect(fixture.client.getComputerControl).not.toHaveBeenCalled();
});
