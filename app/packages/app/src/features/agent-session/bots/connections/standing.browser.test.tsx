import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  SongConnectionCatalog,
  SongConnectionSnapshot,
  SongConnectionStandingEntry,
  SongConnectionsRequest,
  SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";
import { botsStandingResources } from "../../../../i18n/resources/bots-standing";
import { BotsConnectionsPanel, type BotsConnectionsPanelPorts } from "./panel";
import { emptyDotsData } from "../model";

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
// The Slack specialist association has its own browser test; keep it out of these panel fixtures.
vi.mock("./slack-association", () => ({ BotsSlackAssociation: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) => {
      let value: unknown = { botsStanding: botsStandingResources.en };
      for (const part of key.split("."))
        value = (value as Record<string, unknown> | undefined)?.[part];
      const text = typeof value === "string" ? value : key;
      return text.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name] ?? name);
    },
  }),
}));

const target = { agentId: "agent", dotId: "dot", workspaceId: "workspace" };
const entry = (patch: Partial<SongConnectionStandingEntry>): SongConnectionStandingEntry => ({
  id: "s1",
  scope: "always",
  serverName: "mail",
  toolName: "send",
  kind: "send",
  createdAt: 1_700_000_000_000,
  lastUsedAt: 1_700_000_600_000,
  runId: "a1b2c3d4-0000-4000-8000-000000000000",
  ...patch,
});

function fixture(
  initial: SongConnectionStandingEntry[] | "unavailable" | "unsupported",
  turnOff?: (request: SongConnectionsRequest) => Promise<void>,
) {
  let entries = Array.isArray(initial) ? initial : [];
  const catalog: SongConnectionCatalog = {
    serverName: "mail",
    revision: 1,
    configRevision: "b".repeat(64),
    enabled: true,
    partial: false,
    observedAt: 1,
    tools: [
      {
        name: "send",
        title: "Send mail",
        description: "Sends a message",
        readOnlyHint: false,
        enabled: true,
        requiresApproval: true,
      },
    ],
  };
  const snapshot = (): SongConnectionSnapshot => ({
    target,
    binding: { ...target, pageBindingRevision: 1, revision: 1, managed: true },
    currentPageBindingRevision: 1,
    nativeMcpSuppressed: true,
    global: { enabled: true, revision: 1 },
    specialist: { enabled: true, revision: 1 },
    actions: [],
    retiredThrough: 0,
    servers: [
      {
        name: "mail",
        transport: "http",
        supported: true,
        configRevision: catalog.configRevision,
        enabled: true,
        catalogRevision: 1,
        toolCount: 1,
        stale: false,
      },
    ],
    ...(initial === "unsupported"
      ? {}
      : initial === "unavailable"
        ? { standing: { entries: [], unavailable: true } }
        : { standing: { entries } }),
  });
  const requests: SongConnectionsRequest[] = [];
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      requests.push(input);
      if (input.action === "snapshot") return { type: "snapshot", snapshot: snapshot() };
      if (input.action === "read_catalog") return { type: "catalog", catalog };
      if (input.action === "revoke_standing") {
        await turnOff?.(input);
        entries = entries.filter((row) => row.id !== input.standingId);
        return { type: "snapshot", snapshot: snapshot() };
      }
      throw new Error("SONG_CONNECTIONS_DENIED");
    },
  );
  const dot = { id: "dot", name: "Mail specialist", instructions: "", spaceId: "space" };
  const chat = {
    draftId: "draft",
    dotId: "dot",
    pageId: null,
    title: "Selected conversation",
    createdAt: 1,
    serverId: "computer",
    workspaceId: "workspace",
    agentId: "agent",
  };
  const data = {
    ...emptyDotsData(),
    dots: [dot],
    spaces: [{ id: "space", name: "Space", description: "" }],
    chats: [chat],
  };
  return { request, requests, dot, chat, data };
}

async function mount(f: ReturnType<typeof fixture>, width: number, chooseServer: boolean) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 1000);
  const ports: BotsConnectionsPanelPorts = {
    request: f.request,
    confirm: async () => true,
    supports: () => true,
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(<BotsConnectionsPanel {...f} onClose={() => undefined} ports={ports} />),
  );
  if (chooseServer) {
    await page
      .getByRole("button", { name: "Registered server (Choose a server)", exact: true })
      .click();
    await page.getByRole("button", { name: "mail", exact: true }).click();
  }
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

test.each([1440, 390])(
  "beside the tool: scope, kind, last used and the run-audit reference, then Turn off removes it (%ipx)",
  async (width) => {
    const f = fixture([
      entry({ id: "a" }),
      entry({ id: "c", scope: "conversation", runId: undefined, lastUsedAt: undefined }),
    ]);
    const view = await mount(f, width, true);
    try {
      await expect.element(page.getByTestId("standing-row-a")).toBeVisible();
      const always = document.querySelector('[data-testid="standing-row-a"]')!.textContent!;
      expect(always).toContain("Sending to other people · Always here");
      expect(always).toContain("Last used");
      expect(always).toContain("Run audit reference a1b2c3d4");
      const conversation = document.querySelector('[data-testid="standing-row-c"]')!.textContent!;
      expect(conversation).toContain("For this conversation");
      expect(conversation).toContain("Not used yet");
      expect(conversation).not.toContain("Run audit reference");
      noOverflow(width);
      await act(async () => {
        await page.getByTestId("standing-turn-off-a").click();
      });
      expect(f.requests.find((request) => request.action === "revoke_standing")).toEqual({
        action: "revoke_standing",
        target,
        standingId: "a",
      });
      await expect
        .element(page.getByText("Turned off. The Bot asks first the next time."))
        .toBeVisible();
      expect(document.querySelector('[data-testid="standing-row-a"]')).toBeNull();
      expect(document.querySelector('[data-testid="standing-row-c"]')).not.toBeNull();
      // Ask-first stays exactly as the Owner set it.
      await expect
        .element(page.getByRole("switch", { name: "Ask first for send", exact: true }))
        .toHaveAttribute("aria-checked", "true");
    } finally {
      await view.unmount();
    }
  },
);

test.each([1440, 390])(
  "answers for a tool that is not on screen are listed once, with long names kept inside the panel (%ipx)",
  async (width) => {
    const long = "send_a_very_long_message_to_the_whole_distribution_list_of_the_company_today";
    const f = fixture([
      entry({
        id: "x",
        serverName: "company-mail-server-with-a-long-registered-name",
        toolName: long,
      }),
    ]);
    const view = await mount(f, width, false);
    try {
      await expect.element(page.getByText("Other tools")).toBeVisible();
      await expect.element(page.getByTestId("standing-row-x")).toBeVisible();
      expect(document.querySelectorAll('[data-testid^="standing-row-"]')).toHaveLength(1);
      noOverflow(width);
    } finally {
      await view.unmount();
    }
  },
);

test.each([1440, 390])(
  "empty, unreadable and unsupported are three different states (%ipx)",
  async (width) => {
    const empty = await mount(fixture([]), width, false);
    try {
      await expect.element(page.getByTestId("standing-empty")).toBeVisible();
      expect(document.querySelector('[data-testid="standing-unavailable"]')).toBeNull();
    } finally {
      await empty.unmount();
    }
    const broken = await mount(fixture("unavailable"), width, false);
    try {
      await expect.element(page.getByTestId("standing-unavailable")).toBeVisible();
      expect(document.querySelector('[data-testid="standing-empty"]')).toBeNull();
      expect(document.querySelector('[data-testid="standing-unavailable"]')?.textContent).toContain(
        "SONG_CONNECTIONS_UNAVAILABLE",
      );
    } finally {
      await broken.unmount();
    }
    const older = await mount(fixture("unsupported"), width, false);
    try {
      await expect.element(page.getByText("Allow Bots connections on this computer")).toBeVisible();
      expect(document.querySelector('[data-testid="standing-section"]')).toBeNull();
    } finally {
      await older.unmount();
    }
  },
);

test("turning off shows a pending state and a second press is not possible", async () => {
  let release: () => void = () => undefined;
  const f = fixture(
    [entry({ id: "a" })],
    () => new Promise<void>((resolve) => (release = resolve)),
  );
  const view = await mount(f, 390, true);
  try {
    await act(async () => {
      await page.getByTestId("standing-turn-off-a").click();
    });
    const button = document.querySelector('[data-testid="standing-turn-off-a"]')!;
    expect(button.textContent).toContain("Turning off");
    expect(button.getAttribute("aria-disabled") === "true" || button.hasAttribute("disabled")).toBe(
      true,
    );
    await act(async () => release());
    await expect.element(page.getByTestId("standing-note")).toBeVisible();
  } finally {
    await view.unmount();
  }
});

test.each([
  ["SONG_CONNECTIONS_DENIED", "Only the owner can change what is allowed without asking."],
  [
    "SONG_CONNECTIONS_UNAVAILABLE",
    "This could not be turned off (SONG_CONNECTIONS_UNAVAILABLE). It is still allowed.",
  ],
])("a refused turn off keeps the answer and says why (%s)", async (code, message) => {
  const f = fixture([entry({ id: "a" })], async () => {
    throw new Error(code);
  });
  const view = await mount(f, 1440, true);
  try {
    await act(async () => {
      await page.getByTestId("standing-turn-off-a").click();
    });
    await expect.element(page.getByTestId("standing-note")).toBeVisible();
    expect(document.querySelector('[data-testid="standing-note"]')!.textContent).toBe(message);
    expect(document.querySelector('[data-testid="standing-row-a"]')).not.toBeNull();
  } finally {
    await view.unmount();
  }
});
