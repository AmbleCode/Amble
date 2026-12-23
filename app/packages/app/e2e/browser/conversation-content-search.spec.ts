import { execFile } from "node:child_process";
import { lstat, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { test as base, expect } from "../support/fixtures";
import type { E2EWorker } from "../support/helpers/e2e-worker";
import {
  startIsolatedHostDaemon,
  type IsolatedHostDaemon,
} from "../support/helpers/isolated-host-daemon";
import { buildHostAgentDetailRoute } from "../../src/utils/host-routes";
import { connectDaemonClient, loadProtocolSchemas } from "../support/helpers/daemon-client-loader";

const repo = path.resolve(__dirname, "../../../../..");
const scope = path.join(repo, ".tmp/history-fixture");
const seedScript = path.resolve(__dirname, "../support/history/seed-history.mts");
interface HistorySeed {
  root: string;
  home: string;
  projectDirectory: string;
  serverId: string;
  projectId: string;
  workspaceId: string;
  cachedAgentId: string;
  metadataAgentId: string;
  traceAgentId: string;
  nonce: string;
  hiddenNonce: string;
  cachedAt: string;
}
let seed: HistorySeed;

async function removeRuntime(directory: string) {
  const resolvedScope = await realpath(scope);
  const target = await realpath(directory);
  const stat = await lstat(directory);
  if (
    path.dirname(target) !== resolvedScope ||
    !path.basename(target).startsWith("history-runtime-") ||
    stat.isSymbolicLink() ||
    !stat.isDirectory()
  )
    throw new Error("HISTORY_FIXTURE_CLEANUP_SCOPE_CHANGED");
  // This exact resolved directory was created by this fixture inside its workspace.
  await rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

type HistoryClient = Pick<DaemonClient, "fetchAgentHistory" | "connect" | "close">;

async function settleHistoryCleanups(cleanups: readonly (() => Promise<void>)[]) {
  const outcomes = await Promise.allSettled(cleanups.map((cleanup) => cleanup()));
  const errors = outcomes.flatMap((result) =>
    result.status === "rejected" ? [result.reason] : [],
  );
  if (errors.length) throw new AggregateError(errors, "History fixture cleanup failed");
}

const historyTest = base.extend<{ historyClient: HistoryClient }>({
  historyClient: async ({ e2eWorker }, provide) => {
    void e2eWorker;
    const client = await connectDaemonClient<HistoryClient>({
      clientIdPrefix: "history-content-seed",
      connectionTimeoutMs: 5_000,
    });
    try {
      await provide(client);
    } finally {
      await client.close();
    }
  },
  e2eWorker: async ({ e2eDaemonEnvironment }, provide) => {
    await mkdir(scope, { recursive: true });
    const root = await mkdtemp(path.join(scope, "history-runtime-"));
    const keys = ["E2E_SERVER_ID", "E2E_DAEMON_PORT", "E2E_PASEO_HOME"] as const;
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    let daemon: IsolatedHostDaemon | undefined;
    let stopped = false;
    const cleanups: (() => Promise<void>)[] = [];
    try {
      // Storage/cache only, before launch. No fake or real provider is activated.
      const result = await promisify(execFile)(
        process.execPath,
        ["--import", "tsx", "--conditions=source", seedScript, root],
        {
          cwd: path.join(repo, "app"),
          env: {
            ...process.env,
            AMBLE_HOME: path.join(root, "home"),
            PASEO_HOME: path.join(root, "home"),
          },
          timeout: 30_000,
        },
      );
      seed = JSON.parse(result.stdout) as HistorySeed;
      if (seed.root !== root || seed.home !== path.join(root, "home"))
        throw new Error("HISTORY_FIXTURE_SEED_SCOPE_CHANGED");
      daemon = await startIsolatedHostDaemon(seed.serverId, {
        workerMode: "source",
        paseoHome: seed.home,
        preserveHome: true,
        environment: {
          ...e2eDaemonEnvironment,
          NODE_OPTIONS: "--conditions=source",
          GIT_CEILING_DIRECTORIES: root,
        },
      });
      process.env.E2E_SERVER_ID = daemon.serverId;
      process.env.E2E_DAEMON_PORT = String(daemon.port);
      process.env.E2E_PASEO_HOME = daemon.paseoHome;
      const worker: E2EWorker = {
        deferCleanup: (cleanup) => cleanups.push(cleanup),
        close: () => daemon!.close(),
      };
      await provide(worker);
    } finally {
      try {
        await daemon?.close();
        stopped = true;
        await settleHistoryCleanups(cleanups);
      } finally {
        for (const key of keys) {
          if (previous[key] === undefined) delete process.env[key];
          else process.env[key] = previous[key];
        }
        if (stopped) await removeRuntime(root);
      }
    }
  },
});

type HistoryPayload = Awaited<ReturnType<DaemonClient["fetchAgentHistory"]>>;
type WireEnvelope = Record<string, unknown>;
function isWireObject(value: unknown): value is WireEnvelope {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function readWireEnvelope(raw: string) {
  const envelope: unknown = JSON.parse(raw);
  if (!isWireObject(envelope)) throw new Error("HISTORY_FIXTURE_INVALID_FRAME");
  const message = envelope.message ?? envelope;
  if (!isWireObject(message)) throw new Error("HISTORY_FIXTURE_INVALID_MESSAGE");
  return { envelope, message };
}
function requestIdOf(message: WireEnvelope): string {
  if (typeof message.requestId !== "string") throw new Error("HISTORY_FIXTURE_INVALID_REQUEST_ID");
  return message.requestId;
}
function responseEnvelope(envelope: WireEnvelope, message: Record<string, unknown>): string {
  return JSON.stringify(envelope.message ? { ...envelope, message } : message);
}

function historyFixtureNetworkGuard(input: { daemonPort: string; metroPort: string }) {
  // Saved loopback hosts normalize to localhost. Admit only these explicit aliases
  // at this fixture's assigned port, including in the message interception owner.
  const daemonHosts = ["localhost", "127.0.0.1"];
  const httpOrigins = new Set([
    `http://localhost:${input.metroPort}`,
    ...daemonHosts.map((host) => `http://${host}:${input.daemonPort}`),
  ]);
  const daemonSockets = new Set(daemonHosts.map((host) => `ws://${host}:${input.daemonPort}/ws`));
  const metroSocketOrigin = `ws://localhost:${input.metroPort}`;
  return {
    isAllowedHttp: (url: URL) => !url.username && !url.password && httpOrigins.has(url.origin),
    isDaemonSocket: (url: URL) => daemonSockets.has(url.href),
    isAllowedSocket: (url: URL) =>
      !url.username &&
      !url.password &&
      (daemonSockets.has(url.href) || url.origin === metroSocketOrigin),
  };
}

function defineHistoryCase(width: number, test: typeof historyTest) {
  test(`persisted messages cross the real Session/RPC/SPA History path at ${width}px`, async ({
    page,
    historyClient: client,
  }, testInfo) => {
    test.setTimeout(150_000);
    const providerActions: string[] = [];
    const blocked: string[] = [];
    const observedSockets: string[] = [];
    const requestTypes: string[] = [];
    const consoleEntries: string[] = [];
    const requests = new Map<string, string>();
    const responses = new Map<string, HistoryPayload>();
    const metroPort = process.env.E2E_METRO_PORT;
    const daemonPort = process.env.E2E_DAEMON_PORT;
    page.on("console", (message) => {
      if (consoleEntries.length < 64)
        consoleEntries.push(`[${message.type()}] ${message.text().slice(0, 1000)}`);
    });
    page.on("pageerror", (error) => {
      if (consoleEntries.length < 64)
        consoleEntries.push(`[pageerror] ${error.message.slice(0, 1000)}`);
    });
    try {
      const direct = await client.fetchAgentHistory({ search: seed.nonce, page: { limit: 20 } });
      expect(direct.entries.map(({ agent }) => agent.id)).toEqual([
        seed.metadataAgentId,
        seed.cachedAgentId,
      ]);
      expect(direct.contentSearch).toMatchObject({ status: "partial", truncated: false });
      expect(
        direct.entries.find(({ agent }) => agent.id === seed.cachedAgentId)?.contentMatch,
      ).toMatchObject({ source: "assistant", snippet: expect.stringContaining(seed.nonce) });
      expect(direct.entries.some(({ agent }) => agent.id === seed.traceAgentId)).toBe(false);
      const hidden = await client.fetchAgentHistory({ search: seed.hiddenNonce });
      expect(hidden.entries).toEqual([]);

      if (
        !metroPort ||
        !daemonPort ||
        [metroPort, daemonPort].some(
          (value) => !/^\d+$/.test(value) || ["6767", "6768", "6777"].includes(value),
        )
      )
        throw new Error("HISTORY_FIXTURE_PORT_NOT_ISOLATED");
      const guard = historyFixtureNetworkGuard({ daemonPort, metroPort });
      const { FetchAgentHistoryResponseMessageSchema } = await loadProtocolSchemas();
      let oldPeer = false;
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (guard.isAllowedHttp(url)) return route.continue();
        blocked.push(`${url.protocol}//${url.host}`);
        return route.abort();
      });
      await page.routeWebSocket("**/*", (browser) => {
        const url = new URL(browser.url());
        if (observedSockets.length < 64)
          observedSockets.push(`${url.origin}${url.pathname === "/ws" ? "/ws" : "/<path>"}`);
        if (!guard.isAllowedSocket(url)) {
          blocked.push(`${url.protocol}//${url.host}`);
          browser.close({ code: 1008, reason: "Outside exact History fixture origins" });
          return;
        }
        const server = browser.connectToServer();
        if (!guard.isDaemonSocket(url)) return;
        browser.onMessage((raw) => {
          if (typeof raw !== "string") {
            server.send(raw);
            return;
          }
          const { envelope, message } = readWireEnvelope(raw);
          if (requestTypes.length < 128) requestTypes.push(String(message.type));
          // Usage is answered before forwarding: no host provider/account probe.
          if (message.type === "provider.usage.list.request") {
            browser.send(
              responseEnvelope(envelope, {
                type: "provider.usage.list.response",
                payload: {
                  requestId: requestIdOf(message),
                  fetchedAt: new Date().toISOString(),
                  providers: [],
                },
              }),
            );
            return;
          }
          if (message.type === "usage.list_reports.request") {
            browser.send(
              responseEnvelope(envelope, {
                type: "usage.list_reports.response",
                payload: { requestId: requestIdOf(message), reports: [], error: null },
              }),
            );
            return;
          }
          if (message.type === "agent.resolve_usage_report.request") {
            browser.send(
              responseEnvelope(envelope, {
                type: "agent.resolve_usage_report.response",
                payload: { requestId: requestIdOf(message), reportId: null },
              }),
            );
            return;
          }
          if (
            typeof message.type === "string" &&
            [
              "create_agent_request",
              "resume_agent_request",
              "import_agent_request",
              "send_agent_message_request",
            ].includes(message.type)
          ) {
            providerActions.push(message.type);
            return;
          }
          if (message.type === "fetch_agent_history_request")
            requests.set(
              requestIdOf(message),
              typeof message.search === "string" ? message.search : "",
            );
          server.send(raw);
        });
        server.onMessage((raw) => {
          if (typeof raw !== "string") {
            browser.send(raw);
            return;
          }
          const { envelope, message } = readWireEnvelope(raw);
          if (message.type === "fetch_agent_history_response") {
            const { payload } = FetchAgentHistoryResponseMessageSchema.parse(message);
            if (oldPeer) {
              delete payload.contentSearch;
              for (const entry of payload.entries) delete entry.contentMatch;
            }
            message.payload = payload;
            responses.set(requests.get(payload.requestId) ?? "", payload);
          }
          browser.send(JSON.stringify(envelope));
        });
      });
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/sessions");
      await expect(page.getByTestId("sessions-search-input")).toBeVisible({ timeout: 60_000 });
      await page.getByTestId("sessions-search-input").fill(seed.nonce);
      const messageRow = page.getByTestId(`agent-row-${seed.serverId}-${seed.cachedAgentId}`);
      const metadataRow = page.getByTestId(`agent-row-${seed.serverId}-${seed.metadataAgentId}`);
      await expect(messageRow).toBeVisible({ timeout: 30_000 });
      await expect(metadataRow).toBeVisible();
      await expect(messageRow).toContainText("Assistant reply");
      await expect(messageRow).toContainText(seed.nonce);
      await expect(page.getByTestId("sessions-content-search-coverage")).toContainText(
        "saved message snapshots",
      );
      // A search filters the list without reordering it: the newer title match stays first.
      expect(await metadataRow.evaluate((row) => row.getBoundingClientRect().top)).toBeLessThan(
        await messageRow.evaluate((row) => row.getBoundingClientRect().top),
      );
      expect(
        responses.get(seed.nonce)?.entries.find(({ agent }) => agent.id === seed.cachedAgentId)
          ?.contentMatch?.source,
      ).toBe("assistant");
      await page.screenshot({
        path: testInfo.outputPath(`history-real-${width}.png`),
        fullPage: true,
      });

      await page.getByTestId("sessions-search-clear").click();
      await expect(page.getByTestId("sessions-content-search-coverage")).toHaveCount(0);
      await expect(
        page.getByTestId(`agent-row-excerpt-${seed.serverId}-${seed.cachedAgentId}`),
      ).toHaveCount(0);
      oldPeer = true;
      await page.getByTestId("sessions-search-input").fill(`${seed.nonce} newer`);
      await expect(metadataRow).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("sessions-content-search-coverage")).toContainText(
        "names, titles and branches only",
      );
      oldPeer = false;
      await page.getByTestId("sessions-search-input").fill(seed.hiddenNonce);
      await expect(page.getByTestId("sessions-empty")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("sessions-content-search-coverage")).toContainText(
        "saved message snapshots",
      );
      await page.getByTestId("sessions-search-input").fill(`${seed.nonce} reply`);
      await expect(messageRow).toBeVisible({ timeout: 30_000 });
      await messageRow.click();
      const expectedRoute = new URL(
        buildHostAgentDetailRoute(seed.serverId, seed.cachedAgentId, seed.workspaceId),
        "http://fixture.invalid",
      );
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === expectedRoute.pathname ||
          url.pathname.includes(`/workspace/${seed.workspaceId}`),
        { timeout: 30_000 },
      );
      expect(providerActions).toEqual([]);
      expect(blocked).toEqual([]);
    } finally {
      await testInfo.attach("history-fixture-diagnostics", {
        contentType: "application/json",
        body: JSON.stringify({
          width,
          daemonPort,
          metroPort,
          blocked,
          observedSockets,
          providerActions,
          requestTypes,
          requests: [...requests.values()],
          responses: [...responses].map(([query, payload]) => ({
            query,
            count: payload.entries.length,
            contentSearch: payload.contentSearch,
          })),
          console: consoleEntries,
        }),
      });
    }
  });
}

for (const width of [1280, 390]) {
  // Distinct existing worker options give each case its own seed/home/daemon.
  // Playwright forbids changing worker options with use() inside a describe.
  const test = historyTest.extend({
    e2eDaemonEnvironment: {
      NODE_OPTIONS: "--conditions=source",
      E2E_DAEMON_WORKER_MODE: "source",
      E2E_HISTORY_CASE_WIDTH: String(width),
    },
  });
  test.describe(`History fixture at ${width}px`, () => defineHistoryCase(width, test));
}
