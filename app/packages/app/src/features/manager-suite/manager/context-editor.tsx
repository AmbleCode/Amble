import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ManagerProjectContext } from "@getpaseo/protocol/manager";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { generateDraftId } from "@/stores/draft-keys";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openManagerContextForm, type ManagerContextForm, type SourceDraft } from "./context-form";
import { ManagerTextField } from "./fields";
import type { ManagerView } from "./state";
import { managerStyles as styles } from "./styles";

function SelectedSourceEditor({
  source,
  model,
}: {
  source: SourceDraft;
  model: ManagerContextForm;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const options = useMemo(
    () => [
      { value: "local" as const, label: t("manager.sourceLocal") },
      { value: "connector" as const, label: t("manager.sourceConnector") },
    ],
    [t],
  );
  const actions = useMemo(
    () => ({
      kind: (kind: SourceDraft["kind"]) => model.edit(source.id, { kind }),
      title: (title: string) => model.edit(source.id, { title }),
      path: (path: string) => model.edit(source.id, { path }),
      format: (format: string) => model.edit(source.id, { format }),
      provider: (provider: string) => model.edit(source.id, { provider }),
      url: (url: string) => model.edit(source.id, { url }),
      remove: () => model.remove(source.id),
    }),
    [model, source.id],
  );
  return (
    <View style={[styles.card, styles.sourceCard]}>
      <SegmentedControl
        size={compact ? "md" : "sm"}
        value={source.kind}
        options={options}
        onValueChange={actions.kind}
      />
      <View style={styles.sourceFields}>
        <ManagerTextField
          label={t("manager.sourceTitle")}
          text={source.title}
          onChange={actions.title}
        />
        {source.kind === "local" ? (
          <>
            <ManagerTextField
              label={t("manager.sourcePath")}
              text={source.path}
              onChange={actions.path}
            />
            <ManagerTextField
              label={t("manager.sourceFormat")}
              text={source.format}
              onChange={actions.format}
            />
          </>
        ) : (
          <>
            <ManagerTextField
              label={t("manager.sourceProvider")}
              text={source.provider}
              onChange={actions.provider}
            />
            <ManagerTextField
              label={t("manager.sourceUrl")}
              text={source.url}
              onChange={actions.url}
            />
          </>
        )}
      </View>
      <Button size="sm" variant="ghost" style={styles.startButton} onPress={actions.remove}>
        {t("manager.removeSource")}
      </Button>
    </View>
  );
}

export function ManagerContextEditor({
  context,
  managerId,
  model: view,
  visible,
  onClose,
  canAct,
  isCurrent,
}: {
  context: ManagerProjectContext;
  managerId: string;
  model: ManagerView;
  visible: boolean;
  onClose(): void;
  canAct: boolean;
  isCurrent?(): boolean;
}) {
  const { t } = useTranslation();
  const [model] = useState(() => openManagerContextForm(context, generateDraftId));
  const [scopeChanged, setScopeChanged] = useState(false);
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const viewState = useSyncExternalStore(view.subscribe, view.getState);
  const save = useCallback(async () => {
    const snapshot = view.getState().snapshot;
    if (
      !canAct ||
      (isCurrent && !isCurrent()) ||
      snapshot?.manager.hostId !== context.hostId ||
      snapshot.manager.id !== managerId
    ) {
      setScopeChanged(true);
      return;
    }
    setScopeChanged(false);
    const current = view
      .getState()
      .snapshot?.projects?.find(
        (entry) =>
          entry.hostId === context.hostId &&
          entry.projectId === context.projectId &&
          entry.workspaceId === context.workspaceId,
      );
    if (!current) return;
    const command = model.submit(managerId, current);
    if (command && (await view.request(command, generateDraftId()))) onClose();
  }, [
    canAct,
    context.hostId,
    context.projectId,
    context.workspaceId,
    isCurrent,
    managerId,
    model,
    onClose,
    view,
  ]);
  const header = useMemo(
    () => ({
      title: t("manager.projectContext"),
      subtitle: (
        <Text style={styles.muted} numberOfLines={1}>
          {context.name}
        </Text>
      ),
    }),
    [context.name, t],
  );
  const footer = useMemo(
    () => (
      <Button variant="default" disabled={!canAct || Boolean(viewState.pending)} onPress={save}>
        {t("manager.saveContext")}
      </Button>
    ),
    [canAct, save, t, viewState.pending],
  );
  return (
    <AdaptiveModalSheet visible={visible} onClose={onClose} header={header} footer={footer}>
      <ManagerTextField
        label={t("manager.description")}
        text={state.description}
        onChange={model.describe}
        multiline
      />
      <View style={styles.sourceSection}>
        <Text style={styles.title}>{t("manager.sources")}</Text>
        {state.sources.map((source) => (
          <SelectedSourceEditor key={source.id} source={source} model={model} />
        ))}
        {state.sources.length === 0 ? (
          <Text style={styles.muted}>{t("manager.noSources")}</Text>
        ) : null}
        <Button size="sm" variant="outline" onPress={model.add} disabled={!canAct}>
          {t("manager.addSource")}
        </Button>
      </View>
      {state.error || viewState.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t(
            state.error === "MANAGER_REVISION_CONFLICT"
              ? "manager.revisionConflict"
              : "manager.invalid",
          )}{" "}
          ({state.error ?? viewState.error})
        </Text>
      ) : null}
      {scopeChanged ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t("manager.scopeChanged")}
        </Text>
      ) : null}
    </AdaptiveModalSheet>
  );
}
