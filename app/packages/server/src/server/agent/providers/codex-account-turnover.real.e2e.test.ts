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
import type { AgentPersistenceHandle } from "../agent-sdk-types.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CodexAppServerClient, CodexAppServerRpcError } from "./codex/app-server-transport.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// Three real account turns, including automatic continuation, plus one controlled
// quota rejection. Explicit live-only opt-in; ordinary checks never run inference.
test.runIf(process.env.AMBLE_CODEX_LIVE_ACCOUNT_TURNOVER === "1")(
  "a native quota rejection automatically selects the next real login with named chat notices and retained context",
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
    expect(accounts).toHaveLength(2);
    const [accountA, accountB] = accounts;
    const root = await createTempDir("amble-codex-turnover-", { cleanup: "manual" });
    const logger = createTestLogger();
    const options = {
      providerOverrides: Object.fromEntries(accounts),
      codexAccountRoot: path.dirname(accountA[1].env!.CODEX_HOME!),
    };
    const definitions = buildProviderRegistry(logger, options);
    const clients = Object.fromEntries(
      accounts.map(([id]) => [id, definitions[id].createClient(logger)]),
    );
    const snapshots = new ProviderSnapshotManager({ logger, ...options, extraClients: clients });
    const state = snapshots.getAgentManagerProviderState();
    const storage = new AgentStorage(path.join(root, "agents"), logger);
    const manager = new AgentManager({
      clients,
      registry: storage,
      logger,
      providerDefinitions: Object.fromEntries(
        accounts.map(([id]) => [id, state.providerDefinitions[id]!]),
      ),
    });
    const originalRequest = CodexAppServerClient.prototype.request;
    let failNextTurn = false;
    let quotaRejections = 0;
    let actualTurns = 0;
    const nativeIdentities: string[] = [];
    const requestSpy = vi
      .spyOn(CodexAppServerClient.prototype, "request")
      .mockImplementation(async function (this: CodexAppServerClient, method, params, timeout) {
        if (method === "turn/start") {
          if (failNextTurn) {
            failNextTurn = false;
            quotaRejections++;
            throw new CodexAppServerRpcError(
              "You've hit your usage limit (usage_limit_reached)",
              -32000,
              null,
            );
          }
          const account = (await originalRequest.call(
            this,
            "account/read",
            { refreshToken: false },
            15_000,
          )) as { account: { type: string } | null };
          expect(account.account?.type).toBe("chatgpt");
          const limits = (await originalRequest.call(
            this,
            "account/rateLimits/read",
            {},
            15_000,
          )) as { accountId?: string | null };
          expect(limits.accountId).toBeTruthy();
          nativeIdentities.push(createHash("sha256").update(limits.accountId!).digest("hex"));
          actualTurns++;
        }
        return originalRequest.call(this, method, params, timeout);
      });
    const receipt: Record<string, unknown> = {
      startedAt: new Date().toISOString(),
      passed: false,
      scope: "production registry/manager/native adapters; two real signed-in accounts",
      quotaRejection: "controlled native RPC rejection; no genuine account exhaustion",
      installedUiAcceptance: false,
    };
    let agentId: string | undefined;
    const handles: AgentPersistenceHandle[] = [];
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
      expect(model).toBeTruthy();
      const created = await manager.createAgent(
        {
          provider: accountA[0],
          cwd: root,
          model,
          modeId: "read-only",
          providerOptions: { web_search: "disabled" },
          systemPrompt:
            "Reply only with the requested text. Never use tools, files, shell commands, or external services.",
        },
        undefined,
        { workspaceId: undefined },
      );
      agentId = created.id;
      await manager.setAutoKeyFailover(created.id, true);
      const marker = randomUUID();
      const first = await manager.runAgent(
        created.id,
        `Remember this exact marker ${marker}. Reply exactly ACK.`,
      );
      expect(first.finalText.trim()).toBe("ACK");
      handles.push(manager.getAgent(created.id)!.persistence!);
      failNextTurn = true;
      const started = performance.now();
      await expect(
        manager.runAgent(
          created.id,
          "Continue after this controlled quota rejection. Reply exactly CONTINUED without using tools.",
        ),
      ).resolves.toMatchObject({ finalText: "CONTINUED" });
      receipt.turnoverMs = Math.round(performance.now() - started);
      expect(quotaRejections).toBe(1);
      expect(actualTurns, "automatic continuation sends one replacement turn").toBe(2);
      expect(manager.getAgent(created.id)?.provider).toBe(accountB[0]);
      expect((await storage.get(created.id))?.provider).toBe(accountB[0]);
      const notifications = manager
        .getTimeline(created.id)
        .filter((item) => item.type === "notification");
      expect(notifications).toEqual([
        {
          type: "notification",
          level: "info",
          message: `“${accountA[1].label}” has reached its usage limit. Switching to “${accountB[1].label}”…`,
        },
        {
          type: "notification",
          level: "info",
          message: `Switched to “${accountB[1].label}”. Continuing the interrupted request.`,
        },
      ]);
      const second = await manager.runAgent(
        created.id,
        "Reply with the exact marker I supplied earlier in this conversation. Do not use tools.",
      );
      expect(second.finalText.trim()).toBe(marker);
      expect(nativeIdentities).toHaveLength(3);
      expect(nativeIdentities[1]).not.toBe(nativeIdentities[0]);
      expect(nativeIdentities[2]).toBe(nativeIdentities[1]);
      expect(actualTurns).toBe(3);
      receipt.checks = {
        bothNativeLoginsActive: true,
        distinctBackendAccounts: true,
        automaticTurnover: true,
        namedChatNotices: true,
        savedSelection: true,
        retainedContext: true,
        boundedAutomaticContinuation: true,
      };
      receipt.actualModelTurns = actualTurns;
      receipt.controlledQuotaRejections = quotaRejections;
      receipt.model = model;
      receipt.passed = true;
    } finally {
      requestSpy.mockRestore();
      if (agentId) {
        const handle = manager.getAgent(agentId)?.persistence;
        if (handle) handles.push(handle);
        await manager.closeAgent(agentId);
      }
      manager.prepareForShutdown();
      await manager.flushForShutdown();
      await storage.flush();
      for (const handle of handles) await clients[accountA[0]].archiveNativeSession?.(handle);
      snapshots.destroy();
      await Promise.all(Object.values(clients).map((client) => client.shutdown?.()));
      await removeTempDir(root);
      receipt.finishedAt = new Date().toISOString();
      if (process.env.AMBLE_CODEX_ACCOUNT_RECEIPT)
        await writeFile(
          process.env.AMBLE_CODEX_ACCOUNT_RECEIPT,
          JSON.stringify(receipt, null, 2) + "\n",
        );
      console.log(JSON.stringify(receipt));
    }
  },
  180_000,
);
