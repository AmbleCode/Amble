// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { applyProductEnvAliases } from "@getpaseo/server/product-env";
import { disableBackgroundCompiles } from "./no-background-compile.js";
import { resolveCliVersion } from "./version.js";

disableBackgroundCompiles();
applyProductEnvAliases();

const argv = process.argv.slice(2);

// Answer the version probe before loading the command graph. Commander still owns
// every other invocation, including `--help` and a version flag beside other argv.
if (argv.length === 1 && (argv[0] === "--version" || argv[0] === "-v")) {
  console.log(resolveCliVersion());
  process.exitCode = 0;
} else {
  const { runCli } = await import("./run.js");
  process.exitCode = await runCli(argv, {
    nodeArgv: [process.argv[0] ?? "node", process.argv[1] ?? "paseo"],
  });
}
