import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type {
  AgentMemoryChange,
  AgentMemoryPending,
  AgentMemoryState,
  AgentMemoryStore,
  AgentMemoryTarget,
} from "@getpaseo/protocol/agent-memory";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";

interface Answer {
  state: AgentMemoryState | null;
  error: string | null;
}

/** The slice of the daemon client this page uses, so it is testable without a socket. */
export interface AgentMemoryClient {
  getAgentMemory(): Promise<Answer>;
  applyAgentMemoryChange(change: AgentMemoryChange): Promise<Answer>;
}

type Apply = (change: AgentMemoryChange) => Promise<boolean>;

/**
 * The memory switches and each Bot's own host memory, shown in the Bots memories page. Owner only
 * and gated once on `server_info.features.agentMemory`; an older host shows nothing.
 */
export function AgentMemoryControls({
  serverId,
  computerName = null,
}: {
  serverId: string;
  computerName?: string | null;
}) {
  const supported = useHostFeature(serverId, "agentMemory");
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId) as AgentMemoryClient | null;
  if (!supported || !isOwner || !client) return null;
  return <Connected key={serverId} client={client} computerName={computerName} />;
}

function Connected({
  client,
  computerName,
}: {
  client: AgentMemoryClient;
  computerName: string | null;
}) {
  const { t } = useTranslation();
  const [memory, setMemory] = useState<AgentMemoryState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);

  const run = useCallback(async (request: () => Promise<Answer>) => {
    const current = ++generation.current;
    setBusy(true);
    let failure: string | null;
    try {
      const answer = await request();
      failure = answer.error;
      if (generation.current === current && answer.state) setMemory(answer.state);
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    if (generation.current === current) {
      setError(failure);
      setBusy(false);
    }
    return failure === null;
  }, []);

  useEffect(() => {
    void run(() => client.getAgentMemory());
    return () => {
      generation.current += 1;
    };
  }, [client, run]);

  const apply = useCallback<Apply>(
    (change) => run(() => client.applyAgentMemoryChange(change)),
    [client, run],
  );

  const settings = memory?.settings;
  const setEnabled = useCallback(
    (on: boolean) => void apply({ kind: "settings", settings: { memoryEnabled: on } }),
    [apply],
  );
  const setProfile = useCallback(
    (on: boolean) => void apply({ kind: "settings", settings: { userProfileEnabled: on } }),
    [apply],
  );
  const setApproval = useCallback(
    (on: boolean) => void apply({ kind: "settings", settings: { writeApproval: on } }),
    [apply],
  );

  const setReview = useCallback(
    (on: boolean) => void apply({ kind: "settings", settings: { reviewEnabled: on } }),
    [apply],
  );
  const setSearch = useCallback(
    (on: boolean) => void apply({ kind: "settings", settings: { sessionSearchEnabled: on } }),
    [apply],
  );

  const sectionTitle = computerName
    ? `${t("agentMemory.title")} · ${t("botsPersonMemory.computer", {
        defaultValue: "On {{name}}",
        name: computerName,
      })}`
    : t("agentMemory.title");

  return (
    <View testID="agent-memory-controls">
      <SettingsSection title={sectionTitle}>
        <View style={settingsStyles.card}>
          <SwitchRow
            title={t("agentMemory.enabled")}
            hint={t("agentMemory.enabledHint")}
            value={settings?.memoryEnabled === true}
            disabled={busy || !settings}
            onChange={setEnabled}
          />
          <SwitchRow
            bordered
            title={t("agentMemory.profile")}
            hint={t("agentMemory.profileHint")}
            value={settings?.userProfileEnabled === true}
            disabled={busy || !settings}
            onChange={setProfile}
          />
          <SwitchRow
            bordered
            title={t("agentMemory.approval")}
            hint={t("agentMemory.approvalHint")}
            value={settings?.writeApproval === true}
            disabled={busy || !settings}
            onChange={setApproval}
          />
          <SwitchRow
            bordered
            title={t("agentMemory.review")}
            hint={t("agentMemory.reviewHint")}
            value={settings?.reviewEnabled === true}
            disabled={busy || !settings}
            onChange={setReview}
          />
          <SwitchRow
            bordered
            title={t("agentMemory.search")}
            hint={t("agentMemory.searchHint")}
            value={settings?.sessionSearchEnabled === true}
            disabled={busy || !settings}
            onChange={setSearch}
          />
          {error || !memory ? (
            <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
              <Text
                style={error ? settingsStyles.rowError : settingsStyles.rowHint}
                accessibilityRole={error ? "alert" : "text"}
              >
                {error ?? t("agentMemory.loading")}
              </Text>
            </View>
          ) : null}
        </View>
      </SettingsSection>
      {memory?.bots.map((bot) => (
        <MemoryOwner
          key={bot.id}
          botId={bot.id}
          botName={bot.name}
          stores={bot.stores}
          pending={bot.pending}
          busy={busy}
          apply={apply}
        />
      ))}
    </View>
  );
}

/** The stored entries of the owner, or of one Bot. */
function MemoryOwner({
  botId,
  botName,
  stores,
  pending,
  busy,
  apply,
}: {
  botId?: string;
  botName?: string;
  stores: AgentMemoryStore[];
  pending: AgentMemoryPending[];
  busy: boolean;
  apply: Apply;
}) {
  const { t } = useTranslation();
  const named = (title: string) => (botName ? `${botName} · ${title}` : title);
  return (
    <>
      {pending.length ? (
        <SettingsSection title={named(t("agentMemory.waiting"))}>
          <View style={settingsStyles.card}>
            {pending.map((row, index) => (
              <PendingRow
                key={row.id}
                botId={botId}
                row={row}
                bordered={index > 0}
                busy={busy}
                apply={apply}
              />
            ))}
          </View>
        </SettingsSection>
      ) : null}
      {stores.map((store) => (
        <StoreSection
          key={store.target}
          botId={botId}
          title={named(
            store.target === "user" ? t("agentMemory.profile") : t("agentMemory.enabled"),
          )}
          store={store}
          busy={busy}
          apply={apply}
        />
      ))}
    </>
  );
}

function SwitchRow({
  title,
  hint,
  value,
  disabled,
  bordered,
  onChange,
}: {
  title: string;
  hint: string;
  value: boolean;
  disabled: boolean;
  bordered?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <View style={[settingsStyles.row, bordered ? settingsStyles.rowBorder : null]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{title}</Text>
        <Text style={settingsStyles.rowHint}>{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={title}
      />
    </View>
  );
}

function PendingRow({
  botId,
  row,
  bordered,
  busy,
  apply,
}: {
  botId?: string;
  row: AgentMemoryPending;
  bordered: boolean;
  busy: boolean;
  apply: Apply;
}) {
  const { t } = useTranslation();
  const approve = useCallback(
    () => void apply({ kind: "decide", botId, pendingId: row.id, approve: true }),
    [apply, botId, row.id],
  );
  const reject = useCallback(
    () => void apply({ kind: "decide", botId, pendingId: row.id, approve: false }),
    [apply, botId, row.id],
  );
  const lines = row.operations.map((operation) =>
    [
      `${t(`agentMemory.change.${operation.action}`)}:`,
      operation.action === "remove" ? operation.oldText : operation.content,
    ].join(" "),
  );
  return (
    <View style={[styles.entry, bordered ? settingsStyles.rowBorder : null]}>
      <Text style={settingsStyles.rowTitle}>
        {row.target === "user" ? t("agentMemory.profile") : t("agentMemory.enabled")}
      </Text>
      <Text style={settingsStyles.rowHint}>{lines.join("\n")}</Text>
      <View style={styles.actions}>
        <Button size="sm" disabled={busy} onPress={approve}>
          {t("agentMemory.approve")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onPress={reject}>
          {t("agentMemory.reject")}
        </Button>
      </View>
    </View>
  );
}

function StoreSection({
  botId,
  title,
  store,
  busy,
  apply,
}: {
  botId?: string;
  title: string;
  store: AgentMemoryStore;
  busy: boolean;
  apply: Apply;
}) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const open = useCallback(() => setAdding(true), []);
  const close = useCallback(() => setAdding(false), []);
  const add = useCallback(
    async (content: string) => {
      const saved = await apply({
        kind: "write",
        botId,
        target: store.target,
        operation: { action: "add", content },
      });
      if (saved) setAdding(false);
    },
    [apply, botId, store.target],
  );
  const addButton = useMemo(
    () => (
      <Button size="sm" variant="ghost" disabled={busy || adding} onPress={open}>
        {t("agentMemory.add")}
      </Button>
    ),
    [adding, busy, open, t],
  );
  return (
    <SettingsSection title={title} trailing={addButton}>
      <View style={settingsStyles.card}>
        {store.entries.map((entry, index) => (
          <EntryRow
            key={entry}
            botId={botId}
            entry={entry}
            target={store.target}
            bordered={index > 0}
            busy={busy}
            apply={apply}
          />
        ))}
        {adding ? <Editor initial="" busy={busy} onSave={add} onCancel={close} /> : null}
        <View style={[settingsStyles.row, store.entries.length ? settingsStyles.rowBorder : null]}>
          <Text style={settingsStyles.rowHint}>
            {store.entries.length
              ? t("agentMemory.usage", { used: store.usedChars, limit: store.limitChars })
              : t("agentMemory.empty")}
          </Text>
        </View>
      </View>
    </SettingsSection>
  );
}

function EntryRow({
  botId,
  entry,
  target,
  bordered,
  busy,
  apply,
}: {
  botId?: string;
  entry: string;
  target: AgentMemoryTarget;
  bordered: boolean;
  busy: boolean;
  apply: Apply;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const open = useCallback(() => setEditing(true), []);
  const close = useCallback(() => setEditing(false), []);
  const save = useCallback(
    async (content: string) => {
      const saved = await apply({
        kind: "write",
        botId,
        target,
        operation: { action: "patch", oldText: entry, content },
      });
      if (saved) setEditing(false);
    },
    [apply, botId, entry, target],
  );
  const remove = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("agentMemory.deleteTitle"),
      message: entry,
      confirmLabel: t("agentMemory.delete"),
      cancelLabel: t("agentMemory.cancel"),
      destructive: true,
    });
    if (confirmed)
      await apply({
        kind: "write",
        botId,
        target,
        operation: { action: "remove", oldText: entry },
      });
  }, [apply, botId, entry, target, t]);
  if (editing) return <Editor initial={entry} busy={busy} onSave={save} onCancel={close} />;
  return (
    <View style={[styles.entry, bordered ? settingsStyles.rowBorder : null]}>
      <Text style={settingsStyles.rowTitle} selectable>
        {entry}
      </Text>
      <View style={styles.actions}>
        <Button size="sm" variant="ghost" disabled={busy} onPress={open}>
          {t("agentMemory.edit")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onPress={remove}>
          {t("agentMemory.delete")}
        </Button>
      </View>
    </View>
  );
}

function Editor({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial: string;
  busy: boolean;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(initial);
  const save = useCallback(() => onSave(text), [onSave, text]);
  return (
    <View style={styles.entry}>
      <Field label={t("agentMemory.entry")}>
        <FormTextInput
          accessibilityLabel={t("agentMemory.entry")}
          initialValue={initial}
          onChangeText={setText}
          multiline
          autoFocus
          style={styles.input}
        />
      </Field>
      <View style={styles.actions}>
        <Button size="sm" disabled={busy || !text.trim()} onPress={save}>
          {t("agentMemory.save")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onPress={onCancel}>
          {t("agentMemory.cancel")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  entry: {
    padding: theme.spacing[4],
    gap: theme.spacing[2],
  },
  actions: {
    flexDirection: "row",
    gap: theme.spacing[2],
  },
  input: {
    minHeight: 80,
  },
}));
