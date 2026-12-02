import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { SemanticSearchResult } from "@getpaseo/protocol/semantic-search";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import {
  openSemanticSearch,
  type SearchMode,
  type SemanticSearchClient,
  type SemanticSearchModel,
} from "./model";

export interface SemanticSearchPanelProps {
  client: SemanticSearchClient | null;
  agentId: string | null;
  workspaceId: string | null;
  cwd: string;
  visible: boolean;
  active: boolean;
  applying: boolean;
  onUse(selection: DesignContextSelection): Promise<void>;
}
type PanelState = ReturnType<SemanticSearchModel["getState"]>;
interface ControlProps {
  model: SemanticSearchModel;
  state: PanelState;
  size: "md" | "sm";
  blocked: boolean;
}
function useCopy() {
  const { t } = useTranslation();
  return useCallback(
    (key: string, defaultValue: string) => t(`semanticSearch.${key}`, { defaultValue }),
    [t],
  );
}
function Introduction({ unavailable }: { unavailable: boolean }) {
  const copy = useCopy();
  return (
    <>
      <Text style={styles.heading}>{copy("title", "Semantic project search")}</Text>
      <Text style={styles.body}>
        {copy(
          "scope",
          "Find code in this Git workspace using an OpenAI-compatible embedding server on the selected computer.",
        )}
      </Text>
      <Text style={styles.body}>
        {copy(
          "privacy",
          "Off until you enable indexing. Indexing sends passages to your local model server; meaning searches also send queries. That server may forward them. Amble stores vectors and citations on the selected computer, without source text or queries.",
        )}
      </Text>
      {unavailable ? (
        <Text style={styles.body} accessibilityRole="alert">
          {copy(
            "unavailable",
            "Select a connected project conversation on a host that supports semantic search.",
          )}
        </Text>
      ) : null}
    </>
  );
}
interface SetupProps extends ControlProps {
  setupVisible: boolean;
  toggleSetup(): void;
}
function SetupSection({ model, state, size, blocked, setupVisible, toggleSetup }: SetupProps) {
  const copy = useCopy();
  const endpointError =
    state.error === "SEMANTIC_SEARCH_ENDPOINT_INVALID"
      ? copy(
          "invalidEndpoint",
          "Use a loopback HTTP address ending in /v1/embeddings, without credentials or URL parameters.",
        )
      : null;
  return (
    <>
      <Button size={size} variant="outline" disabled={blocked} onPress={toggleSetup}>
        {copy("setupToggle", "Local model setup")}
      </Button>
      <View style={setupVisible ? styles.container : styles.hidden}>
        <Field label={copy("endpoint", "Local embeddings endpoint")} error={endpointError}>
          <FormTextInput
            key={`endpoint-${state.draftVersion}`}
            size={size}
            initialValue={state.endpoint}
            onChangeText={model.setEndpoint}
            editable={!blocked}
            accessibilityLabel={copy("endpoint", "Local embeddings endpoint")}
          />
        </Field>
        <Field label={copy("model", "Installed embedding model")}>
          <FormTextInput
            key={`model-${state.draftVersion}`}
            size={size}
            initialValue={state.model}
            onChangeText={model.setModel}
            editable={!blocked}
            accessibilityLabel={copy("model", "Installed embedding model")}
            placeholder="embeddinggemma"
          />
        </Field>
        <Text style={styles.body}>
          {copy(
            "setup",
            "Install and start your model server on the selected computer. Use a loopback HTTP /v1/embeddings endpoint. Saving setup clears the index and keeps it off.",
          )}
        </Text>
        <Button
          size={size}
          variant="outline"
          disabled={blocked || !state.endpoint.trim() || !state.model.trim()}
          onPress={model.saveSetup}
        >
          {copy("save", "Save local setup")}
        </Button>
      </View>
    </>
  );
}
const statusCopy = {
  disabled: "Off",
  unavailable: "Unavailable: index or local model is not ready",
  ready: "Ready",
  indexing: "Working",
  partial: "Partial coverage",
  error: "Needs attention",
} as const;
function IndexStatus({ result }: { result: SemanticSearchResult | null }) {
  const copy = useCopy();
  if (!result)
    return (
      <Text style={styles.body}>{copy("unchecked", "Index status has not been checked.")}</Text>
    );
  return (
    <Text style={styles.body} accessibilityLiveRegion="polite">
      {copy(`state.${result.status}`, statusCopy[result.status])} · {result.indexedFiles}{" "}
      {copy("files", "files")} · {result.chunks} {copy("passages", "passages")}
      {result.skipped ? ` · ${result.skipped} ${copy("skipped", "skipped or stale")}` : ""}
    </Text>
  );
}
interface IndexProps extends ControlProps {
  controlBlocked: boolean;
  hideSetup(): void;
}
function IndexSection({ model, state, size, blocked, controlBlocked, hideSetup }: IndexProps) {
  const copy = useCopy();
  const index = useCallback(() => {
    hideSetup();
    void model.index();
  }, [hideSetup, model]);
  const result = state.result;
  return (
    <>
      {state.dirty ? (
        <Text style={styles.body}>
          {copy("unsaved", "Save your edited setup before indexing or searching.")}
        </Text>
      ) : null}
      <IndexStatus result={result} />
      <Text style={styles.body}>
        {copy(
          "bounds",
          "Up to 256 passages/files, 64 KiB per file and 4 MiB per run. Excludes private, hidden, generated and Git-ignored paths. Reindex explicitly after edits; unchanged source vectors are reused.",
        )}
      </Text>
      <Button
        size={size}
        variant={result?.enabled ? "outline" : "default"}
        disabled={blocked || result?.status === "indexing" || !state.configured || state.dirty}
        onPress={index}
      >
        {result?.enabled
          ? copy("reindex", "Reindex changed files")
          : copy("index", "Enable and index project")}
      </Button>
      {state.busy || result?.status === "indexing" ? (
        <Button size={size} variant="outline" disabled={controlBlocked} onPress={model.cancel}>
          {copy("cancel", "Cancel search or indexing")}
        </Button>
      ) : null}
      {result?.enabled ? (
        <Button size={size} variant="outline" disabled={controlBlocked} onPress={model.disable}>
          {copy("disable", "Turn off and clear index")}
        </Button>
      ) : null}
    </>
  );
}
function SearchError({ error }: { error: string | null }) {
  const copy = useCopy();
  if (!error) return null;
  return (
    <Text style={styles.body} accessibilityRole="alert">
      {error === "SEMANTIC_SEARCH_MODEL_CHANGED"
        ? copy(
            "modelChanged",
            "The local model changed. Save local setup again to clear the index, then enable and index.",
          )
        : copy(
            "error",
            "Semantic search could not finish. Check the local model server and project access, then retry. Changed sources need reindexing.",
          )}{" "}
      ({error})
    </Text>
  );
}
const modeCopy = {
  hybrid: "Hybrid",
  semantic: "Meaning",
  exact: "Exact text",
} as const;
const modeHelp = {
  hybrid:
    "Combines meaning with identifiers, paths and text. Exact identifiers and paths come first. Requires the local model; a model failure returns an error.",
  semantic: "Ranks passages by meaning using the local model.",
  exact:
    "Matches identifiers, paths and text in the current index. This query stays on the selected computer and does not call the model. Initial indexing still requires embeddings.",
} as const;
const matchCopy = {
  exact: "Identifier, path or text match",
  semantic: "Ranked by meaning",
  hybrid: "Text and meaning match",
} as const;
const queryLabels = {
  hybrid: "Search code or meaning",
  semantic: "Search by meaning",
  exact: "Search identifiers, paths or text",
} as const;
const selectedAccessibility = { selected: true };
const unselectedAccessibility = { selected: false };
function ModeButton({ mode, ...props }: ControlProps & { mode: SearchMode }) {
  const { model, state, size, blocked } = props;
  const copy = useCopy();
  const choose = useCallback(() => model.setSearchMode(mode), [model, mode]);
  return (
    <Button
      size={size}
      variant={state.searchMode === mode ? "secondary" : "outline"}
      disabled={blocked}
      onPress={choose}
      accessibilityState={
        state.searchMode === mode ? selectedAccessibility : unselectedAccessibility
      }
    >
      {copy(`mode.${mode}`, modeCopy[mode])}
    </Button>
  );
}
function SearchModeSection(props: ControlProps) {
  const copy = useCopy();
  if (!props.state.hybridAvailable) return null;
  return (
    <View style={styles.container}>
      <Text style={styles.body}>{copy("modeLabel", "Search mode")}</Text>
      <View style={styles.modes}>
        <ModeButton {...props} mode="hybrid" />
        <ModeButton {...props} mode="semantic" />
        <ModeButton {...props} mode="exact" />
      </View>
      <Text style={styles.body}>
        {copy(`modeHelp.${props.state.searchMode}`, modeHelp[props.state.searchMode])}
      </Text>
    </View>
  );
}
function QuerySection({
  model,
  state,
  size,
  blocked,
  hideSetup,
}: ControlProps & { hideSetup(): void }) {
  const copy = useCopy();
  const search = useCallback(() => {
    hideSetup();
    void model.search();
  }, [hideSetup, model]);
  const result = state.result;
  const mode = state.hybridAvailable ? state.searchMode : "semantic";
  const queryLabel = copy(`queryLabel.${mode}`, queryLabels[mode]);
  return (
    <>
      <SearchModeSection model={model} state={state} size={size} blocked={blocked} />
      <Field label={queryLabel}>
        <FormTextInput
          size={size}
          initialValue={state.query}
          onChangeText={model.setQuery}
          editable={!blocked}
          accessibilityLabel={queryLabel}
          placeholder={
            mode === "exact"
              ? copy("exactExample", "revokeAccess or src/access.ts")
              : copy("example", "How is access revoked?")
          }
        />
      </Field>
      <Button
        size={size}
        disabled={
          blocked ||
          result?.status === "indexing" ||
          !result?.enabled ||
          state.dirty ||
          !state.query.trim()
        }
        onPress={search}
      >
        {state.busy ? copy("working", "Working…") : copy("search", "Search project")}
      </Button>
      <SearchError error={state.error} />
    </>
  );
}
interface PassageProps {
  passage: NonNullable<SemanticSearchResult["results"]>[number];
  index: number;
  selected: boolean;
  selectionFull: boolean;
  model: SemanticSearchModel;
  size: "md" | "sm";
  blocked: boolean;
  relevance: boolean;
}
function Passage({
  passage,
  index,
  selected,
  selectionFull,
  model,
  size,
  blocked,
  relevance,
}: PassageProps) {
  const copy = useCopy();
  const select = useCallback(() => model.select(index), [model, index]);
  return (
    <View style={styles.passage}>
      <Text style={styles.text}>
        {passage.path}:{passage.line}-{passage.endLine}
      </Text>
      <Text style={styles.body}>
        {copy("revision", "Read revision")} {passage.revision} ·{" "}
        {relevance ? copy("relevance", "Relevance") : copy("similarity", "Similarity")}{" "}
        {passage.score.toFixed(3)}
      </Text>
      {passage.match ? (
        <Text style={styles.body}>{copy(`match.${passage.match}`, matchCopy[passage.match])}</Text>
      ) : null}
      <Text style={styles.text}>{passage.text}</Text>
      <Button
        size={size}
        variant="outline"
        disabled={blocked || (!selected && selectionFull)}
        onPress={select}
        accessibilityLabel={`${selected ? "Deselect" : "Select"} ${passage.path} lines ${passage.line}-${passage.endLine}`}
      >
        {selected ? copy("selected", "Selected") : copy("select", "Select passage")}
      </Button>
    </View>
  );
}
function SearchResults({
  model,
  state,
  size,
  blocked,
  onUse,
}: ControlProps & Pick<SemanticSearchPanelProps, "onUse">) {
  const copy = useCopy();
  const useSelected = useCallback(() => {
    void model.useSelected(onUse);
  }, [model, onUse]);
  const results = state.result?.results ?? [];
  return (
    <>
      {state.result?.results?.length === 0 && !state.busy && state.operation === null ? (
        <Text style={styles.body}>
          {copy("empty", "No current results. Search again or reindex changed sources.")}
        </Text>
      ) : null}
      {results.map((passage, index) => (
        <Passage
          key={`${passage.path}:${passage.line}`}
          passage={passage}
          index={index}
          selected={state.selected.includes(index)}
          selectionFull={state.selected.length >= 12}
          model={model}
          size={size}
          blocked={blocked}
          relevance={!!state.result?.retrieval}
        />
      ))}
      {results.length ? (
        <Button
          size={size}
          variant="secondary"
          disabled={blocked || !state.selected.length}
          onPress={useSelected}
        >
          {copy("use", "Add selected passages to request")}
        </Button>
      ) : null}
    </>
  );
}
export function SemanticSearchPanel({
  client,
  agentId,
  workspaceId,
  cwd,
  visible,
  active,
  applying,
  onUse,
}: SemanticSearchPanelProps) {
  const [model] = useState(() => openSemanticSearch(cwd));
  const [setupVisible, setSetupVisible] = useState(true);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  // Fence the retained async owner in the same commit as a scope/visibility change.
  useLayoutEffect(() => {
    model.configure({ client, agentId, workspaceId, active, visible });
  }, [model, client, agentId, workspaceId, active, visible]);
  useLayoutEffect(() => () => model.close(), [model]);
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const unavailable = !client || !agentId || !workspaceId;
  const controlBlocked = unavailable || !active || !visible || applying;
  const blocked = controlBlocked || state.busy;
  const toggleSetup = useCallback(() => setSetupVisible((value) => !value), []);
  const hideSetup = useCallback(() => setSetupVisible(false), []);
  return (
    <View style={styles.container} testID="semantic-search-panel">
      <Introduction unavailable={unavailable} />
      <Button size={size} variant="outline" disabled={blocked} onPress={model.refresh}>
        {copy("status", "Check index status")}
      </Button>
      <SetupSection
        model={model}
        state={state}
        size={size}
        blocked={blocked}
        setupVisible={setupVisible}
        toggleSetup={toggleSetup}
      />
      <IndexSection
        model={model}
        state={state}
        size={size}
        blocked={blocked}
        controlBlocked={controlBlocked}
        hideSetup={hideSetup}
      />
      <QuerySection
        model={model}
        state={state}
        size={size}
        blocked={blocked}
        hideSetup={hideSetup}
      />
      <SearchResults model={model} state={state} size={size} blocked={blocked} onUse={onUse} />
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[4] },
  hidden: { display: "none" },
  modes: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  heading: { fontSize: theme.fontSize.content, fontWeight: "600", color: theme.colors.foreground },
  body: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  text: { fontSize: theme.fontSize.content, color: theme.colors.foreground },
  passage: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
}));
