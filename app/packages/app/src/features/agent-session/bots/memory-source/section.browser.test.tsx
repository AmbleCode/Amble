import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotMemorySourceRequest,
  BotMemorySourceResult,
  BotMemorySourceView,
} from "@getpaseo/protocol/bot-memory-source";
import type {
  BotConnectionCatalog,
  BotConnectionsRequest,
  BotConnectionsResult,
} from "@getpaseo/protocol/bot-connections";
import { i18n } from "@/i18n/i18next";
import { darkTheme } from "@/styles/theme";
import { BotAppMemorySection } from "./section";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? styles(theme) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: unknown, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown, rt?: object) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme, { breakpoint: "md" }),
          ...uniProps?.(theme, { breakpoint: "md" }),
        });
      },
  };
});

const target = { serverId: "host", agentId: "agent", workspaceId: "workspace", dotId: "dot" };
const catalog: BotConnectionCatalog = {
  serverName: "mail",
  revision: 3,
  configRevision: "a".repeat(64),
  enabled: true,
  partial: false,
  observedAt: 1,
  tools: [],
  resources: [{ uri: "mail://inbox", name: "Inbox", enabled: true }],
};
function view(patch: Partial<BotMemorySourceView> = {}): BotMemorySourceView {
  return {
    agentId: "agent",
    serverName: "mail",
    operationKind: "resource",
    operationName: "mail://inbox",
    expiresAt: Date.now() + 86_400_000,
    status: "ok",
    attemptedAt: Date.now(),
    copiedAt: Date.now(),
    current: true,
    truncated: false,
    text: "Three new messages.",
    ...patch,
  };
}
const result = (source: BotMemorySourceView | null): BotMemorySourceResult => ({
  type: "source",
  source,
});

let root: Root;
let container: HTMLDivElement;
type Request = (serverId: string, value: BotMemorySourceRequest) => Promise<BotMemorySourceResult>;
type Connections = (
  serverId: string,
  value: BotConnectionsRequest,
) => Promise<BotConnectionsResult>;
const request = vi.fn<Request>();
const connections = vi.fn<Connections>();
const confirm = vi.fn(async () => true);
const ports = { supports: () => true, request, connections };

async function show(shown: BotConnectionCatalog | null = catalog) {
  await act(async () =>
    root.render(
      <BotAppMemorySection
        target={target}
        catalog={shown}
        ports={ports}
        confirm={confirm}
        active
      />,
    ),
  );
}
beforeEach(async () => {
  await i18n.changeLanguage("en");
  request.mockReset();
  connections.mockReset();
  confirm.mockReset();
  confirm.mockResolvedValue(true);
  container = document.createElement("div");
  container.style.cssText = `max-width:360px;margin:auto;padding:16px;background:${darkTheme.colors.surface0};min-height:600px`;
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

test("starts off, says what is read, and asks for an app first", async () => {
  request.mockResolvedValue(result(null));
  await show(null);
  await expect.element(page.getByText("No app memory")).toBeVisible();
  await expect.element(page.getByText("Off until you choose.", { exact: false })).toBeVisible();
  await expect
    .element(page.getByText("Choose an app above to pick what to remember."))
    .toBeVisible();
  expect(request.mock.calls.map(([, value]) => value.action)).toEqual(["get"]);
  expect(connections).not.toHaveBeenCalled();
});

const reviewing: Connections = async (_server, value) => {
  if (value.action !== "capture_monitor_source") throw new Error("unexpected");
  return {
    type: "monitor-source",
    source: {
      target: value.target,
      serverName: value.serverName,
      pageBindingRevision: 1,
      bindingRevision: 1,
      globalRevision: 1,
      specialistRevision: 1,
      catalogRevision: value.expectedCatalogRevision,
      configRevision: value.expectedConfigRevision,
      operation: value.operation,
      scope: "exact-operation",
      expiresAt: value.expiresAt,
      seal: "b".repeat(64),
    },
  };
};

test("saving reviews the exact operation first, then saves what was sealed", async () => {
  request.mockImplementation(async (_server, value) =>
    result(value.action === "set" ? view() : null),
  );
  connections.mockImplementation(reviewing);
  await show();
  await page.getByTestId("bot-app-memory-operation").click();
  await page.getByText("Resource: Inbox").click();
  await page.getByTestId("bot-app-memory-save").click();
  await expect.element(page.getByText("Three new messages.")).toBeVisible();
  expect(connections.mock.calls[0]![1]).toMatchObject({
    action: "capture_monitor_source",
    serverName: "mail",
    operation: { kind: "resource", uri: "mail://inbox" },
    expectedCatalogRevision: 3,
  });
  expect(request.mock.calls.at(-1)![1]).toMatchObject({ action: "set", agentId: "agent" });
});

test("a changed access says the copy is gone and offers no read", async () => {
  request.mockResolvedValue(
    result(view({ status: "needs_review", current: false, text: null, copiedAt: null })),
  );
  await show();
  await expect
    .element(page.getByText("Access changed, so the copy was deleted.", { exact: false }))
    .toBeVisible();
  await expect.element(page.getByTestId("bot-app-memory-read")).toBeDisabled();
  expect(page.getByTestId("bot-app-memory-copy").elements()).toHaveLength(0);
});

test("removing asks first, and a refused confirmation changes nothing", async () => {
  request.mockImplementation(async (_server, value) =>
    result(value.action === "remove" ? null : view()),
  );
  confirm.mockResolvedValueOnce(false);
  await show();
  await page.getByTestId("bot-app-memory-remove").click();
  await expect.element(page.getByText("Three new messages.")).toBeVisible();
  expect(request.mock.calls.map(([, value]) => value.action)).toEqual(["get"]);
  await page.getByTestId("bot-app-memory-remove").click();
  await expect.element(page.getByText("No app memory")).toBeVisible();
  expect(request.mock.calls.at(-1)![1]).toEqual({ action: "remove", agentId: "agent" });
});

test("a failed load offers to try again", async () => {
  request.mockRejectedValueOnce(new Error("offline"));
  request.mockResolvedValueOnce(result(view()));
  await show();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.element(page.getByText("Three new messages.")).toBeVisible();
});
