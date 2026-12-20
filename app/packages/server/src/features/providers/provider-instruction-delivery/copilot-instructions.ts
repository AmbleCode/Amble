import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { providerInstructionDelivery, type ProviderInstructionDelivery } from "./report.js";

export interface PreparedProviderInstructions {
  /** Provider launch overlay only; never apply to other sessions or persist. */
  env: Readonly<Record<string, string>>;
  /** Session launch arguments, appended after the configured command arguments. */
  args?: readonly string[];
  /** ACP session request `_meta` for providers with a documented metadata channel. */
  sessionMeta?: Readonly<Record<string, unknown>>;
  report: ProviderInstructionDelivery;
  dispose(): Promise<void>;
}

export type PrepareProviderInstructions = (input: {
  systemPrompt?: string;
  daemonAppendSystemPrompt?: string;
  accountForkContext?: string;
  env: Readonly<Record<string, string | undefined>>;
}) => Promise<PreparedProviderInstructions>;

/**
 * Copilot's documented native custom-instruction channel. ACP has no standard
 * system field. This opts in only a known native launch, not arbitrary wrappers.
 */
export function prepareCopilotInstructions(options: {
  commandIsNative: boolean;
  args: readonly string[];
}): PrepareProviderInstructions {
  return async (input): Promise<PreparedProviderInstructions> => {
    const disabled = options.args.some(
      (arg) => arg === "--no-custom-instructions" || arg.startsWith("--no-custom-instructions="),
    );
    if (!options.commandIsNative || disabled) {
      return {
        env: {},
        report: providerInstructionDelivery(
          "unsupported",
          disabled ? "PROVIDER_INSTRUCTIONS_DISABLED" : "PROVIDER_INSTRUCTIONS_COMMAND_UNQUALIFIED",
        ),
        async dispose() {},
      };
    }
    const content = [input.systemPrompt, input.daemonAppendSystemPrompt]
      .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
      .join("\n\n");
    if (!content) {
      return {
        env: {},
        report: providerInstructionDelivery("unsupported", "PROVIDER_INSTRUCTIONS_UNSUPPORTED"),
        async dispose() {},
      };
    }
    // Native instruction files can interpret @path as a filesystem import.
    // No pinned inert-file/precise import grammar is qualified. Preserve the
    // original text and report unsupported rather than rewrite it or add reads.
    if (content.includes("@")) {
      return {
        env: {},
        report: providerInstructionDelivery(
          "unsupported",
          "PROVIDER_INSTRUCTIONS_FILE_SYNTAX_UNSUPPORTED",
        ),
        async dispose() {},
      };
    }
    let directory: string | undefined;
    try {
      directory = await mkdtemp(path.join(tmpdir(), "amble-copilot-instructions-"));
      // The native environment contract uses commas, even on Windows. Never
      // turn one private path into several instruction search roots.
      if (directory.includes(",")) throw new Error("Unrepresentable instruction directory");
      await writeFile(path.join(directory, "AGENTS.md"), content, {
        encoding: "utf8",
        flag: "wx",
        mode: 0o600,
      });
    } catch {
      if (directory) await rm(directory, { recursive: true, force: true }).catch(() => undefined);
      throw Object.assign(
        new Error(
          "PROVIDER_INSTRUCTIONS_PREPARATION_FAILED: Amble could not prepare Copilot instructions. Retry the session.",
        ),
        { code: "PROVIDER_INSTRUCTIONS_PREPARATION_FAILED" },
      );
    }
    const ownedDirectory = directory;
    const existingDirectories =
      process.platform === "win32"
        ? Object.entries(input.env).find(
            ([key]) => key.toUpperCase() === "COPILOT_CUSTOM_INSTRUCTIONS_DIRS",
          )?.[1]
        : input.env.COPILOT_CUSTOM_INSTRUCTIONS_DIRS;
    return {
      env: {
        COPILOT_CUSTOM_INSTRUCTIONS_DIRS: [existingDirectories, ownedDirectory]
          .filter((part) => part !== undefined && part.length > 0)
          .join(","),
      },
      report: providerInstructionDelivery("native-custom-instruction-directory"),
      async dispose() {
        try {
          await rm(ownedDirectory, { recursive: true, force: true });
        } catch {
          throw Object.assign(
            new Error(
              "PROVIDER_INSTRUCTIONS_CLEANUP_FAILED: Amble could not remove temporary Copilot instructions. Retry closing the session.",
            ),
            { code: "PROVIDER_INSTRUCTIONS_CLEANUP_FAILED" },
          );
        }
      },
    };
  };
}
