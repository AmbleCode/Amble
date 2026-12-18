import {
  ContainerCliRuntime,
  createContainerCommandRunner,
} from "../../cloud/temporary-containers/index.js";
import {
  readSandboxToolsConfig,
  type SandboxToolsConfig,
  type SandboxToolsConfigRead,
} from "./config.js";
import { shouldSandbox, type SandboxSessionInfo } from "./decision.js";
import {
  SANDBOX_EXEC_TOOL,
  createSandboxToolExecutor,
  sandboxExecToolDefinition,
  type SandboxToolDefinition,
  type SandboxToolResult,
} from "./executor.js";
import { SandboxManager, type SandboxContainer } from "./manager.js";

/** Tools the Amble AI harness already offers whose execution moves into the container. */
export const SANDBOXED_FILE_TOOLS: ReadonlySet<string> = new Set([
  "read_file",
  "list_files",
  "grep",
  "write_file",
  "edit_file",
]);

const CONTAINER_CACHE_MS = 30_000;

const DAMAGED_SETTINGS_MESSAGE =
  "Sandbox settings are damaged, so this tool won't run. Fix them in Settings > Tools.";

/** Settings that cannot be read may have had the sandbox on, so nothing falls back to the host. */
function refusingSessionTools(): SandboxedSessionTools {
  return {
    replacesHostTerminals: true,
    extraToolDefinitions: () => [],
    handles: (name) => name === SANDBOX_EXEC_TOOL || SANDBOXED_FILE_TOOLS.has(name),
    executeTool: async () => ({
      content: DAMAGED_SETTINGS_MESSAGE,
      isError: true,
      detail: { type: "plain_text", text: DAMAGED_SETTINGS_MESSAGE },
    }),
  };
}

export interface SandboxedSessionTools {
  /** Added to the session's tools. */
  extraToolDefinitions(): SandboxToolDefinition[];
  /** True for tools this session must run in the container. */
  handles(name: string): boolean;
  executeTool(name: string, input: Record<string, unknown>): Promise<SandboxToolResult>;
  /** The session must not also offer host terminals: they run on this computer. */
  replacesHostTerminals: true;
}

export interface SandboxToolsHost {
  /** Null when this session is not sandboxed (the default). Reads settings each time. */
  forSession(session: SandboxSessionInfo): SandboxedSessionTools | null;
  manager: SandboxManager;
}

export interface SandboxToolsHostOptions {
  home: string;
  manager?: SandboxManager;
  readConfig?: () => SandboxToolsConfig;
  /** Reads the saved settings, including whether they could be read at all. */
  readSettings?: () => SandboxToolsConfigRead;
  now?: () => number;
}

export function createSandboxToolsHost(options: SandboxToolsHostOptions): SandboxToolsHost {
  const now = options.now ?? Date.now;
  const manager =
    options.manager ??
    (() => {
      const runtime = new ContainerCliRuntime();
      return new SandboxManager({
        home: options.home,
        runner: createContainerCommandRunner(),
        detectEngine: () => runtime.engine(),
        ...(typeof process.getuid === "function" && typeof process.getgid === "function"
          ? { hostUser: `${process.getuid()}:${process.getgid()}` }
          : {}),
      });
    })();
  const { readConfig } = options;
  const readSettings =
    options.readSettings ??
    (readConfig
      ? (): SandboxToolsConfigRead => ({ ok: true, config: readConfig(), fileState: "present" })
      : () => readSandboxToolsConfig(options.home));

  return {
    manager,
    forSession(session) {
      const read = readSettings();
      if (!read.ok) return refusingSessionTools();
      const { config } = read;
      if (!shouldSandbox(config, session)) return null;
      let cached: { at: number; value: Promise<SandboxContainer> } | null = null;
      const container = (): Promise<SandboxContainer> => {
        if (cached && now() - cached.at < CONTAINER_CACHE_MS) return cached.value;
        const value = manager.ensure(config, session);
        cached = { at: now(), value };
        value.catch(() => {
          if (cached?.value === value) cached = null;
        });
        return value;
      };
      const executor = createSandboxToolExecutor({ manager, container });
      return {
        replacesHostTerminals: true,
        extraToolDefinitions: () => [sandboxExecToolDefinition()],
        handles: (name) => name === SANDBOX_EXEC_TOOL || SANDBOXED_FILE_TOOLS.has(name),
        executeTool: (name, input) => executor.execute(name, input),
      };
    },
  };
}
