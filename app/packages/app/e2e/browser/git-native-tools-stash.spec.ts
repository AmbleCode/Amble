import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Locator, Page, WebSocket as BrowserSocket } from "@playwright/test";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  GitToolsStashRecoveryCandidatesSchema,
  GitToolsStashRecoverySchema,
  GitToolsStashFileDiffSchema,
} from "@getpaseo/protocol/git-tools";
import { test, expect } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { gotoWorkspace } from "../support/helpers/launcher";
import {
  allowGithubPanel,
  installGithubPanel,
  selectRepositorySection,
} from "../support/helpers/github-panel";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { createReplayResponseWaiter } from "./git-native-tools-replay-waiter";

test.use({ actionTimeout: 10000, e2eDaemonEnvironment: { E2E_DAEMON_WORKER_MODE: "compiled" } });
type StashClient = Pick<
  DaemonClient,
  "connect" | "close" | "workspaceGitToolsStashDetails" | "workspaceGitToolsSnapshot"
>;
function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function fixtureSocket(url: string, port: string) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "ws:" &&
      parsed.port === port &&
      parsed.pathname === "/ws" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}
function decodeFrame(payload: string | Buffer) {
  if (payload.length > 2 * 1024 * 1024) return null;
  try {
    const envelope = object(JSON.parse(payload.toString()));
    if (!envelope || !["session", "session_message"].includes(String(envelope.type))) return null;
    const message = object(envelope.message);
    if (!message || typeof message.type !== "string") return null;
    const result = object(message.payload);
    const requestId = message.requestId ?? result?.requestId;
    const workspaceId = message.workspaceId ?? result?.workspaceId;
    const request = object(message.query) ?? object(message.operation);
    return {
      type: message.type,
      requestId: typeof requestId === "string" ? requestId : undefined,
      workspaceId: typeof workspaceId === "string" ? workspaceId : undefined,
      kind: typeof request?.kind === "string" ? request.kind : undefined,
      result,
    };
  } catch {
    return null;
  }
}
function stashProjection(
  data: NonNullable<ReturnType<typeof decodeFrame>>,
  kind: string,
  workspaceId: string | null,
) {
  if (data.type === "git.tools.read.response" && kind === "stashFileDiff") {
    const parsed = GitToolsStashFileDiffSchema.safeParse(data.result?.result);
    if (parsed.success && parsed.data.workspaceId === workspaceId) return { diff: parsed.data };
  }
  if (data.type === "git.tools.read.response" && kind === "stashRecoveryCandidates") {
    const parsed = GitToolsStashRecoveryCandidatesSchema.safeParse(data.result?.result);
    if (parsed.success && parsed.data.workspaceId === workspaceId) return { scan: parsed.data };
  }
  if (data.type === "git.tools.execute.response" && kind === "stashRecover") {
    const parsed = GitToolsStashRecoverySchema.safeParse(data.result?.stashRecovery);
    if (parsed.success) return { recovery: parsed.data };
  }
  return {};
}
/** Passive same-source observer; raw payloads/tokens stay in memory, never in diagnostics. */
function stashObserver(page: Page) {
  const port = getE2EDaemonPort();
  const source = process.env.E2E_SERVER_ID;
  if (!source) throw new Error("STASH_FIXTURE_SOURCE_UNAVAILABLE");
  const waiter = createReplayResponseWaiter();
  let workspaceId: string | null = null;
  let currentSocket: number | null = null;
  let ordinal = 0;
  let closed = false;
  const live = new Set<number>();
  const requests = new Map<string, { kind: string; socket: number }>();
  const drains: (() => void)[] = [];
  let scan: ReturnType<typeof GitToolsStashRecoveryCandidatesSchema.parse> | null = null;
  let recovery: ReturnType<typeof GitToolsStashRecoverySchema.parse> | null = null;
  let correlatedDiff: ReturnType<typeof GitToolsStashFileDiffSchema.parse> | null = null;
  const acknowledgements: { kind: string; family: string; elapsedMilliseconds: number }[] = [];
  const mutationDispatches = { stashRecover: 0, other: 0, total: 0, overflow: false };
  function observeMutation(
    known: boolean,
    socket: number,
    direction: "sent" | "received",
    data: NonNullable<ReturnType<typeof decodeFrame>>,
  ) {
    if (
      !known ||
      !live.has(socket) ||
      !workspaceId ||
      data.workspaceId !== workspaceId ||
      direction !== "sent" ||
      data.type !== "git.tools.execute.request"
    )
      return;
    if (mutationDispatches.total >= 500) {
      mutationDispatches.overflow = true;
      return;
    }
    mutationDispatches.total += 1;
    if (data.kind === "stashRecover") mutationDispatches.stashRecover += 1;
    else mutationDispatches.other += 1;
  }
  const onSocket = (socket: BrowserSocket) => {
    if (closed) return;
    const id = ++ordinal;
    const known = fixtureSocket(socket.url(), port);
    if (known) live.add(id);
    const frame = (direction: "sent" | "received", payload: string | Buffer) => {
      if (closed) return;
      const data = decodeFrame(payload);
      if (!data) return;
      observeMutation(known, id, direction, data);
      const origin = known ? source : "OTHER_SOURCE";
      if (
        known &&
        live.has(id) &&
        data.workspaceId === workspaceId &&
        data.type.startsWith("git.tools.read.")
      )
        currentSocket = id;
      const matched = waiter.observe({
        time: Date.now(),
        socket: id,
        source: origin,
        direction,
        type: data.type,
        kind: data.kind,
        requestId: data.requestId,
        workspaceId: data.workspaceId,
      });
      if (!known || data.workspaceId !== workspaceId || !data.requestId) return;
      if (direction === "sent" && data.kind)
        requests.set(data.requestId, { kind: data.kind, socket: id });
      if (direction !== "received") return;
      const request = requests.get(data.requestId);
      if (!request || request.socket !== id) return;
      requests.delete(data.requestId);
      const projection = stashProjection(data, request.kind, workspaceId);
      if (projection.scan) scan = projection.scan;
      if (projection.recovery) recovery = projection.recovery;
      if (matched === true && projection.diff) correlatedDiff = projection.diff;
    };
    const sent = ({ payload }: { payload: string | Buffer }) => frame("sent", payload);
    const received = ({ payload }: { payload: string | Buffer }) => frame("received", payload);
    const terminal = (type: "SOCKET_CLOSED" | "SOCKET_ERROR") => {
      if (closed) return;
      waiter.observe({
        time: Date.now(),
        socket: id,
        source: known ? source : "OTHER_SOURCE",
        type,
      });
      live.delete(id);
      if (currentSocket === id) currentSocket = null;
    };
    const end = () => terminal("SOCKET_CLOSED");
    const error = () => terminal("SOCKET_ERROR");
    socket.on("framesent", sent);
    socket.on("framereceived", received);
    socket.on("close", end);
    socket.on("socketerror", error);
    drains.push(() => {
      socket.off("framesent", sent);
      socket.off("framereceived", received);
      socket.off("close", end);
      socket.off("socketerror", error);
    });
  };
  page.on("websocket", onSocket);
  return {
    acknowledgements,
    mutationDispatches,
    select(id: string) {
      workspaceId = id;
    },
    scan: () => scan,
    recovery: () => recovery,
    async operation(kind: string, family: "read" | "execute", action: () => Promise<void>) {
      if (!workspaceId || currentSocket === null || !live.has(currentSocket))
        throw new Error("STASH_EXPECTED_SOURCE_NOT_READY");
      const pending = waiter.arm(kind, { workspaceId, source, socket: currentSocket }, family);
      correlatedDiff = null;
      try {
        await action();
        const result = await pending.result;
        acknowledgements.push({ kind, family, elapsedMilliseconds: result.elapsedMilliseconds });
        return correlatedDiff;
      } catch (failure) {
        pending.cancel();
        throw failure;
      }
    },
    dispose() {
      closed = true;
      waiter.dispose();
      page.off("websocket", onSocket);
      for (const drain of drains.splice(0)) drain();
      live.clear();
      requests.clear();
      scan = null;
      recovery = null;
      correlatedDiff = null;
    },
  };
}
async function tools(page: Page, first = false) {
  const deadline = Date.now() + 60000;
  const panel = page.getByTestId("repository-panel").filter({ visible: true });
  await expect(panel).toHaveCount(1, { timeout: Math.max(1, deadline - Date.now()) });
  // The lazy locator follows whichever of the two Git sections is showing.
  const result = panel.getByTestId("git-tools-panel").filter({ visible: true });
  if (first) {
    // The commit composer, on Changes, shows that the host's Git state has loaded.
    await selectRepositorySection(page, "changes");
    await expect(result.getByTestId("git-tools-summary")).toBeVisible({
      timeout: Math.max(1, deadline - Date.now()),
    });
  }
  await selectRepositorySection(page, "gitTools");
  await expect(result).toBeVisible({ timeout: Math.max(1, deadline - Date.now()) });
  return result;
}
function digest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}
async function pathAbsent(file: string) {
  try {
    await lstat(file);
    return false;
  } catch (error) {
    if (object(error)?.code === "ENOENT") return true;
    throw error;
  }
}
async function captureStashCanvas(detail: Locator, name: string) {
  const deadline = Date.now() + 10000;
  const canvas = detail.getByTestId("git-diff-canvas");
  await expect(canvas).toBeVisible({ timeout: Math.max(1, deadline - Date.now()) });
  await expect
    .poll(
      () =>
        canvas.evaluate((element) => {
          if (!(element instanceof HTMLCanvasElement)) return false;
          const bounds = element.getBoundingClientRect();
          return element.width > 0 && element.height > 0 && bounds.width > 0 && bounds.height > 0;
        }),
      { timeout: Math.max(1, deadline - Date.now()) },
    )
    .toBe(true);
  await detail.screenshot({ path: test.info().outputPath(name), animations: "disabled" });
}

function expectStashDiff(
  actual: ReturnType<typeof GitToolsStashFileDiffSchema.parse> | null,
  expected: { workspaceId: string; oid: string; fromOid: string; toOid: string; added: string },
) {
  expect(actual).not.toBeNull();
  expect(actual).toMatchObject({
    workspaceId: expected.workspaceId,
    oid: expected.oid,
    side: "index",
    path: "stash-index.txt",
    basis: { comparison: "parent", fromOid: expected.fromOid, toOid: expected.toOid },
    file: { path: "stash-index.txt" },
    binary: false,
  });
  expect(actual!.text).toContain(`+${expected.added}`);
  expect(actual!.text).toContain("-Base index");
}

let githubPanel: Awaited<ReturnType<typeof installGithubPanel>>;
test.beforeEach(async () => {
  githubPanel = await installGithubPanel();
});
test.afterEach(async () => {
  await githubPanel.dispose();
});

test("Native stash immutable review and one guarded recovery preserve repository bytes and source object", async ({
  page,
}) => {
  test.setTimeout(240000);
  const wire = stashObserver(page);
  const workspace = await seedWorkspace({
    repoPrefix: "native-stash-proof-",
    repo: {
      files: [
        { path: "stash-index.txt", content: "Base index\n" },
        { path: "stash-work.txt", content: "Base work\n" },
        { path: "preserve-index.txt", content: "Preserved index base\n" },
        { path: "preserve-work.txt", content: "Preserved work base\n" },
      ],
    },
  });
  wire.select(workspace.workspaceId);
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: workspace.repoPath, encoding: "utf8" });
  let client: StashClient | null = null;
  const file = (name: string) => path.join(workspace.repoPath, name);
  let droppedOid = "";
  async function bytes() {
    const names = [
      "stash-index.txt",
      "stash-work.txt",
      "preserve-index.txt",
      "preserve-work.txt",
      "preserve-untracked.txt",
    ];
    return {
      head: git(["rev-parse", "HEAD"]).trim(),
      index: git(["ls-files", "--stage"]),
      staged: git(["diff", "--cached", "--binary"]),
      working: git(["diff", "--binary"]),
      untrackedPaths: git(["ls-files", "--others", "--exclude-standard", "-z"])
        .split("\0")
        .filter(Boolean)
        .sort(),
      lostUntrackedAbsent: await pathAbsent(file("lost-untracked.txt")),
      files: await Promise.all(
        names.map(async (name) => [name, digest(await readFile(file(name)))]),
      ),
      source: digest(
        execFileSync("git", ["cat-file", "-p", droppedOid], { cwd: workspace.repoPath }),
      ),
    };
  }
  try {
    git(["config", "core.autocrlf", "false"]);
    await writeFile(file("stash-index.txt"), "Lost staged content\n");
    git(["add", "--", "stash-index.txt"]);
    await writeFile(file("stash-work.txt"), "Lost working content\n");
    await writeFile(file("lost-untracked.txt"), "Lost untracked content\n");
    git(["stash", "push", "-u", "-m", "Immutable dropped work"]);
    droppedOid = git(["rev-parse", "refs/stash"]).trim();
    git(["stash", "drop", "stash@{0}"]);
    await writeFile(file("stash-index.txt"), "Listed staged content\n");
    git(["add", "--", "stash-index.txt"]);
    git(["stash", "push", "-m", "Immutable listed work"]);
    const listedOid = git(["rev-parse", "refs/stash"]).trim();
    await writeFile(file("preserve-index.txt"), "Keep staged bytes\n");
    git(["add", "--", "preserve-index.txt"]);
    await writeFile(file("preserve-work.txt"), "Keep working bytes\n");
    await writeFile(file("preserve-untracked.txt"), "Keep untracked bytes\n");
    await workspace.client.checkoutRefresh(workspace.repoPath);
    client = await connectDaemonClient<StashClient>({ clientIdPrefix: "native-stash-proof" });
    const details = await client.workspaceGitToolsStashDetails(workspace.workspaceId, {
      oid: droppedOid,
    });
    expect(details.membership.kind).toBe("absent");
    expect(details.components.find((component) => component.side === "untracked")?.presence).toBe(
      "present",
    );
    const before = await bytes();
    expect(before.untrackedPaths).toEqual(["preserve-untracked.txt"]);
    expect(before.lostUntrackedAbsent).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    await page.keyboard.press("Control+Shift+H");
    const panel = await tools(page, true);
    await selectRepositorySection(page, "changes");
    await panel.getByTestId("git-tools-summary").fill("Retain draft through stash recovery");
    await selectRepositorySection(page, "gitTools");
    await panel.getByTestId("git-tools-view-tab-stashes").click();
    await panel.getByRole("button", { name: "Actions for stash 0", exact: true }).click();
    const review = page.getByRole("menuitem", { name: "Review stash", exact: true });
    await expect(review).toBeEnabled();
    await wire.operation("stashDetails", "read", () => review.click());
    const detail = panel.getByTestId("git-stash-details");
    await expect(detail).toContainText(listedOid.slice(0, 7), { timeout: 10000 });
    const listedDiff = await wire.operation("stashFileDiff", "read", () =>
      detail.getByTestId("git-stash-file-stash-index.txt").click(),
    );
    expectStashDiff(listedDiff, {
      workspaceId: workspace.workspaceId,
      oid: listedOid,
      fromOid: git(["rev-parse", `${listedOid}^1`]).trim(),
      toOid: git(["rev-parse", `${listedOid}^2`]).trim(),
      added: "Listed staged content",
    });
    await captureStashCanvas(detail, "native-stash-listed-render.png");
    await detail.getByRole("button", { name: "\u2039 Stashes", exact: true }).click();
    await wire.operation("stashRecoveryCandidates", "read", () =>
      panel.getByTestId("git-stash-find-lost").click(),
    );
    const scan = wire.scan();
    expect(scan).not.toBeNull();
    const candidate = scan!.entries.find((entry) => entry.oid === droppedOid);
    expect(candidate).toBeDefined();
    const row = panel.getByTestId(`git-stash-candidate-${candidate!.candidateId}`);
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row).toContainText("Immutable dropped work");
    await wire.operation("stashDetails", "read", () =>
      row.getByRole("button", { name: "Review stash", exact: true }).click(),
    );
    const droppedDetail = panel.getByTestId("git-stash-details");
    await expect(droppedDetail).toContainText("This object is not currently listed as a stash.", {
      timeout: 10000,
    });
    const droppedDiff = await wire.operation("stashFileDiff", "read", () =>
      droppedDetail.getByTestId("git-stash-file-stash-index.txt").click(),
    );
    expectStashDiff(droppedDiff, {
      workspaceId: workspace.workspaceId,
      oid: droppedOid,
      fromOid: details.parents.baseOid,
      toOid: details.parents.indexOid,
      added: "Lost staged content",
    });
    await captureStashCanvas(droppedDetail, "native-stash-dropped-render.png");
    await droppedDetail.getByRole("button", { name: "\u2039 Stashes", exact: true }).click();
    await row.getByTestId(`git-stash-recover-${candidate!.candidateId}`).click();
    const confirmation = page.getByTestId("git-tools-confirm-sheet").filter({ visible: true });
    await expect(confirmation).toContainText(
      "does not apply it, restore the index, or delete the source object",
    );
    expect(await bytes()).toEqual(before);
    await wire.operation("stashRecover", "execute", () =>
      confirmation.getByTestId("git-tools-confirm-submit").click(),
    );
    await expect(confirmation).not.toBeVisible({ timeout: 10000 });
    expect(wire.recovery()?.oid).toBe(droppedOid);
    expect(wire.recovery()?.effect).toBe("stored");
    expect(git(["rev-parse", "refs/stash"]).trim()).toBe(droppedOid);
    const restored = await client.workspaceGitToolsStashDetails(workspace.workspaceId, {
      oid: droppedOid,
    });
    expect(restored.membership.kind).toBe("listed");
    expect(restored.parents).toEqual(details.parents);
    expect(await bytes()).toEqual(before);
    expect(git(["cat-file", "-t", droppedOid]).trim()).toBe("commit");
    await page.setViewportSize({ width: 390, height: 844 });
    const compact = await tools(page);
    await selectRepositorySection(page, "changes");
    await expect(compact.getByTestId("git-tools-summary")).toHaveValue(
      "Retain draft through stash recovery",
      { timeout: 10000 },
    );
    await selectRepositorySection(page, "gitTools");
    await compact.getByTestId("git-tools-view-tab-stashes").click();
    expect(await bytes()).toEqual(before);
    expect(wire.mutationDispatches).toEqual({
      stashRecover: 1,
      other: 0,
      total: 1,
      overflow: false,
    });
    await test.info().attach("bounded-stash-rpc-timing", {
      body: JSON.stringify({
        acknowledgements: wire.acknowledgements,
        mutationDispatches: wire.mutationDispatches,
      }),
      contentType: "application/json",
    });
  } catch (error) {
    await page
      .screenshot({
        path: test.info().outputPath("native-stash-before-cleanup-failure.png"),
        fullPage: true,
      })
      .catch(() => undefined);
    await test
      .info()
      .attach("bounded-stash-rpc-timing", {
        body: JSON.stringify({
          acknowledgements: wire.acknowledgements,
          mutationDispatches: wire.mutationDispatches,
        }),
        contentType: "application/json",
      })
      .catch(() => undefined);
    throw error;
  } finally {
    wire.dispose();
    client?.close();
    await workspace.cleanup();
  }
});

test("Native listed stash source retires after actual project removal without a GUI mutation", async ({
  page,
}) => {
  test.setTimeout(240000);
  const wire = stashObserver(page);
  const workspace = await seedWorkspace({
    repoPrefix: "native-stash-retirement-",
    repo: { files: [{ path: "retained.txt", content: "Original tracked bytes\n" }] },
  });
  wire.select(workspace.workspaceId);
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: workspace.repoPath, encoding: "utf8" });
  const file = (name: string) => path.join(workspace.repoPath, name);
  let client: StashClient | null = null;
  let listedOid = "";
  async function bytes() {
    return {
      head: git(["rev-parse", "HEAD"]).trim(),
      stash: git(["rev-parse", "refs/stash"]).trim(),
      index: git(["ls-files", "--stage"]),
      staged: git(["diff", "--cached", "--binary"]),
      working: git(["diff", "--binary"]),
      untrackedPaths: git(["ls-files", "--others", "--exclude-standard", "-z"])
        .split("\0")
        .filter(Boolean)
        .sort(),
      lostUntrackedAbsent: await pathAbsent(file("lost-untracked.txt")),
      tracked: digest(await readFile(file("retained.txt"))),
      untracked: digest(await readFile(file("preserve-untracked.txt"))),
      source: digest(
        execFileSync("git", ["cat-file", "-p", listedOid], { cwd: workspace.repoPath }),
      ),
    };
  }
  try {
    git(["config", "core.autocrlf", "false"]);
    await writeFile(file("retained.txt"), "Immutable listed source\n");
    git(["add", "--", "retained.txt"]);
    git(["stash", "push", "-m", "Listed source retirement proof"]);
    listedOid = git(["rev-parse", "refs/stash"]).trim();
    await writeFile(file("retained.txt"), "Keep staged bytes\n");
    git(["add", "--", "retained.txt"]);
    await writeFile(file("retained.txt"), "Keep distinct working bytes\n");
    await writeFile(file("preserve-untracked.txt"), "Keep untracked bytes\n");
    await workspace.client.checkoutRefresh(workspace.repoPath);
    client = await connectDaemonClient<StashClient>({ clientIdPrefix: "native-stash-retirement" });
    const before = await bytes();
    expect(before.untrackedPaths).toEqual(["preserve-untracked.txt"]);
    expect(before.lostUntrackedAbsent).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWorkspace(page, workspace.workspaceId);
    await allowGithubPanel(page);
    const repositoryLauncher = page.getByTestId("workspace-new-tab-repository");
    await expect(repositoryLauncher).toBeVisible();
    await expect(repositoryLauncher).toBeEnabled();
    await repositoryLauncher.click();
    const panel = await tools(page, true);
    await panel.getByTestId("git-tools-view-tab-stashes").click();
    await panel.getByRole("button", { name: "Actions for stash 0", exact: true }).click();
    const review = page.getByRole("menuitem", { name: "Review stash", exact: true });
    await expect(review).toBeEnabled();
    await wire.operation("stashDetails", "read", () => review.click());
    const detail = panel.getByTestId("git-stash-details");
    await expect(detail).toContainText(listedOid.slice(0, 7), { timeout: 10000 });
    await expect(detail).toContainText("Listed source retirement proof");
    expect(
      (await client.workspaceGitToolsStashDetails(workspace.workspaceId, { oid: listedOid })).oid,
    ).toBe(listedOid);
    await workspace.client.removeProject(workspace.projectId);
    await expect(page.getByTestId("git-stash-details")).not.toBeVisible({ timeout: 10000 });
    await expect(
      client.workspaceGitToolsStashDetails(workspace.workspaceId, { oid: listedOid }),
    ).rejects.toMatchObject({
      code: expect.stringMatching(/^GIT_TOOLS_(?:DENIED|WORKSPACE_UNAVAILABLE)$/u),
    });
    expect(await bytes()).toEqual(before);
    expect(wire.mutationDispatches).toEqual({
      stashRecover: 0,
      other: 0,
      total: 0,
      overflow: false,
    });
    await test.info().attach("bounded-stash-retirement-rpc-timing", {
      body: JSON.stringify({
        acknowledgements: wire.acknowledgements,
        mutationDispatches: wire.mutationDispatches,
      }),
      contentType: "application/json",
    });
  } catch (error) {
    await page
      .screenshot({
        path: test.info().outputPath("native-stash-retirement-before-cleanup-failure.png"),
        fullPage: true,
      })
      .catch(() => undefined);
    await test
      .info()
      .attach("bounded-stash-retirement-rpc-timing", {
        body: JSON.stringify({
          acknowledgements: wire.acknowledgements,
          mutationDispatches: wire.mutationDispatches,
        }),
        contentType: "application/json",
      })
      .catch(() => undefined);
    throw error;
  } finally {
    wire.dispose();
    client?.close();
    await workspace.cleanup();
  }
});
