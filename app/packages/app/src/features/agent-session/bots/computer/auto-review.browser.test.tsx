import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { CoreRegistriesProvider } from "@/core-actions/testing";
import { botsStandingResources } from "../../../../i18n/resources/bots-standing";
import { BotAutoReview } from "./auto-review";
import type { AutoReviewStatus, BotAutoReviewPort } from "./autoreview-model";

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  type Palette = typeof lightTheme;
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(lightTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) => {
      let value: unknown = { botsStanding: botsStandingResources.en };
      for (const part of key.split(".")) value = (value as Record<string, unknown>)?.[part];
      const text = typeof value === "string" ? value : key;
      return text.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) =>
        String(values[name] ?? name),
      );
    },
  }),
}));

vi.mock("@/hooks/use-providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => ({ entries: [] }),
  providersSnapshotQueryKey: () => ["providers-snapshot"],
  providersSnapshotQueryRoot: (serverId: string) => ["providers-snapshot", serverId],
  refreshAndApplyProvidersSnapshot: async () => undefined,
  useProvidersSnapshot: () => ({
    entries: [
      {
        provider: "claude",
        label: "Claude",
        status: "ready",
        enabled: true,
        models: [{ provider: "claude", id: "claude-sonnet-4", label: "Sonnet 4" }],
      },
      {
        provider: "local",
        label: "Local",
        status: "ready",
        enabled: true,
        models: [{ provider: "local", id: "qwen3", label: "Qwen 3" }],
      },
    ],
    isLoading: false,
    isFetching: false,
    isRefreshing: false,
    supportsSnapshot: true,
    error: null,
    refetchIfStale: () => undefined,
    refresh: async () => undefined,
  }),
}));

// Captures land in the repository-root output/ directory the browser project allows.
const CAPTURES = "../../../../../../../../output/auto-review-hermes";
const status = (over: Partial<AutoReviewStatus> = {}): AutoReviewStatus => ({
  mode: "manual",
  enabled: false,
  setting: null,
  models: [
    { provider: "claude", model: "claude-sonnet-4", label: "Claude · Sonnet 4" },
    { provider: "local", model: "qwen3", label: "Local · Qwen 3" },
  ],
  guidance: null,
  chainOk: true,
  recent: [],
  reading: null,
  replay: null,
  ...over,
});

function fakePort(initial: AutoReviewStatus | Error) {
  const calls: string[] = [];
  let targets = { actions: true, nudges: false, looks: false, sources: false };
  let current = initial;
  const port: BotAutoReviewPort = {
    loadTargets: async () => targets,
    saveTargets: async (next) => {
      calls.push("saveTargets");
      targets = next;
      return targets;
    },
    load: async () => {
      calls.push("load");
      if (current instanceof Error) throw current;
      return current;
    },
    enable: async (next) => {
      calls.push("enable");
      current = status({
        mode: "smart",
        enabled: true,
        setting: {
          provider: next.provider,
          model: next.model,
          guidanceRevision: 0,
          enabledAt: 1,
        },
        recent: [
          {
            at: 1_800_000_000_000,
            event: "enabled",
            kind: null,
            digest: null,
            reason: null,
            ownerAnswer: null,
          },
        ],
      });
      return current;
    },
    disable: async () => {
      calls.push("disable");
      current = status();
      return current;
    },
    killAll: async () => {
      calls.push("killAll");
      current = status();
      return current;
    },
    checkGuidance: async () => {
      calls.push("checkGuidance");
      const base = current instanceof Error ? status() : current;
      current = status({
        ...base,
        reading: { ok: true, summary: "Ask about money.", explanation: "", error: null },
      });
      return current;
    },
    saveGuidance: async (text) => {
      calls.push("saveGuidance");
      const base = current instanceof Error ? status() : current;
      current = status({ ...base, guidance: { text, revision: 1 } });
      return current;
    },
    replay: async () => {
      calls.push("replay");
      current = status({
        replay: {
          sample: 2,
          reviewed: 2,
          agreed: 1,
          letThroughDenied: 1,
          askedAllowed: 0,
          deniedAllowed: 0,
          unreviewed: 0,
          rows: [
            {
              at: 1,
              surface: "computer",
              kind: "other",
              summary: "Click Save",
              ownerAnswer: "deny",
              would: "approve",
              reason: "The reviewer judged this action clearly safe.",
            },
          ],
        },
      });
      return current;
    },
  };
  return { port, calls };
}

async function mount(port: BotAutoReviewPort | null, width: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 1400);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <CoreRegistriesProvider>
        <BotAutoReview serverId="host" port={port} active />
      </CoreRegistriesProvider>,
    ),
  );
  return {
    container,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}
const noOverflow = (width: number) =>
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
const present = (id: string) => document.querySelector(`[data-testid="${id}"]`) !== null;
const text = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

test("manual by default, with the warnings and no overflow at both widths", async () => {
  for (const width of [1440, 390]) {
    const { port, calls } = fakePort(status());
    const view = await mount(port, width);
    try {
      await vi.waitFor(() => expect(calls).toContain("load"));
      await vi.waitFor(() => expect(present("auto-review")).toBe(true));
      expect(text("auto-review-mode")).toBe("Manual");
      expect(text("auto-review-warning")).toContain("Models can be wrong");
      expect(text("auto-review-warning-smart")).toContain("Low risk is approved once");
      expect(text("auto-review-warning-smart")).toContain("They never reach the model");
      await expect.element(page.getByTestId("auto-review-on-button")).toBeDisabled();
      noOverflow(width);
      await page.screenshot({
        path: `${CAPTURES}/auto-review-manual-${width}.png`,
        fullPage: true,
      });
    } finally {
      await view.unmount();
    }
  }
});

test("turning smart review on records the acknowledgement and shows the on state", async () => {
  const { port, calls } = fakePort(status());
  const view = await mount(port, 1440);
  try {
    await vi.waitFor(() => expect(present("auto-review")).toBe(true));
    expect(present("auto-review-model")).toBe(true);
    await page.getByTestId("combined-model-selector").click();
    const modelRow = page.getByTestId("model-row-claude-claude-sonnet-4");
    if (modelRow.elements().length === 0) {
      await page.getByTestId("model-provider-claude").click();
    }
    await modelRow.click();
    await expect.element(page.getByTestId("auto-review-on-button")).toBeEnabled();
    await page.getByTestId("auto-review-on-button").click();
    await vi.waitFor(() => expect(calls).toContain("enable"));
    await vi.waitFor(() => expect(present("auto-review-on")).toBe(true));
    expect(text("auto-review-mode")).toBe("Smart");
    expect(text("auto-review-on")).toBe("On: claude · claude-sonnet-4");
    expect(text("auto-review-warning-smart")).toContain("dangerous is denied");
    await page.screenshot({ path: `${CAPTURES}/auto-review-smart-1440.png`, fullPage: true });
  } finally {
    await view.unmount();
  }
});

test("shows a reviewer denial in the recent list and on replay", async () => {
  const { port } = fakePort(
    status({
      mode: "smart",
      enabled: true,
      setting: { provider: "claude", model: "claude-sonnet-4", guidanceRevision: 0, enabledAt: 1 },
      recent: [
        {
          at: 1,
          event: "deny",
          kind: "other",
          digest: "a".repeat(64),
          reason: "The reviewer judged this action genuinely dangerous.",
          ownerAnswer: null,
        },
      ],
      replay: {
        sample: 1,
        reviewed: 1,
        agreed: 1,
        letThroughDenied: 0,
        askedAllowed: 0,
        deniedAllowed: 0,
        unreviewed: 0,
        rows: [
          {
            at: 1,
            surface: "computer",
            kind: "other",
            summary: "Click Delete",
            ownerAnswer: "deny",
            would: "deny",
            reason: "The reviewer judged this action genuinely dangerous.",
          },
        ],
      },
    }),
  );
  const view = await mount(port, 390);
  try {
    await vi.waitFor(() => expect(present("auto-review-recent")).toBe(true));
    expect(text("auto-review-recent")).toContain("denied without asking");
    expect(present("auto-review-replay")).toBe(true);
  } finally {
    await view.unmount();
  }
});

test("is hidden on an older host, for a caller the host refuses, and when the host cannot answer", async () => {
  for (const code of [
    "BOT_COMPUTER_UNSUPPORTED",
    "BOT_COMPUTER_DENIED",
    "BOT_COMPUTER_UNAVAILABLE",
  ]) {
    const { port, calls } = fakePort(new Error(code));
    const view = await mount(port, 1440);
    try {
      await vi.waitFor(() => expect(calls).toContain("load"));
      expect(present("auto-review"), code).toBe(false);
    } finally {
      await view.unmount();
    }
  }
  const view = await mount(null, 1440);
  try {
    expect(present("auto-review")).toBe(false);
  } finally {
    await view.unmount();
  }
});
