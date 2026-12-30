import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useShareAppSheet } from "@/features/pairing/pair-device";
import { openStudioPreview } from "@/features/app-development/app-preview/viewing/index";
import { BuildDownloads } from "@/features/mobile-viewer/client-preview/downloads/index";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  localPublishMessage,
  type LocalPublishCode,
  type LocalPublishAppSnapshot,
  type LocalPublishRelease,
} from "@getpaseo/protocol/local-publish";
import { useLocalPublish } from "./use-local-publish";
import { AppConfigForm } from "./app-config-form";
import {
  configurationFrom,
  describeMessage,
  type createLocalPublishModel,
  type LocalPublishModel,
} from "./local-publish-model";

type LocalModel = ReturnType<typeof createLocalPublishModel>;
type LocalState = ReturnType<LocalModel["getState"]>;

export function LocalPublishPanel({
  serverId,
  workspaceId,
  workspaceKey,
  hostLabel,
  projectName,
  active,
  providedModel,
  embedded = false,
  onOpened,
}: {
  serverId: string;
  workspaceId: string;
  workspaceKey: string | null;
  hostLabel: string;
  projectName: string;
  active: boolean;
  providedModel?: LocalPublishModel;
  /** The surface around the panel already pads it. */
  embedded?: boolean;
  onOpened?(): void;
}) {
  const { t } = useTranslation();
  const { model, state, client } = useLocalPublish(serverId, workspaceId, active, providedModel);
  const [files, setFiles] = useState(false);
  const [openError, setOpenError] = useState(false);
  const openGeneration = useRef(0);
  const retireOpen = useCallback(() => {
    openGeneration.current++;
  }, []);
  useEffect(() => {
    retireOpen();
    setOpenError(false);
    return retireOpen;
  }, [serverId, workspaceId, state.selected, active, retireOpen]);
  const compact = useIsCompactFormFactor();
  const app = state.snapshot?.apps.find((candidate) => candidate.config.appId === state.selected);
  const share = useShareAppSheet({ serverId, workspaceId, scriptName: app?.target.scriptName });
  const disabled = !state.connected || state.busy || state.unknown;
  const fileAppId = app?.config.appId;
  const openFiles = useCallback(
    async (signal: AbortSignal) => {
      if (!client || !fileAppId) throw new Error("LOCAL_PUBLISH_UNAVAILABLE");
      const result = await client.localPublish({
        operation: "download-files",
        workspaceId,
        appId: fileAppId,
      });
      signal.throwIfAborted();
      const releaseId = result.snapshot.apps.find(
        (item) => item.config.appId === fileAppId,
      )?.currentReleaseId;
      if (!releaseId) throw new Error("LOCAL_PUBLISH_RELEASE_MISSING");
      return {
        files: result.files ?? [],
        releaseId,
        close: async () => undefined,
        async read(fileId: string, offset: number, length: number) {
          signal.throwIfAborted();
          const chunk = await client.localPublish({
            operation: "download-chunk",
            workspaceId,
            appId: fileAppId,
            releaseId,
            fileId,
            offset,
            length,
          });
          signal.throwIfAborted();
          return chunk.chunk;
        },
      };
    },
    [client, fileAppId, workspaceId],
  );
  const action = useCallback(async () => {
    if (!app || !workspaceKey) return;
    if (currentReleaseMode(app) === "files" && app.currentReleaseId) {
      setFiles(true);
      return;
    }
    if (app.serving.state === "running") {
      const generation = ++openGeneration.current;
      try {
        await openStudioPreview({
          workspaceKey,
          url: "",
          isCompact: compact,
          serviceScriptName: app.target.scriptName,
          remoteTarget: { serverId, workspaceId, scriptName: app.target.scriptName },
        });
        if (generation === openGeneration.current) onOpened?.();
      } catch {
        if (generation === openGeneration.current) setOpenError(true);
      }
    } else await model.run(app.currentReleaseId ? "start" : "build");
  }, [app, workspaceKey, compact, serverId, workspaceId, onOpened, model]);
  const refresh = useCallback(() => void model.inspect(), [model]);
  const add = useCallback(() => {
    setFiles(false);
    model.add();
  }, [model]);
  const backToApps = useCallback(() => {
    setFiles(false);
    model.select(null);
  }, [model]);
  const choose = useCallback(
    (id: string) => {
      setFiles(false);
      model.select(id);
    },
    [model],
  );
  const message = state.messageRef
    ? describeMessage(state.messageRef, t)
    : state.message || (openError ? t("storePublishTools.local.panel.openFailed") : "");
  return (
    <ScrollView
      contentContainerStyle={embedded ? styles.embeddedRoot : styles.root}
      testID="local-publish-panel"
    >
      <PanelHeading
        state={state}
        hostLabel={hostLabel}
        projectName={projectName}
        disabled={disabled}
        refresh={refresh}
        add={add}
      />
      {!state.editing && !app ? (
        <AppChoices state={state} model={model} choose={choose} disabled={disabled} />
      ) : null}
      {app && !state.editing ? (
        <SelectedApp
          key={app.config.appId}
          app={app}
          state={state}
          model={model}
          hostLabel={hostLabel}
          disabled={disabled}
          action={action}
          back={backToApps}
          canShare={share.canShare}
          openShare={share.openSheet}
          openFiles={openFiles}
          files={files && active}
        />
      ) : null}
      {state.editing && state.draft ? (
        <Settings state={state} model={model} existing={!!app} disabled={disabled} />
      ) : null}
      {message ? (
        <Text style={styles.warning} accessibilityRole="alert">
          {message}
        </Text>
      ) : null}
      {state.unknown ? (
        <Button variant="outline" onPress={model.reviewUnknown}>
          {t("storePublishTools.local.panel.reviewed")}
        </Button>
      ) : null}
      {share.sheet}
    </ScrollView>
  );
}
function PanelHeading({
  state,
  hostLabel,
  projectName,
  disabled,
  refresh,
  add,
}: {
  state: LocalState;
  hostLabel: string;
  projectName: string;
  disabled: boolean;
  refresh(): void;
  add(): void;
}) {
  const { t } = useTranslation();
  const appCount = state.snapshot?.apps.length ?? 0;
  const addVariant = appCount === 0 && !state.editing ? "default" : "outline";
  return (
    <>
      <Text style={styles.title}>
        {t("storePublishTools.local.panel.title", { host: hostLabel })}
      </Text>
      <Text style={styles.hint}>
        {t("storePublishTools.local.panel.intro", { project: projectName })}
      </Text>
      {!state.connected ? (
        <Text style={styles.warning} accessibilityRole="alert">
          {t("storePublishTools.local.panel.offline", { host: hostLabel })}
        </Text>
      ) : null}
      {!state.snapshot ? (
        <Text style={styles.hint}>{t("storePublishTools.local.panel.checking")}</Text>
      ) : null}
      <View style={styles.actions}>
        <Button size="sm" variant="outline" onPress={refresh}>
          {t("storePublishTools.local.panel.refresh")}
        </Button>
        <Button size="sm" variant={addVariant} disabled={disabled || appCount >= 8} onPress={add}>
          {t("storePublishTools.local.panel.addApp")}
        </Button>
      </View>
      {appCount >= 8 ? (
        <Text style={styles.hint}>{t("storePublishTools.local.panel.limit")}</Text>
      ) : null}
    </>
  );
}
function AppChoices({
  state,
  model,
  choose,
  disabled,
}: {
  state: LocalState;
  model: LocalModel;
  choose(id: string): void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const rows = useMemo(
    () =>
      state.snapshot?.apps.map((item) => ({ item, select: () => choose(item.config.appId) })) ?? [],
    [state.snapshot, choose],
  );
  const suggestions = useMemo(
    () =>
      state.snapshot?.suggestions.map((suggestion) => ({
        suggestion,
        select: () => {
          model.add();
          model.change({
            name: suggestion.name,
            mode: suggestion.mode,
            outputDirectory: suggestion.outputDirectory,
            command: suggestion.buildCommand?.command ?? "",
            args: JSON.stringify(suggestion.buildCommand?.args ?? []),
          });
        },
      })) ?? [],
    [state.snapshot, model],
  );
  const selectApp = ({ item, select }: (typeof rows)[number]) => (
    <Button key={item.config.appId} variant="outline" disabled={disabled} onPress={select}>
      {t("storePublishTools.local.choices.row", {
        name: item.config.name,
        state: servingLabel(item.serving.state, t),
      })}
    </Button>
  );
  const suggestionRow = ({ suggestion, select }: (typeof suggestions)[number]) => (
    <View key={suggestion.id}>
      <Button variant="outline" disabled={disabled} onPress={select}>
        {suggestion.name}
      </Button>
      <Text style={styles.hint}>{suggestion.explanation}</Text>
    </View>
  );
  if (!state.snapshot) return null;
  if (state.snapshot.apps.length) return <>{rows.map(selectApp)}</>;
  return (
    <>
      <Text style={styles.hint}>{t("storePublishTools.local.choices.none")}</Text>
      {suggestions.map(suggestionRow)}
    </>
  );
}
function servingLabel(state: LocalPublishAppSnapshot["serving"]["state"], t: TFunction): string {
  return t(`storePublishTools.local.status.${state}`);
}
function appStatus(app: LocalPublishAppSnapshot, connected: boolean, t: TFunction): string {
  if (!connected) return t("storePublishTools.local.status.offline");
  if (app.serving.state === "running") return t("storePublishTools.local.status.running");
  if (app.lastBuild?.status === "building") return t("storePublishTools.local.status.building");
  return servingLabel(app.serving.state, t);
}
function primaryAction(app: LocalPublishAppSnapshot, t: TFunction): string {
  if (currentReleaseMode(app) === "files" && app.currentReleaseId)
    return t("storePublishTools.local.primary.viewFiles");
  if (app.serving.state === "running") return t("storePublishTools.local.primary.openApp");
  if (app.currentReleaseId) return t("storePublishTools.local.primary.startApp");
  return t("storePublishTools.local.primary.buildRun");
}
function codeMessage(code: LocalPublishCode, t: TFunction): string {
  return t(`storePublishTools.local.codes.${code}`, { defaultValue: localPublishMessage(code) });
}
function currentReleaseMode(app: LocalPublishAppSnapshot) {
  return app.history.find((release) => release.releaseId === app.currentReleaseId)?.mode;
}
function SelectedApp({
  app,
  state,
  model,
  hostLabel,
  disabled,
  action,
  back,
  canShare,
  openShare,
  openFiles,
  files,
}: {
  app: LocalPublishAppSnapshot;
  state: LocalState;
  model: LocalModel;
  hostLabel: string;
  disabled: boolean;
  action(): Promise<void>;
  back(): void;
  canShare: boolean;
  openShare(): void;
  openFiles: (
    signal: AbortSignal,
  ) => Promise<
    import("@/features/mobile-viewer/client-preview/downloads/index").BuildDownloadSession
  >;
  files: boolean;
}) {
  const { t } = useTranslation();
  const edit = useCallback(() => model.edit(), [model]);
  const resume = useCallback(() => void model.resume(app), [model, app]);
  const runPrimary = useCallback(() => void action(), [action]);
  return (
    <>
      <Button variant="ghost" size="sm" onPress={back}>
        {t("storePublishTools.local.app.back")}
      </Button>
      <Text style={styles.title}>{app.config.name}</Text>
      <StatusBadge
        label={appStatus(app, state.connected, t)}
        variant={app.serving.state === "running" ? "success" : "muted"}
      />
      {app.lastBuild ? (
        <Text style={styles.hint}>
          {t("storePublishTools.local.app.latestBuild", {
            status: t(`storePublishTools.local.buildStatus.${app.lastBuild.status}`),
            date: new Date(app.lastBuild.finishedAt ?? app.lastBuild.startedAt).toLocaleString(),
          })}
        </Text>
      ) : null}
      {app.lastBuild?.code ? (
        <Text style={styles.warning} accessibilityRole="alert">
          {t("storePublishTools.local.app.buildCode", {
            message: codeMessage(app.lastBuild.code, t),
            note:
              app.serving.state === "running"
                ? t("storePublishTools.local.app.currentAvailable")
                : "",
            code: app.lastBuild.code,
          })}
        </Text>
      ) : null}
      {app.serving.code ? (
        <Text style={styles.warning}>{codeMessage(app.serving.code as LocalPublishCode, t)}</Text>
      ) : null}
      <Text style={styles.hint}>
        {app.config.cadence.kind === "manual"
          ? t("storePublishTools.local.app.manual")
          : t("storePublishTools.local.app.every", {
              count: app.config.cadence.minutes,
              host: hostLabel,
            })}
        {app.automaticBuildsPaused ? t("storePublishTools.local.app.paused") : ""}
      </Text>
      {app.nextBuildAt ? (
        <Text style={styles.hint}>
          {t("storePublishTools.local.app.nextBuild", {
            date: new Date(app.nextBuildAt).toLocaleString(),
          })}
        </Text>
      ) : null}
      {app.automaticBuildsPaused && app.config.cadence.kind === "interval" ? (
        <Button variant="outline" disabled={disabled} onPress={resume}>
          {t("storePublishTools.local.app.resume")}
        </Button>
      ) : null}
      <Button
        disabled={
          disabled ||
          app.serving.state === "starting" ||
          (!app.currentReleaseId && app.lastBuild?.status === "building")
        }
        onPress={runPrimary}
      >
        {primaryAction(app, t)}
      </Button>
      <AppActions
        app={app}
        model={model}
        disabled={disabled}
        canShare={canShare}
        openShare={openShare}
        edit={edit}
      />
      <BuildHistory app={app} model={model} disabled={disabled} />
      {files ? <BuildDownloads key={app.config.appId} open={openFiles} /> : null}
    </>
  );
}
function AppActions({
  app,
  model,
  disabled,
  canShare,
  openShare,
  edit,
}: {
  app: LocalPublishAppSnapshot;
  model: LocalModel;
  disabled: boolean;
  canShare: boolean;
  openShare(): void;
  edit(): void;
}) {
  const { t } = useTranslation();
  const build = useCallback(() => void model.run("build"), [model]);
  const stop = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("storePublishTools.local.actions.stopTitle", { name: app.config.name }),
      message: t("storePublishTools.local.actions.stopMessage"),
      confirmLabel: t("storePublishTools.local.actions.stopConfirm"),
    });
    if (confirmed && model.getState().selected === app.config.appId) await model.run("stop");
  }, [app, model, t]);
  const remove = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("storePublishTools.local.actions.removeTitle"),
      message: t("storePublishTools.local.actions.removeMessage"),
      confirmLabel: t("storePublishTools.local.actions.removeConfirm"),
      destructive: true,
    });
    if (confirmed && model.getState().selected === app.config.appId) await model.remove();
  }, [app, model, t]);
  return (
    <View style={styles.actions}>
      {app.serving.state === "running" && canShare ? (
        <Button size="sm" variant="outline" disabled={disabled} onPress={openShare}>
          {t("storePublishTools.local.actions.share")}
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || app.lastBuild?.status === "building"}
        onPress={build}
      >
        {t("storePublishTools.local.actions.buildLatest")}
      </Button>
      <Button size="sm" variant="ghost" disabled={disabled} onPress={edit}>
        {t("storePublishTools.local.actions.edit")}
      </Button>
      <Button size="sm" variant="ghost" disabled={disabled} onPress={stop}>
        {t("storePublishTools.local.actions.stop")}
      </Button>
      <Button size="sm" variant="ghost" disabled={disabled} onPress={remove}>
        {t("storePublishTools.local.actions.remove")}
      </Button>
    </View>
  );
}
function BuildHistory({
  app,
  model,
  disabled,
}: {
  app: LocalPublishAppSnapshot;
  model: LocalModel;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [history, setHistory] = useState(false);
  const toggle = useCallback(() => setHistory((value) => !value), []);
  const rollbacks = useMemo(
    () =>
      new Map(
        app.history.map((release) => [
          release.releaseId,
          async () => {
            const confirmed = await confirmDialog({
              title: t("storePublishTools.local.history.useTitle"),
              message: t("storePublishTools.local.history.useMessage", {
                name: app.config.name,
                note:
                  app.config.cadence.kind === "interval" && !app.automaticBuildsPaused
                    ? t("storePublishTools.local.history.replaceNote")
                    : "",
              }),
              confirmLabel: t("storePublishTools.local.history.useBuild"),
            });
            if (confirmed && model.getState().selected === app.config.appId)
              await model.rollback(release.releaseId);
          },
        ]),
      ),
    [app, model, t],
  );
  const releaseRow = (release: LocalPublishRelease) => {
    return (
      <View key={release.releaseId} style={styles.section}>
        <Text style={styles.hint}>
          {t("storePublishTools.local.history.summary", {
            date: new Date(release.createdAt).toLocaleString(),
            files: t("storePublishTools.local.history.files", { count: release.fileCount }),
            bytes: t("storePublishTools.local.history.bytes", {
              count: release.totalBytes,
              formatted: release.totalBytes.toLocaleString(),
            }),
            current:
              release.releaseId === app.currentReleaseId
                ? t("storePublishTools.local.history.current")
                : "",
          })}
        </Text>
        {release.releaseId !== app.currentReleaseId ? (
          <Button variant="outline" disabled={disabled} onPress={rollbacks.get(release.releaseId)}>
            {t("storePublishTools.local.history.useBuild")}
          </Button>
        ) : null}
      </View>
    );
  };
  return (
    <>
      <Button variant="ghost" onPress={toggle}>
        {t("storePublishTools.local.history.previous")}
      </Button>
      {history ? app.history.map(releaseRow) : null}
    </>
  );
}
function Settings({
  state,
  model,
  existing,
  disabled,
}: {
  state: LocalState;
  model: LocalModel;
  existing: boolean;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const save = useCallback(() => void model.save(!existing), [model, existing]);
  const back = useCallback(() => model.select(state.selected), [model, state.selected]);
  if (!state.draft) return null;
  const draftErrorKey = configurationFrom(state.draft).errorKey;
  return (
    <>
      <Text style={styles.hint}>{t("storePublishTools.local.settings.hint")}</Text>
      <AppConfigForm
        key={state.draftVersion}
        draft={state.draft}
        change={model.change}
        disabled={disabled}
        existing={existing}
      />
      <Text style={styles.hint}>
        {draftErrorKey ? t(`storePublishTools.local.messages.${draftErrorKey}`) : ""}
      </Text>
      <Button disabled={disabled || !!draftErrorKey} onPress={save}>
        {existing
          ? t("storePublishTools.local.settings.save")
          : t("storePublishTools.local.settings.saveBuild")}
      </Button>
      {state.conflict ? (
        <Button variant="outline" onPress={model.useSaved}>
          {t("storePublishTools.local.settings.useSaved")}
        </Button>
      ) : null}
      <Button variant="ghost" onPress={back}>
        {t("storePublishTools.local.settings.back")}
      </Button>
    </>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { padding: theme.spacing[4], gap: theme.spacing[3] },
  embeddedRoot: { gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  section: { gap: theme.spacing[2] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.lg, fontWeight: "600" },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
