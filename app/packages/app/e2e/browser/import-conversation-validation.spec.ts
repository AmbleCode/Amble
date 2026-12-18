import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { TestInfo } from "@playwright/test";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { test as base, expect, type Page } from "../support/fixtures";
import { openAddProjectFlow } from "../support/helpers/add-project-flow";
import { gotoAppShell } from "../support/helpers/app";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import { addConnectedHostAndReload, waitForConnectedHost } from "../support/helpers/hosts";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { removeOwnedTempDirectory } from "../support/helpers/owned-temp";
import { getServerId } from "../support/helpers/server-id";
import { createTempGitRepo } from "../support/helpers/workspace";

type TempRepo = Awaited<ReturnType<typeof createTempGitRepo>>;
interface ImportFixtures {
  claudeHome: string;
  first: TempRepo;
  second: TempRepo;
}

const test = base.extend<{}, { importFixtures: ImportFixtures }>({
  importFixtures: [
    async ({ browserName }, provide) => {
      const claudeHome = await mkdtemp(
        path.join(tmpdir(), `amble-import-validation-${browserName}-`),
      );
      const first = await createTempGitRepo("import-first-");
      const second = await createTempGitRepo("import-second-");
      try {
        await provide({ claudeHome, first, second });
      } finally {
        await second.cleanup();
        await first.cleanup();
        await removeOwnedTempDirectory(claudeHome, "amble-import-validation-");
      }
    },
    { scope: "worker" },
  ],
  e2eDaemonEnvironment: [
    async ({ importFixtures }, provide) => {
      await provide({ CLAUDE_CONFIG_DIR: importFixtures.claudeHome });
    },
    { scope: "worker" },
  ],
  e2eDaemonConfig: {
    version: 1,
    agents: {
      providers: {
        // The chats are read from the fixture's history, but Claude must be installed to import
        // them, and the runner has no Claude CLI.
        claude: { command: [process.execPath, path.resolve("e2e/fixtures/idle-claude.mjs")] },
        codex: { enabled: false },
        copilot: { enabled: false },
        omp: { enabled: false },
        opencode: { enabled: false },
        pi: { enabled: false },
      },
    },
  },
});

async function seedNative(fixture: ImportFixtures, cwd: string, title: string) {
  const id = randomUUID();
  const folder = path.join(fixture.claudeHome, "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"));
  await mkdir(folder, { recursive: true });
  const prompt = `User transcript for ${title}`;
  const answer = `Assistant transcript for ${title}`;
  const records = [
    {
      type: "user",
      uuid: randomUUID(),
      cwd,
      sessionId: id,
      message: { role: "user", content: prompt },
    },
    {
      type: "assistant",
      uuid: randomUUID(),
      cwd,
      sessionId: id,
      message: { role: "assistant", content: [{ type: "text", text: answer }] },
    },
    { type: "custom-title", customTitle: title, sessionId: id },
  ];
  await writeFile(
    path.join(folder, `${id}.jsonl`),
    `${records.map((record) => JSON.stringify(record)).join("\n")}\n`,
  );
  return { id, cwd, title, prompt, answer };
}

async function openImport(page: Page) {
  await gotoAppShell(page);
  await openAddProjectFlow(page);
  await page.getByTestId("add-project-flow-import-session").click();
  await expect(page.getByTestId("import-session-sheet")).toBeVisible();
}

async function cleanProjects(client: DaemonClient, fixture: ImportFixtures) {
  const projects = await client.listProjects();
  for (const project of projects.projects) {
    if ([fixture.first.path, fixture.second.path].includes(project.projectRootPath)) {
      await client.removeProject(project.projectId);
    }
  }
}

async function expectTranscript(page: Page, entry: { prompt: string; answer: string }) {
  await expect(page.getByTestId("user-message").filter({ visible: true })).toContainText(
    entry.prompt,
  );
  await expect(page.getByTestId("assistant-message").filter({ visible: true })).toContainText(
    entry.answer,
  );
}

async function attachImportSurface(page: Page, testInfo: TestInfo) {
  await page.screenshot({ path: testInfo.outputPath("before-project-cleanup.png") });
  const surface = await page.evaluate(() => {
    const nodes = document.querySelectorAll(
      '[data-testid^="workspace-tab-"], [data-testid^="workspace-deck-entry-"], [data-testid="user-message"]',
    );
    return Array.from(nodes).map((node) => {
      const hiddenBy = [];
      for (let parent: Element | null = node; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.display === "none" || style.opacity === "0" || style.visibility === "hidden") {
          hiddenBy.push({
            id: parent.getAttribute("data-testid"),
            display: style.display,
            opacity: style.opacity,
          });
        }
      }
      return {
        id: node.getAttribute("data-testid"),
        selected: node.getAttribute("aria-selected"),
        text: node.textContent,
        hiddenBy,
      };
    });
  });
  await testInfo.attach("import-surface", {
    body: JSON.stringify({ url: page.url(), surface }),
    contentType: "application/json",
  });
}

/** Chooses Claude in Agent sessions, when there is a choice, and adds all of its chats. */
async function addAllClaudeChats(page: Page) {
  const filter = page.getByTestId("import-session-filter-trigger");
  if (await filter.isVisible()) {
    await filter.click();
    await page.getByText("Claude", { exact: false }).filter({ visible: true }).last().click();
  }
  await page.getByTestId("import-session-add-all").click();
}

test.describe("Import a conversation completed journeys", () => {
  test.describe.configure({ timeout: 120_000 });

  test("automatic native intake preserves original projects, archives and saved transcripts", async ({
    page,
    importFixtures,
  }, testInfo) => {
    const client = await connectDaemonClient<DaemonClient>({ clientIdPrefix: "import-validation" });
    try {
      const first = await seedNative(
        importFixtures,
        importFixtures.first.path,
        "Validation first native chat",
      );
      const second = await seedNative(
        importFixtures,
        importFixtures.second.path,
        "Validation second native chat",
      );
      const archived = await seedNative(
        importFixtures,
        importFixtures.first.path,
        "Validation archived native chat",
      );
      const original = await client.importAgent({
        providerId: "claude",
        providerHandleId: archived.id,
        cwd: archived.cwd,
      });
      await client.archiveAgent(original.id);

      await openImport(page);
      await addAllClaudeChats(page);
      await expect(page.getByTestId("import-session-add-all-progress")).toContainText(
        "Available history added",
        { timeout: 30_000 },
      );
      await expect(page.getByTestId("import-session-add-all-progress")).toContainText(
        "2 conversations added to Amble",
      );
      await page.keyboard.press("Escape");

      const history = await client.fetchAgentHistory({ filter: { includeArchived: true } });
      expect(history.entries).toHaveLength(3);
      expect(
        history.entries.find((row) => row.agent.id === original.id)?.agent.archivedAt,
      ).toBeTruthy();
      for (const native of [first, second]) {
        const saved = history.entries.find(
          (row) => row.agent.cwd === native.cwd && !row.agent.archivedAt,
        )!.agent;
        expect(saved.cwd).toBe(native.cwd);
        const workspace = (await client.fetchWorkspaces()).entries.find(
          (row) => row.id === saved.workspaceId,
        );
        expect(workspace?.workspaceDirectory).toBe(native.cwd);
        await page.goto(buildHostAgentDetailRoute(getServerId(), saved.id));
        await expectTranscript(page, native);
        await page.reload();
        await expectTranscript(page, native);
      }

      await openImport(page);
      await addAllClaudeChats(page);
      await expect(page.getByTestId("import-session-add-all-progress")).toContainText(
        "Available history added",
        { timeout: 30_000 },
      );
      await expect(page.getByTestId("import-session-add-all-progress")).toContainText(
        "0 conversations added to Amble",
      );
      expect(
        (await client.fetchAgentHistory({ filter: { includeArchived: true } })).entries
          .map((row) => row.agent.id)
          .sort(),
      ).toEqual(history.entries.map((row) => row.agent.id).sort());
      await page.keyboard.press("Escape");
      await openImport(page);
      await page.getByTestId("import-session-archived-tab").click();
      await expect(page.getByTestId(`archived-chat-${original.id}`)).toBeVisible();
      await page.getByTestId(`archived-chat-${original.id}`).click();
      const archivedNotice = page
        .getByText("This agent is archived", { exact: true })
        .filter({ visible: true });
      await expect(archivedNotice).toHaveCount(1);
      await expect(archivedNotice).toBeVisible();
      await expectTranscript(page, archived);
      expect((await client.fetchAgent(original.id))?.agent.archivedAt).toBeTruthy();
      await expect(page.getByTestId("user-message").filter({ visible: true })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("retained-archived-transcript.png") });
    } catch (error) {
      await attachImportSurface(page, testInfo);
      throw error;
    } finally {
      await cleanProjects(client, importFixtures);
      await client.close();
    }
  });

  test("selecting an individual native session opens its transcript on its original project", async ({
    page,
    importFixtures,
  }, testInfo) => {
    const client = await connectDaemonClient<DaemonClient>({
      clientIdPrefix: "individual-import-validation",
    });
    try {
      const native = await seedNative(
        importFixtures,
        importFixtures.second.path,
        "Validation selected native chat",
      );
      await openImport(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByTestId("import-session-provider-tab").click();
      await page.getByTestId("import-session-search").fill(native.title);
      await page.getByTestId(`import-session-session-claude-${native.id}`).click();
      await expect(page.getByTestId("import-session-sheet")).not.toBeVisible();
      await expectTranscript(page, native);
      const saved = (await client.fetchAgentHistory({ search: native.title })).entries;
      expect(saved).toHaveLength(1);
      expect(saved[0].agent.cwd).toBe(native.cwd);
      await page.reload();
      await expectTranscript(page, native);
      await expect(page.getByTestId("user-message").filter({ visible: true })).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath("individual-native-transcript-phone.png"),
      });
    } finally {
      await cleanProjects(client, importFixtures);
      await client.close();
    }
  });

  test("file or text review preserves drafts and sends only the reviewed context to the selected project", async ({
    page,
    importFixtures,
  }, testInfo) => {
    const client = await connectDaemonClient<DaemonClient>({
      clientIdPrefix: "context-import-validation",
    });
    try {
      const project = await client.createWorkspace({
        source: { kind: "directory", path: importFixtures.first.path },
      });
      expect(project.workspace).not.toBeNull();
      await openImport(page);
      await page.getByTestId("import-session-conversation-tab").click();
      await expect(page.getByTestId("import-session-web-chats-note")).toContainText("ChatGPT");
      await page.getByTestId("conversation-handoff-input").fill("{invalid");
      await page.getByTestId("conversation-handoff-review").click();
      await expect(page.getByTestId("conversation-handoff-parse-error")).toContainText(
        "JSON is incomplete or invalid",
      );
      expect((await client.fetchAgentHistory()).entries).toHaveLength(0);

      const chooser = page.waitForEvent("filechooser");
      await page.getByTestId("conversation-handoff-open-file").click();
      await (
        await chooser
      ).setFiles({
        name: "conversations.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify([
            {
              title: "Imported review",
              messages: [
                { role: "user", content: "Original exported request" },
                { role: "assistant", content: "Original exported reply" },
              ],
            },
          ]),
        ),
      });
      await expect(page.getByTestId("conversation-handoff-file-summary")).toContainText(
        "conversations.json",
      );
      await page.getByTestId("conversation-handoff-context").fill("My edited conversation context");
      await page.getByTestId("conversation-handoff-request").fill("Continue the reviewed task");
      await page.getByTestId("conversation-handoff-provider").getByRole("button").click();
      await page.getByText("Mock Load Test", { exact: true }).last().click();
      await page.getByTestId("import-session-provider-tab").click();
      await page.getByTestId("import-session-conversation-tab").click();
      await expect(page.getByTestId("conversation-handoff-context")).toHaveValue(
        "My edited conversation context",
      );
      await expect(page.getByTestId("conversation-handoff-request")).toHaveValue(
        "Continue the reviewed task",
      );
      expect((await client.fetchAgentHistory()).entries).toHaveLength(0);
      await page.getByTestId("conversation-handoff-preview-toggle").click();
      await expect(page.getByTestId("conversation-handoff-submit")).toBeEnabled({ timeout: 5_000 });
      await page.getByTestId("conversation-handoff-context").fill("My final reviewed context");
      await expect(page.getByTestId("conversation-handoff-message-preview")).toContainText(
        "My final reviewed context",
      );
      const prompt = await page.getByTestId("conversation-handoff-message-preview").textContent();
      await page.getByTestId("conversation-handoff-submit").click();
      await expect(page.getByTestId("import-session-sheet")).not.toBeVisible();
      await expect(page.getByTestId("user-message").filter({ visible: true })).toContainText(
        prompt!,
      );
      const history = (await client.fetchAgentHistory()).entries;
      expect(history).toHaveLength(1);
      expect(history[0].agent.provider).toBe("mock");
      expect(history[0].agent.cwd).toBe(importFixtures.first.path);
      const savedWorkspace = (await client.fetchWorkspaces()).entries.find(
        (row) => row.id === history[0].agent.workspaceId,
      );
      expect(savedWorkspace?.workspaceDirectory).toBe(importFixtures.first.path);
      expect(savedWorkspace?.projectId).toBe(project.workspace!.projectId);
      const timeline = await client.fetchAgentTimeline(history[0].agent.id, {
        direction: "tail",
        limit: 0,
        projection: "canonical",
      });
      expect(
        timeline.entries
          .filter((row) => row.item.type === "user_message")
          .map((row) => row.item.type === "user_message" && row.item.text),
      ).toEqual([prompt]);
      await page.reload();
      await expect(page.getByTestId("user-message").filter({ visible: true })).toContainText(
        prompt!,
      );
      await expect(page.getByTestId("user-message").filter({ visible: true })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("reviewed-context-transcript.png") });
    } finally {
      await cleanProjects(client, importFixtures);
      await client.close();
    }
  });

  test("choosing another device imports and reopens on that device without changing local history", async ({
    page,
    importFixtures,
  }, testInfo) => {
    const secondary = await startIsolatedHostDaemon("import-validation-secondary", {
      environment: { NODE_ENV: "test", CLAUDE_CONFIG_DIR: importFixtures.claudeHome },
      // It does the importing, so it needs the stand-in CLI too.
      config: {
        agents: {
          providers: {
            claude: { command: [process.execPath, path.resolve("e2e/fixtures/idle-claude.mjs")] },
          },
        },
      },
    });
    const local = await connectDaemonClient<DaemonClient>({ clientIdPrefix: "import-local-check" });
    const remote = await connectDaemonClient<DaemonClient>({
      clientIdPrefix: "import-remote-check",
      port: secondary.port,
    });
    try {
      const native = await seedNative(
        importFixtures,
        importFixtures.second.path,
        "Validation chosen device chat",
      );
      await gotoAppShell(page);
      await addConnectedHostAndReload(page, {
        serverId: secondary.serverId,
        label: "Other import computer",
        port: secondary.port,
      });
      await waitForConnectedHost(page, {
        serverId: secondary.serverId,
        endpoint: `localhost:${secondary.port}`,
      });
      await openAddProjectFlow(page);
      await page.getByTestId("add-project-flow-import-session").click();
      await page.getByTestId(`host-chooser-row-${secondary.serverId}`).click();
      await expect(page.getByTestId("import-session-scope")).toHaveText(
        "Sessions on Other import computer",
      );
      await page.getByTestId("import-session-provider-tab").click();
      await page.getByTestId("import-session-search").fill(native.title);
      await page.getByTestId(`import-session-session-claude-${native.id}`).click();
      await expect(page.getByTestId("import-session-sheet")).not.toBeVisible();
      await expect(page).toHaveURL(new RegExp(secondary.serverId));
      await expectTranscript(page, native);
      const history = (await remote.fetchAgentHistory()).entries;
      expect(history).toHaveLength(1);
      expect(history[0].agent.cwd).toBe(native.cwd);
      expect((await local.fetchAgentHistory()).entries).toHaveLength(0);
      expect((await local.listProjects()).projects).toHaveLength(0);
      // Preserve this test's second host when the harness reseeds on navigation.
      await page.evaluate(() => {
        localStorage.setItem(
          "@paseo:e2e-disable-default-seed-once",
          localStorage.getItem("@paseo:e2e-seed-nonce")!,
        );
      });
      await page.reload();
      await expectTranscript(page, native);
      await expect(page.getByTestId("user-message").filter({ visible: true })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("chosen-device-transcript.png") });
    } finally {
      await cleanProjects(remote, importFixtures);
      await remote.close();
      await local.close();
      await secondary.close();
    }
  });

  test("cold archived history opens the retained transcript without restoring the conversation", async ({
    page,
    importFixtures,
  }, testInfo) => {
    const client = await connectDaemonClient<DaemonClient>({ clientIdPrefix: "cold-history" });
    try {
      const archived = await seedNative(
        importFixtures,
        importFixtures.first.path,
        "Validation cold archived chat",
      );
      const active = await seedNative(
        importFixtures,
        importFixtures.first.path,
        "Validation cold active chat",
      );
      const original = await client.importAgent({
        providerId: "claude",
        providerHandleId: archived.id,
        cwd: archived.cwd,
      });
      await client.archiveAgent(original.id);
      await client.importAgent({
        providerId: "claude",
        providerHandleId: active.id,
        cwd: active.cwd,
      });
      await openImport(page);
      await page.getByTestId("import-session-archived-tab").click();
      await page.getByTestId(`archived-chat-${original.id}`).click();
      await expectTranscript(page, archived);
      expect((await client.fetchAgent(original.id))?.agent.archivedAt).toBeTruthy();
      await page.screenshot({ path: testInfo.outputPath("cold-archived-transcript.png") });
    } catch (error) {
      await attachImportSurface(page, testInfo);
      throw error;
    } finally {
      await cleanProjects(client, importFixtures);
      await client.close();
    }
  });
});
