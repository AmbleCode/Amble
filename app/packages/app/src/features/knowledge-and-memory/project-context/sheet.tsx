import { useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Linking, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { useIsCompactFormFactor } from "@/constants/layout";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import {
  DesignContextPanel,
  type DesignContextSelection,
  openDesignContext,
  designContextScope,
  designContextRepository,
} from "@/features/knowledge-and-memory/design-context";
import { MigrationCompatibilityPanel } from "@/features/navigation/migration-compatibility";
import type { StreamItem } from "@/types/stream";
import { ContextInspectorPanel, inspectContext } from "@/features/retrieval/context-inspector";
import {
  AutomationRecipesPanel,
  openAutomationRecipes,
} from "@/features/events-and-schedules/automation-recipes";
import { ReviewPresetsPanel, type ProjectReviewClient } from "@/features/review/review-presets";
import {
  SemanticSearchPanel,
  type SemanticSearchClient,
} from "@/features/retrieval/semantic-search";
import {
  TaskConnectionsPicker,
  type TaskConnectionsState,
} from "@/features/work-tracking/task-connections";
import { McpServerSheet, useMcpRegistry, type McpSheetTarget } from "@/features/mcp/mcp-servers";

import {
  ProjectMemoryPanel,
  openProjectMemory,
  setMemoryKnowledgeVisibility,
  memoryKnowledgeVisibility,
  type ProjectMemoryClient,
  collectMemoryCaptureSources,
} from "@/features/knowledge-and-memory/project-memory";
import { AgentImportSection } from "@/features/knowledge-and-memory/agent-import";
import {
  ProjectKnowledgePanel,
  openProjectKnowledge,
} from "@/features/retrieval/project-knowledge";
import { TaskPreparation, type EngineeringClient } from "./task-preparation";
import { useContextLessons } from "./lessons";
import { AgentEngineeringRuntime } from "@/features/agent-learning/agent-engineering-runtime";

export interface ProjectContextSheetProps {
  serverId: string;
  projectId: string;
  projectName: string;
  computerName: string;
  cwd: string;
  scopeKey: string;
  workspaceId?: string;
  client:
    | (ProjectMemoryClient &
        Partial<SemanticSearchClient & ProjectReviewClient & EngineeringClient>)
    | null;
  visible: boolean;
  onClose(): void;
  onUse(selection: DesignContextSelection): Promise<void>;
  agent?: Agent | null;
  conversationItems?: readonly StreamItem[];
  onOpenFile?: (path: string) => void;
}
type Section =
  | "references"
  | "connections"
  | "compatibility"
  | "memory"
  | "knowledge"
  | "semantic"
  | "inspect"
  | "task"
  | "automation";
const sections: readonly Section[] = [
  "references",
  "connections",
  "compatibility",
  "memory",
  "knowledge",
  "semantic",
  "inspect",
  "task",
  "automation",
];
export function ProjectContextSheet(props: ProjectContextSheetProps) {
  return (
    <ScopedContext
      key={`${props.serverId}:${props.projectId}:${props.scopeKey}:${props.cwd}`}
      {...props}
    />
  );
}
function ScopedContext({
  serverId,
  projectId,
  projectName,
  computerName,
  cwd,
  scopeKey,
  workspaceId,
  client,
  visible,
  onClose,
  onUse: applySelection,
  agent,
  conversationItems = [],
  onOpenFile,
}: ProjectContextSheetProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const parentVisible = usePanelVisible();
  const isCompact = useIsCompactFormFactor();
  const size = isCompact ? "md" : "sm";
  const [section, setSection] = useState<Section>("references");
  const [feedback, setFeedback] = useState<"applied" | "applyFailed" | null>(null);
  const [applying, setApplying] = useState(false);
  const [designModel] = useState(() =>
    openDesignContext({
      scope: designContextScope(serverId, projectId),
      repository: designContextRepository,
    }),
  );
  useEffect(() => {
    designModel.activate();
    return () => designModel.close();
  }, [designModel]);
  const active = parentVisible && visible;
  const [memoryModel] = useState(() => openProjectMemory(cwd));
  const [knowledgeModel] = useState(() => openProjectKnowledge(cwd));
  const [recipeModel] = useState(openAutomationRecipes);
  const { scopedAgent, inspection, captureSources } = inspectScopedConversation(
    agent,
    cwd,
    conversationItems,
    workspaceId,
  );
  const lessons = useContextLessons({
    serverId,
    projectId,
    workspaceId,
    cwd,
    agent: scopedAgent,
    client,
    active: active && section === "memory",
    sources: captureSources,
  });
  const changeSection = useCallback(
    (next: Section) => {
      setMemoryKnowledgeVisibility(memoryModel, knowledgeModel, active, next);
      setSection(next);
    },
    [memoryModel, knowledgeModel, active],
  );
  useEffect(() => {
    setMemoryKnowledgeVisibility(memoryModel, knowledgeModel, active, section);
  }, [memoryModel, knowledgeModel, active, section]);
  useEffect(() => {
    memoryModel.configure({
      active,
      client,
      conversationId: scopedAgent?.id ?? null,
      provider: scopedAgent?.provider ?? null,
    });
    // Keep the bound client identity stable across document-selection updates.
    const knowledgeClient = client?.readFile ? { readFile: client.readFile.bind(client) } : null;
    const configure = () =>
      knowledgeModel.configure({
        active,
        client: knowledgeClient,
        paths: memoryModel.getState().brief.documents,
      });
    configure();
    const unsubscribe = memoryModel.subscribe(configure);
    return () => {
      unsubscribe();
      memoryModel.close();
      knowledgeModel.close();
    };
  }, [
    memoryModel,
    knowledgeModel,
    active,
    client,
    cwd,
    scopedAgent?.id,
    scopedAgent?.provider,
    scopedAgent?.cwd,
  ]);
  const generation = useRef(0);
  const applicationScope = useRef({ active, client, agentId: agent?.id });
  applicationScope.current = { active, client, agentId: agent?.id };
  useEffect(() => {
    const owner = generation;
    owner.current++;
    setApplying(false);
    return () => {
      owner.current++;
    };
  }, [scopeKey, active, client, agent?.id]);
  const providerOptions = useMemo(
    () => ({ enabled: active && section === "compatibility", cwd }),
    [active, section, cwd],
  );
  const providers = useProvidersSnapshot(serverId, providerOptions);
  const header = useMemo<SheetHeader>(
    () => ({
      title: t("projectContext.title"),
      subtitle: (
        <Text style={styles.body}>
          {projectName} · {computerName}
        </Text>
      ),
    }),
    [t, projectName, computerName],
  );
  const tabs = useMemo(
    () =>
      sections.map((tab) => {
        let label = t(
          tab === "compatibility" ? "projectContext.compatibilityTab" : `projectContext.${tab}`,
        );
        if (tab === "memory") label = t("projectContext.memory", { defaultValue: "Memory" });
        if (tab === "knowledge")
          label = t("projectContext.knowledge", { defaultValue: "Knowledge" });
        if (tab === "inspect") label = t("contextInspector.tab", { defaultValue: "Inspect" });
        if (tab === "task") label = t("projectContext.task", { defaultValue: "Task context" });
        if (tab === "automation")
          label = t("automationRecipes.tab", { defaultValue: "Automation" });
        if (tab === "semantic")
          label = t("semanticSearch.tab", { defaultValue: "Semantic search" });
        return {
          value: tab,
          label,
          tooltip: t(`projectContext.tabHelp.${tab}`, {
            defaultValue:
              tab === "task"
                ? "Prepare selected guidance and retrieve source context for this task."
                : undefined,
          }),
          testID: `project-context-${tab}`,
        };
      }),
    [t],
  );
  const footer = useMemo(
    () => (
      <Button variant="ghost" size={size} onPress={onClose}>
        {t("projectContext.close")}
      </Button>
    ),
    [size, onClose, t],
  );
  const navigate = useCallback(
    (destination: "mcp" | "tools" | "skills" | "plugins") => {
      onClose();
      router.push(buildSettingsHostSectionRoute(serverId, destination));
    },
    [onClose, serverId, router],
  );
  const openTools = useCallback(() => navigate("mcp"), [navigate]);
  const openAgentSoftware = useCallback(() => navigate("tools"), [navigate]);
  const openSkills = useCallback(() => navigate("skills"), [navigate]);
  const openPlugins = useCallback(() => navigate("plugins"), [navigate]);
  const openFile = useCallback(
    (path: string) => {
      onClose();
      onOpenFile?.(path);
    },
    [onClose, onOpenFile],
  );
  const onUse = useCallback(
    async (selection: DesignContextSelection) => {
      const live = applicationScope.current;
      if (
        !active ||
        !live.active ||
        live.client !== client ||
        live.agentId !== agent?.id ||
        applying
      )
        return;
      const current = generation.current;
      const isCurrent = () => {
        const owner = applicationScope.current;
        return (
          current === generation.current &&
          owner.active &&
          owner.client === client &&
          owner.agentId === agent?.id
        );
      };
      setFeedback(null);
      setApplying(true);
      try {
        await applySelection(selection);
        if (!isCurrent()) return;
        setApplying(false);
        setFeedback("applied");
        onClose();
      } catch {
        if (!isCurrent()) return;
        setApplying(false);
        setFeedback("applyFailed");
      }
    },
    [applySelection, onClose, active, applying, client, agent?.id],
  );
  return (
    <AdaptiveModalSheet
      webOverlay
      visible={visible}
      onClose={onClose}
      header={header}
      desktopMaxWidth={680}
      testID="project-context-sheet"
      contentStyle={styles.content}
      footer={footer}
      footerContainerStyle={styles.footer}
    >
      <View style={styles.tabs}>
        <SegmentedControl
          options={tabs}
          value={section}
          size={size}
          onValueChange={changeSection}
          style={styles.tabControl}
        />
        <CompactSectionHelp compact={isCompact} section={section} />
      </View>
      <ProjectContextPanels
        serverId={serverId}
        projectId={projectId}
        projectName={projectName}
        cwd={cwd}
        scopeKey={scopeKey}
        workspaceId={workspaceId}
        client={client}
        agent={agent}
        section={section}
        active={active}
        designModel={designModel}
        memoryModel={memoryModel}
        knowledgeModel={knowledgeModel}
        recipeModel={recipeModel}
        applying={applying}
        onUse={onUse}
        providers={providers}
        inspection={inspection}
        scopedAgent={scopedAgent}
        captureSources={captureSources}
        lessons={lessons}
        onOpenFile={onOpenFile}
        openFile={openFile}
        openTools={openTools}
        openAgentSoftware={openAgentSoftware}
        openSkills={openSkills}
        openPlugins={openPlugins}
        computerName={computerName}
      />
      {feedback ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {t(`projectContext.${feedback}`)}
        </Text>
      ) : null}
    </AdaptiveModalSheet>
  );
}
function CompactSectionHelp({ compact, section }: { compact: boolean; section: Section }) {
  const { t } = useTranslation();
  if (!compact) return null;
  return (
    <Text style={styles.body} testID="project-context-section-help">
      {t(`projectContext.tabHelp.${section}`, {
        defaultValue:
          section === "task"
            ? "Prepare selected guidance and retrieve source context for this task."
            : undefined,
      })}
    </Text>
  );
}

interface ContextPanelsProps extends Pick<
  ProjectContextSheetProps,
  | "serverId"
  | "projectId"
  | "projectName"
  | "computerName"
  | "cwd"
  | "scopeKey"
  | "workspaceId"
  | "client"
  | "agent"
  | "onOpenFile"
  | "onUse"
> {
  section: Section;
  active: boolean;
  applying: boolean;
  designModel: ReturnType<typeof openDesignContext>;
  memoryModel: ReturnType<typeof openProjectMemory>;
  knowledgeModel: ReturnType<typeof openProjectKnowledge>;
  recipeModel: ReturnType<typeof openAutomationRecipes>;
  providers: ReturnType<typeof useProvidersSnapshot>;
  inspection: ReturnType<typeof inspectContext>;
  scopedAgent: Agent | null;
  captureSources: ReturnType<typeof collectMemoryCaptureSources>;
  lessons: ReturnType<typeof useContextLessons>;
  openFile(path: string): void;
  openTools(): void;
  openAgentSoftware(): void;
  openSkills(): void;
  openPlugins(): void;
}
function inspectScopedConversation(
  agent: Agent | null | undefined,
  cwd: string,
  items: readonly StreamItem[],
  workspaceId: string | undefined,
) {
  const uiCwd = normalizeWorkspacePath(cwd);
  const scopedAgent =
    agent &&
    uiCwd !== null &&
    normalizeWorkspacePath(agent.cwd) === uiCwd &&
    (workspaceId === undefined || agent.workspaceId === workspaceId)
      ? agent
      : null;
  const scopedItems = scopedAgent ? items : [];
  return {
    scopedAgent,
    inspection: inspectContext(scopedAgent, scopedItems),
    captureSources: collectMemoryCaptureSources(
      scopedItems,
      scopedAgent?.id ?? null,
      scopedAgent?.provider ?? null,
    ),
  };
}

function ContextSection({
  selected,
  value,
  children,
}: {
  selected: Section;
  value: Section;
  children: ReactNode;
}) {
  return <View style={selected !== value ? styles.hidden : undefined}>{children}</View>;
}

function checkAvailability(availability: string): "available" | "unsupported" | "unavailable" {
  if (availability === "ready") return "available";
  if (availability === "unsupported") return "unsupported";
  return "unavailable";
}

function ProjectContextPanels({
  serverId,
  projectId,
  projectName,
  computerName,
  cwd,
  scopeKey,
  workspaceId,
  client,
  agent,
  section,
  active,
  designModel,
  memoryModel,
  knowledgeModel,
  recipeModel,
  applying,
  onUse,
  providers,
  inspection,
  scopedAgent,
  captureSources,
  lessons,
  onOpenFile,
  openFile,
  openTools,
  openAgentSoftware,
  openSkills,
  openPlugins,
}: ContextPanelsProps) {
  const { memoryVisible, knowledgeVisible } = memoryKnowledgeVisibility(active, section);
  const activeSection = active ? section : null;
  const semanticScope = semanticSearchScope(scopedAgent, workspaceId);
  const onPreviewChange = useCallback<
    NonNullable<
      import("@/features/review/review-presets").ReviewPresetsPanelProps["onPreviewChange"]
    >
  >(
    (preview) => {
      recipeModel.setChecks(
        (preview?.checks ?? []).map((check) => ({
          id: `${preview!.presetId}:${check.kind}:${check.scriptName}`,
          label: `${check.kind} · ${check.scriptName}`,
          owner: "project-review",
          definitionRevision: check.definitionRevision ?? "unavailable",
          availability: checkAvailability(check.availability),
        })),
      );
    },
    [recipeModel],
  );
  return (
    <>
      <ContextSection selected={section} value="references">
        <PanelVisibilityProvider visible={activeSection === "references"}>
          <DesignContextPanel
            serverId={serverId}
            projectId={projectId}
            projectName={projectName}
            model={designModel}
            applying={applying}
            onUse={onUse}
          />
        </PanelVisibilityProvider>
      </ContextSection>
      <ContextSection selected={section} value="compatibility">
        <MigrationCompatibilityPanel
          client={client}
          cwd={cwd}
          scopeKey={scopeKey}
          active={activeSection === "compatibility"}
          projectName={projectName}
          providerSnapshot={providers.entries?.find((p) => p.provider === agent?.provider)}
          runtimeInfo={scopedAgent?.runtimeInfo}
          onOpenFile={onOpenFile ? openFile : undefined}
          onOpenTools={openTools}
          onOpenAgentSoftware={openAgentSoftware}
        />
      </ContextSection>
      <ContextSection selected={section} value="connections">
        <PanelVisibilityProvider visible={activeSection === "connections"}>
          <ProjectConnections
            serverId={serverId}
            computerName={computerName}
            onOpenTools={openTools}
          />
        </PanelVisibilityProvider>
      </ContextSection>
      <ContextSection selected={section} value="memory">
        <PanelVisibilityProvider visible={memoryVisible}>
          <Button
            variant="ghost"
            disabled={!memoryVisible || !lessons.canLoad}
            onPress={lessons.loadEvidence}
          >
            {lessons.loadingEvidence ? "Loading lesson evidence…" : "Show lesson evidence"}
          </Button>
          {lessons.evidenceError ? (
            <Text style={styles.body} accessibilityRole="alert">
              {lessons.evidenceError}
            </Text>
          ) : null}
          <ProjectMemoryPanel
            model={memoryModel}
            applying={applying}
            onUse={onUse}
            captureSources={captureSources}
            lessons={lessons}
          />
          <AgentImportSection
            serverId={serverId}
            projectId={projectId}
            cwd={cwd}
            client={client}
            active={memoryVisible}
          />
        </PanelVisibilityProvider>
      </ContextSection>
      <ContextSection selected={section} value="inspect">
        <ContextInspectorPanel
          inspection={inspection}
          client={client}
          cwd={cwd}
          active={activeSection === "inspect"}
        />
        {scopedAgent && (workspaceId ?? scopedAgent.workspaceId) ? (
          <AgentEngineeringRuntime
            serverId={serverId}
            projectId={projectId}
            workspaceId={workspaceId ?? scopedAgent.workspaceId!}
            agentId={scopedAgent.id}
            cwd={scopedAgent.cwd}
            active={activeSection === "inspect"}
          />
        ) : null}
      </ContextSection>
      <ContextSection selected={section} value="task">
        <TaskPreparation
          serverId={serverId}
          projectId={projectId}
          workspaceId={workspaceId}
          agent={scopedAgent}
          client={client}
          cwd={cwd}
          active={activeSection === "task"}
          onUse={onUse}
        />
      </ContextSection>
      <ContextSection selected={section} value="semantic">
        <SemanticSearchPanel
          client={
            client?.executeSemanticSearch
              ? (client as ProjectMemoryClient & SemanticSearchClient)
              : null
          }
          agentId={semanticScope.agentId}
          workspaceId={semanticScope.workspaceId}
          cwd={cwd}
          visible={activeSection === "semantic"}
          active={active}
          onUse={onUse}
          applying={applying}
        />
      </ContextSection>
      <ContextSection selected={section} value="automation">
        <AutomationRecipesPanel
          model={recipeModel}
          active={activeSection === "automation"}
          applying={applying}
          onUse={onUse}
          evidence={inspection.evidence}
          onOpenAgentSoftware={openAgentSoftware}
          onOpenTools={openTools}
          onOpenSkills={openSkills}
          onOpenPlugins={openPlugins}
        />
        <ReviewPresetsPanel
          client={reviewPresetClient(client)}
          cwd={cwd}
          workspaceId={workspaceId ?? scopedAgent?.workspaceId ?? null}
          active={activeSection === "automation"}
          source="worktree"
          onPreviewChange={onPreviewChange}
          applying={applying}
          onUse={onUse}
        />
      </ContextSection>
      <ContextSection selected={section} value="knowledge">
        <PanelVisibilityProvider visible={knowledgeVisible}>
          <ProjectKnowledgePanel
            model={knowledgeModel}
            memory={memoryModel}
            applying={applying}
            onUse={onUse}
          />
        </PanelVisibilityProvider>
      </ContextSection>
    </>
  );
}
function semanticSearchScope(agent: Agent | null, workspaceId: string | undefined) {
  return {
    agentId: agent?.id ?? null,
    workspaceId: agent ? (workspaceId ?? agent.workspaceId ?? null) : null,
  };
}
function ProjectConnections({
  serverId,
  computerName,
  onOpenTools,
}: {
  serverId: string;
  computerName: string;
  onOpenTools(): void;
}) {
  const active = usePanelVisible();
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const registry = useMcpRegistry(serverId, { canManage });
  const [target, setTarget] = useState<McpSheetTarget | null>(null);
  const allowed = active && canManage && registry.isConnected && registry.supported;
  const live = useRef({ allowed, save: registry.save });
  live.current = { allowed, save: registry.save };
  const configure = useCallback((next: McpSheetTarget) => {
    if (live.current.allowed) setTarget((current) => current ?? next);
  }, []);
  const closeEditor = useCallback(
    () => setTarget((current) => (current === target ? null : current)),
    [target],
  );
  const save = useCallback<Parameters<typeof McpServerSheet>[0]["onSave"]>((input) => {
    if (!live.current.allowed)
      return Promise.resolve({ ok: false, failure: { code: "UNAVAILABLE" } });
    return live.current.save(input);
  }, []);
  const names = useMemo(
    () =>
      registry.servers
        .map((entry) => entry.name)
        .filter((name) => target?.mode !== "edit" || name !== target.server.name),
    [registry.servers, target],
  );
  const state = useMemo<TaskConnectionsState>(() => {
    if (!registry.isConnected) return { kind: "offline" };
    if (!canManage) return { kind: "denied" };
    if (!registry.supported) return { kind: "olderHost" };
    if (registry.error) return { kind: "error" };
    if (registry.isLoading) return { kind: "loading" };
    return { kind: "ready", servers: registry.servers };
  }, [
    registry.isConnected,
    canManage,
    registry.supported,
    registry.error,
    registry.isLoading,
    registry.servers,
  ]);
  return (
    <>
      <TaskConnectionsPicker
        computerName={computerName}
        state={state}
        onConfigure={configure}
        onOpenTools={onOpenTools}
        onOpenDocumentation={openConnectionDocumentation}
      />
      {target ? (
        <McpServerSheet
          serverId={serverId}
          computerName={computerName}
          target={target}
          visible={allowed}
          existingNames={names}
          onClose={closeEditor}
          onSave={save}
        />
      ) : null}
    </>
  );
}
function openConnectionDocumentation(url: string) {
  void Linking.openURL(url);
}
const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[6], minWidth: 0 },
  tabs: {
    gap: theme.spacing[2],
    minWidth: 0,
    width: "100%",
    alignSelf: "stretch",
    paddingBottom: theme.spacing[4],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  tabControl: { flexWrap: "wrap", width: "100%", maxWidth: "100%", minWidth: 0 },
  footer: { justifyContent: "flex-end" },
  hidden: { display: "none" },
  body: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));

function reviewPresetClient(
  client: ProjectContextSheetProps["client"],
): ProjectReviewClient | null {
  return client?.projectReview ? (client as ProjectMemoryClient & ProjectReviewClient) : null;
}
