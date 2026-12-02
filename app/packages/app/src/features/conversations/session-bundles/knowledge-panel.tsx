import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { SettingsSection } from "@/components/settings";
import { openProjectMemory } from "@/features/knowledge-and-memory/project-memory";
import type { BriefRepository } from "@/features/knowledge-and-memory/project-memory/persistence/index";
import type { BundleFormState, SessionBundleForm } from "./model";
import {
  destinationMemoryRepository,
  loadBundleKnowledge,
  previewKnowledgeImport,
  selectBundleKnowledge,
  type BundleKnowledgeDependencies,
  type BundleKnowledgeSnapshot,
  type KnowledgeImportPreview,
} from "./knowledge";
import type { PortableKnowledgeRecord } from "./knowledge-format";

function useCurrent(deps: BundleKnowledgeDependencies | null) {
  const current = useRef(true);
  useEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, [deps]);
  return useCallback(() => current.current && deps?.isCurrent() === true, [deps]);
}
function ExportKnowledgeRow({
  record,
  selected,
  disabled,
  size,
  onToggle,
}: {
  record: PortableKnowledgeRecord;
  selected: boolean;
  disabled: boolean;
  size: "sm" | "md";
  onToggle(identity: string): void;
}) {
  const toggle = useCallback(() => onToggle(record.identity), [onToggle, record.identity]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{record.title}</Text>
      <Text style={styles.detail}>
        {record.kind} · {record.scope} · {record.revision}
      </Text>
      <Button
        size={size}
        variant="outline"
        disabled={disabled}
        accessibilityLabel={`Include knowledge ${record.title}`}
        accessibilityState={accessibilityState}
        onPress={toggle}
      >
        {selected ? "Selected" : "Select"}
      </Button>
    </View>
  );
}
function ImportKnowledgeRow({
  record,
  imported,
  disabled,
  size,
  onReview,
}: {
  record: PortableKnowledgeRecord;
  imported: boolean;
  disabled: boolean;
  size: "sm" | "md";
  onReview(record: PortableKnowledgeRecord): Promise<void>;
}) {
  const review = useCallback(() => {
    void onReview(record);
  }, [onReview, record]);
  return (
    <View style={styles.row}>
      <Text style={styles.title}>
        {record.title} · {record.status}
      </Text>
      <Text selectable style={styles.detail}>
        {record.text}
        {"\n"}Origin {record.origin.computerId} · {record.scope} · revision {record.revision}
      </Text>
      {imported ? (
        <Button size={size} variant="outline" disabled={disabled} onPress={review}>
          Review {record.kind === "decision" ? "in Memory" : "source availability"}
        </Button>
      ) : null}
    </View>
  );
}
function ConversationButton({
  item,
  selected,
  busy,
  size,
  onSelect,
}: {
  item: { id: string; title: string };
  selected: boolean;
  busy: boolean;
  size: "sm" | "md";
  onSelect(id: string): void;
}) {
  const select = useCallback(() => onSelect(item.id), [onSelect, item.id]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      size={size}
      variant="outline"
      disabled={busy}
      accessibilityState={accessibilityState}
      onPress={select}
    >
      {item.title}
      {selected ? " selected" : ""}
    </Button>
  );
}
export function BundleKnowledgeExport({
  deps,
  model,
  state,
  size,
}: {
  deps: BundleKnowledgeDependencies | null;
  model: SessionBundleForm;
  state: BundleFormState;
  size: "sm" | "md";
}) {
  const [snapshot, setSnapshot] = useState<BundleKnowledgeSnapshot | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isCurrent = useCurrent(deps);
  const load = useCallback(async () => {
    if (!deps || !state.agentId || busy) return;
    const agentId = state.agentId;
    setBusy(true);
    setError(null);
    try {
      const next = await loadBundleKnowledge(deps, agentId);
      if (isCurrent() && model.getState().agentId === agentId) {
        setSnapshot(next);
        setSelected([]);
      }
    } catch {
      if (isCurrent())
        setError(
          "SESSION_KNOWLEDGE_UNAVAILABLE: Check Memory recall, project access and the selected conversation.",
        );
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }, [deps, state.agentId, busy, isCurrent, model]);
  const attach = useCallback(async () => {
    if (!deps || !snapshot || !selected.length || busy) return;
    setBusy(true);
    setError(null);
    try {
      const knowledge = await selectBundleKnowledge(deps, snapshot, selected);
      if (isCurrent() && model.getState().agentId === snapshot.agentId)
        model.setPortableKnowledge(knowledge);
    } catch {
      if (isCurrent())
        setError(
          "SESSION_KNOWLEDGE_CHANGED_RELOAD: Reload available knowledge and review the selection again.",
        );
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }, [deps, snapshot, selected, busy, isCurrent, model]);
  const toggle = useCallback(
    (identity: string) =>
      setSelected((old) =>
        old.includes(identity) ? old.filter((item) => item !== identity) : [...old, identity],
      ),
    [],
  );
  const remove = useCallback(() => model.setPortableKnowledge(null), [model]);
  const included = state.bundle?.version === 2 ? state.bundle.knowledge : null;
  return (
    <SettingsSection title="Selected knowledge">
      <View style={styles.stack}>
        <Text style={styles.detail}>
          Include only chosen Memory decisions and selected document references. Review omissions
          before copying. Native history and executable trust stay excluded.
        </Text>
        {!deps ? (
          <Text style={styles.detail}>
            Knowledge export is unavailable on this connection. Existing transcript export remains
            available.
          </Text>
        ) : null}
        <Button size={size} variant="outline" disabled={!deps || busy || state.busy} onPress={load}>
          Load available knowledge
        </Button>
        {snapshot?.records.map((record) => (
          <ExportKnowledgeRow
            key={record.identity}
            record={record}
            selected={selected.includes(record.identity)}
            disabled={busy || state.busy}
            size={size}
            onToggle={toggle}
          />
        ))}
        {snapshot ? (
          <Button
            size={size}
            variant="outline"
            disabled={busy || state.busy || !selected.length}
            onPress={attach}
          >
            Include selected knowledge
          </Button>
        ) : null}
        {included ? (
          <>
            <Text style={styles.detail}>
              {included.records.length} selected records included. Older clients require a v1 export
              without knowledge.
            </Text>
            {included.omissions.map((text) => (
              <Text key={text} style={styles.detail}>
                Omitted: {text}
              </Text>
            ))}
            <Button size={size} variant="ghost" disabled={busy || state.busy} onPress={remove}>
              Remove knowledge for v1 export
            </Button>
          </>
        ) : null}
        {error ? (
          <Text accessibilityLiveRegion="polite" style={styles.detail}>
            {error}
          </Text>
        ) : null}
      </View>
    </SettingsSection>
  );
}
function MemoryContribution({
  deps,
  agentId,
  record,
  preview,
  repository,
  size,
}: {
  deps: BundleKnowledgeDependencies;
  agentId: string;
  record: PortableKnowledgeRecord;
  preview: KnowledgeImportPreview;
  repository: BriefRepository;
  size: "sm" | "md";
}) {
  const repositoryOwner = useRef(repository);
  const [model] = useState(() =>
    openProjectMemory(deps.cwd, {
      load: () => repositoryOwner.current.load(),
      save: (brief, expected) => repositoryOwner.current.save(brief, expected),
    }),
  );
  const [initialDraft] = useState(() => ({
    id: null,
    kind: "decision" as const,
    title: record.title,
    text: preview.contribution,
  }));
  const state = useSyncExternalStore(model.subscribe, model.getState);
  useEffect(() => {
    repositoryOwner.current = repository;
    model.configure({ active: true, client: deps.client, conversationId: agentId, provider: null });
    model.setVisible(true);
    return () => model.close();
  }, [model, deps, agentId, repository]);
  useEffect(() => {
    model.setDraft(initialDraft);
  }, [model, initialDraft]);
  useEffect(() => {
    void model.load();
  }, [model, deps, agentId, repository]);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const isCurrent = useCurrent(deps);
  const save = useCallback(async () => {
    if (!isCurrent()) return;
    const latest = await previewKnowledgeImport(deps, agentId, record).catch(() => null);
    if (!isCurrent()) return;
    if (!latest?.canPropose || latest.source !== preview.source) {
      setFailure(
        "SESSION_KNOWLEDGE_CHANGED_RELOAD: Source or access changed. Review the contribution again.",
      );
      return;
    }
    setFailure(null);
    await model.saveDecision();
    if (
      isCurrent() &&
      !model.getState().error &&
      model.getState().draft.id === null &&
      !model.getState().draft.text
    )
      setSaved(true);
  }, [isCurrent, deps, agentId, record, preview.source, model]);
  const setTitle = useCallback((title: string) => model.setDraft({ title }), [model]);
  const setText = useCallback((text: string) => model.setDraft({ text }), [model]);
  const editable = state.status === "ready" && !state.busy && !saved;
  return (
    <View style={styles.stack}>
      <Text style={styles.title}>Review contribution in Memory</Text>
      <Text style={styles.detail}>
        Saving creates an explicit destination decision with the original provenance in its
        reference text. Current Memory scope and contribution settings apply.
      </Text>
      <FormTextInput
        initialValue={initialDraft.title}
        editable={editable}
        onChangeText={setTitle}
        accessibilityLabel="Imported Memory decision title"
        maxLength={120}
      />
      <FormTextInput
        initialValue={initialDraft.text}
        editable={editable}
        onChangeText={setText}
        accessibilityLabel="Imported Memory contribution"
        multiline
        maxLength={4000}
      />
      {state.status === "loading" ? (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          Loading destination Memory. Editing is paused.
        </Text>
      ) : null}
      <Button
        size={size}
        variant="outline"
        disabled={
          state.busy ||
          state.status !== "ready" ||
          saved ||
          state.scope === "off" ||
          !!state.repositoryError
        }
        onPress={save}
      >
        Save reviewed contribution
      </Button>
      {state.error ? (
        <Text style={styles.detail}>{state.error}. Reload Memory before saving.</Text>
      ) : null}
      {failure ? (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          {failure}
        </Text>
      ) : null}
      {saved ? (
        <Text style={styles.detail}>Saved in destination Memory. Recall remains explicit.</Text>
      ) : null}
    </View>
  );
}
export function BundleKnowledgeImport({
  deps,
  state,
  size,
}: {
  deps: BundleKnowledgeDependencies | null;
  state: BundleFormState;
  size: "sm" | "md";
}) {
  const [agentId, setAgentId] = useState<string | null>(null);
  const [preview, setPreview] = useState<KnowledgeImportPreview | null>(null);
  const [repository, setRepository] = useState<BriefRepository | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isCurrent = useCurrent(deps);
  const generation = useRef(0);
  const [busy, setBusy] = useState(false);
  const review = useCallback(
    async (record: PortableKnowledgeRecord) => {
      if (!deps || !agentId || busy) return;
      const current = ++generation.current;
      setBusy(true);
      setError(null);
      try {
        const next = await previewKnowledgeImport(deps, agentId, record);
        const repo = await destinationMemoryRepository(deps, agentId);
        if (isCurrent() && current === generation.current) {
          setPreview(next);
          setRepository(repo);
        }
      } catch {
        if (isCurrent() && current === generation.current)
          setError(
            "SESSION_KNOWLEDGE_UNAVAILABLE: Check destination Memory recall and project access.",
          );
      } finally {
        if (isCurrent() && current === generation.current) setBusy(false);
      }
    },
    [deps, agentId, busy, isCurrent],
  );
  const selectConversation = useCallback((id: string) => {
    generation.current++;
    setAgentId(id);
    setPreview(null);
    setRepository(null);
  }, []);
  if (state.bundle?.version !== 2) return null;
  return (
    <SettingsSection title="Portable knowledge references">
      <View style={styles.stack}>
        <Text style={styles.detail}>
          Imported records are unreviewed. Foreign or unavailable original sources cannot become
          current citations. Withdrawn and superseded records remain reference-only.
        </Text>
        {state.bundle.knowledge.records.map((record) => (
          <ImportKnowledgeRow
            key={record.identity}
            record={record}
            imported={state.imported}
            disabled={!deps || !agentId || busy}
            size={size}
            onReview={review}
          />
        ))}
        {state.imported ? (
          <>
            <Text style={styles.title}>Destination conversation in this workspace</Text>
            {state.conversations.map((item) => (
              <ConversationButton
                key={item.id}
                item={item}
                selected={agentId === item.id}
                busy={busy}
                size={size}
                onSelect={selectConversation}
              />
            ))}
            {!deps ? (
              <Text style={styles.detail}>Memory import is unavailable on this connection.</Text>
            ) : null}
            {preview ? (
              <Text style={styles.detail}>
                Original source: {preview.source}. Trust: unreviewed reference.
                {preview.canPropose
                  ? " Review the proposed contribution below."
                  : " This record remains reference-only."}
              </Text>
            ) : null}
            {deps && agentId && preview?.canPropose && repository ? (
              <MemoryContribution
                key={`${agentId}:${preview.record.identity}`}
                deps={deps}
                agentId={agentId}
                record={preview.record}
                preview={preview}
                repository={repository}
                size={size}
              />
            ) : null}
          </>
        ) : null}
        {error ? (
          <Text style={styles.detail} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </View>
    </SettingsSection>
  );
}
const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3], minWidth: 0 },
  row: { gap: theme.spacing[2], paddingVertical: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
