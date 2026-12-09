import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AppState, Text, View } from "react-native";
import { BookOpen, Link, Monitor, Search, RefreshCw } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { LocalModelEntry, LocalModelProvider } from "@getpaseo/protocol/local-model-catalog";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE } from "@/styles/theme";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { useFormPreferences } from "@/hooks/use-form-preferences";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { ProviderSetupSheet } from "@/features/providers/provider-setup";
import { ModelDiscoverySection } from "@/features/models/model-discovery";
import { ModelRecommendationSection } from "@/features/models/model-recommendation";
import { OllamaDownload } from "./ollama-download";
import { SetupCard } from "./setup-card";
import { isWeb } from "@/constants/platform";
import {
  createLocalModelsModel,
  type LocalModelsClient,
  type LocalModelsModel,
  type LocalModelsState,
} from "./model";

interface LocalModelsProps {
  serverId?: string | null;
  onSelect?: (providerId: string, modelId: string) => void | Promise<void>;
  selectedProvider?: string;
  selectedModel?: string;
}
interface SheetProps extends LocalModelsProps {
  onClose: () => void;
  onReadSetup?: () => void;
  client?: LocalModelsClient;
}
const providerNames: Record<LocalModelProvider, string> = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  llamacpp: "llama.cpp",
  openai: "OpenAI-compatible server",
};
const statusNames = {
  ready: "Ready",
  available: "Available",
  offline: "Offline",
  missing: "Model not found",
  error: "Needs attention",
};
const capabilityNames = {
  text: "Text",
  vision: "Vision",
  tools: "Tools",
  embeddings: "Embeddings",
  reasoning: "Reasoning",
  structuredOutput: "Structured output",
};
const MonitorIcon = withUnistyles(Monitor, mutedIconColorMapping);
const SearchIcon = withUnistyles(Search, mutedIconColorMapping);

/* eslint-disable react-perf/jsx-no-new-function-as-prop, react-perf/jsx-no-new-object-as-prop -- These shared controls are not memoized; callback memoization would not avoid a render. */
export function LocalModelsButton(props: LocalModelsProps) {
  const supported = useHostFeature(props.serverId, "localModelCatalog");
  const [open, setOpen] = useState(false);
  if (!supported) return null;
  return (
    <>
      <Button variant="outline" size="sm" onPress={() => setOpen(true)} testID="local-models-entry">
        Local Models
      </Button>
      {open ? (
        <LocalModelsSheet key={props.serverId} {...props} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
export function LocalModelsSheet(props: SheetProps) {
  if (props.client)
    return <LocalModelsBody key={props.serverId} {...props} client={props.client} />;
  return <ConnectedSheet key={props.serverId} {...props} />;
}
function ConnectedSheet(props: SheetProps) {
  const client = useHostRuntimeClient(props.serverId ?? "");
  const { preferences, updatePreferences } = useFormPreferences();
  const { refresh } = useProvidersSnapshot(props.serverId ?? "");
  const [setup, setSetup] = useState(false);
  async function select(provider: string, model: string) {
    await refresh([provider]);
    if (props.onSelect) await props.onSelect(provider, model);
    else
      await updatePreferences((current) => ({
        ...current,
        provider,
        providerPreferences: {
          ...current.providerPreferences,
          [provider]: { ...current.providerPreferences?.[provider], model },
        },
      }));
    props.onClose();
  }
  const selectedProvider = props.selectedProvider ?? preferences.provider;
  if (!client)
    return (
      <AdaptiveModalSheet visible onClose={props.onClose} header={{ title: "Local Models" }}>
        <Text style={styles.body}>Connect to this computer to manage its models.</Text>
        {props.onReadSetup ? (
          <Button variant="ghost" leftIcon={BookOpen} onPress={props.onReadSetup}>
            Setup guide
          </Button>
        ) : null}
      </AdaptiveModalSheet>
    );
  return (
    <>
      <LocalModelsBody
        {...props}
        client={client}
        onSelect={select}
        selectedProvider={selectedProvider}
        selectedModel={
          props.selectedModel ?? preferences.providerPreferences?.[selectedProvider ?? ""]?.model
        }
        onSetup={() => setSetup(true)}
      />
      {setup && props.serverId ? (
        <ProviderSetupSheet
          serverId={props.serverId}
          provider="opencode"
          onClose={() => setSetup(false)}
          onReady={async () => {
            setSetup(false);
          }}
        />
      ) : null}
    </>
  );
}
function useLocalModelsModel(client: LocalModelsClient) {
  const [model] = useState(() => createLocalModelsModel(client));
  useEffect(() => {
    void model.start();
    const focus = () => {
      void model.refresh();
    };
    const subscription = AppState.addEventListener("change", (value) => {
      if (value === "active") focus();
    });
    if (isWeb) window.addEventListener("focus", focus);
    return () => {
      subscription.remove();
      if (isWeb) window.removeEventListener("focus", focus);
      model.close();
    };
  }, [model]);
  return model;
}
/* eslint-disable no-nested-ternary -- mutually exclusive ready/details/management views stay adjacent in this renderer. */
// eslint-disable-next-line complexity -- renders the bounded catalog state machine and its actions.
function LocalModelsBody({
  client,
  onClose,
  onSelect,
  selectedProvider,
  selectedModel,
  onSetup,
  onReadSetup,
  serverId,
}: SheetProps & { client: LocalModelsClient; onSetup?: () => void }) {
  const model = useLocalModelsModel(client);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const busy = state.phase === "loading" || state.phase === "idle";
  const networkDiscoverySupported =
    useHostFeature(serverId, "modelServerDiscovery") && !!client.discoverModelServers;
  const managedModelSupported =
    useHostFeature(serverId, "localModelManaged") && !!client.managedLocalModel;
  async function choose(entry: LocalModelEntry) {
    const checked = await model.select(entry);
    if (checked?.providerId && checked.inferenceModelId && onSelect) {
      try {
        await onSelect(checked.providerId, checked.inferenceModelId);
        onClose();
      } catch {
        model.selectionFailed();
      }
    }
  }
  const ready = state.readyModel;
  const details = state.details;
  const filtered = state.discovered.filter((entry) =>
    `${entry.displayName} ${providerNames[entry.provider]}`
      .toLowerCase()
      .includes(state.query.toLowerCase()),
  );
  const messages: Partial<Record<NonNullable<LocalModelsState["operation"]>, string>> = {
    add: "Checking model…",
    test: "Starting model…",
    list: "Checking saved models…",
    remove: "Removing model…",
  };
  const message = (state.operation && messages[state.operation]) || "Finding local models…";
  const showSetup =
    state.mode === "discover" && state.discovered.length === 0 && !ready && !details;
  const footer = useMemo(
    () => (
      <View style={styles.footer} testID="local-models-footer">
        {onReadSetup ? (
          <Button
            variant="ghost"
            leftIcon={BookOpen}
            onPress={onReadSetup}
            testID="local-model-help"
          >
            Setup guide
          </Button>
        ) : (
          <View />
        )}
        <Button variant="outline" onPress={onClose}>
          Close
        </Button>
      </View>
    ),
    [onReadSetup, onClose],
  );
  // Models already here come first; with none, setting one up does. Keys keep each
  // block mounted when they swap, so a running download keeps its progress.
  const hasModels =
    !!details ||
    !!ready ||
    state.discovered.length > 0 ||
    (state.mode === "saved" && state.models.length > 0);
  const setupBlock = (
    <Fragment key="setup">
      <ModelRecommendationSection serverId={serverId} client={client} onOpenProviders={onSetup} />
      {managedModelSupported || (showSetup && !busy) ? (
        <View style={styles.section}>
          {showSetup && !busy ? (
            <View style={styles.sectionLabel}>
              <Text style={styles.heading}>Set up a model app</Text>
              <Text style={styles.muted}>
                Use an application that runs AI models on your computer.
              </Text>
            </View>
          ) : null}
          <View style={styles.setupCards}>
            <OllamaDownload
              serverId={serverId}
              client={client}
              onScan={() => void model.discover()}
              showSetup={showSetup && !busy}
            />
            {showSetup && !busy ? <SetupCard runner="lmstudio" /> : null}
          </View>
        </View>
      ) : null}
    </Fragment>
  );
  const modelsBlock = (
    <Fragment key="models">
      {details ? (
        <ModelDetails
          entry={details}
          technical={state.technical}
          onTechnical={model.toggleTechnical}
          onClose={() => model.showDetails()}
        />
      ) : ready ? (
        <View style={styles.section}>
          <Text style={styles.heading}>Ready to use</Text>
          <Text style={styles.name}>{ready.displayName}</Text>
          <Text style={styles.body}>
            {providerNames[ready.provider]} ·{" "}
            {ready.location === "network" ? "Network model server" : "Connected computer"}
          </Text>
          {onSelect ? (
            <Button disabled={busy} onPress={() => void choose(ready)}>
              Use Model
            </Button>
          ) : (
            <Text style={styles.body}>Available in the model selector.</Text>
          )}
          <Button variant="outline" onPress={model.done}>
            Done
          </Button>
        </View>
      ) : (
        <>
          {state.mode === "saved" && state.models.length > 0 ? (
            <View style={styles.section}>
              {state.models.map((entry) => (
                <ModelRow
                  key={entry.key}
                  entry={entry}
                  busy={busy}
                  selected={
                    entry.providerId === selectedProvider &&
                    entry.inferenceModelId === selectedModel
                  }
                  onUse={onSelect ? () => void choose(entry) : undefined}
                  onDetails={() => model.showDetails(entry)}
                  onTest={() => void model.test(entry.providerId!)}
                  onRemove={() => void model.remove(entry.providerId!)}
                  onSettings={() => model.manual(entry)}
                />
              ))}
              <Button variant="outline" disabled={busy} onPress={() => void model.discover()}>
                Add Local Model
              </Button>
              <Button variant="ghost" disabled={busy} onPress={() => void model.list()}>
                Refresh
              </Button>
            </View>
          ) : null}
          {state.mode !== "saved" ? (
            <>
              {state.mode === "manual" ? (
                <ManualConnection state={state} model={model} busy={busy} />
              ) : null}
              {state.discovered.length > 5 ? (
                <FormTextInput
                  accessibilityLabel="Search models"
                  placeholder="Search models"
                  initialValue={state.query}
                  onChangeText={(value) => model.setField("query", value)}
                />
              ) : null}
              {state.discovered.length > 0 ? (
                <View style={styles.section}>
                  <Text style={styles.heading}>{state.discovered.length} models found</Text>
                  {filtered.map((entry) => (
                    <ModelRow
                      key={entry.key}
                      entry={entry}
                      busy={busy}
                      added={state.models.some((saved) => saved.key === entry.key)}
                      onAdd={() => void model.addEntry(entry)}
                      onDetails={() => model.showDetails(entry)}
                    />
                  ))}
                  {filtered.length === 0 ? (
                    <Text style={styles.body}>No models match your search.</Text>
                  ) : null}
                </View>
              ) : null}
              {state.mode === "discover" ? (
                <View style={[settingsStyles.card, styles.connections]}>
                  <ModelDiscoverySection
                    serverId={serverId}
                    client={client}
                    onChoose={(connection) => void model.discover(connection)}
                    onScan={() => model.discover()}
                  />
                  {!networkDiscoverySupported ? (
                    <Button
                      variant="outline"
                      leftIcon={RefreshCw}
                      disabled={busy}
                      onPress={() => void model.discover()}
                    >
                      Scan Again
                    </Button>
                  ) : null}
                  <View style={styles.manualRow}>
                    <Text style={styles.name}>Have a server address?</Text>
                    <Button
                      variant="outline"
                      leftIcon={Link}
                      disabled={busy}
                      onPress={() => model.manual()}
                    >
                      Connect manually
                    </Button>
                  </View>
                </View>
              ) : (
                <Button variant="ghost" disabled={busy} onPress={() => void model.discover()}>
                  Scan this computer
                </Button>
              )}
              {state.models.length > 0 ? (
                <Button variant="ghost" onPress={model.done}>
                  Back to added models
                </Button>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </Fragment>
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={{
        title: state.mode === "saved" ? "Local Models" : "Add Local Model",
        subtitle: <Text style={styles.muted}>On the connected computer or its network</Text>,
        leading: <MonitorIcon size={ICON_SIZE.lg} />,
      }}
      desktopMaxWidth={720}
      contentStyle={styles.content}
      footer={footer}
      snapPoints={["85%"]}
      testID="local-models-sheet"
    >
      {busy ? (
        <View accessibilityLiveRegion="polite">
          <Text style={styles.heading}>{message}</Text>
          <Text style={styles.body}>
            {state.operation === "test"
              ? "Loading the model may take a moment the first time."
              : "Checking the connected computer for local AI models."}
          </Text>
        </View>
      ) : null}
      {state.diagnostic ? (
        <View accessibilityRole="alert">
          <Text style={styles.body}>{state.diagnostic.message}</Text>
          {state.diagnostic.code === "LOCAL_MODEL_RUNTIME_REQUIRED" && onSetup ? (
            <Button onPress={onSetup}>Set up agent</Button>
          ) : null}
          <Text selectable style={styles.muted}>
            {state.diagnostic.code}
          </Text>
        </View>
      ) : null}
      {showSetup && !busy && !state.diagnostic ? (
        <View style={[settingsStyles.card, styles.emptyState]}>
          <SearchIcon size={ICON_SIZE.lg} />
          <View style={styles.emptyText}>
            <Text style={styles.heading}>No local models found</Text>
            <Text style={styles.muted}>
              We couldn&apos;t find a local model server running on the connected computer.
            </Text>
          </View>
        </View>
      ) : null}
      {hasModels ? [modelsBlock, setupBlock] : [setupBlock, modelsBlock]}
    </AdaptiveModalSheet>
  );
}
/* eslint-enable no-nested-ternary */
function ManualConnection({
  state,
  model,
  busy,
}: {
  state: LocalModelsState;
  model: LocalModelsModel;
  busy: boolean;
}) {
  const auth = state.servers.some((server) => server.status === "authentication-required");
  const noDiscovery = state.servers.some(
    (server) => server.diagnostic?.code === "LOCAL_MODEL_DISCOVERY_UNAVAILABLE",
  );
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Connect to a local server</Text>
      <Field label="Server address">
        <FormTextInput
          initialValue={state.address}
          onChangeText={(value) => model.setField("address", value)}
          accessibilityLabel="Server address"
          placeholder="http://localhost:1234"
          autoCapitalize="none"
        />
      </Field>
      {auth || state.advanced ? (
        <Field label="API key">
          <FormTextInput
            initialValue={state.apiKey}
            onChangeText={(value) => model.setField("apiKey", value)}
            accessibilityLabel="API key"
            secureTextEntry
            autoCapitalize="none"
          />
        </Field>
      ) : null}
      <Button disabled={busy || !state.address.trim()} onPress={() => void model.connect()}>
        Test Connection
      </Button>
      {state.servers[0]?.status === "connected" ? (
        <Text style={styles.body}>
          Connected · {providerNames[state.servers[0].provider]}
          {state.servers[0].location === "network"
            ? " · This model is running on another device."
            : " · Connected computer"}
        </Text>
      ) : null}
      <Button variant="ghost" onPress={model.toggleAdvanced}>
        {state.advanced ? "Hide advanced settings" : "Advanced settings"}
      </Button>
      {state.advanced ? (
        <>
          <Field label="Server name">
            <FormTextInput
              initialValue={state.serverName}
              onChangeText={(value) => model.setField("serverName", value)}
              accessibilityLabel="Server name"
              placeholder="Desktop model server"
            />
          </Field>
          <Field label="Context size (optional)">
            <FormTextInput
              initialValue={state.contextLength}
              onChangeText={(value) => model.setField("contextLength", value)}
              accessibilityLabel="Context size"
              keyboardType="numeric"
            />
          </Field>
          <Field label="Request timeout in seconds (optional)">
            <FormTextInput
              initialValue={state.timeoutSeconds}
              onChangeText={(value) => model.setField("timeoutSeconds", value)}
              accessibilityLabel="Request timeout"
              keyboardType="numeric"
            />
          </Field>
        </>
      ) : null}
      {state.advanced || noDiscovery ? (
        <>
          <Field label="Model ID">
            <FormTextInput
              initialValue={state.modelId}
              onChangeText={(value) => model.setField("modelId", value)}
              accessibilityLabel="Model ID"
              autoCapitalize="none"
            />
          </Field>
          <Button
            disabled={busy || !state.modelId.trim() || !state.address.trim()}
            onPress={() => void model.addManual()}
          >
            Add Model
          </Button>
        </>
      ) : null}
    </View>
  );
}
// eslint-disable-next-line complexity -- model state determines one primary action and optional metadata.
function ModelRow({
  entry,
  busy,
  selected,
  added,
  onUse,
  onAdd,
  onDetails,
  onTest,
  onRemove,
  onSettings,
}: {
  entry: LocalModelEntry;
  busy: boolean;
  selected?: boolean;
  added?: boolean;
  onUse?: () => void;
  onAdd?: () => void;
  onDetails: () => void;
  onTest?: () => void;
  onRemove?: () => void;
  onSettings?: () => void;
}) {
  let action = onUse;
  let actionLabel = selected ? "Selected" : "Use";
  if (entry.status === "missing") {
    action = onSettings;
    actionLabel = "Fix";
  } else if (["offline", "error"].includes(entry.status)) {
    action = onTest;
    actionLabel = "Reconnect";
  }
  const unavailable =
    entry.status === "offline" || entry.status === "missing" || entry.status === "error";
  const caps = Object.entries(capabilityNames)
    .filter(([key]) => entry.capabilities[key as keyof typeof capabilityNames] === true)
    .map(([, label]) => label);
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.name}>{entry.displayName}</Text>
        <Text style={styles.muted}>
          {providerNames[entry.provider]} ·{" "}
          {entry.location === "network" ? (entry.serverName ?? "Network") : "Connected computer"} ·{" "}
          {statusNames[entry.status]}
        </Text>
        {entry.sizeBytes ? (
          <Text style={styles.muted}>
            {(entry.sizeBytes / 1e9).toFixed(1)} GB{caps.length ? ` · ${caps.join(" · ")}` : ""}
          </Text>
        ) : null}
        {!entry.sizeBytes && caps.length ? (
          <Text style={styles.muted}>{caps.join(" · ")}</Text>
        ) : null}
        {selected ? <Text style={styles.body}>✓ Currently selected</Text> : null}
        {entry.diagnostic ? <Text style={styles.body}>{entry.diagnostic.message}</Text> : null}
      </View>
      <View style={styles.actions}>
        {onAdd ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy || added || entry.capabilities.text === false}
            onPress={onAdd}
          >
            {added ? "Added" : "Add"}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={busy || (selected && !unavailable) || (!onUse && !unavailable)}
            onPress={action}
          >
            {actionLabel}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            accessibilityRole="button"
            accessibilityLabel={`More about ${entry.displayName}`}
            style={styles.menuTrigger}
          >
            <Text style={styles.body}>More</Text>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" width={220} sheetTitle={entry.displayName}>
            <DropdownMenuItem onSelect={onDetails}>Model details</DropdownMenuItem>
            {onTest ? (
              <DropdownMenuItem disabled={busy} onSelect={onTest}>
                Test model
              </DropdownMenuItem>
            ) : null}
            {onSettings ? (
              <DropdownMenuItem disabled={busy} onSelect={onSettings}>
                Connection settings
              </DropdownMenuItem>
            ) : null}
            {onRemove ? (
              <DropdownMenuItem disabled={busy} onSelect={onRemove}>
                Remove
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
    </View>
  );
}
function ModelDetails({
  entry,
  technical,
  onTechnical,
  onClose,
}: {
  entry: LocalModelEntry;
  technical: boolean;
  onTechnical: () => void;
  onClose: () => void;
}) {
  const caps = Object.entries(capabilityNames).map(([key, label]) => {
    const supported = entry.capabilities[key as keyof typeof capabilityNames];
    if (supported === undefined) return label + ": Not detected";
    return label + (supported ? ": Supported" : ": Not supported");
  });
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{entry.displayName}</Text>
      <Text style={styles.body}>
        {statusNames[entry.status]} · {providerNames[entry.provider]}
      </Text>
      <Text style={styles.body}>
        {entry.location === "network" ? "Runs on another device" : "Runs on the connected computer"}
      </Text>
      {entry.sizeBytes ? (
        <Text style={styles.body}>Model size: {(entry.sizeBytes / 1e9).toFixed(1)} GB</Text>
      ) : null}
      <Text style={styles.body}>{caps.join("\n")}</Text>
      <Button variant="ghost" onPress={onTechnical}>
        {technical ? "Hide technical details" : "Technical details"}
      </Button>
      {technical ? (
        <Text
          selectable
          style={styles.technical}
        >{`Model ID: ${entry.modelId}\nServer: ${entry.baseUrl}\nAPI: OpenAI-compatible chat\nContext: ${entry.contextLength ?? "Not detected"}\nQuantization: ${entry.quantization ?? "Not detected"}\nValidation: ${entry.validation === "inference" ? "Responded to a test" : "Server inventory checked; loads when used"}\nLast check: ${entry.lastCheckedAt ?? "Not recorded"}${entry.diagnostic ? `\n${entry.diagnostic.code}: ${entry.diagnostic.details ?? entry.diagnostic.message}` : ""}`}</Text>
      ) : null}
      <Button variant="outline" onPress={onClose}>
        Back to models
      </Button>
    </View>
  );
}
/* eslint-enable react-perf/jsx-no-new-function-as-prop, react-perf/jsx-no-new-object-as-prop */
const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[4], paddingBottom: theme.spacing[4] },
  section: { gap: theme.spacing[3] },
  sectionLabel: { gap: theme.spacing[1] },
  setupCards: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3] },
  emptyState: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[4],
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface2,
  },
  emptyText: { flex: 1, minWidth: 0, gap: theme.spacing[2] },
  connections: { padding: theme.spacing[4], gap: theme.spacing[4] },
  manualRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingTop: theme.spacing[4],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.base, lineHeight: 22 },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 20 },
  row: {
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  rowText: { minWidth: 0, gap: theme.spacing[1] },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  footer: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  menuTrigger: { padding: theme.spacing[2] },
  technical: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
}));
