import { createHash } from "node:crypto";
import {
  SongResearchRequestSchema,
  SongResearchResultSchema,
  type SongResearchRequest,
  type SongResearchResult,
  type SongResearchTarget,
  type SongResearchStatus,
  type SongResearchStamp,
} from "@getpaseo/protocol/song-research";
import type { SongKnowledgeSnapshot } from "@getpaseo/protocol/song-knowledge";
import { readParallelResearch } from "../../../../integrations/parallel/index.js";
import { publicPageWait } from "../../../../integrations/public-pages/index.js";
import {
  BotsResearchRunnerError,
  type BotsResearchAccess,
  type BotsResearchRunnerPorts,
} from "./contracts.js";
import { groundBotsResearch } from "./ground.js";

type Run = Extract<SongResearchRequest, { action: "run" }>;
interface Active {
  ownerId: string;
  target: SongResearchTarget;
  digest: string;
  controller: AbortController;
  promise: Promise<SongResearchResult>;
}
const targetKey = (target: SongResearchTarget) =>
  JSON.stringify([target.serverId, target.agentId, target.dotId, target.workspaceId]);
function fail(code: string): never {
  throw new BotsResearchRunnerError(code);
}
const wait = <T>(promise: Promise<T>, signal?: AbortSignal) =>
  publicPageWait(promise, signal ?? AbortSignal.timeout(15000));

/** One-shot composition of existing knowledge, MCP and no-tool provider owners. */
export class BotsResearchRunner {
  private readonly running = new Map<string, Active>();
  private disposed = false;
  constructor(private readonly ports: BotsResearchRunnerPorts) {}

  private async authorize(access: BotsResearchAccess, signal?: AbortSignal) {
    const allowed =
      access.actor === "owner" && access.current() && (await wait(access.authorize(), signal));
    if (this.disposed || signal?.aborted) fail("SONG_RESEARCH_CANCELLED");
    if (!allowed || !access.current()) fail("SONG_RESEARCH_DENIED");
  }
  private async snapshot(
    access: BotsResearchAccess,
    target: SongResearchTarget,
    signal?: AbortSignal,
  ): Promise<SongKnowledgeSnapshot> {
    await this.authorize(access, signal);
    if (target.serverId !== this.ports.serverId) fail("SONG_RESEARCH_DENIED");
    const scope = await wait(this.ports.agentScope(target.agentId), signal);
    await this.authorize(access, signal);
    if (!scope || scope.workspaceId !== target.workspaceId) fail("SONG_RESEARCH_DENIED");
    const result = await wait(
      this.ports.knowledge.service.execute(
        access,
        { action: "snapshot", agentId: target.agentId },
        signal,
      ),
      signal,
    );
    await this.authorize(access, signal);
    if (result.type !== "snapshot" || result.snapshot.binding?.dotId !== target.dotId)
      fail("SONG_RESEARCH_DENIED");
    return result.snapshot;
  }
  private async status(
    access: BotsResearchAccess,
    target: SongResearchTarget,
    signal?: AbortSignal,
  ): Promise<SongResearchStatus> {
    const snapshot = await this.snapshot(access, target, signal);
    const configuration = await wait(this.ports.configuration(), signal);
    await this.authorize(access, signal);
    if (!this.ports.configurationCurrent(configuration.revision)) fail("SONG_RESEARCH_CHANGED");
    return {
      type: "status",
      target: {
        serverId: target.serverId,
        agentId: target.agentId,
        dotId: target.dotId,
        workspaceId: target.workspaceId,
      },
      stamp: {
        bindingRevision: snapshot.binding!.revision,
        pageBindingRevision: snapshot.binding!.pageBindingRevision,
        knowledgeGeneration: snapshot.generation,
        configurationRevision: configuration.revision,
      },
      researchAllowed: snapshot.binding!.policy.research,
      memoryAllowed: snapshot.binding!.policy.memory,
      models: configuration.models,
      searchServers: configuration.searchServers,
    };
  }
  async request(
    access: BotsResearchAccess,
    raw: unknown,
    signal?: AbortSignal,
  ): Promise<SongResearchResult> {
    // Do not parse caller input or resolve a configured external service before owner admission.
    await this.authorize(access, signal);
    const parsed = SongResearchRequestSchema.safeParse(raw);
    if (!parsed.success) fail("SONG_RESEARCH_INVALID");
    const request = parsed.data;
    if (request.action === "status")
      return SongResearchResultSchema.parse(await this.status(access, request, signal));
    if (request.action === "cancel") {
      await this.snapshot(access, request, signal);
      const active = this.running.get(request.runId);
      if (
        active &&
        (active.ownerId !== access.ownerId || targetKey(active.target) !== targetKey(request))
      )
        fail("SONG_RESEARCH_DENIED");
      active?.controller.abort();
      return { type: "cancelled", runId: request.runId };
    }
    const digest = createHash("sha256").update(JSON.stringify(request)).digest("hex");
    const existing = this.running.get(request.runId);
    if (existing) {
      if (existing.ownerId !== access.ownerId || existing.digest !== digest)
        fail("SONG_RESEARCH_RUN_ALREADY_USED");
      await this.snapshot(access, request, signal);
      const result = await wait(existing.promise, signal);
      await this.snapshot(access, request, signal);
      return result;
    }
    if (this.running.size >= 4) fail("SONG_RESEARCH_BUSY");
    const controller = new AbortController();
    const lifetime = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(180000),
      ...(signal ? [signal] : []),
    ]);
    const promise = this.run(access, request, lifetime).finally(() =>
      this.running.delete(request.runId),
    );
    this.running.set(request.runId, {
      ownerId: access.ownerId,
      target: request,
      digest,
      controller,
      promise,
    });
    return promise;
  }
  private async check(
    access: BotsResearchAccess,
    request: Run,
    signal: AbortSignal,
    lease: Awaited<ReturnType<BotsResearchRunnerPorts["beginOperation"]>>,
  ) {
    const status = await this.status(access, request, signal);
    await lease.assertCurrent();
    this.assertSynchronous(access, signal, request.stamp);
    if (
      JSON.stringify(status.stamp) !== JSON.stringify(request.stamp) ||
      !status.researchAllowed ||
      (request.input.includeMemories && !status.memoryAllowed)
    )
      fail("SONG_RESEARCH_CHANGED");
    if (
      !status.models.some(
        (row) => row.provider === request.provider && row.model === request.model,
      ) ||
      !status.searchServers.some((row) => row.name === request.searchServer)
    )
      fail("SONG_RESEARCH_CHANGED");
    // The agent boundary enforces current nonempty host page grants and current enrollment.
    const agentAccess = await wait(this.ports.knowledge.resolveAccess(request.agentId), signal);
    if (
      !agentAccess ||
      agentAccess.ownerId !== access.ownerId ||
      agentAccess.agentId !== request.agentId
    )
      fail("SONG_RESEARCH_DENIED");
    const agent = await wait(
      this.ports.knowledge.service.execute(
        agentAccess,
        { action: "snapshot", agentId: request.agentId },
        signal,
      ),
      signal,
    );
    await this.authorize(access, signal);
    await lease.assertCurrent();
    this.assertSynchronous(access, signal, request.stamp);
    if (
      agent.type !== "snapshot" ||
      agent.snapshot.binding?.dotId !== request.dotId ||
      agent.snapshot.binding.revision !== request.stamp.bindingRevision ||
      agent.snapshot.binding.pageBindingRevision !== request.stamp.pageBindingRevision ||
      agent.snapshot.generation !== request.stamp.knowledgeGeneration ||
      !agent.snapshot.binding.policy.research
    )
      fail("SONG_RESEARCH_CHANGED");
    return agent.snapshot;
  }
  private assertSynchronous(
    access: BotsResearchAccess,
    signal: AbortSignal,
    stamp: SongResearchStamp,
  ) {
    if (this.disposed || signal.aborted) fail("SONG_RESEARCH_CANCELLED");
    if (!access.current()) fail("SONG_RESEARCH_DENIED");
    if (!this.ports.configurationCurrent(stamp.configurationRevision))
      fail("SONG_RESEARCH_CHANGED");
  }
  private async run(
    access: BotsResearchAccess,
    request: Run,
    signal: AbortSignal,
  ): Promise<SongResearchResult> {
    const lease = await this.ports.beginOperation(request.agentId, signal);
    const combined = AbortSignal.any([signal, lease.signal]);
    const sync = () => this.assertSynchronous(access, combined, request.stamp);
    try {
      await this.check(access, request, combined, lease);
      await this.ports.reserveRun(access.ownerId, request.runId);
      await this.check(access, request, combined, lease);
      const authorized = async () => {
        await this.check(access, request, combined, lease);
      };
      const search = this.ports.search(
        request.searchServer,
        request.stamp.configurationRevision,
        request,
      );
      const evidence = await readParallelResearch(
        { ...request.input, sessionId: request.runId },
        {
          call: async (name, args, check, callSignal) => {
            await authorized();
            check();
            const result = await search.call(name, args, check, callSignal);
            await authorized();
            check();
            return result;
          },
        },
        sync,
        combined,
      );
      const snapshot = await this.check(access, request, combined, lease);
      const memories = request.input.includeMemories
        ? snapshot.memories
            .filter((row) => row.enabled && !row.deleted)
            .slice(0, 32)
            .map((row) => `${row.title}\n${row.text}`)
            .join("\n\n")
            .slice(0, 24000)
        : null;
      const grounded = await groundBotsResearch(
        {
          provider: request.provider,
          model: request.model,
          topic: request.input.topic,
          sources: evidence.sources,
          memories,
        },
        this.ports.source(sync),
        combined,
      );
      await authorized();
      const limitations = [...evidence.limitations, ...grounded.limitations].slice(0, 12);
      const saved = await this.ports.knowledge.service.execute(
        access,
        {
          action: "record_research",
          agentId: request.agentId,
          requestId: request.runId,
          generation: request.stamp.knowledgeGeneration,
          draft: {
            title: request.input.topic.slice(0, 160),
            query: request.input.topic,
            brief: grounded.brief,
            sources: evidence.sources.map((source) => ({
              title: source.title,
              url: source.url,
              excerpt: source.text.slice(0, 4000),
            })),
            status: evidence.limitations.length ? "partial" : "complete",
            limitations,
            errorCode: null,
          },
        },
        combined,
      );
      await authorized();
      if (saved.type !== "capture") fail("SONG_RESEARCH_UNAVAILABLE");
      return SongResearchResultSchema.parse({
        type: "completed",
        runId: request.runId,
        provider: request.provider,
        model: request.model,
        capture: saved.capture,
      });
    } finally {
      lease.release();
    }
  }
  invalidateAgent(agentId: string) {
    for (const active of this.running.values())
      if (active.target.agentId === agentId) active.controller.abort();
  }
  dispose() {
    this.disposed = true;
    for (const active of this.running.values()) active.controller.abort();
  }
}
