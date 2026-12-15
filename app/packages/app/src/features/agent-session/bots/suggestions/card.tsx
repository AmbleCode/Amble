// The one suggestion card above a Bot chat's composer: everything the Bot suggests that is still
// waiting, in one place. Save, Edit and Dismiss each use an existing owner action; nothing is saved
// until Save. See model.ts.
import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { useBotsKnowledgeText, type BotsKnowledgeText } from "../knowledge/strings";
import type { BotSuggestion, SuggestionsModel, SuggestionsState } from "./model";
import { styles } from "./styles";

const COLLAPSED_ROWS = 3;
const DIFF_MARK = { add: "+", del: "-", ctx: " " } as const;

export interface BotsSuggestionCardProps {
  model: SuggestionsModel;
  botName: string;
  /** The title of the chat that proposed it, when this device knows it. */
  chatTitle?(agentId: string): string | undefined;
  /** Host supports Edit (`botSuggestions`). */
  canEdit: boolean;
  compact: boolean;
  /** Where an approved skill draft goes: the existing destination step. */
  renderPlacing?(item: BotSuggestion): ReactNode;
}

function errorText(k: BotsKnowledgeText, code: string) {
  return k("suggestError", { code });
}

function timeText(createdAt: number) {
  return new Date(createdAt).toLocaleString();
}

function sourceLine(
  k: BotsKnowledgeText,
  item: BotSuggestion,
  botName: string,
  state: SuggestionsState,
  chatTitle: BotsSuggestionCardProps["chatTitle"],
) {
  const time = timeText(item.createdAt);
  if (item.authoring) {
    return k("suggestFromAuthoring", {
      bot: botName,
      scope: item.authoring.scope === "project" ? k("suggestScopeProject") : k("suggestScopeUser"),
      name: item.authoring.skillName,
      time,
    });
  }
  const capture = item.captureIds.map((id) => state.captures[id]).find(Boolean);
  if (capture?.draft.query.startsWith("Owner teaching: "))
    return k("suggestFromTeaching", { bot: botName, time });
  const chat = item.chatAgentId ? chatTitle?.(item.chatAgentId) : undefined;
  return chat ? k("suggestFromChatNamed", { chat, time }) : k("suggestFromChat", { time });
}

export function BotsSuggestionCard({
  model,
  botName,
  chatTitle,
  canEdit,
  compact,
  renderPlacing,
}: BotsSuggestionCardProps) {
  const k = useBotsKnowledgeText();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<{ key: string; title: string; content: string } | null>(
    null,
  );
  const items = state.items;
  const current = items.find((item) => item.key === openKey) ?? items[0];
  const size = compact ? "md" : "sm";
  const visible = showAll ? items : items.slice(0, COLLAPSED_ROWS);
  // The expanded one always shows, even when it is beyond the first rows.
  const rows = current && !visible.includes(current) ? [...visible, current] : visible;
  const mixed = useMemo(() => {
    const memories = items.filter((item) => item.kind === "memory").length;
    return { memories, skills: items.length - memories };
  }, [items]);
  const onEdit = useCallback(
    (key: string) => {
      void model.editableContent(key).then((value) => {
        if (value) setEditing({ key, ...value });
        return value;
      });
    },
    [model],
  );
  const onDone = useCallback(() => {
    if (!editing) return;
    void model
      .revise(editing.key, { title: editing.title.trim(), content: editing.content })
      .then((ok) => {
        if (ok) setEditing(null);
        return ok;
      });
  }, [editing, model]);
  const onCancel = useCallback(() => setEditing(null), []);
  const onTitle = useCallback(
    (title: string) => setEditing((value) => (value ? { ...value, title } : value)),
    [],
  );
  const onContent = useCallback(
    (content: string) => setEditing((value) => (value ? { ...value, content } : value)),
    [],
  );
  const toggleAll = useCallback(() => setShowAll((value) => !value), []);
  if (!current) return null;

  const header =
    items.length === 1
      ? k("suggestHeader", { bot: botName })
      : mixed.memories && mixed.skills
        ? k("suggestHeaderMixed", {
            bot: botName,
            memories: mixed.memories,
            skills: mixed.skills,
          })
        : k("suggestHeaderMany", { bot: botName, count: items.length });

  return (
    <View style={styles.rail} testID="bot-suggestion-card">
      <View style={[styles.card, compact && styles.cardCompact]}>
        <View style={styles.header}>
          <Text style={styles.headerText} numberOfLines={1} accessibilityRole="header">
            {header}
          </Text>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {rows.map((item) =>
            item.key === current.key ? (
              <ExpandedSuggestion
                key={item.key}
                item={item}
                state={state}
                model={model}
                botName={botName}
                chatTitle={chatTitle}
                canEdit={canEdit}
                size={size}
                editing={editing?.key === item.key ? editing : null}
                onEdit={onEdit}
                onTitle={onTitle}
                onContent={onContent}
                onDone={onDone}
                onCancel={onCancel}
                renderPlacing={renderPlacing}
              />
            ) : (
              <CollapsedRow key={item.key} item={item} onOpen={setOpenKey} />
            ),
          )}
          {items.length > COLLAPSED_ROWS && (
            <Button size={size} variant="ghost" onPress={toggleAll}>
              {showAll ? k("suggestShowFewer") : k("suggestShowAll", { count: items.length })}
            </Button>
          )}
        </ScrollView>
        {state.error && (
          <Text style={styles.error} accessibilityLiveRegion="polite" testID="bot-suggestion-error">
            {errorText(k, state.error)}
          </Text>
        )}
      </View>
    </View>
  );
}

function CollapsedRow({ item, onOpen }: { item: BotSuggestion; onOpen(key: string): void }) {
  const k = useBotsKnowledgeText();
  const open = useCallback(() => onOpen(item.key), [item.key, onOpen]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={item.title}
      onPress={open}
      style={styles.collapsedRow}
    >
      <StatusBadge
        label={item.kind === "memory" ? k("kindMemory") : k("kindSkill")}
        variant="muted"
        size="xs"
      />
      <Text style={styles.collapsedTitle} numberOfLines={1}>
        {item.title}
      </Text>
    </PressHighlight>
  );
}

interface ExpandedProps {
  item: BotSuggestion;
  state: SuggestionsState;
  model: SuggestionsModel;
  botName: string;
  chatTitle: BotsSuggestionCardProps["chatTitle"];
  canEdit: boolean;
  size: "sm" | "md";
  editing: { key: string; title: string; content: string } | null;
  onEdit(key: string): void;
  onTitle(value: string): void;
  onContent(value: string): void;
  onDone(): void;
  onCancel(): void;
  renderPlacing: BotsSuggestionCardProps["renderPlacing"];
}

function ExpandedSuggestion(props: ExpandedProps) {
  const { editing, item, state, size, onTitle, onContent, onDone, onCancel } = props;
  if (editing)
    return (
      <SuggestionEditor
        item={item}
        editing={editing}
        busy={state.busy}
        size={size}
        onTitle={onTitle}
        onContent={onContent}
        onDone={onDone}
        onCancel={onCancel}
      />
    );
  return <SuggestionView {...props} />;
}

function SuggestionEditor({
  item,
  editing,
  busy,
  size,
  onTitle,
  onContent,
  onDone,
  onCancel,
}: {
  item: BotSuggestion;
  editing: { title: string; content: string };
  busy: boolean;
  size: "sm" | "md";
  onTitle(value: string): void;
  onContent(value: string): void;
  onDone(): void;
  onCancel(): void;
}) {
  const k = useBotsKnowledgeText();
  return (
    <View style={styles.body} testID="bot-suggestion-editor">
      <Field label={k("suggestTitleLabel")}>
        <FormTextInput
          accessibilityLabel={k("suggestTitleLabel")}
          initialValue={editing.title}
          onChangeText={onTitle}
          maxLength={160}
        />
      </Field>
      <Field label={k("suggestTextLabel")}>
        <FormTextInput
          accessibilityLabel={k("suggestTextLabel")}
          initialValue={editing.content}
          onChangeText={onContent}
          maxLength={item.kind === "memory" ? 4000 : 24000}
          multiline
          style={styles.editor}
        />
      </Field>
      <View style={styles.actions}>
        <Button size={size} variant="ghost" onPress={onCancel} disabled={busy}>
          {k("suggestCancel")}
        </Button>
        <Button
          size={size}
          onPress={onDone}
          loading={busy}
          disabled={!editing.title.trim() || !editing.content.trim()}
        >
          {k("suggestDone")}
        </Button>
      </View>
    </View>
  );
}

function SuggestionView({
  item,
  state,
  model,
  botName,
  chatTitle,
  canEdit,
  size,
  onEdit,
  renderPlacing,
}: ExpandedProps) {
  const k = useBotsKnowledgeText();
  const [full, setFull] = useState(false);
  const toggleFull = useCallback(() => setFull((value) => !value), []);
  const showChange = useCallback(() => void model.showReview(item.key), [model, item.key]);
  const review = state.review?.key === item.key ? state.review : null;
  const placing = item.stage === "placing";
  return (
    <View style={styles.body} testID="bot-suggestion">
      <View style={styles.row}>
        <StatusBadge
          label={item.kind === "memory" ? k("kindMemory") : k("kindSkill")}
          variant="muted"
          size="xs"
        />
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
      </View>
      {placing ? (
        <>
          <Text style={styles.muted}>{k("suggestPlace")}</Text>
          {renderPlacing?.(item)}
        </>
      ) : (
        <Text
          selectable
          style={styles.text}
          numberOfLines={full ? undefined : 3}
          onPress={toggleFull}
        >
          {item.content}
        </Text>
      )}
      <Text style={styles.muted} numberOfLines={2}>
        {sourceLine(k, item, botName, state, chatTitle)}
      </Text>
      <SourceDetails item={item} state={state} model={model} />
      {item.authoring && !review && (
        <Button size="sm" variant="ghost" onPress={showChange}>
          {k("suggestShowChange")}
        </Button>
      )}
      {review && <ReviewBlock item={item} state={state} model={model} />}
      <SuggestionActions
        item={item}
        state={state}
        model={model}
        size={size}
        canEdit={canEdit}
        onEdit={onEdit}
      />
    </View>
  );
}

/** "Show source": the research this suggestion rests on, read only when asked for. */
function SourceDetails({
  item,
  state,
  model,
}: {
  item: BotSuggestion;
  state: SuggestionsState;
  model: SuggestionsModel;
}) {
  const k = useBotsKnowledgeText();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => {
    setOpen((value) => !value);
    if (item.captureIds[0]) void model.readCapture(item.captureIds[0]);
  }, [item.captureIds, model]);
  const capture = item.captureIds.map((id) => state.captures[id]).find(Boolean);
  if (item.captureIds.length === 0) return null;
  return (
    <>
      <Button size="sm" variant="ghost" onPress={toggle}>
        {open ? k("suggestHideSource") : k("suggestShowSource")}
      </Button>
      {open && capture && (
        <View style={styles.body}>
          <Text selectable style={styles.text}>
            {capture.draft.title}
          </Text>
          <Text selectable style={styles.muted} numberOfLines={8}>
            {capture.draft.brief}
          </Text>
          {capture.draft.limitations.map((limitation) => (
            <Text selectable key={limitation} style={styles.muted}>
              {limitation}
            </Text>
          ))}
        </View>
      )}
    </>
  );
}

function SuggestionActions({
  item,
  state,
  model,
  size,
  canEdit,
  onEdit,
}: {
  item: BotSuggestion;
  state: SuggestionsState;
  model: SuggestionsModel;
  size: "sm" | "md";
  canEdit: boolean;
  onEdit(key: string): void;
}) {
  const k = useBotsKnowledgeText();
  const save = useCallback(() => void model.save(item.key), [model, item.key]);
  const dismiss = useCallback(() => void model.dismiss(item.key), [model, item.key]);
  const edit = useCallback(() => onEdit(item.key), [onEdit, item.key]);
  const review = state.review?.key === item.key ? state.review : null;
  const placing = item.stage === "placing";
  const stale = !!review?.data.stale;
  const editable = canEdit && !placing && item.authoring?.action !== "archive" && !stale;
  const needsAck = !!review?.data.scan.requiresAcknowledgement && !review.acknowledged;
  return (
    <View style={styles.actions}>
      <Button size={size} variant="ghost" onPress={dismiss} disabled={state.busy}>
        {k("suggestDismiss")}
      </Button>
      {editable && (
        <Button size={size} variant="outline" onPress={edit} disabled={state.busy}>
          {k("suggestEdit")}
        </Button>
      )}
      {!placing && !stale && (
        <Button
          size={size}
          onPress={save}
          loading={state.busy}
          disabled={needsAck}
          accessibilityLabel={`${k("suggestSave")}: ${item.title}`}
        >
          {k("suggestSave")}
        </Button>
      )}
    </View>
  );
}

/** The existing diff, scan findings and acknowledgement for a skill the Bot wants to change. */
function ReviewBlock({
  item,
  state,
  model,
}: {
  item: BotSuggestion;
  state: SuggestionsState;
  model: SuggestionsModel;
}) {
  const k = useBotsKnowledgeText();
  const review = state.review;
  const acknowledge = useCallback((value: boolean) => model.acknowledge(value), [model]);
  if (!review || review.key !== item.key) return null;
  const { data } = review;
  return (
    <View style={styles.body} testID="bot-suggestion-review">
      {data.stale && <Text style={styles.error}>{k("suggestStale")}</Text>}
      <View style={styles.diff}>
        {data.diff.lines.slice(0, 120).map((line, index) => (
          <Text
            // eslint-disable-next-line react/no-array-index-key -- diff lines have no identity
            key={index}
            selectable
            style={styles.muted}
          >{`${DIFF_MARK[line.type]} ${line.text}`}</Text>
        ))}
      </View>
      {data.scan.requiresAcknowledgement && !data.stale && (
        <>
          <Text style={styles.text}>
            {data.scan.status === "unscanned" ? k("suggestScanUnscanned") : k("suggestScanFlagged")}
          </Text>
          {data.scan.findings.slice(0, 20).map((finding) => (
            <Text selectable key={`${finding.path ?? ""}:${finding.message}`} style={styles.muted}>
              {finding.path ? `${finding.path}: ` : ""}
              {finding.message}
            </Text>
          ))}
          <View style={styles.row}>
            <Switch
              value={review.acknowledged}
              onValueChange={acknowledge}
              disabled={state.busy}
              accessibilityLabel={k("suggestAcknowledge")}
              testID="bot-suggestion-acknowledge"
            />
            <Text style={styles.text}>{k("suggestAcknowledge")}</Text>
          </View>
        </>
      )}
    </View>
  );
}
