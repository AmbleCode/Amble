import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import type { ProviderOverride } from "@amble/protocol/provider-config";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";
import { buildProviderRegistry } from "../provider-registry.js";
import { ProviderSnapshotManager } from "../provider-snapshot-manager.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CodexAppServerClient } from "./codex/app-server-transport.js";
import { createCodexContinuationResolver } from "./codex/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// Explicit opt-in: this uses two existing native logins and makes five live turns.
// It never copies credentials or opens an existing personal conversation.
test.runIf(process.env.AMBLE_CODEX_LIVE_ACCOUNT_SWITCH === "1")(
  "two signed-in accounts continue the same conversation across switches and restart",
  async () => {
    const configPath =
      process.env.AMBLE_CODEX_ACCOUNT_CONFIG ?? path.join(homedir(), ".amble/config.json");
    const config = JSON.parse(await readFile(configPath, "utf8")) as {
      agents: { providers: Record<string, ProviderOverride> };
    };
    const accounts = Object.entries(config.agents.providers).filter(
      ([id, profile]) =>
        id.startsWith("cli-account-") &&
        profile.extends === "codex" &&
        profile.enabled === true &&
        profile.env?.CODEX_HOME,
    );
    expect(accounts, "exactly two enabled managed Codex accounts are required").toHaveLength(2);
    const [accountA, accountB] = accounts;
    const homes = accounts.map(([, profile]) => profile.env!.CODEX_HOME!);
    expect(new Set(homes).size, "accounts must have separate native homes").toBe(2);
    const root = await createTempDir("amble-codex-live-switch-", { cleanup: "manual" });
    const logger = createTestLogger();
    const definitions = buildProviderRegistry(logger, {
      providerOverrides: Object.fromEntries(accounts),
      codexAccountRoot: path.dirname(homes[0]),
    });
    const clients = Object.fromEntries(
      accounts.map(([id]) => [id, definitions[id].createClient(logger)]),
    );
    const snapshots = new ProviderSnapshotManager({
      logger,
      providerOverrides: Object.fromEntries(accounts),
      codexAccountRoot: path.dirname(homes[0]),
      extraClients: clients,
    });
    const state = snapshots.getAgentManagerProviderState();
    const providerDefinitions = Object.fromEntries(
      accounts.map(([id]) => [id, state.providerDefinitions[id]!]),
    );
    const storagePath = path.join(root, "agents");
    let storage = new AgentStorage(storagePath, logger);
    const makeManager = () =>
      new AgentManager({ clients, providerDefinitions, registry: storage, logger });
    let manager = makeManager();
    const originalRequest = CodexAppServerClient.prototype.request;
    const identities = new WeakMap<CodexAppServerClient, string>();
    const requestCounts = { turns: 0, resumes: 0 };
    let probeMs = 0;
    let latestIdentity: string | undefined;
    const turnIdentities: string[] = [];
    const hash = (value: string) => createHash("sha256").update(value).digest("hex");
    const requestSpy = vi
      .spyOn(CodexAppServerClient.prototype, "request")
      .mockImplementation(async function (this: CodexAppServerClient, method, params, timeout) {
        if (["thread/start", "thread/resume", "turn/start"].includes(method)) {
          if (!identities.has(this)) {
            const started = performance.now();
            const account = (await originalRequest.call(
              this,
              "account/read",
              { refreshToken: false },
              15_000,
            )) as { account: { type: string } | null };
            expect(account.account?.type, "native ChatGPT login must be active").toBe("chatgpt");
            const limits = (await originalRequest.call(
              this,
              "account/rateLimits/read",
              {},
              15_000,
            )) as { accountId?: string | null };
            expect(limits.accountId, "backend account identity must be verifiable").toBeTruthy();
            identities.set(this, hash(limits.accountId!));
            probeMs += performance.now() - started;
          }
          latestIdentity = identities.get(this);
          if (method === "thread/resume") requestCounts.resumes++;
          if (method === "turn/start") {
            requestCounts.turns++;
            turnIdentities.push(latestIdentity!);
          }
        }
        try {
          return await originalRequest.call(this, method, params, timeout);
        } catch (error) {
          if (method === "thread/resume") {
            let diagnostic = error instanceof Error ? error.message : String(error);
            for (const sensitive of [...homes, root, homedir()])
              diagnostic = diagnostic.replaceAll(sensitive, "[redacted]");
            diagnostic = diagnostic.replace(
              /Bearer\s+\S+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
              "[redacted]",
            );
            console.log("Native resume diagnostic:", diagnostic.slice(0, 800));
          }
          throw error;
        }
      });
    const receipt: Record<string, unknown> = {
      startedAt: new Date().toISOString(),
      scope: "production source registry/manager/adapter; native CLI and live ChatGPT accounts",
      installedUiAcceptance: false,
      passed: false,
      checks: [],
    };
    const checks = receipt.checks as Array<Record<string, unknown>>;
    const managedIds: string[] = [];
    const handles: Array<NonNullable<ReturnType<AgentManager["getAgent"]>>["persistence"]> = [];
    try {
      const catalogs = await Promise.all(
        accounts.map(([id]) => clients[id].fetchCatalog({ scope: "global", force: true })),
      );
      const shared = catalogs[0].models.filter(
        (candidate) =>
          candidate.isSelectable !== false &&
          catalogs[1].models.some(
            (other) => other.id === candidate.id && other.isSelectable !== false,
          ),
      );
      const model = shared.find((candidate) => candidate.isDefault)?.id ?? shared[0]?.id;
      expect(model, "both accounts must offer a shared model").toBeTruthy();
      receipt.model = model;
      const created = await manager.createAgent(
        {
          provider: accountA[0],
          cwd: root,
          model,
          modeId: "read-only",
          providerOptions: { web_search: "disabled" },
          systemPrompt:
            "This is a short context-retention test. Reply with only the requested text. Never use tools, files, shell commands, or external services.",
        },
        undefined,
        { workspaceId: undefined },
      );
      managedIds.push(created.id);
      const markerA = randomUUID();
      const markerB = randomUUID();
      const promptA = `Remember the first marker ${markerA} for this conversation. Reply exactly ACK.`;
      const promptB = `Reply with the first marker from our earlier conversation, then a space, then ACK. Remember the second marker ${markerB}.`;
      const recall =
        "Reply with the first marker, a space, and the second marker from our earlier conversation. Do not use tools.";
      const first = await manager.runAgent(created.id, promptA);
      expect(first.finalText.trim()).toBe("ACK");
      let threadId = first.sessionId;
      const accountIdentityA = latestIdentity!;
      checks.push({ check: "account A live turn", passed: true });
      const switchTo = async (id: string, direction: string) => {
        const before = { ...requestCounts };
        const previousHandle = manager.getAgent(created.id)!.persistence!;
        handles.push(previousHandle);
        const previousProbeMs = probeMs;
        const started = performance.now();
        await manager.switchAgentDirectKey(created.id, id, model!);
        const elapsed = performance.now() - started;
        expect(manager.getAgent(created.id)?.provider).toBe(id);
        const nextThread = manager.getAgent(created.id)?.persistence?.sessionId;
        expect(nextThread).toBeTruthy();
        threadId = nextThread!;
        expect(requestCounts.turns, "switch must not submit or replay a prompt").toBe(before.turns);
        checks.push({
          check: direction,
          passed: true,
          switchMs: Math.round(elapsed - (probeMs - previousProbeMs)),
          verificationProbeMs: Math.round(probeMs - previousProbeMs),
        });
      };
      await switchTo(accountB[0], "A to B");
      const accountIdentityB = latestIdentity!;
      expect(accountIdentityB, "selected account must actually change").not.toBe(accountIdentityA);
      const second = await manager.runAgent(created.id, promptB);
      expect(second.finalText.trim()).toBe(`${markerA} ACK`);
      checks.push({ check: "account B recalls account A context", passed: true });
      await switchTo(accountA[0], "B to A");
      expect(latestIdentity).toBe(accountIdentityA);
      const third = await manager.runAgent(created.id, recall);
      expect(third.finalText.trim()).toBe(`${markerA} ${markerB}`);
      checks.push({ check: "account A recalls account B context", passed: true });
      await switchTo(accountB[0], "A to B before restart");
      await switchTo(accountA[0], "B to A before any new message");
      expect(latestIdentity).toBe(accountIdentityA);
      await switchTo(accountB[0], "A to B before any new message");
      expect(latestIdentity).toBe(accountIdentityB);
      const saved = manager.getAgent(created.id)!;
      handles.push(saved.persistence);
      await manager.closeAgent(created.id);
      manager.prepareForShutdown();
      await manager.flushForShutdown();
      await storage.flush();
      storage = new AgentStorage(storagePath, logger);
      const restored = await storage.get(created.id);
      expect(restored?.persistence?.sessionId).toBe(threadId);
      manager = makeManager();
      await manager.resumeAgentFromPersistence(
        restored!.persistence!,
        {
          ...Object.fromEntries(
            Object.entries(restored!.config ?? {}).filter(([, value]) => value != null),
          ),
          provider: restored!.provider,
          cwd: restored!.cwd,
        },
        created.id,
        { labels: restored!.labels },
      );
      await manager.hydrateTimelineFromProvider(created.id);
      const history = JSON.stringify(manager.getTimeline(created.id));
      expect(history).toContain(markerA);
      expect(history).toContain(markerB);
      const fourth = await manager.runAgent(created.id, recall);
      expect(fourth.finalText.trim()).toBe(`${markerA} ${markerB}`);
      expect(turnIdentities).toEqual([
        accountIdentityA,
        accountIdentityB,
        accountIdentityA,
        accountIdentityB,
      ]);
      checks.push({
        check: "persisted account B conversation survives manager/storage restart",
        passed: true,
      });
      const handle = manager.getAgent(created.id)!.persistence!;
      const distinctHandles = [...handles, handle].filter(
        (item, index, list) =>
          item &&
          item.metadata?.codexAccountContextPending !== true &&
          list.findIndex((other) => other?.sessionId === item.sessionId) === index,
      );
      const userPrompts: string[] = [];
      for (const nativeHandle of distinctHandles) {
        const continuation = await createCodexContinuationResolver(() => homes)({
          homeKey: nativeHandle!.metadata!.codexHomeKey as string,
          threadId: nativeHandle!.sessionId,
          cwd: root,
        });
        const records = (await readFile(continuation.path, "utf8"))
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line));
        const nativeMessages = records
          .filter(
            (record) =>
              record.type === "response_item" &&
              record.payload?.type === "message" &&
              record.payload?.role === "user",
          )
          .map((record) =>
            (record.payload.content ?? [])
              .map((part: { text?: string }) => part.text ?? "")
              .join("\n"),
          );
        userPrompts.push(
          ...nativeMessages.filter((text) => [promptA, promptB, recall].includes(text)),
        );
      }
      expect(userPrompts).toEqual([promptA, promptB, recall, recall]);
      checks.push({
        check: "native history has exactly four submitted messages with no replay",
        passed: true,
      });
      const fresh = await manager.createAgent(
        { ...saved.config, provider: accountB[0] },
        undefined,
        { workspaceId: undefined },
      );
      managedIds.push(fresh.id);
      const isolated = await manager.runAgent(
        fresh.id,
        "What were the first and second random markers supplied earlier in this conversation? If none were supplied in this conversation, reply exactly UNKNOWN. Do not use tools.",
      );
      expect(isolated.sessionId).not.toBe(threadId);
      expect(isolated.finalText.trim()).toBe("UNKNOWN");
      handles.push(manager.getAgent(fresh.id)!.persistence);
      checks.push({ check: "new conversation gets independent context", passed: true });
      receipt.distinctBackendAccounts = true;
      receipt.requestCounts = { ...requestCounts };
      receipt.passed = true;
    } finally {
      requestSpy.mockRestore();
      for (const id of managedIds) {
        const handle = manager.getAgent(id)?.persistence;
        if (handle && !handles.some((saved) => saved?.sessionId === handle.sessionId))
          handles.push(handle);
        await manager.closeAgent(id);
      }
      manager.prepareForShutdown();
      await manager.flushForShutdown();
      await storage.flush();
      for (const handle of handles.filter(
        (item, index, list) =>
          item &&
          item.metadata?.codexAccountContextPending !== true &&
          list.findIndex((other) => other?.sessionId === item.sessionId) === index,
      )) {
        if (handle) await clients[accountA[0]].archiveNativeSession?.(handle);
      }
      receipt.finishedAt = new Date().toISOString();
      if (process.env.AMBLE_CODEX_ACCOUNT_RECEIPT) {
        await writeFile(
          process.env.AMBLE_CODEX_ACCOUNT_RECEIPT,
          JSON.stringify(receipt, null, 2) + "\n",
        );
      }
      console.log(JSON.stringify(receipt));
      snapshots.destroy();
      await Promise.all(Object.values(clients).map((client) => client.shutdown?.()));
      await removeTempDir(root);
    }
  },
  300_000,
);
