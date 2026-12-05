import {
  runTests,
  downloadAndUnzipVSCode,
  resolveCliPathFromVSCodeExecutablePath,
} from "@vscode/test-electron";
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const candidates =
  process.platform === "win32"
    ? [
        join(process.env.LOCALAPPDATA ?? "", "Programs/Microsoft VS Code/Code.exe"),
        join(process.env.ProgramFiles ?? "", "Microsoft VS Code/Code.exe"),
      ]
    : [];
let executable =
  process.env.AMBLE_VSCODE_EXECUTABLE ??
  process.env.LYRE_VSCODE_EXECUTABLE ??
  candidates.find(existsSync);
const vsixIndex = process.argv.indexOf("--vsix");
const invocationRoot = process.env.INIT_CWD ?? process.cwd();
const vsix =
  vsixIndex === -1 ? undefined : resolve(invocationRoot, process.argv[vsixIndex + 1] ?? "");
if (vsixIndex !== -1 && (!process.argv[vsixIndex + 1] || !existsSync(vsix)))
  throw new Error("An existing --vsix path is required.");
// Pair mode installs the Studio --vsix first, then Amble Agents, which depends on Studio.
const agentsIndex = process.argv.indexOf("--agents-vsix");
const agentsVsix =
  agentsIndex === -1 ? undefined : resolve(invocationRoot, process.argv[agentsIndex + 1] ?? "");
if (agentsIndex !== -1 && (!vsix || !process.argv[agentsIndex + 1] || !existsSync(agentsVsix)))
  throw new Error("An existing --agents-vsix path together with the Studio --vsix is required.");
const runId = process.env.AMBLE_VSCODE_TEST_RUN_ID ?? process.env.LYRE_VSCODE_TEST_RUN_ID;
if (runId && !/^[a-zA-Z0-9_-]{1,64}$/.test(runId))
  throw new Error("AMBLE_VSCODE_TEST_RUN_ID must be a bounded profile suffix.");
const debugPort =
  process.env.AMBLE_VSCODE_TEST_DEBUG_PORT ?? process.env.LYRE_VSCODE_TEST_DEBUG_PORT;
if (debugPort && (!vsix || !runId || !/^[0-9]{4,5}$/.test(debugPort) || Number(debugPort) > 65535))
  throw new Error("Renderer debugging requires a named isolated installed VSIX test.");
const agentsSha256 = agentsVsix
  ? createHash("sha256").update(readFileSync(agentsVsix)).digest("hex")
  : undefined;
const profileRoot = vsix
  ? join(
      root,
      ".vscode-test",
      "installed-" +
        createHash("sha256").update(readFileSync(vsix)).digest("hex").slice(0, 16) +
        (agentsSha256 ? `-${agentsSha256.slice(0, 16)}` : "") +
        (runId ? `-${runId}` : ""),
    )
  : join(root, ".vscode-test");
const artifactSha256 = vsix
  ? createHash("sha256").update(readFileSync(vsix)).digest("hex")
  : undefined;
const pairObservation = agentsVsix ? join(profileRoot, "pair-observation.json") : undefined;
// The receipt lands exactly where the distribution gate reads it.
const pairReceipt = agentsVsix?.replace(/\.vsix$/, ".installed.json");
const profileArgs = [
  "--user-data-dir",
  join(profileRoot, "profile"),
  "--extensions-dir",
  join(profileRoot, "extensions"),
];
let developmentPath = root;
if (vsix) {
  executable ??= await downloadAndUnzipVSCode({});
  let cli = resolveCliPathFromVSCodeExecutablePath(executable);
  let prefix = [];
  if (process.platform === "win32") {
    // Use Electron's Node entry directly, avoiding cmd/shell argument interpolation.
    const installRoot = dirname(executable);
    const cliFiles = [
      join(installRoot, "resources/app/out/cli.js"),
      ...readdirSync(installRoot)
        .filter((name) => /^[a-f0-9]{10}$/i.test(name))
        .map((name) => join(installRoot, name, "resources/app/out/cli.js")),
    ].filter(existsSync);
    if (cliFiles.length !== 1)
      throw new Error(
        "Could not resolve one installed VS Code CLI entry. Set AMBLE_VSCODE_EXECUTABLE to an unambiguous test build.",
      );
    cli = executable;
    prefix = [cliFiles[0]];
  }
  // Dependency first: Studio is installed before Amble Agents, so VS Code resolves the declared
  // extension dependency from the isolated profile and never from the Marketplace.
  for (const file of [vsix, agentsVsix].filter(Boolean)) {
    const installed = spawnSync(
      cli,
      [...prefix, "--install-extension", file, ...profileArgs, "--force"],
      {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", VSCODE_DEV: "" },
        stdio: "inherit",
        windowsHide: true,
      },
    );
    if (installed.status !== 0) throw new Error("Isolated VSIX installation failed.");
  }
  developmentPath = join(profileRoot, "test-driver");
  mkdirSync(developmentPath, { recursive: true });
  writeFileSync(
    join(developmentPath, "package.json"),
    JSON.stringify({
      name: "amble-acceptance-driver",
      publisher: "amble-test",
      version: "0.0.0",
      engines: { vscode: "^1.105.0" },
    }),
  );
}
mkdirSync(join(root, ".vscode-test/workspace"), { recursive: true });
if (pairObservation) rmSync(pairObservation, { force: true });
await build({
  entryPoints: [join(root, "src/extension-tests.ts")],
  outfile: join(root, "dist/extension-tests.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  external: ["vscode"],
});
await runTests({
  ...(executable ? { vscodeExecutablePath: executable } : {}),
  extensionDevelopmentPath: developmentPath,
  extensionTestsPath: join(root, "dist/extension-tests.cjs"),
  reuseMachineInstall: false,
  extensionTestsEnv: {
    ELECTRON_RUN_AS_NODE: undefined,
    AMBLE_VSCODE_INSTALLED_TEST: vsix ? "true" : undefined,
    AMBLE_VSCODE_TEST_ARTIFACT_SHA256: artifactSha256,
    AMBLE_VSCODE_PAIR_TEST: agentsVsix ? "true" : undefined,
    AMBLE_VSCODE_PAIR_OBSERVATION: pairObservation,
  },
  launchArgs: [
    join(root, ".vscode-test/workspace"),
    ...(vsix ? [] : ["--disable-extensions"]),
    "--disable-workspace-trust",
    "--skip-welcome",
    "--skip-release-notes",
    "--disable-updates",
    ...(debugPort ? ["--remote-debugging-port=" + debugPort] : []),
    ...profileArgs,
  ],
});
if (agentsVsix) {
  // Reached only after runTests resolved: a failed run throws above and writes no receipt.
  const observed = JSON.parse(readFileSync(pairObservation, "utf8"));
  if (observed.passed !== true || observed.extensions?.length !== 2)
    throw new Error("The installed pair run did not record a passing observation.");
  const hashes = [artifactSha256, agentsSha256];
  writeFileSync(
    pairReceipt,
    JSON.stringify(
      {
        passed: true,
        kind: "cross-extension-installed",
        extensions: observed.extensions.map(({ identity, version }, index) => ({
          identity,
          version,
          sha256: hashes[index],
        })),
        checks: observed.checks,
        hostBackedSharedConnection: observed.hostBackedSharedConnection,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log(`AMBLE_VSCODE_PAIR_RECEIPT: ${pairReceipt}`);
}
