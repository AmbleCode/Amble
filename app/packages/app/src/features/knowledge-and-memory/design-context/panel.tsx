import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import CheckSquare from "lucide-react-native/icons/square-check-big";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import FileText from "lucide-react-native/icons/file-text";
import FolderOpen from "lucide-react-native/icons/folder-open";
import Link2 from "lucide-react-native/icons/link-2";
import Square from "lucide-react-native/icons/square";
import type { Theme } from "@/styles/theme";
import { Button } from "@/components/ui/button";
import { SettingsCard } from "@/components/settings";
import { createControlGeometry } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openDesignContext, type DesignContextModel, type DesignContextState } from "./model";
import { designContextRepository, type DesignContextRepository } from "./repository";
import {
  designContextScope,
  type DesignContextSelection,
  type DesignReference,
  type DesignReferenceKind,
} from "./reference";

const referenceIcons = { note: FileText, link: Link2, file: FolderOpen };
const ThemedMore = withUnistyles(Ellipsis);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface DesignContextPanelProps {
  serverId: string;
  projectId: string;
  projectName: string;
  onUse(selection: DesignContextSelection): void;
  repository?: DesignContextRepository;
  /** A parent scope can retain unsaved edits while a modal unmounts its content. */
  model?: DesignContextModel;
  applying?: boolean;
}

/** Changing the host/project disposes its request generation and mounts a fresh editor. */
export function DesignContextPanel(props: DesignContextPanelProps) {
  return <OpenDesignContext key={designContextScope(props.serverId, props.projectId)} {...props} />;
}

function OpenDesignContext({
  serverId,
  projectId,
  projectName,
  onUse,
  repository = designContextRepository,
  model: providedModel,
  applying = false,
}: DesignContextPanelProps) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [model] = useState(
    () =>
      providedModel ??
      openDesignContext({ scope: designContextScope(serverId, projectId), repository }),
  );
  useEffect(() => {
    if (providedModel) return;
    model.activate();
    return () => model.close();
  }, [model, providedModel]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const remove = useCallback(
    async (id: string) => {
      if (
        await confirmDialog({
          title: t("designContext.removeTitle"),
          message: t("designContext.removeBody"),
          confirmLabel: t("designContext.remove"),
          cancelLabel: t("designContext.cancel"),
          destructive: true,
        })
      )
        await model.remove(id);
    },
    [t, model],
  );
  const useSelection = useCallback(() => onUse(model.selection()), [model, onUse]);
  let useLabel = t("designContext.useAction");
  if (applying) useLabel = t("designContext.applying");
  else if (state.selected.length > 0)
    useLabel = t("designContext.use", { count: state.selected.length });
  return (
    <View style={styles.container} testID="design-context">
      <View style={styles.heading}>
        <Text style={styles.title}>{t("designContext.title")}</Text>
        <Text style={styles.body}>{t("designContext.scope", { project: projectName })}</Text>
      </View>
      {state.status === "loading" ? (
        <Text style={styles.body}>{t("designContext.loading")}</Text>
      ) : null}
      {state.status === "loadFailed" ? (
        <>
          <Text style={styles.error} accessibilityRole="alert">
            {t("designContext.loadFailed")}
          </Text>
          <Button variant="secondary" size={size} onPress={model.retry}>
            {t("designContext.retry")}
          </Button>
        </>
      ) : null}
      {state.status === "ready" ? (
        <>
          {state.references.length === 0 && !state.draft ? (
            <View style={styles.empty} testID="design-context-empty">
              <Text style={styles.title}>{t("designContext.emptyTitle")}</Text>
              <Text style={styles.body}>{t("designContext.empty")}</Text>
            </View>
          ) : null}
          {state.references.length > 0 ? (
            <SettingsCard>
              {state.references.map((reference) => (
                <ReferenceRow
                  key={reference.id}
                  reference={reference}
                  selected={state.selected.includes(reference.id)}
                  pending={state.pending}
                  model={model}
                  onRemove={remove}
                />
              ))}
            </SettingsCard>
          ) : null}
          {state.draft ? (
            <ReferenceEditor key={state.draft.id ?? state.draft.kind} model={model} state={state} />
          ) : (
            <View style={styles.actions}>
              {(["note", "link", "file"] as const).map((kind) => (
                <AddReferenceButton
                  key={kind}
                  kind={kind}
                  model={model}
                  pending={state.pending}
                  primary={state.references.length === 0 && kind === "note"}
                />
              ))}
            </View>
          )}
          {state.failure ? (
            <Text style={styles.error} accessibilityRole="alert">
              {t(`designContext.${state.failure}`)}
            </Text>
          ) : null}
          {state.references.length > 0 ? (
            <View style={styles.selection}>
              {state.selected.length === 0 ? (
                <Text style={styles.body}>{t("designContext.selectionHint")}</Text>
              ) : null}
              <Button
                variant={state.draft ? "secondary" : "default"}
                size={size}
                disabled={applying || state.pending || state.selected.length === 0}
                loading={applying}
                onPress={useSelection}
                testID="design-context-use"
              >
                {useLabel}
              </Button>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function AddReferenceButton({
  kind,
  model,
  pending,
  primary,
}: {
  kind: DesignReferenceKind;
  model: DesignContextModel;
  pending: boolean;
  primary: boolean;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const start = useCallback(() => model.start(kind), [model, kind]);
  return (
    <Button
      variant={primary ? "default" : "outline"}
      size={size}
      leftIcon={referenceIcons[kind]}
      onPress={start}
      disabled={pending}
      testID={`design-context-add-${kind}`}
      style={styles.add}
      textStyle={styles.addLabel}
    >
      {t(`designContext.add.${kind}`)}
    </Button>
  );
}

function ReferenceRow({
  reference,
  selected,
  pending,
  model,
  onRemove,
}: {
  reference: DesignReference;
  selected: boolean;
  pending: boolean;
  model: DesignContextModel;
  onRemove(id: string): Promise<void>;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const toggle = useCallback(() => model.toggle(reference.id), [model, reference.id]);
  const edit = useCallback(() => model.edit(reference.id), [model, reference.id]);
  const remove = useCallback(() => {
    void onRemove(reference.id);
  }, [onRemove, reference.id]);
  const selectionState = useMemo(() => ({ checked: selected }), [selected]);
  return (
    <View
      style={[styles.row, selected && styles.selectedRow]}
      testID={`design-context-reference-${reference.id}`}
    >
      <View style={styles.referenceHeader}>
        <Button
          variant="ghost"
          size={size}
          leftIcon={selected ? CheckSquare : Square}
          disabled={pending}
          onPress={toggle}
          accessibilityRole="checkbox"
          accessibilityState={selectionState}
          aria-checked={selected}
          accessibilityLabel={t(selected ? "designContext.deselect" : "designContext.select", {
            title: reference.title,
          })}
          testID={`design-context-select-${reference.id}`}
        />
        <View style={styles.referenceText}>
          <Text style={styles.name}>{reference.title}</Text>
          <Text style={styles.body}>{t(`designContext.kinds.${reference.kind}`)}</Text>
        </View>
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={pending}
            accessibilityRole="button"
            accessibilityLabel={`${reference.title} · ${t("designContext.edit")} / ${t("designContext.remove")}`}
            style={[styles.more, size === "md" ? styles.moreMd : styles.moreSm]}
            testID={`design-context-actions-${reference.id}`}
          >
            <ThemedMore size={16} uniProps={mutedIcon} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={edit} testID={`design-context-edit-${reference.id}`}>
              {t("designContext.edit")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={remove} testID={`design-context-remove-${reference.id}`}>
              {t("designContext.remove")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
      <Text selectable style={styles.value}>
        {reference.value}
      </Text>
    </View>
  );
}

function ReferenceEditor({
  model,
  state,
}: {
  model: DesignContextModel;
  state: DesignContextState;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const draft = state.draft!;
  const setTitle = useCallback((value: string) => model.change("title", value), [model]);
  const setValue = useCallback((value: string) => model.change("value", value), [model]);
  const approve = useCallback(() => model.approve(!draft.approved), [model, draft.approved]);
  const save = useCallback(() => {
    void model.save();
  }, [model]);
  return (
    <View style={styles.editor} testID="design-context-editor">
      <Field label={t("designContext.name")}>
        <FormTextInput
          size={size}
          initialValue={draft.title}
          onChangeText={setTitle}
          editable={!state.pending}
          accessibilityLabel={t("designContext.name")}
          maxLength={120}
          testID="design-context-name"
        />
      </Field>
      <Field
        label={t(`designContext.values.${draft.kind}`)}
        hint={draft.kind === "file" ? t("designContext.fileHint") : undefined}
      >
        <FormTextInput
          size={size}
          initialValue={draft.value}
          onChangeText={setValue}
          editable={!state.pending}
          multiline={draft.kind === "note"}
          accessibilityLabel={t(`designContext.values.${draft.kind}`)}
          maxLength={4000}
          testID="design-context-value"
        />
      </Field>
      <Text style={styles.body}>{t("designContext.approvalHint")}</Text>
      <View style={styles.actions}>
        <Button
          variant={draft.approved ? "secondary" : "outline"}
          size={size}
          disabled={state.pending}
          onPress={approve}
          testID="design-context-approve"
        >
          {t(draft.approved ? "designContext.approved" : "designContext.approve")}
        </Button>
      </View>
      {state.issue ? (
        <Text style={styles.error} accessibilityRole="alert">
          {t(`designContext.errors.${state.issue}`)}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          variant="default"
          size={size}
          onPress={save}
          loading={state.pending}
          testID="design-context-save"
        >
          {t("designContext.save")}
        </Button>
        <Button variant="ghost" size={size} disabled={state.pending} onPress={model.cancel}>
          {t("designContext.cancel")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[4] },
  heading: { gap: theme.spacing[1] },
  empty: {
    gap: theme.spacing[2],
    padding: theme.spacing[6],
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
  },
  referenceHeader: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  referenceText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  more: { alignItems: "center", justifyContent: "center", borderRadius: theme.borderRadius.lg },
  moreSm: createControlGeometry(theme).buttonSm,
  moreMd: createControlGeometry(theme).buttonMd,
  selectedRow: { backgroundColor: theme.colors.accentTint },
  selection: {
    gap: theme.spacing[3],
    alignItems: "flex-start",
    paddingTop: theme.spacing[4],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  value: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  row: {
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  editor: { gap: theme.spacing[3] },
  // A long label wraps inside a narrow sheet instead of pushing past its row.
  add: { maxWidth: "100%" },
  addLabel: { flexShrink: 1, textAlign: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2], alignItems: "center" },
}));
