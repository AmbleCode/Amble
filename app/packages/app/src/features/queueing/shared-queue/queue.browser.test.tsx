import React, { act, useCallback, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import { QueueActionButtons } from "@/composer/queue-actions";
import {
  moveQueuedComposerMessage,
  type QueueWriter,
  type QueuedComposerMessage,
} from "@/composer/actions";
import { ComposerQueuePill } from "@/composer/queue-pill";
import {
  PendingQueue,
  SharedQueueEditDetails,
  queueDisclosureScope,
  useHostQueueToggle,
  useSharedQueueComposerEdit,
} from "./index";
import { EditingTextInput } from "@/components/ui/text-input";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useSessionStore } from "@/stores/session-store";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WindowLayoutProvider } from "@/window-layout";
import { QueueMessage } from "./message";
import { AttachmentFrame, AttachmentLabel } from "@/components/attachment-pill";
import { useSharedQueueStore, updateSharedQueue } from "./store";
import {
  darkTheme as queueCaptureTheme,
  lightTheme as queueLightCaptureTheme,
} from "@/styles/theme";

const mocks = vi.hoisted(() => ({
  cancel: vi.fn(),
  send: vi.fn(),
  edit: vi.fn(),
  getImage: vi.fn(),
  getFileToken: vi.fn(),
  supportFileTokens: false,
  supportEdit: false,
  supportComposerEdit: false,
  supportSend: true,
  supportSharing: false,
  supportReorder: false,
  dark: false,
  permissions: ["daemon.manage", "workspace.write"] as string[],
}));

// Long enough to exceed two lines on desktop rows too, so the reader is available.
const LONG_TEXT = `Keep the device label and actions available. ${"Read the whole queued request. ".repeat(14)}`;

test("image actions work by click and keyboard without toggling the message", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.width = "320px";
  document.body.style.margin = "0";
  document.body.append(container);
  const root = createRoot(container);
  const openImage = vi.fn();
  // Stable fixture: constructed once, outside any component render.
  // eslint-disable-next-line react-perf/jsx-no-jsx-as-prop
  const attachmentPreviews = (
    <AttachmentFrame onPress={openImage} accessibilityLabel="Expand image">
      <span>Image thumbnail</span>
    </AttachmentFrame>
  );
  try {
    await act(async () =>
      root.render(
        <QueueMessage
          text={LONG_TEXT}
          sourceLabel="Laptop"
          online
          attachmentCount={1}
          attachmentPreviews={attachmentPreviews}
        />,
      ),
    );
    const attachment = page.getByTestId("queued-message-attachments");
    expect(attachment.elements()).toHaveLength(1);
    expect(attachment.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      page.getByTestId("queued-message-preview").element().getBoundingClientRect().top + 1,
    );
    await page.getByRole("button", { name: "Expand image" }).click();
    expect(openImage).toHaveBeenCalledTimes(1);
    await expect.element(page.getByTestId("queued-message-expanded")).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Read queued message from Laptop" }).click();
    await page.getByRole("button", { name: "Expand image" }).click();
    await userEvent.keyboard("{Enter}");
    expect(openImage).toHaveBeenCalledTimes(3);
    await expect.element(page.getByTestId("queued-message-expanded")).toBeInTheDocument();
    expect(attachment.elements()).toHaveLength(1);
    await expect.element(attachment).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a message that fits stays static instead of offering a reader", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.width = "320px";
  document.body.style.margin = "0";
  document.body.append(container);
  const root = createRoot(container);
  const render = (text: string) =>
    act(async () =>
      root.render(<QueueMessage text={text} sourceLabel="Laptop" online attachmentCount={0} />),
    );
  const read = page.getByRole("button", { name: "Read queued message from Laptop" });
  try {
    await render(LONG_TEXT);
    await expect.element(read).toBeVisible();
    await render("Ship the preview");
    await expect
      .poll(() => page.getByText("Ship the preview").elements().length)
      .toBeGreaterThan(0);
    await expect.poll(() => read.elements().length).toBe(0);
    expect(
      page.getByRole("button", { name: "Collapse message from Laptop" }).elements(),
    ).toHaveLength(0);
    expect(page.getByTestId("queued-message-expanded").elements()).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const [pencil, arrow, trash] = await Promise.all([
    vi.importActual<{ default: React.ElementType }>("lucide-react-native/icons/pencil"),
    vi.importActual<{ default: React.ElementType }>("lucide-react-native/icons/arrow-up"),
    vi.importActual<{ default: React.ElementType }>("lucide-react-native/icons/trash"),
  ]);
  return { ...original, Pencil: pencil.default, ArrowUp: arrow.default, Trash2: trash.default };
});
vi.mock("react-native-svg", () => ({
  Svg: (props: Record<string, unknown>) => React.createElement("svg", props),
  Path: (props: Record<string, unknown>) => React.createElement("path", props),
  Line: (props: Record<string, unknown>) => React.createElement("line", props),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  useHosts: () => [],
}));
const download = vi.hoisted(() => ({ startDownload: vi.fn() }));
vi.mock("@/stores/download-store", () => ({
  useDownloadStore: (selector: (state: typeof download) => unknown) => selector(download),
}));
const browserRouter = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("expo-router", () => ({
  router: browserRouter,
  useRouter: () => browserRouter,
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string) =>
      ({ "common.actions.close": "Close", "common.actions.dismiss": "Dismiss" })[key] ?? key,
  }),
}));
// Use the product palette and mapped props for the inline message reader.
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  type QueueTheme = typeof lightTheme | typeof darkTheme;
  const theme = () => (mocks.dark ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: QueueTheme) => object)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_, key) => Reflect.get(styles(theme()), key) })
          : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: QueueTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: QueueTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});

// The shared Unistyles browser double has no breakpoint engine. Drive the existing
// layout hook from the real viewport so the fixture covers both responsive modes.
vi.mock("@/constants/layout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/constants/layout")>();
  const { useWindowDimensions } = await import("react-native");
  return { ...actual, useIsCompactFormFactor: () => useWindowDimensions().width < 720 };
});

function LocalActions({
  id,
  edit,
  send,
}: {
  id: string;
  edit(id: string): void;
  send(id: string): void;
}) {
  const onEdit = useCallback(() => edit(id), [edit, id]);
  const onSend = useCallback(() => send(id), [send, id]);
  return (
    <QueueActionButtons
      editLabel="Edit queued message"
      sendNowLabel="Send queued message now"
      onEdit={onEdit}
      onSendNow={onSend}
    />
  );
}
vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  return {
    useSessionStore: create(() => ({
      sessions: {
        host: {
          serverInfo: {
            get permissions() {
              return mocks.permissions;
            },
          },
          client: {
            cancelSharedQueue: mocks.cancel,
            sendSharedQueue: mocks.send,
            editSharedQueue: mocks.edit,
            getSharedQueueImage: mocks.getImage,
            getSharedQueueFileToken: mocks.getFileToken,
            getConnectionRoute: () => null,
            getLastServerInfoMessage: () => ({
              features: {
                sharedPendingQueueEdit: mocks.supportEdit,
                sharedPendingQueueComposerEdit: mocks.supportComposerEdit,
                sharedPendingQueueSend: mocks.supportSend,
                sharedPendingQueueFileTokens: mocks.supportFileTokens,
                sharedPendingQueue: mocks.supportSharing,
                sharedPendingQueueReorder: mocks.supportReorder,
              },
            }),
          },
        },
      },
    })),
  };
});

afterEach(() => {
  useSharedQueueStore.setState({ hosts: {} });
  vi.resetAllMocks();
  mocks.supportEdit = false;
  mocks.supportComposerEdit = false;
  mocks.supportSend = true;
  mocks.supportFileTokens = false;
  mocks.supportSharing = false;
  mocks.supportReorder = false;
  mocks.dark = false;
  mocks.permissions = ["daemon.manage", "workspace.write"];
  vi.unstubAllGlobals();
});

test.each([390, 1024])(
  "one device-labelled queue at %ipx, with local actions and remote sending",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 700);
    const container = document.createElement("div");
    container.style.width = "100%";
    document.body.style.margin = "0";
    document.body.append(container);
    const root = createRoot(container);
    const edit = vi.fn();
    const send = vi.fn();
    const local = [
      { id: "local", text: "Keep the image review and my latest draft", attachments: [{}] },
    ];
    const describeLocal = vi.fn().mockReturnValue("Images reviewed");
    const renderLocalActions = vi.fn((item: (typeof local)[number]) => (
      <LocalActions id={item.id} edit={edit} send={send} />
    ));
    const own = {
      sourceId: "mac",
      sourceLabel: "Robinsons-Macbook-Air",
      id: "local",
      text: "old summary",
      attachmentCount: 1,
      staged: true,
      agentId: "agent",
      workspaceId: "workspace",
      agentLabel: "Amble",
      order: 2,
      online: true,
    };
    const remote = {
      ...own,
      sourceId: "phone",
      id: "remote",
      sourceLabel: "Robinson's iPhone",
      text: "Update the app preview",
      attachmentCount: 2,
      order: 1,
      online: false,
    };
    updateSharedQueue("host", {
      sourceId: "mac",
      sourceLabel: own.sourceLabel,
      status: "synced",
      entries: [own, remote],
      revision: 1,
    });
    try {
      await act(async () =>
        root.render(
          <PendingQueue
            serverId="host"
            agentId="agent"
            local={local}
            describeLocal={describeLocal}
            renderLocalActions={renderLocalActions}
          />,
        ),
      );
      expect(container.querySelectorAll('[data-testid="pending-queue"]')).toHaveLength(1);
      // RN Web publishes a viewport resize asynchronously; inspect the settled form factor.
      await expect
        .poll(() => container.querySelectorAll('[data-testid="pending-queue-item"]').length)
        .toBe(2);
      expect(container.querySelectorAll('[data-testid="pending-queue-item"]')).toHaveLength(2);
      const rowsBefore = [
        ...container.querySelectorAll<HTMLElement>('[data-testid="pending-queue-item"]'),
      ];
      // Cards sit 6px apart; the queue no longer draws a divider between them.
      expect(
        rowsBefore[1].getBoundingClientRect().top - rowsBefore[0].getBoundingClientRect().bottom,
      ).toBeCloseTo(6, 0);
      expect(container.textContent).not.toContain("Shared queue");
      expect(container.textContent).not.toContain("old summary");
      expect(container.textContent).toContain("2 attachments");
      expect(container.textContent).toContain("Images reviewed");
      await expect
        .element(
          page.getByRole("button", { name: "Send queued request from Robinsons-Macbook-Air now" }),
        )
        .not.toBeInTheDocument();
      const rows = [
        ...container.querySelectorAll<HTMLElement>('[data-testid="pending-queue-item"]'),
      ];
      expect(rows[0].querySelector('[data-testid="pending-queue-device"]')?.textContent).toBe(
        "Robinson's iPhone · Device offline",
      );
      expect(rows[1].querySelector('[data-testid="pending-queue-device"]')?.textContent).toBe(
        "Robinsons-Macbook-Air",
      );
      for (const row of rows) {
        expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(width);
        expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
      }
      await page.getByRole("button", { name: "Edit queued message", exact: true }).click();
      await page.getByRole("button", { name: "Send queued message now", exact: true }).click();
      expect(edit).toHaveBeenCalledWith("local");
      expect(send).toHaveBeenCalledWith("local");
      // Use the actual app controls, not substitute text buttons. Native icon glyphs
      // are omitted by the browser adapter, so this fixture is not visual acceptance.
      for (const label of ["Edit queued message", "Send queued message now"]) {
        const button = page.getByRole("button", { name: label, exact: true }).element();
        expect(button.textContent).toBe("");
        expect(button.getBoundingClientRect().width).toBe(32);
        expect(button.getBoundingClientRect().height).toBe(32);
      }
      mocks.send.mockRejectedValueOnce(new Error("private error must not be displayed"));
      await page
        .getByRole("button", { name: "Send queued request from Robinson's iPhone now" })
        .click();
      await expect.element(page.getByRole("alert")).toHaveTextContent("SHARED_QUEUE_UNAVAILABLE");
      expect(container.textContent).not.toContain("private error");
      expect(container.querySelectorAll('[data-testid="pending-queue-item"]')).toHaveLength(2);
      mocks.send.mockResolvedValueOnce({
        revision: 2,
        sourceId: "session-not-publisher",
        entries: [own],
      });
      await page
        .getByRole("button", { name: "Send queued request from Robinson's iPhone now" })
        .click();
      await expect
        .poll(() => container.querySelectorAll('[data-testid="pending-queue-item"]').length)
        .toBe(1);
      expect(mocks.send).toHaveBeenLastCalledWith({
        sourceId: "phone",
        agentId: "agent",
        itemId: "remote",
        expectedText: remote.text,
      });
      expect(useSharedQueueStore.getState().hosts.host.sourceId).toBe("mac");
      await expect
        .element(
          page.getByRole("button", { name: "Send queued request from Robinsons-Macbook-Air now" }),
        )
        .not.toBeInTheDocument();
      // A retained host summary can outlive the local draft after an app restart.
      // Its host-owned payload is still available to Send now.
      await act(async () =>
        root.render(
          <PendingQueue
            serverId="host"
            agentId="agent"
            local={[]}
            renderLocalActions={renderLocalActions}
          />,
        ),
      );
      await expect
        .element(page.getByRole("button", { name: "Edit queued message", exact: true }))
        .not.toBeInTheDocument();
      mocks.send.mockResolvedValueOnce({
        revision: 3,
        sourceId: "session-not-publisher",
        entries: [],
        retired: [{ sourceId: "mac", agentId: "agent", id: "local" }],
      });
      await page
        .getByRole("button", { name: "Send queued request from Robinsons-Macbook-Air now" })
        .click();
      await expect
        .poll(() => container.querySelectorAll('[data-testid="pending-queue"]').length)
        .toBe(0);
      expect(mocks.send).toHaveBeenLastCalledWith({
        sourceId: "mac",
        agentId: "agent",
        itemId: "local",
        expectedText: own.text,
      });
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

const noLocalActions = () => null;
const noLocalItems: never[] = [];

function ComposerEditFixture({ agentId }: { agentId: string }) {
  const client = useSessionStore((state) => state.sessions.host.client);
  const [text, setText] = useState("");
  const input = useRef<EditingTextInputHandle>(null);
  const shared = useSharedQueueComposerEdit({ serverId: "host", agentId, client });
  const { adopt, onTextChanged, submit } = shared;
  const restore = useCallback(
    (entry: SharedQueueEntry) => {
      input.current?.replaceText(entry.text);
      setText(entry.text);
      adopt(entry);
    },
    [adopt],
  );
  const change = useCallback(
    (value: string) => {
      setText(value);
      onTextChanged(value);
    },
    [onTextChanged],
  );
  const save = useCallback(() => {
    void submit(text, false).then((accepted) => {
      if (accepted) {
        input.current?.replaceText("");
        setText("");
      }
      return undefined;
    });
  }, [submit, text]);
  const send = useCallback(() => {
    void submit(text, true, "steer").then((accepted) => {
      if (accepted) {
        input.current?.replaceText("");
        setText("");
      }
      return undefined;
    });
  }, [submit, text]);
  return (
    <>
      <PendingQueue
        serverId="host"
        agentId={agentId}
        local={noLocalItems}
        renderLocalActions={noLocalActions}
        onEditShared={restore}
      />
      {shared.entry && client ? (
        <SharedQueueEditDetails
          entry={shared.entry}
          client={client}
          serverId="host"
          error={shared.error}
          pending={shared.pending}
          onDiscard={shared.discard}
        />
      ) : null}
      <EditingTextInput
        ref={input}
        initialValue=""
        multiline
        accessibilityLabel="Message"
        onChangeText={change}
        editable={!shared.pending}
      />
      <QueueActionButtons
        onEdit={save}
        onSendNow={send}
        editLabel="Queue message"
        sendNowLabel="Send message"
        editDisabled={shared.pending}
        sendDisabled={shared.pending}
      />
    </>
  );
}

let composerFixtureId = 0;
async function mountComposerEdit(width: number, attachmentCount = 0) {
  mocks.supportEdit = true;
  mocks.supportComposerEdit = true;
  mocks.dark = width < 720;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 700);
  const agentId = `composer-agent-${++composerFixtureId}`;
  const original = { ...hostRequests(1, agentId)[0], attachmentCount };
  const container = document.createElement("div");
  container.style.width = "100%";
  container.style.padding = "12px";
  container.style.boxSizing = "border-box";
  document.body.append(container);
  const root = createRoot(container);
  updateSharedQueue("host", {
    sourceId: "mac",
    sourceLabel: "Mac",
    status: "synced",
    revision: 1,
    entries: [original],
  });
  let replacement = 0;
  mocks.edit.mockImplementation(async (request) => ({
    sourceId: "transport-session",
    revision: ++replacement + 1,
    entries: [
      {
        ...original,
        id: `replacement-${replacement}`,
        sourceId: `host-edit:${replacement}`,
        hostOwned: true,
        online: false,
        text: request.text,
        heldForEditing: request.holdForEditing,
        editedBy: {
          deviceLabel: request.editorLabel,
          timestamp: 1791468000000 + replacement * 1000,
        },
      },
    ],
  }));
  mocks.cancel.mockImplementation(async () => ({
    revision: 10,
    entries: [],
    sourceId: "transport-session",
  }));
  mocks.send.mockImplementation(async () => ({
    revision: 11,
    entries: [],
    sourceId: "transport-session",
  }));
  await act(async () => root.render(<ComposerEditFixture agentId={agentId} />));
  return {
    original,
    container,
    dispose: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

test.each([390, 1024])(
  "other-device edits use the composer and clearing discards them at %ipx",
  async (width) => {
    const fixture = await mountComposerEdit(width, 1);
    try {
      expect(page.getByRole("button", { name: /Delete queued request/ }).elements()).toHaveLength(
        0,
      );
      await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
      const input = page.getByRole("textbox", { name: "Message", exact: true });
      await expect.element(input).toHaveValue(fixture.original.text);
      await expect
        .element(page.getByRole("textbox", { name: "Queued message text" }))
        .not.toBeInTheDocument();
      expect(fixture.container.querySelectorAll('[data-testid="pending-queue-item"]')).toHaveLength(
        0,
      );
      expect(fixture.container.textContent).toContain("Device 1 · Edited by Mac ·");
      expect(mocks.edit).toHaveBeenLastCalledWith(
        expect.objectContaining({
          holdForEditing: true,
          editorLabel: "Mac",
          expectedText: fixture.original.text,
        }),
      );
      await input.fill("Keep the revised request in the ordinary composer");
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/shared-composer-edit-${width}.png`,
        element: fixture.container,
      });
      mocks.cancel.mockRejectedValueOnce(new Error("private failure"));
      await input.fill("");
      await expect.element(page.getByRole("alert")).toHaveTextContent("Could not discard");
      await expect.element(input).toHaveValue("");
      expect(fixture.container.textContent).not.toContain("private failure");
      await page.getByRole("button", { name: "Retry discard" }).click();
      await expect.element(page.getByTestId("shared-queue-composer-edit")).not.toBeInTheDocument();
      expect(useSharedQueueStore.getState().hosts.host.entries).toEqual([]);
      expect(useSharedQueueStore.getState().hosts.host.sourceId).toBe("mac");
      expect(mocks.cancel).toHaveBeenLastCalledWith(
        "host-edit:1",
        fixture.original.agentId,
        "replacement-1",
      );
      expect(mocks.send).not.toHaveBeenCalled();
    } finally {
      fixture.dispose();
    }
  },
);

test("composer edits requeue in place with original and editing attribution", async () => {
  const fixture = await mountComposerEdit(390);
  try {
    await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
    await page.getByRole("textbox", { name: "Message", exact: true }).fill("Revised request");
    await page.getByRole("button", { name: "Queue message", exact: true }).click();
    await expect.element(page.getByTestId("shared-queue-composer-edit")).not.toBeInTheDocument();
    await expect
      .element(page.getByTestId("pending-queue-device"))
      .toHaveTextContent("Device 1 · Edited by Mac ·");
    expect(useSharedQueueStore.getState().hosts.host.entries[0]).toMatchObject({
      text: "Revised request",
      order: fixture.original.order,
      heldForEditing: false,
    });
    expect(mocks.send).not.toHaveBeenCalled();
  } finally {
    fixture.dispose();
  }
});

test.each(["sent elsewhere", "held"] as const)(
  "a save whose reply was lost does not strand the composer (%s)",
  async (outcome) => {
    const fixture = await mountComposerEdit(1024);
    try {
      await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
      const input = page.getByRole("textbox", { name: "Message", exact: true });
      await input.fill("Revised request");
      const held = useSharedQueueStore.getState().hosts.host.entries[0];
      mocks.edit.mockImplementationOnce(async (request) => {
        // The host applies the save and publishes it, but this request never gets its answer.
        updateSharedQueue("host", {
          revision: 20,
          entries:
            outcome === "held"
              ? [{ ...held, sourceId: "host-edit:lost", id: "lost", text: request.text }]
              : [],
          retired: [{ sourceId: held.sourceId, agentId: held.agentId, id: held.id }],
        });
        throw new Error("timed out");
      });
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      await expect.element(input).toHaveValue("Revised request");
      if (outcome === "sent elsewhere") {
        await expect
          .element(page.getByTestId("shared-queue-composer-edit"))
          .not.toBeInTheDocument();
        return;
      }
      await expect.element(page.getByRole("alert")).toHaveTextContent("Your draft is kept");
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      await expect.element(page.getByTestId("shared-queue-composer-edit")).not.toBeInTheDocument();
      expect(mocks.edit).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceId: "host-edit:lost", itemId: "lost" }),
      );
    } finally {
      fixture.dispose();
    }
  },
);

test("failed composer sends retain text and retry the host's latest replacement", async () => {
  const fixture = await mountComposerEdit(1024, 1);
  try {
    await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
    const input = page.getByRole("textbox", { name: "Message", exact: true });
    await input.fill("Send the revision with its attachment");
    mocks.send.mockRejectedValueOnce(new Error("denied"));
    await page.getByRole("button", { name: "Send message", exact: true }).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("Your draft is kept");
    await expect.element(input).toHaveValue("Send the revision with its attachment");
    expect(useSharedQueueStore.getState().hosts.host.entries[0].heldForEditing).toBe(true);
    await page.getByRole("button", { name: "Send message", exact: true }).click();
    await expect.element(page.getByTestId("shared-queue-composer-edit")).not.toBeInTheDocument();
    expect(mocks.edit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sourceId: "host-edit:2",
        itemId: "replacement-2",
        holdForEditing: true,
      }),
    );
    expect(mocks.send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sourceId: "host-edit:3",
        itemId: "replacement-3",
        activeTurnBehavior: "steer",
      }),
    );
    expect(useSharedQueueStore.getState().hosts.host.entries).toEqual([]);
  } finally {
    fixture.dispose();
  }
});
function hostRequests(count: number, agentId = "agent"): SharedQueueEntry[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `request-${index}`,
    sourceId: `device-${index}`,
    sourceLabel: `Device ${index + 1}`,
    agentId,
    workspaceId: "workspace",
    agentLabel: "Amble",
    order: index,
    text: `Queued request ${index + 1}: keep the device label and actions available`,
    attachmentCount: index % 2,
    staged: true,
    online: true,
  }));
}

/** The composer pill row's queue toggle, which claims the toggle from the list. */
function HostQueueToggle({ serverId, agentId }: { serverId: string; agentId: string }) {
  const scope = queueDisclosureScope(serverId, agentId);
  useHostQueueToggle(scope);
  return <ComposerQueuePill scope={scope} />;
}

async function mountFixture(
  width: number,
  count: number,
  onEditShared?: (entry: SharedQueueEntry) => void,
  hostPill = false,
) {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 700);
  const container = document.createElement("div");
  container.style.width = "100%";
  document.body.style.margin = "0";
  document.body.append(container);
  const root = createRoot(container);
  updateSharedQueue("host", {
    sourceId: "mac",
    sourceLabel: "Mac",
    status: "synced",
    revision: 1,
    entries: hostRequests(count),
  });
  const render = (serverId = "host", agentId = "agent") =>
    act(async () =>
      root.render(
        // The app root mounts both; the image lightbox reads the window's safe area.
        <SafeAreaProvider>
          <WindowLayoutProvider>
            <PendingQueue
              serverId={serverId}
              agentId={agentId}
              local={noLocalItems}
              renderLocalActions={noLocalActions}
              onEditShared={onEditShared}
            />
            {hostPill ? <HostQueueToggle serverId={serverId} agentId={agentId} /> : null}
          </WindowLayoutProvider>
        </SafeAreaProvider>,
      ),
    );
  await render();
  return {
    container,
    render,
    rowCount: () => container.querySelectorAll('[data-testid="pending-queue-item"]').length,
    dispose: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

test.each([390, 1024])(
  "shared rows show the existing Edit and Send icons without button words at %ipx",
  async (width) => {
    mocks.dark = true;
    mocks.supportEdit = true;
    const fixture = await mountFixture(width, 1);
    try {
      const edit = page.getByRole("button", { name: "Edit queued request from Device 1" });
      const send = page.getByRole("button", { name: "Send queued request from Device 1 now" });
      for (const control of [edit, send]) {
        const node = control.element();
        expect(node.textContent).toBe("");
        expect(node.querySelector("svg path")).not.toBeNull();
        expect(node.getBoundingClientRect().width).toBe(32);
      }
      expect(fixture.container.textContent).not.toContain("Cancel");
      expect(fixture.container.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/shared-queue-edit-send-dark-${width}.png`,
        element: fixture.container,
      });
      let resolve!: (snapshot: object) => void;
      mocks.send.mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
      await send.click();
      await expect.element(send).toBeDisabled();
      await expect.element(edit).toBeDisabled();
      expect(mocks.cancel).not.toHaveBeenCalled();
      await act(async () =>
        resolve({
          sourceId: "session",
          revision: 2,
          entries: [],
          retired: [{ sourceId: "device-0", agentId: "agent", id: "request-0" }],
        }),
      );
      await expect.poll(fixture.rowCount).toBe(0);
      expect(mocks.send).toHaveBeenCalledTimes(1);
    } finally {
      fixture.dispose();
    }
  },
);

test("older hosts keep disabled Send for text and offer Delete for pending attachments", async () => {
  mocks.supportSend = false;
  const fixture = await mountFixture(390, 1);
  try {
    await expect
      .element(page.getByRole("button", { name: "Send queued request from Device 1 now" }))
      .toBeDisabled();
    expect(fixture.container.textContent).toContain("Update the host");
    await act(async () =>
      updateSharedQueue("host", {
        entries: [{ ...hostRequests(1)[0], attachmentCount: 1, staged: false }],
      }),
    );
    await expect
      .element(page.getByRole("button", { name: "Delete queued request from Device 1" }))
      .toBeEnabled();
    expect(page.getByRole("button", { name: /Send queued request/ }).elements()).toHaveLength(0);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(fixture.rowCount()).toBe(1);
    expect(fixture.container.scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    fixture.dispose();
  }
});

test.each([
  [390, false],
  [1024, false],
  [390, true],
  [1024, true],
])("waiting attachments offer Delete at %ipx (dark %s)", async (width, dark) => {
  mocks.dark = dark;
  const onEditShared = vi.fn();
  const fixture = await mountFixture(width, 2, onEditShared);
  const [first, other] = hostRequests(2);
  const entry = { ...first, attachmentCount: 2, staged: false, online: width === 1024 };
  let finish!: (snapshot: object) => void;
  mocks.cancel.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  try {
    await act(async () => updateSharedQueue("host", { revision: 2, entries: [entry, other] }));
    const remove = page.getByRole("button", { name: "Delete queued request from Device 1" });
    await expect.element(remove).toBeEnabled();
    expect(
      page.getByRole("button", { name: "Send queued request from Device 1 now" }).elements(),
    ).toHaveLength(0);
    await expect
      .element(page.getByRole("button", { name: "Send queued request from Device 2 now" }))
      .toBeEnabled();
    expect(fixture.container.textContent).toContain(
      "Waiting for the originating device to upload attachments",
    );
    if (!entry.online) expect(fixture.container.textContent).toContain("Device offline");
    expect(remove.element().querySelector("svg")).not.toBeNull();
    for (const row of fixture.container.querySelectorAll<HTMLElement>(
      '[data-testid="pending-queue-item"]',
    )) {
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    }
    const palette = dark ? queueCaptureTheme : queueLightCaptureTheme;
    document.body.style.backgroundColor = palette.colors.surface0;
    await page.screenshot({
      path: `.vitest-screenshots/stalled-queue-delete/queue-${width}-${dark ? "dark" : "light"}.png`,
    });
    // Keyboard access uses the same cancellation owner as tapping the visible icon.
    (remove.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(remove).toBeDisabled();
    await expect
      .element(page.getByRole("button", { name: "Edit queued request from Device 1" }))
      .toBeDisabled();
    (remove.element() as HTMLElement).click();
    expect(mocks.cancel).toHaveBeenCalledExactlyOnceWith(entry.sourceId, entry.agentId, entry.id);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(onEditShared).not.toHaveBeenCalled();
    const retired = [{ sourceId: entry.sourceId, agentId: entry.agentId, id: entry.id }];
    await act(async () =>
      finish({ revision: 3, sourceId: "transport-session", entries: [other], retired }),
    );
    await expect.poll(fixture.rowCount).toBe(1);
    expect(useSharedQueueStore.getState().hosts.host).toMatchObject({
      sourceId: "mac",
      entries: [other],
      retired,
    });
  } finally {
    fixture.dispose();
  }
});

test("failed Delete retains the attachment row and another row's edit draft for retry", async () => {
  mocks.supportEdit = true;
  const fixture = await mountFixture(390, 2);
  const [first, other] = hostRequests(2);
  const entry = { ...first, attachmentCount: 1, staged: false, online: false };
  try {
    await act(async () => updateSharedQueue("host", { revision: 2, entries: [entry, other] }));
    await page.getByRole("button", { name: "Edit queued request from Device 2" }).click();
    const input = page.getByRole("textbox", { name: "Queued message text" });
    await input.fill("Keep my unfinished edit");
    const remove = page.getByRole("button", { name: "Delete queued request from Device 1" });
    mocks.cancel.mockRejectedValueOnce(new Error("private cancellation detail"));
    await remove.click();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("Could not delete. Try again. (SHARED_QUEUE_UNAVAILABLE)");
    await expect.element(remove).toBeEnabled();
    expect(fixture.rowCount()).toBe(2);
    expect(fixture.container.textContent).not.toContain("private cancellation detail");
    expect(useSharedQueueStore.getState().hosts.host.entries).toEqual([entry, other]);
    await expect.element(input).toHaveValue("Keep my unfinished edit");
    mocks.cancel.mockResolvedValueOnce({ revision: 3, entries: [other] });
    await remove.click();
    await expect.poll(fixture.rowCount).toBe(1);
    await expect.element(input).toHaveValue("Keep my unfinished edit");
    expect(mocks.cancel).toHaveBeenCalledTimes(2);
    expect(mocks.send).not.toHaveBeenCalled();
  } finally {
    fixture.dispose();
  }
});

test("attachment staging replaces Delete with the normal Send action", async () => {
  const fixture = await mountFixture(1024, 1);
  const entry = { ...hostRequests(1)[0], attachmentCount: 1, staged: false };
  try {
    await act(async () => updateSharedQueue("host", { revision: 2, entries: [entry] }));
    await expect
      .element(page.getByRole("button", { name: "Delete queued request from Device 1" }))
      .toBeEnabled();
    mocks.cancel.mockRejectedValueOnce(new Error("delete unavailable"));
    await page.getByRole("button", { name: "Delete queued request from Device 1" }).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("Could not delete.");
    await act(async () =>
      updateSharedQueue("host", { revision: 3, entries: [{ ...entry, staged: true }] }),
    );
    expect(page.getByRole("button", { name: /Delete queued request/ }).elements()).toHaveLength(0);
    const send = page.getByRole("button", { name: "Send queued request from Device 1 now" });
    await expect.element(send).toBeEnabled();
    mocks.send.mockRejectedValueOnce(new Error("send unavailable"));
    await send.click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("Could not send.");
    expect(fixture.container.textContent).not.toContain("Could not delete.");
    mocks.send.mockResolvedValueOnce({ revision: 4, entries: [] });
    await send.click();
    await expect.poll(fixture.rowCount).toBe(0);
    expect(mocks.send).toHaveBeenLastCalledWith({
      sourceId: entry.sourceId,
      agentId: entry.agentId,
      itemId: entry.id,
      expectedText: entry.text,
    });
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.cancel).toHaveBeenCalledTimes(1);
  } finally {
    fixture.dispose();
  }
});

test("a late Delete reply cannot remove a replacement publisher's queue", async () => {
  const fixture = await mountFixture(1024, 1);
  const entry = { ...hostRequests(1)[0], attachmentCount: 1, staged: false };
  let finish!: (snapshot: object) => void;
  mocks.cancel.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  try {
    await act(async () => updateSharedQueue("host", { revision: 2, entries: [entry] }));
    await page.getByRole("button", { name: "Delete queued request from Device 1" }).click();
    await act(async () =>
      updateSharedQueue("host", { revision: 3, sourceId: "new-publisher", entries: [entry] }),
    );
    await act(async () => finish({ revision: 99, sourceId: "old-session", entries: [] }));
    await expect.element(page.getByRole("alert")).toHaveTextContent("Could not delete.");
    expect(useSharedQueueStore.getState().hosts.host).toMatchObject({
      revision: 3,
      sourceId: "new-publisher",
      entries: [entry],
    });
    expect(fixture.rowCount()).toBe(1);
  } finally {
    fixture.dispose();
  }
});

test.each([390, 1024])(
  "editing another device's text-only request claims it for this composer at %ipx",
  async (width) => {
    const onEditShared = vi.fn();
    const fixture = await mountFixture(width, 3, onEditShared);
    const entries = hostRequests(3);
    try {
      const editDevice1 = page.getByRole("button", {
        name: "Edit queued request from Device 1",
        exact: true,
      });
      expect(fixture.rowCount()).toBe(3);
      await expect.element(editDevice1).toBeInTheDocument();
      // Old hosts explain why the attachment edit cannot yet be saved safely.
      await expect
        .element(
          page.getByRole("button", { name: "Edit queued request from Device 2", exact: true }),
        )
        .toBeInTheDocument();
      const row = editDevice1
        .element()
        .closest('[data-testid="pending-queue-item"]') as HTMLElement;
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
      const editBox = editDevice1.element().getBoundingClientRect();
      const cancelBox = page
        .getByRole("button", { name: "Send queued request from Device 1 now", exact: true })
        .element()
        .getBoundingClientRect();
      expect(editBox.width).toBe(32);
      expect(cancelBox.width).toBe(32);
      expect(Math.abs(editBox.top - cancelBox.top)).toBeLessThanOrEqual(1);
      mocks.cancel.mockRejectedValueOnce(new Error("unavailable"));
      await editDevice1.click();
      await expect.element(page.getByRole("alert")).toHaveTextContent("Could not edit.");
      expect(onEditShared).not.toHaveBeenCalled();
      expect(fixture.rowCount()).toBe(3);
      mocks.cancel.mockResolvedValueOnce({
        revision: 2,
        sourceId: "session-not-publisher",
        entries: entries.slice(1),
      });
      await editDevice1.click();
      await expect.poll(fixture.rowCount).toBe(2);
      expect(mocks.cancel).toHaveBeenLastCalledWith("device-0", "agent", "request-0");
      expect(onEditShared).toHaveBeenCalledTimes(1);
      expect(onEditShared).toHaveBeenCalledWith(
        expect.objectContaining({ id: "request-0", sourceId: "device-0", agentId: "agent" }),
      );
    } finally {
      fixture.dispose();
    }
  },
);

test.each([390, 1024])(
  "staged attachment edit keeps its draft after failure and saves on the host at %ipx",
  async (width) => {
    mocks.supportEdit = true;
    const fixture = await mountFixture(width, 2);
    const entries = hostRequests(2);
    entries[1] = { ...entries[1], staged: true };
    try {
      await act(async () => updateSharedQueue("host", { revision: 2, entries }));
      await page.getByRole("button", { name: "Edit queued request from Device 2" }).click();
      const input = page.getByRole("textbox", { name: "Queued message text" });
      await input.fill("Revised request with the same attachment");
      const editor = input.element().closest('[data-testid="pending-queue-item"]') as HTMLElement;
      expect(editor.scrollWidth).toBeLessThanOrEqual(editor.clientWidth);
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-attachment-editor-${width}.png`,
        element: fixture.container,
      });
      mocks.edit.mockRejectedValueOnce(new Error("private transport failure"));
      await page.getByRole("button", { name: "Save queued edit" }).click();
      await expect.element(page.getByRole("alert")).toHaveTextContent("Could not edit.");
      await expect.element(input).toHaveValue("Revised request with the same attachment");
      expect(mocks.cancel).not.toHaveBeenCalled();
      mocks.edit.mockResolvedValueOnce({
        revision: 3,
        sourceId: "session-not-publisher",
        retired: [{ sourceId: "device-1", agentId: "agent", id: "request-1" }],
        entries: [
          entries[0],
          {
            ...entries[1],
            sourceId: "host-edit:one",
            id: "replacement",
            text: "Revised request with the same attachment",
            hostOwned: true,
            online: false,
          },
        ],
      });
      await page.getByRole("button", { name: "Save queued edit" }).click();
      await expect
        .poll(() =>
          fixture.container.textContent?.includes("Revised request with the same attachment"),
        )
        .toBe(true);
      expect(mocks.edit).toHaveBeenLastCalledWith({
        sourceId: "device-1",
        agentId: "agent",
        itemId: "request-1",
        expectedText: entries[1].text,
        text: "Revised request with the same attachment",
      });
      expect(fixture.container.textContent).toContain("Held on host");
      expect(fixture.container.textContent).toContain("1 attachment");
    } finally {
      fixture.dispose();
    }
  },
);

test.each([
  [390, false],
  [1024, false],
  [390, true],
  [1024, true],
])(
  "held edits have no trash action and an empty inline edit cancels safely at %ipx (dark %s)",
  async (width, dark) => {
    mocks.dark = dark;
    mocks.supportEdit = true;
    const fixture = await mountFixture(width, 1);
    const entry = {
      ...hostRequests(1)[0],
      hostOwned: true,
      online: false,
      heldForEditing: true,
      attachmentCount: 1,
    };
    try {
      await act(async () => updateSharedQueue("host", { revision: 2, entries: [entry] }));
      expect(page.getByRole("button", { name: /Delete queued request/ }).elements()).toHaveLength(
        0,
      );
      await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
      const input = page.getByRole("textbox", { name: "Queued message text" });
      await input.fill("   ");
      mocks.cancel.mockRejectedValueOnce(new Error("private denial"));
      await page.getByRole("button", { name: "Save queued edit" }).click();
      await expect.element(page.getByRole("alert")).toHaveTextContent("Could not edit.");
      await expect.element(input).toHaveValue("   ");
      expect(fixture.rowCount()).toBe(1);
      expect(fixture.container.textContent).not.toContain("private denial");
      expect(mocks.edit).not.toHaveBeenCalled();
      mocks.cancel.mockResolvedValueOnce({
        revision: 3,
        sourceId: "session-not-publisher",
        entries: [],
        retired: [{ sourceId: entry.sourceId, agentId: entry.agentId, id: entry.id }],
      });
      await page.getByRole("button", { name: "Save queued edit" }).click();
      await expect.element(page.getByTestId("pending-queue")).not.toBeInTheDocument();
      expect(mocks.cancel).toHaveBeenLastCalledWith(entry.sourceId, entry.agentId, entry.id);
      expect(useSharedQueueStore.getState().hosts.host.sourceId).toBe("mac");
      expect(mocks.send).not.toHaveBeenCalled();
    } finally {
      fixture.dispose();
    }
  },
);

test("discarding an empty inline edit keeps the original request and attachments", async () => {
  mocks.supportEdit = true;
  const fixture = await mountFixture(390, 1);
  const entry = { ...hostRequests(1)[0], attachmentCount: 1 };
  try {
    await act(async () => updateSharedQueue("host", { revision: 2, entries: [entry] }));
    await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
    await page.getByRole("textbox", { name: "Queued message text" }).fill("");
    await page.getByRole("button", { name: "Discard queued edit" }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Queued message text" }))
      .not.toBeInTheDocument();
    expect(useSharedQueueStore.getState().hosts.host.entries).toEqual([entry]);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.edit).not.toHaveBeenCalled();
  } finally {
    fixture.dispose();
  }
});

test("clearing an edit can cancel while attachments are waiting to upload", async () => {
  mocks.supportEdit = true;
  const fixture = await mountFixture(390, 1);
  const entry = { ...hostRequests(1)[0], attachmentCount: 1, staged: false };
  try {
    await act(async () => updateSharedQueue("host", { revision: 2, entries: [entry] }));
    await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
    await page.getByRole("textbox", { name: "Queued message text" }).fill("");
    const save = page.getByRole("button", { name: "Save queued edit" });
    await expect.element(save).toBeEnabled();
    mocks.cancel.mockResolvedValueOnce({ revision: 3, entries: [] });
    await save.click();
    await expect.element(page.getByTestId("pending-queue")).not.toBeInTheDocument();
    expect(mocks.cancel).toHaveBeenCalledWith(entry.sourceId, entry.agentId, entry.id);
    expect(mocks.edit).not.toHaveBeenCalled();
  } finally {
    fixture.dispose();
  }
});

test("restricted access has no queued trash control or cancellation side effect", async () => {
  mocks.permissions = ["app.view"];
  const fixture = await mountFixture(390, 1);
  try {
    expect(page.getByRole("button", { name: /Delete queued request/ }).elements()).toHaveLength(0);
    expect(mocks.cancel).not.toHaveBeenCalled();
  } finally {
    fixture.dispose();
  }
});

const offlineLocalRequests = [
  { id: "local-delete", text: "Edit my queued message", attachments: [] },
];

function OfflineLocalQueueFixture({
  edit,
  send,
}: {
  edit(id: string): void;
  send(id: string): void;
}) {
  const actions = useCallback(
    (item: (typeof offlineLocalRequests)[number]) => (
      <LocalActions id={item.id} edit={edit} send={send} />
    ),
    [edit, send],
  );
  return (
    <PendingQueue
      serverId="host"
      agentId="agent"
      local={offlineLocalRequests}
      renderLocalActions={actions}
    />
  );
}

test("an offline local request retains Edit and Send without a trash control", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const previous = useSessionStore.getState().sessions.host.client;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const edit = vi.fn();
  const send = vi.fn();
  try {
    await act(async () => {
      useSessionStore.setState((state) => ({
        sessions: { ...state.sessions, host: { ...state.sessions.host, client: null } },
      }));
      root.render(<OfflineLocalQueueFixture edit={edit} send={send} />);
    });
    expect(page.getByRole("button", { name: /Delete queued request/ }).elements()).toHaveLength(0);
    await page.getByRole("button", { name: "Edit queued message", exact: true }).click();
    expect(edit).toHaveBeenCalledWith("local-delete");
    expect(mocks.cancel).not.toHaveBeenCalled();
  } finally {
    await act(async () => {
      root.unmount();
      useSessionStore.setState((state) => ({
        sessions: { ...state.sessions, host: { ...state.sessions.host, client: previous } },
      }));
    });
    container.remove();
  }
});

test("a pending empty save blocks duplicate taps and ignores a replaced publisher's reply", async () => {
  mocks.supportEdit = true;
  let finish!: (snapshot: object) => void;
  mocks.cancel.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const fixture = await mountFixture(1024, 1);
  try {
    await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
    await page.getByRole("textbox", { name: "Queued message text" }).fill("");
    const save = page.getByRole("button", { name: "Save queued edit" });
    await save.click();
    await expect.element(save).toBeDisabled();
    (save.element() as HTMLElement).click();
    expect(mocks.cancel).toHaveBeenCalledTimes(1);
    await act(async () =>
      updateSharedQueue("host", {
        sourceId: "new-publisher",
        revision: 3,
        entries: hostRequests(1),
      }),
    );
    await act(async () => finish({ revision: 99, sourceId: "old-session", entries: [] }));
    expect(useSharedQueueStore.getState().hosts.host.sourceId).toBe("new-publisher");
    expect(useSharedQueueStore.getState().hosts.host.entries).toHaveLength(1);
  } finally {
    fixture.dispose();
  }
});

test("a retired inline edit leaves no stale-edit card", async () => {
  mocks.supportEdit = true;
  const fixture = await mountFixture(390, 1, vi.fn());
  try {
    await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
    await page.getByRole("textbox", { name: "Queued message text" }).fill("My unsaved revision");
    await act(async () => updateSharedQueue("host", { revision: 2, entries: [] }));
    await expect.element(page.getByTestId("pending-queue")).not.toBeInTheDocument();
    expect(fixture.container.textContent).not.toContain("changed or was sent");
    await expect
      .element(page.getByRole("textbox", { name: "Unsaved queued edit text" }))
      .not.toBeInTheDocument();
  } finally {
    fixture.dispose();
  }
});

test.each([390, 1024])("long queues show in a bounded scroll area at %ipx", async (width) => {
  const fixture = await mountFixture(width, 12);
  try {
    await expect.poll(fixture.rowCount).toBe(12);
    expect(page.getByRole("button", { name: "Show all queued messages" }).elements()).toHaveLength(
      0,
    );
    expect(page.getByRole("button", { name: "Collapse queue" }).elements()).toHaveLength(0);
    expect(fixture.container.textContent).not.toContain("Shared queue");
    expect(useSharedQueueStore.getState().hosts.host.entries).toHaveLength(12);
    const scroll = page.getByTestId("pending-queue-scroll").element() as HTMLElement;
    expect(scroll.clientHeight).toBeLessThanOrEqual(280);
    expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
    expect(scroll.getAttribute("tabindex")).toBe("0");
    await page.screenshot({
      path: `.vitest-screenshots/queue-under-name-20261010/queue-scroll-${width}.png`,
      element: fixture.container,
    });
    // Row actions remain independent of the scroll area.
    mocks.send.mockRejectedValueOnce(new Error("unavailable"));
    await page
      .getByRole("button", { name: "Send queued request from Device 1 now", exact: true })
      .click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("SHARED_QUEUE_UNAVAILABLE");
    expect(fixture.rowCount()).toBe(12);
    // Real browser scrolling must reach the last request, not just mount hidden DOM.
    await act(async () => {
      scroll.scrollTop = scroll.scrollHeight;
    });
    await expect.poll(() => scroll.scrollTop).toBeGreaterThan(0);
    const last = page.getByRole("button", {
      name: "Send queued request from Device 12 now",
      exact: true,
    });
    const bounds = last.element().getBoundingClientRect();
    const viewport = scroll.getBoundingClientRect();
    expect(bounds.top).toBeGreaterThanOrEqual(viewport.top);
    expect(bounds.bottom).toBeLessThanOrEqual(viewport.bottom);
    mocks.send.mockResolvedValueOnce({
      revision: 2,
      sourceId: "session",
      entries: hostRequests(11),
    });
    await last.click();
    await expect.poll(fixture.rowCount).toBe(11);
    expect(mocks.send).toHaveBeenLastCalledWith({
      sourceId: "device-11",
      agentId: "agent",
      itemId: "request-11",
      expectedText: hostRequests(12)[11].text,
    });
    expect(fixture.container.scrollWidth).toBeLessThanOrEqual(width);
  } finally {
    fixture.dispose();
  }
});

test.each([
  [390, false],
  [390, true],
  [1024, false],
  [1024, true],
] as const)(
  "closing the queue preserves live requests and unsaved edits at %ipx (dark %s)",
  async (width, dark) => {
    mocks.dark = dark;
    mocks.supportEdit = true;
    const fixture = await mountFixture(width, 2);
    try {
      await page.getByRole("button", { name: "Edit queued request from Device 1" }).click();
      const editor = page.getByRole("textbox", { name: "Queued message text" });
      await editor.fill("Unsaved queue edit");
      const beforeHeight = fixture.container.getBoundingClientRect().height;
      const close = page.getByRole("button", { name: "Close queue", exact: true });
      close.element().focus();
      await userEvent.keyboard("{Enter}");
      await expect.poll(fixture.rowCount).toBe(0);
      const reopen = page.getByRole("button", { name: "Open queue, 2 queued requests" });
      expect(document.activeElement).toBe(reopen.element());
      expect(fixture.container.getBoundingClientRect().height).toBeLessThan(beforeHeight);
      await act(async () => updateSharedQueue("host", { revision: 2, entries: hostRequests(3) }));
      await expect
        .element(page.getByRole("button", { name: "Open queue, 3 queued requests" }))
        .toBeVisible();
      expect(fixture.rowCount()).toBe(0);
      expect(useSharedQueueStore.getState().hosts.host.entries).toHaveLength(3);
      expect(mocks.cancel).not.toHaveBeenCalled();
      expect(mocks.send).not.toHaveBeenCalled();
      expect(mocks.edit).not.toHaveBeenCalled();
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-closed-${width}-${dark ? "dark" : "light"}.png`,
        element: fixture.container,
      });
      await userEvent.keyboard("{Enter}");
      await expect.element(editor).toHaveValue("Unsaved queue edit");
      await expect
        .element(page.getByRole("button", { name: "Close queue", exact: true }))
        .toBeVisible();
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-open-${width}-${dark ? "dark" : "light"}.png`,
        element: fixture.container,
      });
      expect(fixture.container.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      fixture.dispose();
    }
  },
);

test.each([390, 1024])("the composer pill row hosts the queue toggle at %ipx", async (width) => {
  const fixture = await mountFixture(width, 2, undefined, true);
  try {
    await expect.poll(fixture.rowCount).toBe(2);
    expect(page.getByTestId("pending-queue-toggle").elements()).toHaveLength(1);
    const queueDisplay = () =>
      getComputedStyle(page.getByTestId("pending-queue").element()).display;
    expect(queueDisplay()).not.toBe("none");
    await page.getByRole("button", { name: "Close queue", exact: true }).click();
    await expect.poll(fixture.rowCount).toBe(0);
    // A closed queue whose toggle is in the pill row takes no slot, so the composer column's gap
    // does not push the input down while the list shows nothing.
    expect(queueDisplay()).toBe("none");
    await expect
      .element(page.getByRole("button", { name: "Open queue, 2 queued requests" }))
      .toBeVisible();
    await act(async () => updateSharedQueue("host", { revision: 2, entries: hostRequests(3) }));
    await expect
      .element(page.getByRole("button", { name: "Open queue, 3 queued requests" }))
      .toBeVisible();
    expect(fixture.rowCount()).toBe(0);
    expect(page.getByTestId("pending-queue-toggle").elements()).toHaveLength(1);
  } finally {
    fixture.dispose();
  }
});

test.each([390, 1024])("short queues show every row unscrolled at %ipx", async (width) => {
  // Phones scroll from two requests, wider layouts from four.
  const below = width === 390 ? 1 : 3;
  const fixture = await mountFixture(width, below);
  try {
    await expect.poll(fixture.rowCount).toBe(below);
    expect(page.getByRole("button", { name: "Show all queued messages" }).elements()).toHaveLength(
      0,
    );
    expect(page.getByRole("button", { name: "Collapse queue" }).elements()).toHaveLength(0);
    const scroll = page.getByTestId("pending-queue-scroll").element() as HTMLElement;
    expect(scroll.getAttribute("tabindex")).toBe("-1");
    expect(scroll.scrollHeight).toBeLessThanOrEqual(scroll.clientHeight);
    await act(async () =>
      updateSharedQueue("host", { revision: 2, entries: hostRequests(below + 1) }),
    );
    await expect.poll(fixture.rowCount).toBe(below + 1);
    await expect.poll(() => scroll.getAttribute("tabindex")).toBe("0");
    await act(async () => updateSharedQueue("host", { entries: [], revision: 3 }));
    expect(page.getByTestId("pending-queue").elements()).toHaveLength(0);
  } finally {
    fixture.dispose();
  }
});

test.each([390, 1024])(
  "queued message expands inline without changing the queue at %ipx",
  async (width) => {
    const fixture = await mountFixture(width, 2);
    const entries = hostRequests(2);
    const message = Array.from(
      { length: 40 },
      (_, index) => `Paragraph ${index + 1}: ${"Read the whole queued request. ".repeat(8)}`,
    ).join("\n\n");
    entries[0] = { ...entries[0], text: message, attachmentCount: 2, online: false };
    // Device 2's row must also read as truncated so the reader can open on it below.
    entries[1] = { ...entries[1], text: LONG_TEXT };
    try {
      await act(async () => updateSharedQueue("host", { revision: 2, entries }));
      await page
        .getByRole("button", { name: "Read queued message from Device 1", exact: true })
        .click();
      const reader = page.getByTestId("queued-message-expanded");
      await expect.element(reader).toBeVisible();
      const fullText = page.getByTestId("queued-message-full-text").element() as HTMLElement;
      expect(fullText.textContent).toBe(message);
      expect(getComputedStyle(fullText).userSelect).toBe("text");
      await expect.element(reader).toHaveTextContent("Device 1 · Device offline");
      await expect
        .element(page.getByTestId("queued-message-attachments").first())
        .toHaveTextContent("2 attachments");
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      const expanded = reader.element() as HTMLElement;
      expect(expanded.getBoundingClientRect().right).toBeLessThanOrEqual(width);
      expect(expanded.getBoundingClientRect().height).toBeLessThanOrEqual(280);
      expect(expanded.scrollWidth).toBeLessThanOrEqual(expanded.clientWidth);
      let scroll = fullText.parentElement!;
      while (scroll !== expanded && getComputedStyle(scroll).overflowY !== "auto")
        scroll = scroll.parentElement!;
      expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
      await act(async () => {
        scroll.scrollTop = scroll.scrollHeight;
      });
      expect(scroll.scrollTop).toBeGreaterThan(0);
      expect(mocks.cancel).not.toHaveBeenCalled();
      expect(useSharedQueueStore.getState().hosts.host.entries).toEqual(entries);
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queued-message-reader-${width}.png`,
        element: expanded,
      });
      const collapse = page.getByRole("button", {
        name: "Collapse message from Device 1",
        exact: true,
      });
      collapse.element().focus();
      await userEvent.keyboard("{Enter}");
      await expect.element(reader).not.toBeInTheDocument();
      expect(document.activeElement).toBe(
        page
          .getByRole("button", { name: "Read queued message from Device 1", exact: true })
          .element(),
      );
      // The queue always lists every request; width only moves the point where it scrolls
      // (two on phones, four on wider layouts), so both queued requests stay rows at both widths.
      expect(fixture.rowCount()).toBe(2);

      // Changes and retirement use the live row. A different conversation cannot retain its reader.
      await page
        .getByRole("button", { name: "Read queued message from Device 1", exact: true })
        .click();
      entries[0] = { ...entries[0], text: "Updated request" };
      await act(async () => updateSharedQueue("host", { revision: 3, entries }));
      await expect
        .element(page.getByTestId("queued-message-full-text"))
        .toHaveTextContent("Updated request");
      await act(async () => updateSharedQueue("host", { revision: 4, entries: entries.slice(1) }));
      await expect.element(reader).not.toBeInTheDocument();
      await page
        .getByRole("button", { name: "Read queued message from Device 2", exact: true })
        .click();
      await fixture.render("host", "another-agent");
      await expect.element(reader).not.toBeInTheDocument();
    } finally {
      fixture.dispose();
    }
  },
);

test.each([390, 1024])(
  "sending a lower queue row targets only that item at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 844);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const send = vi.fn();
    const edit = vi.fn();
    const local = ["first", "selected", "third"].map((id) => ({
      id,
      text: `${id} message`,
      attachments: [],
    }));
    const renderLocalActions = vi.fn((item: (typeof local)[number]) => (
      <LocalActions id={item.id} edit={edit} send={send} />
    ));
    try {
      await act(async () =>
        root.render(
          <PendingQueue
            serverId="host"
            agentId="agent"
            local={local}
            renderLocalActions={renderLocalActions}
          />,
        ),
      );
      await page
        .getByRole("button", { name: "Send queued message now", exact: true })
        .nth(1)
        .click();
      expect(send.mock.calls).toEqual([["selected"]]);
      expect(edit).not.toHaveBeenCalled();
      expect(page.getByRole("dialog").elements()).toHaveLength(0);
      expect(container.querySelectorAll('[data-testid="pending-queue-item"]')).toHaveLength(3);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([
  { width: 320, dark: false },
  { width: 900, dark: true },
])(
  "upper attachments, long labels and attachment-only feedback fit $width px",
  async ({ width, dark }) => {
    mocks.dark = dark;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 800);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRoot(container);
    const open = vi.fn();
    const title = "The complete quarterly report with a very long descriptive filename.pdf";
    const preview = React.createElement(QueueFilePreview, { title, onPress: open });
    try {
      await act(async () =>
        root.render(
          <QueueMessage
            text={LONG_TEXT}
            sourceLabel="My laptop with a long descriptive name"
            online
            attachmentCount={1}
            attachmentPreviews={preview}
          />,
        ),
      );
      const attachments = page.getByTestId("queued-message-attachments");
      expect(attachments.elements()).toHaveLength(1);
      expect(attachments.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
        page.getByTestId("queued-message-preview").element().getBoundingClientRect().top + 1,
      );
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      await page.getByRole("button", { name: `Open ${title}`, exact: true }).click();
      expect(open).toHaveBeenCalledOnce();
      expect(page.getByTestId("queued-message-expanded").elements()).toHaveLength(0);
      await page
        .getByRole("button", {
          name: "Read queued message from My laptop with a long descriptive name",
          exact: true,
        })
        .click();
      expect(attachments.elements()).toHaveLength(1);
      await expect.element(attachments).toBeVisible();
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-file-header-${width}-${dark}.png`,
      });
      await act(async () =>
        root.render(
          <QueueMessage
            text=""
            sourceLabel="Offline laptop"
            online={false}
            attachmentCount={2}
            description="Waiting for attachments"
          />,
        ),
      );
      await expect
        .element(page.getByTestId("queued-message-attachments"))
        .toHaveTextContent("2 attachments");
      expect(container.textContent).toContain("Attachment request");
      expect(container.textContent).toContain("Waiting for attachments");
      await act(async () =>
        root.render(
          <QueueMessage text="Text only" sourceLabel="Laptop" online attachmentCount={0} />,
        ),
      );
      expect(page.getByTestId("queued-message-attachments").elements()).toHaveLength(0);
    } finally {
      act(() => root.unmount());
      container.remove();
      mocks.dark = false;
    }
  },
);

function QueueFilePreview({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <AttachmentFrame onPress={onPress} accessibilityLabel={`Open ${title}`}>
      <AttachmentLabel title={title} subtitle="PDF document" />
    </AttachmentFrame>
  );
}

test.each([
  { width: 390, dark: true },
  { width: 1024, dark: true },
  { width: 390, dark: false },
  { width: 1024, dark: false },
])(
  "loaded queued PNG sits below the device and opens the real lightbox at $width px in dark=$dark",
  async ({ width, dark }) => {
    mocks.dark = dark;
    mocks.supportEdit = true;
    const png = await fetch(new URL("../../../../test-stubs/amble-icon-512.png", import.meta.url));
    expect(png.ok).toBe(true);
    const data = btoa(
      Array.from(new Uint8Array(await png.arrayBuffer()), (byte) => String.fromCharCode(byte)).join(
        "",
      ),
    );
    mocks.getImage.mockResolvedValue({ image: { mimeType: "image/png", data } });
    const oldBackground = document.body.style.background;
    const fixture = await mountFixture(width, 1);
    document.body.style.background = (
      dark ? queueCaptureTheme : queueLightCaptureTheme
    ).colors.background;
    fixture.container.style.padding = "16px";
    fixture.container.style.boxSizing = "border-box";
    const request: SharedQueueEntry = {
      ...hostRequests(1)[0],
      sourceLabel: "Laptop",
      text: "Use the attached Amble logo in the app header. Keep the current layout and use the notes for the welcome message. Make the introduction friendly and clear, with a single useful next action. Keep the existing navigation and saved preferences. Show me the updated preview before changing anything else, and preserve the draft while this request waits in the queue.",
      attachmentCount: 2,
      attachmentLabels: [
        { kind: "image", label: "Amble logo.png", imageIndex: 0 },
        { kind: "file", label: "welcome-notes.txt" },
      ],
    };
    const thumbnail = page.getByRole("button", { name: "Expand Amble logo.png", exact: true });
    const loadedThumbnail = () => {
      const image = thumbnail.element().querySelector("img");
      return image?.complete && image.naturalWidth === 512 && image.naturalHeight === 512;
    };
    try {
      await act(async () => updateSharedQueue("host", { revision: 2, entries: [request] }));
      await expect.element(thumbnail).toBeVisible();
      await expect.poll(loadedThumbnail).toBe(true);
      expect(mocks.getImage).toHaveBeenCalledOnce();
      expect(mocks.getImage).toHaveBeenCalledWith({
        sourceId: request.sourceId,
        agentId: request.agentId,
        itemId: request.id,
        imageIndex: 0,
      });
      const attachments = page.getByTestId("queued-message-attachments");
      const text = page.getByTestId("queued-message-preview");
      expect(attachments.elements()).toHaveLength(1);
      expect(attachments.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
        text.element().getBoundingClientRect().top + 1,
      );
      const device = page.getByTestId("pending-queue-device");

      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-under-name-${width}-${dark ? "dark" : "light"}-v3.png`,
        element: fixture.container,
      });
      expect(page.getByRole("button", { name: /Delete queued request/ }).elements()).toHaveLength(
        0,
      );
      const deviceBounds = device.element().getBoundingClientRect();
      const thumbnailBounds = thumbnail.element().getBoundingClientRect();
      expect(thumbnailBounds.top).toBeGreaterThanOrEqual(deviceBounds.bottom);
      expect(Math.abs(thumbnailBounds.left - deviceBounds.left)).toBeLessThanOrEqual(1);
      expect(mocks.cancel).not.toHaveBeenCalled();
      expect(useSharedQueueStore.getState().hosts.host.entries).toEqual([request]);
      expect(thumbnail.element().getBoundingClientRect().width).toBeGreaterThanOrEqual(48);
      expect(fixture.container.scrollWidth).toBeLessThanOrEqual(width);
      await expect.element(page.getByText("welcome-notes.txt", { exact: true })).toBeVisible();
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-image-row-${width}-${dark ? "dark" : "light"}-v5.png`,
        element: fixture.container,
      });
      await thumbnail.click();
      const lightbox = page.getByTestId("attachment-lightbox");
      await expect.element(lightbox).toBeVisible();
      await expect
        .poll(() => {
          const image = page
            .getByTestId("attachment-lightbox-image")
            .element()
            .querySelector("img");
          return image?.complete && image.naturalWidth === 512 && image.naturalHeight === 512;
        })
        .toBe(true);
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-image-lightbox-${width}-${dark ? "dark" : "light"}-v5.png`,
      });
      expect(page.getByTestId("queued-message-expanded").elements()).toHaveLength(0);
      await userEvent.keyboard("{Escape}");
      await expect.element(lightbox).not.toBeInTheDocument();
      thumbnail.element().focus();
      await userEvent.keyboard("{Enter}");
      await expect.element(lightbox).toBeVisible();
      await page.getByTestId("attachment-lightbox-close").click();
      await expect.element(lightbox).not.toBeInTheDocument();
      await page.getByRole("button", { name: "Read queued message from Laptop" }).click();
      expect(attachments.elements()).toHaveLength(1);
      await expect.element(thumbnail).toBeVisible();
      await expect.poll(loadedThumbnail).toBe(true);
      await page.getByRole("button", { name: "Close queue", exact: true }).click();
      expect(fixture.rowCount()).toBe(0);
      await page.getByRole("button", { name: "Open queue, 1 queued request" }).click();
      await expect.element(thumbnail).toBeVisible();
      await expect.poll(loadedThumbnail).toBe(true);
      expect(useSharedQueueStore.getState().hosts.host.entries).toEqual([request]);
      expect(download.startDownload).not.toHaveBeenCalled();

      const longName = "Robinson's design laptop — upstairs workspace, shared with the family";
      const fileName = "welcome-notes-and-accessibility-details-for-the-new-home-screen.txt";
      const multiple: SharedQueueEntry = {
        ...request,
        sourceLabel: longName,
        online: false,
        attachmentCount: 3,
        attachmentLabels: [
          ...request.attachmentLabels!.slice(0, 1),
          { kind: "image", label: "Second Amble logo.png", imageIndex: 1 },
          { kind: "file", label: fileName },
        ],
      };
      mocks.supportFileTokens = true;
      mocks.getFileToken.mockResolvedValue({
        file: { token: "fixture-download", fileName, mimeType: "text/plain" },
      });
      await act(async () => updateSharedQueue("host", { revision: 3, entries: [multiple] }));
      const secondThumbnail = page.getByRole("button", {
        name: "Expand Second Amble logo.png",
        exact: true,
      });
      await expect.element(secondThumbnail).toBeVisible();
      await expect
        .poll(() => {
          const image = secondThumbnail.element().querySelector("img");
          return image?.complete && image.naturalWidth === 512 && image.naturalHeight === 512;
        })
        .toBe(true);
      await expect.element(device).toHaveTextContent(longName);
      await expect.element(device).toHaveTextContent("offline");
      const downloadFile = page.getByRole("button", { name: `Download ${fileName}`, exact: true });
      await expect.element(downloadFile).toBeVisible();
      const card = page.getByTestId("pending-queue-item").element().getBoundingClientRect();
      for (const element of [
        device.element(),
        thumbnail.element(),
        secondThumbnail.element(),
        downloadFile.element(),
        page
          .getByRole("button", { name: `Edit queued request from ${longName}`, exact: true })
          .element(),
        page
          .getByRole("button", { name: `Send queued request from ${longName} now`, exact: true })
          .element(),
      ]) {
        const bounds = element.getBoundingClientRect();
        expect(bounds.left).toBeGreaterThanOrEqual(card.left);
        expect(bounds.right).toBeLessThanOrEqual(card.right);
      }
      expect(page.getByRole("button", { name: /Delete queued request/ }).elements()).toHaveLength(
        0,
      );
      expect(attachments.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
        device.element().getBoundingClientRect().bottom,
      );
      expect(thumbnail.element().getBoundingClientRect().width).toBeGreaterThanOrEqual(48);
      expect(secondThumbnail.element().getBoundingClientRect().width).toBeGreaterThanOrEqual(48);
      expect(fixture.container.scrollWidth).toBeLessThanOrEqual(width);
      expect(attachments.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
        text.element().getBoundingClientRect().top + 1,
      );
      const nameBounds = device.element().getBoundingClientRect();
      const imageBounds = thumbnail.element().getBoundingClientRect();
      expect(nameBounds.bottom).toBeLessThanOrEqual(imageBounds.top);
      expect(Math.abs(nameBounds.left - imageBounds.left)).toBeLessThanOrEqual(1);
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-image-long-${width}-${dark ? "dark" : "light"}-v5.png`,
        element: fixture.container,
      });
      expect(useSharedQueueStore.getState().hosts.host.entries).toEqual([multiple]);
      downloadFile.element().focus();
      await userEvent.keyboard("{Enter}");
      expect(download.startDownload).toHaveBeenCalledOnce();
      const downloadRequest = download.startDownload.mock.calls[0][0];
      expect(downloadRequest).toMatchObject({
        serverId: "host",
        scopeId: request.agentId,
        fileName,
        path: `shared-queue:${request.sourceId}:${request.id}:0`,
      });
      await expect(downloadRequest.requestFileDownloadToken()).resolves.toEqual({
        token: "fixture-download",
        fileName,
        mimeType: "text/plain",
        error: null,
      });
      expect(mocks.getFileToken).toHaveBeenCalledWith({
        sourceId: request.sourceId,
        agentId: request.agentId,
        itemId: request.id,
        attachmentIndex: 0,
      });
      await act(async () =>
        updateSharedQueue("host", { revision: 4, entries: [{ ...multiple, text: "" }] }),
      );
      await expect.element(thumbnail).toBeVisible();
      await expect.element(downloadFile).toBeVisible();
      await expect
        .poll(
          () =>
            page.getByRole("button", { name: `Read queued message from ${longName}` }).elements()
              .length,
        )
        .toBe(0);
      await page.screenshot({
        path: `.vitest-screenshots/queue-under-name-20261010/queue-image-only-${width}-${dark ? "dark" : "light"}-v5.png`,
        element: fixture.container,
      });
      expect(mocks.send).not.toHaveBeenCalled();
      expect(mocks.edit).not.toHaveBeenCalled();
      expect(mocks.cancel).not.toHaveBeenCalled();
    } finally {
      fixture.dispose();
      document.body.style.background = oldBackground;
    }
  },
);

function ReorderableQueue({ ids, sent }: { ids: string[]; sent: string[] }) {
  const [local, setLocal] = useState<QueuedComposerMessage[]>(() =>
    ids.map((id) => ({ id, text: `Message ${id}`, attachments: [] })),
  );
  const move = useCallback((id: string, offset: -1 | 1) => {
    setLocal((current) => {
      const queue = createReorderQueue(current);
      moveQueuedComposerMessage({ agentId: "agent", messageId: id, offset, queue });
      return queue.read("agent");
    });
  }, []);
  const actions = useCallback(
    (item: { id: string }) => (
      <LocalActions id={item.id} edit={noop} send={() => sent.push(local[0]!.id)} />
    ),
    [local, sent],
  );
  return (
    <PendingQueue
      serverId="host"
      agentId="agent"
      local={local}
      renderLocalActions={actions}
      onMoveLocal={move}
    />
  );
}

function noop() {}

function createReorderQueue(initial: QueuedComposerMessage[]): QueueWriter {
  let state = new Map([["agent", initial]]);
  return {
    read: (agentId) => state.get(agentId) ?? [],
    write: (update) => {
      state = update(state);
    },
  };
}

async function mountReorderable(ids: string[]) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 800);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const sent: string[] = [];
  await act(async () =>
    root.render(
      <SafeAreaProvider>
        <WindowLayoutProvider>
          <ReorderableQueue ids={ids} sent={sent} />
        </WindowLayoutProvider>
      </SafeAreaProvider>,
    ),
  );
  return {
    sent,
    order: () =>
      page
        .getByTestId("pending-queue-item")
        .elements()
        .map((row) => /Message (\w)/.exec(row.textContent ?? "")?.[1])
        .join(""),
    dispose: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

const moveButton = (position: number, count: number, direction: "up" | "down") =>
  page.getByRole("button", {
    name: `Move queued message ${position} of ${count} ${direction}`,
    exact: true,
  });

test("the keyboard reorders queued messages and focus follows the moved one", async () => {
  const fixture = await mountReorderable(["a", "b", "c"]);
  try {
    await expect.element(moveButton(1, 3, "up")).toBeDisabled();
    await expect.element(moveButton(3, 3, "down")).toBeDisabled();
    (moveButton(3, 3, "up").element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(fixture.order).toBe("acb");
    await expect.element(moveButton(2, 3, "up")).toHaveFocus();
    // At the top the same button is disabled, so the other direction takes focus.
    await userEvent.keyboard("{Enter}");
    await expect.poll(fixture.order).toBe("cab");
    await expect.element(moveButton(1, 3, "down")).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect.poll(fixture.order).toBe("acb");
    await expect.element(moveButton(2, 3, "down")).toHaveFocus();
    await page.getByRole("button", { name: "Send queued message now" }).first().click();
    expect(fixture.sent).toEqual(["a"]);
  } finally {
    fixture.dispose();
  }
});

test("a single queued message has no ordering controls", async () => {
  const fixture = await mountReorderable(["a"]);
  try {
    await expect.poll(fixture.order).toBe("a");
    expect(page.getByRole("button", { name: /^Move queued message/ }).elements()).toHaveLength(0);
  } finally {
    fixture.dispose();
  }
});

test.each([false, true])(
  "a sharing host offers ordering only when it follows the order (%s)",
  async (follows) => {
    mocks.supportSharing = true;
    mocks.supportReorder = follows;
    const fixture = await mountReorderable(["a", "b"]);
    try {
      await expect.poll(fixture.order).toBe("ab");
      expect(page.getByRole("button", { name: /^Move queued message/ }).elements()).toHaveLength(
        follows ? 4 : 0,
      );
    } finally {
      fixture.dispose();
    }
  },
);
