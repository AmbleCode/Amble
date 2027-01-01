import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, type Theme } from "@/styles/theme";
import { StartupSplashScreen } from "./startup-splash-screen";
import { DaemonStartService } from "@/runtime/daemon-start-service";

/**
 * The failure page is exercised as the person sees it: the real screen, the real
 * repair feature, and the real daemon start service, against an isolated fake desktop
 * host. No daemon, no process and no home on this computer is touched.
 */
vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const lookup = (key: string): unknown =>
    key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        en,
      );
  const t = (key: string, options?: Record<string, unknown>) => {
    const value = lookup(key);
    if (typeof value !== "string") return key;
    if (!options) return value;
    return value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
      options[name] === undefined ? "" : String(options[name]),
    );
  };
  return {
    ...actual,
    useTranslation: () => ({
      t,
    }),
  };
});

vi.mock("react-native-unistyles", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-unistyles")>();
  const current = (): Theme => darkTheme;
  return {
    ...actual,
    useUnistyles: () => ({ theme: current(), rt: {} }),
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
  };
});

const SPLASH_ERROR =
  "DAEMON_STATE_READ_FAILED: Cannot read daemon state at C:\\Users\\fixture\\.amble\\lyre.pid";

const REPAIRED_PAYLOAD = {
  code: "REPAIRED",
  file: "C:\\Users\\fixture\\.amble\\lyre.pid",
  backupPath: "C:\\Users\\fixture\\.amble\\lyre.pid.corrupt-2026-10-18T12-00-00-000Z.bak",
  sizeBytes: 96,
  corruption: "unparseable-json",
  ownership: {
    evidence: "none",
    reason: null,
    pid: null,
    lockUnreadable: true,
    probes: [{ listen: "\\\\.\\pipe\\amble-desktop-fixture", state: "idle" }],
  },
  error: "startup file is not JSON (null bytes)",
};

const BLOCKED_PAYLOAD = {
  ...REPAIRED_PAYLOAD,
  code: "BLOCKED_OWNER_RUNNING",
  backupPath: null,
  ownership: {
    evidence: "owner-running",
    reason: "configured-listen",
    pid: null,
    lockUnreadable: true,
    probes: [{ listen: "127.0.0.1:6767", state: "serving" }],
  },
  error: null,
};

const RUNNING_STATUS = {
  serverId: "srv_local",
  status: "running",
  listen: "pipe://amble-fixture",
  hostname: "fixture",
  pid: 4242,
  home: "C:\\fixture",
  version: "0.1.8",
  desktopManaged: true,
  ownedByDesktop: true,
  startedAt: "2026-10-18T12:00:00.000Z",
  error: null,
};

interface FakeHost {
  platform: string;
  invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
  events: { on(): Promise<() => void> };
}

const fixture = vi.hoisted(() => ({
  commands: [] as string[],
  repair: async (): Promise<unknown> => null,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function installFakeHost(): void {
  const host: FakeHost = {
    platform: "win32",
    invoke: async (command) => {
      fixture.commands.push(command);
      if (command === "repair_startup_files") return await fixture.repair();
      if (command === "start_desktop_daemon") return RUNNING_STATUS;
      if (command === "desktop_daemon_status") return RUNNING_STATUS;
      if (command === "desktop_daemon_logs") {
        return { logPath: "C:\\fixture\\daemon.log", contents: "daemon log line\n" };
      }
      throw new Error(`Unknown desktop command: ${command}`);
    },
    events: { on: async () => () => {} },
  };
  (window as unknown as { ambleDesktop?: FakeHost }).ambleDesktop = host;
}

/** The failure page's props, built per render so each test owns its own start service. */
function failurePageProps(service: DaemonStartService) {
  return {
    splashError: SPLASH_ERROR,
    retry: async () => await service.startIfEnabled({ shouldStart: true }),
  };
}

function renderFailurePage(register = vi.fn(async () => undefined as never)) {
  const service = new DaemonStartService({
    store: {
      getHosts: () => [],
      upsertConnectionFromListen: register,
      probeNowIfUnconnected: async () => {},
    },
  });
  const props = failurePageProps(service);
  const view = render(<StartupSplashScreen bootstrapState={props} />);
  return { view, register };
}

beforeEach(() => {
  fixture.commands = [];
  fixture.repair = async () => null;
  installFakeHost();
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { ambleDesktop?: FakeHost }).ambleDesktop;
});

describe("daemon startup failure page", () => {
  test("the repair button shows progress, blocks a second click, and only reports success after the host is ready", async () => {
    const pending = deferred<unknown>();
    fixture.repair = async () => await pending.promise;
    const { view, register } = renderFailurePage();

    const button = view.getByTestId("startup-repair-button");
    expect(button.textContent).toContain("Repair startup files");
    fireEvent.click(button);

    await waitFor(() => expect(view.queryByTestId("startup-repair-progress")).not.toBeNull());
    expect(view.getByTestId("startup-repair-progress").textContent).toContain(
      "Checking the startup files",
    );
    expect(view.getByTestId("startup-repair-button").getAttribute("aria-busy")).toBe("true");
    // A second click while the first is in flight must not start another run.
    fireEvent.click(view.getByTestId("startup-repair-button"));
    expect(fixture.commands.filter((command) => command === "repair_startup_files")).toHaveLength(
      1,
    );
    expect(register).not.toHaveBeenCalled();

    pending.resolve(REPAIRED_PAYLOAD);

    await waitFor(() => expect(view.queryByTestId("startup-repair-result")).not.toBeNull());
    const result = view.getByTestId("startup-repair-result");
    expect(result.textContent).toContain("Repaired the startup file and started the local host.");
    expect(result.textContent).toContain("The original file was kept at");
    expect(result.textContent).toContain(REPAIRED_PAYLOAD.backupPath);
    expect(result.textContent).toContain("repair=REPAIRED");
    expect(view.queryByTestId("startup-repair-progress")).toBeNull();
    // The retry went through the existing start service, which registered the ready host.
    expect(fixture.commands).toContain("start_desktop_daemon");
    expect(register).toHaveBeenCalledExactlyOnceWith({
      listenAddress: RUNNING_STATUS.listen,
      serverId: RUNNING_STATUS.serverId,
      hostname: RUNNING_STATUS.hostname,
    });
  });

  test("a running Amble host blocks the repair, is reported with the next step, and starts nothing", async () => {
    fixture.repair = async () => BLOCKED_PAYLOAD;
    const { view, register } = renderFailurePage();

    fireEvent.click(view.getByTestId("startup-repair-button"));

    await waitFor(() => expect(view.queryByTestId("startup-repair-result")).not.toBeNull());
    const result = view.getByTestId("startup-repair-result");
    expect(result.textContent).toContain(
      "An Amble host is still running for this computer, so the startup file was left untouched.",
    );
    expect(result.textContent).toContain("Stop the Amble host for this computer, then try again.");
    expect(result.textContent).toContain("ownership=owner-running/configured-listen");
    expect(result.textContent).toContain("probe=127.0.0.1:6767 serving");
    expect(fixture.commands).not.toContain("start_desktop_daemon");
    expect(register).not.toHaveBeenCalled();
    // The person keeps the existing retry path.
    expect(view.getByText("Retry")).not.toBeNull();
  });

  test("a desktop host without the repair command reports the concrete result instead of a false repair", async () => {
    fixture.repair = async () => {
      throw new Error("Unknown desktop command: repair_startup_files");
    };
    const { view } = renderFailurePage();

    fireEvent.click(view.getByTestId("startup-repair-button"));

    await waitFor(() => expect(view.queryByTestId("startup-repair-result")).not.toBeNull());
    const result = view.getByTestId("startup-repair-result");
    expect(result.textContent).toContain(
      "This Amble version cannot repair startup files on the connected host.",
    );
    expect(result.textContent).toContain("repair=unavailable reason=command-rejected");
    expect(fixture.commands).not.toContain("start_desktop_daemon");
  });
});

/**
 * UI evidence for review: the real failure page at desktop and compact widths. The
 * screenshots land in the ignored repository `output/` tree.
 */
describe("daemon startup failure page evidence", () => {
  async function capture(name: string): Promise<void> {
    await page.screenshot({ path: `../../../../output/startup-repair-20261018/${name}.png` });
  }

  /** Wait for the log pane so the capture shows a settled page, not its loading state. */
  async function settled(view: { getByText: (text: string) => unknown }): Promise<void> {
    await waitFor(() => expect(view.getByText("daemon log line")).toBeTruthy());
  }

  test("captures the error page, progress, repaired and blocked results", async () => {
    await page.viewport(1280, 900);
    try {
      fixture.repair = async () => null;
      const first = renderFailurePage();
      await waitFor(() => expect(first.view.queryByTestId("startup-repair-button")).not.toBeNull());
      await settled(first.view);
      await capture("01-error-page-desktop");

      const pending = deferred<unknown>();
      fixture.repair = async () => await pending.promise;
      fireEvent.click(first.view.getByTestId("startup-repair-button"));
      await waitFor(() =>
        expect(first.view.queryByTestId("startup-repair-progress")).not.toBeNull(),
      );
      await capture("02-progress-desktop");
      pending.resolve(REPAIRED_PAYLOAD);
      await waitFor(() => expect(first.view.queryByTestId("startup-repair-result")).not.toBeNull());
      await settled(first.view);
      await capture("03-repaired-desktop");

      cleanup();
      fixture.repair = async () => BLOCKED_PAYLOAD;
      const blocked = renderFailurePage();
      await settled(blocked.view);
      fireEvent.click(blocked.view.getByTestId("startup-repair-button"));
      await waitFor(() =>
        expect(blocked.view.queryByTestId("startup-repair-result")).not.toBeNull(),
      );
      await capture("04-blocked-desktop");

      cleanup();
      await page.viewport(390, 844);
      fixture.repair = async () => REPAIRED_PAYLOAD;
      const compact = renderFailurePage();
      await settled(compact.view);
      fireEvent.click(compact.view.getByTestId("startup-repair-button"));
      await waitFor(() =>
        expect(compact.view.queryByTestId("startup-repair-result")).not.toBeNull(),
      );
      await capture("05-repaired-compact");
    } finally {
      await page.viewport(414, 896);
    }
  });
});
