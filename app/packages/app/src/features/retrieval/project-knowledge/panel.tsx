import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { ProjectMemoryModel } from "@/features/knowledge-and-memory/project-memory";
import { isKnowledgePath } from "@/features/knowledge-and-memory/project-memory/contracts/index";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import type { ProjectKnowledgeModel } from "./model";

export function ProjectKnowledgePanel({
  model,
  memory,
  onUse,
  applying,
}: {
  model: ProjectKnowledgeModel;
  memory: ProjectMemoryModel;
  onUse(selection: DesignContextSelection): Promise<void>;
  applying: boolean;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const brief = useSyncExternalStore(memory.subscribe, memory.getState, memory.getState);
  const { t } = useTranslation();
  const copy = useCallback(
    (key: string, defaultValue: string) => t(`projectKnowledge.${key}`, { defaultValue }),
    [t],
  );
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = [state.busy, brief.busy, applying, !state.active, !state.visible].some(Boolean);
  const path = state.documentDraft.trim();
  const addDocument = useCallback(async () => {
    if (
      !brief.brief.documents.includes(path) &&
      (await memory.setDocuments([...brief.brief.documents, path]))
    )
      model.clearDocumentDraft();
  }, [brief.brief.documents, path, memory, model]);
  const useSelected = useCallback(() => void model.useSelected(onUse), [model, onUse]);
  const documents = useMemo(
    () =>
      brief.brief.documents.map((document) => ({
        document,
        remove: () =>
          void memory.setDocuments(brief.brief.documents.filter((value) => value !== document)),
      })),
    [brief.brief.documents, memory],
  );
  const passages = useMemo(
    () =>
      state.passages.map((passage, index) => ({
        passage,
        index,
        select: () => model.select(index),
      })),
    [state.passages, model],
  );
  return (
    <View style={styles.container} testID="project-knowledge-panel">
      <Text style={styles.body}>
        {copy(
          "scope",
          "Search only documents selected for this workspace checkout. Sources stay separate from saved decisions. No embeddings or cloud index.",
        )}
      </Text>
      {brief.status !== "ready" ? (
        <Button size={size} disabled={disabled} onPress={memory.load}>
          {copy("load", "Load selected documents")}
        </Button>
      ) : (
        <>
          <Field
            label={copy("path", "Project document path")}
            error={
              path && !isKnowledgePath(path)
                ? copy(
                    "invalidPath",
                    "Use a relative project text-document path, without private or generated folders.",
                  )
                : null
            }
          >
            <FormTextInput
              key={state.documentDraftVersion}
              size={size}
              initialValue={state.documentDraft}
              onChangeText={model.setDocumentDraft}
              editable={!disabled}
              accessibilityLabel={copy("path", "Project document path")}
              placeholder="docs/requirements.md"
            />
          </Field>
          <Button
            size={size}
            variant="outline"
            disabled={disabled || !isKnowledgePath(path) || brief.brief.documents.length >= 12}
            onPress={addDocument}
          >
            {copy("add", "Select document")}
          </Button>
          <Text style={styles.body}>
            {copy(
              "bounds",
              "Up to 12 documents, 64 KiB each; 30 matching passages. Reads use current project access.",
            )}
          </Text>
          {brief.error ? (
            <Text style={styles.body} accessibilityRole="alert">
              {copy(
                "saveFailed",
                "Document selection could not be saved. Reload the brief and retry.",
              )}{" "}
              ({brief.error})
            </Text>
          ) : null}
          {documents.map(({ document, remove }) => (
            <View key={document} style={styles.entry}>
              <Text style={styles.text}>{document}</Text>
              <Button
                size={size}
                variant="outline"
                disabled={disabled}
                accessibilityLabel={`${copy("remove", "Remove source")} ${document}`}
                onPress={remove}
              >
                {copy("remove", "Remove source")}
              </Button>
            </View>
          ))}
          <Field label={copy("query", "Search selected documents")}>
            <FormTextInput
              size={size}
              initialValue={state.query}
              onChangeText={model.setQuery}
              accessibilityLabel={copy("query", "Search selected documents")}
            />
          </Field>
          <Button
            size={size}
            variant="default"
            disabled={disabled || !brief.brief.documents.length || !state.query.trim()}
            onPress={model.search}
          >
            {state.busy ? copy("searching", "Reading…") : copy("search", "Search documents")}
          </Button>
          {!brief.brief.documents.length ? (
            <Text style={styles.body}>
              {copy("empty", "Select a project document to start searching.")}
            </Text>
          ) : null}
          {state.error ? (
            <Text style={styles.body} accessibilityRole="alert">
              {copy(
                "error",
                "The selected sources changed or could not be read. Search again before adding passages.",
              )}{" "}
              ({state.error})
            </Text>
          ) : null}
          {state.unavailable.map((document) => (
            <Text key={document} style={styles.body}>
              {copy(
                "unavailable",
                "Not searched: unavailable, denied, oversized or missing a revision",
              )}{" "}
              · {document}
            </Text>
          ))}
          {state.searched && !state.passages.length ? (
            <Text style={styles.body}>
              {copy("noMatches", "No matches in the documents successfully read.")}
            </Text>
          ) : null}
          {state.limited ? (
            <Text style={styles.body}>
              {copy("limited", "Showing the first 30 passages. Narrow your search.")}
            </Text>
          ) : null}
          {passages.map(({ passage, index, select }) => (
            <View key={`${passage.path}:${passage.line}`} style={styles.entry}>
              <Text style={styles.text}>{passage.text}</Text>
              <Text style={styles.body}>
                {passage.path}:{passage.line} · {copy("revision", "Read revision")}:{" "}
                {passage.revision}
              </Text>
              <Button
                size={size}
                variant="outline"
                disabled={disabled}
                accessibilityLabel={`${state.selected.includes(index) ? "Deselect" : "Select"} ${passage.path} line ${passage.line}`}
                onPress={select}
              >
                {state.selected.includes(index)
                  ? copy("selected", "Selected")
                  : copy("select", "Select passage")}
              </Button>
            </View>
          ))}
          {state.passages.length ? (
            <Button
              size={size}
              variant="secondary"
              disabled={disabled || !state.selected.length}
              onPress={useSelected}
            >
              {copy("use", "Add selected passages to request")}
            </Button>
          ) : null}
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[4] },
  entry: { gap: theme.spacing[2], paddingVertical: theme.spacing[2] },
  text: { fontSize: theme.fontSize.content, color: theme.colors.foreground },
  body: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
