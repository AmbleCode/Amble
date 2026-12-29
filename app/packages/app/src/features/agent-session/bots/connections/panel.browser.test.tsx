import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotConnectionAction,
  BotConnectionCatalog,
  BotConnectionSnapshot,
  BotConnectionsRequest,
  BotConnectionsResult,
} from "@getpaseo/protocol/bot-connections";
import { BotsConnectionsPanel, type BotsConnectionsPanelPorts } from "./panel";
import { emptyDotsData } from "../model";
import { RetainedPanelActivity } from "@/components/retained-panel";

// A desktop picker draws its rows as listbox options and the phone sheet draws buttons.
const clickOption = (name: string) =>
  page
    .getByRole("option", { name, exact: true })
    .or(page.getByRole("button", { name, exact: true }))
    .click();
const closePanel = () => undefined;
const supported = () => true;
function panelPorts(
  request: BotsConnectionsPanelPorts["request"],
  confirm: BotsConnectionsPanelPorts["confirm"],
  supports = supported,
  extras: Pick<BotsConnectionsPanelPorts, "continueConversation" | "manageTools"> = {},
): BotsConnectionsPanelPorts {
  return { request, confirm, supports, ...extras };
}
function conversationFixture(
  dot: ReturnType<typeof policyFixture>["dot"],
  chat: ReturnType<typeof policyFixture>["chat"],
) {
  return {
    dot,
    chat,
    data: {
      ...emptyDotsData(),
      dots: [dot],
      spaces: [{ id: "space", name: "Space", description: "" }],
      chats: [chat],
    },
  };
}
const appearance = vi.hoisted(() => ({ mode: "light" }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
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

function policyFixture(suppressed: boolean, resources = false) {
  const target = { agentId: "agent", dotId: "dot", workspaceId: "workspace" };
  let catalog: BotConnectionCatalog = {
    serverName: "mail",
    revision: 1,
    configRevision: "b".repeat(64),
    enabled: true,
    partial: false,
    observedAt: 1,
    tools: [
      {
        name: "lookup",
        title: "Look up mail",
        description: "Searches the selected account",
        readOnlyHint: true,
        enabled: true,
        requiresApproval: true,
      },
    ],
    ...(resources
      ? { resources: [{ uri: "mail://reviewed/inbox", name: "Reviewed inbox", enabled: false }] }
      : {}),
  };
  const snapshot = (): BotConnectionSnapshot => ({
    target,
    binding: { ...target, pageBindingRevision: 1, revision: 1, managed: true },
    currentPageBindingRevision: 1,
    nativeMcpSuppressed: suppressed,
    global: { enabled: suppressed, revision: 1 },
    specialist: { enabled: suppressed, revision: 1 },
    actions: [],
    retiredThrough: 0,
    servers: [
      {
        name: "mail",
        transport: "http",
        supported: true,
        configRevision: catalog.configRevision,
        enabled: catalog.enabled,
        catalogRevision: catalog.revision,
        toolCount: 1,
        stale: false,
        ...(resources
          ? {
              capabilities: {
                status: "supported" as const,
                auth: "registered-headers" as const,
                tools: true,
                resources: true,
                structuredContent: true,
                resourceTemplates: false as const,
                subscriptions: false as const,
                oauth: false as const,
                scope: "exact-operation" as const,
                code: null,
              },
            }
          : {}),
      },
    ],
  });
  const request = vi.fn(
    async (_server: string, input: BotConnectionsRequest): Promise<BotConnectionsResult> => {
      if (input.action === "snapshot") return { type: "snapshot", snapshot: snapshot() };
      if (input.action === "read_catalog" && suppressed) return { type: "catalog", catalog };
      if (input.action === "set_tool" && suppressed) {
        expect(input.expectedRevision).toBe(catalog.revision);
        catalog = {
          ...catalog,
          revision: catalog.revision + 1,
          tools: catalog.tools.map((tool) =>
            Object.assign({}, tool, {
              enabled: input.enabled,
              requiresApproval: input.requiresApproval,
            }),
          ),
        };
        return { type: "snapshot", snapshot: snapshot() };
      }
      if (input.action === "set_resource" && suppressed && resources) {
        expect(input.expectedRevision).toBe(catalog.revision);
        expect(input.uri).toBe("mail://reviewed/inbox");
        catalog = {
          ...catalog,
          revision: catalog.revision + 1,
          resources: catalog.resources!.map((resource) =>
            Object.assign({}, resource, { enabled: input.enabled }),
          ),
        };
        return { type: "snapshot", snapshot: snapshot() };
      }
      throw new Error("BOT_CONNECTIONS_DENIED");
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
  return { request, dot, chat, data };
}

test.each([false, true])(
  "exact resource controls require the source capability and keep enable/revoke URI-bound (supported=%s)",
  async (sourcesSupported) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const f = policyFixture(true, true);
    const confirm = vi.fn(async () => true);
    const ports = panelPortsWithSources(f.request, confirm, sourcesSupported);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(<BotsConnectionsPanel {...f} onClose={closePanel} ports={ports} />),
      );
      await page
        .getByRole("button", { name: "Registered server (Choose a server)", exact: true })
        .click();
      await page
        .getByRole("option", { name: "mail", exact: true })
        .or(page.getByRole("button", { name: "mail", exact: true }))
        .click();
      if (!sourcesSupported) {
        expect(
          container.querySelector('[role="switch"][aria-label="Enable resource Reviewed inbox"]'),
        ).toBeNull();
        expect(f.request.mock.calls.some(([, input]) => input.action === "set_resource")).toBe(
          false,
        );
        expect(confirm).not.toHaveBeenCalled();
        await expect
          .element(page.getByRole("switch", { name: "Enable tool lookup", exact: true }))
          .toBeVisible();
        return;
      }
      const toggle = page.getByRole("switch", {
        name: "Enable resource Reviewed inbox",
        exact: true,
      });
      await expect.element(toggle).toHaveAttribute("aria-checked", "false");
      await toggle.click();
      await expect.element(toggle).toHaveAttribute("aria-checked", "true");
      expect(confirm).toHaveBeenCalledExactlyOnceWith({
        title: "Enable this exact resource?",
        message: "mail://reviewed/inbox",
        confirmLabel: "Enable resource",
      });
      await toggle.click();
      await expect.element(toggle).toHaveAttribute("aria-checked", "false");
      expect(confirm).toHaveBeenCalledOnce();
      expect(
        f.request.mock.calls
          .filter(([, input]) => input.action === "set_resource")
          .map(([, input]) => input),
      ).toEqual([
        {
          action: "set_resource",
          target: { agentId: "agent", dotId: "dot", workspaceId: "workspace" },
          serverName: "mail",
          uri: "mail://reviewed/inbox",
          expectedRevision: 1,
          enabled: true,
        },
        {
          action: "set_resource",
          target: { agentId: "agent", dotId: "dot", workspaceId: "workspace" },
          serverName: "mail",
          uri: "mail://reviewed/inbox",
          expectedRevision: 2,
          enabled: false,
        },
      ]);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("Responsibilities opens the in-panel conversation and ignores retained hidden callbacks", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const f = retentionFixture();
  const onResponsibilities = vi.fn();
  const ports = panelPorts(f.request, async () => true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const render = (active: boolean) =>
    act(async () =>
      root.render(
        <RetainedPanelActivity active={active}>
          <BotsConnectionsPanel
            data={f.data}
            dot={f.dot}
            chat={f.chatA}
            ports={ports}
            onClose={closePanel}
            onResponsibilities={onResponsibilities}
          />
        </RetainedPanelActivity>,
      ),
    );
  try {
    await render(true);
    await page.getByRole("button", { name: "Conversation (Conversation A)", exact: true }).click();
    await page
      .getByRole("option", { name: "Conversation B", exact: true })
      .or(page.getByRole("button", { name: "Conversation B", exact: true }))
      .click();
    await page.getByRole("button", { name: "Responsibilities", exact: true }).click();
    expect(onResponsibilities).toHaveBeenCalledExactlyOnceWith({
      dotId: f.dot.id,
      draftId: f.chatB.draftId,
    });
    await render(false);
    const button = [...container.querySelectorAll<HTMLElement>('[role="button"]')].find(
      (candidate) => candidate.textContent === "Responsibilities",
    );
    expect(button).toBeDefined();
    await act(async () => button!.click());
    expect(onResponsibilities).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

function retentionFixture() {
  const f = policyFixture(true);
  const chatA = {
    ...f.chat,
    draftId: "draft-a",
    title: "Conversation A",
    serverId: "computer-a",
    workspaceId: "workspace-a",
    agentId: "agent-a",
  };
  const chatB = {
    ...chatA,
    draftId: "draft-b",
    title: "Conversation B",
    serverId: "computer-b",
    workspaceId: "workspace-b",
    agentId: "agent-b",
  };
  const data = { ...f.data, chats: [chatA, chatB] };
  const createdAt = Date.now();
  let unknown = false;
  const savedAction = (target: BotConnectionAction["target"]): BotConnectionAction => ({
    id: `${target.agentId}-action`,
    sequence: 1,
    digest: "a".repeat(64),
    target,
    requestedBy: target.agentId,
    serverName: "mail",
    toolName: "send",
    status: unknown ? "unknown" : "pending",
    createdAt,
    expiresAt: createdAt + 3600000,
    pageBindingRevision: 1,
    bindingRevision: 1,
    globalRevision: 1,
    specialistRevision: 1,
    catalogRevision: 1,
    configRevision: "b".repeat(64),
    requiresApproval: true,
    inputSchema: '{"type":"object","title":"Reviewed schema for A"}',
    arguments: { text: "PRIVATE_ACTION_A" },
    decidedBy: null,
    result: null,
    code: unknown ? "BOT_CONNECTIONS_UNKNOWN" : null,
  });
  const request = vi.fn(
    async (server: string, input: BotConnectionsRequest): Promise<BotConnectionsResult> => {
      expect(server).toBe(input.target.agentId === chatA.agentId ? chatA.serverId : chatB.serverId);
      if (input.action === "snapshot") {
        const {
          id,
          sequence,
          digest,
          serverName,
          toolName,
          status,
          createdAt: actionCreatedAt,
          expiresAt,
        } = savedAction(input.target);
        return {
          type: "snapshot",
          snapshot: {
            target: input.target,
            binding: { ...input.target, pageBindingRevision: 1, revision: 1, managed: true },
            currentPageBindingRevision: 1,
            nativeMcpSuppressed: true,
            global: { enabled: true, revision: 1 },
            specialist: { enabled: true, revision: 1 },
            retiredThrough: 0,
            actions:
              input.target.agentId === chatA.agentId
                ? [
                    {
                      id,
                      sequence,
                      digest,
                      serverName,
                      toolName,
                      status,
                      createdAt: actionCreatedAt,
                      expiresAt,
                    },
                  ]
                : [],
            servers: [
              {
                name: "mail",
                transport: "http",
                supported: true,
                configRevision: "b".repeat(64),
                enabled: true,
                catalogRevision: 1,
                toolCount: 0,
                stale: false,
              },
            ],
          },
        };
      }
      if (input.action === "read_catalog")
        return {
          type: "catalog",
          catalog: {
            serverName: "mail",
            revision: 1,
            configRevision: "b".repeat(64),
            enabled: true,
            partial: false,
            observedAt: 1,
            tools: [],
          },
        };
      if (input.action === "read_action")
        return { type: "action", action: savedAction(input.target) };
      throw new Error("response lost; outcome not established");
    },
  );
  return {
    dot: f.dot,
    data,
    chatA,
    chatB,
    request,
    markUnknown: () => {
      unknown = true;
    },
  };
}

test("retains exact pending review and disclosure across picker, disconnect, missing selection and retained-sheet dismissal", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 1100);
  const f = retentionFixture();
  let online = true;
  let visible = true;
  let data = f.data;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const onClose = vi.fn();
  let ports = panelPorts(
    f.request,
    async () => true,
    () => online,
  );
  const render = () =>
    root.render(
      <RetainedPanelActivity active={visible}>
        <BotsConnectionsPanel
          data={data}
          dot={f.dot}
          chat={f.chatA}
          onClose={onClose}
          ports={ports}
        />
      </RetainedPanelActivity>,
    );
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  try {
    await act(async () => render());
    await click("Registered server (Choose a server)");
    await clickOption("mail");
    await clickOption("mail · send · pending");
    await click("Show reviewed schema");
    await click("Approve & run");
    await expect
      .element(page.getByRole("button", { name: "Recover exact action", exact: true }))
      .toBeEnabled();
    const original = structuredClone(
      f.request.mock.calls.find(([, input]) => input.action === "decide_action")![1],
    );
    await click("Conversation (Conversation A)");
    await clickOption("Conversation B");
    await expect
      .element(page.getByRole("button", { name: "Refresh status", exact: true }))
      .toBeEnabled();
    await expect
      .element(page.getByText('"text": "PRIVATE_ACTION_A"', { exact: false }))
      .not.toBeVisible();
    await click("Registered server (Choose a server)");
    await clickOption("mail");
    await click("Conversation (Conversation B)");
    await clickOption("Conversation A");
    await expect
      .element(page.getByRole("button", { name: "Hide reviewed schema", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Registered server (mail)", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Recover exact action", exact: true }))
      .toBeEnabled();
    const bReads = f.request.mock.calls.filter(
      ([, input]) => input.target.agentId === f.chatB.agentId,
    ).length;
    online = false;
    await act(async () => render());
    await expect
      .element(page.getByRole("button", { name: "Recover exact action", exact: true }))
      .toBeDisabled();
    const offlineCount = f.request.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 3200));
    expect(f.request).toHaveBeenCalledTimes(offlineCount);
    data = { ...f.data, chats: [] };
    await act(async () => render());
    await expect
      .element(page.getByText('"text": "PRIVATE_ACTION_A"', { exact: false }))
      .not.toBeVisible();
    data = f.data;
    await act(async () => render());
    await expect
      .element(page.getByRole("button", { name: "Hide reviewed schema", exact: true }))
      .toBeDisabled();
    await click("Close");
    expect(onClose).toHaveBeenCalledTimes(1);
    visible = false;
    await act(async () => render());
    online = true;
    await act(async () => render());
    const hiddenCount = f.request.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 3200));
    expect(f.request).toHaveBeenCalledTimes(hiddenCount);
    visible = true;
    await act(async () => render());
    await expect
      .element(page.getByRole("button", { name: "Hide reviewed schema", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Recover exact action", exact: true }))
      .toBeEnabled();
    expect(
      f.request.mock.calls
        .filter(([, input]) => input.action === "decide_action")
        .map(([, input]) => input),
    ).toEqual([original]);
    f.markUnknown();
    const replacementRequest = vi.fn((server: string, input: BotConnectionsRequest) =>
      f.request(server, input),
    );
    ports = panelPorts(
      replacementRequest,
      async () => true,
      () => online,
    );
    await act(async () => render());
    await click("Recover exact action");
    await expect
      .element(
        page.getByText("It may have run. Check the account. It can't run again.", { exact: true }),
      )
      .toBeVisible();
    expect(
      f.request.mock.calls
        .filter(([, input]) => input.action === "decide_action")
        .map(([, input]) => input),
    ).toEqual([original]);
    expect(
      f.request.mock.calls.filter(([, input]) => input.target.agentId === f.chatB.agentId),
    ).toHaveLength(bReads);
    expect(
      f.request.mock.calls.findLast(([, input]) => input.action === "read_action")?.[1],
    ).toMatchObject({
      actionId: "agent-a-action",
      target: {
        agentId: f.chatA.agentId,
        workspaceId: f.chatA.workspaceId,
        dotId: f.dot.id,
      },
    });
    expect(replacementRequest).toHaveBeenCalledWith(f.chatA.serverId, {
      action: "read_action",
      target: { agentId: f.chatA.agentId, workspaceId: f.chatA.workspaceId, dotId: f.dot.id },
      actionId: "agent-a-action",
    });
    const beforeSupportReplacement = f.request.mock.calls.length;
    ports = panelPorts(
      replacementRequest,
      async () => true,
      () => false,
    );
    await act(async () => render());
    await expect
      .element(page.getByRole("button", { name: "Hide reviewed schema", exact: true }))
      .toBeDisabled();
    expect(f.request).toHaveBeenCalledTimes(beforeSupportReplacement);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("requires both inherited and explicit activity and rejects a confirmation from an earlier visibility generation", async () => {
  appearance.mode = "dark";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 1100);
  const f = retentionFixture();
  let inherited = true;
  let active = false;
  let finish!: (value: boolean) => void;
  const confirm = vi.fn(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const ports = panelPorts(f.request, confirm);
  const render = () =>
    root.render(
      <RetainedPanelActivity active={inherited}>
        <BotsConnectionsPanel
          data={f.data}
          dot={f.dot}
          chat={f.chatA}
          active={active}
          onClose={closePanel}
          ports={ports}
        />
      </RetainedPanelActivity>,
    );
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  try {
    await act(async () => render());
    await new Promise((resolve) => setTimeout(resolve, 3200));
    expect(f.request).not.toHaveBeenCalled();
    active = true;
    inherited = false;
    await act(async () => render());
    expect(f.request).not.toHaveBeenCalled();
    inherited = true;
    await act(async () => render());
    await clickOption("mail · send · pending");
    await click("Approve & run");
    expect(confirm).toHaveBeenCalledTimes(1);
    active = false;
    await act(async () => render());
    active = true;
    await act(async () => render());
    await act(async () => finish(true));
    expect(f.request.mock.calls.some(([, input]) => input.action === "decide_action")).toBe(false);
    await expect
      .element(page.getByRole("button", { name: "Approve & run", exact: true }))
      .toBeEnabled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("retains independent Enabled and Ask first decisions using real switches", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 1100);
  const f = policyFixture(true);
  const confirm = vi.fn(async () => true);
  const container = document.createElement("div");
  container.style.padding = "12px";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const ports = panelPorts(f.request, confirm);
  try {
    await act(async () =>
      root.render(<BotsConnectionsPanel {...f} onClose={closePanel} ports={ports} />),
    );
    await page
      .getByRole("button", { name: "Registered server (Choose a server)", exact: true })
      .click();
    await page
      .getByRole("option", { name: "mail", exact: true })
      .or(page.getByRole("button", { name: "mail", exact: true }))
      .click();
    const ask = page.getByRole("switch", { name: "Ask first for lookup", exact: true });
    await expect.element(ask).toHaveAttribute("aria-checked", "true");
    await ask.click();
    await expect.element(ask).toHaveAttribute("aria-checked", "false");
    expect(confirm).toHaveBeenCalledTimes(1);
    await page.getByRole("switch", { name: "Enable tool lookup", exact: true }).click();
    await expect.element(ask).toBeDisabled();
    await expect.element(ask).toHaveAttribute("aria-checked", "false");
    await expect
      .element(page.getByRole("switch", { name: "Enable server mail", exact: true }))
      .toHaveAttribute("aria-checked", "true");
    expect(
      f.request.mock.calls
        .filter(([, input]) => input.action === "set_tool")
        .map(([, input]) => input),
    ).toEqual([
      expect.objectContaining({ enabled: true, requiresApproval: false, expectedRevision: 1 }),
      expect.objectContaining({ enabled: false, requiresApproval: false, expectedRevision: 2 }),
    ]);
    expect(container.scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("reports unsupported native sessions explicitly and cannot enable or discover connections", async () => {
  appearance.mode = "dark";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 1100);
  const f = policyFixture(false);
  const confirm = vi.fn(async () => true);
  const manageTools = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const ports = panelPorts(f.request, confirm, supported, { manageTools });
  try {
    await act(async () =>
      root.render(<BotsConnectionsPanel {...f} onClose={closePanel} ports={ports} />),
    );
    await expect
      .element(
        page.getByText(
          "Unavailable for this provider. These switches don't govern its own tools.",
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect
      .element(
        page.getByRole("switch", {
          name: "Allow Bots connections on this computer",
          exact: true,
        }),
      )
      .toBeDisabled();
    await expect
      .element(
        page.getByRole("switch", { name: "Allow connections for this specialist", exact: true }),
      )
      .toBeDisabled();
    await page
      .getByRole("button", { name: "Registered server (Choose a server)", exact: true })
      .click();
    await page
      .getByRole("option", { name: "mail", exact: true })
      .or(page.getByRole("button", { name: "mail", exact: true }))
      .click();
    await expect
      .element(page.getByRole("button", { name: "Discover / refresh tools", exact: true }))
      .toBeDisabled();
    await page.getByRole("button", { name: "Manage registered tools", exact: true }).click();
    expect(manageTools).toHaveBeenCalledWith("computer");
    expect(confirm).not.toHaveBeenCalled();
    expect(
      f.request.mock.calls.every(([, input]) =>
        ["snapshot", "read_catalog"].includes(input.action),
      ),
    ).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("a fresh revoked conversation can review metadata and clear its exact grants without a snapshot", async () => {
  appearance.mode = "dark";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 1100);
  const f = policyFixture(true);
  const target = { agentId: f.chat.agentId, workspaceId: f.chat.workspaceId, dotId: f.dot.id };
  let removed = false;
  const request = vi.fn(
    async (_server: string, input: BotConnectionsRequest): Promise<BotConnectionsResult> => {
      if (input.action === "recover_binding")
        return {
          type: "binding-recovery",
          target,
          cleanup: removed ? null : { bindingRevision: 8, pageBindingRevision: 3 },
        };
      if (input.action === "cleanup_binding") {
        expect(input).toEqual({
          action: "cleanup_binding",
          target,
          expectedRevision: 8,
          expectedPageBindingRevision: 3,
        });
        removed = true;
        return { type: "unbound", target };
      }
      throw new Error("BOT_CONNECTIONS_DENIED");
    },
  );
  const confirm = vi.fn(async () => true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const ports = panelPorts(request, confirm);
  try {
    await act(async () =>
      root.render(<BotsConnectionsPanel {...f} onClose={closePanel} ports={ports} />),
    );
    await expect
      .element(page.getByRole("button", { name: "Review revoked connection grants", exact: true }))
      .toBeEnabled();
    await expect
      .element(page.getByText("Also restores interrupted cleanups.", { exact: true }))
      .toBeVisible();
    expect(removed).toBe(false);
    await page
      .getByRole("button", { name: "Review revoked connection grants", exact: true })
      .click();
    await expect
      .element(page.getByRole("button", { name: "Clear revoked connection grants", exact: true }))
      .toBeEnabled();
    expect(removed).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
    await page
      .getByRole("button", { name: "Clear revoked connection grants", exact: true })
      .click();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ destructive: true, confirmLabel: "Clear revoked grants" }),
    );
    await expect
      .element(page.getByText("Nothing revoked to clear.", { exact: true }))
      .toBeVisible();
    expect(removed).toBe(true);
    expect(
      request.mock.calls.filter(([, input]) => input.action === "cleanup_binding"),
    ).toHaveLength(1);
    expect(
      request.mock.calls.some(([, input]) =>
        ["run_action", "decide_action", "remove_binding"].includes(input.action),
      ),
    ).toBe(false);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
// The Slack specialist association has its own browser test; keep it out of these panel fixtures.
vi.mock("./slack-association", () => ({ BotsSlackAssociation: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name] ?? name),
  }),
}));

test.each([
  [1440, "light"],
  [390, "dark"],
  [320, "dark"],
] as const)(
  "Bots reviews exact connection action and recovers its result at %ipx in %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const target = { agentId: "agent", dotId: "dot", workspaceId: "workspace" };
    let action: BotConnectionAction = {
      id: "reviewed-action",
      sequence: 1,
      digest: "a".repeat(64),
      target,
      requestedBy: "agent",
      serverName: "mail",
      toolName: "send",
      status: "pending",
      createdAt: 1,
      expiresAt: Date.now() + 3600000,
      pageBindingRevision: 1,
      bindingRevision: 1,
      globalRevision: 1,
      specialistRevision: 1,
      catalogRevision: 1,
      configRevision: "b".repeat(64),
      requiresApproval: true,
      inputSchema: '{"type":"object","required":["text"]}',
      arguments: { text: "The owner must review this exact message before sending." },
      decidedBy: null,
      result: null,
      code: null,
    };
    const snapshot = (): BotConnectionSnapshot => ({
      target,
      binding: { ...target, pageBindingRevision: 1, revision: 1, managed: true },
      currentPageBindingRevision: 1,
      nativeMcpSuppressed: true,
      global: { enabled: true, revision: 1 },
      specialist: { enabled: true, revision: 1 },
      servers: [],
      actions: [
        {
          id: action.id,
          sequence: action.sequence,
          digest: action.digest,
          serverName: action.serverName,
          toolName: action.toolName,
          status: action.status,
          createdAt: action.createdAt,
          expiresAt: action.expiresAt,
        },
      ],
      retiredThrough: 0,
    });
    let effects = 0;
    const request = vi.fn(
      async (_server: string, input: BotConnectionsRequest): Promise<BotConnectionsResult> => {
        if (input.action === "snapshot") return { type: "snapshot", snapshot: snapshot() };
        if (input.action === "read_action") return { type: "action", action };
        if (input.action === "list_history")
          return { type: "history", actions: snapshot().actions };
        if (input.action === "decide_action") {
          expect(input).not.toHaveProperty("arguments");
          expect(input.expectedDigest).toBe(action.digest);
          if (input.decision === "approve") {
            effects++;
            action = {
              ...action,
              status: "result",
              decidedBy: "local-owner",
              result: { text: "Confirmed service response.", isError: false, truncated: false },
            };
            throw new Error("response lost after saved service result");
          }
          action = { ...action, status: "declined", decidedBy: "local-owner" };
          return { type: "action", action };
        }
        throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
      },
    );
    const dot = {
      id: "dot",
      name: "Writer with deliberately long specialist name",
      instructions: "",
      spaceId: "space",
    };
    const chat = {
      draftId: "draft",
      dotId: "dot",
      pageId: null,
      title: "Selected existing conversation",
      createdAt: 1,
      serverId: "computer",
      workspaceId: "workspace",
      agentId: "agent",
    };
    const fixture = conversationFixture(dot, chat);
    const confirm = vi.fn(async () => true);
    const continueConversation = vi.fn(async () => {});
    const container = document.createElement("div");
    container.style.minHeight = "100vh";
    container.style.padding = "12px";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const ports = panelPorts(request, confirm, supported, { continueConversation });
    try {
      await act(async () =>
        root.render(
          <BotsConnectionsPanel
            data={fixture.data}
            dot={fixture.dot}
            chat={fixture.chat}
            onClose={closePanel}
            ports={ports}
          />,
        ),
      );
      await page.getByRole("button", { name: "mail · send · pending", exact: true }).click();
      await expect.element(page.getByText("Exact stored arguments", { exact: true })).toBeVisible();
      expect(container.textContent).toContain(
        "The owner must review this exact message before sending.",
      );
      expect(effects).toBe(0);
      await page.getByRole("button", { name: "Show reviewed schema", exact: true }).click();
      expect(container.textContent).toContain('"required":["text"]');
      await page.getByRole("button", { name: "Approve & run", exact: true }).click();
      expect(confirm).toHaveBeenCalled();
      expect(effects).toBe(1);
      await page.getByRole("button", { name: "Recover exact action", exact: true }).click();
      await expect
        .element(page.getByText("Confirmed service response.", { exact: true }))
        .toBeVisible();
      expect(effects).toBe(1);
      await page.getByRole("button", { name: "Continue conversation", exact: true }).click();
      expect(continueConversation).toHaveBeenCalledWith(
        { ...target, serverId: "computer" },
        expect.objectContaining({ id: action.id, digest: action.digest, status: "result" }),
      );
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../../output/bot-connections-20261018/action-${width}-${mode}.png`,
        element: container,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

function panelPortsWithSources(
  request: BotsConnectionsPanelPorts["request"],
  confirm: BotsConnectionsPanelPorts["confirm"],
  sourcesSupported: boolean,
): BotsConnectionsPanelPorts {
  return { ...panelPorts(request, confirm), supportsSources: () => sourcesSupported };
}
