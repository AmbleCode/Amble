import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SongLearningProposal, SongSpecialistMemory } from "@getpaseo/protocol/song-knowledge";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import {
  openProjectMemory,
  ProjectMemoryPanel,
  type ProjectMemoryClient,
  type ProjectMemoryModel,
} from "@/features/knowledge-and-memory/project-memory";
import {
  openSetupImport,
  SetupImportSection,
  type SetupImportModel,
  type SetupImportPort,
} from "@/features/knowledge-and-memory/setup-import";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeConnectionStatuses,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { requestBotsKnowledge, supportsBotsKnowledge } from "../host-capabilities";
import { hasBotsComposerTarget } from "../conversation";
import { dotsRepository } from "../device-store";
import type { BotsKnowledgeTarget } from "../knowledge";
import {
  finishBotsMemoryStaging,
  runBotsReviewOperation,
  type BotsMemoryStaging,
} from "./activity";
import {
  assertBotsReviewedMemory,
  assertBotsReviewedSkill,
  resolveBotsReviewScope,
  botsSkillNamespace,
  type BotsReviewScope,
} from "./model";

type Review = {
  key: string;
  target: BotsKnowledgeTarget;
  scope: BotsReviewScope<DaemonClient>;
  label: string;
} & (
  | {
      kind: "memory";
      model: ProjectMemoryModel;
      briefClient: ProjectMemoryClient;
      staging: BotsMemoryStaging;
    }
  | { kind: "skill"; model: SetupImportModel; port: SetupImportPort }
);

/** The real brief/import owners retain forms and write guards. Opening only prepares a review. */
export function useBotsKnowledgeReviews({
  addContext,
}: {
  addContext(target: BotsKnowledgeTarget, text: string): Promise<void>;
}) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [retained] = useState(() => new Map<string, Review>());
  const selected = useRef<string | null>(active);
  const [lifetime] = useState(() => ({ alive: true, generation: 0, activity: 0 }));
  const parentActive = useRetainedPanelActive();
  const parent = useRef(parentActive);
  if (parent.current !== parentActive) lifetime.activity++;
  parent.current = parentActive;
  const contextPort = useRef(addContext);
  contextPort.current = addContext;
  const runtime = getHostRuntimeStore();
  useHostRuntimeConnectionStatuses([...new Set(reviews.map((review) => review.target.serverId))]);
  useSessionStore((state) => state.sessions);
  const allowed = (target: BotsKnowledgeTarget) =>
    lifetime.alive &&
    parent.current &&
    hasBotsComposerTarget(dotsRepository.getSnapshot().data, target) &&
    supportsBotsKnowledge(target.serverId) &&
    useSessionStore
      .getState()
      .sessions[target.serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true;
  const scopePorts = {
    getClient: (serverId: string) => runtime.getClient(serverId),
    allowed,
    projectHint: (target: BotsKnowledgeTarget) =>
      useSessionStore.getState().sessions[target.serverId]?.workspaces.get(target.workspaceId)
        ?.projectId,
  };
  useEffect(() => {
    lifetime.alive = true;
    return () => {
      lifetime.alive = false;
      lifetime.generation++;
      lifetime.activity++;
      for (const review of retained.values()) review.model.close();
    };
  }, [lifetime, retained]);
  const close = useCallback(() => {
    lifetime.activity++;
    selected.current = null;
    setActive(null);
    lifetime.generation++;
  }, [lifetime]);
  const select = (key: string) => {
    lifetime.activity++;
    selected.current = key;
    setActive(key);
  };
  const connection = (serverId: string) => {
    const snapshot = runtime.getSnapshot(serverId);
    return JSON.stringify([
      snapshot?.clientGeneration,
      snapshot?.connectionEpoch,
      snapshot?.connectionStatus,
    ]);
  };
  const currentRecord = async (
    target: BotsKnowledgeTarget,
    kind: "memory" | "skill",
    source: SongSpecialistMemory | SongLearningProposal,
  ) => {
    if (!allowed(target)) throw new Error("SONG_KNOWLEDGE_DENIED");
    const result = await requestBotsKnowledge(target.serverId, {
      action: "snapshot",
      agentId: target.agentId,
    });
    if (
      !allowed(target) ||
      result.type !== "snapshot" ||
      result.snapshot.binding?.dotId !== target.dotId
    )
      throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
    const policy = result.snapshot.binding.policy;
    if (kind === "memory") {
      if (!policy.memory) throw new Error("SONG_KNOWLEDGE_DENIED");
      assertBotsReviewedMemory(
        target,
        source as SongSpecialistMemory,
        result.snapshot.memories.find((item) => item.id === source.id),
      );
    } else {
      if (!policy.learning || !policy.skillDelivery) throw new Error("SONG_KNOWLEDGE_DENIED");
      assertBotsReviewedSkill(
        target,
        source as SongLearningProposal,
        result.snapshot.proposals.find((item) => item.id === source.id),
      );
    }
  };
  const prepare = async (
    target: BotsKnowledgeTarget,
    kind: "memory" | "skill",
    source: SongSpecialistMemory | SongLearningProposal,
  ) => {
    const request = ++lifetime.generation;
    await currentRecord(target, kind, source);
    const scope = await resolveBotsReviewScope(target, scopePorts);
    if (request !== lifetime.generation) throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
    const identity =
      kind === "memory"
        ? (source as SongSpecialistMemory).revision
        : (source as SongLearningProposal).digest;
    const key = JSON.stringify([target, scope.projectId, scope.cwd, kind, source.id, identity]);
    // Every filesystem operation re-resolves the canonical target, not the previous picker selection.
    const guard = async () => {
      const bound = retained.get(key)?.scope ?? scope;
      if (selected.current !== key || runtime.getClient(target.serverId) !== bound.client)
        throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
      await currentRecord(target, kind, source);
      const fresh = await resolveBotsReviewScope(target, scopePorts);
      if (
        selected.current !== key ||
        fresh.client !== bound.client ||
        fresh.cwd !== bound.cwd ||
        fresh.projectId !== bound.projectId
      )
        throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
      return bound.client;
    };
    const withClient = async <T,>(operation: (client: DaemonClient) => Promise<T>) => {
      const epoch = lifetime.activity;
      const connected = connection(target.serverId);
      return runBotsReviewOperation(
        () =>
          lifetime.alive &&
          parent.current &&
          selected.current === key &&
          lifetime.activity === epoch &&
          connection(target.serverId) === connected,
        guard,
        operation,
      );
    };
    const previous = retained.get(key);
    if (previous) {
      if (previous.model.getState().busy) throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
      const replaced = previous.scope.client !== scope.client;
      previous.scope = scope;
      select(key);
      setReviews([...retained.values()]);
      if (replaced && previous.kind === "memory") {
        previous.model.configure({ active: false, client: null });
        previous.model.configure({
          active: true,
          client: previous.briefClient,
          conversationId: target.agentId,
          provider: scope.provider,
        });
      } else if (replaced && previous.kind === "skill") previous.model.back();
      if (previous.kind === "memory") {
        const epoch = lifetime.activity;
        await finishBotsMemoryStaging(
          previous.staging,
          () =>
            request === lifetime.generation &&
            selected.current === key &&
            lifetime.activity === epoch &&
            allowed(target),
        );
      }
      return;
    }
    select(key);
    let review: Review;
    if (kind === "memory") {
      const briefClient: ProjectMemoryClient = {
        listDirectory: (...args) => withClient((client) => client.listDirectory(...args)),
        readFile: (...args) => withClient((client) => client.readFile(...args)),
        writeFile: (...args) => withClient((client) => client.writeFile(...args)),
        createFileEntry: (...args) => withClient((client) => client.createFileEntry(...args)),
      };
      const model = openProjectMemory(scope.cwd);
      model.configure({
        active: true,
        client: briefClient,
        conversationId: target.agentId,
        provider: scope.provider,
      });
      // Keep this same scoped proxy on reconnect; it refuses a replaced client until explicit reopening.
      const staging: BotsMemoryStaging = {
        pending: true,
        memory: source as SongSpecialistMemory,
        model,
      };
      review = {
        key,
        target: { ...target },
        kind,
        scope,
        label: source.title,
        model,
        briefClient,
        staging,
      };
      retained.set(key, review);
      setReviews([...retained.values()]);
      const epoch = lifetime.activity;
      await finishBotsMemoryStaging(
        staging,
        () =>
          request === lifetime.generation &&
          selected.current === key &&
          lifetime.activity === epoch &&
          allowed(target),
      );
    } else {
      const port: SetupImportPort = {
        preview: async (input) => {
          if (input.projectId !== scope.projectId) throw new Error("SONG_KNOWLEDGE_DENIED");
          return withClient((client) => client.previewSetupImport(input));
        },
        apply: async (input, revision, acknowledgeScan) => {
          if (input.projectId !== scope.projectId) throw new Error("SONG_KNOWLEDGE_DENIED");
          return withClient((client) => client.applySetupImport(input, revision, acknowledgeScan));
        },
      };
      if (scope.client.getLastServerInfoMessage()?.features?.setupImport !== true)
        throw new Error("SONG_KNOWLEDGE_PROJECT_UNAVAILABLE");
      const model = openSetupImport(port);
      model.selectProject({ id: scope.projectId, name: scope.projectName });
      model.change("namespace", botsSkillNamespace(source.title));
      model.change(
        "source",
        `Bots reviewed proposal ${source.id}; digest ${(source as SongLearningProposal).digest}; conversation ${target.agentId}`,
      );
      model.change("text", (source as SongLearningProposal).content);
      review = { key, target: { ...target }, kind, scope, label: source.title, model, port };
      retained.set(key, review);
      setReviews([...retained.values()]);
    }
  };
  const sheets: ReactNode = reviews.map((review) => {
    const visible = parentActive && active === review.key;
    const connected =
      isHostRuntimeConnected(runtime.getSnapshot(review.target.serverId)) &&
      runtime.getClient(review.target.serverId) === review.scope.client &&
      allowed(review.target);
    return (
      <ReviewSheet
        key={review.key}
        review={review}
        visible={visible}
        active={visible && connected}
        onClose={close}
        contextPort={contextPort}
      />
    );
  });
  return {
    reviewProjectMemory: (target: BotsKnowledgeTarget, memory: SongSpecialistMemory) =>
      prepare(target, "memory", memory),
    prepareNewSkill: (target: BotsKnowledgeTarget, proposal: SongLearningProposal) =>
      prepare(target, "skill", proposal),
    sheets,
  };
}

function ReviewSheet({
  review,
  visible,
  active,
  onClose,
  contextPort,
}: {
  review: Review;
  visible: boolean;
  active: boolean;
  onClose(): void;
  contextPort: { current(target: BotsKnowledgeTarget, text: string): Promise<void> };
}) {
  const header = useMemo(
    () => ({
      title: review.kind === "memory" ? "Review project memory" : "Review new skill",
      subtitle: review.scope.projectName + " · " + review.target.serverId,
    }),
    [review.kind, review.scope.projectName, review.target.serverId],
  );
  const onUse = useCallback(
    (text: string) => contextPort.current(review.target, text),
    [contextPort, review.target],
  );
  return (
    <AdaptiveModalSheet keepMounted visible={visible} onClose={onClose} header={header}>
      <RetainedPanelActivity active={visible}>
        <Text>{review.label}</Text>
        <ReviewContent review={review} active={active} onUse={onUse} />
      </RetainedPanelActivity>
    </AdaptiveModalSheet>
  );
}

function ReviewContent({
  review,
  active,
  onUse,
}: {
  review: Review;
  active: boolean;
  onUse(text: string): Promise<void>;
}) {
  useEffect(() => {
    if (review.kind === "memory") review.model.setVisible(active);
    else if (!active) review.model.back();
  }, [review, active]);
  const useSelection = useCallback((selection: { text: string }) => onUse(selection.text), [onUse]);
  const projects = useMemo(
    () => [{ id: review.scope.projectId, name: review.scope.projectName }],
    [review.scope.projectId, review.scope.projectName],
  );
  if (review.kind === "memory")
    return <ProjectMemoryPanel model={review.model} applying={false} onUse={useSelection} />;
  return (
    <SetupImportSection
      scopeKey={review.key}
      computerName={review.target.serverId}
      projects={projects}
      model={review.model}
      port={review.port}
      available={active}
      authority={review.scope.client}
    />
  );
}
