import { randomUUID } from "node:crypto";
import type { Browser, BrowserContext, Locator, Page } from "playwright-core";
import {
  belongsToSite,
  cookieHost,
  signedInSites,
} from "@getpaseo/protocol/browser-automation/sign-ins";
import type {
  BrowserAutomationCommand,
  BrowserAutomationCommandName,
  BrowserAutomationConsoleLogEntry,
  BrowserAutomationDialogEvent,
  BrowserAutomationErrorCode,
  BrowserAutomationExecuteRequest,
  BrowserAutomationExecuteResponse,
  BrowserAutomationNetworkLogEntry,
  BrowserAutomationResult,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import {
  buildPressProbeExpression,
  readPressProbeAnswer,
} from "@getpaseo/protocol/browser-automation/press-guard";
import { readAmbleEnv } from "../../utils/amble-env.js";
import { isBlockedAddress, startEgressGuard } from "./egress-guard.js";
import { ambleGatesOff, ambleSwitchOff } from "../../features/safety/amble-permissions/index.js";
import type { BrowserHostClient, BrowserToolsBroker } from "./broker.js";

/** Host kind the broker prefers for new tabs when a headless host is registered. */
export const HEADLESS_BROWSER_HOST_KIND = "headless-chromium";

export const HEADLESS_BROWSER_COMMANDS = [
  "list_tabs",
  "new_tab",
  "snapshot",
  "click",
  "fill",
  "wait",
  "type",
  "keypress",
  "navigate",
  "back",
  "forward",
  "reload",
  "screenshot",
  "upload",
  "select",
  "hover",
  "drag",
  "logs",
  "evaluate",
  "scroll",
  "resize",
  "close_tab",
  "probe_press",
  "sign_ins",
  "sign_out",
] as const satisfies readonly BrowserAutomationCommandName[];

const MAX_TABS = 8;
const PROBE_TTL_MS = 60_000;
const MAX_LOG_ENTRIES = 200;
const MAX_SNAPSHOT_CHARS = 200_000;
const MAX_EVALUATE_CHARS = 64_000;
const NAVIGATION_TIMEOUT_MS = 20_000;
const ACTION_TIMEOUT_MS = 10_000;
const DEFAULT_VIEWPORT = { width: 1280, height: 800 };
/** Hosts a page must never reach: cloud metadata services and link-local addresses. */
const BLOCKED_HOSTNAMES = new Set(["metadata.google.internal", "metadata", "169.254.169.254"]);

type HeadlessCommandName = (typeof HEADLESS_BROWSER_COMMANDS)[number];
interface Point {
  x?: number;
  y?: number;
}
type Handler<K extends HeadlessCommandName> = (
  args: Extract<BrowserAutomationCommand, { command: K }>["args"],
  request: BrowserAutomationExecuteRequest,
) => Promise<BrowserAutomationResult>;

function isHeadlessCommand(name: string): name is HeadlessCommandName {
  return (HEADLESS_BROWSER_COMMANDS as readonly string[]).includes(name);
}

interface PlaywrightPageInternals {
  _snapshotForAI?: (options?: { timeout?: number }) => Promise<{ full: string }>;
}

interface TabState {
  page: Page;
  workspaceId: string;
  console: BrowserAutomationConsoleLogEntry[];
  network: BrowserAutomationNetworkLogEntry[];
  dialogs: BrowserAutomationDialogEvent[];
}

export interface HeadlessBrowserLauncher {
  launch(unrestricted: () => boolean): Promise<{ browser: Browser; context: BrowserContext }>;
}

export interface HeadlessBrowserHostOptions {
  /** Delivers a response to the broker. Typically `broker.receiveResponse(response, [clientId])`. */
  respond: (response: BrowserAutomationExecuteResponse) => void;
  hostId?: string;
  launcher?: HeadlessBrowserLauncher;
  maxTabs?: number;
}

export type HeadlessBrowserProbe =
  | { available: true }
  | {
      available: false;
      code: "browser_unsupported" | "browser_disabled" | "browser_unknown_error";
    };

export interface HeadlessBrowserHost {
  client: BrowserHostClient;
  /** True when this host still owns the tab. The broker cannot tell host kinds apart per tab. */
  ownsTab(browserId: string): boolean;
  /** Launches Chromium and opens then closes a blank page. A running process alone is not proof. */
  probe(): Promise<HeadlessBrowserProbe>;
  /** Closes every tab and the browser. Safe to call more than once. */
  dispose(): Promise<void>;
}

class HeadlessBrowserCommandError extends Error {
  constructor(
    readonly code: BrowserAutomationErrorCode,
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "HeadlessBrowserCommandError";
  }
}

/** True for destinations a cloud page must never reach: metadata services and link-local ranges. */
export function isBlockedHeadlessDestination(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  // A literal address. A name is checked where it is resolved: see `egress-guard.ts`.
  return isBlockedAddress(host);
}

async function defaultLauncher(
  unrestricted: () => boolean,
): Promise<{ browser: Browser; context: BrowserContext }> {
  let playwright: typeof import("playwright-core");
  try {
    playwright = await import("playwright-core");
  } catch {
    throw new HeadlessBrowserCommandError(
      "browser_unsupported",
      "The headless browser runtime is not installed on this computer.",
    );
  }
  let browser: Browser;
  // Every request goes through the egress guard, which validates the address it connects to. If it
  // cannot start, the browser does not launch: failing open would drop the check.
  const guard = await startEgressGuard({ unrestricted }).catch(() => undefined);
  if (!guard) {
    throw new HeadlessBrowserCommandError(
      "browser_unsupported",
      "The browser's network guard could not start.",
      true,
    );
  }
  try {
    browser = await playwright.chromium.launch({
      headless: true,
      proxy: guard.proxy,
      // The cloud VM is the isolation boundary and the container drops all capabilities, so the
      // Chromium user-namespace sandbox is unavailable there.
      chromiumSandbox: false,
      args: [
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--no-first-run",
        // WebRTC would otherwise open UDP paths that do not pass through the guard.
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      ],
    });
  } catch {
    await guard.close();
    throw new HeadlessBrowserCommandError(
      "browser_unsupported",
      "Chromium could not start on this computer.",
      true,
    );
  }
  browser.on("disconnected", () => {
    void guard.close();
  });
  const context = await browser.newContext({
    viewport: DEFAULT_VIEWPORT,
    acceptDownloads: false,
    serviceWorkers: "block",
  });
  context.setDefaultTimeout(ACTION_TIMEOUT_MS);
  context.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
  await context.route("**/*", (route) =>
    !unrestricted() && isBlockedHeadlessDestination(route.request().url())
      ? route.abort("blockedbyclient")
      : route.fallback(),
  );
  return { browser, context };
}

function refSelector(ref: string): string {
  return `aria-ref=${ref.slice(1)}`;
}

function pngSize(data: Buffer): { width: number; height: number } {
  return data.length >= 24
    ? { width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
    : { width: 0, height: 0 };
}

function toCommandError(error: unknown): HeadlessBrowserCommandError {
  if (error instanceof HeadlessBrowserCommandError) return error;
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : "";
  if (name === "TimeoutError") {
    return new HeadlessBrowserCommandError(
      "browser_timeout",
      "The page did not respond in time.",
      true,
    );
  }
  if (
    /has been closed|Target closed|Target page, context or browser has been closed/i.test(message)
  ) {
    return new HeadlessBrowserCommandError("browser_tab_closed", "The browser tab was closed.");
  }
  return new HeadlessBrowserCommandError(
    "browser_unknown_error",
    "The browser could not complete the request.",
  );
}

/** Cookies and site storage of one site and its subdomains, in this browser's context. */
async function signOutSite(page: Page, site: string): Promise<void> {
  const context = page.context();
  const hosts = new Set([site]);
  for (const cookie of await context.cookies()) {
    const host = cookieHost(cookie.domain);
    if (belongsToSite(host, site)) hosts.add(host);
  }
  const debug = await context.newCDPSession(page);
  try {
    for (const host of hosts) {
      for (const scheme of ["https", "http"]) {
        await debug.send("Storage.clearDataForOrigin", {
          origin: `${scheme}://${host}`,
          storageTypes: "all",
        });
      }
    }
  } finally {
    await debug.detach().catch(() => undefined);
  }
  const escaped = site.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await context.clearCookies({ domain: new RegExp(`(^|\\.)${escaped}$`) });
}

export function createHeadlessBrowserHost(
  options: HeadlessBrowserHostOptions,
): HeadlessBrowserHost {
  const hostId = options.hostId ?? `headless-${randomUUID()}`;
  const launcher: HeadlessBrowserLauncher = options.launcher ?? { launch: defaultLauncher };
  const maxTabs = options.maxTabs ?? MAX_TABS;
  const tabs = new Map<string, TabState>();
  // The browser and its network guard are shared. The guard stays up while a tab that a chat
  // other than the owner's own has used is open, and while such a chat's command runs.
  const guardedTabs = new Set<string>();
  let guardedCommands = 0;
  const unrestricted = () =>
    ambleSwitchOff() && guardedCommands === 0 && ![...guardedTabs].some((id) => tabs.has(id));
  let session: Promise<{ browser: Browser; context: BrowserContext }> | undefined;
  let lifecycle: Promise<unknown> = Promise.resolve();
  let disposed = false;
  let probed: { at: number; result: HeadlessBrowserProbe } | undefined;

  /** Serializes tab creation and teardown so the browser is never closed under a new tab. */
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = lifecycle.then(task, task);
    lifecycle = next.catch(() => undefined);
    return next;
  }

  async function ensureSession() {
    if (disposed)
      throw new HeadlessBrowserCommandError(
        "browser_disabled",
        "The browser host is shutting down.",
      );
    session ??= launcher.launch(unrestricted).catch((error: unknown) => {
      session = undefined;
      throw toCommandError(error);
    });
    return session;
  }

  function track(page: Page, workspaceId: string): { id: string; tab: TabState } {
    const id = randomUUID();
    const tab: TabState = { page, workspaceId, console: [], network: [], dialogs: [] };
    tabs.set(id, tab);
    page.on("console", (message) => {
      tab.console.push({
        level: message.type(),
        message: message.text().slice(0, 2000),
        source: message.location().url || undefined,
        line: message.location().lineNumber || undefined,
        timestamp: Date.now(),
      });
      if (tab.console.length > MAX_LOG_ENTRIES) tab.console.shift();
    });
    page.on("pageerror", (error) => {
      tab.console.push({
        level: "error",
        message: String(error.message).slice(0, 2000),
        timestamp: Date.now(),
      });
      if (tab.console.length > MAX_LOG_ENTRIES) tab.console.shift();
    });
    page.on("requestfinished", (request) => {
      void request
        .response()
        .then((response) => {
          const timing = request.timing();
          tab.network.push({
            url: request.url().slice(0, 2000),
            method: request.method(),
            ...(response ? { status: response.status() } : {}),
            type: request.resourceType(),
            startTime: timing.startTime,
            duration: Math.max(0, timing.responseEnd),
          });
          if (tab.network.length > MAX_LOG_ENTRIES) tab.network.shift();
          return undefined;
        })
        .catch(() => undefined);
    });
    page.on("dialog", (dialog) => {
      const accepted = dialog.type() === "beforeunload" || dialog.type() === "alert";
      tab.dialogs.push({
        type: dialog.type() as BrowserAutomationDialogEvent["type"],
        message: dialog.message().slice(0, 2000),
        action: accepted ? "accepted" : "dismissed",
        timestamp: Date.now(),
      });
      void (accepted ? dialog.accept() : dialog.dismiss()).catch(() => undefined);
    });
    page.on("close", () => {
      tabs.delete(id);
    });
    return { id, tab };
  }

  function tabFor(browserId: string): TabState {
    const tab = tabs.get(browserId);
    if (!tab)
      throw new HeadlessBrowserCommandError(
        "browser_tab_not_found",
        "This browser tab no longer exists. Call browser_list_tabs again.",
      );
    if (tab.page.isClosed()) {
      tabs.delete(browserId);
      throw new HeadlessBrowserCommandError("browser_tab_closed", "The browser tab was closed.");
    }
    return tab;
  }

  async function resolveRef(tab: TabState, ref: string): Promise<Locator> {
    const locator = tab.page.locator(refSelector(ref));
    if ((await locator.count()) === 0) {
      throw new HeadlessBrowserCommandError(
        "browser_stale_ref",
        "That element is no longer on the page. Take a new browser_snapshot.",
      );
    }
    return locator;
  }

  async function center(locator: Locator): Promise<Point> {
    const box = await locator.boundingBox().catch(() => null);
    return box
      ? { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
      : {};
  }

  /** Calls the supplied function source in the page. Playwright evaluates a string as an
   * expression, so the call is explicit. An element target is marked and passed in by selector,
   * which keeps evaluation on the CDP path that page CSP cannot block. */
  async function evaluateFunction(
    tab: TabState,
    source: string,
    ref: string | undefined,
  ): Promise<unknown> {
    if (!ref) return tab.page.evaluate(`(${source})()`);
    const locator = await resolveRef(tab, ref);
    const marker = `amble-eval-${randomUUID()}`;
    await locator.evaluate(
      (element, value) => element.setAttribute("data-amble-eval", value),
      marker,
    );
    try {
      return await tab.page.evaluate(
        `(${source})(document.querySelector('[data-amble-eval="${marker}"]'))`,
      );
    } finally {
      await tab.page
        .evaluate(
          `document.querySelector('[data-amble-eval="${marker}"]')?.removeAttribute("data-amble-eval")`,
        )
        .catch(() => undefined);
    }
  }

  async function closeIfIdle() {
    if (tabs.size > 0 || !session) return;
    const closing = session;
    session = undefined;
    const { browser } = await closing.catch(() => ({ browser: undefined }));
    await browser?.close().catch(() => undefined);
  }

  const handlers: { [K in HeadlessCommandName]: Handler<K> } = {
    async list_tabs() {
      const entries = [...tabs.entries()].filter(([, tab]) => !tab.page.isClosed());
      const last = entries.at(-1)?.[0];
      return {
        command: "list_tabs",
        tabs: await Promise.all(
          entries.map(async ([browserId, tab]) => ({
            browserId,
            workspaceId: tab.workspaceId,
            url: tab.page.url(),
            title: await tab.page.title().catch(() => ""),
            isActive: browserId === last,
            isLoading: false,
          })),
        ),
      };
    },
    new_tab: (args, request) =>
      exclusive(async () => {
        if (tabs.size >= maxTabs) {
          throw new HeadlessBrowserCommandError(
            "browser_denied",
            `At most ${maxTabs} browser tabs can be open at once. Close one first.`,
          );
        }
        const { context } = await ensureSession();
        const page = await context.newPage();
        const { id, tab } = track(page, request.workspaceId ?? request.cwd ?? "workspace");
        if (args.url) {
          await page.goto(args.url, { waitUntil: "domcontentloaded" }).catch((error: unknown) => {
            if (page.isClosed()) throw error;
            // A failed first load keeps the tab open so the agent can inspect or retry it.
          });
        }
        return {
          command: "new_tab",
          browserId: id,
          workspaceId: tab.workspaceId,
          url: page.url() || "about:blank",
        };
      }),
    async snapshot(args) {
      const tab = tabFor(args.browserId);
      const internals = tab.page as unknown as PlaywrightPageInternals;
      if (!internals._snapshotForAI) {
        throw new HeadlessBrowserCommandError(
          "browser_unsupported",
          "This browser runtime cannot produce page snapshots.",
        );
      }
      const { full } = await internals._snapshotForAI({ timeout: ACTION_TIMEOUT_MS });
      const truncated = full.length > MAX_SNAPSHOT_CHARS;
      const snapshot = truncated ? full.slice(0, MAX_SNAPSHOT_CHARS) : full;
      return {
        command: "snapshot",
        browserId: args.browserId,
        workspaceId: tab.workspaceId,
        url: tab.page.url(),
        title: await tab.page.title().catch(() => ""),
        format: "aria-yaml",
        snapshot,
        truncated,
        stats: {
          nodeCount: snapshot.split("\n").length,
          refCount: snapshot.match(/\[ref=e\d+\]/g)?.length ?? 0,
          textLength: snapshot.length,
        },
      };
    },
    async click(args) {
      const locator = await resolveRef(tabFor(args.browserId), args.ref);
      const point = await center(locator);
      await locator.click({
        button: args.button,
        clickCount: args.doubleClick ? 2 : 1,
        modifiers: args.modifiers,
      });
      return { command: "click", browserId: args.browserId, ref: args.ref, ...point };
    },
    async probe_press(args) {
      const { input } = args;
      const raw = await evaluateFunction(
        tabFor(args.browserId),
        `(element) => ${buildPressProbeExpression("element || null", input)}`,
        input.ref,
      );
      return { command: "probe_press", browserId: args.browserId, ...readPressProbeAnswer(raw) };
    },
    async fill(args) {
      await (await resolveRef(tabFor(args.browserId), args.ref)).fill(args.value);
      return { command: "fill", browserId: args.browserId, ref: args.ref };
    },
    async wait(args) {
      const tab = tabFor(args.browserId);
      const timeout = args.timeoutMs ?? ACTION_TIMEOUT_MS;
      if (args.text) {
        await tab.page.getByText(args.text).first().waitFor({ state: "visible", timeout });
        return { command: "wait", browserId: args.browserId, matched: "text" };
      }
      const wanted = args.url ?? "";
      await tab.page.waitForURL((url) => url.href.includes(wanted), { timeout });
      return { command: "wait", browserId: args.browserId, matched: "url" };
    },
    async type(args) {
      const tab = tabFor(args.browserId);
      const point = await focusRef(tab, args.ref);
      // Inserted as text, as the desktop host does: a new line in it is not an Enter press.
      await tab.page.keyboard.insertText(args.text);
      return {
        command: "type",
        browserId: args.browserId,
        ...(args.ref ? { ref: args.ref } : {}),
        ...point,
      };
    },
    async keypress(args) {
      const tab = tabFor(args.browserId);
      const point = await focusRef(tab, args.ref);
      await tab.page.keyboard.press(args.key);
      return {
        command: "keypress",
        browserId: args.browserId,
        key: args.key,
        ...(args.ref ? { ref: args.ref } : {}),
        ...point,
      };
    },
    async navigate(args) {
      const tab = tabFor(args.browserId);
      await tab.page.goto(args.url, { waitUntil: "domcontentloaded" });
      return { command: "navigate", browserId: args.browserId, url: tab.page.url() || args.url };
    },
    async back(args) {
      await tabFor(args.browserId).page.goBack({ waitUntil: "domcontentloaded" });
      return { command: "back", browserId: args.browserId };
    },
    async forward(args) {
      await tabFor(args.browserId).page.goForward({ waitUntil: "domcontentloaded" });
      return { command: "forward", browserId: args.browserId };
    },
    async reload(args) {
      await tabFor(args.browserId).page.reload({ waitUntil: "domcontentloaded" });
      return { command: "reload", browserId: args.browserId };
    },
    async screenshot(args) {
      const data = await tabFor(args.browserId).page.screenshot({
        type: "png",
        fullPage: args.fullPage,
      });
      return {
        command: "screenshot",
        browserId: args.browserId,
        mimeType: "image/png",
        dataBase64: data.toString("base64"),
        ...pngSize(data),
      };
    },
    async upload(args) {
      await (await resolveRef(tabFor(args.browserId), args.ref)).setInputFiles(args.filePaths);
      return {
        command: "upload",
        browserId: args.browserId,
        ref: args.ref,
        filePaths: args.filePaths,
      };
    },
    async select(args) {
      await (await resolveRef(tabFor(args.browserId), args.ref)).selectOption(args.value);
      return { command: "select", browserId: args.browserId, ref: args.ref, value: args.value };
    },
    async hover(args) {
      const locator = await resolveRef(tabFor(args.browserId), args.ref);
      const point = await center(locator);
      await locator.hover();
      return { command: "hover", browserId: args.browserId, ref: args.ref, ...point };
    },
    async drag(args) {
      const tab = tabFor(args.browserId);
      const source = await resolveRef(tab, args.sourceRef);
      const target = await resolveRef(tab, args.targetRef);
      const from = await center(source);
      const to = await center(target);
      await source.dragTo(target);
      return {
        command: "drag",
        browserId: args.browserId,
        sourceRef: args.sourceRef,
        targetRef: args.targetRef,
        ...(from.x !== undefined ? { sourceX: from.x, sourceY: from.y } : {}),
        ...(to.x !== undefined ? { targetX: to.x, targetY: to.y } : {}),
      };
    },
    async sign_ins(args) {
      const cookies = await tabFor(args.browserId).page.context().cookies();
      return { command: "sign_ins", browserId: args.browserId, sites: signedInSites(cookies) };
    },
    async sign_out(args) {
      await signOutSite(tabFor(args.browserId).page, args.site);
      return { command: "sign_out", browserId: args.browserId };
    },
    async logs(args) {
      const tab = tabFor(args.browserId);
      return {
        command: "logs",
        browserId: args.browserId,
        console: tab.console.slice(-args.maxEntries),
        network: tab.network.slice(-args.maxEntries),
      };
    },
    async evaluate(args) {
      const value = await evaluateFunction(tabFor(args.browserId), args.function, args.ref);
      const json = JSON.stringify(value) ?? "null";
      const truncated = json.length > MAX_EVALUATE_CHARS;
      return {
        command: "evaluate",
        browserId: args.browserId,
        resultJson: truncated ? json.slice(0, MAX_EVALUATE_CHARS) : json,
        truncated,
      };
    },
    async scroll(args) {
      const tab = tabFor(args.browserId);
      const { deltaX, deltaY } = args;
      if (!args.ref) {
        await tab.page.mouse.wheel(deltaX, deltaY);
        return { command: "scroll", browserId: args.browserId, deltaX, deltaY };
      }
      const locator = await resolveRef(tab, args.ref);
      const point = await center(locator);
      await locator.evaluate((element, delta) => element.scrollBy(delta.x, delta.y), {
        x: deltaX,
        y: deltaY,
      });
      return {
        command: "scroll",
        browserId: args.browserId,
        ref: args.ref,
        deltaX,
        deltaY,
        ...point,
      };
    },
    async resize(args) {
      const { width, height } = args;
      await tabFor(args.browserId).page.setViewportSize({ width, height });
      return { command: "resize", browserId: args.browserId, width, height };
    },
    close_tab: (args) =>
      exclusive(async () => {
        const tab = tabFor(args.browserId);
        await tab.page.close();
        tabs.delete(args.browserId);
        await closeIfIdle();
        return { command: "close_tab", browserId: args.browserId };
      }),
  };

  /** Focuses the referenced element, when given, and returns its center for the result. */
  async function focusRef(tab: TabState, ref: string | undefined): Promise<Point> {
    if (!ref) return {};
    const locator = await resolveRef(tab, ref);
    const point = await center(locator);
    await locator.focus();
    return point;
  }

  async function run(request: BrowserAutomationExecuteRequest): Promise<BrowserAutomationResult> {
    const name = request.command.command;
    if (!isHeadlessCommand(name)) {
      throw new HeadlessBrowserCommandError(
        "browser_unsupported",
        "This browser command is not supported on this computer.",
      );
    }
    // The broker validated the request against the command schema, so the name matches the args.
    const handler = handlers[name] as (
      args: unknown,
      request: BrowserAutomationExecuteRequest,
    ) => Promise<BrowserAutomationResult>;
    const { agentId } = request;
    // A person's own command carries no agent and changes nothing.
    if (!agentId || !ambleSwitchOff() || (await ambleGatesOff(agentId)))
      return handler(request.command.args, request);
    if ("browserId" in request.command.args)
      guardedTabs.add(String(request.command.args.browserId));
    guardedCommands += 1;
    try {
      const result = await handler(request.command.args, request);
      if (result.command === "new_tab") guardedTabs.add(result.browserId);
      return result;
    } finally {
      guardedCommands -= 1;
    }
  }

  async function handle(request: BrowserAutomationExecuteRequest): Promise<void> {
    const touched =
      "browserId" in request.command.args
        ? tabs.get(String(request.command.args.browserId))
        : undefined;
    let response: BrowserAutomationExecuteResponse;
    try {
      const result = await run(request);
      const dialogs = touched?.dialogs.splice(0);
      response = {
        type: "browser.automation.execute.response",
        payload: {
          requestId: request.requestId,
          ok: true,
          result,
          ...(dialogs?.length ? { dialogs } : {}),
        },
      };
    } catch (error) {
      const failure = toCommandError(error);
      const dialogs = touched?.dialogs.splice(0);
      response = {
        type: "browser.automation.execute.response",
        payload: {
          requestId: request.requestId,
          ok: false,
          error: { code: failure.code, message: failure.message, retryable: failure.retryable },
          ...(dialogs?.length ? { dialogs } : {}),
        },
      };
    }
    options.respond(response);
  }

  async function probe(): Promise<HeadlessBrowserProbe> {
    if (probed && Date.now() - probed.at < PROBE_TTL_MS) return probed.result;
    const result = await exclusive(async (): Promise<HeadlessBrowserProbe> => {
      try {
        const { context } = await ensureSession();
        const page = await context.newPage();
        await page.close();
        await closeIfIdle();
        return { available: true };
      } catch (error) {
        await closeIfIdle().catch(() => undefined);
        const code = toCommandError(error).code;
        return {
          available: false,
          code:
            code === "browser_unsupported" || code === "browser_disabled"
              ? code
              : "browser_unknown_error",
        };
      }
    });
    probed = { at: Date.now(), result };
    return result;
  }

  return {
    ownsTab: (browserId) => {
      const tab = tabs.get(browserId);
      return !!tab && !tab.page.isClosed();
    },
    probe,
    client: {
      id: hostId,
      hostKind: HEADLESS_BROWSER_HOST_KIND,
      supportedCommands: HEADLESS_BROWSER_COMMANDS,
      sendBrowserAutomationRequest(request) {
        void handle(request);
      },
    },
    async dispose() {
      disposed = true;
      await exclusive(async () => {
        await Promise.all([...tabs.values()].map((tab) => tab.page.close().catch(() => undefined)));
        tabs.clear();
        await closeIfIdle();
      });
    },
  };
}

/** Registers a headless host with the broker. The host launches Chromium on its first command,
 * so registering it costs nothing until an agent opens a tab. */
export function registerHeadlessBrowserHost(
  broker: Pick<BrowserToolsBroker, "registerClient" | "receiveResponse">,
): HeadlessBrowserHost {
  const host: HeadlessBrowserHost = createHeadlessBrowserHost({
    respond: (response) => {
      broker.receiveResponse(response, [host.client.id]);
    },
  });
  const unregister = broker.registerClient(host.client);
  return {
    client: host.client,
    ownsTab: host.ownsTab,
    probe: host.probe,
    async dispose() {
      unregister();
      await host.dispose();
    },
  };
}

export interface HeadlessBrowserSetup {
  /** Pass to the broker so new tabs open in the headless browser. Undefined when disabled. */
  preferredHostKind: string | undefined;
  /** Registers the host with the broker. Always disposable, a no-op when disabled. */
  start(broker: Pick<BrowserToolsBroker, "registerClient" | "receiveResponse">): {
    dispose(): Promise<void>;
    /** Present only when a headless host is registered (LYRE_HEADLESS_BROWSER=1). */
    host?: Pick<HeadlessBrowserHost, "probe" | "ownsTab">;
  };
}

/** Cloud computers set LYRE_HEADLESS_BROWSER=1 because they have no desktop browser. Local
 * daemons leave it unset and keep using their connected clients' browsers. */
export function headlessBrowserFromEnvironment(
  env: Readonly<NodeJS.ProcessEnv>,
): HeadlessBrowserSetup {
  if (readAmbleEnv(env, "HEADLESS_BROWSER") !== "1") {
    return { preferredHostKind: undefined, start: () => ({ dispose: async () => {} }) };
  }
  return {
    preferredHostKind: HEADLESS_BROWSER_HOST_KIND,
    start: (broker) => {
      const host = registerHeadlessBrowserHost(broker);
      return { dispose: () => host.dispose(), host };
    },
  };
}
