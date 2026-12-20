import { useHostOutdatedFor } from "@/features/host-presence/update-notices";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type {
  BotResearchRequest,
  BotResearchResult,
  BotResearchStatus,
  BotResearchTarget,
} from "@getpaseo/protocol/bot-research";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { openExternalUrl } from "@/utils/open-external-url";
import { prepareBotsResearchRun } from "./model";
import type { BotResearchCapture } from "@getpaseo/protocol/bot-knowledge";

export interface BotsResearchSetupPorts {
  supports(serverId: string): boolean;
  request(serverId: string, request: BotResearchRequest): Promise<BotResearchResult>;
  createId(): string;
  manageSearchService(target: BotResearchTarget): void;
}
const codeOf = (error: unknown) =>
  error instanceof Error && /^BOT_(?:RESEARCH|RUNTIME|KNOWLEDGE)_[A-Z_]+$/.test(error.message)
    ? error.message
    : "BOT_RESEARCH_RESULT_UNCERTAIN";

/** Retain this component per exact saved conversation to preserve its setup/question drafts. */
export function BotsResearchSetup({
  target,
  ports,
  active = true,
  onCaptured,
}: {
  target: BotResearchTarget;
  ports: BotsResearchSetupPorts;
  active?: boolean;
  onCaptured?(): void;
}) {
  const retainedActive = useRetainedPanelActive();
  const exactTarget = useMemo(
    () => ({
      serverId: target.serverId,
      agentId: target.agentId,
      dotId: target.dotId,
      workspaceId: target.workspaceId,
    }),
    [target.serverId, target.agentId, target.dotId, target.workspaceId],
  );
  return (
    <ResearchForm
      key={JSON.stringify(exactTarget)}
      target={exactTarget}
      ports={ports}
      active={active && retainedActive}
      onCaptured={onCaptured}
    />
  );
}
function ResearchForm({
  target,
  ports,
  active,
  onCaptured,
}: {
  target: BotResearchTarget;
  ports: BotsResearchSetupPorts;
  active: boolean;
  onCaptured?(): void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<BotResearchStatus | null>(null);
  const [providerModel, setProviderModel] = useState<string | null>(null);
  const [searchServer, setSearchServer] = useState<string | null>(null);
  const [topic, setTopic] = useState("");
  const [queries, setQueries] = useState("");
  const [urls, setUrls] = useState("");
  const [includeMemories, setIncludeMemories] = useState(false);
  const [pending, setPending] = useState<"status" | "run" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [completed, setCompleted] = useState<Extract<
    BotResearchResult,
    { type: "completed" }
  > | null>(null);
  const current = useRef({ active, epoch: 0 });
  if (current.current.active !== active)
    current.current = { active, epoch: current.current.epoch + 1 };
  const running = useRef<{ runId: string; epoch: number } | null>(null);
  const pendingEpoch = useRef<number | null>(null);
  const supported = ports.supports(target.serverId);
  const needsUpdate = useHostOutdatedFor(target.serverId, "botResearch", "daemon.manage");
  const selection = status?.models.find(
    (row) => JSON.stringify([row.provider, row.model]) === providerModel,
  );
  const cancel = useCallback(async () => {
    const run = running.current;
    if (!run) return;
    running.current = null;
    try {
      await ports.request(target.serverId, { ...target, action: "cancel", runId: run.runId });
    } catch {
      if (current.current.active) setFailure("BOT_RESEARCH_CANCEL_UNCERTAIN");
    }
  }, [ports, target]);
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    current.current.active = active;
    if (!active) void cancelRef.current();
    return () => {
      current.current = { active: false, epoch: current.current.epoch + 1 };
      void cancelRef.current();
    };
  }, [active]);
  const refresh = useCallback(async () => {
    if (!active || !supported || pendingEpoch.current === current.current.epoch) return;
    const epoch = current.current.epoch;
    pendingEpoch.current = epoch;
    setPending("status");
    setFailure(null);
    try {
      const result = await ports.request(target.serverId, { ...target, action: "status" });
      if (current.current.active && current.current.epoch === epoch && result.type === "status")
        setStatus(result);
    } catch (error) {
      if (current.current.active && current.current.epoch === epoch) setFailure(codeOf(error));
    } finally {
      if (pendingEpoch.current === epoch) {
        pendingEpoch.current = null;
        setPending(null);
      }
    }
  }, [active, supported, ports, target]);
  const run = useCallback(async () => {
    if (
      !active ||
      !supported ||
      !status ||
      !selection ||
      !searchServer ||
      pendingEpoch.current === current.current.epoch
    )
      return;
    let request: Extract<BotResearchRequest, { action: "run" }>;
    try {
      request = prepareBotsResearchRun({
        status,
        runId: ports.createId(),
        provider: selection.provider,
        model: selection.model,
        searchServer,
        topic,
        queries,
        urls,
        includeMemories,
      });
    } catch {
      setFailure("BOT_RESEARCH_INVALID");
      return;
    }
    const epoch = current.current.epoch;
    running.current = { runId: request.runId, epoch };
    pendingEpoch.current = epoch;
    setPending("run");
    setFailure(null);
    setCompleted(null);
    try {
      const result = await ports.request(target.serverId, request);
      if (
        current.current.active &&
        current.current.epoch === epoch &&
        running.current?.runId === request.runId &&
        result.type === "completed"
      ) {
        setCompleted(result);
        onCaptured?.();
      }
    } catch (error) {
      if (current.current.active && current.current.epoch === epoch) setFailure(codeOf(error));
    } finally {
      if (running.current?.runId === request.runId) running.current = null;
      if (pendingEpoch.current === epoch) {
        pendingEpoch.current = null;
        setPending(null);
      }
    }
  }, [
    active,
    supported,
    status,
    selection,
    searchServer,
    ports,
    topic,
    queries,
    urls,
    includeMemories,
    target,
    onCaptured,
  ]);
  const busy = pending !== null && pendingEpoch.current === current.current.epoch;
  const manageSearch = useCallback(() => ports.manageSearchService(target), [ports, target]);
  const runnable = [
    active,
    supported,
    !busy,
    status?.researchAllowed,
    selection,
    searchServer,
    topic.trim(),
    queries.trim(),
  ].every(Boolean);
  return (
    <View style={styles.root} testID="bot-research-setup">
      <Text style={styles.muted}>
        {t(
          "Choose a separate research model and a configured Parallel search service. Run research sends the question and public queries to these services. Your specialist’s chat model stays selected.",
        )}
      </Text>
      {!supported && (
        <Text style={styles.muted}>
          {t(
            needsUpdate
              ? "This computer needs an update to run dedicated research. Your research drafts remain here."
              : "Connect to this computer with Full Access to run dedicated research. Your research drafts remain here.",
          )}
        </Text>
      )}
      <View style={styles.row}>
        <Button variant="secondary" disabled={!active || !supported || busy} onPress={refresh}>
          {t("Refresh research setup")}
        </Button>
        <Button variant="secondary" disabled={!active} onPress={manageSearch}>
          {t("Manage search service")}
        </Button>
      </View>
      {status && (
        <ResearchSelectors
          status={status}
          providerModel={providerModel}
          searchServer={searchServer}
          onModel={setProviderModel}
          onServer={setSearchServer}
          disabled={!active || busy}
        />
      )}
      {status && (
        <>
          <Field label={t("Research question")}>
            <FormTextInput
              accessibilityLabel={t("Research question")}
              initialValue={topic}
              onChangeText={setTopic}
              maxLength={4000}
              multiline
            />
          </Field>
          <Field label={t("Topic queries (one to three)")}>
            <FormTextInput
              accessibilityLabel={t("Research topic queries")}
              initialValue={queries}
              onChangeText={setQueries}
              maxLength={604}
              multiline
            />
          </Field>
          <Field label={t("Public source URLs (optional, up to five)")}>
            <FormTextInput
              accessibilityLabel={t("Research public source URLs")}
              initialValue={urls}
              onChangeText={setUrls}
              maxLength={20500}
              multiline
            />
          </Field>
          <View style={styles.switchRow}>
            <Text style={[styles.text, styles.switchLabel]}>
              {t("Include enabled specialist memories")}
            </Text>
            <Switch
              accessibilityLabel={t("Include enabled specialist memories")}
              value={includeMemories}
              onValueChange={setIncludeMemories}
              disabled={!active || busy || !status?.memoryAllowed}
            />
          </View>
          <Text style={styles.muted}>
            {t(
              "Memories are shared only with the research model when selected. Parallel receives only the question, queries and public URLs.",
            )}
          </Text>
          <View style={styles.row}>
            <Button disabled={!runnable} onPress={run}>
              {pending === "run" ? t("Researching…") : t("Run research")}
            </Button>
            {pending === "run" && (
              <Button variant="secondary" onPress={cancel}>
                {t("Cancel research")}
              </Button>
            )}
          </View>
        </>
      )}
      {failure && (
        <Text style={styles.error} accessibilityRole="alert">
          {t(
            "Research did not finish here. Your question is retained. Refresh setup and check Latest capture before starting another run.",
          )}{" "}
          ({failure})
        </Text>
      )}
      {completed && <ResearchResult capture={completed.capture} />}
    </View>
  );
}
function ResearchSelectors({
  status,
  providerModel,
  searchServer,
  onModel,
  onServer,
  disabled,
}: {
  status: BotResearchStatus;
  providerModel: string | null;
  searchServer: string | null;
  onModel(value: string): void;
  onServer(value: string): void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const selection = status.models.find(
    (row) => JSON.stringify([row.provider, row.model]) === providerModel,
  );
  const selectedModel = useMemo(() => (selection ? { label: selection.label } : null), [selection]);
  const selectedServer = useMemo(
    () => (searchServer ? { label: searchServer } : null),
    [searchServer],
  );
  const modelOptions = useMemo(
    () =>
      status.models.map((model) => ({
        id: JSON.stringify([model.provider, model.model]),
        value: JSON.stringify([model.provider, model.model]),
        label: model.label,
        description: model.provider,
      })),
    [status.models],
  );
  const serverOptions = useMemo(
    () =>
      status.searchServers.map((server) => ({
        id: server.name,
        value: server.name,
        label: server.name,
      })),
    [status.searchServers],
  );
  return (
    <>
      {!status.researchAllowed && (
        <Text style={styles.muted}>
          {t("Allow Research records for this conversation before running research.")}
        </Text>
      )}
      <SelectField
        label={t("Research model")}
        value={providerModel}
        selectedDisplay={selectedModel}
        options={modelOptions}
        onChange={onModel}
        placeholder={t("Choose a research model")}
        emptyText={t("No configured model supports independent research on this computer.")}
        disabled={disabled}
        searchable
        triggerTestID="bot-research-model"
      />
      <SelectField
        label={t("Parallel search service")}
        value={searchServer}
        selectedDisplay={selectedServer}
        options={serverOptions}
        onChange={onServer}
        placeholder={t("Choose a configured search service")}
        emptyText={t("Add Parallel Search MCP in this computer’s Tools settings.")}
        disabled={disabled}
        triggerTestID="bot-research-server"
      />
    </>
  );
}
function ResearchResult({ capture }: { capture: BotResearchCapture }) {
  return (
    <View style={styles.result}>
      <Text style={styles.title}>{capture.draft.title}</Text>
      <Text style={styles.text}>{capture.draft.brief}</Text>
      {capture.draft.sources.map((source, index) => (
        <ResearchSource key={source.url} source={source} citation={index + 1} />
      ))}
      {[...new Set(capture.draft.limitations)].map((line) => (
        <Text key={line} style={styles.muted}>
          {line}
        </Text>
      ))}
    </View>
  );
}
function ResearchSource({
  source,
  citation,
}: {
  source: BotResearchCapture["draft"]["sources"][number];
  citation: number;
}) {
  const open = useCallback(() => {
    void openExternalUrl(source.url);
  }, [source.url]);
  return <Button variant="secondary" onPress={open}>{`[${citation}] ${source.title}`}</Button>;
}
const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3] },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  switchRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  switchLabel: { flex: 1, minWidth: 0 },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  result: {
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
}));
