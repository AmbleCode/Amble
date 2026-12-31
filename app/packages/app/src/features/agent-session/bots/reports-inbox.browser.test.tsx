import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { BotKnowledgeAnyRequest, BotReport } from "@getpaseo/protocol/bot-knowledge";
import { REPORTS_REFRESH_MS, ReportsInbox } from "./reports-inbox";

const appearance = vi.hoisted(() => ({ mode: "light" }));
const host = vi.hoisted(() => ({
  connected: true,
  status: null as string | null,
  supported: true,
  failing: false,
}));
const store = vi.hoisted(() => ({
  feeds: [] as { id: string; name: string }[],
  reports: [] as BotReport[],
}));
vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? name));
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeConnectionStatus: () => host.status ?? (host.connected ? "online" : "offline"),
  useHosts: () => [{ serverId: "host", label: "Studio Mac" }],
}));
// The speech engine, as far as a report's button asks it.
const spoken = vi.hoisted(() => ({ toggled: [] as string[], stopped: [] as string[] }));
vi.mock("@/features/voice/reply-speech", () => ({
  ReplySpeechProvider: ({ children }: { children: React.ReactNode }) => children,
  useReplySpeechOptional: () => ({
    speakingId: null,
    toggle: (id: string, text: string) => spoken.toggled.push(`${id}|${text}`),
    stopIfSpeaking: (id: string) => spoken.stopped.push(id),
  }),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
vi.mock("@/components/settings/headings/settings-info-tip", () => ({
  SettingsInfoTip: () => null,
}));
// The computer's store, as far as the inbox asks it.
vi.mock("./host-capabilities", () => ({
  supportsBotsKnowledge: () => host.supported,
  supportsBotReportDelete: () => host.supported,
  requestBotsKnowledge: async (_hostId: string, request: BotKnowledgeAnyRequest) => {
    if (host.failing) throw new Error("BOT_REPORTS_UNAVAILABLE");
    const summary = (feed: { id: string; name: string }) => {
      const own = store.reports.filter((report) => report.feedId === feed.id);
      const unread = own.filter((report) => !report.read).length;
      return { ...feed, unread, total: own.length, createdAt: 1 };
    };
    switch (request.action) {
      case "report_feeds":
        return { type: "report-feeds", feeds: store.feeds.map(summary) };
      case "report_list":
        return {
          type: "reports",
          unread: store.reports.filter((report) => !report.read).length,
          reports: store.reports.filter(
            (report) => !request.feedId || report.feedId === request.feedId,
          ),
        };
      case "report_mark": {
        const report = store.reports.find((row) => row.id === request.reportId)!;
        store.reports = store.reports.map((row) =>
          row.id === report.id ? { ...row, read: request.read } : row,
        );
        return { type: "report", report: { ...report, read: request.read } };
      }
      case "report_delete": {
        const gone = store.reports.find((row) => row.id === request.reportId)!;
        store.reports = store.reports.filter((row) => row !== gone);
        return {
          type: "report-feed",
          feed: summary(store.feeds.find((feed) => feed.id === gone.feedId)!),
        };
      }
      case "report_mark_all_read":
        store.reports = store.reports.map((row) =>
          row.feedId === request.feedId ? { ...row, read: true } : row,
        );
        return {
          type: "report-feed",
          feed: summary(store.feeds.find((feed) => feed.id === request.feedId)!),
        };
      case "report_create_feed": {
        const feed = { id: `f_${store.feeds.length}`, name: request.name };
        store.feeds.push(feed);
        return { type: "report-feed", feed: summary(feed) };
      }
      default:
        throw new Error(request.action);
    }
  },
}));
vi.mock("react-native-svg", async (importOriginal) => {
  const react = await import("react");
  const entries = [
    "Svg",
    "SvgXml",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
  ].map((name) => {
    const tag = name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  // The stub covers the names this file does not draw.
  return { ...(await importOriginal<object>()), ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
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
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});

const report = (id: string, feedId: string, title: string): BotReport => ({
  id,
  feedId,
  feedName: feedId === "f_0" ? "Backups" : "Briefs",
  title,
  body: `Body of ${title}`,
  severity: "info",
  read: false,
  createdAt: 1_700_000_000_000,
});

let container: HTMLDivElement;
let root: ReturnType<typeof createRegistriesRoot>;
const draw = () => act(async () => root.render(<ReportsInbox hostId="host" />));
const find = (testId: string) => container.querySelector(`[data-testid="${testId}"]`);
const press = (testId: string) => act(async () => page.getByTestId(testId).click());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.assign(host, { connected: true, status: null, supported: true, failing: false });
  store.feeds = [];
  store.reports = [];
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

function twoFeeds() {
  store.feeds = [
    { id: "f_0", name: "Backups" },
    { id: "f_1", name: "Briefs" },
  ];
  store.reports = [report("r_1", "f_0", "Backup done"), report("r_2", "f_1", "Morning brief")];
}

test("an empty inbox says how to fill it, and a new feed closes its field", async () => {
  await draw();
  await expect.element(page.getByTestId("reports-empty")).toBeVisible();
  expect(find("reports-feed-all")).toBeNull();
  await press("reports-new-feed");
  await act(async () => page.getByTestId("reports-new-feed-name").fill("Backups"));
  await press("reports-create-feed");
  await expect.element(page.getByTestId("reports-feed-f_0")).toBeVisible();
  expect(find("reports-new-feed-name")).toBeNull();
});

test("feeds filter, opening marks read and mark all read clears the count", async () => {
  twoFeeds();
  await draw();
  await expect.element(page.getByTestId("reports-unread")).toHaveTextContent("2 unread");
  await press("reports-feed-f_0");
  await expect.element(page.getByTestId("report-r_1")).toBeVisible();
  expect(find("report-r_2")).toBeNull();
  await press("reports-mark-all");
  await expect.element(page.getByTestId("reports-unread")).toHaveTextContent("1 unread");
  expect(find("report-unread-r_1")).toBeNull();
  await press("reports-feed-all");
  await press("report-open-r_2");
  await expect.element(page.getByTestId("report-body-r_2")).toHaveTextContent("Morning brief");
  expect(find("reports-unread")).toBeNull();
  await press("report-open-r_2");
  expect(find("report-body-r_2")).toBeNull();
});

test("a report filed while the page is open appears without pressing Refresh", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  twoFeeds();
  await draw();
  await expect.element(page.getByTestId("report-r_1")).toBeVisible();
  store.reports.push(report("r_3", "f_0", "Second backup"));
  await act(async () => vi.advanceTimersByTime(REPORTS_REFRESH_MS));
  await expect.element(page.getByTestId("report-r_3")).toBeVisible();
});

test("a failed read is shown and Refresh recovers; offline keeps what was read", async () => {
  host.failing = true;
  await draw();
  await expect.element(page.getByRole("alert")).toBeVisible();
  expect(find("reports-empty")).toBeNull();
  host.failing = false;
  twoFeeds();
  await press("reports-refresh");
  await expect.element(page.getByTestId("report-r_1")).toBeVisible();
  expect(container.querySelector('[role="alert"]')).toBeNull();
  host.connected = false;
  host.supported = false;
  await act(async () => root.render(<ReportsInbox hostId="host" />));
  await expect
    .element(page.getByTestId("reports-offline"))
    .toHaveTextContent("Studio Mac is offline. Reconnect it to see new reports.");
  // Another feed could not be read now, so what was read cannot be filtered away.
  await expect.element(page.getByTestId("reports-feed-f_0")).toBeDisabled();
  await expect.element(page.getByTestId("report-r_1")).toBeVisible();
  expect(find("reports-refresh")).toBeNull();
});

test("a computer already offline says so, but not while it is first connecting", async () => {
  Object.assign(host, { connected: false, supported: false, status: "connecting" });
  await draw();
  expect(find("reports-inbox")).toBeNull();
  host.status = "offline";
  await draw();
  await expect.element(page.getByTestId("reports-offline")).toBeVisible();
  expect(find("reports-empty")).toBeNull();
});

test("an opened report can be read aloud, and closing it stops the voice", async () => {
  twoFeeds();
  await draw();
  expect(find("report-read-r_1")).toBeNull();
  await press("report-open-r_1");
  await press("report-read-r_1");
  expect(spoken.toggled[0]).toContain("report:r_1|Backup done.");
  await press("report-open-r_1");
  expect(spoken.stopped).toContain("report:r_1");
});

test("one report can be deleted, and the others stay", async () => {
  twoFeeds();
  await draw();
  await press("report-open-r_1");
  await press("report-delete-r_1");
  await expect.poll(() => find("report-r_1")).toBeNull();
  expect(find("report-r_2")).not.toBeNull();
});
