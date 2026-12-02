// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { applyProductEnvAliases } from "@getpaseo/server/product-env";
import { runCli } from "./run.js";

applyProductEnvAliases();

const exitCode = await runCli(process.argv.slice(2), {
  nodeArgv: [process.argv[0] ?? "node", process.argv[1] ?? "paseo"],
});
process.exitCode = exitCode;
