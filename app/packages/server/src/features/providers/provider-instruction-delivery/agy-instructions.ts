import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type {
  PrepareProviderInstructions,
  PreparedProviderInstructions,
} from "./copilot-instructions.js";
import { providerInstructionDelivery } from "./report.js";

// Leave headroom below AGY's 24,000-byte, head-preserving rule-file limit.
const INLINE_HISTORY_BYTES = 22_000;
const INCLUDE_PATTERN = /@\[[^\]]*\]\([^)]*\)/;

function inlineHistory(context: string, historyPath: string): string {
  if (
    Buffer.byteLength(context, "utf8") <= INLINE_HISTORY_BYTES &&
    !INCLUDE_PATTERN.test(context)
  ) {
    return context;
  }

  const marker = /^[\t ]*<amble_account_fork_context>[\t ]*\r?$/m.exec(context);
  const preamble = marker ? context.slice(0, marker.index) : "";
  const prefix = `${preamble}Older history is omitted here; the complete history is at ${historyPath}.\n`;
  const budget = INLINE_HISTORY_BYTES - Buffer.byteLength(prefix, "utf8");
  if (budget < 0) throw new Error("Instruction preamble exceeds rule-file budget");
  if (INCLUDE_PATTERN.test(context)) return prefix;

  // Keep an exact contiguous suffix of complete lines, including original CRLFs.
  const lines = context.slice(preamble.length).match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let bytes = 0;
  let first = lines.length;
  while (first > 0) {
    const lineBytes = Buffer.byteLength(lines[first - 1]!, "utf8");
    if (bytes + lineBytes > budget) break;
    bytes += lineBytes;
    first -= 1;
  }
  return prefix + lines.slice(first).join("");
}

/** AGY's native rule directory carries only the saved account/provider handoff. */
export function prepareAgyInstructions(options: {
  commandIsNative: boolean;
}): PrepareProviderInstructions {
  return async (input): Promise<PreparedProviderInstructions> => {
    const context = input.accountForkContext;
    if (!options.commandIsNative || !context) {
      return {
        env: {},
        report: providerInstructionDelivery("unsupported", "PROVIDER_INSTRUCTIONS_UNSUPPORTED"),
        async dispose() {},
      };
    }

    let directory: string | undefined;
    try {
      directory = await mkdtemp(path.join(tmpdir(), "amble-agy-instructions-"));
      const historyPath = path.join(directory, "history.md");
      const agents = inlineHistory(context, historyPath);
      const writeOptions = { encoding: "utf8", flag: "wx", mode: 0o600 } as const;
      await writeFile(historyPath, context, writeOptions);
      await writeFile(path.join(directory, "AGENTS.md"), agents, writeOptions);
    } catch {
      if (directory) await rm(directory, { recursive: true, force: true }).catch(() => undefined);
      throw Object.assign(
        new Error(
          "PROVIDER_INSTRUCTIONS_PREPARATION_FAILED: Amble could not prepare AGY history. Retry the session.",
        ),
        { code: "PROVIDER_INSTRUCTIONS_PREPARATION_FAILED" },
      );
    }

    const ownedDirectory = directory;
    return {
      env: {},
      args: ["--add-dir", ownedDirectory],
      report: providerInstructionDelivery("native-custom-instruction-directory"),
      async dispose() {
        try {
          await rm(ownedDirectory, { recursive: true, force: true });
        } catch {
          throw Object.assign(
            new Error(
              "PROVIDER_INSTRUCTIONS_CLEANUP_FAILED: Amble could not remove temporary AGY history. Retry closing the session.",
            ),
            { code: "PROVIDER_INSTRUCTIONS_CLEANUP_FAILED" },
          );
        }
      },
    };
  };
}
