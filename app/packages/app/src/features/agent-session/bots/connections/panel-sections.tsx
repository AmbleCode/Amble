import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotConnectionAction, BotConnectionCatalog } from "@getpaseo/protocol/bot-connections";
import { Button } from "@/components/ui/button";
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
  const { target, state, active, disabled, model, scope, confirm } = view;
  const snapshot = state.snapshot;
  const rebind = useCallback(async () => {
    if (
      !snapshot?.binding ||
      !(await confirm({
        title: t("Use the current reviewed Space grants?"),
        message: t("Space access changed. Rebinding stops current work and pending requests."),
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
      <Text selectable style={styles.muted}>
        {t("Computer")}: {target.serverId} · {t("Workspace")}: {target.workspaceId} ·{" "}
        {t("Conversation")}: {target.agentId}
      </Text>
      <Text style={styles.muted}>
        {t("Credentials stay in Tools settings. Shell and network access aren't restricted.")}
      </Text>
      {active && !snapshot && !state.error && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t("Loading connection policy…")}
        </Text>
      )}
      {snapshot && !snapshot.nativeMcpSuppressed && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t("Unavailable for this provider. These switches don't govern its own tools.")}
        </Text>
      )}
      {snapshot && !snapshot.binding && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t("This chat isn't enrolled. Switches here don't change its own tools.")}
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
            "Only selected servers and tools can run. Shell, network and desktop permissions are separate.",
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
      <View style={styles.row}>
        <Switch
          value={snapshot?.global.enabled ?? false}
          disabled={
            disabled || !snapshot || (!snapshot.nativeMcpSuppressed && !snapshot.global.enabled)
          }
          accessibilityLabel={t("Allow Bots connections on this computer")}
          onValueChange={toggleGlobal}
        />
        <Text style={styles.text}>{t("Allow Bots connections on this computer")}</Text>
      </View>
      <View style={styles.row}>
        <Switch
          value={snapshot?.specialist.enabled ?? false}
          disabled={
            disabled || !snapshot || (!snapshot.nativeMcpSuppressed && !snapshot.specialist.enabled)
          }
          accessibilityLabel={t("Allow connections for this specialist")}
          onValueChange={toggleSpecialist}
        />
        <Text style={styles.text}>{t("Allow connections for this specialist")}</Text>
      </View>
    </>
  );
}

export function ConnectionFeedback({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, active, notice, hasManageTools, retryDecision, refresh, manageTools } = view;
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
            {t("Recover the stored action first.")}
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
      <View style={styles.row}>
        <Button variant="outline" disabled={disabled} onPress={refresh}>
          {state.busy ? t("Working…") : t("Refresh status")}
        </Button>
        {hasManageTools && (
          <Button variant="ghost" disabled={!active} onPress={manageTools}>
            {t("Manage registered tools")}
          </Button>
        )}
      </View>
    </>
  );
}

export function ConnectionRecovery({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, active, disabled, model, scope, confirm, recoverBinding } = view;
  const cleanup = state.recovery?.cleanup;
  const clear = useCallback(async () => {
    if (
      !cleanup ||
      !(await confirm({
        title: t("Clear this revoked conversation’s connection grants?"),
        message: t("Removes revoked settings only. History and MCP protection stay."),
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
      <Text style={styles.muted}>{t("Also restores interrupted cleanups.")}</Text>
      {state.recovery && !cleanup && (
        <Text style={styles.muted}>{t("Nothing revoked to clear.")}</Text>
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
  return (
    <>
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
      {server && (
        <View style={styles.section}>
          <View style={styles.card} testID="bots-connection-server-header">
            <ConnectionBrandTile name={server.name} />
            <View style={styles.cardBody}>
              <Text style={styles.title} numberOfLines={1}>
                {server.name}
              </Text>
              <Text style={styles.muted} numberOfLines={1}>
                {server.transport}
              </Text>
            </View>
          </View>
          {!server.supported ? (
            <Text style={styles.muted}>{t("HTTP tools only. stdio and SSE stay in Tools.")}</Text>
          ) : (
            <>
              <Text style={styles.muted}>
                {server.stale
                  ? t("Load the tool list first.")
                  : t("Loaded. Read-only hints grant nothing.")}
              </Text>
              <Button variant="outline" disabled={disabled || !enabled} onPress={refresh}>
                {t("Discover / refresh tools")}
              </Button>
              <View style={styles.row}>
                <Switch
                  value={catalog?.enabled ?? server.enabled}
                  disabled={disabled || !enabled || !catalog || server.stale}
                  accessibilityLabel={t("Enable server {{name}}", { name: server.name })}
                  onValueChange={toggleServer}
                />
                <Text style={styles.text}>{t("Enable this server")}</Text>
              </View>
              <ConnectionTools view={view} />
              {view.sourcesSupported && server.capabilities && (
                <>
                  <Text style={styles.muted}>
                    {server.capabilities.status === "supported"
                      ? t("HTTP only. No OAuth, templates, subscriptions or device events.")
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
          )}
        </View>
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
          {t("Partial list. Excluded tools can't run.")}
        </Text>
      )}
      {catalog && !catalog.tools.length && (
        <Text style={styles.muted}>{t("No supported tools were discovered.")}</Text>
      )}
      {catalog?.tools.map((tool) => (
        <ConnectionTool key={tool.name} view={view} catalog={catalog} tool={tool} />
      ))}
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
          message: t("Runs with saved inputs. Read-only is not guaranteed."),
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
    <View style={styles.record}>
      <Text style={styles.title}>{tool.title || tool.name}</Text>
      <Text selectable style={styles.muted}>
        {tool.description}
      </Text>
      <Text style={styles.muted}>
        {tool.readOnlyHint
          ? t("Says read-only. Check before allowing.")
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
  return (
    <>
      <Text style={styles.title}>{t("Actions")}</Text>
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
    </>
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
        message: t("Uses the inputs shown. External effects can't be undone."),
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
          {t("It may have run. Check the account. It can't run again.")}
        </Text>
      )}
      {action.status === "running" && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t("Running. Reopening won't start it again.")}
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
            <Text style={styles.muted}>{t("Response shortened. Check the source.")}</Text>
          )}
          {action.result.incomplete && (
            <Text accessibilityRole="alert" style={styles.muted}>
              {t("Incomplete response")}
            </Text>
          )}
        </>
      )}
    </>
  );
}

export function ConnectionRecords({ view }: SectionProps) {
  const { t } = useTranslation();
  const { state, disabled, model, scope, confirm, setNotice } = view;
  const snapshot = state.snapshot;
  const clear = useCallback(async () => {
    if (
      !(await confirm({
        title: t("Clear reviewed action records?"),
        message: t("Clears ended records. Unknown ones may have run. None can replay."),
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
      setNotice(t("Resolve open actions first."));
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
          "Stops this chat's connection work. Native MCP stays off. Other chats keep theirs.",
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
      <Text style={styles.muted}>{t("Never restores native MCP access.")}</Text>
      {snapshot?.binding && (
        <Button variant="outline" disabled={disabled} onPress={remove}>
          {t("Remove conversation grants")}
        </Button>
      )}
    </>
  );
}
