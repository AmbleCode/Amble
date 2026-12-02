import path from "node:path";
import { pathToFileURL } from "node:url";
import { realpath } from "node:fs/promises";
import { logicalEntryHash } from "./artifact-io.js";
import { loadServerReplayFacade } from "./public-contracts.js";
import { admitReplayParentNode, currentReplayParentNodeFacts } from "./parent-node.js";

/** Fixed inert entry; no daemon/main/provider import or editable target argument. */
export async function runReplayProbeEntry(): Promise<void> {
  const parent = admitReplayParentNode(currentReplayParentNodeFacts());
  if (process.argv.length !== 2) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  let input = "";
  for await (const chunk of process.stdin) {
    input += Buffer.from(chunk).toString("utf8");
    if (Buffer.byteLength(input) > 2 * 1024) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  }
  const envelope: unknown = JSON.parse(input);
  if (!envelope || typeof envelope !== "object") throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  const value = envelope as Record<string, unknown>;
  if (
    Object.keys(value).length !== 3 ||
    ["identity", "nonce", "editorHash"].some(
      (key) => typeof value[key] !== "string" || !/^[a-f0-9]{64}$/.test(value[key] as string),
    )
  ) {
    throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  }
  const archive = path.resolve(__dirname, "../../../..");
  if (path.basename(archive) !== "app.asar") throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  const entry = path.join(
    archive,
    "node_modules",
    "@getpaseo",
    "server",
    "dist",
    "server",
    "features",
    "workspaces",
    "git-tools",
    "replay-editor-entry.js",
  );
  if ((await logicalEntryHash(entry, new AbortController().signal)) !== value.editorHash) {
    throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  }
  // Existing editor's direct-argv guard makes this import loadability-only.
  await import(pathToFileURL(entry).href);
  const facade = await loadServerReplayFacade();
  const external = facade.createExternalCommandProcessEnv("git", process.env);
  process.stdout.write(
    JSON.stringify({
      identity: value.identity,
      nonce: value.nonce,
      execPath: await realpath(parent.executable),
      node: parent.nodeVersion,
      electron: parent.electronVersion,
      processType: null,
      selfFlag: process.env.ELECTRON_RUN_AS_NODE,
      externalFlag: external.ELECTRON_RUN_AS_NODE ?? null,
      editorLoaded: true,
    }),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  void runReplayProbeEntry().catch(() => {
    process.stderr.write("GIT_TOOLS_EDITOR_UNAVAILABLE\n");
    process.exitCode = 1;
  });
}
