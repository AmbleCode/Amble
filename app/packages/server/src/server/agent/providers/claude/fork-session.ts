import { execCommand } from "../../../../utils/spawn.js";
import {
  noOtherBotFolders,
  type OtherBotFolders,
} from "../../../../features/agent-session/bots/folder-move/other-places/index.js";
import { checkedClaudeTranscript, findClaudeTranscript } from "./continuation.js";

// SDK filesystem helpers use their process config directory. Keep each operation
// isolated rather than changing the daemon's ambient environment for another account.
const script = `const { forkSession } = await import(process.argv[1]);
const result = await forkSession(process.argv[2], { dir: process.argv[3], upToMessageId: process.argv[4] });
process.stdout.write(JSON.stringify(result));`;

export async function forkClaudeSessionInHome(input: {
  otherFolders?: OtherBotFolders;
  home: string;
  cwd: string;
  sessionId: string;
  messageId: string;
}): Promise<{ sessionId: string; path: string }> {
  const fail = () =>
    new Error(
      "CLAUDE_ACCOUNT_FORK_FAILED: Claude could not rewind this conversation. Its saved history is retained; restore the original account and retry.",
    );
  const others = await (input.otherFolders ?? noOtherBotFolders)(input.cwd);
  const source = findClaudeTranscript(input.home, input.sessionId, input.cwd, others);
  if (!source || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.messageId))
    throw fail();
  try {
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) =>
        ["PATH", "SYSTEMROOT", "WINDIR", "PATHEXT", "TEMP", "TMP", "COMSPEC"].includes(
          key.toUpperCase(),
        ),
      ),
    );
    const result = await execCommand(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        script,
        import.meta.resolve("@anthropic-ai/claude-agent-sdk"),
        input.sessionId,
        // The SDK looks for the conversation under the folder it is filed under.
        source.filedUnder,
        input.messageId,
      ],
      {
        cwd: input.cwd,
        env: { ...env, ELECTRON_RUN_AS_NODE: "1", CLAUDE_CONFIG_DIR: input.home },
        envMode: "internal",
        timeout: 10_000,
        maxBuffer: 16_384,
      },
    );
    const fork = JSON.parse(result.stdout) as { sessionId?: unknown };
    if (typeof fork.sessionId !== "string" || fork.sessionId === input.sessionId) throw fail();
    const filename = checkedClaudeTranscript(input.home, fork.sessionId, input.cwd, others);
    if (!filename) throw fail();
    return { sessionId: fork.sessionId, path: filename };
  } catch {
    throw fail();
  }
}
