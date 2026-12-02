import { randomUUID } from "node:crypto";
import {
  SongLearningRequestSchema,
  SongLearningResultSchema,
  type SongLearningRequest,
  type SongLearningResult,
  type SongSkillDeliverySnapshot,
  type SongLearningConfiguration,
  type SongPublishedSkill,
} from "@getpaseo/protocol/song-learning";
import type { BotsKnowledgeAccess } from "../knowledge/index.js";
import type {
  SongKnowledgeBinding,
  SongKnowledgeSnapshot,
} from "@getpaseo/protocol/song-knowledge";
import {
  BotsLearningError,
  BotsLearningStateSchema,
  type BotsLearningFailure,
  type BotsLearningPorts,
  type BotsLearningState,
} from "./contracts.js";
import {
  learningHash as hash,
  publishedSkillDigest as skillDigest,
  publicationFiles,
  skillFileDigest,
} from "./bundle.js";
function fail(code: BotsLearningFailure): never {
  throw new BotsLearningError(code);
}
const identity = (binding: SongKnowledgeBinding) =>
  JSON.stringify([binding.agentId, binding.dotId, binding.revision, binding.pageBindingRevision]);
const snapshotDigest = (snapshot: Omit<SongSkillDeliverySnapshot, "digest">) => hash(snapshot);

/** Reviewed metadata and immutable delivery only. Agents, models, schedules and filesystem retain their owners. */
export class BotsLearningService {
  private tail: Promise<unknown> = Promise.resolve();
  private publicationGeneration = Symbol();
  constructor(private readonly ports: BotsLearningPorts) {}

  private async authorize(
    access: BotsKnowledgeAccess,
    agentId: string,
    signal?: AbortSignal,
  ): Promise<SongKnowledgeSnapshot & { binding: SongKnowledgeBinding }> {
    if (signal?.aborted) fail("SONG_LEARNING_CANCELLED");
    if (!(await access.authorize()) || (access.actor === "agent" && access.agentId !== agentId))
      fail("SONG_LEARNING_DENIED");
    if (access.actor === "agent") await this.ports.assertRuntimeAllowed?.(agentId, access.ownerId);
    let result;
    try {
      result = await this.ports.knowledge.service.execute(
        access,
        { action: "snapshot", agentId },
        signal,
      );
    } catch {
      fail(signal?.aborted ? "SONG_LEARNING_CANCELLED" : "SONG_LEARNING_DENIED");
    }
    if (result.type !== "snapshot" || !result.snapshot.binding || !(await access.authorize()))
      fail("SONG_LEARNING_DENIED");
    try {
      await this.ports.knowledge.service.assertCurrentBinding(
        access,
        agentId,
        result.snapshot.binding,
        signal,
      );
    } catch {
      fail(signal?.aborted ? "SONG_LEARNING_CANCELLED" : "SONG_LEARNING_DENIED");
    }
    if (signal?.aborted) fail("SONG_LEARNING_CANCELLED");
    return result.snapshot as SongKnowledgeSnapshot & { binding: SongKnowledgeBinding };
  }

  private async load(ownerId: string): Promise<BotsLearningState> {
    const raw = await this.ports.persistence.load(ownerId);
    const parsed = BotsLearningStateSchema.safeParse(
      raw ?? { version: 1, configurations: [], skills: [], snapshots: [] },
    );
    if (!parsed.success || Buffer.byteLength(JSON.stringify(parsed.data)) > 16 * 1024 * 1024)
      fail("SONG_LEARNING_UNAVAILABLE");
    const state = parsed.data;
    for (const rows of [
      state.configurations.map((row) => row.dotId),
      state.skills.map((row) => row.id),
      state.snapshots.map((row) => row.id),
    ])
      if (new Set(rows).size !== rows.length) fail("SONG_LEARNING_UNAVAILABLE");
    for (const skill of state.skills) {
      if (skill.digest !== skillDigest(skill)) fail("SONG_LEARNING_UNAVAILABLE");
      if (skill.files?.length) {
        let files;
        try {
          files = publicationFiles(
            skill.content,
            skill.files.map(({ path, content }) => ({ path, content })),
          ).slice(1);
        } catch {
          fail("SONG_LEARNING_UNAVAILABLE");
        }
        if (JSON.stringify(files) !== JSON.stringify(skill.files))
          fail("SONG_LEARNING_UNAVAILABLE");
      }
    }
    for (const snapshot of state.snapshots) {
      const { digest, skillIds, runToken: _runToken, ...body } = snapshot;
      const skills = skillIds.map((id) =>
        state.skills.find((skill) => skill.id === id && skill.dotId === snapshot.dotId),
      );
      if (
        skills.some((skill) => !skill) ||
        digest !==
          snapshotDigest({
            ...body,
            skills: skills.map((skill) => Object.assign({}, skill!, { withdrawn: false })),
          })
      )
        fail("SONG_LEARNING_UNAVAILABLE");
    }
    return state;
  }

  execute(
    access: BotsKnowledgeAccess,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<SongLearningResult> {
    const operation = this.tail.then(async () => {
      // Authenticate before parsing or reading persisted evidence.
      if (!access || !(await access.authorize())) fail("SONG_LEARNING_DENIED");
      const parsed = SongLearningRequestSchema.safeParse(input);
      if (!parsed.success) fail("SONG_LEARNING_INVALID");
      const request = parsed.data;
      const knowledge = await this.authorize(access, request.agentId, signal);
      const key = identity(knowledge.binding);
      const current = async () => {
        const next = await this.authorize(access, request.agentId, signal);
        if (identity(next.binding) !== key) fail("SONG_LEARNING_STALE_SNAPSHOT");
        return next;
      };
      const state = await this.load(access.ownerId);
      await current();
      const commit = async (result: SongLearningResult) => {
        await current();
        const clean = BotsLearningStateSchema.safeParse(state);
        if (!clean.success || Buffer.byteLength(JSON.stringify(state)) > 16 * 1024 * 1024)
          fail("SONG_LEARNING_LIMIT");
        this.publicationGeneration = Symbol();
        await this.ports.persistence.save(access.ownerId, clean.data);
        await current();
        return SongLearningResultSchema.parse(result);
      };
      const result = await this.apply(state, access, request, knowledge, current, commit);
      await current();
      return SongLearningResultSchema.parse(result);
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }

  private configuration(state: BotsLearningState, dotId: string): SongLearningConfiguration {
    return (
      state.configurations.find((row) => row.dotId === dotId) ?? {
        dotId,
        revision: 0,
        learningAgentId: null,
        model: null,
        scheduleId: null,
      }
    );
  }
  private owner(access: BotsKnowledgeAccess) {
    if (access.actor !== "owner") fail("SONG_LEARNING_DENIED");
  }

  private async apply(
    state: BotsLearningState,
    access: BotsKnowledgeAccess,
    request: SongLearningRequest,
    knowledge: SongKnowledgeSnapshot & { binding: SongKnowledgeBinding },
    current: () => Promise<SongKnowledgeSnapshot & { binding: SongKnowledgeBinding }>,
    commit: (result: SongLearningResult) => Promise<SongLearningResult>,
  ): Promise<SongLearningResult> {
    const binding = knowledge.binding;
    if (request.action === "status") {
      this.owner(access);
      const configuration = this.configuration(state, binding.dotId);
      const schedule =
        configuration.scheduleId && configuration.learningAgentId
          ? ((await this.ports.readSchedule?.(
              access,
              configuration.scheduleId,
              configuration.learningAgentId,
            )) ?? null)
          : null;
      return {
        type: "status",
        configuration,
        skills: state.skills.filter((row) => row.dotId === binding.dotId),
        schedule,
      };
    }
    if (request.action === "configure")
      return this.configure(state, access, request, binding, current, commit);
    if (request.action === "publish" || request.action === "preview_publication")
      return this.publish(state, access, request, knowledge, commit);
    if (request.action === "withdraw") {
      this.owner(access);
      const skill = state.skills.find(
        (row) => row.id === request.skillId && row.dotId === binding.dotId,
      );
      if (!skill) fail("SONG_LEARNING_NOT_FOUND");
      if (skill.digest !== request.expectedDigest) fail("SONG_LEARNING_REVIEW_CHANGED");
      skill.withdrawn = true;
      return commit({ type: "published", skill });
    }
    if (request.action === "prepare_delivery") {
      if (!binding.policy.skillDelivery) return { type: "delivery", snapshot: null };
      const body = {
        id: (this.ports.newId ?? randomUUID)(),
        agentId: request.agentId,
        dotId: binding.dotId,
        bindingRevision: binding.revision,
        pageBindingRevision: binding.pageBindingRevision,
        skills: structuredClone(
          state.skills.filter((row) => row.dotId === binding.dotId && !row.withdrawn),
        ),
        createdAt: (this.ports.now ?? Date.now)(),
      };
      const snapshot = { ...body, digest: snapshotDigest(body) };
      const { skills, ...index } = snapshot;
      state.snapshots = [
        ...state.snapshots.slice(-511),
        { ...index, skillIds: skills.map((skill) => skill.id) },
      ];
      return commit({ type: "delivery", snapshot });
    }
    return this.readDelivery(state, request, binding);
  }

  private async publish(
    state: BotsLearningState,
    access: BotsKnowledgeAccess,
    request: Extract<SongLearningRequest, { action: "publish" | "preview_publication" }>,
    knowledge: SongKnowledgeSnapshot & { binding: SongKnowledgeBinding },
    commit: (result: SongLearningResult) => Promise<SongLearningResult>,
  ): Promise<SongLearningResult> {
    const binding = knowledge.binding;
    this.owner(access);
    if (!binding.policy.learning) fail("SONG_LEARNING_DENIED");
    const proposal = knowledge.proposals.find((row) => row.id === request.proposalId);
    if (!proposal || proposal.kind !== "skill" || proposal.decision !== "approved")
      fail("SONG_LEARNING_DENIED");
    if (proposal.digest !== request.expectedDigest) fail("SONG_LEARNING_REVIEW_CHANGED");
    const files = publicationFiles(proposal.content, request.files);
    const body = {
      dotId: binding.dotId,
      proposalId: proposal.id,
      proposalDigest: proposal.digest,
      name: proposal.title,
      content: proposal.content,
      ...(files.length > 1 ? { files: files.slice(1) } : {}),
    };
    const digest = skillDigest(body);
    if (request.action === "preview_publication")
      return {
        type: "publication-preview",
        preview: {
          proposalId: proposal.id,
          proposalDigest: proposal.digest,
          name: proposal.title,
          files,
          bundleDigest: digest,
        },
      };
    if (
      (request.files?.length && !request.expectedBundleDigest) ||
      (request.expectedBundleDigest && request.expectedBundleDigest !== digest)
    )
      fail("SONG_LEARNING_REVIEW_CHANGED");
    const existing = state.skills.find(
      (row) => row.dotId === binding.dotId && row.proposalId === proposal.id,
    );
    if (existing) {
      if (existing.digest !== digest) fail("SONG_LEARNING_REVIEW_CHANGED");
      return { type: "published", skill: existing };
    }
    if (state.skills.filter((row) => row.dotId === binding.dotId).length >= 64)
      fail("SONG_LEARNING_LIMIT");
    const skill = {
      ...body,
      id: (this.ports.newId ?? randomUUID)(),
      digest,
      publishedAt: (this.ports.now ?? Date.now)(),
      withdrawn: false,
    };
    state.skills.push(skill);
    return commit({ type: "published", skill });
  }

  private readDelivery(
    state: BotsLearningState,
    request: Extract<SongLearningRequest, { action: "load_skill" | "read_skill_file" }>,
    binding: SongKnowledgeBinding,
  ): SongLearningResult {
    if (!binding.policy.skillDelivery) fail("SONG_LEARNING_DENIED");
    const snapshot = state.snapshots.find(
      (row) =>
        row.id === request.snapshotId &&
        row.agentId === request.agentId &&
        row.dotId === binding.dotId,
    );
    if (
      !snapshot ||
      snapshot.bindingRevision !== binding.revision ||
      snapshot.pageBindingRevision !== binding.pageBindingRevision
    )
      fail("SONG_LEARNING_STALE_SNAPSHOT");
    const skill = snapshot.skillIds.includes(request.skillId)
      ? state.skills.find((row) => row.id === request.skillId && row.dotId === binding.dotId)
      : undefined;
    // Withdrawal revokes even an already-issued snapshot before content leaves the host.
    if (
      !skill ||
      !state.skills.some(
        (row) => row.id === skill.id && !row.withdrawn && row.digest === skill.digest,
      )
    )
      fail("SONG_LEARNING_NOT_FOUND");
    if (request.action === "load_skill") return { type: "skill", snapshotId: snapshot.id, skill };
    const file =
      request.path === "SKILL.md"
        ? { path: "SKILL.md", content: skill.content, digest: skillFileDigest(skill.content) }
        : skill.files?.find((row) => row.path === request.path);
    if (!file) fail("SONG_LEARNING_NOT_FOUND");
    return {
      type: "file",
      snapshotId: snapshot.id,
      skillId: skill.id,
      ...file,
    };
  }

  private async configure(
    state: BotsLearningState,
    access: BotsKnowledgeAccess,
    request: Extract<SongLearningRequest, { action: "configure" }>,
    binding: SongKnowledgeBinding,
    current: () => Promise<unknown>,
    commit: (result: SongLearningResult) => Promise<SongLearningResult>,
  ): Promise<SongLearningResult> {
    this.owner(access);
    const previous = this.configuration(state, binding.dotId);
    if (request.expectedRevision !== previous.revision) fail("SONG_LEARNING_CONFLICT");
    if (
      Boolean(request.learningAgentId) !== Boolean(request.model) ||
      (request.scheduleId && !request.learningAgentId)
    )
      fail("SONG_LEARNING_INVALID");
    if (request.learningAgentId && request.model) {
      if (
        request.learningAgentId === request.agentId ||
        !this.ports.validateLearningAgent ||
        !(await this.ports.validateLearningAgent(access, request.learningAgentId, request.model))
      )
        fail("SONG_LEARNING_DENIED");
      const learner = await this.authorize(access, request.learningAgentId);
      if (
        learner.binding.dotId !== binding.dotId ||
        !learner.binding.policy.learning ||
        !learner.binding.enrollment.enabled
      )
        fail("SONG_LEARNING_DENIED");
      await current();
    }
    if (request.scheduleId && request.learningAgentId) {
      const schedule = await this.ports.readSchedule?.(
        access,
        request.scheduleId,
        request.learningAgentId,
      );
      if (!schedule || schedule.id !== request.scheduleId) fail("SONG_LEARNING_DENIED");
      await current();
    }
    const configuration = {
      dotId: binding.dotId,
      revision: previous.revision + 1,
      learningAgentId: request.learningAgentId,
      model: request.model,
      scheduleId: request.scheduleId,
    };
    state.configurations = [
      ...state.configurations.filter((row) => row.dotId !== binding.dotId),
      configuration,
    ];
    return commit({ type: "configuration", configuration });
  }

  /** Invoke before canonical provider execution when delivery is requested; errors must abort that turn. */
  async readPublishedVersion(access: BotsKnowledgeAccess, agentId: string, skillId: string) {
    if (!(await access.authorize()) || access.actor !== "owner") fail("SONG_LEARNING_DENIED");
    const result = await this.execute(access, { action: "status", agentId });
    if (result.type !== "status") fail("SONG_LEARNING_UNAVAILABLE");
    const skill = result.skills.find((row) => row.id === skillId);
    await this.authorize(access, agentId);
    return skill ? structuredClone(skill) : null;
  }

  /** Owner mutation proof, not an observer of external file edits or a synchronous Knowledge binding proof. */
  async readPublishedVersionProof(
    access: BotsKnowledgeAccess,
    agentId: string,
    skillId: string,
  ): Promise<{ skill: SongPublishedSkill; current(): boolean } | null> {
    const generation = this.publicationGeneration;
    const skill = await this.readPublishedVersion(access, agentId, skillId);
    if (!skill || generation !== this.publicationGeneration) return null;
    return { skill, current: () => generation === this.publicationGeneration };
  }

  /** Exact historical delivery metadata for authorized outcome evidence; never delivers withdrawn text. */
  async inspectDeliveryMetadata(access: BotsKnowledgeAccess, agentId: string, snapshotId: string) {
    const before = await this.authorize(access, agentId);
    if (access.actor !== "owner") fail("SONG_LEARNING_DENIED");
    const state = await this.load(access.ownerId);
    const snapshot = state.snapshots.find(
      (row) =>
        row.id === snapshotId && row.agentId === agentId && row.dotId === before.binding.dotId,
    );
    const current = await this.authorize(access, agentId);
    if (identity(current.binding) !== identity(before.binding))
      fail("SONG_LEARNING_STALE_SNAPSHOT");
    if (
      !snapshot ||
      snapshot.bindingRevision !== current.binding.revision ||
      snapshot.pageBindingRevision !== current.binding.pageBindingRevision
    )
      fail("SONG_LEARNING_STALE_SNAPSHOT");
    const skills = snapshot.skillIds.map((id) =>
      state.skills.find((row) => row.id === id && row.dotId === current.binding.dotId),
    );
    if (skills.some((row) => !row)) fail("SONG_LEARNING_UNAVAILABLE");
    return {
      id: snapshot.id,
      agentId,
      digest: snapshot.digest,
      skills: skills.map((row) => ({
        id: row!.id,
        version: String(row!.publishedAt),
        digest: row!.digest,
        withdrawn: row!.withdrawn,
      })),
    };
  }

  /** No latest/timestamp fallback: only snapshots bound by the host's canonical turn admission. */
  async readRunDeliveryMetadata(access: BotsKnowledgeAccess, agentId: string, runToken: string) {
    const binding = await this.authorize(access, agentId);
    if (access.actor !== "owner") fail("SONG_LEARNING_DENIED");
    const state = await this.load(access.ownerId);
    const selected = state.snapshots.filter(
      (row) =>
        row.agentId === agentId && row.dotId === binding.binding.dotId && row.runToken === runToken,
    );
    const results = [];
    for (const row of selected)
      results.push(await this.inspectDeliveryMetadata(access, agentId, row.id));
    await this.authorize(access, agentId);
    return results;
  }

  /** Invoke before canonical provider execution when delivery is requested; errors must abort that turn. */
  async prepareTurn(
    access: BotsKnowledgeAccess,
    agentId: string,
    signal?: AbortSignal,
    runToken?: string,
  ) {
    await this.ports.assertRuntimeAllowed?.(agentId, access.ownerId);
    const result = await this.execute(access, { action: "prepare_delivery", agentId }, signal);
    if (result.type !== "delivery") fail("SONG_LEARNING_UNAVAILABLE");
    if (result.snapshot && runToken !== undefined) {
      if (!runToken || runToken.length > 200) fail("SONG_LEARNING_INVALID");
      const snapshotId = result.snapshot.id;
      const bind = this.tail.then(async () => {
        const before = await this.authorize(access, agentId, signal);
        const state = await this.load(access.ownerId);
        const snapshot = state.snapshots.find(
          (row) =>
            row.id === snapshotId && row.agentId === agentId && row.dotId === before.binding.dotId,
        );
        if (!snapshot || (snapshot.runToken && snapshot.runToken !== runToken))
          fail("SONG_LEARNING_STALE_SNAPSHOT");
        snapshot.runToken = runToken;
        const current = await this.authorize(access, agentId, signal);
        if (identity(current.binding) !== identity(before.binding))
          fail("SONG_LEARNING_STALE_SNAPSHOT");
        this.publicationGeneration = Symbol();
        await this.ports.persistence.save(access.ownerId, BotsLearningStateSchema.parse(state));
        await this.authorize(access, agentId, signal);
        return undefined;
      });
      this.tail = bind.catch(() => undefined);
      await bind;
    }
    return result.snapshot;
  }

  /** Trusted knowledge-host hook; deliberately does not recurse into BotsKnowledgeService. */
  async isConfiguredCollector(access: BotsKnowledgeAccess, learningAgentId: string, dotId: string) {
    if (
      !(await access.authorize()) ||
      (access.actor === "agent" && access.agentId !== learningAgentId)
    )
      return false;
    await this.ports.assertRuntimeAllowed?.(learningAgentId, access.ownerId);
    const state = await this.load(access.ownerId);
    const config = this.configuration(state, dotId);
    if (
      config.learningAgentId !== learningAgentId ||
      !config.model ||
      !this.ports.validateLearningAgent
    )
      return false;
    return (
      (await this.ports.validateLearningAgent(access, learningAgentId, config.model)) &&
      (await access.authorize())
    );
  }
}
