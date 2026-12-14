import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotConnectionAction, BotConnectionCatalog } from "@getpaseo/protocol/bot-connections";
import { Button } from "@/components/ui/button";
import { SettingsCard, SettingsRow, SettingsSection, SettingsSwitch } from "@/components/settings";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import type { ConnectionPresentation } from "./panel-state";
import { ConnectionBrandTile } from "./brand-tile";
import { ToolStanding } from "./standing-section";
import { styles } from "./styles";

interface SectionProps {
  view: ConnectionPresentation;
}

export function ConnectionStatus({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, active, disabled, model, scope, confirm } = view;
  const snapshot = state.snapshot;
  const rebind = useCallback(async () => {
    if (
      !snapshot?.binding ||
      !(await confirm({
        title: t("Use the current reviewed Space grants?"),
        message: t(
          "The conversation’s Space access changed. Rebinding stops current connection work and invalidates earlier pending requests. Existing host grants remain authoritative.",
        ),
        confirmLabel: t("Use current grants"),
      }))
    )
      return;
    await model.execute({
      action: "rebind_agent",
      target: scope,
      expectedRevision: snapshot.binding.revision,
    });
  }, [snapshot, confirm, model, scope, t]);
  return (
    <>
      {active && !snapshot && !state.error && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t("Loading connection policy…")}
        </Text>
      )}
      {snapshot && !snapshot.nativeMcpSuppressed && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "Managed connections are unavailable for this provider or native session. It has no enforced Bots MCP boundary. Ordinary Bots chat remains available; existing native tools are not governed by these switches.",
          )}
        </Text>
      )}
      {snapshot && !snapshot.binding && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "This conversation is not enrolled for managed connections. Enabling a preference does not enroll it or change its native tools.",
          )}
        </Text>
      )}
      {snapshot?.binding &&
        snapshot.binding.pageBindingRevision !== snapshot.currentPageBindingRevision && (
          <Button variant="outline" disabled={disabled} onPress={rebind}>
            {t("Use current Space grants")}
          </Button>
        )}
    </>
  );
}

export function ConnectionPolicies({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, model, scope, confirm, isActive, disabled } = view;
  const snapshot = state.snapshot;
  const togglePolicy = useCallback(
    async (global: boolean, value: boolean) => {
      if (!snapshot || !isActive()) return;
      if (
        value &&
        !(await confirm({
          title: t("Allow Bots connections?"),
          message: t(
            "This permits reviewed Bots tools on this computer for managed conversations. Only selected registered servers and enabled tools can run. Provider shell, network and desktop permissions remain separate.",
          ),
          confirmLabel: t("Allow connections"),
        }))
      )
        return;
      await model.execute({
        action: global ? "set_global" : "set_specialist",
        target: scope,
        expectedRevision: global ? snapshot.global.revision : snapshot.specialist.revision,
        enabled: value,
      });
    },
    [snapshot, isActive, confirm, model, scope, t],
  );
  const toggleGlobal = useCallback(
    (value: boolean) => {
      void togglePolicy(true, value);
    },
    [togglePolicy],
  );
  const toggleSpecialist = useCallback(
    (value: boolean) => {
      void togglePolicy(false, value);
    },
    [togglePolicy],
  );
  return (
    <>
      <SettingsSwitch
        label={t("Allow Bots connections on this computer")}
        value={snapshot?.global.enabled ?? null}
        disabled={
          disabled || !snapshot || (!snapshot.nativeMcpSuppressed && !snapshot.global.enabled)
        }
        onValueChange={toggleGlobal}
      />
      <SettingsSwitch
        label={t("Allow connections for this specialist")}
        value={snapshot?.specialist.enabled ?? null}
        disabled={
          disabled || !snapshot || (!snapshot.nativeMcpSuppressed && !snapshot.specialist.enabled)
        }
        onValueChange={toggleSpecialist}
      />
    </>
  );
}

export function ConnectionPolicySection({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, target, active, refresh } = view;
  const snapshot = state.snapshot;
  const [chosen, setChosen] = useState<boolean | null>(null);
  const needsPerson = snapshot
    ? !snapshot.global.enabled || !snapshot.specialist.enabled
    : !!state.error;
  return (
    <SettingsDisclosureRow
      title={t("Connection policy")}
      open={chosen ?? needsPerson}
      onOpenChange={setChosen}
      testID="bot-connection-policy"
    >
      <View style={styles.section}>
        <ConnectionPolicies view={view} />
        <View style={styles.row}>
          <Button variant="outline" disabled={!active || state.busy} onPress={refresh}>
            {state.busy ? t("Working…") : t("Refresh status")}
          </Button>
        </View>
        <ConnectionRecovery view={view} />
        <Text style={styles.muted}>
          {t(
            "Credentials stay in this computer’s Connections settings. These controls govern Bots-mediated MCP calls; they do not restrict arbitrary provider shell or network access.",
          )}
        </Text>
        <Text selectable style={styles.muted}>
          {t("Computer")}: {target.serverId} · {t("Workspace")}: {target.workspaceId} ·{" "}
          {t("Conversation")}: {target.agentId}
        </Text>
      </View>
    </SettingsDisclosureRow>
  );
}

export function ConnectionFeedback({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, active, notice, retryDecision, refresh } = view;
  const disabled = !active || state.busy;
  return (
    <>
      {!!state.error && (
        <View style={styles.section}>
          <Text accessibilityRole="alert" style={styles.error}>
            {t("Could not complete the action.")} {state.error}
          </Text>
          {state.pending ? (
            <Button variant="outline" disabled={disabled} onPress={retryDecision}>
              {t("Recover exact action")}
            </Button>
          ) : (
            <Button variant="outline" disabled={disabled} onPress={refresh}>
              {t("Retry")}
            </Button>
          )}
        </View>
      )}
      {state.pending && !state.error && (
        <View style={styles.section}>
          <Text accessibilityRole="alert" style={styles.muted}>
            {t("Recover the exact stored action before making another decision.")}
          </Text>
          <Button variant="outline" disabled={disabled} onPress={retryDecision}>
            {t("Recover exact action")}
          </Button>
        </View>
      )}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {notice}
        </Text>
      )}
    </>
  );
}

function ConnectionRecovery({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, active, disabled, model, scope, confirm, recoverBinding } = view;
  const cleanup = state.recovery?.cleanup;
  const clear = useCallback(async () => {
    if (
      !cleanup ||
      !(await confirm({
        title: t("Clear this revoked conversation’s connection grants?"),
        message: t(
          "This removes only the reviewed revoked binding and unused tool settings. The computer rechecks that it has not been regranted or replaced. Saved native MCP protection and action history remain.",
        ),
        confirmLabel: t("Clear revoked grants"),
        destructive: true,
      }))
    )
      return;
    await model.execute({
      action: "cleanup_binding",
      target: scope,
      expectedRevision: cleanup.bindingRevision,
      expectedPageBindingRevision: cleanup.pageBindingRevision,
    });
  }, [cleanup, confirm, model, scope, t]);
  return (
    <View style={styles.section}>
      <Button variant="outline" disabled={!active || state.busy} onPress={recoverBinding}>
        {t("Review revoked connection grants")}
      </Button>
      <Text style={styles.muted}>
        {t("Review also restores saved connection settings after an interrupted cleanup.")}
      </Text>
      {state.recovery && !cleanup && (
        <Text style={styles.muted}>
          {t(
            "No revoked connection grants are available to clear. Active grants remain in their current review.",
          )}
        </Text>
      )}
      {cleanup && (
        <>
          <Text selectable style={styles.muted}>
            {t("Revoked binding revision")}: {cleanup.bindingRevision} · {t("Page grant revision")}:{" "}
            {cleanup.pageBindingRevision}
          </Text>
          <Button variant="outline" disabled={disabled} onPress={clear}>
            {t("Clear revoked connection grants")}
          </Button>
        </>
      )}
    </View>
  );
}

export function ConnectionServer({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, disabled, enabled, model, scope, selectServer } = view;
  const server = state.snapshot?.servers.find((row) => row.name === state.serverName);
  const catalog = state.catalog;
  const selectedDisplay = useMemo(
    () => ({ label: state.serverName || t("Choose a server") }),
    [state.serverName, t],
  );
  const options = useMemo(
    () =>
      (state.snapshot?.servers ?? []).map((row) => ({
        id: row.name,
        value: row.name,
        label: `${row.name}${row.supported ? "" : ` · ${t("Use existing Tools owner")} (${row.transport})`}`,
      })),
    [state.snapshot, t],
  );
  const serverMark = useMemo(
    () => (server ? <ConnectionBrandTile name={server.name} compact /> : undefined),
    [server],
  );
  const refresh = useCallback(() => {
    if (server)
      void model.execute({
        action: "refresh_catalog",
        target: scope,
        serverName: server.name,
        expectedRevision: server.catalogRevision,
      });
  }, [server, model, scope]);
  const toggleServer = useCallback(
    (value: boolean) => {
      if (server)
        void model.execute({
          action: "set_server",
          target: scope,
          serverName: server.name,
          expectedRevision: catalog?.revision ?? server.catalogRevision,
          enabled: value,
        });
    },
    [server, catalog, model, scope],
  );
  const supported = !!server?.supported;
  return (
    <SettingsSection title={t("botsActions.apps")} flush>
      <SettingsCard>
        <View style={styles.cardRow}>
          <SelectField
            label={t("Registered server")}
            value={state.serverName}
            selectedDisplay={selectedDisplay}
            placeholder={t("Choose a server")}
            emptyText={t("No registered servers")}
            disabled={disabled}
            options={options}
            triggerLeading={serverMark}
            onChange={selectServer}
          />
        </View>
        {server ? <ServerIdentity server={server} /> : null}
        {server && supported ? (
          <SettingsRow label={t("Enable this server")}>
            <Switch
              value={catalog?.enabled ?? server.enabled}
              disabled={disabled || !enabled || !catalog || server.stale}
              accessibilityLabel={t("Enable server {{name}}", { name: server.name })}
              onValueChange={toggleServer}
            />
          </SettingsRow>
        ) : null}
        {server && supported ? (
          <View style={[styles.cardRow, styles.row]}>
            <Button variant="outline" disabled={disabled || !enabled} onPress={refresh}>
              {t("Discover / refresh tools")}
            </Button>
          </View>
        ) : null}
      </SettingsCard>
      {view.hasManageTools ? (
        <View style={styles.row}>
          <Button size="sm" variant="outline" disabled={!view.active} onPress={view.manageTools}>
            {t("botsActions.setUpInTools")}
          </Button>
        </View>
      ) : null}
      {server && supported ? <ServerTools view={view} server={server} /> : null}
    </SettingsSection>
  );
}

type ConnectionServerRow = NonNullable<
  ConnectionPresentation["state"]["snapshot"]
>["servers"][number];

function ServerIdentity({ server }: { server: ConnectionServerRow }) {
  const { t } = useTranslation();
  let detail = t("Catalog loaded. Server read-only hints do not grant authority.");
  if (server.stale) detail = t("Discover the current catalog before enabling tools.");
  if (!server.supported)
    detail = t(
      "Bots mediates registered HTTP tools. Native stdio and SSE remain in their existing Tools owner; this panel does not execute them.",
    );
  return (
    <View style={styles.brandRow} testID="bots-connection-server-header">
      <ConnectionBrandTile name={server.name} />
      <View style={styles.cardBody}>
        <Text style={styles.title} numberOfLines={1}>
          {server.name}
        </Text>
        <Text style={styles.muted}>{detail}</Text>
      </View>
    </View>
  );
}

/** The discovered tools and resources of the selected HTTP server. */
function ServerTools({ view, server }: SectionProps & { server: ConnectionServerRow }) {
  const { t } = useTranslation();
  const catalog = view.state.catalog;
  return (
    <>
      <ConnectionTools view={view} />
      {view.sourcesSupported && server.capabilities && (
        <>
          <Text style={styles.muted}>
            {server.capabilities.status === "supported"
              ? t(
                  "Exact HTTP tools and resources are supported with registered authentication. OAuth, resource templates, subscriptions and device events are unavailable.",
                )
              : t("This transport or authentication is unqualified for Bots sources")}
          </Text>
          {server.capabilities.resources &&
            catalog?.resources?.map((resource) => (
              <ConnectionResource
                key={resource.uri}
                view={view}
                catalog={catalog}
                resource={resource}
              />
            ))}
        </>
      )}
    </>
  );
}

function ConnectionResource({
  view,
  catalog,
  resource,
}: SectionProps & {
  catalog: BotConnectionCatalog;
  resource: NonNullable<BotConnectionCatalog["resources"]>[number];
}) {
  const { t } = useTranslation();
  const { model, scope, confirm, disabled, enabled } = view;
  const toggle = useCallback(
    async (value: boolean) => {
      if (
        value &&
        !(await confirm({
          title: t("Enable this exact resource?"),
          message: resource.uri,
          confirmLabel: t("Enable resource"),
        }))
      )
        return;
      await model.execute({
        action: "set_resource",
        target: scope,
        serverName: catalog.serverName,
        uri: resource.uri,
        expectedRevision: catalog.revision,
        enabled: value,
      });
    },
    [confirm, model, scope, catalog.serverName, catalog.revision, resource.uri, t],
  );
  return (
    <View style={styles.record}>
      <Text style={styles.title}>{resource.name || t("Resource")}</Text>
      <Text selectable style={styles.muted}>
        {resource.uri}
      </Text>
      <View style={styles.row}>
        <Switch
          value={resource.enabled}
          disabled={disabled || !enabled || !catalog.enabled || catalog.partial}
          accessibilityLabel={t("Enable resource {{name}}", {
            name: resource.name || resource.uri,
          })}
          onValueChange={toggle}
        />
        <Text style={styles.text}>{t("Enabled for exact resource reads")}</Text>
      </View>
    </View>
  );
}

function ConnectionTools({ view }: SectionProps) {
  const { t } = useTranslation();
  const catalog = view.state.catalog;
  return (
    <>
      {catalog?.partial && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "Catalog is partial. Unsupported, oversized or unsafe schemas were excluded; excluded tools cannot run.",
          )}
        </Text>
      )}
      {catalog && !catalog.tools.length && (
        <Text style={styles.muted}>{t("No supported tools were discovered.")}</Text>
      )}
      {catalog?.tools.length ? (
        <SettingsCard>
          {catalog.tools.map((tool) => (
            <ConnectionTool key={tool.name} view={view} catalog={catalog} tool={tool} />
          ))}
        </SettingsCard>
      ) : null}
    </>
  );
}

function ConnectionTool({
  view,
  catalog,
  tool,
}: SectionProps & {
  catalog: BotConnectionCatalog;
  tool: BotConnectionCatalog["tools"][number];
}) {
  const { t } = useTranslation();
  const { model, scope, confirm, disabled, enabled } = view;
  const toggleEnabled = useCallback(
    (value: boolean) => {
      void model.execute({
        action: "set_tool",
        target: scope,
        serverName: catalog.serverName,
        toolName: tool.name,
        expectedRevision: catalog.revision,
        enabled: value,
        requiresApproval: tool.requiresApproval,
      });
    },
    [model, scope, catalog.serverName, catalog.revision, tool.name, tool.requiresApproval],
  );
  const toggleApproval = useCallback(
    async (value: boolean) => {
      if (
        !value &&
        !(await confirm({
          title: t("Allow this tool without asking?"),
          message: t(
            "This tool will run from saved arguments when the specialist requests it. A read-only hint is not a guarantee.",
          ),
          confirmLabel: t("Allow without asking"),
        }))
      )
        return;
      await model.execute({
        action: "set_tool",
        target: scope,
        serverName: catalog.serverName,
        toolName: tool.name,
        expectedRevision: catalog.revision,
        enabled: tool.enabled,
        requiresApproval: value,
      });
    },
    [confirm, model, scope, catalog.serverName, catalog.revision, tool.name, tool.enabled, t],
  );
  return (
    <View style={styles.cardRow}>
      <Text style={styles.title}>{tool.title || tool.name}</Text>
      <Text selectable style={styles.muted}>
        {tool.description}
      </Text>
      <Text style={styles.muted}>
        {tool.readOnlyHint
          ? t("Server hints read-only; inspect the action before granting access.")
          : t("Server does not claim this tool is read-only.")}
      </Text>
      <View style={styles.row}>
        <Switch
          value={tool.enabled}
          disabled={disabled || !enabled || !catalog.enabled}
          accessibilityLabel={t("Enable tool {{name}}", { name: tool.name })}
          onValueChange={toggleEnabled}
        />
        <Text style={styles.text}>{t("Enabled")}</Text>
        <Switch
          value={tool.requiresApproval}
          disabled={disabled || !enabled || !catalog.enabled || !tool.enabled}
          accessibilityLabel={t("Ask first for {{name}}", { name: tool.name })}
          onValueChange={toggleApproval}
        />
        <Text style={styles.text}>{t("Ask first")}</Text>
      </View>
      <ToolStanding view={view} serverName={catalog.serverName} toolName={tool.name} />
    </View>
  );
}

export function ConnectionHistory({ view }: SectionProps) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const unresolved = view.state.history.some((row) =>
    ["pending", "ready", "running", "unknown"].includes(row.status),
  );
  return (
    <SettingsDisclosureRow
      title={t("Actions")}
      open={chosen ?? unresolved}
      onOpenChange={setChosen}
      testID="bot-connection-actions"
    >
      <View style={styles.section}>
        <Button
          size="sm"
          variant="ghost"
          disabled={!view.active || view.state.busy}
          onPress={view.recoverHistory}
        >
          {t("Review retained action history")}
        </Button>
        {!view.state.history.length && (
          <Text style={styles.muted}>{t("No retained actions for this conversation.")}</Text>
        )}
        {view.state.history.map((row) => (
          <ConnectionHistoryRow
            key={row.id}
            row={row}
            disabled={view.disabled}
            onSelect={view.selectAction}
          />
        ))}
        <ConnectionRecords view={view} />
      </View>
    </SettingsDisclosureRow>
  );
}
function ConnectionHistoryRow({
  row,
  disabled,
  onSelect,
}: {
  row: ConnectionPresentation["state"]["history"][number];
  disabled: boolean;
  onSelect(id: string): void;
}) {
  const select = useCallback(() => onSelect(row.id), [onSelect, row.id]);
  return (
    <Button
      variant="outline"
      disabled={disabled}
      onPress={select}
    >{`${row.serverName} · ${row.toolName} · ${row.status}`}</Button>
  );
}

export function ConnectionAction({ view }: SectionProps) {
  const action = view.state.action;
  return action ? <ConnectionActionReview view={view} action={action} /> : null;
}

function ConnectionActionReview({ view, action }: SectionProps & { action: BotConnectionAction }) {
  const { t } = useTranslation();
  const {
    active,
    showSchema,
    toggleSchema,
    disabled,
    enabled,
    model,
    scope,
    confirm,
    hasContinueConversation,
    continueConversation,
  } = view;
  const approve = useCallback(async () => {
    if (
      !(await confirm({
        title: t("Run this stored action?"),
        message: t(
          "Only the displayed stored arguments and reviewed schema will be used. Completed external effects cannot be undone.",
        ),
        confirmLabel: t("Approve and run"),
      }))
    )
      return;
    await model.execute({
      action: "decide_action",
      target: scope,
      actionId: action.id,
      expectedDigest: action.digest,
      decision: "approve",
    });
  }, [confirm, model, scope, action.id, action.digest, t]);
  const decline = useCallback(() => {
    void model.execute({
      action: "decide_action",
      target: scope,
      actionId: action.id,
      expectedDigest: action.digest,
      decision: "decline",
    });
  }, [model, scope, action.id, action.digest]);
  const continueChat = useCallback(
    () => continueConversation(action),
    [continueConversation, action],
  );
  return (
    <View style={styles.record}>
      <Text style={styles.title}>
        {action.serverName} · {action.toolName} · {action.status}
      </Text>
      <Text selectable style={styles.muted}>
        {t("Requested by")}: {action.requestedBy} · {t("Expires")}:{" "}
        {new Date(action.expiresAt).toLocaleString()}
      </Text>
      <Text selectable style={styles.muted}>
        {t("Binding revision")}: {action.bindingRevision} · {t("Page grant revision")}:{" "}
        {action.pageBindingRevision}
      </Text>
      <Text selectable style={styles.muted}>
        {t("Config revision")}: {action.configRevision}
      </Text>
      <Text selectable style={styles.muted}>
        {t("Action digest")}: {action.digest}
      </Text>
      <Text style={styles.title}>{t("Exact stored arguments")}</Text>
      {action.resourceUri && (
        <Text selectable style={styles.text}>
          {t("Exact resource URI")}: {action.resourceUri}
        </Text>
      )}
      <Text selectable style={styles.text}>
        {JSON.stringify(action.arguments, null, 2)}
      </Text>
      <Button size="sm" variant="ghost" disabled={!active} onPress={toggleSchema}>
        {showSchema ? t("Hide reviewed schema") : t("Show reviewed schema")}
      </Button>
      {showSchema && (
        <Text selectable style={styles.muted}>
          {action.inputSchema}
        </Text>
      )}
      <ConnectionActionResult action={action} />
      {["pending", "ready"].includes(action.status) && (
        <View style={styles.row}>
          <Button disabled={disabled || !enabled || !!action.code} onPress={approve}>
            {t("Approve & run")}
          </Button>
          <Button variant="outline" size="sm" disabled={disabled} onPress={decline}>
            {t("botsActions.decline")}
          </Button>
        </View>
      )}
      {hasContinueConversation && ["result", "declined"].includes(action.status) && (
        <Button variant="outline" disabled={disabled || !!action.code} onPress={continueChat}>
          {t("Continue conversation")}
        </Button>
      )}
    </View>
  );
}

function ConnectionActionResult({ action }: { action: BotConnectionAction }) {
  const { t } = useTranslation();
  return (
    <>
      {!!action.code && (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.code}
        </Text>
      )}
      {action.status === "unknown" && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "The service may already have completed this action. Inspect its real account before deciding what to do next. This action cannot run again.",
          )}
        </Text>
      )}
      {action.status === "running" && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t(
            "The stored action is running. Reopening recovers its status; it does not start another request.",
          )}
        </Text>
      )}
      {action.result && (
        <>
          <Text style={styles.title}>
            {action.result.isError ? t("Service error") : t("Service response")}
          </Text>
          <Text selectable style={styles.text}>
            {action.result.text}
          </Text>
          {action.result.truncated && (
            <Text style={styles.muted}>
              {t(
                "The response was shortened. Inspect the original source before relying on full coverage.",
              )}
            </Text>
          )}
          {action.result.incomplete && (
            <Text accessibilityRole="alert" style={styles.muted}>
              {t("This response is incomplete and cannot establish full source coverage")}
            </Text>
          )}
        </>
      )}
    </>
  );
}

function ConnectionRecords({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, disabled, model, scope, confirm, setNotice } = view;
  const snapshot = state.snapshot;
  const clear = useCallback(async () => {
    if (
      !(await confirm({
        title: t("Clear reviewed action records?"),
        message: t(
          "This clears finished, declined, expired and unknown records for this conversation. Unknown actions may have completed externally. Cleared IDs remain permanently blocked from replay.",
        ),
        confirmLabel: t("Clear records"),
        destructive: true,
      }))
    )
      return;
    const closed = state.history.filter(
      (row) => !["pending", "ready", "running"].includes(row.status),
    );
    // Retire only through the first unresolved record; users decline/expire earlier work explicitly.
    const firstOpen = Math.min(
      ...state.history
        .filter((row) => ["pending", "ready", "running"].includes(row.status))
        .map((row) => row.sequence),
      Number.MAX_SAFE_INTEGER,
    );
    const throughSequence = Math.max(
      0,
      ...closed.filter((row) => row.sequence < firstOpen).map((row) => row.sequence),
    );
    if (!throughSequence) {
      setNotice(t("Decline or wait for earlier unresolved actions before clearing these records."));
      return;
    }
    await model.execute({ action: "retire_actions", target: scope, throughSequence });
  }, [confirm, model, scope, state.history, setNotice, t]);
  const remove = useCallback(async () => {
    if (
      !snapshot?.binding ||
      !(await confirm({
        title: t("Remove this conversation’s Bots connection grants?"),
        message: t(
          "This stops current mediated work and removes its active connection binding. Saved managed-launch protection remains; native external MCP is not restored. Other conversations retain their own grants.",
        ),
        confirmLabel: t("Remove grants"),
        destructive: true,
      }))
    )
      return;
    await model.execute({
      action: "remove_binding",
      target: scope,
      expectedRevision: snapshot.binding.revision,
    });
  }, [snapshot, confirm, model, scope, t]);
  return (
    <>
      <Button
        variant="outline"
        disabled={
          disabled ||
          !state.history.some((row) => !["pending", "ready", "running"].includes(row.status))
        }
        onPress={clear}
      >
        {t("Clear reviewed records")}
      </Button>
      <Text style={styles.muted}>
        {t(
          "Clearing records never removes managed-launch reservations or restores native MCP access.",
        )}
      </Text>
      {snapshot?.binding && (
        <Button variant="outline" disabled={disabled} onPress={remove}>
          {t("Remove conversation grants")}
        </Button>
      )}
    </>
  );
}
