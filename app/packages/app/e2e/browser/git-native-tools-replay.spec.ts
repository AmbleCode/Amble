import { execFileSync } from "node:child_process";
import { lstat, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Locator, Page, WebSocket as BrowserSocket } from "@playwright/test";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { test, expect } from "../support/fixtures";
import { gotoWorkspace } from "../support/helpers/launcher";
import {
  allowGithubPanel,
  installGithubPanel,
  selectRepositorySection,
} from "../support/helpers/github-panel";
import { seedWorkspace } from "../support/helpers/seed-client";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import {
  createReplayResponseWaiter,
  createReplayStageInspection,
} from "./git-native-tools-replay-waiter";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";

test.use({
  actionTimeout: 10_000,
  e2eDaemonEnvironment: { E2E_DAEMON_WORKER_MODE: "compiled" },
});
type ReplayClient = Pick<
  DaemonClient,
  "connect" | "close" | "workspaceGitToolsReplayInspect" | "workspaceGitToolsConflictVersions"
>;

interface ReplayWireEvent {
  time: number;
  socket?: number;
  direction?: "sent" | "received";
  type: string;
  requestId?: string;
  kind?: string;
}
const wireTypes = new Set([
  "git.tools.read.request",
  "git.tools.read.response",
  "git.tools.execute.request",
  "git.tools.execute.response",
  "rpc_error",
]);
const wireKinds = new Set([
  "snapshot",
  "diff",
  "history",
  "blame",
  "compare",
  "compareDiff",
  "commitFiles",
  "commitFileDiff",
  "replayPreview",
  "replayInspect",
  "conflictVersions",
  "replayPlanSave",
  "replayStart",
  "replayContinue",
  "replayEditCommit",
  "replayAbort",
  "replayDiscard",
  "conflictUseVersion",
  "stage",
]);
function wireObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function safeWireMetadata(payload: string | Buffer) {
  if (payload.length > 2 * 1024 * 1024) return null;
  try {
    const envelope = wireObject(JSON.parse(payload.toString()));
    if (!envelope || !["session", "session_message"].includes(String(envelope.type))) return null;
    const message = wireObject(envelope.message);
    if (!message || typeof message.type !== "string" || !wireTypes.has(message.type)) return null;
    const result = wireObject(message.payload);
    const requestId = message.requestId ?? result?.requestId;
    const workspaceId = message.workspaceId ?? result?.workspaceId;
    const source = wireObject(message.query) ?? wireObject(message.operation);
    const kind = source?.kind;
    return {
      type: message.type,
      ...(typeof workspaceId === "string" && workspaceId.length <= 160 ? { workspaceId } : {}),
      ...(typeof requestId === "string" && /^[A-Za-z0-9_:.-]{1,160}$/u.test(requestId)
        ? { requestId }
        : {}),
      ...(typeof kind === "string" && wireKinds.has(kind) ? { kind } : {}),
    };
  } catch {
    return null;
  }
}
function captureReplayWire(page: Page) {
  const started = Date.now();
  const events: ReplayWireEvent[] = [];
  const responseWaiter = createReplayResponseWaiter();
  let stageInspection: ReturnType<typeof createReplayStageInspection> | null = null;
  const acknowledgements: {
    kind: string;
    elapsedMilliseconds: number;
    within10SecondTarget: boolean;
  }[] = [];
  const fixturePort = getE2EDaemonPort();
  const fixtureSource = process.env.E2E_SERVER_ID;
  if (!fixtureSource) throw new Error("REPLAY_FIXTURE_SOURCE_UNAVAILABLE");
  let workspaceId: string | null = null;
  let selectedSocket: number | null = null;
  const liveSockets = new Set<number>();
  const drainers: (() => void)[] = [];
  let sockets = 0;
  let retired = false;
  const mark = (type: string) => {
    if (events.length < 500) events.push({ time: Date.now() - started, type });
  };
  const record = (event: ReplayWireEvent) => {
    if (events.length < 500) events.push(event);
  };
  const onSocket = (socket: BrowserSocket) => {
    if (retired) return;
    const ordinal = ++sockets;
    const known = fixtureSocket(socket.url(), fixturePort);
    if (known) liveSockets.add(ordinal);
    const frame = (direction: "sent" | "received", payload: string | Buffer) => {
      if (retired) return;
      const metadata = safeWireMetadata(payload);
      if (!metadata) return;
      const time = Date.now() - started;
      const source = known ? fixtureSource : "OTHER_SOURCE";
      if (
        known &&
        liveSockets.has(ordinal) &&
        metadata.workspaceId === workspaceId &&
        metadata.type.startsWith("git.tools.read.")
      )
        selectedSocket = ordinal;
      const event = { time, socket: ordinal, direction, source, ...metadata };
      responseWaiter.observe(event);
      stageInspection?.observe(event);
      // Workspace/source are private correlation facts, never diagnostic output.
      record({
        time,
        socket: ordinal,
        direction,
        type: metadata.type,
        requestId: metadata.requestId,
        kind: metadata.kind,
      });
    };
    const onSent = ({ payload }: { payload: string | Buffer }) => frame("sent", payload);
    const onReceived = ({ payload }: { payload: string | Buffer }) => frame("received", payload);
    const terminal = (type: "SOCKET_CLOSED" | "SOCKET_ERROR") => {
      if (retired) return;
      const time = Date.now() - started;
      responseWaiter.observe({
        time,
        socket: ordinal,
        source: known ? fixtureSource : "OTHER_SOURCE",
        type,
      });
      stageInspection?.observe({
        time,
        socket: ordinal,
        source: known ? fixtureSource : "OTHER_SOURCE",
        type,
      });
      liveSockets.delete(ordinal);
      if (selectedSocket === ordinal) selectedSocket = null;
      record({ time, socket: ordinal, type });
    };
    const onClose = () => terminal("SOCKET_CLOSED");
    const onError = () => terminal("SOCKET_ERROR");
    socket.on("framesent", onSent);
    socket.on("framereceived", onReceived);
    socket.on("close", onClose);
    socket.on("socketerror", onError);
    drainers.push(() => {
      socket.off("framesent", onSent);
      socket.off("framereceived", onReceived);
      socket.off("close", onClose);
      socket.off("socketerror", onError);
    });
  };
  page.on("websocket", onSocket);
  return {
    mark,
    events,
    responseWaiter,
    acknowledgements,
    watchStageInspection() {
      if (stageInspection) throw new Error("REPLAY_OPERATION_ALREADY_WAITING");
      stageInspection = createReplayStageInspection(this.expectedSource());
      const current = stageInspection;
      return {
        ...current,
        dispose() {
          current.dispose();
          if (stageInspection === current) stageInspection = null;
        },
      };
    },
    elapsed: () => Date.now() - started,
    selectWorkspace(id: string) {
      workspaceId = id;
      selectedSocket = null;
    },
    expectedSource() {
      if (!workspaceId || selectedSocket === null || !liveSockets.has(selectedSocket))
        throw new Error("REPLAY_EXPECTED_SOURCE_NOT_READY");
      return { workspaceId, source: fixtureSource, socket: selectedSocket };
    },
    dispose() {
      retired = true;
      page.off("websocket", onSocket);
      for (const drain of drainers.splice(0)) drain();
      liveSockets.clear();
      selectedSocket = null;
      responseWaiter.dispose();
      stageInspection?.dispose();
      stageInspection = null;
    },
  };
}
function fixtureSocket(url: string, fixturePort: string) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "ws:" &&
      parsed.port === fixturePort &&
      parsed.pathname === "/ws" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

async function replayMutation(
  wire: ReturnType<typeof captureReplayWire>,
  kind: string,
  click: () => Promise<void>,
) {
  const waiting = wire.responseWaiter.arm(kind, wire.expectedSource());
  try {
    await click();
    const response = await waiting.result;
    wire.acknowledgements.push({
      kind,
      elapsedMilliseconds: response.elapsedMilliseconds,
      within10SecondTarget: response.elapsedMilliseconds <= 10000,
    });
  } catch (error) {
    waiting.cancel();
    throw error;
  }
}

async function replayStageAndInspect(
  wire: ReturnType<typeof captureReplayWire>,
  click: () => Promise<void>,
) {
  const waiting = wire.watchStageInspection();
  try {
    await click();
    const stage = await waiting.stage;
    wire.acknowledgements.push({
      kind: "stage",
      elapsedMilliseconds: stage.elapsedMilliseconds,
      within10SecondTarget: stage.elapsedMilliseconds <= 10000,
    });
    const inspection = await waiting.inspection;
    wire.acknowledgements.push({
      kind: "replayInspect",
      elapsedMilliseconds: inspection.elapsedMilliseconds,
      within10SecondTarget: inspection.elapsedMilliseconds <= 10000,
    });
  } finally {
    waiting.dispose();
  }
}

async function plannedJournalEvidence() {
  const home = process.env.E2E_PASEO_HOME;
  const basename = home ? path.basename(home) : "";
  const homeBasename = /^paseo-e2e-worker-[0-9]+-[A-Za-z0-9]+$/u.test(basename)
    ? basename
    : undefined;
  if (!home) return { planned: false, status: "HOME_UNAVAILABLE" };
  try {
    const directory = path.join(home, "git-tools-replay");
    const metadata = await lstat(directory);
    if (!metadata.isDirectory() || metadata.isSymbolicLink())
      return { planned: false, status: "JOURNAL_UNAVAILABLE" };
    const names = (await readdir(directory))
      .filter((name) => /^[a-f0-9]+\.json$/u.test(name))
      .slice(0, 32);
    let planned = false;
    for (const name of names) {
      const file = path.join(directory, name);
      const stat = await lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1048576) continue;
      const envelope = wireObject(JSON.parse(await readFile(file, "utf8")));
      if (Array.isArray(envelope?.records))
        planned ||= envelope.records.some(
          (record: unknown) => wireObject(record)?.phase === "planned",
        );
    }
    return { planned, status: "OBSERVED", homeBasename };
  } catch {
    return { planned: false, status: "JOURNAL_UNAVAILABLE", homeBasename };
  }
}
async function attachReplayWire(wire: ReturnType<typeof captureReplayWire>) {
  const journal = await plannedJournalEvidence();
  const reportBasename = "replay-browser-rpc-timing.json";
  const report = {
    events: wire.events,
    acknowledgements: wire.acknowledgements,
    journal: { ...journal, observedAt: wire.elapsed() },
    reportBasename,
  };
  const file = test.info().outputPath(reportBasename);
  await writeFile(file, JSON.stringify(report, null, 2));
  await test
    .info()
    .attach("bounded-replay-browser-rpc-timing", { path: file, contentType: "application/json" });
}

async function toolsPanel(page: Page, requireComposer = false) {
  const readyDeadline = Date.now() + 60_000;
  const remaining = () => Math.max(1, readyDeadline - Date.now());
  await page.keyboard.press("Control+Shift+H");
  const repository = page.getByTestId("repository-panel").filter({ visible: true });
  await expect(repository).toBeVisible({ timeout: remaining() });
  // The lazy locator follows whichever of the two Git sections is showing.
  const tools = repository.getByTestId("git-tools-panel").filter({ visible: true });
  if (requireComposer) {
    // The commit composer, on Changes, shows that the host's Git state has loaded.
    await selectRepositorySection(page, "changes");
    await expect(tools.getByTestId("git-tools-summary").filter({ visible: true })).toBeVisible({
      timeout: remaining(),
    });
  }
  await selectRepositorySection(page, "gitTools");
  await expect(tools).toBeVisible({ timeout: remaining() });
  return tools;
}
async function chooseStep(page: Page, row: Locator, kind: "Reword" | "Edit") {
  await row.getByRole("button", { name: /^Replay action \(/u }).click();
  await page.getByText(kind, { exact: true }).filter({ visible: true }).click();
}

let githubPanel: Awaited<ReturnType<typeof installGithubPanel>>;
test.beforeEach(async () => {
  githubPanel = await installGithubPanel();
});
test.afterEach(async () => {
  await githubPanel.dispose();
});

test("Native guided replay reviews exact host plan, resolves a version without staging, and retains recovery", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const wire = captureReplayWire(page);
  const workspace = await seedWorkspace({
    repoPrefix: "native-git-replay-",
    repo: {
      files: [
        { path: "conflict.txt", content: "Base content\n" },
        { path: "edit.txt", content: "Original edit\n" },
      ],
    },
  });
  wire.selectWorkspace(workspace.workspaceId);
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: workspace.repoPath, encoding: "utf8" });
  let client: ReplayClient | null = null;
  const conflictFile = path.join(workspace.repoPath, "conflict.txt");
  const editFile = path.join(workspace.repoPath, "edit.txt");
  try {
    git(["config", "core.autocrlf", "false"]);
    const boundary = git(["rev-parse", "HEAD"]).trim();
    git(["branch", "replay-base", boundary]);
    git(["checkout", "-b", "replay-feature"]);
    await writeFile(conflictFile, "Feature content\n");
    git(["add", "--", "conflict.txt"]);
    git(["commit", "-m", "Feature conflict"]);
    await writeFile(editFile, "Feature edit\n");
    git(["add", "--", "edit.txt"]);
    git(["commit", "-m", "Feature edit"]);
    const originalHead = git(["rev-parse", "HEAD"]).trim();
    const originalTree = git(["rev-parse", "HEAD^{tree}"]).trim();
    git(["checkout", "-b", "replay-onto", boundary]);
    await writeFile(conflictFile, "Onto content\n");
    git(["add", "--", "conflict.txt"]);
    git(["commit", "-m", "Onto conflict"]);
    git(["checkout", "replay-feature"]);
    await workspace.client.checkoutRefresh(workspace.repoPath);
    client = await connectDaemonClient<ReplayClient>({ clientIdPrefix: "native-replay-proof" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      const key = "@paseo:app-settings";
      localStorage.setItem(
        key,
        JSON.stringify({
          ...JSON.parse(localStorage.getItem(key) ?? "{}"),
          theme: "dark",
          experienceMode: "developer",
        }),
      );
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    const tools = await toolsPanel(page, true);
    await selectRepositorySection(page, "changes");
    await tools.getByTestId("git-tools-summary").fill("Keep this manual draft through replay");
    await selectRepositorySection(page, "gitTools");
    await tools.getByTestId("git-tools-view-tab-branches").click();
    await tools.getByTestId("git-tools-branch-actions-replay-feature").click();
    const rewrite = page
      .getByRole("menuitem", { name: "Rewrite commits onto\u2026", exact: true })
      .filter({ visible: true });
    await expect(rewrite).toBeEnabled({ timeout: 10_000 });
    await rewrite.click();
    const preview = page.getByTestId("git-replay-preview-sheet").filter({ visible: true });
    await expect(preview).toBeVisible({ timeout: 60_000 });
    await preview
      .getByRole("textbox", { name: "Upstream boundary", exact: true })
      .fill("replay-base");
    await preview
      .getByRole("textbox", { name: "Onto reference (optional)", exact: true })
      .fill("replay-onto");
    await preview.getByRole("button", { name: "Review commits", exact: true }).click();
    const plan = page.getByTestId("git-replay-plan-sheet").filter({ visible: true });
    await expect(plan).toBeVisible({ timeout: 60_000 });
    const rows = plan.locator('[data-testid^="git-replay-step-"]');
    await expect(rows).toHaveCount(2);
    const hostIds = await rows.evaluateAll((elements) =>
      elements.map((element) =>
        element.getAttribute("data-testid")!.slice("git-replay-step-".length),
      ),
    );
    expect(hostIds.every((id) => /^[a-f0-9]{64}$/u.test(id))).toBe(true);
    const first = plan.getByTestId(`git-replay-step-${hostIds[0]}`);
    const second = plan.getByTestId(`git-replay-step-${hostIds[1]}`);
    await chooseStep(page, first, "Reword");
    await first
      .getByRole("textbox", { name: "Summary", exact: true })
      .fill("Reviewed reword summary");
    await first
      .getByRole("textbox", { name: "Description", exact: true })
      .fill("Reviewed body\nSecond body line");
    await chooseStep(page, second, "Edit");
    expect(git(["rev-parse", "HEAD"]).trim()).toBe(originalHead);
    expect(git(["rev-parse", "HEAD^{tree}"]).trim()).toBe(originalTree);
    wire.mark("SAVE_CLICKED");
    await replayMutation(wire, "replayPlanSave", () => plan.getByTestId("git-replay-save").click());
    await expect(plan.getByTestId("git-replay-saved-review")).toBeVisible();
    const saved = await client.workspaceGitToolsReplayInspect(workspace.workspaceId);
    expect(saved.phase).toBe("planned");
    expect(saved.plan?.steps.map((step) => step.commitId)).toEqual(hostIds);
    expect(saved.plan?.steps[0]).toMatchObject({
      kind: "reword",
      summary: "Reviewed reword summary",
      body: "Reviewed body\nSecond body line",
    });
    expect(git(["rev-parse", "HEAD"]).trim()).toBe(originalHead);
    expect(git(["diff", "--cached"]).trim()).toBe("");
    await plan.getByTestId("git-replay-start-review").click();
    const confirmation = page.getByTestId("git-tools-confirm-sheet").filter({ visible: true });
    await expect(confirmation.getByTestId("git-tools-confirm-submit")).toBeDisabled();
    expect(git(["rev-parse", "HEAD"]).trim()).toBe(originalHead);
    await confirmation.getByTestId("git-tools-confirm-acknowledge").click();
    await replayMutation(wire, "replayStart", () =>
      confirmation.getByTestId("git-tools-confirm-submit").click(),
    );
    await expect(tools.getByTestId("git-tools-operation-banner")).toContainText(
      "Resolve replay conflicts",
      { timeout: 10_000 },
    );
    let paused!: Awaited<ReturnType<ReplayClient["workspaceGitToolsReplayInspect"]>>;
    await expect
      .poll(
        async () => {
          paused = await client!.workspaceGitToolsReplayInspect(workspace.workspaceId);
          return paused.phase;
        },
        { timeout: 30_000 },
      )
      .toBe("conflicts");
    expect(paused.plan?.revision).toBe(saved.plan?.revision);
    expect(paused.recovery).toBeDefined();
    expect(git(["rev-parse", paused.recovery!.name]).trim()).toBe(originalHead);
    await selectRepositorySection(page, "changes");
    await tools.getByRole("button", { name: "More \u00b7 conflict.txt", exact: true }).click();
    await page.getByText("Compare versions", { exact: true }).filter({ visible: true }).click();
    const versions = page.getByTestId("git-conflict-versions").filter({ visible: true });
    await expect(versions).toBeVisible();
    const actualVersions = await client.workspaceGitToolsConflictVersions(workspace.workspaceId, {
      path: "conflict.txt",
    });
    const incoming = actualVersions.versions.find((version) => version.side === "theirs");
    expect(incoming?.kind).toBe("text");
    expect(incoming?.text).toBe("Feature content\n");
    await versions.getByRole("button", { name: actualVersions.labels.theirs, exact: true }).click();
    const unmergedBefore = git(["ls-files", "-u", "--", "conflict.txt"]);
    await versions.getByTestId("git-conflict-use-version").click();
    expect(git(["ls-files", "-u", "--", "conflict.txt"])).toBe(unmergedBefore);
    await replayMutation(wire, "conflictUseVersion", () =>
      confirmation.getByTestId("git-tools-confirm-submit").click(),
    );
    await expect.poll(async () => readFile(conflictFile, "utf8")).toBe("Feature content\n");
    expect(git(["ls-files", "-u", "--", "conflict.txt"])).toBe(unmergedBefore);
    await versions.getByRole("button", { name: "\u2039 All files", exact: true }).click();
    await replayStageAndInspect(wire, () =>
      tools.getByTestId("git-tools-stage-toggle-working-conflict.txt").click(),
    );
    await expect.poll(() => git(["ls-files", "-u", "--", "conflict.txt"])).toBe("");
    await replayMutation(wire, "replayContinue", () =>
      tools.getByTestId("git-replay-action-continue").click(),
    );
    await expect(tools.getByTestId("git-tools-operation-banner")).toContainText(
      "Paused to edit a commit",
      { timeout: 10_000 },
    );
    await expect
      .poll(
        async () => (await client!.workspaceGitToolsReplayInspect(workspace.workspaceId)).phase,
        { timeout: 30_000 },
      )
      .toBe("edit");
    await writeFile(editFile, "Edited staged content\n");
    await page.getByTestId("repository-refresh").filter({ visible: true }).last().click();
    await replayStageAndInspect(wire, () =>
      tools.getByTestId("git-tools-stage-toggle-working-edit.txt").click(),
    );
    await expect.poll(() => git(["show", ":edit.txt"])).toBe("Edited staged content\n");
    await tools.getByTestId("git-replay-action-edit-commit").click();
    const edit = page.getByTestId("git-replay-edit-sheet").filter({ visible: true });
    await edit.getByRole("textbox", { name: "Summary", exact: true }).fill("Reviewed edit summary");
    await edit
      .getByRole("textbox", { name: "Description", exact: true })
      .fill("Reviewed edit body");
    await replayMutation(wire, "replayEditCommit", () =>
      edit.getByTestId("git-replay-edit-submit").click(),
    );
    await expect(tools.getByTestId("git-replay-action-continue")).toBeEnabled({ timeout: 10_000 });
    let edited!: Awaited<ReturnType<ReplayClient["workspaceGitToolsReplayInspect"]>>;
    await expect
      .poll(
        async () => {
          edited = await client!.workspaceGitToolsReplayInspect(workspace.workspaceId);
          return edited.allowedActions.includes("continue");
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    expect(edited.phase).toBe("edit");
    await replayMutation(wire, "replayContinue", () =>
      tools.getByTestId("git-replay-action-continue").click(),
    );
    await expect(tools.getByTestId("git-tools-operation-banner")).toContainText(
      "Rewrite finished",
      { timeout: 10_000 },
    );
    await expect
      .poll(
        async () => (await client!.workspaceGitToolsReplayInspect(workspace.workspaceId)).phase,
        { timeout: 30_000 },
      )
      .toBe("completed");
    expect(git(["log", "-2", "--format=%B"])).toContain(
      "Reviewed reword summary\n\nReviewed body\nSecond body line",
    );
    expect(git(["log", "-1", "--format=%B"]).trim()).toBe(
      "Reviewed edit summary\n\nReviewed edit body",
    );
    expect(git(["show", "HEAD:conflict.txt"])).toBe("Feature content\n");
    expect(git(["show", "HEAD:edit.txt"])).toBe("Edited staged content\n");
    expect(git(["diff", "--cached"]).trim()).toBe("");
    expect(git(["diff"]).trim()).toBe("");
    expect(git(["rev-parse", paused.recovery!.name]).trim()).toBe(originalHead);
    await page.setViewportSize({ width: 390, height: 844 });
    const compact = await toolsPanel(page);
    await selectRepositorySection(page, "changes");
    await expect(compact.getByTestId("git-tools-summary")).toHaveValue(
      "Keep this manual draft through replay",
    );
    await test.info().attach("host-replay-review-provenance", {
      body: JSON.stringify({ hostIds, saved, paused, actualVersions }),
      contentType: "application/json",
    });
    await attachReplayWire(wire);
    await compact.screenshot({
      path: test.info().outputPath("native-replay-completed-compact.png"),
    });
  } catch (error) {
    await attachReplayWire(wire).catch(() => {});
    await page
      .screenshot({
        path: test.info().outputPath("native-replay-before-cleanup-failure.png"),
        fullPage: true,
      })
      .catch(() => {});
    throw error;
  } finally {
    wire.dispose();
    await client?.close().catch(() => {});
    await workspace.cleanup();
  }
});
