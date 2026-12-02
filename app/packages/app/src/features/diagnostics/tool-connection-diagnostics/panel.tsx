import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SelectField, type SelectFieldDisplay } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { NativeConnectionPanel } from "./native-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import {
  openToolDiagnostics,
  type ToolDiagnosticsClient,
  type ToolDiagnosticsSelection,
} from "./model";
import type {
  ToolDiagnosticReview,
  ToolDiagnosticReport,
  ToolDiagnosticSchemaDocument,
} from "@getpaseo/protocol/tool-connection-diagnostics";

// Web uses the shared anchored presenter at every width. Native pickers retain
// the standard compact sheet; the installed web sheet scroll owner requires an
// unsupported findNodeHandle API.
const pickerPresentation = isWeb ? "popover" : "sheet";

export function ToolDiagnosticsPanel({
  client,
  servers,
  agents = [],
  computerName,
  initialSelection,
  onSelectionChange,
}: {
  client: ToolDiagnosticsClient;
  servers: Array<Pick<McpServerSummary, "name" | "transport" | "host">>;
  agents?: Array<{ id: string; title: string }>;
  computerName: string;
  initialSelection?: ToolDiagnosticsSelection;
  onSelectionChange?(selection: ToolDiagnosticsSelection): void;
}) {
  const [model] = useState(() => openToolDiagnostics(client, initialSelection));
  useEffect(() => () => model.close(), [model]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const review = useCallback(() => {
    void model.review();
  }, [model]);
  const probe = useCallback(() => {
    void model.probe();
  }, [model]);
  const selectServer = useCallback(
    (name: string) => {
      model.select(name);
      const { selected, agentId, agentTitle } = model.getState();
      onSelectionChange?.({ selected, agentId, agentTitle });
    },
    [model, onSelectionChange],
  );
  const selectAgent = useCallback(
    (id: string, display: SelectFieldDisplay) => {
      model.selectAgent(id || undefined, display.label);
      const { selected, agentId, agentTitle } = model.getState();
      onSelectionChange?.({ selected, agentId, agentTitle });
    },
    [model, onSelectionChange],
  );
  const readSchema = useCallback((name: string) => void model.readSchema(name), [model]);
  const serverOptions = useMemo(
    () =>
      servers.map((server) => ({
        id: server.name,
        value: server.name,
        label: server.name,
        description:
          server.transport === "http"
            ? (server.host ?? "HTTP")
            : `${server.transport === "stdio" ? "Local command" : "SSE"} · Can't be tested here`,
      })),
    [servers],
  );
  const agentOptions = useMemo(
    () => [
      { id: "", value: "", label: "None" },
      ...agents.map((agent) => ({ id: agent.id, value: agent.id, label: agent.title })),
    ],
    [agents],
  );
  const serverDisplay = useMemo(
    () => (state.selected ? { label: state.selected } : null),
    [state.selected],
  );
  const agentDisplay = useMemo(() => ({ label: state.agentTitle ?? "None" }), [state.agentTitle]);
  if (servers.length === 0) return <Text style={styles.detail}>No saved servers yet</Text>;
  return (
    <View style={styles.section}>
      <SelectField
        label="Server"
        value={state.selected}
        selectedDisplay={serverDisplay}
        options={serverOptions}
        onChange={selectServer}
        placeholder="Choose a saved server"
        emptyText="No matching servers"
        searchable={servers.length > 8}
        compactMode={pickerPresentation}
        size={size}
      />
      {state.selected ? (
        <SelectField
          label="Compare with conversation"
          value={state.agentId ?? ""}
          selectedDisplay={agentDisplay}
          options={agentOptions}
          onChange={selectAgent}
          placeholder="None"
          emptyText="No matching conversations"
          searchPlaceholder="Search conversations"
          searchable
          searchInTrigger
          compactMode={pickerPresentation}
          disabled={agents.length === 0 && !state.agentId}
          hint={
            agents.length === 0
              ? `No conversations loaded on ${computerName}`
              : "Optional. Compare the settings this conversation launched with"
          }
          size={size}
        />
      ) : (
        <Text style={styles.detail}>Choose a server to review</Text>
      )}
      {state.review ? (
        <ConnectionReview review={state.review} agentTitle={state.agentTitle} />
      ) : null}
      <View style={styles.actions}>
        <Button
          size={size}
          variant={state.review ? "outline" : "default"}
          onPress={review}
          disabled={!state.selected || state.pending}
        >
          {state.review ? "Review again" : "Review connection test"}
        </Button>
        {state.review ? (
          <Button
            size={size}
            variant="default"
            onPress={probe}
            disabled={state.pending || state.review.transport !== "http"}
          >
            Test connection
          </Button>
        ) : null}
      </View>
      {state.pending ? (
        <Text accessibilityLiveRegion="polite" style={styles.detail}>
          Checking selected server…
        </Text>
      ) : null}
      {state.error ? (
        <Text accessibilityRole="alert" style={styles.text}>
          {state.error}. Review the saved server and try again.
        </Text>
      ) : null}
      {state.report ? <ConnectionReport report={state.report} /> : null}
      {state.selected && state.agentId ? (
        <NativeConnectionPanel
          key={`${state.selected}:${state.agentId}`}
          client={client}
          serverName={state.selected}
          agentId={state.agentId}
        />
      ) : null}
      {state.report ? (
        <ToolSchema
          report={state.report}
          schema={state.schema}
          readSchema={readSchema}
          pending={state.pending}
          size={size}
        />
      ) : null}
    </View>
  );
}

function ToolSchema({
  report,
  schema,
  readSchema,
  pending,
  size,
}: {
  report: ToolDiagnosticReport;
  schema: ToolDiagnosticSchemaDocument | null;
  readSchema(name: string): void;
  pending: boolean;
  size: "sm" | "md";
}) {
  const options = useMemo(
    () => report.tools.map((tool) => ({ id: tool.name, value: tool.name, label: tool.name })),
    [report.tools],
  );
  const display = useMemo(() => (schema ? { label: schema.toolName } : null), [schema]);
  if (options.length === 0) return null;
  return (
    <View style={styles.section}>
      <SelectField
        label="Tool schema"
        options={options}
        value={schema?.toolName ?? null}
        selectedDisplay={display}
        onChange={readSchema}
        placeholder="Choose a tool to inspect"
        emptyText="No matching tools"
        searchPlaceholder="Search tools"
        searchable
        compactMode={pickerPresentation}
        disabled={pending}
        size={size}
      />
      {schema ? (
        <>
          <Text style={styles.detail}>
            Selected schema · {schema.toolName} · {schema.provenance}. Not added to agent context.
          </Text>
          <Text selectable style={styles.code}>
            {schema.schemaJson}
          </Text>
        </>
      ) : null}
    </View>
  );
}
const launchCopy: Record<NonNullable<ToolDiagnosticReview["launch"]>["status"], string> = {
  matches:
    "Launch configuration matches this saved server. Native connection/authentication still requires provider evidence.",
  different:
    "Launch configuration differs (including credentials or overrides). Start a new conversation to apply the saved configuration; existing work keeps its launch setup.",
  missing:
    "This server was absent at launch. Start a new conversation to apply it; existing work keeps its launch setup.",
  unsupported: "This provider reports no MCP support.",
  unknown:
    "Launch configuration not captured for this runtime. No restart or connection claim can be inferred.",
  unavailable: "This conversation has no active runtime. Inspection does not start one.",
};
const launchLabels = {
  matches: "Matches",
  different: "Differs",
  missing: "Not at launch",
  unsupported: "No MCP support",
  unknown: "Not captured",
  unavailable: "Not running",
} as const;
function ConnectionReview({
  review,
  agentTitle,
}: {
  review: ToolDiagnosticReview;
  agentTitle?: string;
}) {
  return (
    <View style={styles.result}>
      <Text style={styles.text}>
        Review · {review.serverName} · {review.transport}
      </Text>
      <Text style={styles.detail}>Saved host registry revision: {review.revision}</Text>
      <Text style={styles.detail}>
        Explicit test sends initialize and tools/list to this saved server using host-held headers.
        No tool is called, no login is started, and schemas are returned to this view only when
        selected.
      </Text>
      {review.transport !== "http" ? (
        <Text style={styles.detail}>
          TOOL_DIAGNOSTICS_UNSUPPORTED: only JSON Streamable HTTP is qualified. This does not
          describe native provider transport support.
        </Text>
      ) : null}
      {review.launch ? (
        <>
          <View style={styles.comparison}>
            <Text style={styles.conversationTitle}>{agentTitle ?? "Selected conversation"}</Text>
            <StatusBadge label={launchLabels[review.launch.status]} />
          </View>
          <Text style={styles.detail}>
            Selected provider: {review.launch.provider}. {launchCopy[review.launch.status]}
          </Text>
          <Text style={styles.detail}>
            Native lazy discovery is not reported. This browser requests selected schemas on demand
            and never changes the provider&apos;s tool-selection runtime.
          </Text>
        </>
      ) : null}
    </View>
  );
}
function ConnectionReport({ report }: { report: ToolDiagnosticReport }) {
  return (
    <View style={styles.result}>
      <Text style={styles.text}>
        Last SDK probe: {report.status}
        {report.code ? ` · ${report.code}` : ""}
      </Text>
      <Text style={styles.detail}>
        Observed: {report.observedAt} · {report.provenance}
      </Text>
      <Text style={styles.detail}>
        This point-in-time SDK result does not establish a currently connected or authenticated
        native provider. Run another test after changes.
      </Text>
      <Text style={styles.detail}>
        {report.toolCount} discovered tool names ·{" "}
        {report.partial
          ? "Partial discovery; more tools may exist. No complete count claimed."
          : "Complete bounded list for this probe."}{" "}
        Schemas stay out of agent context.
      </Text>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[4], minWidth: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  result: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    minWidth: 0,
  },
  comparison: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  conversationTitle: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  code: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
}));
