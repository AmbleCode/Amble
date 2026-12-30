import type { ChildProcess } from "node:child_process";
import { homedir } from "node:os";
import { execCommand } from "../../../../utils/spawn.js";
import { observeDeviceChallenge, type DeviceChallenge } from "../device-challenge.js";
import type { NativeAccountSetup, NativeAccountSetupInput } from "../index.js";
import {
  createProviderEnv,
  createProviderEnvSpec,
  resolveProviderLaunch,
  type ProviderRuntimeSettings,
} from "../../../../server/agent/provider-launch-config.js";
import { spawnProcess, type SpawnProcessOptions } from "../../../../utils/spawn.js";
import { terminateWithTreeKill } from "../../../../utils/tree-kill.js";
import {
  assertCopilotAccountCommand,
  copilotAccountEnv,
  COPILOT_ACCOUNT_DIAGNOSTICS,
  copilotHome,
  copilotCliIdentity,
  copilotCommandArgs,
} from "../../../../server/agent/providers/copilot/index.js";

export type CopilotAccountAuth = "authenticated" | "required" | "unknown";
export interface CopilotAccountProbeResult {
  auth: CopilotAccountAuth;
  diagnosticCode?: string;
  canLoginWithCode?: boolean;
  verificationUrl?: string;
  userCode?: string;
}
export interface CopilotAccountCommand {
  command: string;
  args: string[];
  options: SpawnProcessOptions;
}

/** Session setup owner manages login timeout, cancellation, deduplication and exit. */
export function copilotAccountLoginCommand(input: {
  command: string;
  args?: string[];
  home: string;
  options?: SpawnProcessOptions;
  method?: "browser" | "code";
}): CopilotAccountCommand {
  assertCopilotAccountCommand(input.args ?? []);
  return {
    command: input.command,
    args: [
      ...(input.args ?? []),
      "login",
      input.method === "code" ? "--device-code" : "--web-flow",
    ],
    options: {
      ...input.options,
      envOverlay: { ...input.options?.envOverlay, ...copilotAccountEnv(input.home) },
      stdio: input.method === "code" ? ["ignore", "pipe", "pipe"] : "ignore",
    },
  };
}

/** SDK's native auth.getStatus only; no models, sessions, prompts or token reads. */
export async function checkCopilotAccountAuth(
  input: {
    command: string;
    args?: string[];
    home: string;
    options?: SpawnProcessOptions;
    signal?: AbortSignal;
  },
  dependencies: {
    spawn?: typeof spawnProcess;
    terminate?: (child: ChildProcess) => Promise<unknown>;
    timeoutMs?: number;
  } = {},
): Promise<CopilotAccountProbeResult> {
  const unknown = (): CopilotAccountProbeResult => ({
    auth: "unknown",
    diagnosticCode: COPILOT_ACCOUNT_DIAGNOSTICS.SETUP_UNAVAILABLE,
  });
  try {
    assertCopilotAccountCommand(input.args ?? []);
  } catch {
    return unknown();
  }
  if (input.signal?.aborted) return unknown();
  let child: ChildProcess;
  try {
    child = (dependencies.spawn ?? spawnProcess)(
      input.command,
      [...(input.args ?? []), "--headless", "--stdio", "--no-auto-update"],
      {
        ...input.options,
        envOverlay: { ...input.options?.envOverlay, ...copilotAccountEnv(input.home) },
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
  } catch {
    return unknown();
  }
  try {
    return await new Promise<CopilotAccountProbeResult>((resolve) => {
      let buffer = Buffer.alloc(0);
      let total = 0;
      let done = false;
      let complete: typeof resolve | undefined = resolve;
      const finish = (result: CopilotAccountProbeResult) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        input.signal?.removeEventListener("abort", abort);
        const settle = complete;
        complete = undefined;
        settle?.(result);
      };
      const abort = () => finish(unknown());
      const timer = setTimeout(
        abort,
        Math.min(Math.max(dependencies.timeoutMs ?? 10000, 1), 10000),
      );
      timer.unref();
      input.signal?.addEventListener("abort", abort, { once: true });
      child.once("error", abort);
      child.once("exit", abort);
      child.stderr?.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > 65536) abort();
      });
      child.stdin?.on("error", abort);
      child.stdout?.on("error", abort);
      child.stdout?.on("data", (chunk: Buffer) => {
        if (done) return;
        total += chunk.length;
        if (total > 65536) return abort();
        buffer = Buffer.concat([buffer, chunk]);
        while (buffer.length > 0) {
          const headerEnd = buffer.indexOf("\r\n\r\n");
          if (headerEnd < 0) return;
          const header = buffer.subarray(0, headerEnd).toString("ascii");
          const match = /^Content-Length: ([0-9]+)$/im.exec(header);
          if (!match) return abort();
          const length = Number(match[1]);
          if (!Number.isSafeInteger(length) || length < 1 || length > 65536) return abort();
          if (buffer.length < headerEnd + 4 + length) return;
          const body = buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString("utf8");
          buffer = buffer.subarray(headerEnd + 4 + length);
          try {
            const response = JSON.parse(body) as {
              jsonrpc?: string;
              id?: number;
              error?: unknown;
              result?: { isAuthenticated?: boolean; authType?: string };
            };
            if (response.id !== 1) continue;
            if (
              response.jsonrpc !== "2.0" ||
              response.error ||
              typeof response.result?.isAuthenticated !== "boolean"
            )
              return abort();
            const status = response.result;
            // A global gh login, environment token or BYOK key is not the selected native login.
            if (status.isAuthenticated && status.authType !== "user") return abort();
            return finish({ auth: status.isAuthenticated ? "authenticated" : "required" });
          } catch {
            return abort();
          }
        }
      });
      const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "auth.getStatus", params: {} });
      if (!child.stdin || !child.stdout || !child.stderr) return abort();
      child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
      if (input.signal?.aborted) abort();
    });
  } catch {
    return unknown();
  } finally {
    const terminate =
      dependencies.terminate ??
      ((target: ChildProcess) =>
        terminateWithTreeKill(target, { gracefulTimeoutMs: 500, forceTimeoutMs: 500 }));
    await terminate(child).catch(() => undefined);
    child.stdin?.destroy();
    child.stdout?.destroy();
    child.stderr?.destroy();
  }
}

/** Optional AgentClient setup factory. The session composition owner retains it. */
export function createCopilotNativeAccountSetup(
  input: NativeAccountSetupInput & {
    runtimeSettings?: ProviderRuntimeSettings;
    selectedAccountHome?: string;
  },
  dependencies: {
    spawn?: typeof spawnProcess;
    terminate?: (child: ChildProcess) => Promise<unknown>;
    resolveLaunch?: typeof resolveProviderLaunch;
    timeoutMs?: number;
    loginTimeoutMs?: number;
    run?: typeof execCommand;
  } = {},
): NativeAccountSetup | undefined {
  if (input.service !== undefined) return undefined; // Copilot has one native login service.
  const settings = input.runtimeSettings;
  const env = createProviderEnv({ runtimeSettings: settings });
  if (!copilotCliIdentity(env)) return undefined;
  try {
    assertCopilotAccountCommand(copilotCommandArgs(settings));
  } catch {
    return undefined;
  }
  const home = input.selectedAccountHome ?? copilotHome(env);
  let loginJob:
    | {
        promise: Promise<CopilotAccountProbeResult>;
        finish: (status: CopilotAccountProbeResult) => void;
        child?: ChildProcess;
        challenge?: DeviceChallenge;
      }
    | undefined;
  let generation = 0;
  const probes = new Set<AbortController>();
  const terminate =
    dependencies.terminate ??
    ((child: ChildProcess) =>
      terminateWithTreeKill(child, { gracefulTimeoutMs: 500, forceTimeoutMs: 500 }));
  const launch = async () => {
    const prefix = await (dependencies.resolveLaunch ?? resolveProviderLaunch)({
      defaultBinary: "copilot",
      commandConfig: settings?.command,
    });
    return {
      ...prefix,
      home,
      options: {
        ...createProviderEnvSpec({ runtimeSettings: settings }),
        cwd: input.cwd ?? homedir(),
      },
    };
  };
  const unknown = (): CopilotAccountProbeResult => ({
    auth: "unknown",
    diagnosticCode: COPILOT_ACCOUNT_DIAGNOSTICS.SETUP_UNAVAILABLE,
  });
  let codeSupported: boolean | undefined;
  const check = async (): Promise<CopilotAccountProbeResult> => {
    const controller = new AbortController();
    probes.add(controller);
    try {
      const config = await launch();
      const status = await checkCopilotAccountAuth(
        { ...config, signal: controller.signal },
        dependencies,
      );
      if (status.auth === "required" && codeSupported === undefined && !controller.signal.aborted) {
        const help = await (dependencies.run ?? execCommand)(
          config.command,
          [...config.args, "login", "--help"],
          { ...config.options, timeout: 5000, maxBuffer: 16384, signal: controller.signal },
        ).catch(() => undefined);
        codeSupported = Boolean(
          help?.stdout.includes("--device-code") && help.stdout.includes("--web-flow"),
        );
      }
      return {
        ...status,
        ...(codeSupported ? { canLoginWithCode: true } : {}),
        ...loginJob?.challenge,
      };
    } catch {
      return unknown();
    } finally {
      probes.delete(controller);
    }
  };
  const cancel = async () => {
    generation++;
    for (const controller of probes) controller.abort();
    const child = loginJob?.child;
    loginJob?.finish(unknown());
    if (child) await terminate(child).catch(() => undefined);
  };
  const login = (method?: "browser" | "code"): Promise<CopilotAccountProbeResult> => {
    if (loginJob) return loginJob.promise;
    const started = generation;
    let complete: ((status: CopilotAccountProbeResult) => void) | undefined;
    const promise = new Promise<CopilotAccountProbeResult>((resolve) => {
      complete = resolve;
    });
    const timer = setTimeout(
      () => {
        void cancel();
      },
      Math.min(Math.max(dependencies.loginTimeoutMs ?? 180000, 1), 180000),
    );
    timer.unref();
    const job: NonNullable<typeof loginJob> = {
      promise,
      child: undefined as ChildProcess | undefined,
      finish: (status: CopilotAccountProbeResult) => {
        if (!complete) return;
        clearTimeout(timer);
        const settle = complete;
        complete = undefined;
        if (loginJob === job) loginJob = undefined;
        settle(status);
      },
    };
    loginJob = job;
    const current = () => loginJob === job && generation === started;
    void (async () => {
      try {
        const status = await check();
        if (!current()) return;
        if (status.auth !== "required") return job.finish(status);
        if (method === "code" && !codeSupported) return job.finish(unknown());
        const config = copilotAccountLoginCommand({ ...(await launch()), method });
        if (!current()) return;
        const child = (dependencies.spawn ?? spawnProcess)(
          config.command,
          config.args,
          config.options,
        );
        job.child = child;
        if (method === "code")
          observeDeviceChallenge(child, "copilot", (challenge) => {
            if (current()) job.challenge = challenge;
          });
        // Native exit success alone is not account proof. The promise remains
        // pending through browser sign-in, then checks selected-home user auth.
        child.once("error", () => {
          if (!current()) return;
          void cancel();
        });
        child.once("exit", (code) => {
          if (!current()) return;
          job.child = undefined;
          if (code !== 0) return job.finish(unknown());
          void check().then((finalStatus) => {
            if (current()) return job.finish(finalStatus);
            return undefined;
          });
        });
      } catch {
        if (current()) job.finish(unknown());
      }
    })();
    return promise;
  };
  return {
    check,
    cancel,
    login,
  };
}
