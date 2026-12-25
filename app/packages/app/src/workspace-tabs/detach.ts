import { z } from "zod";
import { getDesktopHost } from "@/desktop/host";
import { useBrowserStore } from "@/desktop/browser/store";
import { BrowserRecordSchema } from "@/desktop/browser/store/state";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createFileDraftStorage, DraftSchema } from "@/file-pane/editor/draft-persistence";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { WorkspaceTabStorageSchema } from "@/stores/workspace-layout-storage";
import {
  flushDraftStorePersistence,
  useDraftStore,
  DraftRecordSchema,
  mergeHandoffDraftRecord,
} from "@/stores/draft-store";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import {
  getRemoteDesktopHandoff,
  setRemoteDesktopHandoff,
} from "@/features/remote-desktop/whole-desktop/handoff";
import { holdTerminalsDuringMove } from "@/features/navigation/detached-window-tabs";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { buildWorkspaceTabPersistenceKey, type WorkspaceTab } from "./model";
import { panelTargetSupportsHost } from "@/plugins/workspace-panels/locations";

const TRANSFER_KEY_PREFIX = "paseo.detached-tab.v1:";
const TRANSFER_CHANNEL = "paseo.detached-tab.v1";
// A second window loads the whole app first; a slow or busy machine needs more than a few seconds.
const TRANSFER_TIMEOUT_MS = 60_000;
const TransferSchema = z
  .strictObject({
    serverId: z.string().min(1),
    workspaceId: z.string().min(1),
    tab: WorkspaceTabStorageSchema,
    browser: BrowserRecordSchema.nullable(),
    fileDraft: z.strictObject({ key: z.string(), draft: DraftSchema.nullable() }).nullable(),
    composerDraft: DraftRecordSchema.nullish(),
    returnPlacement: z
      .strictObject({ paneId: z.string().min(1), index: z.number().int().nonnegative() })
      .optional(),
    remoteDesktop: z
      .discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("desktop"), screenId: z.string().min(1).optional() }),
        z.strictObject({ kind: z.literal("legacy") }),
        z.strictObject({ kind: z.literal("host-app"), sourceId: z.string().min(1) }),
      ])
      .nullish(),
  })
  .refine((value) => value.tab.target.kind !== "native_preview", {
    message:
      "Native preview tabs cannot be transferred. Open a separate preview in the new window.",
  });

function transferKey(token: string): string {
  return `${TRANSFER_KEY_PREFIX}${token}`;
}

async function acknowledge(token: string, type: "accepted" | "rejected"): Promise<void> {
  const bridge = getDesktopHost()?.window;
  if (bridge?.acknowledgeTabs) {
    await bridge.acknowledgeTabs({ token, accepted: type === "accepted" });
  }
  const channel = new BroadcastChannel(TRANSFER_CHANNEL);
  const send = channel.postMessage.bind(channel);
  send({ type, token });
  channel.close();
}

function createTransfer(
  input: Pick<PanelReturnInput, "serverId" | "workspaceId"> &
    Pick<PanelReturnInput["panels"][number], "tab" | "fileDraft">,
  returnPlacement?: { paneId: string; index: number },
) {
  const browser =
    input.tab.target.kind === "browser"
      ? (useBrowserStore.getState().browsersById[input.tab.target.browserId] ?? null)
      : null;
  if (input.tab.target.kind === "browser" && !browser) {
    throw new Error("Browser tab state is unavailable");
  }
  return TransferSchema.parse({
    serverId: input.serverId,
    workspaceId: input.workspaceId,
    tab: input.tab,
    browser,
    fileDraft: input.fileDraft,
    returnPlacement,
    composerDraft: captureComposerDraft(input.serverId, input.tab),
    remoteDesktop:
      input.tab.target.kind === "remote_desktop"
        ? (getRemoteDesktopHandoff(input.serverId, input.tab.tabId) ?? null)
        : null,
  });
}

/** Returns only after the destination has restored the tab. A failure leaves the source intact. */
export async function openDetachedWorkspaceTab(input: {
  serverId: string;
  workspaceId: string;
  tab: WorkspaceTab;
  fileDraft: { key: string; draft: z.infer<typeof DraftSchema> | null } | null;
  returnPlacement?: { paneId: string; index: number };
  removeSource: () => void;
  restoreSource: () => void;
}): Promise<void> {
  const windowBridge = getDesktopHost()?.window;
  const openDetachedTab = windowBridge?.openDetachedTab;
  if (
    !openDetachedTab ||
    !windowBridge?.cancelDetachedTab ||
    !windowBridge.completeDetachedTab ||
    typeof BroadcastChannel === "undefined"
  ) {
    throw new Error("Window detachment is unavailable");
  }
  const route = buildHostWorkspaceRoute(input.serverId, input.workspaceId);
  if (route === "/") throw new Error("Invalid workspace route");
  const transfer = createTransfer(input, input.returnPlacement);
  const browser = transfer.browser;
  const token = crypto.randomUUID();
  const privateBrowserId = browser?.profilePartition?.startsWith("amble-private-")
    ? browser.browserId
    : undefined;
  const channel = new BroadcastChannel(TRANSFER_CHANNEL);
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let onMessage: ((event: MessageEvent) => void) | null = null;
  const accepted = new Promise<void>((resolve, reject) => {
    onMessage = (event) => {
      if (event.data?.type === "accepted" && event.data?.token === token) resolve();
      if (event.data?.type === "rejected" && event.data?.token === token) {
        reject(new Error("The new window could not restore the tab"));
      }
    };
    channel.addEventListener("message", onMessage);
    timeout = setTimeout(
      () => reject(new Error("The new window did not restore the tab")),
      TRANSFER_TIMEOUT_MS,
    );
  });
  const releaseTerminals = holdTerminalsDuringMove([input.tab]);
  try {
    localStorage.setItem(transferKey(token), JSON.stringify(transfer));
    if (!privateBrowserId) input.removeSource();
    if (input.tab.target.kind === "draft" || input.tab.target.kind === "agent") {
      await flushDraftStorePersistence();
    }
    await openDetachedTab({ route, token, privateBrowserId });
    if (privateBrowserId) input.removeSource();
    await accepted;
    await windowBridge.completeDetachedTab(token);
    if (input.tab.target.kind === "remote_desktop") {
      setRemoteDesktopHandoff(input.serverId, input.tab.tabId, null);
    }
  } catch (error) {
    await windowBridge.cancelDetachedTab(token).catch(() => undefined);
    input.restoreSource();
    throw error;
  } finally {
    releaseTerminals();
    localStorage.removeItem(transferKey(token));
    if (timeout) clearTimeout(timeout);
    if (onMessage) channel.removeEventListener("message", onMessage);
    channel.close();
  }
}

export function rejectDetachedWorkspaceTab(token: string): void {
  void acknowledge(token, "rejected").catch(() => undefined);
}

/** Called only by the detached window after its layout store has hydrated. */
export async function receiveDetachedWorkspaceTab(input: {
  token: string;
  serverId: string;
  workspaceId: string;
}): Promise<"restored" | "already-restored" | "missing"> {
  const workspaceKey = buildWorkspaceTabPersistenceKey(input);
  if (!workspaceKey) return "missing";
  const raw = localStorage.getItem(transferKey(input.token));
  if (!raw) {
    if (!useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey]) return "missing";
    await acknowledge(input.token, "accepted");
    return "already-restored";
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return "missing";
  }
  const parsed = TransferSchema.safeParse(decoded);
  if (
    !parsed.success ||
    parsed.data.serverId !== input.serverId ||
    parsed.data.workspaceId !== input.workspaceId ||
    (parsed.data.tab.target.kind === "browser" &&
      parsed.data.browser?.browserId !== parsed.data.tab.target.browserId)
  ) {
    return "missing";
  }
  await restoreTransferResources(parsed.data);
  if (parsed.data.returnPlacement)
    returnPlacements.set(parsed.data.tab.tabId, parsed.data.returnPlacement);
  useWorkspaceLayoutStore.getState().acceptDetachedTab(workspaceKey, parsed.data.tab);
  localStorage.removeItem(transferKey(input.token));
  await acknowledge(input.token, "accepted");
  return "restored";
}

const returnPlacements = new Map<string, { paneId: string; index: number }>();
function composerDraftKey(serverId: string, tab: WorkspaceTab): string | null {
  if (tab.target.kind === "agent")
    return buildDraftStoreKey({ serverId, agentId: tab.target.agentId });
  if (tab.target.kind === "draft")
    return buildDraftStoreKey({ serverId, agentId: "", draftId: tab.target.draftId });
  return null;
}
function captureComposerDraft(serverId: string, tab: WorkspaceTab) {
  const key = composerDraftKey(serverId, tab);
  return key ? (useDraftStore.getState().drafts[key] ?? null) : null;
}
async function restoreTransferResources(transfer: z.infer<typeof TransferSchema>): Promise<void> {
  const { tab, browser, fileDraft, remoteDesktop, composerDraft } = transfer;
  const draftKey = composerDraftKey(transfer.serverId, tab);
  if (composerDraft && draftKey)
    useDraftStore.setState((state) => ({
      drafts: mergeHandoffDraftRecord(state.drafts, draftKey, composerDraft),
    }));
  if (fileDraft) {
    await createFileDraftStorage(AsyncStorage).write(fileDraft.key, fileDraft.draft);
  }
  if (browser) {
    if (!useBrowserStore.persist.hasHydrated()) {
      await new Promise<void>((resolve) => {
        const unsubscribe = useBrowserStore.persist.onFinishHydration(() => {
          unsubscribe();
          resolve();
        });
        if (useBrowserStore.persist.hasHydrated()) {
          unsubscribe();
          resolve();
        }
      });
    }
    useBrowserStore.setState((state) => ({
      browsersById: { ...state.browsersById, [browser.browserId]: browser },
    }));
  }
  if (tab.target.kind === "remote_desktop" && remoteDesktop) {
    setRemoteDesktopHandoff(transfer.serverId, tab.tabId, remoteDesktop);
  }
}

const ReturnSchema = z.strictObject({ transfers: z.array(TransferSchema).min(1).max(128) });
export interface PanelReturnInput {
  /** Main binds this drag token to the window that accepted the native drop. */
  destinationToken?: string;
  serverId: string;
  workspaceId: string;
  panels: Array<{
    tab: WorkspaceTab;
    fileDraft: { key: string; draft: z.infer<typeof DraftSchema> | null } | null;
    removeSource: () => void;
    restoreSource: () => void;
    returnPlacement?: { paneId: string; index: number };
  }>;
}

/** One transaction returns the current tab list, including panels added after detaching. */
export async function reattachWorkspaceTabs(input: PanelReturnInput): Promise<void> {
  const bridge = getDesktopHost()?.window;
  if (
    !bridge?.reattachTabs ||
    !bridge.cancelDetachedTab ||
    !bridge.completeDetachedTab ||
    typeof BroadcastChannel === "undefined"
  ) {
    throw new Error("Window reattachment is unavailable");
  }
  const route = buildHostWorkspaceRoute(input.serverId, input.workspaceId);
  if (route === "/") throw new Error("Invalid workspace route");
  const transfers = ReturnSchema.parse({
    transfers: input.panels.map((panel) =>
      createTransfer(
        {
          serverId: input.serverId,
          workspaceId: input.workspaceId,
          tab: panel.tab,
          fileDraft: panel.fileDraft,
        },
        returnPlacements.get(panel.tab.tabId) ?? panel.returnPlacement,
      ),
    ),
  }).transfers;
  const token = input.destinationToken ?? crypto.randomUUID();
  const privateBrowserIds = transfers.flatMap(({ browser }) =>
    browser?.profilePartition?.startsWith("amble-private-") ? [browser.browserId] : [],
  );
  const channel = new BroadcastChannel(TRANSFER_CHANNEL);
  let disposeReceipt: (() => void) | undefined;
  let acceptReceipt: (() => void) | undefined;
  let rejectReceipt: (() => void) | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const accepted = new Promise<void>((resolve, reject) => {
    acceptReceipt = resolve;
    rejectReceipt = () => reject(new Error("The destination window could not restore the panels"));
    channel.addEventListener("message", (event) => {
      if (bridge.acknowledgeTabs || event.data?.token !== token) return;
      if (event.data.type === "accepted") resolve();
      if (event.data.type === "rejected")
        reject(new Error("The original window could not restore the panels"));
    });
    timeout = setTimeout(
      () => reject(new Error("The original window did not restore the panels")),
      TRANSFER_TIMEOUT_MS,
    );
  });
  // Observe early timeout/rejection while persistence or main IPC is still pending.
  void accepted.catch(() => undefined);
  const removed: PanelReturnInput["panels"] = [];
  const releaseTerminals = holdTerminalsDuringMove(input.panels.map((panel) => panel.tab));
  try {
    if (bridge.acknowledgeTabs) {
      disposeReceipt = await getDesktopHost()?.events?.on?.("workspace-tabs-receipt", (payload) => {
        const receipt = payload as { token?: unknown; accepted?: unknown } | null;
        if (receipt?.token !== token) return;
        if (receipt.accepted === true) acceptReceipt?.();
        if (receipt.accepted === false) rejectReceipt?.();
      });
      if (!disposeReceipt) throw new Error("Tab receipts are unavailable");
    }
    await flushDraftStorePersistence();
    localStorage.setItem(transferKey(token), JSON.stringify({ transfers }));
    // Main must rebind private leases before their source viewers unmount.
    const send = input.destinationToken ? bridge.transferTabs : bridge.reattachTabs;
    if (!send) throw new Error("Tab transfer is unavailable");
    await send({ route, token, privateBrowserIds });
    for (const panel of input.panels) {
      removed.push(panel);
      panel.removeSource();
    }
    await accepted;
    await bridge.completeDetachedTab(token);
    for (const { tab } of input.panels) {
      returnPlacements.delete(tab.tabId);
      if (tab.target.kind === "remote_desktop")
        setRemoteDesktopHandoff(input.serverId, tab.tabId, null);
    }
  } catch (error) {
    await bridge.cancelDetachedTab(token).catch(() => undefined);
    for (const panel of removed) panel.restoreSource();
    throw error;
  } finally {
    releaseTerminals();
    localStorage.removeItem(transferKey(token));
    clearTimeout(timeout);
    channel.close();
    disposeReceipt?.();
  }
}

/** Invoked only for the original window by the trusted main-process event. */
export async function receiveReattachedWorkspaceTabs(input: {
  token: string;
  serverId: string;
  workspaceId: string;
  paneId?: string;
  index?: number;
}): Promise<void> {
  const key = buildWorkspaceTabPersistenceKey(input);
  // The sending window wrote this record in another renderer; storage writes reach this window
  // asynchronously, so give a slow one a moment before treating the transfer as missing.
  if (!key) throw new Error("Missing panel return transfer");
  let raw = localStorage.getItem(transferKey(input.token));
  for (let attempt = 0; !raw && attempt < (key ? 40 : 0); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    raw = localStorage.getItem(transferKey(input.token));
  }
  if (!raw) throw new Error("Missing panel return transfer");
  const { transfers } = ReturnSchema.parse(JSON.parse(raw));
  if (
    transfers.some(
      (entry) =>
        entry.serverId !== input.serverId ||
        entry.workspaceId !== input.workspaceId ||
        (entry.tab.target.kind === "browser" &&
          entry.browser?.browserId !== entry.tab.target.browserId),
    )
  ) {
    throw new Error("Invalid panel return scope");
  }
  const explorerId = useWorkspaceLayoutStore.getState().explorerSidebarPaneIdByWorkspace?.[key];
  if (
    input.paneId &&
    explorerId === input.paneId &&
    transfers.some(({ tab }) => !panelTargetSupportsHost(input.serverId, tab.target, "explorer"))
  ) {
    throw new Error("This panel cannot be placed in Explorer");
  }
  for (const transfer of transfers) await restoreTransferResources(transfer);
  if (localStorage.getItem(transferKey(input.token)) !== raw) {
    throw new Error("Panel return was cancelled");
  }
  if (getDesktopHost()?.window?.detachedTabToken) {
    for (const transfer of transfers) {
      if (transfer.returnPlacement)
        returnPlacements.set(transfer.tab.tabId, transfer.returnPlacement);
    }
  }
  useWorkspaceLayoutStore.getState().acceptReattachedTabs(
    key,
    transfers.map(({ tab, returnPlacement }) => ({
      tab,
      paneId: input.paneId ?? returnPlacement?.paneId,
      index: input.index ?? returnPlacement?.index,
    })),
  );
  localStorage.removeItem(transferKey(input.token));
  await acknowledge(input.token, "accepted");
}
