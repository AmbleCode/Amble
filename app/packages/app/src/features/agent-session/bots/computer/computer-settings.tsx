import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { BOT_SCOPED_HISTORY_AVAILABLE } from "../history-presentation";
import { Button } from "@/components/ui/button";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useExecutionLocation } from "@/features/agent-session/execution-location/use-execution-location";
import {
  useHosts,
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeConnectionStatuses,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { BotComputerRules } from "./rules-editor";
import { BotAutoReview } from "./auto-review";
import type { BotAutoReviewPort } from "./autoreview-model";
import type { BotComputerRulesPort } from "./rules-model";
import type { BotsCompanionView } from "./companion-view";
import { hostDisplayName } from "@/types/host-connection";
import { getIsElectron } from "@/constants/platform";
import type { Dot, DotChat, DotsData, BotsComputerBinding } from "../model";
import { styles } from "../styles";
import { botsComputerSettingsKeys as S } from "./computer-pane-keys";
import { botsComputerClient, botsDeviceBrowsers } from "./adapters";
import { supportsBotsLiveBrowser } from "../host-capabilities";
import { autoComputerBinding } from "./auto-select";
import { effectiveComputerBinding, resolveDotComputerServerId } from "./resolve-computer";
import {
  createBotsComputerActions,
  sameBotsComputerBinding,
  type BotsComputerClient,
  type BotsComputerTarget,
  type BotsComputerSourceChoice,
  type BotsComputerWorkspace,
  type BotsComputerTerminal,
} from "./controller";

interface Catalog {
  key: string;
  serverId: string;
  workspaces: BotsComputerWorkspace[];
  nextCursor: string | null;
  sources: BotsComputerSourceChoice[];
  notes: string[];
}
interface OperationTicket {
  epoch: number;
  target: BotsComputerTarget;
}
export interface BotsComputerSettingsProps {
  /** Pick the bot's workspace and browser from where it runs (default); false leaves both manual. */
  autoSelect?: boolean;
  automation?: ReactNode;
  onOpenHistory?(): void;
  /** COMPAT(botComputerPolicy): host rules port for the bot's computer; null/absent hides the editor. */
  rulesPort?(serverId: string): BotComputerRulesPort | null;
  /** COMPAT(botComputerAutoReview, ADR-0185): host port for the Owner's auto-review setting; null/absent hides it. */
  autoReviewPort?(serverId: string): BotAutoReviewPort | null;
  dot: Dot | null;
  getDot(): Dot | null;
  /** Chats in DotsData order; the bot runs on its newest chat's computer. */
  chats: readonly DotChat[];
  /** A move made in the Bot's settings that no later chat has overtaken. */
  runsOn?: DotsData["runsOn"];
  getChats(): readonly DotChat[];
  onChange(binding: BotsComputerBinding | null): void;
  save(): Promise<void>;
  onClose(): void;
  /** Shows one companion view beside the Bot chat: browser/computer, the Files sidebar or a terminal. */
  onOpenCompanion?(view: BotsCompanionView): void;
}
const catalogKey = (binding: BotsComputerBinding) =>
  JSON.stringify([binding.serverId, binding.workspaceId]);
function savedSourceMissing(
  catalog: Catalog | null | undefined,
  binding: BotsComputerBinding | null,
): boolean {
  if (!catalog || !binding?.source) return false;
  return !catalog.sources.some(
    (choice) =>
      choice.available && JSON.stringify(choice.source) === JSON.stringify(binding.source),
  );
}
/**
 * A saved tab this device does not list. With a live view it is on another device (or closed there),
 * so the Bot's screen is offered; otherwise the browser is missing.
 */
function savedBrowser(catalog: Catalog | null | undefined, binding: BotsComputerBinding | null) {
  const unlisted = savedSourceMissing(catalog, binding);
  const elsewhere =
    unlisted &&
    binding?.source?.kind === "device-browser" &&
    supportsBotsLiveBrowser(binding.serverId);
  return { elsewhere, missing: unlisted && !elsewhere };
}
/** What to tell the person: a catalog key and the diagnostic code it shows, if any. */
interface NoticeText {
  key: string;
  code?: string;
}
const errorText = (error: unknown): NoticeText => {
  if (error instanceof Error && error.message === "DOTS_SAVE_REQUIRED")
    return { key: S.saveRequired };
  const code =
    error instanceof Error && /^BOT_COMPUTER_[A-Z_]+$/.test(error.message)
      ? error.message
      : "BOT_COMPUTER_UNAVAILABLE";
  return { key: S.actionFailed, code };
};

/** Retained Bot selection. All action state comes freshly from its existing owners. */
function useComputerSettings({
  dot,
  getDot,
  chats,
  runsOn,
  getChats,
  onChange,
  save,
  onClose,
  onOpenCompanion,
}: BotsComputerSettingsProps) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const statuses = useHostRuntimeConnectionStatuses(hosts.map((host) => host.serverId));
  const active = useRetainedPanelActive();
  const state = useRef({
    active,
    dot,
    getDot,
    getChats,
    save,
    onClose,
    onOpenCompanion,
    hosts,
    runsOn,
  });
  state.current = {
    active,
    dot,
    getDot,
    getChats,
    save,
    onClose,
    onOpenCompanion,
    hosts,
    runsOn,
  };
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const clients = useRef(new WeakMap<object, BotsComputerClient>());
  const resolvedServerId = resolveDotComputerServerId(dot, chats, runsOn);
  const binding = useMemo(
    () => effectiveComputerBinding(dot, resolvedServerId),
    [dot, resolvedServerId],
  );
  const staleBinding =
    !!dot?.computerBinding &&
    !!resolvedServerId &&
    dot.computerBinding.serverId !== resolvedServerId;
  const targetKey = JSON.stringify([dot?.id ?? null, binding]);
  const lifetime = useRef({ active, targetKey, epoch: 0 });
  if (lifetime.current.active !== active || lifetime.current.targetKey !== targetKey) {
    lifetime.current = { active, targetKey, epoch: lifetime.current.epoch + 1 };
  }
  const epoch = lifetime.current.epoch;
  const target = useMemo<BotsComputerTarget | null>(
    () => (dot && binding ? { dotId: dot.id, binding } : null),
    [dot, binding],
  );
  const [catalogs, setCatalogs] = useState<Record<string, Catalog>>({});
  const [terminals, setTerminals] = useState<{ key: string; items: BotsComputerTerminal[] } | null>(
    null,
  );
  const [notice, setNotice] = useState<{ ticket: OperationTicket; message: NoticeText } | null>(
    null,
  );
  const [pendingTicket, setPendingTicket] = useState<OperationTicket | null>(null);
  const busy = useRef<OperationTicket | null>(null);
  const currentTarget = useCallback((value: BotsComputerTarget) => {
    const latest = state.current.getDot();
    return (
      alive.current &&
      state.current.active &&
      state.current.dot?.id === value.dotId &&
      latest?.id === value.dotId &&
      sameBotsComputerBinding(
        effectiveComputerBinding(
          latest,
          resolveDotComputerServerId(latest, state.current.getChats(), state.current.runsOn),
        ),
        value.binding,
      )
    );
  }, []);
  const current = useCallback(
    (value: BotsComputerTarget) => lifetime.current.epoch === epoch && currentTarget(value),
    [epoch, currentTarget],
  );
  const ticketCurrent = useCallback(
    (ticket: OperationTicket) =>
      lifetime.current.epoch === ticket.epoch && currentTarget(ticket.target),
    [currentTarget],
  );
  const pending = !!pendingTicket && ticketCurrent(pendingTicket);
  const feedback = notice && ticketCurrent(notice.ticket) ? notice.message : null;
  const actions = useMemo(
    () =>
      createBotsComputerActions({
        current,
        online: (serverId) =>
          state.current.hosts.some((host) => host.serverId === serverId) &&
          isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(serverId)),
        client: (serverId) => {
          const client = getHostRuntimeStore().getClient(serverId);
          if (!client) return null;
          let adapter = clients.current.get(client);
          if (!adapter) {
            adapter = botsComputerClient(
              client,
              (feature) =>
                useSessionStore.getState().sessions[serverId]?.serverInfo?.features?.[feature] ===
                true,
              () =>
                useSessionStore.getState().sessions[serverId]?.serverInfo?.capabilities?.terminals
                  ?.enabled !== false,
            );
            clients.current.set(client, adapter);
          }
          return adapter;
        },
        save: () => state.current.save(),
        browsers: botsDeviceBrowsers,
        liveView: supportsBotsLiveBrowser,
        openSource: (_value, source) => {
          state.current.onClose();
          if (source.kind !== "device-browser") return;
          state.current.onOpenCompanion?.({ kind: "computer", tab: "screen" });
        },
        openCompanion: (_value, destination) => {
          state.current.onClose();
          if (destination.kind === "files") {
            state.current.onOpenCompanion?.({ kind: "files" });
            return;
          }
          state.current.onOpenCompanion?.({
            kind: "computer",
            tab: "terminal",
            terminalId: destination.terminalId,
          });
        },
      }),
    [current],
  );
  const run = useCallback(
    async (value: BotsComputerTarget, operation: () => Promise<void>) => {
      if (!current(value) || (busy.current && ticketCurrent(busy.current))) return;
      const ticket: OperationTicket = { epoch, target: structuredClone(value) };
      busy.current = ticket;
      setPendingTicket(ticket);
      setNotice(null);
      try {
        await operation();
      } catch (error) {
        if (busy.current === ticket && ticketCurrent(ticket))
          setNotice({ ticket, message: errorText(error) });
      } finally {
        // An obsolete operation may release its own slot, never a newer operation's.
        if (busy.current === ticket) {
          busy.current = null;
          if (ticketCurrent(ticket))
            setPendingTicket((previous) => (previous === ticket ? null : previous));
        }
      }
    },
    [current, epoch, ticketCurrent],
  );
  const change = useCallback(
    (value: BotsComputerBinding | null) => {
      if (!active || pending) return;
      onChange(value);
      setNotice(null);
    },
    [active, pending, onChange],
  );
  const catalog = binding ? catalogs[catalogKey(binding)] : null;
  const workspaceCatalog =
    catalog ?? Object.values(catalogs).find((entry) => entry.serverId === binding?.serverId);
  const refresh = useCallback(
    (value: BotsComputerTarget, more = false) =>
      run(value, async () => {
        const key = catalogKey(value.binding);
        const previous =
          catalogs[key] ??
          Object.values(catalogs).find((entry) => entry.serverId === value.binding.serverId);
        const [workspaces, sources] = await Promise.all([
          actions.choices(value, more ? (previous?.nextCursor ?? undefined) : undefined),
          actions.sources(value),
        ]);
        if (!current(value)) return;
        const previousIds = new Set(previous?.workspaces.map((item) => item.id));
        const nextWorkspaces =
          more && previous
            ? [
                ...previous.workspaces,
                ...workspaces.items.filter((item) => !previousIds.has(item.id)),
              ]
            : workspaces.items;
        setCatalogs((records) => ({
          ...records,
          [key]: {
            key,
            serverId: value.binding.serverId,
            workspaces: nextWorkspaces,
            nextCursor: workspaces.nextCursor,
            sources: sources.items,
            notes: sources.notes,
          },
        }));
      }),
    [run, catalogs, actions, current],
  );
  const selectedWorkspace = workspaceCatalog?.workspaces.find(
    (workspace) => workspace.id === binding?.workspaceId,
  );
  const host = hosts.find((entry) => entry.serverId === binding?.serverId);
  const online =
    !!host &&
    !!statuses.get(host.serverId) &&
    isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(host.serverId));
  return {
    t,
    dot,
    hosts,
    active,
    binding,
    resolvedServerId,
    staleBinding,
    target,
    pending,
    feedback,
    catalog,
    workspaceCatalog,
    selectedWorkspace,
    host,
    online,
    terminals,
    setTerminals,
    current,
    actions,
    run,
    change,
    refresh,
  };
}

/** Only a Bot in Amble Cloud has somewhere to move back from. */
function MoveBackRow({ serverId, onPress }: { serverId: string | null; onPress(): void }) {
  const { t } = useTranslation();
  if (useExecutionLocation(serverId)?.kind !== "cloud") return null;
  return (
    <SettingsCard testID="bot-computer-remote-desktop">
      <SettingsDetailRow
        label={t(S.useThisComputer)}
        hint={t(S.useThisMacNote)}
        onPress={onPress}
      />
    </SettingsCard>
  );
}

/**
 * The Bot's computer settings, shown in the Computer section of the Bot settings sidebar (it was
 * the standalone `BotsComputerPanel` until 2026-11-22). Presentation consumes the same
 * epoch-fenced controller and saved destination. The Bot's cloud desktop is not here: it is on the
 * Computer pane's Screen tab.
 */
export function BotsComputerSettings(props: BotsComputerSettingsProps) {
  const model = useComputerSettings(props);
  const desktopServerId = model.resolvedServerId;
  const chooseThisMac = useCallback(() => {
    if (desktopServerId)
      router.push({ pathname: "/remote-desktop", params: { serverId: desktopServerId } });
  }, [desktopServerId]);
  const {
    t,
    dot,
    active,
    binding,
    resolvedServerId,
    staleBinding,
    target,
    pending,
    catalog,
    workspaceCatalog,
    selectedWorkspace,
    host,
    online,
    terminals,
    setTerminals,
    current,
    actions,
    run,
    change,
    refresh,
  } = model;
  const handlers = useMemo(
    () => ({
      refresh: () => {
        if (target) void refresh(target);
      },
      more: () => {
        if (target) void refresh(target, true);
      },
      openSource: () => {
        if (target) void run(target, () => actions.openSource(target));
      },
      openFiles: () => {
        if (target) void run(target, () => actions.openFiles(target));
      },
      listTerminals: () => {
        if (target)
          void run(target, async () => {
            const items = await actions.listTerminals(target);
            if (current(target)) setTerminals({ key: catalogKey(target.binding), items });
          });
      },
    }),
    [target, refresh, run, actions, current, setTerminals],
  );
  const terminalHandlers = useMemo(
    () =>
      new Map(
        (terminals?.items ?? []).map((terminal) => [
          terminal.id,
          () => {
            if (target) void run(target, () => actions.openTerminal(target, terminal.id));
          },
        ]),
      ),
    [terminals, target, run, actions],
  );
  // The bot's workspace and browser follow where it runs: its newest chat on this computer names
  // the workspace, and the first browser the computer offers is used. Nothing is chosen by hand,
  // and a person's earlier saved choice is never overwritten.
  const botWorkspaceId = useMemo(() => {
    if (!dot || !binding) return null;
    for (let index = props.chats.length - 1; index >= 0; index -= 1) {
      const chat = props.chats[index]!;
      if (chat.dotId === dot.id && chat.serverId === binding.serverId && chat.workspaceId)
        return chat.workspaceId;
    }
    return null;
  }, [props.chats, dot, binding]);
  const refreshedKeys = useRef(new Set<string>());
  // What the computer offers is read each time this is shown, or comes back online.
  useEffect(() => {
    if (!active || !online) refreshedKeys.current.clear();
  }, [active, online]);
  useEffect(() => {
    if (!active || !target || !online || pending) return;
    const key = catalogKey(target.binding);
    if (refreshedKeys.current.has(key)) return;
    refreshedKeys.current.add(key);
    void refresh(target);
  }, [active, target, online, pending, refresh]);
  useEffect(() => {
    if (props.autoSelect === false || !active || !binding || pending || !online) return;
    const next = autoComputerBinding({ binding, botWorkspaceId, workspaceCatalog, catalog });
    if (next) change(next);
  }, [
    active,
    binding,
    pending,
    online,
    botWorkspaceId,
    workspaceCatalog,
    catalog,
    change,
    props.autoSelect,
  ]);
  const hostBrowser = binding?.source?.kind === "host-browser";
  const saved = savedBrowser(catalog, binding);
  const interaction = useMemo(
    () => ({
      offline: pending || !online,
      openDisabled: pending || !online || !binding?.source || hostBrowser,
    }),
    [pending, online, binding, hostBrowser],
  );
  const displays = useMemo(() => {
    const hostLabel = host ? hostDisplayName(host) : t(S.savedComputerUnavailable);
    let workspaceLabel = t(S.noWorkspace);
    if (selectedWorkspace)
      workspaceLabel = `${selectedWorkspace.projectName} · ${selectedWorkspace.name}`;
    else if (binding?.workspaceId) workspaceLabel = t(S.savedWorkspace);
    let unlistedSource = binding?.source ? t(S.savedSource) : t(S.noSource);
    if (saved.elsewhere) unlistedSource = t(S.browserElsewhere);
    return {
      host: { label: hostLabel },
      openLabel: t(saved.elsewhere ? S.openBotScreen : S.openBrowser),
      workspace: { label: workspaceLabel },
      source: {
        label:
          catalog?.sources.find(
            (choice) => JSON.stringify(choice.source) === JSON.stringify(binding?.source),
          )?.label ?? unlistedSource,
      },
    };
  }, [t, binding, host, selectedWorkspace, catalog, saved.elsewhere]);
  return (
    <View style={styles.section} testID="bot-computer-panel">
      {!dot ? (
        <Text style={styles.muted}>{t(S.selectBot)}</Text>
      ) : (
        <>
          <Text style={styles.muted} testID="bot-computer-running-on">
            {resolvedServerId ? t(S.runningOn, { name: displays.host.label }) : t(S.startChat)}
          </Text>
          <MoveBackRow serverId={desktopServerId} onPress={chooseThisMac} />
          {desktopServerId && props.rulesPort && (
            <BotComputerRules
              dotId={dot.id}
              port={props.rulesPort(desktopServerId)}
              active={model.active}
            />
          )}
          {desktopServerId && props.autoReviewPort && (
            <BotAutoReview
              serverId={desktopServerId}
              port={props.autoReviewPort(desktopServerId)}
              active={model.active}
            />
          )}
          {staleBinding && (
            <Text accessibilityRole="alert" style={styles.muted}>
              {t(S.staleBinding)}
            </Text>
          )}
          {target && (
            <>
              {!online && (
                <Text style={styles.muted} accessibilityLiveRegion="polite">
                  {t(S.unavailable)}
                </Text>
              )}
              {catalog?.notes.map((note) => (
                <Text key={note} style={styles.muted}>
                  {t(note)}
                </Text>
              ))}
              {saved.missing && (
                <Text accessibilityRole="alert" style={styles.muted}>
                  {t(S.sourceMissing)}
                </Text>
              )}
              <Text style={styles.muted}>
                {t(getIsElectron() ? S.chromiumDesktop : S.chromiumOther)}
              </Text>
              {hostBrowser && <Text style={styles.muted}>{t(S.hostBrowser)}</Text>}
              <ComputerTools
                model={model}
                handlers={handlers}
                terminalHandlers={terminalHandlers}
                sourceName={displays.source.label}
                openLabel={displays.openLabel}
                openDisabled={interaction.openDisabled}
              />
              {props.automation}
              {BOT_SCOPED_HISTORY_AVAILABLE && props.onOpenHistory && (
                <Button variant="ghost" onPress={props.onOpenHistory}>
                  {t(S.history)}
                </Button>
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}

function ComputerTools({
  model,
  handlers,
  terminalHandlers,
  sourceName,
  openLabel,
  openDisabled,
}: {
  model: ReturnType<typeof useComputerSettings>;
  handlers: { refresh(): void; openSource(): void; openFiles(): void; listTerminals(): void };
  terminalHandlers: ReadonlyMap<string, () => void>;
  sourceName: string;
  openLabel: string;
  openDisabled: boolean;
}) {
  const { t, binding, pending, online, selectedWorkspace, terminals, feedback } = model;
  const workspace = selectedWorkspace
    ? `${selectedWorkspace.projectName} · ${selectedWorkspace.name}`
    : t(S.workspaceAuto);
  const toolsDisabled = pending || !online || !binding?.workspaceId;
  const listed = binding && terminals?.key === catalogKey(binding) ? terminals.items : null;
  return (
    <>
      <SettingsCard>
        <SettingsDetailRow
          label={openLabel}
          hint={t(S.browser, { name: sourceName })}
          disabled={openDisabled}
          onPress={handlers.openSource}
          testID="bot-computer-browser"
        />
        <SettingsDetailRow
          label={t(S.openFiles)}
          hint={t(S.workspace, { name: workspace })}
          disabled={toolsDisabled}
          onPress={handlers.openFiles}
          testID="bot-computer-workspace"
        />
        <SettingsDetailRow
          label={t(S.listTerminals)}
          hint={listed && !listed.length ? t(S.noTerminals) : undefined}
          disabled={toolsDisabled}
          onPress={handlers.listTerminals}
        />
        {listed?.map((terminal) => (
          <SettingsDetailRow
            key={terminal.id}
            label={terminal.name}
            disabled={pending || !online}
            onPress={terminalHandlers.get(terminal.id)!}
          />
        ))}
      </SettingsCard>
      {feedback !== null && (
        <>
          <Text accessibilityRole="alert" style={styles.error}>
            {t(feedback.key, { code: feedback.code })}
          </Text>
          <SettingsCard>
            <SettingsDetailRow
              label={t(S.refresh)}
              disabled={pending || !online}
              onPress={handlers.refresh}
            />
          </SettingsCard>
        </>
      )}
    </>
  );
}
